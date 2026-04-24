import { world, system, ItemStack } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import type {
  QuestDefinition,
  RequirementDefinition,
  ActiveQuestState,
  RequirementProgress,
  TrackerEvent,
  RewardDefinition,
  PlayerStats,
} from "./types";
import {
  loadActiveQuestIds,
  loadCompletedQuestIds,
  loadFailedQuestIds,
  saveActiveQuestIds,
  saveCompletedQuestIds,
  saveFailedQuestIds,
  loadQuestProgress,
  saveQuestProgress,
  clearQuestProgress,
  loadPlayerStats,
  savePlayerStats,
  loadQuestStartTime,
  saveQuestStartTime,
  clearQuestStartTime,
  loadQuestCooldown,
  saveQuestCooldown,
  clearQuestCooldown,
} from "./persistence";

const ACTIONBAR_TICK = 20;

export class QuestManager {
  private activeStates = new Map<string, ActiveQuestState>();
  private definitions  = new Map<string, QuestDefinition>();
  private customUnsubs = new Map<string, () => void>();
  private intervalId: number | undefined;

  constructor(defs: readonly QuestDefinition[]) {
    for (const def of defs) {
      this.definitions.set(def.id, def);
    }
  }

  init(): void {
    this.intervalId = system.runInterval(() => this.tick(), ACTIONBAR_TICK);

    world.afterEvents.playerSpawn.subscribe((ev) => {
      this.restorePlayerQuests(ev.player);
    });

    world.afterEvents.playerBreakBlock.subscribe((ev) => {
      this.handleTrackerEvent({ type: "block_break", blockTypeId: ev.brokenBlockPermutation.type.id, playerId: ev.player.id });
    });

    world.afterEvents.entityDie.subscribe((ev) => {
      const killer = ev.damageSource.damagingEntity;
      if (killer === undefined || killer.typeId !== "minecraft:player") return;
      this.handleTrackerEvent({ type: "entity_kill", entityTypeId: ev.deadEntity.typeId, playerId: killer.id });
    });

    system.run(() => {
      for (const player of world.getAllPlayers()) {
        this.restorePlayerQuests(player);
      }
    });
  }

  startQuest(player: Player, questId: string): ActiveQuestState {
    const def = this.definitions.get(questId);
    if (def === undefined) throw new Error(`[QuestManager] Unknown quest: "${questId}"`);

    const key = `${player.id}::${questId}`;
    const existing = this.activeStates.get(key);
    if (existing !== undefined) return existing;

    const progress = new Map<string, RequirementProgress>();
    for (const req of def.requirements) {
      progress.set(req.id, { count: 0, completed: false });
    }

    const state: ActiveQuestState = { questId, playerId: player.id, progress };
    this.activeStates.set(key, state);

    const activeIds = loadActiveQuestIds(player);
    if (!activeIds.includes(questId)) {
      saveActiveQuestIds(player, [...activeIds, questId]);
    }
    saveQuestProgress(player, questId, progress);
    saveQuestStartTime(player, questId, system.currentTick);
    this.subscribeCustomTrackers(player.id, def);

    return state;
  }

  cancelQuest(player: Player, questId: string): void {
    if (!this.activeStates.has(`${player.id}::${questId}`)) return;
    this.activeStates.delete(`${player.id}::${questId}`);
    this.clearTrackers(player.id, questId);
    saveActiveQuestIds(player, loadActiveQuestIds(player).filter((id) => id !== questId));
    clearQuestProgress(player, questId);
    clearQuestStartTime(player, questId);
  }

  resetQuest(player: Player, questId: string): void {
    this.cancelQuest(player, questId);
    saveCompletedQuestIds(player, loadCompletedQuestIds(player).filter((id) => id !== questId));
    saveFailedQuestIds(player, loadFailedQuestIds(player).filter((id) => id !== questId));
    clearQuestCooldown(player, questId);
    this.startQuest(player, questId);
  }

