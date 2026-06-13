export interface QuestStartPayload    { questId: string; playerId: string; }
export interface QuestProgressPayload  { questId: string; playerId: string; requirementId: string; count: number; target: number; }
export interface QuestCompletePayload  { questId: string; playerId: string; durationTicks?: number; }
export interface QuestFailPayload      { questId: string; playerId: string; reason: string; }
export interface QuestAbandonPayload   { questId: string; playerId: string; }
export interface LevelUpPayload        { playerId: string; newLevel: number; }
export interface AchievementUnlockPayload { achievementId: string; playerId: string; title: string; }

export type EventMap = {
  questStart:        QuestStartPayload;
  questProgress:     QuestProgressPayload;
  questComplete:     QuestCompletePayload;
  questFail:         QuestFailPayload;
  questAbandon:      QuestAbandonPayload;
  levelUp:           LevelUpPayload;
  achievementUnlock: AchievementUnlockPayload;
};

export type EventName = keyof EventMap;
type Cb<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<EventName, Set<Cb<any>>>();

  on<E extends EventName>(event: E, cb: Cb<EventMap[E]>): () => void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(cb);
    return () => { this.listeners.get(event)?.delete(cb); };
  }

  emit<E extends EventName>(event: E, payload: EventMap[E]): void {
    for (const cb of this.listeners.get(event) ?? []) {
      try { cb(payload); } catch { /* isolate */ }
    }
  }

  clear(): void { this.listeners.clear(); }
}
