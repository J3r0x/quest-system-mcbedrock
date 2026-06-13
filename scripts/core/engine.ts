import { world, system, ItemStack } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import type { QuestDef, RequirementDef, ActiveQuest, ReqProgress, PlayerStats, DeliverReq } from "./types";
import { EventBus } from "./events";
import type { WorldEvent } from "./trackers";
import { trackerDispatcher } from "./trackers";
import { playerHolder, loadJson, saveJson, loadNumber, saveNumber, clearKey } from "./store";

// ── Stats store ───────────────────────────────────────────────────────
const defaultStats = (): PlayerStats => ({ completed: 0, failed: 0, streak: 0, bestStreak: 0, xp: 0, level: 1, unlockedTitles: [] });

// ── XP curve ──────────────────────────────────────────────────────────
export function xpForLevel(n: number): number { return Math.floor(100 * Math.pow(n, 1.5)); }
export function xpToLevel(totalXp: number): number { let l = 1; while (xpForLevel(l + 1) <= totalXp) l++; return l; }

const TICK = 20;
const TRAVEL_POLL = 10;

export class QuestEngine {
  active = new Map<string, ActiveQuest>();
  defs  = new Map<string, QuestDef>();
  bus   = new EventBus();

  // travel: key = `${pid}|${qid}|${rid}`, value = accumulated distance
  travelAccum = new Map<string, number>();
  lastPos = new Map<string, { x: number; y: number; z: number; dim: string }>();
  private actionBarBuf = new Map<string, string>(); // playerId → text

  constructor(defs: readonly QuestDef[]) {
    for (const d of defs) this.defs.set(d.id, d);
  }

  init(): void {
    trackerDispatcher.init();

    system.runInterval(() => this.tick(), TICK);
    system.runInterval(() => this.pollTravel(), TRAVEL_POLL);

    world.afterEvents.playerSpawn.subscribe((ev) => {
      this.restore(ev.player);
    });

    world.afterEvents.playerLeave.subscribe((ev) => {
      this.cleanup(ev.playerId);
    });

    system.run(() => {
      for (const p of world.getAllPlayers()) this.restore(p);
    });
  }

  startQuest(player: Player, questId: string): ActiveQuest {
    const def = this.defs.get(questId);
    if (!def) throw new Error(`Unknown quest: "${questId}"`);

    const key = `${player.id}::${questId}`;
    if (this.active.has(key)) return this.active.get(key)!;

    // Prerequisites
    if (def.requires?.length) {
      const done = this.getCompletedIds(player);
      const miss = def.requires.filter((id) => !done.includes(id));
      if (miss.length) throw new Error(`Requires: ${miss.join(", ")}`);
    }
    if (def.minLevel) {
      const s = this.getStats(player);
      if (s.level < def.minLevel) throw new Error(`Requires level ${def.minLevel}`);
    }

    const progress = new Map<string, ReqProgress>();
    for (const r of def.requirements) {
      progress.set(r.id, { count: 0, completed: false });
    }

    const state: ActiveQuest = { questId, playerId: player.id, progress };
    this.active.set(key, state);

    const h = playerHolder(player);
    const active = loadJson<string[]>(h, "qs:active", []);
    if (!active.includes(questId)) saveJson(h, "qs:active", [...active, questId]);
    saveJson(h, `qs:p:${questId}`, Object.fromEntries(progress));
    saveNumber(h, `qs:t:${questId}`, world.getAbsoluteTime());

    // Register trackers with dispatcher
    for (const r of def.requirements) {
      if (r.type !== "counter") continue;
      trackerDispatcher.register(player.id, questId, r.id, r.tracker, (ev) => {
        this.handleTrackerMatch(player.id, questId, r.id, ev);
      });
    }

    this.bus.emit("questStart", { questId, playerId: player.id });
    return state;
  }

  abandonQuest(player: Player, questId: string): void {
    const key = `${player.id}::${questId}`;
    if (!this.active.has(key)) return;
    this.closeQuest(this.active.get(key)!, player);
    this.bus.emit("questAbandon", { questId, playerId: player.id });
  }

