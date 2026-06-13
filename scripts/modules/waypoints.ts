import { world, system } from "@minecraft/server";
import type { QuestEngine } from "../core/engine";

const POLL = 20;

export function initWaypoints(engine: QuestEngine): void {
  system.runInterval(() => {
    for (const p of world.getAllPlayers()) {
      let bestDist = Infinity; let bestText = "";
      for (const s of engine.getActive(p.id)) {
        const def = engine.getDef(s.questId);
        if (!def?.location) continue;
        const loc = p.location;
        if (def.location.dimension && def.location.dimension !== p.dimension.id) {
          bestText = `§dWaypoint§f: In another dimension`;
          bestDist = 0; break;
        }
        const dx = def.location.x - loc.x, dy = def.location.y - loc.y, dz = def.location.z - loc.z;
        const dist = Math.sqrt(dx*dx+dy*dy+dz*dz);
        if (dist <= (def.location.radius ?? 16)) {
          bestText = `§a✦ You've arrived!`;
          bestDist = 0; break;
        }
        if (dist < bestDist) { bestDist = dist; const bearing = Math.atan2(dx, dz) * (180/Math.PI); let dir = bearing < -157.5 || bearing > 157.5 ? "↑ N" : bearing < -112.5 ? "↗ NW" : bearing < -67.5 ? "→ W" : bearing < -22.5 ? "↘ SW" : bearing < 22.5 ? "↓ S" : bearing < 67.5 ? "↙ SE" : bearing < 112.5 ? "← E" : "↖ NE"; bestText = `§d◆ ${Math.floor(dist)}m ${dir}`; }
      }
      if (bestText && bestDist === 0) p.onScreenDisplay.setActionBar(bestText);
    }
  }, POLL);
}
