import type { Player } from "@minecraft/server";

// ── Tracker: typed discriminated union ────────────────────────────────
export type TrackerDef =
  | { kind: "entity_kill";      entityTypeId: string }
  | { kind: "block_break";      blockTypeId: string }
  | { kind: "block_place";      blockTypeId: string }
  | { kind: "item_collect";     itemTypeId: string }
  | { kind: "item_use";         itemTypeId: string }
  | { kind: "item_consume";     itemTypeId: string }
  | { kind: "interact_entity";  entityTypeId: string }
  | { kind: "dimension_change"; dimension: string }
  | { kind: "travel_distance";  distance: number }
  | { kind: "reach_location";   x: number; y: number; z: number; dimension?: string; radius?: number }
  | { kind: "custom";           subscribe: (playerId: string, emit: (delta?: number) => void) => () => void };

export type TrackerKind = TrackerDef["kind"];

// ── Requirements ──────────────────────────────────────────────────────
export interface CounterReq {
  id: string; type: "counter"; tracker: TrackerDef; target: number;
  label?: string; after?: string[];
}

export interface CheckReq {
  id: string; type: "check"; check: (playerId: string) => boolean;
  label?: string; after?: string[];
}

export interface DeliverReq {
  id: string; type: "deliver"; itemTypeId: string; amount: number; npcTag?: string;
  label?: string; after?: string[];
}

export type RequirementDef = CounterReq | CheckReq | DeliverReq;

// ── Rewards ───────────────────────────────────────────────────────────
export type RewardDef =
  | { type: "item";    itemTypeId: string; amount: number }
  | { type: "command"; command: string }
  | { type: "xp";      amount: number }
  | { type: "title";   title: string }
  | { type: "custom";  grant: (player: Player) => void };

// ── Quest ─────────────────────────────────────────────────────────────
export interface QuestDef {
  id: string; title: string; description?: string;
  category?: "story" | "side" | "daily" | "weekly" | "community" | "season" | "procedural" | "custom";
  requirements: RequirementDef[];
  failConditions?: { id: string; check: (playerId: string) => boolean; reason?: string }[];
  rewards?: RewardDef[];
  xp?: number;
  requires?: string[];
  minLevel?: number;
  timeLimit?: number;
  repeatable?: { cooldownTicks: number };
  shared?: boolean;
  location?: { x: number; y: number; z: number; dimension?: string; radius?: number };
  sortOrder?: number;
}

// ── Runtime ───────────────────────────────────────────────────────────
export interface ReqProgress { count: number; completed: boolean; }
export interface ActiveQuest { questId: string; playerId: string; progress: Map<string, ReqProgress>; }

export interface PlayerStats {
  completed: number; failed: number; streak: number; bestStreak: number;
  xp: number; level: number;
  unlockedTitles: string[];
}

// ── Party ─────────────────────────────────────────────────────────────
export interface PartyState { id: string; leaderId: string; memberIds: string[]; }
