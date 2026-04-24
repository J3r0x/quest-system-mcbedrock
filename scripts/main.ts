import { world, system, ItemStack } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import { QuestManager } from "./quest/QuestManager";
import { QuestUI } from "./quest/QuestUI";
import { buildQuests, QUEST_WOODCUTTER, QUEST_ZOMBIE_SLAYER, QUEST_OVERWORLD_DEFENDER } from "./quest/registry";

const JOURNAL_ITEM   = "minecraft:book";
const JOURNAL_NAME   = "§6Quest Journal";

function giveJournal(player: Player): void {
  const inv = player.getComponent("minecraft:inventory");
  if (inv === undefined) return;
  const book = new ItemStack(JOURNAL_ITEM, 1);
  book.nameTag = JOURNAL_NAME;
  inv.container?.addItem(book);
}

// Quests assigned on first join — chain quests unlock themselves via rewards
const STARTER_QUESTS = [QUEST_WOODCUTTER, QUEST_ZOMBIE_SLAYER, QUEST_OVERWORLD_DEFENDER];

// Forward reference so chain quest rewards can call startQuest before
// questManager is assigned. The callbacks only fire at runtime, not construction.
let questManager: QuestManager;
const allQuests = buildQuests({ startQuest: (player, questId) => questManager.startQuest(player, questId) });
questManager = new QuestManager(allQuests);
questManager.init();

const questUI = new QuestUI(questManager, allQuests);

// Open journal when the player uses the book item
world.afterEvents.itemUse.subscribe((ev) => {
  const player = ev.source;
  if (player.typeId !== "minecraft:player") return;
  const item = ev.itemStack;
  if (item.typeId === JOURNAL_ITEM && item.nameTag === JOURNAL_NAME) {
    system.run(() => { void questUI.open(player as Player); });
  }
});

system.afterEvents.scriptEventReceive.subscribe(
  (ev) => {
    const player = ev.sourceEntity;
    if (player === undefined || player.typeId !== "minecraft:player") return;

    if (ev.id === "qs:ui") {
      system.run(() => { void questUI.open(player as Player); });
      return;
    }

    if (ev.id === "qs:journal") {
      giveJournal(player as Player);
      (player as Player).sendMessage("§6[Quests]§r Quest Journal added to your inventory.");
      return;
    }

    if (ev.id === "qs:stats") {
      system.run(() => { void questUI.showStats(player as Player); });
      return;
    }

    if (ev.id === "qs:reset") {
      const questId = ev.message.trim();
      if (questId === "") {
        (player as Player).sendMessage("§cUsage: /scriptevent qs:reset <quest_id>");
        return;
      }
      try {
        questManager.resetQuest(player as Player, questId);
        (player as Player).sendMessage(`§a[Quests] §e${questId}§r reset and restarted.`);
      } catch {
        (player as Player).sendMessage(`§c[Quests] Unknown quest: "${questId}"`);
      }
      return;
    }

    if (ev.id === "qs:complete") {
      const questId = ev.message.trim();
      if (questId === "") {
        (player as Player).sendMessage("§cUsage: /scriptevent qs:complete <quest_id>");
        return;
      }
      try {
        questManager.forceComplete(player as Player, questId);
      } catch {
        (player as Player).sendMessage(`§c[Quests] Unknown quest: "${questId}"`);
      }
      return;
    }

    if (ev.id === "qs:start") {
      const questId = ev.message.trim();
      if (questId === "") {
        (player as Player).sendMessage("§cUsage: /scriptevent qs:start <quest_id>");
        return;
      }
      try {
        questManager.startQuest(player as Player, questId);
        (player as Player).sendMessage(`§a[Quests] §e${questId}§r started!`);
      } catch {
        (player as Player).sendMessage(`§c[Quests] Unknown quest: "${questId}"`);
      }
    }
  },
  { namespaces: ["qs"] },
);

world.afterEvents.playerSpawn.subscribe((ev) => {
  if (!ev.initialSpawn) return;
  if (questManager.hasQuestHistory(ev.player)) return;

  system.runTimeout(() => {
    for (const quest of STARTER_QUESTS) {
      questManager.startQuest(ev.player, quest.id);
    }
    giveJournal(ev.player);
    ev.player.onScreenDisplay.setTitle("§6§lWelcome, Adventurer!", {
      subtitle: `§fYou have §e${STARTER_QUESTS.length}§f quests waiting. Open your §6Quest Journal§f!`,
      fadeInDuration: 10,
      stayDuration: 70,
      fadeOutDuration: 10,
    });
    ev.player.sendMessage(`§6[Quests]§r Welcome! You have §e${STARTER_QUESTS.length}§r starter quests. Use your §6Quest Journal§r to track them.`);
  }, 40);
});


