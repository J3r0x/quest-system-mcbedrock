import { world, system, ItemStack } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import type { QuestEngine } from "../core/engine";
import type { QuestDef } from "../core/types";
import { worldHolder, loadJson, saveJson } from "../core/store";

const STORE_KEY = "qs:custom:quests";

interface EditorQ { id: string; title: string; desc: string; kind: string; typeId: string; target: number; rewardAmt: number; }

function toDef(eq: EditorQ): QuestDef {
  let tracker: any;
  switch (eq.kind) {
    case "kill": tracker = { kind: "entity_kill" as const, entityTypeId: eq.typeId }; break;
    case "break": tracker = { kind: "block_break" as const, blockTypeId: eq.typeId }; break;
    case "collect": tracker = { kind: "item_collect" as const, itemTypeId: eq.typeId }; break;
    case "place": tracker = { kind: "block_place" as const, blockTypeId: eq.typeId }; break;
    default: tracker = { kind: "entity_kill" as const, entityTypeId: "minecraft:zombie" };
  }
  return { id: eq.id, title: eq.title, description: eq.desc, category: "custom", requirements: [{ id: "obj", type: "counter", tracker, target: eq.target, label: eq.title }], rewards: [{ type: "item", itemTypeId: "minecraft:emerald", amount: eq.rewardAmt }], xp: eq.target * 5 };
}

export function initEditor(engine: QuestEngine): void {
  // Load saved
  for (const eq of loadJson<EditorQ[]>(worldHolder, STORE_KEY, [])) {
    engine.registerDef(toDef(eq));
  }

  system.afterEvents.scriptEventReceive.subscribe((ev: any) => {
    if (ev.id !== "qs:editor") return;
    const p = ev.sourceEntity as Player | undefined;
    if (!p || p.typeId !== "minecraft:player") return;
    if (!p.getTags().includes("qs:admin")) { p.sendMessage("§c[Editor] Need qs:admin tag."); return; }
    void openEditor(p, engine);
  }, { namespaces: ["qs"] });
}

async function openEditor(p: Player, engine: QuestEngine): Promise<void> {
  const form = new ActionFormData();
  form.title("§6Quest Editor"); form.body("§fCreate or manage custom quests.");
  form.button("§aCreate Quest"); form.button("§eList Quests"); form.button("§fExit");
  const res = await form.show(p);
  if (res.canceled || res.selection === undefined) return;
  if (res.selection === 0) await createQuest(p, engine);
  if (res.selection === 1) await listQuests(p, engine);
}

async function createQuest(p: Player, engine: QuestEngine): Promise<void> {
  const form = new ModalFormData();
  form.title("§6Create Quest");
  form.textField("Quest ID", "custom_mine");
  form.textField("Title", "My Quest");
  form.textField("Description", "Do something.");
  form.dropdown("Type", ["Kill Entity", "Break Block", "Collect Item", "Place Block"]);
  form.textField("Entity/Block/Item ID", "minecraft:zombie");
  form.slider("Target", 1, 100, { valueStep: 1, defaultValue: 5 });
  form.slider("Emerald Reward", 0, 64, { valueStep: 1, defaultValue: 3 });
  const resp = await form.show(p);
  if (resp.canceled || resp.formValues === undefined) return;
  const [id, title, desc, kindIdx, typeId, target, reward] = resp.formValues as [string, string, string, number, string, number, number];
  if (!id || !title) { p.sendMessage("§cID and Title required."); return; }
  const kinds = ["kill", "break", "collect", "place"];
  const eq: EditorQ = { id, title, desc, kind: kinds[kindIdx], typeId, target, rewardAmt: reward };
  const saved = loadJson<EditorQ[]>(worldHolder, STORE_KEY, []);
  saved.push(eq); saveJson(worldHolder, STORE_KEY, saved);
  engine.registerDef(toDef(eq));
  p.sendMessage(`§a[Editor] Quest "${id}" created!`);
}

async function listQuests(p: Player, _engine: QuestEngine): Promise<void> {
  const saved = loadJson<EditorQ[]>(worldHolder, STORE_KEY, []);
  if (saved.length === 0) { p.sendMessage("§7[Editor] No custom quests."); return; }
  const form = new ActionFormData();
  form.title("§6Custom Quests");
  for (const q of saved) form.button(`§e${q.id}\n§f${q.title}`);
  const res = await form.show(p);
  if (res.canceled) return;
}
