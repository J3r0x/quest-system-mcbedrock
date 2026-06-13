import { world, ItemStack } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import type { EventBus } from "../core/events";
import { playerHolder, loadJson, saveJson, clearKey } from "../core/store";

const SEASON_MS = 30 * 86_400_000; const TIERS = 20; const XP_PER_TIER = 200;

function getSeasonIdx(): number { return Math.floor(Date.now() / SEASON_MS); }

function tierRewards(t: number): { itemTypeId: string; amount: number }[] {
  if (t <= 5) return [{ itemTypeId: "minecraft:emerald", amount: t }];
  if (t <= 10) return [{ itemTypeId: "minecraft:diamond", amount: Math.floor(t / 2) }];
  if (t <= 15) return [{ itemTypeId: "minecraft:diamond", amount: t - 2 }];
  if (t <= 19) return [{ itemTypeId: "minecraft:netherite_ingot", amount: 1 }];
  return [{ itemTypeId: "minecraft:netherite_ingot", amount: 3 }, { itemTypeId: "minecraft:nether_star", amount: 1 }];
}

export function getPlayerTier(p: Player): number {
  const si = getSeasonIdx();
  const xp = p.getDynamicProperty(`qs:season:${si}:xp`);
  return Math.min(TIERS, Math.floor((typeof xp === "number" ? xp : 0) / XP_PER_TIER) + 1);
}

export function getPlayerSeasonXp(p: Player): number {
  const v = p.getDynamicProperty(`qs:season:${getSeasonIdx()}:xp`);
  return typeof v === "number" ? v : 0;
}

export function claimTier(p: Player, tier: number): boolean {
  const si = getSeasonIdx();
  const xp = getPlayerSeasonXp(p);
  if (xp < tier * XP_PER_TIER) { p.sendMessage(`§cNeed ${tier * XP_PER_TIER} XP, have ${xp}.`); return false; }
  const claimed = loadJson<number[]>(playerHolder(p), `qs:season:${si}:claimed`, []);
  if (claimed.includes(tier)) { p.sendMessage("§cAlready claimed."); return false; }
  claimed.push(tier);
  saveJson(playerHolder(p), `qs:season:${si}:claimed`, claimed);
  const inv = p.getComponent("inventory");
  for (const rw of tierRewards(tier)) inv?.container?.addItem(new ItemStack(rw.itemTypeId, rw.amount));
  p.sendMessage(`§d[Season]§r Tier ${tier} claimed!`);
  return true;
}

export function initSeason(bus: EventBus): void {
  bus.on("questComplete", (pl) => {
    const p = world.getAllPlayers().find((x) => x.id === pl.playerId);
    if (!p) return;
    const si = getSeasonIdx();
    const raw = p.getDynamicProperty("qs:stats");
    if (typeof raw !== "string") return;
    try {
      const stats = JSON.parse(raw);
      const xp = stats.xp ?? 0;
      // Store season XP scoped by season index
      const prev = p.getDynamicProperty(`qs:season:${si}:xp`);
      const prevVal = typeof prev === "number" ? prev : 0;
      p.setDynamicProperty(`qs:season:${si}:xp`, prevVal + (pl.durationTicks ? 10 : 5)); // simplified: quest complete = season xp
    } catch { /* ignore */ }
  });

  // Clean up old season data on season rollover
  const si = getSeasonIdx();
  const stored = world.getDynamicProperty("qs:season:current");
  if (typeof stored !== "number" || stored !== si) {
    world.setDynamicProperty("qs:season:current", si);
    for (const p of world.getAllPlayers()) {
      for (const id of p.getDynamicPropertyIds()) {
        if (id.startsWith("qs:season:") && !id.includes(`:${si}:`)) {
          p.setDynamicProperty(id, undefined);
        }
      }
    }
  }
}
