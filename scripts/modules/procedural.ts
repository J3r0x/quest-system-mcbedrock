import type { Player } from "@minecraft/server";
import { world } from "@minecraft/server";
import type { QuestEngine } from "../core/engine";
import type { QuestDef } from "../core/types";
import { playerHolder, loadJson, saveJson } from "../core/store";

const MOBS  = { easy: ["minecraft:zombie","minecraft:skeleton","minecraft:spider"], medium: ["minecraft:creeper","minecraft:witch","minecraft:enderman"], hard: ["minecraft:blaze","minecraft:wither_skeleton","minecraft:ghast"] };
const BLOCKS = { easy: ["minecraft:stone","minecraft:oak_log","minecraft:dirt"], medium: ["minecraft:iron_ore","minecraft:coal_ore"], hard: ["minecraft:diamond_ore","minecraft:obsidian"] };
const ITEMS  = { easy: ["minecraft:iron_ingot","minecraft:coal","minecraft:wheat"], medium: ["minecraft:gold_ingot","minecraft:ender_pearl"], hard: ["minecraft:diamond","minecraft:netherite_scrap"] };

function pick<T>(a: T[]): T { return a[Math.floor(Math.random() * a.length)]; }
function tier(lv: number): "easy"|"medium"|"hard" { return lv >= 15 ? "hard" : lv >= 8 ? "medium" : "easy"; }
function scaleTarget(t: string): number { return t === "hard" ? 8 + Math.floor(Math.random() * 12) : t === "medium" ? 5 + Math.floor(Math.random() * 10) : 3 + Math.floor(Math.random() * 6); }

let counter = 0;

export function generateContract(level: number): QuestDef {
  const t = tier(level); const id = `proc_${++counter}_${Date.now()}`;
  const kind = pick(["kill","break","collect"]);
  let title: string, desc: string, reqs: any[];
  const reward = t === "hard" ? [{ type: "item" as const, itemTypeId: "minecraft:diamond", amount: 3 }] : t === "medium" ? [{ type: "item" as const, itemTypeId: "minecraft:diamond", amount: 1 }] : [{ type: "item" as const, itemTypeId: "minecraft:emerald", amount: 1 }];

  if (kind === "kill") {
    const mob = pick(MOBS[t]); const tg = scaleTarget(t);
    title = `Contract: Slay ${tg} ${mob.replace("minecraft:","").replace(/_/g," ")}`;
    desc = `Bounty: kill ${tg} ${mob.replace("minecraft:","").replace(/_/g," ")}.`;
    reqs = [{ id: "kill_target", type: "counter" as const, tracker: { kind: "entity_kill" as const, entityTypeId: mob }, target: tg }];
  } else if (kind === "break") {
    const bl = pick(BLOCKS[t]); const tg = scaleTarget(t);
    title = `Contract: Mine ${tg} ${bl.replace("minecraft:","").replace(/_/g," ")}`;
    desc = `Mining contract: break ${tg} ${bl.replace("minecraft:","").replace(/_/g," ")}.`;
    reqs = [{ id: "break_target", type: "counter" as const, tracker: { kind: "block_break" as const, blockTypeId: bl }, target: tg }];
  } else {
    const it = pick(ITEMS[t]); const tg = scaleTarget(t);
    title = `Contract: Gather ${tg} ${it.replace("minecraft:","").replace(/_/g," ")}`;
    desc = `Gathering contract: collect ${tg} ${it.replace("minecraft:","").replace(/_/g," ")}.`;
    reqs = [{ id: "collect_target", type: "counter" as const, tracker: { kind: "item_collect" as const, itemTypeId: it }, target: tg }];
  }

  return { id, title, description: desc, category: "procedural", requirements: reqs, rewards: reward, xp: scaleTarget(t) * 5, timeLimit: 20 * 60 * 15 };
}

export function assignContracts(engine: QuestEngine, p: Player): void {
  const stats = engine.getStats(p);
  const h = playerHolder(p);
  // Check for existing active contracts
  const active = engine.getActive(p.id).filter((s) => s.questId.startsWith("proc_"));
  if (active.length >= 2) return;

  // Restore saved contracts
  const saved = loadJson<QuestDef[]>(h, "qs:proc:defs", []);
  if (saved.length === 0) {
    const c1 = generateContract(stats.level); const c2 = generateContract(stats.level);
    engine.registerDef(c1); engine.registerDef(c2);
    saveJson(h, "qs:proc:defs", [c1, c2]);
    try { engine.startQuest(p, c1.id); } catch { /* ignore */ }
    try { engine.startQuest(p, c2.id); } catch { /* ignore */ }
  } else {
    for (const c of saved) {
      engine.registerDef(c);
      if (!active.find((s) => s.questId === c.id)) try { engine.startQuest(p, c.id); } catch { /* ignore */ }
    }
  }
}

export function initProcedural(engine: QuestEngine): void {
  // Assign on spawn
  world.afterEvents.playerSpawn.subscribe((ev) => {
    // Only on fresh join (no procedural active)
    const active = engine.getActive(ev.player.id).filter((s) => s.questId.startsWith("proc_"));
    if (active.length === 0) assignContracts(engine, ev.player);
  });

  // Clean up completed/abandoned contracts
  engine.bus.on("questComplete", (pl) => {
    if (!pl.questId.startsWith("proc_")) return;
    const p = engine.findPlayer(pl.playerId);
    if (!p) return;
    const h = playerHolder(p);
    saveJson(h, "qs:proc:defs", loadJson<QuestDef[]>(h, "qs:proc:defs", []).filter((c) => c.id !== pl.questId));
  });

  engine.bus.on("questAbandon", (pl) => {
    if (!pl.questId.startsWith("proc_")) return;
    const p = engine.findPlayer(pl.playerId);
    if (!p) return;
    const h = playerHolder(p);
    saveJson(h, "qs:proc:defs", loadJson<QuestDef[]>(h, "qs:proc:defs", []).filter((c) => c.id !== pl.questId));
  });
}