  cancelQuest(player: Player, questId: string): void { this.abandonQuest(player, questId); }

  resetQuest(player: Player, questId: string): void {
    this.cancelQuest(player, questId);
    const h = playerHolder(player);
    saveJson(h, "qs:completed", loadJson<string[]>(h, "qs:completed", []).filter((id) => id !== questId));
    saveJson(h, "qs:failed", loadJson<string[]>(h, "qs:failed", []).filter((id) => id !== questId));
    clearKey(h, `qs:cd:${questId}`);
    this.startQuest(player, questId);
  }

  forceComplete(player: Player, questId: string): void {
    let s = this.active.get(`${player.id}::${questId}`);
    if (!s) s = this.startQuest(player, questId);
    const def = this.defs.get(questId);
    if (!def) return;
    for (const r of def.requirements) {
      const p = s.progress.get(r.id);
      if (!p) continue;
      p.completed = true;
      if (r.type === "counter") p.count = r.target;
      if (r.type === "deliver") p.count = r.amount;
    }
    this.completeQuest(s, def);
  }

  syncProgress(player: Player, questId: string, reqId: string, count: number): void {
    const s = this.active.get(`${player.id}::${questId}`);
    if (!s) return;
    const p = s.progress.get(reqId);
    if (!p || p.completed) return;
    const def = this.defs.get(questId);
    if (!def) return;
    const r = def.requirements.find((x) => x.id === reqId);
    if (!r) return;
    const target = r.type === "counter" ? r.target : (r.type === "deliver" ? r.amount : 1);
    p.count = Math.min(count, target);
    if (p.count >= target) p.completed = true;
    saveJson(playerHolder(player), `qs:p:${questId}`, Object.fromEntries(s.progress));
    if (allDone(def, s)) this.completeQuest(s, def);
  }

  advanceDeliver(player: Player, questId: string, reqId: string, delta: number): void {
    const s = this.active.get(`${player.id}::${questId}`);
    if (!s) return;
    const def = this.defs.get(questId);
    if (!def) return;
    const r = def.requirements.find((x) => x.id === reqId);
    if (!r || r.type !== "deliver") return;
    const p = s.progress.get(reqId);
    if (!p || p.completed) return;
    p.count = Math.min(p.count + delta, r.amount);
    p.completed = p.count >= r.amount;
    saveJson(playerHolder(player), `qs:p:${questId}`, Object.fromEntries(s.progress));
    if (allDone(def, s)) this.completeQuest(s, def);
  }

  getActive(playerId: string): ActiveQuest[] { return [...this.active.values()].filter((s) => s.playerId === playerId); }
  getCompletedIds(p: Player): string[] { return loadJson(playerHolder(p), "qs:completed", []); }
  getFailedIds(p: Player): string[] { return loadJson(playerHolder(p), "qs:failed", []); }
  getStats(p: Player): PlayerStats { return loadJson<PlayerStats>(playerHolder(p), "qs:stats", defaultStats()); }
  getDef(id: string): QuestDef | undefined { return this.defs.get(id); }
  allDefs(): QuestDef[] { return [...this.defs.values()]; }
  registerDef(d: QuestDef): void { this.defs.set(d.id, d); }

  getTimeLeft(p: Player, qid: string): number | undefined {
    const def = this.defs.get(qid);
    if (!def?.timeLimit) return undefined;
    const t = loadNumber(playerHolder(p), `qs:t:${qid}`);
    if (!t) return undefined;
    const now = world.getAbsoluteTime();
    return Math.max(0, def.timeLimit - (now - (t <= now ? t : now)));
  }

  getCooldownLeft(p: Player, qid: string): number {
    const v = p.getDynamicProperty(`qs:cd:${qid}`);
    const end = typeof v === "number" ? v : 0;
    const now = world.getAbsoluteTime();
    return Math.max(0, end - now);
  }

  hasHistory(p: Player): boolean {
    const h = playerHolder(p);
    return loadJson<string[]>(h, "qs:active", []).length > 0 ||
           loadJson<string[]>(h, "qs:completed", []).length > 0 ||
           loadJson<string[]>(h, "qs:failed", []).length > 0;
  }

