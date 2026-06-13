import { world, system, ItemStack } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import type { QuestEngine } from "../core/engine";

function mulberry32(s: number): () => number { return () => { s |= 0; s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffle<T>(a: T[], rng: () => number): T[] { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

const DAY_MS = 86_400_000; const DAILY_COUNT = 3;
let dailyPool: string[] = [];

export function setDailyPool(ids: string[]): void { dailyPool = ids; }
export function getDayIndex(): number { return Math.floor(Date.now() / DAY_MS); }
export function getDailyIds(day: number): string[] {
  if (dailyPool.length === 0) return [];
  return shuffle([...dailyPool], mulberry32(day)).slice(0, DAILY_COUNT);
}
export function timeUntilRot(): number { return Math.ceil(Date.now() / DAY_MS) * DAY_MS - Date.now(); }

function assign(engine: QuestEngine, p: Player): void {
  const day = getDayIndex();
  const stored = p.getDynamicProperty("qs:daily:day");
  if (typeof stored === "number" && stored === day) return;
  if (typeof stored === "number" && stored !== day) {
    for (const id of getDailyIds(stored)) try { engine.cancelQuest(p, id); } catch { /* ignore */ }
  }
  for (const id of getDailyIds(day)) try { engine.startQuest(p, id); } catch { /* ignore */ }
  p.setDynamicProperty("qs:daily:day", day);
}

export function initDaily(engine: QuestEngine): void {
  world.afterEvents.playerSpawn.subscribe((ev) => assign(engine, ev.player));
  system.runInterval(() => { for (const p of world.getAllPlayers()) assign(engine, p); }, 600);
  engine.bus.on("questComplete", (pl) => {
    const p = engine.findPlayer(pl.playerId);
    if (!p) return;
    const day = getDayIndex(); const today = getDailyIds(day);
    if (!today.includes(pl.questId)) return;
    const done = engine.getCompletedIds(p);
    if (!today.every((id) => done.includes(id))) return;
    const bk = "qs:daily:bonusDay";
    if (p.getDynamicProperty(bk) === day) return;
    p.setDynamicProperty(bk, day);
    const inv = p.getComponent("inventory");
    inv?.container?.addItem(new ItemStack("minecraft:diamond", 3));
    p.onScreenDisplay.setTitle("§b§lDAILY BONUS!", { subtitle: "§fAll 3 dailies completed! §b+3 Diamonds", fadeInDuration: 5, stayDuration: 60, fadeOutDuration: 10 });
    p.sendMessage("§b[Daily Bonus]§r You completed all 3 daily quests! §b+3 Diamonds");
  });
}
