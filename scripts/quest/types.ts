import type { Player } from "@minecraft/server";

export type TrackerDefinition =
  | { type: "entity_kill"; entityTypeId: string }
  | { type: "block_break"; blockTypeId: string }
  | { type: "item_collect"; itemTypeId: string }
  | { type: "custom"; subscribe: (playerId: string, emit: (delta?: number) => void) => () => void };

export interface CounterRequirement {
  id: string;
  type: "counter";
  tracker: TrackerDefinition;
  target: number;
  label?: string;
  showCondition?: string[];
}

export interface CheckRequirement {
  id: string;
  type: "check";
  check: (playerId: string) => boolean;
  label?: string;
  showCondition?: string[];
}

export type RequirementDefinition = CounterRequirement | CheckRequirement;

export interface FailCondition {
  id: string;
  check: (playerId: string) => boolean;
  reason?: string;
}

export type RewardDefinition =
  | { type: "item"; itemTypeId: string; amount: number }
  | { type: "command"; command: string }
  | { type: "custom"; grant: (player: Player) => void };

export interface QuestDefinition {
  id: string;
  title: string;
  description?: string;
  requirements: RequirementDefinition[];
  failConditions?: FailCondition[];
  rewards?: RewardDefinition[];
  timeLimit?: number;                       // max duration in ticks; undefined = no limit
  repeatable?: { cooldownTicks: number };   // if set, quest can be replayed after cooldown
}

export interface RequirementProgress {
  count: number;
  completed: boolean;
}

export interface ActiveQuestState {
  questId: string;
  playerId: string;
  progress: Map<string, RequirementProgress>;
}

export interface PlayerStats {
  completed: number;
  failed: number;
  streak: number;
  bestStreak: number;
}

export type TrackerEvent =
  | { type: "entity_kill"; entityTypeId: string; playerId: string }
  | { type: "block_break"; blockTypeId: string; playerId: string }
  | { type: "item_collect"; itemTypeId: string; playerId: string };