  getActionBar(playerId: string): string { return this.actionBarBuf.get(playerId) ?? ""; }
  setActionBar(playerId: string, text: string): void { this.actionBarBuf.set(playerId, text); }

  private handleTrackerMatch(playerId: string, questId: string, reqId: string, ev: WorldEvent): void {
    const s = this.active.get(`${playerId}::${questId}`);
    if (!s) return;
    const def = this.defs.get(questId);
    if (!def) return;
    const r = def.requirements.find((x) => x.id === reqId);
    if (!r || r.type !== "counter") return;
    if (!this.isVisible(r, s)) return;

    // Check match (type-safe switch)
    const t = r.tracker;
    let match = false;
    let delta = 1;
    switch (ev.kind) {
      case "entity_kill":      match = t.kind === "entity_kill" && t.entityTypeId === ev.entityTypeId; break;
      case "block_break":      match = t.kind === "block_break" && t.blockTypeId === ev.blockTypeId; break;
      case "block_place":      match = t.kind === "block_place" && t.blockTypeId === ev.blockTypeId; break;
      case "item_collect":     match = t.kind === "item_collect" && t.itemTypeId === ev.itemTypeId; delta = ev.delta; break;
      case "item_use":         match = t.kind === "item_use" && t.itemTypeId === ev.itemTypeId; break;
      case "item_consume":     match = t.kind === "item_consume" && t.itemTypeId === ev.itemTypeId; break;
      case "interact_entity":  match = t.kind === "interact_entity" && t.entityTypeId === ev.entityTypeId; break;
      case "dimension_change": match = t.kind === "dimension_change" && t.dimension === ev.toDimension; break;
      case "npc_interact":     break; // NPC handled separately
      default: break;
    }
    if (!match) return;

    const p = s.progress.get(reqId);
    if (!p || p.completed) return;
    p.count = Math.min(p.count + delta, r.target);
    p.completed = p.count >= r.target;

    const player = this.findPlayer(playerId);
    if (player) saveJson(playerHolder(player), `qs:p:${questId}`, Object.fromEntries(s.progress));

    this.bus.emit("questProgress", { questId, playerId, requirementId: reqId, count: p.count, target: r.target });

    if (allDone(def, s)) this.completeQuest(s, def);
  }

  private pollTravel(): void {
    for (const p of world.getAllPlayers()) {
      const loc = p.location;
      const prev = this.lastPos.get(p.id);
      this.lastPos.set(p.id, { x: loc.x, y: loc.y, z: loc.z, dim: p.dimension.id });
      if (!prev || prev.dim !== p.dimension.id) continue;

      const dist = Math.sqrt((loc.x - prev.x) ** 2 + (loc.y - prev.y) ** 2 + (loc.z - prev.z) ** 2);
      if (dist <= 0) continue;

      for (const s of this.getActive(p.id)) {
        const def = this.defs.get(s.questId);
        if (!def) continue;
        for (const r of def.requirements) {
          if (r.type !== "counter") continue;
          const t = r.tracker;
          // travel_distance
          if (t.kind === "travel_distance") {
            const k = `${p.id}|${s.questId}|${r.id}`;
            const cur = (this.travelAccum.get(k) ?? 0) + dist;
            this.travelAccum.set(k, cur);
            if (cur >= t.distance) {
              const prog = s.progress.get(r.id);
              if (prog && !prog.completed) {
                prog.count = 1; prog.completed = true;
                saveJson(playerHolder(p), `qs:p:${s.questId}`, Object.fromEntries(s.progress));
                this.bus.emit("questProgress", { questId: s.questId, playerId: p.id, requirementId: r.id, count: 1, target: 1 });
                if (allDone(def, s)) this.completeQuest(s, def);
              }
            }
          }
          // reach_location
          if (t.kind === "reach_location") {
            const dx = loc.x - t.x, dy = loc.y - t.y, dz = loc.z - t.z;
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (d <= (t.radius ?? 16) && (t.dimension === undefined || t.dimension === p.dimension.id)) {
              const prog = s.progress.get(r.id);
              if (prog && !prog.completed) {
                prog.count = 1; prog.completed = true;
                saveJson(playerHolder(p), `qs:p:${s.questId}`, Object.fromEntries(s.progress));
                this.bus.emit("questProgress", { questId: s.questId, playerId: p.id, requirementId: r.id, count: 1, target: 1 });
                if (allDone(def, s)) this.completeQuest(s, def);
              }
            }
          }
        }
      }
    }
  }

