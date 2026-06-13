import { ActionFormData, MessageFormData } from "@minecraft/server-ui";
import type { Player } from "@minecraft/server";
import type { QuestEngine } from "../core/engine";
import type { QuestDef, RewardDef } from "../core/types";
import { getLeaderboard, medal } from "../modules/leaderboard";
import { getDailyIds, getDayIndex, timeUntilRot } from "../modules/daily";
import { getPlayerTier, getPlayerSeasonXp, claimTier } from "../modules/season";
import { getAchievements, getUnlocked } from "../modules/achievements";
import { assignContracts } from "../modules/procedural";

function progressBar(count: number, target: number, w = 10): string { const f = Math.min(Math.round((count / target) * w), w); return "§a" + "█".repeat(f) + "§8" + "░".repeat(w - f); }
function rewardLabel(r: RewardDef): string { switch (r.type) { case "item": return `§f${r.amount}x §e${r.itemTypeId?.replace("minecraft:", "") ?? "?"}`; case "command": return "§fCommand"; case "xp": return `§b${r.amount} XP`; case "title": return `§dTitle: ${r.title}`; default: return "§f?"; } }
function fmtTicks(t: number): string { const s = Math.ceil(t / 20); return `${Math.floor(s / 60)}:${(s % 60 < 10 ? "0" : "") + s % 60}`; }
function fmtMs(ms: number): string { const s = Math.floor(ms / 1000); return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`; }

export class Journal {
  constructor(private engine: QuestEngine) {}

  async open(p: Player): Promise<void> {
    const activeC = this.engine.getActive(p.id).length;
    const doneC = this.engine.getCompletedIds(p).length;
    const failC = this.engine.getFailedIds(p).length;
    const stats = this.engine.getStats(p);
    const todayIds = getDailyIds(getDayIndex());
    const dailyDone = todayIds.filter((id) => this.engine.getCompletedIds(p).includes(id)).length;

    const form = new ActionFormData();
    form.title("§6§l Quest Journal");
    form.body(`§fWelcome, §e${p.name}§f! §dLevel ${stats.level}`);
    form.button(`§e Active\n§f${activeC} in progress`);
    form.button(`§a Completed\n§f${doneC} finished`);
    form.button(`§c Failed\n§f${failC} failed`);
    form.button(`§b Daily\n§f${dailyDone}/${todayIds.length} done`);
    form.button(`§d Leaderboard\n§fTop 10`);
    form.button(`§5 Season\n§fTier ${getPlayerTier(p)}`);
    form.button(`§e Achievements\n§f${getUnlocked(p).length} unlocked`);
    form.button(`§6 Contracts\n§fProcedural quests`);
    form.button(`§6 Stats`);

    const res = await form.show(p);
    if (res.canceled || res.selection === undefined) return;
    if (res.selection === 0) await this.showTab(p, "active");
    if (res.selection === 1) await this.showTab(p, "completed");
    if (res.selection === 2) await this.showTab(p, "failed");
    if (res.selection === 3) await this.showDaily(p);
    if (res.selection === 4) await this.showLB(p);
    if (res.selection === 5) await this.showSeason(p);
    if (res.selection === 6) await this.showAch(p);
    if (res.selection === 7) { assignContracts(this.engine, p); p.sendMessage("§6[Contracts]§r Generated new contracts!"); }
    if (res.selection === 8) await this.showStats(p);
  }

  private async showTab(p: Player, tab: string): Promise<void> {
    const form = new ActionFormData();
    if (tab === "active") {
      form.title("§e§l Active Quests");
      const states = this.engine.getActive(p.id);
      if (states.length === 0) { form.body("§fNo active quests."); form.button("§f◀ Back"); const r = await form.show(p); if (!r.canceled) await this.open(p); return; }
      const defs: QuestDef[] = [];
      for (const s of states) {
        const def = this.engine.getDef(s.questId); if (!def) continue;
        const done = def.requirements.filter((r) => s.progress.get(r.id)?.completed).length;
        let ts = "";
        if (def.timeLimit) { const rem = this.engine.getTimeLeft(p, def.id); if (rem !== undefined) ts = `  ${rem < 1200 ? "§c" : "§e"}⏱ ${fmtTicks(rem)}`; }
        form.button(`§f${def.title}\n${progressBar(done, def.requirements.length)}  §f${done}/${def.requirements.length}${ts}`);
        defs.push(def);
      }
      form.button("§f◀ Back");
      const res = await form.show(p);
      if (res.canceled || res.selection === undefined) return;
      if (res.selection === defs.length) { await this.open(p); return; }
      await this.showDetail(p, defs[res.selection], "active");
    } else if (tab === "completed") {
      form.title("§a§l Completed");
      const ids = this.engine.getCompletedIds(p).slice(-20);
      if (ids.length === 0) { form.body("§fNone yet."); form.button("§f◀ Back"); const r = await form.show(p); if (!r.canceled) await this.open(p); return; }
      for (const id of ids) { const def = this.engine.getDef(id); if (def) form.button(`§a✔ §f${def.title}`); }
      form.button("§f◀ Back");
      const res = await form.show(p);
      if (res.canceled || res.selection === undefined) return;
      if (res.selection >= ids.length) { await this.open(p); return; }
      const def = this.engine.getDef(ids[res.selection]); if (def) await this.showDetail(p, def, "completed");
    } else {
      form.title("§c§l Failed");
      const ids = this.engine.getFailedIds(p).slice(-20);
      if (ids.length === 0) { form.body("§fNone! Keep it up!"); form.button("§f◀ Back"); const r = await form.show(p); if (!r.canceled) await this.open(p); return; }
      for (const id of ids) { const def = this.engine.getDef(id); if (def) form.button(`§c✘ §f${def.title}`); }
      form.button("§f◀ Back");
      const res = await form.show(p);
      if (res.canceled || res.selection === undefined) return;
      if (res.selection >= ids.length) { await this.open(p); return; }
      const def = this.engine.getDef(ids[res.selection]); if (def) await this.showDetail(p, def, "failed");
    }
  }

  private async showDetail(p: Player, def: QuestDef, tab: string): Promise<void> {
    const active = this.engine.getActive(p.id).find((s) => s.questId === def.id);
    const isC = tab === "completed"; const isF = tab === "failed";
    const lines: string[] = [];
    if (isC) { lines.push("§a✔ Completed"); if (def.repeatable) { const cd = this.engine.getCooldownLeft(p, def.id); lines.push(cd > 0 ? `§fReady in §e${fmtTicks(cd)}` : "§eReady!"); } }
    else if (isF) lines.push("§c✘ Failed");
    else if (def.timeLimit) { const rem = this.engine.getTimeLeft(p, def.id); if (rem !== undefined) lines.push(`${rem < 1200 ? "§c" : "§e"}⏱ ${fmtTicks(rem)}`); }
    if (def.description) { lines.push(""); lines.push(`§f${def.description}`); }
    if (def.xp) lines.push(`§b+${def.xp} XP`);
    lines.push("");
    for (const r of def.requirements) {
      const prog = active?.progress.get(r.id);
      const locked = !isC && !isF && (r.after?.some((dep) => !active?.progress.get(dep)?.completed) ?? false);
      const name = r.label ?? r.id;
      if (locked) { lines.push(`§8□ §8${name}`); continue; }
      if (isC || prog?.completed) { lines.push(`§a✔ §f${name}`); continue; }
      if (isF) { lines.push(`§c✘ §f${name}`); continue; }
      if (r.type === "counter") lines.push(`§f${name}\n  ${progressBar(prog?.count ?? 0, r.target)}  §f${prog?.count ?? 0}/${r.target}`);
      else if (r.type === "deliver") lines.push(`§f${name}\n  §fDeliver §e${prog?.count ?? 0}/${r.amount}§f to NPC`);
      else lines.push(`§f○ §f${name}`);
    }
    if (def.rewards?.length) { lines.push(""); lines.push("§6Rewards"); for (const r of def.rewards) lines.push(`§f• ${rewardLabel(r)}`); }
    const prefix = isC ? "§a✔ " : isF ? "§c✘ " : "";
    const form = new MessageFormData();
    form.title(`${prefix}§f${def.title}`);
    form.body(lines.join("\n"));
    form.button1("§f◀ Back");
    form.button2(tab === "active" ? "§cAbandon" : "Close");
    const res = await form.show(p);
    if (res.canceled) return;
    if (res.selection === 0) await this.showTab(p, tab);
    if (res.selection === 1 && tab === "active") { this.engine.abandonQuest(p, def.id); p.sendMessage(`§7Abandoned: §e${def.title}`); await this.open(p); }
  }

  async showStats(p: Player): Promise<void> {
    const s = this.engine.getStats(p);
    const total = s.completed + s.failed;
    const rate = total === 0 ? "—" : `${Math.round((s.completed / total) * 100)}%`;
    const lines = [`§dLevel ${s.level}`, "", `§6Completed      §a${s.completed}`, `§6Failed         §c${s.failed}`, `§6Rate           §f${rate}`, `§6Streak         §e${s.streak}`, `§6Best Streak    §e${s.bestStreak}`, `§6Titles: §d${s.unlockedTitles.join("§f, §d") || "None"}`];
    const form = new MessageFormData();
    form.title("§6§l Stats"); form.body(lines.join("\n")); form.button1("§f◀ Back"); form.button2("Close");
    const res = await form.show(p);
    if (res.canceled) return;
    if (res.selection === 0) await this.open(p);
  }

  private async showDaily(p: Player): Promise<void> {
    const day = getDayIndex(); const ids = getDailyIds(day);
    const form = new ActionFormData();
    form.title("§b§l Daily Quests");
    if (ids.length === 0) { form.body("§fNone today."); }
    else {
      const lines = [`§fRotates in: §e${fmtMs(timeUntilRot())}`, ""];
      const done = this.engine.getCompletedIds(p);
      const active = this.engine.getActive(p.id);
      for (const id of ids) {
        const def = this.engine.getDef(id); if (!def) continue;
        const isDone = done.includes(id);
        const act = active.find((s) => s.questId === id);
        let st = "§8○ Not started";
        if (isDone) st = "§a✔ Done";
        else if (act) { const r = def.requirements[0]; if (r && r.type === "counter") { const prog = act.progress.get(r.id); st = `${progressBar(prog?.count ?? 0, r.target)} §f${prog?.count ?? 0}/${r.target}`; } else st = "§e⟳ In progress"; }
        lines.push(`${st}  §f${def.title}`);
      }
      form.body(lines.join("\n"));
    }
    form.button("§f◀ Back"); form.button("Close");
    const res = await form.show(p);
    if (res.canceled || res.selection === undefined) return;
    if (res.selection === 0) await this.open(p);
  }

  private async showLB(p: Player): Promise<void> {
    const entries = getLeaderboard(10);
    const lines = ["§d§l Top Questers", ""];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]; const name = e.name === p.name ? `§e§lYOU §r§f${e.name}` : `§f${e.name}`;
      lines.push(`${medal(i + 1)} ${name}  §a${e.completed} §f· §dLv${e.level}`);
    }
    const form = new MessageFormData();
    form.title("§d§l Leaderboard"); form.body(lines.join("\n")); form.button1("§f◀ Back"); form.button2("Close");
    const res = await form.show(p);
    if (res.canceled) return;
    if (res.selection === 0) await this.open(p);
  }

  private async showSeason(p: Player): Promise<void> {
    const tier = getPlayerTier(p); const xp = getPlayerSeasonXp(p);
    const form = new ActionFormData();
    form.title("§5§l Season Pass");
    form.body(`§fTier: §d${tier}/20\n§fXP: §d${xp}`);
    const si = Math.floor(Date.now() / (30 * 86400000));
    const raw = p.getDynamicProperty(`qs:season:${si}:claimed`);
    const claimed: number[] = typeof raw === "string" ? (() => { try { return JSON.parse(raw); } catch { return []; } })() : [];
    for (let t = 1; t <= tier; t++) {
      form.button(claimed.includes(t) ? `§7Tier ${t} — Claimed` : `§dTier ${t} — Claim!`);
    }
    form.button("§f◀ Back");
    const res = await form.show(p);
    if (res.canceled || res.selection === undefined) return;
    if (res.selection >= tier) { await this.open(p); return; }
    claimTier(p, res.selection + 1);
    await this.showSeason(p);
  }

  private async showAch(p: Player): Promise<void> {
    const defs = getAchievements(); const unlocked = getUnlocked(p);
    const lines = defs.map((a) => unlocked.includes(a.id) ? `§a✔ ${a.title} §7(${a.unlocksTitle ?? ""})` : `§8○ §8${a.title}`);
    const form = new MessageFormData();
    form.title("§e§l Achievements"); form.body(lines.join("\n")); form.button1("§f◀ Back"); form.button2("Close");
    const res = await form.show(p);
    if (res.canceled) return;
    if (res.selection === 0) await this.open(p);
  }
}