  forceComplete(player: Player, questId: string): void {
    const key = `${player.id}::${questId}`;
    let state = this.activeStates.get(key);
    if (state === undefined) state = this.startQuest(player, questId);
    const def = this.definitions.get(questId);
    if (def === undefined) return;
    for (const req of def.requirements) {
      const prog = state.progress.get(req.id);
      if (prog === undefined) continue;
      prog.completed = true;
      if (req.type === "counter") prog.count = req.target;
    }
    this.completeQuest(state, def);
  }

  getActiveQuests(playerId: string): ActiveQuestState[] {
    return [...this.activeStates.values()].filter((s) => s.playerId === playerId);
  }

  getCompletedQuestIds(player: Player): string[] {
    return loadCompletedQuestIds(player);
  }

  getFailedQuestIds(player: Player): string[] {
    return loadFailedQuestIds(player);
  }

  getPlayerStats(player: Player): PlayerStats {
    return loadPlayerStats(player);
  }

  getTimeRemaining(player: Player, questId: string): number | undefined {
    const def = this.definitions.get(questId);
    if (def?.timeLimit === undefined) return undefined;
    const startTime = loadQuestStartTime(player, questId);
    if (startTime === undefined) return undefined;
    return Math.max(0, def.timeLimit - (system.currentTick - startTime));
  }

  getCooldownRemaining(player: Player, questId: string): number {
    const endsAt = loadQuestCooldown(player, questId);
    if (endsAt === undefined) return 0;
    return Math.max(0, endsAt - system.currentTick);
  }

  hasQuestHistory(player: Player): boolean {
    return (
      loadActiveQuestIds(player).length > 0 ||
      loadCompletedQuestIds(player).length > 0 ||
      loadFailedQuestIds(player).length > 0
    );
  }

  private restorePlayerQuests(player: Player): void {
    for (const questId of loadActiveQuestIds(player)) {
      if (this.activeStates.has(`${player.id}::${questId}`)) continue;
      const def = this.definitions.get(questId);
      if (def === undefined) continue;

      const persisted = loadQuestProgress(player, questId);
      const progress  = new Map<string, RequirementProgress>();
      for (const req of def.requirements) {
        const saved = persisted[req.id];
        progress.set(req.id, saved ?? { count: 0, completed: false });
      }

      const state: ActiveQuestState = { questId, playerId: player.id, progress };
      this.activeStates.set(`${player.id}::${questId}`, state);
      this.subscribeCustomTrackers(player.id, def);
    }
  }

  private subscribeCustomTrackers(playerId: string, def: QuestDefinition): void {
    for (const req of def.requirements) {
      if (req.type !== "counter" || req.tracker.type !== "custom") continue;
      const key = `${playerId}::${def.id}::${req.id}`;
      if (this.customUnsubs.has(key)) continue;
      const unsub = req.tracker.subscribe(playerId, (delta = 1) => this.emitCustomProgress(playerId, def.id, req.id, delta));
      this.customUnsubs.set(key, unsub);
    }
  }

  private clearTrackers(playerId: string, questId: string): void {
    const prefix = `${playerId}::${questId}::`;
    for (const key of [...this.customUnsubs.keys()]) {
      if (key.startsWith(prefix)) {
        this.customUnsubs.get(key)!();
        this.customUnsubs.delete(key);
      }
    }
  }

  private emitCustomProgress(playerId: string, questId: string, requirementId: string, delta: number): void {
    const state = this.activeStates.get(`${playerId}::${questId}`);
    if (state === undefined) return;
    const def = this.definitions.get(questId);
    if (def === undefined) return;
    const req = def.requirements.find((r) => r.id === requirementId);
    if (req === undefined || !this.isRequirementVisible(req, state)) return;
    this.advanceRequirement(state, def, requirementId, delta);
  }

