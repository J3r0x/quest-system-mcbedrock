// Unified property store. Single chunking impl shared by player & world.
import { world } from "@minecraft/server";
import type { Player } from "@minecraft/server";

const MAX_CHUNK = 30_000;

export interface PropertyHolder {
  getDynamicProperty(key: string): string | number | boolean | undefined;
  setDynamicProperty(key: string, value?: string | number | boolean): void;
}

export const playerHolder = (p: Player): PropertyHolder => ({
  getDynamicProperty: (k) => p.getDynamicProperty(k) as string | number | boolean | undefined,
  setDynamicProperty: (k, v) => p.setDynamicProperty(k, v),
});

export const worldHolder: PropertyHolder = {
  getDynamicProperty: (k) => world.getDynamicProperty(k) as string | number | boolean | undefined,
  setDynamicProperty: (k, v) => world.setDynamicProperty(k, v),
};

function chunkedGet(h: PropertyHolder, key: string): string | undefined {
  const raw = h.getDynamicProperty(key);
  if (typeof raw !== "string") return undefined;
  try {
    const m = JSON.parse(raw);
    if (m?.chunked && typeof m.total === "number") {
      const parts: string[] = [];
      for (let i = 0; i < m.total; i++) {
        const c = h.getDynamicProperty(`${key}:chunk:${i}`);
        if (typeof c !== "string") return undefined;
        parts.push(c);
      }
      return parts.join("");
    }
  } catch { /* not chunked */ }
  return raw;
}

function chunkedSet(h: PropertyHolder, key: string, data: string): void {
  for (let i = 0; h.getDynamicProperty(`${key}:chunk:${i}`) !== undefined; i++) {
    h.setDynamicProperty(`${key}:chunk:${i}`, undefined);
  }
  if (data.length <= MAX_CHUNK) {
    h.setDynamicProperty(key, data);
    return;
  }
  const total = Math.ceil(data.length / MAX_CHUNK);
  for (let i = 0; i < total; i++) {
    h.setDynamicProperty(`${key}:chunk:${i}`, data.slice(i * MAX_CHUNK, (i + 1) * MAX_CHUNK));
  }
  h.setDynamicProperty(key, JSON.stringify({ chunked: true, total }));
}

function chunkedClear(h: PropertyHolder, key: string): void {
  h.setDynamicProperty(key, undefined);
  for (let i = 0; h.getDynamicProperty(`${key}:chunk:${i}`) !== undefined; i++) {
    h.setDynamicProperty(`${key}:chunk:${i}`, undefined);
  }
}

export function loadJson<T>(h: PropertyHolder, key: string, fallback: T): T {
  const raw = chunkedGet(h, key);
  if (raw === undefined) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

export function saveJson(h: PropertyHolder, key: string, value: unknown): void {
  chunkedSet(h, key, JSON.stringify(value));
}

export function loadNumber(h: PropertyHolder, key: string, fallback = 0): number {
  const v = h.getDynamicProperty(key);
  return typeof v === "number" ? v : fallback;
}

export function saveNumber(h: PropertyHolder, key: string, value: number): void {
  h.setDynamicProperty(key, value);
}

export function clearKey(h: PropertyHolder, key: string): void {
  chunkedClear(h, key);
}