  private tick(): void {
    const now = world.getAbsoluteTime();
    for (const s of [...this.active.values()]) {
      if (!this.active.has(`${s.playerId}::${s.questId}`)) continue;
      const def = this.defs.get(s.questId);
      if (!def) continue;
      const p = this.findPlayer(s.playerId);
      if (!p) continue;

      // Fail conditions
      if (def.failConditions?.some((fc) => {
        if (!fc.check(s.playerId)) return false;
        this.failQuest(s, def, fc.reason ?? "Fail condition triggered");
        return true;
      })) continue;

      // Time limit
      if (def.timeLimit) {
        const t0 = loadNumber(playerHolder(p), `qs:t:${def.id}`);
        if (t0 > 0 && (now - t0) >= def.timeLimit) {
          this.failQuest(s, def, "Time ran out"); continue;
        }
      }

      // Check requirements
      for (const r of def.requirements) {
        if (r.type !== "check") continue;
        const prog = s.progress.get(r.id);
        if (!prog || prog.completed) continue;
        if (!this.isVisible(r, s)) continue;
        if (r.check(s.playerId)) {
          prog.completed = true;
          saveJson(playerHolder(p), `qs:p:${s.questId}`, Object.fromEntries(s.progress));
          if (allDone(def, s)) { this.completeQuest(s, def); break; }
        }
      }
    }

    // Repeatable cooldowns
    for (const p of world.getAllPlayers()) {
      const h = playerHolder(p);
      for (const qid of loadJson<string[]>(h, "qs:completed", [])) {
        const def = this.defs.get(qid);
        if (!def?.repeatable) continue;
        const cd = p.getDynamicProperty(`qs:cd:${qid}`);
        if (typeof cd !== "number" || now < cd) continue;
        clearKey(h, `qs:cd:${qid}`);
        saveJson(h, "qs:completed", loadJson<string[]>(h, "qs:completed", []).filter((id) => id !== qid));
        try { this.startQuest(p, qid); } catch { /* ignore */ }
        p.sendMessage(`§6[Quests]§r §e${def.title}§r is ready — repeating now!`);
      }
    }
  }

  private completeQuest(s: ActiveQuest, def: QuestDef): void {
    const p = this.findPlayer(s.playerId);
    if (!p) return;
    const t0 = loadNumber(playerHolder(p), `qs:t:${def.id}`);
    const dur = t0 > 0 ? world.getAbsoluteTime() - t0 : undefined;

    this.closeQuest(s, p);

    const h = playerHolder(p);
    const done = loadJson<string[]>(h, "qs:completed", []);
    if (!done.includes(s.questId)) saveJson(h, "qs:completed", [...done, s.questId]);

    if (def.repeatable) saveNumber(h, `qs:cd:${def.id}`, world.getAbsoluteTime() + def.repeatable.cooldownTicks);

    const stats = this.getStats(p);
    stats.completed++; stats.streak++;
    if (stats.streak > stats.bestStreak) stats.bestStreak = stats.streak;
    if (def.xp) { stats.xp += def.xp; const nl = xpToLevel(stats.xp); if (nl > stats.level) { stats.level = nl; this.bus.emit("levelUp", { playerId: p.id, newLevel: nl }); } }
    saveJson(h, "qs:stats", stats);

    for (const rw of def.rewards ?? []) this.grantReward(p, rw);

    // Records
    if (dur !== undefined) {
      const rk = `qs:rec:${def.id}`; const existing = world.getDynamicProperty(rk);
      let best = dur;
      if (typeof existing === "string") { try { const er = JSON.parse(existing); if (er.ticks < best) best = er.ticks; } catch { /* ignore */ } }
      if (best === dur) world.setDynamicProperty(rk, JSON.stringify({ playerName: p.name, playerId: p.id, ticks: dur }));
    }

    this.bus.emit("questComplete", { questId: s.questId, playerId: p.id, durationTicks: dur });
  }

