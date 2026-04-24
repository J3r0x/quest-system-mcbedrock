import { ActionFormData, MessageFormData } from "@minecraft/server-ui";
import type { Player } from "@minecraft/server";
import type { QuestManager } from "./QuestManager";
import type { QuestDefinition, RewardDefinition } from "./types";

const TITLE_ACTIVE    = "§e§l Active Quests";
const TITLE_COMPLETED = "§a§l Completed";
const TITLE_FAILED    = "§c§l Failed";
const TITLE_STATS     = "§6§l Quest Stats";

type Tab = "active" | "completed" | "failed";

function progressBar(count: number, target: number, width = 10): string {
  const filled = Math.min(Math.round((count / target) * width), width);
  return "§a" + "█".repeat(filled) + "§8" + "░".repeat(width - filled);
}

function rewardLabel(reward: RewardDefinition): string {
  switch (reward.type) {
    case "item":    return `§f${reward.amount}x §e${reward.itemTypeId.replace("minecraft:", "")}`;
    case "command": return `§f/${reward.command.split(" ")[0]}`;
    case "custom":  return "§fCustom reward";
  }
}

function formatTicks(ticks: number): string {
  const secs = Math.ceil(ticks / 20);
  const mins = Math.floor(secs / 60);
  const s    = secs % 60;
  return `${mins}:${(s < 10 ? "0" : "") + s}`;
}

export class QuestUI {
  constructor(
    private questManager: QuestManager,
    private allQuests: readonly QuestDefinition[],
  ) {}

  async open(player: Player): Promise<void> {
    const activeCount  = this.questManager.getActiveQuests(player.id).length;
    const completedIds = this.questManager.getCompletedQuestIds(player);
    const failedIds    = this.questManager.getFailedQuestIds(player);
    const stats        = this.questManager.getPlayerStats(player);

    const form = new ActionFormData();
    form.title("§6§l Quest Journal");
    form.body("§fChoose a category to view your quests.");
    form.button(`§e Active\n§f${activeCount} in progress`);
    form.button(`§a Completed\n§f${completedIds.length} finished`);
    form.button(`§c Failed\n§f${failedIds.length} failed`);
    form.button(`§6 Stats\n§f${stats.completed} total  ·  §e${stats.streak} streak`);

    const res = await form.show(player);
    if (res.canceled || res.selection === undefined) return;

    if (res.selection === 0) await this.showTab(player, "active");
    if (res.selection === 1) await this.showTab(player, "completed");
    if (res.selection === 2) await this.showTab(player, "failed");
    if (res.selection === 3) await this.showStats(player);
  }

  async showStats(player: Player): Promise<void> {
    const s     = this.questManager.getPlayerStats(player);
    const total = s.completed + s.failed;
    const rate  = total === 0 ? "â€”" : `${Math.round((s.completed / total) * 100)}%`;

    const lines = [
      `§6Completed      §a${s.completed}`,
      `§6Failed         §c${s.failed}`,
      `§6Success rate   §f${rate}`,
      ``,
      `§6Current streak  §e${s.streak} quest${s.streak !== 1 ? "s" : ""}`,
      `§6Best streak     §e${s.bestStreak} quest${s.bestStreak !== 1 ? "s" : ""}`,
    ];

    const form = new MessageFormData();
    form.title(TITLE_STATS);
    form.body(lines.join("\n"));
    form.button1("§f◀ Back");
    form.button2("Close");

    const res = await form.show(player);
    if (res.canceled) return;
    if (res.selection === 0) await this.open(player);
  }

