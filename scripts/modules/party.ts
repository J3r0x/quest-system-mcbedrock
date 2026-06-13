import { world, system } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import type { EventBus } from "../core/events";
import type { QuestEngine } from "../core/engine";
import type { PartyState } from "../core/types";

const PARTY_PFX = "qs:party:";
const INVITE_PFX = "qs:invite:";

export function createParty(leader: Player): PartyState {
  const id = `party_${leader.id}_${Date.now()}`;
  const party: PartyState = { id, leaderId: leader.id, memberIds: [leader.id] };
  world.setDynamicProperty(PARTY_PFX + id, JSON.stringify(party));
  leader.sendMessage("§d[Party]§r Created. Invite: §e/scriptevent qs:party invite <player>");
  return party;
}

export function getPlayerParty(pid: string): PartyState | undefined {
  for (const id of world.getDynamicPropertyIds()) {
    if (!id.startsWith(PARTY_PFX)) continue;
    const raw = world.getDynamicProperty(id);
    if (typeof raw !== "string") continue;
    try { const p = JSON.parse(raw) as PartyState; if (p.memberIds.includes(pid)) return p; } catch { /* ignore */ }
  }
  return undefined;
}

export function inviteToParty(leader: Player, target: Player): void {
  const party = getPlayerParty(leader.id);
  if (!party) { leader.sendMessage("§c[Party] You are not in a party."); return; }
  if (party.leaderId !== leader.id) { leader.sendMessage("§c[Party] Only leader can invite."); return; }
  world.setDynamicProperty(INVITE_PFX + target.id, party.id);
  target.sendMessage(`§d[Party]§r ${leader.name} invited you. §e/scriptevent qs:party accept`);
}

export function acceptInvite(p: Player): void {
  const raw = world.getDynamicProperty(INVITE_PFX + p.id);
  if (typeof raw !== "string") { p.sendMessage("§c[Party] No pending invite."); return; }
  const partyId = raw;
  const partyRaw = world.getDynamicProperty(PARTY_PFX + partyId);
  if (typeof partyRaw !== "string") { p.sendMessage("§c[Party] Party gone."); world.setDynamicProperty(INVITE_PFX + p.id, undefined); return; }
  const party = JSON.parse(partyRaw) as PartyState;
  if (!party.memberIds.includes(p.id)) { party.memberIds.push(p.id); world.setDynamicProperty(PARTY_PFX + party.id, JSON.stringify(party)); }
  world.setDynamicProperty(INVITE_PFX + p.id, undefined);
  p.sendMessage("§d[Party]§r Joined!");
  for (const mid of party.memberIds) {
    const m = world.getAllPlayers().find((x) => x.id === mid);
    if (m && m.id !== p.id) m.sendMessage(`§d[Party]§r ${p.name} joined.`);
  }
}

export function leaveParty(p: Player): void {
  const party = getPlayerParty(p.id);
  if (!party) { p.sendMessage("§c[Party] Not in a party."); return; }
  party.memberIds = party.memberIds.filter((id) => id !== p.id);
  if (party.memberIds.length === 0 || party.leaderId === p.id) {
    world.setDynamicProperty(PARTY_PFX + party.id, undefined);
    for (const mid of party.memberIds) world.getAllPlayers().find((x) => x.id === mid)?.sendMessage("§d[Party]§r Dissolved.");
  } else {
    world.setDynamicProperty(PARTY_PFX + party.id, JSON.stringify(party));
    for (const mid of party.memberIds) world.getAllPlayers().find((x) => x.id === mid)?.sendMessage(`§d[Party]§r ${p.name} left.`);
  }
  p.sendMessage("§d[Party]§r Left.");
}

export function initParty(engine: QuestEngine, bus: EventBus): void {
  // Shared quest progress: replicate progress to party members (without re-emitting)
  bus.on("questProgress", (pl) => {
    const def = engine.getDef(pl.questId);
    if (!def?.shared) return;
    const party = getPlayerParty(pl.playerId);
    if (!party) return;
    for (const mid of party.memberIds) {
      if (mid === pl.playerId) continue;
      const m = world.getAllPlayers().find((x) => x.id === mid);
      if (!m) continue;
      // Sync progress without triggering new events
      engine.syncProgress(m, pl.questId, pl.requirementId, pl.count);
    }
  });

  // Cancel shared quest for all when leader abandons
  bus.on("questAbandon", (pl) => {
    const def = engine.getDef(pl.questId);
    if (!def?.shared) return;
    const party = getPlayerParty(pl.playerId);
    if (!party || party.leaderId !== pl.playerId) return;
    for (const mid of party.memberIds) {
      if (mid === pl.playerId) continue;
      const m = world.getAllPlayers().find((x) => x.id === mid);
      if (m) engine.cancelQuest(m, pl.questId);
    }
  });
}
