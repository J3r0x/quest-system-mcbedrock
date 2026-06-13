import { world, system, ItemStack } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import { QuestEngine } from "./core/engine";
import { initHud } from "./modules/hud";
import { initDaily, setDailyPool, getDailyIds, getDayIndex } from "./modules/daily";
import { initLeaderboard, seedLeaderboard, updateLeaderboard } from "./modules/leaderboard";
import { initSeason } from "./modules/season";
import { initAchievements } from "./modules/achievements";
import { initCommunity } from "./modules/community";
import { initParty, createParty, inviteToParty, acceptInvite, leaveParty } from "./modules/party";
import { initNpc, registerNpcQuests } from "./modules/npc";
import { initProcedural } from "./modules/procedural";
import { initWaypoints } from "./modules/waypoints";
import { initProgression } from "./modules/progression";
import { initEditor } from "./modules/editor";
import { allContentQuests, dailyQuests } from "./content/quests";
import { Journal } from "./ui/Journal";

const engine = new QuestEngine(allContentQuests);
engine.init();

const bus = engine.bus;
const journal = new Journal(engine);

// Init all modules
initHud(engine, bus);
initDaily(engine);
setDailyPool(dailyQuests.map((q) => q.id));
initLeaderboard(bus);
initSeason(bus);
initAchievements(bus);
initCommunity(bus);
initParty(engine, bus);
initNpc(engine);
initProcedural(engine);
initWaypoints(engine);
initProgression(bus);
initEditor(engine);

// NPC mappings
registerNpcQuests("qs:giver:mayor",   ["fetch_logs_01", "hunt_zombies_01", "builders_guild_01", "chef_challenge_01", "village_diplomat_01"]);
registerNpcQuests("qs:giver:miner",   ["miner_01", "marathon_01", "blacksmith_order_01", "supply_line_01"]);
registerNpcQuests("qs:giver:captain", ["overworld_defender_01", "bomb_squad_01", "bestiary_01", "wilderness_survival_01"]);
registerNpcQuests("qs:giver:nether",  ["nether_prep_01", "lava_walker_01", "ender_pearler_01"]);
registerNpcQuests("qs:giver:explorer", ["summit_01", "treasure_hunt_01", "realm_walker_01", "bounty_quick_01"]);

const JOURNAL_ITEM = "minecraft:book";
const JOURNAL_NAME = "§6Quest Journal";

function giveJournal(p: Player): void {
  const inv = p.getComponent("minecraft:inventory");
  if (!inv) return;
  const book = new ItemStack(JOURNAL_ITEM, 1);
  book.nameTag = JOURNAL_NAME;
  inv.container?.addItem(book);
}

world.afterEvents.itemUse.subscribe((ev) => {
  if (ev.source.typeId !== "minecraft:player") return;
  if (ev.itemStack.typeId === JOURNAL_ITEM && ev.itemStack.nameTag === JOURNAL_NAME) {
    system.run(() => {
      void journal.open(ev.source as Player);
    });
  }
});

system.afterEvents.scriptEventReceive.subscribe(
  (ev) => {
    const p = ev.sourceEntity;
    if (!p || p.typeId !== "minecraft:player") return;
    const player = p as Player;

    if (ev.id === "qs:ui") {
      system.run(() => {
        void journal.open(player);
      });
      return;
    }
    if (ev.id === "qs:journal") {
      giveJournal(player);
      player.sendMessage("§6[Quests]§r Journal added.");
      return;
    }
    if (ev.id === "qs:stats") {
      system.run(() => {
        void journal.showStats(player);
      });
      return;
    }
    if (ev.id === "qs:editor") return; // handled by editor module

    if (ev.id === "qs:list") {
      const defs = engine.allDefs();
      const categories: Record<string, string[]> = {};
      for (const d of defs) {
        const cat = d.category ?? "other";
        if (!categories[cat]) categories[cat] = [];
        categories[cat].push(`§e${d.id}§f — ${d.title}`);
      }
      for (const [cat, ids] of Object.entries(categories)) {
        player.sendMessage(`§6[${cat}]§r ${ids.join("§7, ")}`);
      }
      player.sendMessage(`§7Total: ${defs.length} quests. Use /scriptevent qs:start <id>`);
      return;
    }

    if (ev.id === "qs:start") {
      const qid = ev.message.trim();
      if (!qid) {
        player.sendMessage("§c/scriptevent qs:start <id>");
        return;
      }
      try {
        engine.startQuest(player, qid);
        player.sendMessage(`§a[Quests] ${qid} started.`);
      } catch {
        player.sendMessage(`§cUnknown: "${qid}"`);
      }
      return;
    }
    if (ev.id === "qs:complete") {
      const qid = ev.message.trim();
      if (!qid) {
        player.sendMessage("§c/scriptevent qs:complete <id>");
        return;
      }
      try {
        engine.forceComplete(player, qid);
      } catch {
        player.sendMessage(`§cUnknown: "${qid}"`);
      }
      return;
    }
    if (ev.id === "qs:reset") {
      const qid = ev.message.trim();
      if (!qid) {
        player.sendMessage("§c/scriptevent qs:reset <id>");
        return;
      }
      try {
        engine.resetQuest(player, qid);
        player.sendMessage(`§a[Quests] ${qid} reset.`);
      } catch {
        player.sendMessage(`§cUnknown: "${qid}"`);
      }
      return;
    }

    if (ev.id === "qs:party") {
      const args = ev.message.trim().split(" ");
      if (args[0] === "create") createParty(player);
      else if (args[0] === "invite" && args[1]) {
        const t = world.getAllPlayers().find((x) => x.name === args[1]);
        if (t) inviteToParty(player, t);
        else player.sendMessage("§cPlayer not found.");
      } else if (args[0] === "accept") acceptInvite(player);
      else if (args[0] === "leave") leaveParty(player);
      else player.sendMessage("§cqs:party create|invite <name>|accept|leave");
    }
  },
  { namespaces: ["qs"] }
);

// First spawn
const STARTERS = ["fetch_logs_01", "hunt_zombies_01", "overworld_defender_01"];
world.afterEvents.playerSpawn.subscribe((ev) => {
  if (!ev.initialSpawn) return;
  seedLeaderboard(ev.player);
  if (engine.hasHistory(ev.player)) return;
  system.runTimeout(() => {
    for (const qid of STARTERS)
      try {
        engine.startQuest(ev.player, qid);
      } catch {
        /* ignore */
      }
    giveJournal(ev.player);
    ev.player.onScreenDisplay.setTitle("§6§lWelcome!", {
      subtitle: "§fOpen your §6Quest Journal§f!",
      fadeInDuration: 10,
      stayDuration: 70,
      fadeOutDuration: 10,
    });
    ev.player.sendMessage("§6[QuestForge]§r Welcome! Use your §6Quest Journal§r.");
  }, 40);
});
