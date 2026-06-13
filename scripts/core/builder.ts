import type { QuestDef, RequirementDef, RewardDef, TrackerDef } from "./types";

// ── Requirement helpers (opts for id & showCondition) ─────────────────
interface ReqOpts { id?: string; after?: string[]; }

function mkCounter(id: string, tracker: TrackerDef, target: number, label?: string, opts?: ReqOpts): RequirementDef {
  return { id: opts?.id ?? id, type: "counter", tracker, target, label: label ?? id, after: opts?.after };
}

export function kill(entityTypeId: string, target: number, label?: string, opts?: ReqOpts): RequirementDef {
  return mkCounter(`kill_${entityTypeId.replace("minecraft:", "")}`, { kind: "entity_kill", entityTypeId }, target, label, opts);
}
export function breakBlock(blockTypeId: string, target: number, label?: string, opts?: ReqOpts): RequirementDef {
  return mkCounter(`break_${blockTypeId.replace("minecraft:", "")}`, { kind: "block_break", blockTypeId }, target, label, opts);
}
export function placeBlock(blockTypeId: string, target: number, label?: string, opts?: ReqOpts): RequirementDef {
  return mkCounter(`place_${blockTypeId.replace("minecraft:", "")}`, { kind: "block_place", blockTypeId }, target, label, opts);
}
export function collect(itemTypeId: string, target: number, label?: string, opts?: ReqOpts): RequirementDef {
  return mkCounter(`collect_${itemTypeId.replace("minecraft:", "")}`, { kind: "item_collect", itemTypeId }, target, label, opts);
}
export function useItem(itemTypeId: string, target: number, label?: string, opts?: ReqOpts): RequirementDef {
  return mkCounter(`use_${itemTypeId.replace("minecraft:", "")}`, { kind: "item_use", itemTypeId }, target, label, opts);
}
export function consumeItem(itemTypeId: string, target: number, label?: string, opts?: ReqOpts): RequirementDef {
  return mkCounter(`consume_${itemTypeId.replace("minecraft:", "")}`, { kind: "item_consume", itemTypeId }, target, label, opts);
}
export function interactEntity(entityTypeId: string, target: number, label?: string, opts?: ReqOpts): RequirementDef {
  return mkCounter(`interact_${entityTypeId.replace("minecraft:", "")}`, { kind: "interact_entity", entityTypeId }, target, label, opts);
}
export function changeDim(dimension: string, label?: string, opts?: ReqOpts): RequirementDef {
  return mkCounter(`dim_${dimension.replace("minecraft:", "")}`, { kind: "dimension_change", dimension }, 1, label, opts);
}
export function travelDistance(distance: number, label?: string, opts?: ReqOpts): RequirementDef {
  return mkCounter("travel", { kind: "travel_distance", distance }, 1, label ?? `Travel ${distance} blocks`, opts);
}
export function reachLocation(x: number, y: number, z: number, dimension?: string, radius?: number, label?: string, opts?: ReqOpts): RequirementDef {
  return mkCounter(`loc_${x}_${y}_${z}`, { kind: "reach_location", x, y, z, dimension, radius: radius ?? 16 }, 1, label ?? `Reach (${x},${y},${z})`, opts);
}
export function deliver(itemTypeId: string, amount: number, npcTag?: string, label?: string, opts?: ReqOpts): RequirementDef {
  return { id: opts?.id ?? `deliver_${itemTypeId.replace("minecraft:", "")}`, type: "deliver", itemTypeId, amount, npcTag, label, after: opts?.after };
}
export function check(id: string, fn: (playerId: string) => boolean, label?: string, opts?: ReqOpts): RequirementDef {
  return { id, type: "check", check: fn, label, after: opts?.after };
}

// ── Reward helpers ────────────────────────────────────────────────────
export function itemReward(itemTypeId: string, amount: number): RewardDef {
  return { type: "item", itemTypeId, amount };
}
export function cmdReward(command: string): RewardDef {
  return { type: "command", command };
}
export function xpReward(amount: number): RewardDef {
  return { type: "xp", amount };
}
export function titleReward(title: string): RewardDef {
  return { type: "title", title };
}

// ── Builder ───────────────────────────────────────────────────────────
export class QuestBuilder {
  private d: any = { requirements: [], rewards: [] };
  constructor(id: string) { this.d.id = id; }

  title(t: string): this { this.d.title = t; return this; }
  desc(d: string): this { this.d.description = d; return this; }
  category(c: string): this { this.d.category = c; return this; }
  xp(x: number): this { this.d.xp = x; return this; }
  timeLimit(t: number): this { this.d.timeLimit = t; return this; }
  repeatable(cd: number): this { this.d.repeatable = { cooldownTicks: cd }; return this; }
  shared(): this { this.d.shared = true; return this; }
  minLevel(l: number): this { this.d.minLevel = l; return this; }
  sortOrder(n: number): this { this.d.sortOrder = n; return this; }
  location(x: number, y: number, z: number, dim?: string, r = 16): this { this.d.location = { x, y, z, dimension: dim, radius: r }; return this; }
  requires(ids: string[]): this { this.d.requires = ids; return this; }
  objective(r: RequirementDef): this { this.d.requirements.push(r); return this; }
  reward(r: RewardDef): this { this.d.rewards.push(r); return this; }
  failCondition(id: string, check: (pid: string) => boolean, reason?: string): this {
    if (!this.d.failConditions) this.d.failConditions = [];
    this.d.failConditions.push({ id, check, reason }); return this;
  }
  build(): QuestDef {
    if (!this.d.title) throw new Error(`[Builder] Quest "${this.d.id}" missing title.`);
    return this.d as QuestDef;
  }
}

export function quest(id: string): QuestBuilder { return new QuestBuilder(id); }
