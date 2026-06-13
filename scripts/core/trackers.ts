import { world, system, PlayerInventoryType } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import type { TrackerDef } from "./types";

// ── World event ───────────────────────────────────────────────────────
export type WorldEvent =
  | { kind: "entity_kill";      playerId: string; entityTypeId: string }
  | { kind: "block_break";      playerId: string; blockTypeId: string }
  | { kind: "block_place";      playerId: string; blockTypeId: string }
  | { kind: "item_collect";     playerId: string; itemTypeId: string; delta: number }
  | { kind: "item_use";         playerId: string; itemTypeId: string }
  | { kind: "item_consume";     playerId: string; itemTypeId: string }
  | { kind: "interact_entity";  playerId: string; entityTypeId: string }
  | { kind: "dimension_change"; playerId: string; toDimension: string }
  | { kind: "npc_interact";     playerId: string; npcTags: string[]; targetId: string };

// ── Handler keyed by (playerId, questId, reqId) ──────────────────────
export type TrackerHandler = (ev: WorldEvent) => void;

// ── Dispatcher ────────────────────────────────────────────────────────
type HandlerMap = Map<string, Set<TrackerHandler>>; // key: `${playerId}|${questId}|${reqId}`

class TrackerDispatcher {
  private handlers: HandlerMap = new Map();
  private itemAccum: Record<string, Map<string, number>> = {};
  private flushPending = false;
  // custom unsubs: key = `${playerId}|${questId}|${reqId}`
  private customUnsubs = new Map<string, () => void>();

  init(): void {
    world.afterEvents.playerBreakBlock.subscribe((ev) => this.dispatch({
      kind: "block_break", playerId: ev.player.id,
      blockTypeId: ev.brokenBlockPermutation.type.id,
    }));

    world.afterEvents.playerPlaceBlock.subscribe((ev) => this.dispatch({
      kind: "block_place", playerId: ev.player.id, blockTypeId: ev.block.typeId,
    }));

    world.afterEvents.entityDie.subscribe((ev) => {
      const k = ev.damageSource.damagingEntity;
      if (!k || k.typeId !== "minecraft:player") return;
      this.dispatch({ kind: "entity_kill", playerId: k.id, entityTypeId: ev.deadEntity.typeId });
    });

    world.afterEvents.itemUse.subscribe((ev) => {
      if (ev.source.typeId !== "minecraft:player") return;
      this.dispatch({ kind: "item_use", playerId: ev.source.id, itemTypeId: ev.itemStack.typeId });
    });

    world.afterEvents.itemCompleteUse.subscribe((ev) => {
      if (ev.source.typeId !== "minecraft:player") return;
      this.dispatch({ kind: "item_consume", playerId: ev.source.id, itemTypeId: ev.itemStack.typeId });
    });

    world.afterEvents.playerInteractWithEntity.subscribe((ev) => {
      const tags = ev.target.getTags();
      if (tags.length > 0) {
        this.dispatch({ kind: "npc_interact", playerId: ev.player.id, npcTags: tags, targetId: ev.target.id });
      }
      this.dispatch({ kind: "interact_entity", playerId: ev.player.id, entityTypeId: ev.target.typeId });
    });

    world.afterEvents.playerDimensionChange.subscribe((ev) => {
      this.dispatch({ kind: "dimension_change", playerId: ev.player.id, toDimension: ev.toDimension.id });
    });

    // item_collect with anti-exploit delta
    world.afterEvents.playerInventoryItemChange.subscribe((ev) => {
      if (ev.inventoryType !== PlayerInventoryType.Inventory) return;
      const bt = ev.beforeItemStack?.typeId; const ba = ev.beforeItemStack?.amount ?? 0;
      const at = ev.itemStack?.typeId;       const aa = ev.itemStack?.amount ?? 0;
      const types = new Set([bt, at].filter(Boolean) as string[]);
      const pid = ev.player.id;
      for (const t of types) {
        let d = 0;
        if (bt === t) d -= ba;
        if (at === t) d += aa;
        if (d === 0) continue;
        if (!this.itemAccum[pid]) this.itemAccum[pid] = new Map();
        const m = this.itemAccum[pid];
        m.set(t, (m.get(t) ?? 0) + d);
      }
      if (!this.flushPending) {
        this.flushPending = true;
        system.run(() => this.flush());
      }
    });
  }

  private flush(): void {
    this.flushPending = false;
    const acc = this.itemAccum; this.itemAccum = {};
    for (const pid of Object.keys(acc)) {
      for (const [item, delta] of acc[pid]) {
        if (delta <= 0) continue;
        this.dispatch({ kind: "item_collect", playerId: pid, itemTypeId: item, delta });
      }
    }
  }

  private dispatch(ev: WorldEvent): void {
    for (const [key, set] of this.handlers) {
      if (!key.startsWith(ev.playerId + "|")) continue;
      for (const h of set) {
        try { h(ev); } catch { /* isolate */ }
      }
    }
  }

  /** Register a tracker handler for a specific player+quest+requirement */
  register(playerId: string, questId: string, reqId: string, tracker: TrackerDef, handler: TrackerHandler): void {
    const key = `${playerId}|${questId}|${reqId}`;
    if (!this.handlers.has(key)) this.handlers.set(key, new Set());
    this.handlers.get(key)!.add(handler);

    // Custom tracker lifecycle
    if (tracker.kind === "custom") {
      const unsub = tracker.subscribe(playerId, (delta = 1) => {
        handler({ kind: "custom" as any, playerId, delta } as any);
      });
      this.customUnsubs.set(key, unsub);
    }
  }

  unregister(playerId: string, questId: string, reqId: string): void {
    const key = `${playerId}|${questId}|${reqId}`;
    this.handlers.delete(key);
    this.customUnsubs.get(key)?.();
    this.customUnsubs.delete(key);
  }

  unregisterPlayer(playerId: string): void {
    const prefix = playerId + "|";
    for (const key of [...this.handlers.keys()]) {
      if (key.startsWith(prefix)) {
        this.customUnsubs.get(key)?.();
        this.customUnsubs.delete(key);
        this.handlers.delete(key);
      }
    }
    delete this.itemAccum[playerId];
  }
}

export const trackerDispatcher = new TrackerDispatcher();