  private handleTrackerEvent(event: TrackerEvent): void {
    const snapshot = [...this.activeStates.values()].filter((s) => s.playerId === event.playerId);

    for (const state of snapshot) {
      const def = this.definitions.get(state.questId);
      if (def === undefined) continue;

      for (const req of def.requirements) {
        if (req.type !== "counter") continue;
        if (!this.isRequirementVisible(req, state)) continue;

        let matches = false;
        switch (event.type) {
          case "entity_kill": matches = req.tracker.type === "entity_kill" && req.tracker.entityTypeId === event.entityTypeId; break;
          case "block_break": matches = req.tracker.type === "block_break" && req.tracker.blockTypeId === event.blockTypeId; break;
          case "item_collect": matches = req.tracker.type === "item_collect" && req.tracker.itemTypeId === event.itemTypeId; break;
        }

        if (!matches) continue;
        this.advanceRequirement(state, def, req.id, 1);
        if (!this.activeStates.has(`${state.playerId}::${state.questId}`)) break;
      }
    }
  }

  private isRequirementVisible(req: RequirementDefinition, state: ActiveQuestState): boolean {
    if (!req.showCondition?.length) return true;
    return req.showCondition.every((depId) => state.progress.get(depId)?.completed === true);
  }

  private advanceRequirement(state: ActiveQuestState, def: QuestDefinition, requirementId: string, delta: number): void {
    const prog = state.progress.get(requirementId);
    if (prog === undefined || prog.completed) return;

    const req = def.requirements.find((r) => r.id === requirementId);
    if (req === undefined || req.type !== "counter") return;

    prog.count = Math.min(prog.count + delta, req.target);
    if (prog.count >= req.target) prog.completed = true;

    const player = this.findPlayer(state.playerId);
    if (player !== undefined) {
      saveQuestProgress(player, state.questId, state.progress);
    }

    if (def.requirements.every((r) => state.progress.get(r.id)?.completed === true)) {
      this.completeQuest(state, def);
    }
  }

  private closeQuest(state: ActiveQuestState, player: Player): void {
    this.activeStates.delete(`${state.playerId}::${state.questId}`);
    this.clearTrackers(state.playerId, state.questId);
    saveActiveQuestIds(player, loadActiveQuestIds(player).filter((id) => id !== state.questId));
    clearQuestProgress(player, state.questId);
  }

  private completeQuest(state: ActiveQuestState, def: QuestDefinition): void {
    const player = this.findPlayer(state.playerId);
    if (player === undefined) return;

    this.closeQuest(state, player);
    clearQuestStartTime(player, def.id);

    const completed = loadCompletedQuestIds(player);
    if (!completed.includes(state.questId)) {
      saveCompletedQuestIds(player, [...completed, state.questId]);
    }

    if (def.repeatable !== undefined) {
      saveQuestCooldown(player, def.id, system.currentTick + def.repeatable.cooldownTicks);
    }

    const stats = loadPlayerStats(player);
    stats.completed++;
    stats.streak++;
    if (stats.streak > stats.bestStreak) stats.bestStreak = stats.streak;
    savePlayerStats(player, stats);

    for (const reward of def.rewards ?? []) {
      this.grantReward(player, reward);
    }

    player.onScreenDisplay.setTitle("§a§lQUEST COMPLETE!", {
      subtitle: `§f${def.title}`,
      fadeInDuration: 5,
      stayDuration: 50,
      fadeOutDuration: 10,
    });
    player.sendMessage(`§aâœ” §lQuest complete!§r §e${def.title}`);

  }

  private failQuest(state: ActiveQuestState, def: QuestDefinition, reason: string): void {
    const player = this.findPlayer(state.playerId);
    if (player === undefined) return;

    this.closeQuest(state, player);
    clearQuestStartTime(player, def.id);

    const failed = loadFailedQuestIds(player);
    if (!failed.includes(state.questId)) {
      saveFailedQuestIds(player, [...failed, state.questId]);
    }

    const stats = loadPlayerStats(player);
    stats.failed++;
    stats.streak = 0;
    savePlayerStats(player, stats);

    player.onScreenDisplay.setTitle("§c§lQUEST FAILED", {
      subtitle: `§f${def.title}§r â€” §c${reason}`,
      fadeInDuration: 5,
      stayDuration: 50,
      fadeOutDuration: 10,
    });
    player.sendMessage(`§c✘ §lQuest failed!§r §e${def.title} — ${reason}`);

  }

