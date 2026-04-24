import type { Player } from "@minecraft/server";
import type { RequirementProgress, PlayerStats } from "./types";

const DP_ACTIVE    = "qs:active";
const DP_COMPLETED = "qs:completed";
const DP_FAILED    = "qs:failed";
const DP_STATS     = "qs:stats";

const progressKey  = (questId: string): string => `qs:p:${questId}`;
const startTimeKey = (questId: string): string => `qs:t:${questId}`;
const cooldownKey  = (questId: string): string => `qs:cd:${questId}`;

function readStringArray(player: Player, key: string): string[] {
  const raw = player.getDynamicProperty(key);
  if (typeof raw !== "string") return [];
  try {
    return JSON.parse(raw) as string[];
  } catch {
    return [];
  }
}

function writeStringArray(player: Player, key: string, arr: string[]): void {
  player.setDynamicProperty(key, JSON.stringify(arr));
}

export function loadActiveQuestIds(player: Player): string[] {
  return readStringArray(player, DP_ACTIVE);
}

export function loadCompletedQuestIds(player: Player): string[] {
  return readStringArray(player, DP_COMPLETED);
}

export function loadFailedQuestIds(player: Player): string[] {
  return readStringArray(player, DP_FAILED);
}

export function saveActiveQuestIds(player: Player, ids: string[]): void {
  writeStringArray(player, DP_ACTIVE, ids);
}

export function saveCompletedQuestIds(player: Player, ids: string[]): void {
  writeStringArray(player, DP_COMPLETED, ids);
}

export function saveFailedQuestIds(player: Player, ids: string[]): void {
  writeStringArray(player, DP_FAILED, ids);
}

export type PersistedProgress = Record<string, { count: number; completed: boolean }>;

export function loadQuestProgress(player: Player, questId: string): PersistedProgress {
  const raw = player.getDynamicProperty(progressKey(questId));
  if (typeof raw !== "string") return {};
  try {
    return JSON.parse(raw) as PersistedProgress;
  } catch {
    return {};
  }
}

export function saveQuestProgress(
  player: Player,
  questId: string,
  progress: Map<string, RequirementProgress>,
): void {
  const obj: PersistedProgress = {};
  for (const [id, prog] of progress) {
    obj[id] = { count: prog.count, completed: prog.completed };
  }
  player.setDynamicProperty(progressKey(questId), JSON.stringify(obj));
}

export function clearQuestProgress(player: Player, questId: string): void {
  player.setDynamicProperty(progressKey(questId), "{}");
}

export function loadPlayerStats(player: Player): PlayerStats {
  const raw = player.getDynamicProperty(DP_STATS);
  if (typeof raw !== "string") return { completed: 0, failed: 0, streak: 0, bestStreak: 0 };
  try {
    return JSON.parse(raw) as PlayerStats;
  } catch {
    return { completed: 0, failed: 0, streak: 0, bestStreak: 0 };
  }
}

export function savePlayerStats(player: Player, stats: PlayerStats): void {
  player.setDynamicProperty(DP_STATS, JSON.stringify(stats));
}

export function loadQuestStartTime(player: Player, questId: string): number | undefined {
  const val = player.getDynamicProperty(startTimeKey(questId));
  return typeof val === "number" ? val : undefined;
}

export function saveQuestStartTime(player: Player, questId: string, tick: number): void {
  player.setDynamicProperty(startTimeKey(questId), tick);
}

export function clearQuestStartTime(player: Player, questId: string): void {
  player.setDynamicProperty(startTimeKey(questId), undefined);
}

export function loadQuestCooldown(player: Player, questId: string): number | undefined {
  const val = player.getDynamicProperty(cooldownKey(questId));
  return typeof val === "number" ? val : undefined;
}

export function saveQuestCooldown(player: Player, questId: string, endsAt: number): void {
  player.setDynamicProperty(cooldownKey(questId), endsAt);
}

export function clearQuestCooldown(player: Player, questId: string): void {
  player.setDynamicProperty(cooldownKey(questId), undefined);
}
