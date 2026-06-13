import type { Player } from "@minecraft/server";
import { world, ItemStack } from "@minecraft/server";
import type { EventBus } from "../core/events";
import { playerHolder, loadJson, saveJson } from "../core/store";
import type { PlayerStats } from "../core/types";

function defaultStats(): PlayerStats { return { completed: 0, failed: 0, streak: 0, bestStreak: 0, xp: 0, level: 1, unlockedTitles: [] }; }

export function getStats(p: Player): PlayerStats { return loadJson<PlayerStats>(playerHolder(p), "qs:stats", defaultStats()); }
export function saveStats(p: Player, s: PlayerStats): void { saveJson(playerHolder(p), "qs:stats", s); }

export function initProgression(bus: EventBus): void {
  bus.on("levelUp", (pl) => {
    const p = world.getAllPlayers().find((x) => x.id === pl.playerId);
    if (!p) return;
    if (pl.newLevel % 5 === 0) {
      const inv = p.getComponent("inventory");
      inv?.container?.addItem(new ItemStack("minecraft:emerald", Math.floor(pl.newLevel / 5)));
      p.sendMessage(`§6[Level ${pl.newLevel} Bonus]§r +${Math.floor(pl.newLevel / 5)} Emeralds`);
    }
  });
}
