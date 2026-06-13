import { world } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import type { EventBus } from "../core/events";

interface AchDef { id: string; title: string; unlocksTitle?: string; check: (pid: string) => boolean; }

const achievements: AchDef[] = [
  { id: "first_quest", title: "First Steps", unlocksTitle: "Novice", check: (pid) => { const r = world.getDynamicProperty(`qs:lb:${pid}`); if (typeof r === "string") try { return JSON.parse(r).completed >= 1; } catch { return false; } return false; } },
  { id: "10_quests", title: "Quest Enthusiast", unlocksTitle: "Adventurer", check: (pid) => { const r = world.getDynamicProperty(`qs:lb:${pid}`); if (typeof r === "string") try { return JSON.parse(r).completed >= 10; } catch { return false; } return false; } },
  { id: "streak_5", title: "Hot Streak", unlocksTitle: "On Fire", check: (pid) => { const r = world.getDynamicProperty(`qs:lb:${pid}`); if (typeof r === "string") try { return JSON.parse(r).bestStreak >= 5; } catch { return false; } return false; } },
  { id: "speed_demon", title: "Speed Demon", unlocksTitle: "Speedster", check: (pid) => { const rec = world.getDynamicProperty(`qs:rec:nether_warlord_01`); if (typeof rec === "string") try { const r = JSON.parse(rec); return r.playerId === pid && r.ticks < 600; } catch { return false; } return false; } },
  { id: "nether_chain", title: "Into the Fire", unlocksTitle: "Nether Lord", check: (pid) => { const p = world.getAllPlayers().find((x) => x.id === pid); if (!p) return false; const raw = p.getDynamicProperty("qs:completed"); if (typeof raw !== "string") return false; try { const c: string[] = JSON.parse(raw); return ["nether_prep_01", "nether_explore_01", "nether_warlord_01"].every((id) => c.includes(id)); } catch { return false; } } },
  { id: "level_10", title: "Power Level", unlocksTitle: "Champion", check: (pid) => { const r = world.getDynamicProperty(`qs:lb:${pid}`); if (typeof r === "string") try { return JSON.parse(r).level >= 10; } catch { return false; } return false; } },
];

export function getAchievements(): AchDef[] { return achievements; }

export function getUnlocked(p: Player): string[] {
  const raw = p.getDynamicProperty("qs:achievements");
  if (typeof raw !== "string") return [];
  try { return JSON.parse(raw); } catch { return []; }
}

export function initAchievements(bus: EventBus): void {
  bus.on("questComplete", (pl) => check(pl.playerId, bus));
  bus.on("questFail", (pl) => check(pl.playerId, bus));
  bus.on("levelUp", (pl) => check(pl.playerId, bus));
}

function check(pid: string, bus: EventBus): void {
  const p = world.getAllPlayers().find((x) => x.id === pid);
  if (!p) return;
  const unlocked = getUnlocked(p);
  for (const ach of achievements) {
    if (unlocked.includes(ach.id)) continue;
    try { if (ach.check(pid)) { unlocked.push(ach.id); p.setDynamicProperty("qs:achievements", JSON.stringify(unlocked)); if (ach.unlocksTitle) { const raw = p.getDynamicProperty("qs:stats"); if (typeof raw === "string") try { const s = JSON.parse(raw); if (!s.unlockedTitles.includes(ach.unlocksTitle)) { s.unlockedTitles.push(ach.unlocksTitle); p.setDynamicProperty("qs:stats", JSON.stringify(s)); } } catch { /* ignore */ } } bus.emit("achievementUnlock", { achievementId: ach.id, playerId: pid, title: ach.title }); } } catch { /* skip */ }
  }
}
