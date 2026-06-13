import { world, system, ItemStack } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import type { EventBus } from "../core/events";

const WEEK_MS = 7 * 86_400_000;
const COMMUNITY_KEY = "qs:community:active";

interface CommunityQuest { id: string; target: number; targetKind: string; targetTypeId: string; progress: number; rewards: { itemTypeId: string; amount: number }[]; completed: boolean; milestones: number[]; announced: Set<number>; }

const pool: Omit<CommunityQuest, "progress" | "completed" | "announced">[] = [
  { id: "community_zombie_siege", target: 500, targetKind: "entity_kill", targetTypeId: "minecraft:zombie", rewards: [{ itemTypeId: "minecraft:diamond", amount: 10 }], milestones: [25, 50, 75, 100] },
  { id: "community_miners_guild", target: 2000, targetKind: "block_break", targetTypeId: "minecraft:stone", rewards: [{ itemTypeId: "minecraft:emerald", amount: 20 }], milestones: [25, 50, 75, 100] },
];

export function initCommunity(bus: EventBus): void {
  const wi = Math.floor(Date.now() / WEEK_MS);
  const storedWeek = world.getDynamicProperty("qs:community:week");
  let active: CommunityQuest | undefined;

  if (typeof storedWeek !== "number" || storedWeek !== wi) {
    const pq = pool[wi % pool.length];
    active = { ...pq, progress: 0, completed: false, announced: new Set() };
    world.setDynamicProperty("qs:community:week", wi);
    world.setDynamicProperty(COMMUNITY_KEY, JSON.stringify({ ...active, announced: [...active.announced] }));
    for (const p of world.getAllPlayers()) p.sendMessage(`§6[Community Quest]§r §e${pq.id}§r — Target: ${pq.target} ${pq.targetTypeId.replace("minecraft:", "")}`);
  } else {
    const raw = world.getDynamicProperty(COMMUNITY_KEY);
    if (typeof raw === "string") try { const p = JSON.parse(raw); active = { ...p, announced: new Set(p.announced) }; } catch { /* ignore */ }
  }

  if (!active) return;

  bus.on("questProgress", (pl) => {
    if (!active || active.completed) return;
    // Only count if the tracker kind matches
    if (pl.requirementId.includes(active.targetKind.replace("_", "")) || pl.requirementId.includes(active.targetTypeId.replace("minecraft:", ""))) {
      active.progress = Math.min(active.progress + 1, active.target);
    } else {
      return;
    }
    world.setDynamicProperty(COMMUNITY_KEY, JSON.stringify({ ...active, announced: [...active.announced] }));

    const pct = Math.floor((active.progress / active.target) * 100);
    for (const ms of active.milestones) {
      if (pct >= ms && !active.announced.has(ms)) {
        active.announced.add(ms);
        world.setDynamicProperty(COMMUNITY_KEY, JSON.stringify({ ...active, announced: [...active.announced] }));
        for (const p of world.getAllPlayers()) p.sendMessage(`§6[Community]§r Milestone: §e${ms}%§r! (${active.progress}/${active.target})`);
      }
    }

    if (active.progress >= active.target && !active.completed) {
      active.completed = true;
      world.setDynamicProperty(COMMUNITY_KEY, JSON.stringify({ ...active, announced: [...active.announced] }));
      for (const p of world.getAllPlayers()) {
        p.onScreenDisplay.setTitle("§6§lCOMMUNITY QUEST COMPLETE!", { subtitle: "§fRewards for everyone online!", fadeInDuration: 5, stayDuration: 80, fadeOutDuration: 10 });
        const inv = p.getComponent("inventory");
        for (const rw of active.rewards) inv?.container?.addItem(new ItemStack(rw.itemTypeId, rw.amount));
      }
    }
  });
}