  private failQuest(s: ActiveQuest, def: QuestDef, reason: string): void {
    const p = this.findPlayer(s.playerId);
    if (!p) return;
    this.closeQuest(s, p);
    const h = playerHolder(p);
    const failed = loadJson<string[]>(h, "qs:failed", []);
    if (!failed.includes(s.questId)) saveJson(h, "qs:failed", [...failed, s.questId]);
    const stats = this.getStats(p);
    stats.failed++; stats.streak = 0;
    saveJson(h, "qs:stats", stats);
    this.bus.emit("questFail", { questId: s.questId, playerId: p.id, reason });
  }

  private closeQuest(s: ActiveQuest, p: Player): void {
    this.active.delete(`${s.playerId}::${s.questId}`);
    const def = this.defs.get(s.questId);
    if (def) for (const r of def.requirements) {
      if (r.type === "counter") trackerDispatcher.unregister(s.playerId, s.questId, r.id);
    }
    const h = playerHolder(p);
    saveJson(h, "qs:active", loadJson<string[]>(h, "qs:active", []).filter((id) => id !== s.questId));
    clearKey(h, `qs:p:${s.questId}`);
    clearKey(h, `qs:t:${s.questId}`);
  }

  private cleanup(playerId: string): void {
    const prefix = `${playerId}::`;
    for (const k of [...this.active.keys()]) { if (k.startsWith(prefix)) this.active.delete(k); }
    trackerDispatcher.unregisterPlayer(playerId);
    for (const k of [...this.travelAccum.keys()]) { if (k.startsWith(`${playerId}|`)) this.travelAccum.delete(k); }
  }

  private restore(p: Player): void {
    const h = playerHolder(p);
    for (const qid of loadJson<string[]>(h, "qs:active", [])) {
      if (this.active.has(`${p.id}::${qid}`)) continue;
      const def = this.defs.get(qid);
      if (!def) continue;
      const raw = loadJson<Record<string, ReqProgress>>(h, `qs:p:${qid}`, {});
      const progress = new Map<string, ReqProgress>();
      for (const r of def.requirements) progress.set(r.id, raw[r.id] ?? { count: 0, completed: false });
      this.active.set(`${p.id}::${qid}`, { questId: qid, playerId: p.id, progress });
      for (const r of def.requirements) {
        if (r.type !== "counter") continue;
        trackerDispatcher.register(p.id, qid, r.id, r.tracker, (ev) => {
          this.handleTrackerMatch(p.id, qid, r.id, ev);
        });
      }
    }
  }

  private isVisible(r: RequirementDef, s: ActiveQuest): boolean {
    if (!r.after?.length) return true;
    return r.after.every((dep) => s.progress.get(dep)?.completed === true);
  }

  grantReward(p: Player, rw: { type: string; itemTypeId?: string; amount?: number; command?: string; grant?: (pl: Player) => void; title?: string }): void {
    switch (rw.type) {
      case "item": { const inv = p.getComponent("inventory"); inv?.container?.addItem(new ItemStack(rw.itemTypeId!, rw.amount ?? 1)); break; }
      case "command": p.dimension.runCommand(rw.command!.replace("{player}", `"${p.name}"`)); break;
      case "xp": { /* xp handled in completeQuest */ break; }
      case "title": {
        if (rw.title) { const s = this.getStats(p); if (!s.unlockedTitles.includes(rw.title)) { s.unlockedTitles.push(rw.title); saveJson(playerHolder(p), "qs:stats", s); } }
        break;
      }
      case "custom": rw.grant?.(p); break;
    }
  }

  findPlayer(id: string): Player | undefined { return world.getAllPlayers().find((pl) => pl.id === id); }
}

function allDone(def: QuestDef, s: ActiveQuest): boolean {
  return def.requirements.every((r) => s.progress.get(r.id)?.completed === true);
}
