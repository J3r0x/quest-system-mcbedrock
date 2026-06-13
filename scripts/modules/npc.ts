import { world, system } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import type { QuestEngine } from "../core/engine";

const NPC_QUESTS = new Map<string, string[]>();

export function registerNpcQuests(tag: string, questIds: string[]): void { NPC_QUESTS.set(tag, questIds); }

export function initNpc(engine: QuestEngine): void {
  // NPC interact is already dispatched as "npc_interact" by trackers.ts
  // But here we handle the full dialogue flow
  world.afterEvents.playerInteractWithEntity.subscribe((ev) => {
    const tags = ev.target.getTags();
    let matchedTag = "";
    for (const t of tags) { if (NPC_QUESTS.has(t)) { matchedTag = t; break; } }
    if (!matchedTag) return;
    void showDialog(engine, ev.player, NPC_QUESTS.get(matchedTag)!, matchedTag, ev.target.id);
  });
}

async function showDialog(engine: QuestEngine, p: Player, questIds: string[], npcTag: string, _targetId: string): Promise<void> {
  const done = engine.getCompletedIds(p);
  const active = engine.getActive(p.id).map((s) => s.questId);
  const stats = engine.getStats(p);

  // Filter available quests
  const avail = questIds.filter((id) => {
    const def = engine.getDef(id); if (!def) return false;
    if (def.requires?.some((r) => !done.includes(r))) return false;
    if (def.minLevel && stats.level < def.minLevel) return false;
    return !active.includes(id) && !done.includes(id);
  });

  // Check for deliver requirements on active quests
  const deliverReqs: { questId: string; reqId: string; itemTypeId: string; amount: number; label: string }[] = [];
  for (const s of engine.getActive(p.id)) {
    const def = engine.getDef(s.questId);
    if (!def) continue;
    for (const r of def.requirements) {
      if (r.type === "deliver" && r.npcTag === npcTag) {
        const prog = s.progress.get(r.id);
        if (prog && !prog.completed) {
          deliverReqs.push({ questId: s.questId, reqId: r.id, itemTypeId: r.itemTypeId, amount: r.amount, label: r.label ?? r.id });
        }
      }
    }
  }

  if (avail.length === 0 && deliverReqs.length === 0) {
    const form = new ActionFormData();
    form.title("§6NPC Dialogue"); form.body("§fI have nothing for you right now."); form.button("§fLeave");
    await form.show(p); return;
  }

  const form = new ActionFormData();
  form.title("§6NPC Dialogue"); form.body("§fHow can I help you?");

  if (deliverReqs.length > 0) {
    for (const dr of deliverReqs) {
      const has = countItemsInInventory(p, dr.itemTypeId);
      form.button(`§aDeliver ${dr.label}\n§f${dr.amount}x ${dr.itemTypeId.replace("minecraft:", "")} (you have ${has})`);
    }
  }

  for (const qid of avail) {
    const def = engine.getDef(qid);
    form.button(`§e${def?.title ?? qid}\n§f${def?.description ?? ""}`);
  }
  form.button("§fLeave");

  const res = await form.show(p);
  if (res.canceled || res.selection === undefined) return;

  const hasDeliver = deliverReqs.length;
  if (res.selection < hasDeliver) {
    // Deliver
    const dr = deliverReqs[res.selection];
    const canDeliver = Math.min(countItemsInInventory(p, dr.itemTypeId), dr.amount);
    if (canDeliver <= 0) { p.sendMessage("§c[NPC] You don't have the required items."); return; }
    removeItemsFromInventory(p, dr.itemTypeId, canDeliver);
    engine.advanceDeliver(p, dr.questId, dr.reqId, canDeliver);
    p.sendMessage(`§a[NPC] Delivered ${canDeliver}x ${dr.itemTypeId.replace("minecraft:", "")}!`);
    return;
  }

  const selQuest = avail[res.selection - hasDeliver];
  const def = engine.getDef(selQuest);
  if (!def) return;

  const cf = new ActionFormData();
  cf.title(`§6${def.title}`);
  cf.body(`§f${def.description ?? ""}\n\n§eRewards: ${(def.rewards ?? []).map((r) => r.type === "item" ? `${r.amount}x ${r.itemTypeId.replace("minecraft:", "")}` : r.type).join(", ")}`);
  cf.button("§aAccept"); cf.button("§fDecline");
  const cr = await cf.show(p);
  if (cr.canceled || cr.selection !== 0) return;
  try { engine.startQuest(p, selQuest); p.sendMessage(`§6[NPC]§r Accepted: §e${def.title}`); } catch (e: any) { p.sendMessage(`§c[NPC] ${e.message}`); }
}

function countItemsInInventory(p: Player, typeId: string): number {
  const inv = p.getComponent("inventory"); if (!inv?.container) return 0;
  let count = 0;
  for (let i = 0; i < inv.container.size; i++) {
    const item = inv.container.getItem(i);
    if (item?.typeId === typeId) count += item.amount;
  }
  return count;
}

function removeItemsFromInventory(p: Player, typeId: string, amount: number): void {
  const inv = p.getComponent("inventory"); if (!inv?.container) return;
  let remaining = amount;
  for (let i = 0; i < inv.container.size && remaining > 0; i++) {
    const item = inv.container.getItem(i);
    if (item?.typeId === typeId) {
      const toRemove = Math.min(item.amount, remaining);
      if (toRemove >= item.amount) inv.container.setItem(i, undefined);
      else { item.amount -= toRemove; inv.container.setItem(i, item); }
      remaining -= toRemove;
    }
  }
}