  private grantReward(player: Player, reward: RewardDefinition): void {
    switch (reward.type) {
      case "item": {
        const inv = player.getComponent("inventory");
        inv?.container?.addItem(new ItemStack(reward.itemTypeId, reward.amount));
        break;
      }
      case "command":
        player.dimension.runCommand(
          reward.command.replace("{player}", `"${player.name}"`),
        );
        break;
      case "custom":
        reward.grant(player);
        break;
    }
  }

  private tick(): void {
    const snapshot = [...this.activeStates.values()];

    for (const state of snapshot) {
      if (!this.activeStates.has(`${state.playerId}::${state.questId}`)) continue;
      const def = this.definitions.get(state.questId);
      if (def === undefined) continue;
      const player = this.findPlayer(state.playerId);
      if (player === undefined) continue;

      if (def.failConditions?.some((fc) => {
        if (!fc.check(state.playerId)) return false;
        this.failQuest(state, def, fc.reason ?? "Fail condition triggered");
        return true;
      })) continue;

      if (def.timeLimit !== undefined) {
        const startTime = loadQuestStartTime(player, def.id);
        if (startTime !== undefined && (system.currentTick - startTime) >= def.timeLimit) {
          this.failQuest(state, def, "Time ran out");
          continue;
        }
      }

      for (const req of def.requirements) {
        if (req.type !== "check") continue;
        const prog = state.progress.get(req.id);
        if (prog === undefined || prog.completed) continue;
        if (!this.isRequirementVisible(req, state)) continue;
        if (req.check(state.playerId)) {
          prog.completed = true;
          saveQuestProgress(player, state.questId, state.progress);
          if (def.requirements.every((r) => state.progress.get(r.id)?.completed === true)) {
            this.completeQuest(state, def);
            break;
          }
        }
      }

      if (!this.activeStates.has(`${state.playerId}::${state.questId}`)) continue;
      this.updateActionBar(player, state, def);
    }

    for (const player of world.getAllPlayers()) {
      for (const questId of loadCompletedQuestIds(player)) {
        const def = this.definitions.get(questId);
        if (def?.repeatable === undefined) continue;
        const endsAt = loadQuestCooldown(player, questId);
        if (endsAt === undefined || system.currentTick < endsAt) continue;
        clearQuestCooldown(player, questId);
        saveCompletedQuestIds(player, loadCompletedQuestIds(player).filter((id) => id !== questId));
        this.startQuest(player, questId);
        player.sendMessage(`§6[Quests]§r §e${def.title}§r is ready â€” repeating now!`);
      }
    }
  }

  private updateActionBar(player: Player, state: ActiveQuestState, def: QuestDefinition): void {
    const parts: string[] = [];

    for (const req of def.requirements) {
      const prog = state.progress.get(req.id);
      if (prog === undefined || prog.completed) continue;
      if (!this.isRequirementVisible(req, state)) continue;
      if (req.type === "counter") {
        parts.push(`§e${def.title}§f: §a${prog.count}§f/§a${req.target}§r`);
      }
    }

    if (def.timeLimit !== undefined) {
      const remaining = this.getTimeRemaining(player, def.id);
      if (remaining !== undefined) {
        const secs = Math.ceil(remaining / 20);
        const mins = Math.floor(secs / 60);
        const s    = secs % 60;
        const color = remaining < 20 * 60 ? "§c" : "§e";
        parts.push(`${color}⏱ ${mins}:${(s < 10 ? "0" : "") + s}§r`);
      }
    }

    if (parts.length > 0) {
      player.onScreenDisplay.setActionBar(parts.join("  §f|  "));
    }
  }

  private findPlayer(playerId: string): Player | undefined {
    for (const player of world.getAllPlayers()) {
      if (player.id === playerId) return player;
    }
    return undefined;
  }
}