  private async showTab(player: Player, tab: Tab): Promise<void> {
    const form = new ActionFormData();

    if (tab === "active") {
      const states = this.questManager.getActiveQuests(player.id);
      form.title(TITLE_ACTIVE);

      if (states.length === 0) {
        form.body("§fNo active quests right now.");
        form.button("§f◀ Back");
        const r = await form.show(player);
        if (!r.canceled) await this.open(player);
        return;
      }

      const defs: QuestDefinition[] = [];
      for (const state of states) {
        const def = this.allQuests.find((q) => q.id === state.questId);
        if (def === undefined) continue;
        const total = def.requirements.length;
        const done  = def.requirements.filter((r) => state.progress.get(r.id)?.completed).length;
        let timeStr = "";
        if (def.timeLimit !== undefined) {
          const rem = this.questManager.getTimeRemaining(player, def.id);
          if (rem !== undefined) {
            const color = rem < 20 * 60 ? "§c" : "§e";
            timeStr = `  ${color}⏱ ${formatTicks(rem)}`;
          }
        }
        form.button(`§f${def.title}\n${progressBar(done, total)}  §f${done}/${total}${timeStr}`);
        defs.push(def);
      }
      form.button("§f◀ Back");

      const res = await form.show(player);
      if (res.canceled || res.selection === undefined) return;
      if (res.selection === defs.length) { await this.open(player); return; }
      await this.showDetail(player, defs[res.selection], "active");

    } else if (tab === "completed") {
      const ids = this.questManager.getCompletedQuestIds(player);
      form.title(TITLE_COMPLETED);

      if (ids.length === 0) {
        form.body("§fYou haven't completed any quests yet.");
        form.button("§f◀ Back");
        const r = await form.show(player);
        if (!r.canceled) await this.open(player);
        return;
      }

      const defs: QuestDefinition[] = [];
      for (const id of ids) {
        const def = this.allQuests.find((q) => q.id === id);
        if (def === undefined) continue;
        if (def.repeatable !== undefined) {
          const cd  = this.questManager.getCooldownRemaining(player, id);
          const sub = cd > 0 ? `§fAvailable in ${formatTicks(cd)}` : "§eReady to repeat!";
          form.button(`§aâœ” §f${def.title}\n${sub}`);
        } else {
          form.button(`§aâœ” §f${def.title}\n§a All objectives done`);
        }
        defs.push(def);
      }
      form.button("§f◀ Back");

      const res = await form.show(player);
      if (res.canceled || res.selection === undefined) return;
      if (res.selection === defs.length) { await this.open(player); return; }
      await this.showDetail(player, defs[res.selection], "completed");

    } else {
      const ids = this.questManager.getFailedQuestIds(player);
      form.title(TITLE_FAILED);

      if (ids.length === 0) {
        form.body("§fNo failed quests. Keep it up!");
        form.button("§f◀ Back");
        const r = await form.show(player);
        if (!r.canceled) await this.open(player);
        return;
      }

      const defs: QuestDefinition[] = [];
      for (const id of ids) {
        const def = this.allQuests.find((q) => q.id === id);
        if (def === undefined) continue;
        form.button(`§c✘ §f${def.title}\n§c Quest failed`);
        defs.push(def);
      }
      form.button("§f◀ Back");

      const res = await form.show(player);
      if (res.canceled || res.selection === undefined) return;
      if (res.selection === defs.length) { await this.open(player); return; }
      await this.showDetail(player, defs[res.selection], "failed");
    }
  }

  private async showDetail(player: Player, def: QuestDefinition, tab: Tab): Promise<void> {
    const activeState = this.questManager.getActiveQuests(player.id).find((s) => s.questId === def.id);
    const isCompleted = tab === "completed";
    const isFailed    = tab === "failed";
    const lines: string[] = [];

    if (isCompleted) {
      lines.push("§aâœ” Quest completed");
      if (def.repeatable !== undefined) {
        const cd = this.questManager.getCooldownRemaining(player, def.id);
        lines.push(cd > 0 ? `§f  Available in §e${formatTicks(cd)}` : "§e  Ready to repeat!");
      }
    } else if (isFailed) {
      lines.push("§c✘ Quest failed");
    } else if (def.timeLimit !== undefined) {
      const rem = this.questManager.getTimeRemaining(player, def.id);
      if (rem !== undefined) {
        const color = rem < 20 * 60 ? "§c" : "§e";
        lines.push(`${color}⏱ Time remaining: ${formatTicks(rem)}`);
      }
    }

    if (def.description) {
      lines.push("");
      lines.push(`§f${def.description}`);
    }

    lines.push("");

    for (const req of def.requirements) {
      const prog   = activeState?.progress.get(req.id);
      const locked = !isCompleted && !isFailed && (req.showCondition?.some((dep) => !activeState?.progress.get(dep)?.completed) ?? false);
      const done   = isCompleted || (prog?.completed ?? false);
      const name   = req.label ?? req.id;

      if (locked) {
        lines.push(`§8□ §8${name}`);
        continue;
      }
      if (done) {
        lines.push(`§aâœ” §f${name}`);
        continue;
      }
      if (isFailed) {
        lines.push(`§c✘ §f${name}`);
        continue;
      }
      if (req.type === "counter") {
        const count = prog?.count ?? 0;
        lines.push(`§f${name}\n  ${progressBar(count, req.target)}  §f${count}/${req.target}`);
      } else {
        lines.push(`§f○ §f${name}`);
      }
    }

    if (def.rewards?.length) {
      lines.push("");
      lines.push("§6Rewards");
      for (const reward of def.rewards) {
        if (reward.type !== "custom") lines.push(`§fâ€¢ ${rewardLabel(reward)}`);
      }
    }

    if (def.failConditions?.length) {
      lines.push("");
      lines.push("§cFail conditions");
      for (const fc of def.failConditions) {
        lines.push(`§câ€¢ ${fc.reason ?? fc.id}`);
      }
    }

    if (def.timeLimit !== undefined && !isCompleted && !isFailed) {
      lines.push("");
      lines.push(`§cTime limit: ${formatTicks(def.timeLimit)}`);
    }

    const titlePrefix = isCompleted ? "§aâœ” " : isFailed ? "§c✘ " : "";
    const form = new MessageFormData();
    form.title(`${titlePrefix}§f${def.title}`);
    form.body(lines.join("\n"));
    form.button1("§f◀ Back");
    form.button2("Close");

    const res = await form.show(player);
    if (res.canceled) return;
    if (res.selection === 0) await this.showTab(player, tab);
  }

}

