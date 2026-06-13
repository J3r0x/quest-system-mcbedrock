import { world } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import type { EventBus } from "../core/events";
import type { PlayerStats } from "../core/types";

const LB_PREFIX = "qs:lb:";

export function updateLeaderboard(p: Player, stats: PlayerStats): void {
  world.setDynamicProperty(LB_PREFIX + p.id, JSON.stringify({ name: p.name, completed: stats.completed, bestStreak: stats.bestStreak, level: stats.level }));
}

export function seedLeaderboard(p: Player): void {
  if (world.getDynamicProperty(LB_PREFIX + p.id) !== undefined) return;
  world.setDynamicProperty(LB_PREFIX + p.id, JSON.stringify({ name: p.name, completed: 0, bestStreak: 0, level: 1 }));
}

export function getLeaderboard(topN = 10): { name: string; completed: number; bestStreak: number; level: number }[] {
  const ids = world.getDynamicPropertyIds();
  const entries: any[] = [];
  for (const id of ids) { if (!id.startsWith(LB_PREFIX)) continue; const raw = world.getDynamicProperty(id); if (typeof raw === "string") try { const e = JSON.parse(raw); if (typeof e.completed === "number") entries.push(e); } catch { /* skip */ } }
  entries.sort((a, b) => b.completed - a.completed);
  return entries.slice(0, topN);
}

export function medal(rank: number): string {
  if (rank === 1) return "§6①"; if (rank === 2) return "§7②"; if (rank === 3) return "§c③";
  return `§f${rank}`;
}

export function initLeaderboard(bus: EventBus): void {
  bus.on("questComplete", (pl) => {
    const p = world.getAllPlayers().find((x) => x.id === pl.playerId);
    if (!p) return;
    const raw = p.getDynamicProperty("qs:stats");
    if (typeof raw === "string") try { const s = JSON.parse(raw); updateLeaderboard(p, s); } catch { /* ignore */ }
  });
  bus.on("questFail", (pl) => {
    const p = world.getAllPlayers().find((x) => x.id === pl.playerId);
    if (!p) return;
    const raw = p.getDynamicProperty("qs:stats");
    if (typeof raw === "string") try { const s = JSON.parse(raw); updateLeaderboard(p, s); } catch { /* ignore */ }
  });
  bus.on("levelUp", (pl) => {
    const p = world.getAllPlayers().find((x) => x.id === pl.playerId);
    if (!p) return;
    const raw = p.getDynamicProperty("qs:stats");
    if (typeof raw === "string") try { const s = JSON.parse(raw); updateLeaderboard(p, s); } catch { /* ignore */ }
  });
}
