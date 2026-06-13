import { world, system } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import type { QuestEngine } from "../core/engine";
import type { EventBus } from "../core/events";
import type { ActiveQuest } from "../core/types";

const BAR_INTERVAL = 20;

export function initHud(engine: QuestEngine, bus: EventBus): void {
  // Notifications
  bus.on("questStart", (pl) => {
    const p = engine.findPlayer(pl.playerId);
    if (!p) return;
    const def = engine.getDef(pl.questId);
    p.sendMessage(`§6[Quests]§r Quest started: §e${def?.title ?? pl.questId}`);
  });

  bus.on("questComplete", (pl) => {
    const p = engine.findPlayer(pl.playerId);
    if (!p) return;
    const def = engine.getDef(pl.questId);
    p.onScreenDisplay.setTitle("§a§lQUEST COMPLETE!", { subtitle: `§f${def?.title ?? pl.questId}`, fadeInDuration: 5, stayDuration: 50, fadeOutDuration: 10 });
    p.sendMessage(`§a✔ §lQuest complete!§r §e${def?.title ?? pl.questId}`);
    try { p.playSound("random.levelup"); } catch { /* ignore */ }
    try { const loc = p.location; p.dimension.spawnParticle("minecraft:totem_of_undying", { x: loc.x, y: loc.y + 2, z: loc.z }); } catch { /* ignore */ }
  });

  bus.on("questFail", (pl) => {
    const p = engine.findPlayer(pl.playerId);
    if (!p) return;
    const def = engine.getDef(pl.questId);
    p.onScreenDisplay.setTitle("§c§lQUEST FAILED", { subtitle: `§f${def?.title ?? pl.questId}§r — §c${pl.reason}`, fadeInDuration: 5, stayDuration: 50, fadeOutDuration: 10 });
    p.sendMessage(`§c✘ §lQuest failed!§r §e${def?.title ?? pl.questId} — ${pl.reason}`);
    try { p.playSound("random.break"); } catch { /* ignore */ }
  });

  bus.on("questAbandon", (pl) => {
    const p = engine.findPlayer(pl.playerId);
    if (!p) return;
    p.sendMessage(`§7[Quests] Quest abandoned: §e${pl.questId}`);
  });

  bus.on("levelUp", (pl) => {
    const p = engine.findPlayer(pl.playerId);
    if (!p) return;
    p.onScreenDisplay.setTitle("§d§lLEVEL UP!", { subtitle: `§fYou reached level §d${pl.newLevel}`, fadeInDuration: 5, stayDuration: 60, fadeOutDuration: 10 });
    p.sendMessage(`§d[Level Up]§r You are now level §d${pl.newLevel}§r!`);
    try { p.playSound("random.levelup"); } catch { /* ignore */ }
  });

  bus.on("achievementUnlock", (pl) => {
    const p = engine.findPlayer(pl.playerId);
    if (!p) return;
    p.onScreenDisplay.setTitle("§e§lACHIEVEMENT!", { subtitle: `§f${pl.title}`, fadeInDuration: 5, stayDuration: 70, fadeOutDuration: 10 });
    p.sendMessage(`§e[Achievement]§r ${pl.title}`);
    try { p.playSound("random.orb"); } catch { /* ignore */ }
  });

  // Action bar — run after engine tick
  system.runInterval(() => {
    for (const p of world.getAllPlayers()) {
      const parts: string[] = [];

      // Quest progress
      for (const s of engine.getActive(p.id)) {
        const def = engine.getDef(s.questId);
        if (!def) continue;
        for (const r of def.requirements) {
          const prog = s.progress.get(r.id);
          if (!prog || prog.completed) continue;
          if (r.after?.length && r.after.some((dep) => !s.progress.get(dep)?.completed)) continue;
          if (r.type === "counter") {
            parts.push(`§e${def.title}§f: §a${prog.count}§f/§a${r.target}§r`);
          } else if (r.type === "deliver") {
            parts.push(`§e${def.title}§f: §a${prog.count}§f/§a${r.amount} §fdelivered§r`);
          }
        }
        // Timer
        if (def.timeLimit) {
          const rem = engine.getTimeLeft(p, def.id);
          if (rem !== undefined) {
            const s = Math.ceil(rem / 20);
            const c = rem < 20 * 60 ? "§c" : "§e";
            parts.push(`${c}⏱ ${Math.floor(s/60)}:${(s%60<10?"0":"")+s%60}§r`);
          }
        }
      }

      if (parts.length > 0) {
        p.onScreenDisplay.setActionBar(parts.join("  §f|  "));
      }
    }
  }, BAR_INTERVAL);
}
