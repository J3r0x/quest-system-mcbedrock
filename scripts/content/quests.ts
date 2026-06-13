import { world } from "@minecraft/server";
import {
  quest, kill, breakBlock, placeBlock, collect, useItem, consumeItem,
  interactEntity, changeDim, travelDistance, reachLocation, deliver, check,
  itemReward, cmdReward, xpReward, titleReward,
} from "../core/builder";
import type { QuestDef } from "../core/types";

const notInDim = (dim: string) => (pid: string) => {
  const p = world.getAllPlayers().find((x) => x.id === pid);
  return p !== undefined && p.dimension.id !== dim;
};
const notInOverworld = notInDim("minecraft:overworld");
const notInNether     = notInDim("minecraft:nether");

// ═══════════════════════════════════════════════════════════════════════
// CAMPAIGN
// ═══════════════════════════════════════════════════════════════════════

export const questWoodcutter = quest("fetch_logs_01")
  .title("Woodcutter").desc("Break 10 oak logs for the village.").category("side")
  .objective(breakBlock("minecraft:oak_log", 10, "Break oak logs"))
  .reward(itemReward("minecraft:emerald", 1)).xp(20).repeatable(20*60*5).build();

export const questZombieSlayer = quest("hunt_zombies_01")
  .title("Zombie Slayer").desc("Kill 5 zombies before dawn.").category("side")
  .objective(kill("minecraft:zombie", 5, "Kill zombies"))
  .reward(itemReward("minecraft:diamond", 1)).xp(50).repeatable(20*60*10).build();

export const questMiner = quest("miner_01")
  .title("Miner").desc("Mine stone, iron ore, then diamond ore.").category("story")
  .objective(breakBlock("minecraft:stone", 16, "Mine stone"))
  .objective(breakBlock("minecraft:iron_ore", 8, "Mine iron ore", { after: ["break_stone"] }))
  .objective(breakBlock("minecraft:diamond_ore", 3, "Mine diamond ore", { after: ["break_iron_ore"] }))
  .reward(itemReward("minecraft:diamond_pickaxe", 1)).xp(100).build();

export const questOverworldDefender = quest("overworld_defender_01")
  .title("Overworld Defender").desc("Kill 10 skeletons and 5 spiders. Don't leave!").category("story")
  .objective(kill("minecraft:skeleton", 10, "Kill skeletons"))
  .objective(kill("minecraft:spider", 5, "Kill spiders"))
  .failCondition("left_ow", notInOverworld, "You left the Overworld")
  .reward(itemReward("minecraft:bow", 1)).reward(itemReward("minecraft:arrow", 16)).xp(150)
  .timeLimit(20*60*15).build();

export const questNetherPrep = quest("nether_prep_01")
  .title("§6[1/3] Nether Preparation").desc("Gather obsidian, iron, craft flint & steel.").category("story")
  .objective(breakBlock("minecraft:obsidian", 10, "Mine obsidian"))
  .objective(collect("minecraft:iron_ingot", 16, "Collect iron ingots", { after: ["break_obsidian"] }))
  .objective(check("has_flint_steel", (pid) => {
    const p = world.getAllPlayers().find((x) => x.id === pid); if (!p) return false;
    const inv = p.getComponent("inventory"); if (!inv?.container) return false;
    for (let i = 0; i < inv.container.size; i++) { if (inv.container.getItem(i)?.typeId === "minecraft:flint_and_steel") return true; }
    return false;
  }, "Craft flint & steel", { after: ["collect_iron_ingot"] }))
  .reward(itemReward("minecraft:golden_apple", 2)).xp(120).build();

export const questNetherExplore = quest("nether_explore_01")
  .title("§c[2/3] Into the Nether").desc("Hunt blazes, wither skeletons. Don't leave!").category("story")
  .objective(kill("minecraft:blaze", 8, "Kill blazes"))
  .objective(kill("minecraft:wither_skeleton", 5, "Kill wither skeletons", { after: ["kill_blaze"] }))
  .objective(collect("minecraft:blaze_rod", 6, "Collect blaze rods", { after: ["kill_wither_skeleton"] }))
  .failCondition("left_nether", notInNether, "You left the Nether")
  .reward(itemReward("minecraft:golden_apple", 4)).reward(itemReward("minecraft:ender_pearl", 4)).xp(250).build();

export const questNetherWarlord = quest("nether_warlord_01")
  .title("§4[3/3] Nether Warlord").desc("Final boss: ghasts, blazes, wither skeletons.").category("story")
  .objective(kill("minecraft:ghast", 3, "Kill ghasts"))
  .objective(kill("minecraft:blaze", 15, "Kill more blazes", { after: ["kill_ghast"] }))
  .objective(kill("minecraft:wither_skeleton", 10, "Eliminate wither skeletons", { after: ["kill_blaze"] }))
  .failCondition("left_nether2", notInNether, "You left the Nether")
  .reward(itemReward("minecraft:netherite_ingot", 1)).reward(itemReward("minecraft:blaze_rod", 12))
  .reward(itemReward("minecraft:nether_star", 1)).reward(cmdReward("title {player} title §4Nether Warlord")).xp(500).build();

// ═══════════════════════════════════════════════════════════════════════
// ADVANCED — ejercitan todos los trackers y features
// ═══════════════════════════════════════════════════════════════════════

// ── block_place ────────────────────────────────────────────────────────
export const questBuildersGuild = quest("builders_guild_01")
  .title("Builder's Guild").desc("Place 30 stone bricks to prove your skill.").category("side")
  .objective(placeBlock("minecraft:stone_bricks", 30, "Place stone bricks"))
  .reward(itemReward("minecraft:iron_ingot", 8)).reward(itemReward("minecraft:stone_bricks", 32)).xp(60)
  .repeatable(20*60*10).build();

// ── item_consume ───────────────────────────────────────────────────────
export const questChef = quest("chef_challenge_01")
  .title("Chef's Challenge").desc("Eat 6 cooked beef.").category("side")
  .objective(consumeItem("minecraft:cooked_beef", 6, "Eat cooked beef"))
  .reward(itemReward("minecraft:golden_apple", 2)).xp(40)
  .timeLimit(20*60*10).repeatable(20*60*5).build();

// ── item_use ───────────────────────────────────────────────────────────
export const questEnderPearler = quest("ender_pearler_01")
  .title("Ender Pearler").desc("Throw 8 ender pearls.").category("side")
  .objective(useItem("minecraft:ender_pearl", 8, "Throw ender pearls"))
  .reward(itemReward("minecraft:ender_pearl", 16)).xp(80).build();

// ── interact_entity ────────────────────────────────────────────────────
export const questVillageDiplomat = quest("village_diplomat_01")
  .title("Village Diplomat").desc("Trade with 10 villagers.").category("side")
  .objective(interactEntity("minecraft:villager", 10, "Trade with villagers"))
  .reward(itemReward("minecraft:emerald", 16)).xp(100).repeatable(20*60*15).build();

// ── travel_distance ────────────────────────────────────────────────────
export const questMarathon = quest("marathon_01")
  .title("Marathon Runner").desc("Walk 1000 blocks.").category("side")
  .objective(travelDistance(1000, "Walk 1000 blocks"))
  .reward(itemReward("minecraft:diamond_boots", 1)).xp(60).timeLimit(20*60*30).build();

// ── reach_location + waypoint ─────────────────────────────────────────
export const questSummit = quest("summit_01")
  .title("Mountain Summit").desc("Climb to y=120.").category("story")
  .objective(reachLocation(0, 120, 0, undefined, 32, "Reach y=120"))
  .location(0, 130, 0, undefined, 32)
  .reward(itemReward("minecraft:diamond", 5)).reward(titleReward("Mountaineer")).xp(200)
  .timeLimit(20*60*20).build();

// ── dimension_change ───────────────────────────────────────────────────
export const questRealmWalker = quest("realm_walker_01")
  .title("Realm Walker").desc("Enter the End and return to Overworld.").category("story")
  .objective(changeDim("minecraft:the_end", "Enter the End"))
  .objective(changeDim("minecraft:overworld", "Return to Overworld", { after: ["dim_the_end"] }))
  .failCondition("died_in_end", (pid) => {
    const p = world.getAllPlayers().find((x) => x.id === pid);
    return p !== undefined && (p.getComponent("health")?.currentValue ?? 0) <= 0;
  }, "Died in the End")
  .reward(itemReward("minecraft:ender_pearl", 32)).reward(titleReward("Realm Walker")).xp(300).build();

// ── deliver ────────────────────────────────────────────────────────────
export const questBlacksmithOrder = quest("blacksmith_order_01")
  .title("Blacksmith's Order").desc("Deliver 10 iron ingots to the Blacksmith NPC.").category("side")
  .objective(deliver("minecraft:iron_ingot", 10, "qs:giver:miner", "Deliver iron ingots"))
  .reward(itemReward("minecraft:iron_pickaxe", 1)).reward(itemReward("minecraft:diamond", 2)).xp(80)
  .repeatable(20*60*15).build();

// ── shared co-op ───────────────────────────────────────────────────────
export const questDragonSlayers = quest("dragon_slayers_coop")
  .title("§5Dragon Slayers [CO-OP]").desc("Party up! Kill the Ender Dragon. Progress is shared.").category("story")
  .objective(kill("minecraft:ender_dragon", 1, "Kill Ender Dragon"))
  .shared()
  .reward(itemReward("minecraft:diamond", 64)).reward(itemReward("minecraft:nether_star", 3))
  .reward(cmdReward("title {player} title §5Dragon Slayer")).xp(1000).timeLimit(20*60*60).build();

// ── minLevel + requires ────────────────────────────────────────────────
export const questEnderLord = quest("ender_lord_01")
  .title("§5Ender Lord").desc("Only the strongest. Kill the Wither.").category("story")
  .objective(kill("minecraft:wither", 1, "Kill the Wither"))
  .requires(["dragon_slayers_coop", "nether_warlord_01"]).minLevel(15)
  .reward(itemReward("minecraft:netherite_ingot", 3)).reward(itemReward("minecraft:nether_star", 5))
  .reward(titleReward("Ender Lord")).reward(cmdReward("title {player} title §5Ender Lord")).xp(2000).build();

// ── Multi-tracker combo ────────────────────────────────────────────────
export const questWildernessSurvival = quest("wilderness_survival_01")
  .title("Wilderness Survival").desc("Build shelter, hunt, craft, cook.").category("story")
  .objective(breakBlock("minecraft:oak_log", 5, "Gather wood"))
  .objective(placeBlock("minecraft:crafting_table", 1, "Craft table", { after: ["break_oak_log"] }))
  .objective(kill("minecraft:cow", 3, "Hunt cows", { after: ["place_crafting_table"] }))
  .objective(consumeItem("minecraft:cooked_beef", 2, "Cook & eat beef", { after: ["kill_cow"] }))
  .reward(itemReward("minecraft:leather_boots", 1)).reward(itemReward("minecraft:leather_chestplate", 1)).xp(150)
  .timeLimit(20*60*15).build();

// ── Time pressure ──────────────────────────────────────────────────────
export const questBombSquad = quest("bomb_squad_01")
  .title("§cBomb Squad").desc("Kill 5 creepers before they get you! 3 minutes!").category("side")
  .objective(kill("minecraft:creeper", 5, "Kill creepers"))
  .failCondition("too_damaged", (pid) => {
    const p = world.getAllPlayers().find((x) => x.id === pid);
    return p !== undefined && (p.getComponent("health")?.currentValue ?? 20) < 8;
  }, "A creeper got too close!")
  .reward(itemReward("minecraft:tnt", 8)).reward(itemReward("minecraft:gunpowder", 16)).xp(100)
  .timeLimit(20*60*3).build();

// ── Travel + Location combo ────────────────────────────────────────────
export const questTreasureHunt = quest("treasure_hunt_01")
  .title("§eTreasure Hunt").desc("Walk 300 blocks to find treasure at (500,64,500).").category("side")
  .objective(travelDistance(300, "Walk 300 blocks"))
  .objective(reachLocation(500, 64, 500, "minecraft:overworld", 16, "Find treasure", { after: ["travel"] }))
  .location(500, 70, 500, "minecraft:overworld", 16)
  .reward(itemReward("minecraft:diamond", 10)).reward(itemReward("minecraft:golden_apple", 5)).xp(200)
  .timeLimit(20*60*20).build();

// ── Kill variety ───────────────────────────────────────────────────────
export const questBestiary = quest("bestiary_01")
  .title("Bestiary Volume I").desc("Kill one of each common mob.").category("side")
  .objective(kill("minecraft:zombie", 1, "Kill zombie"))
  .objective(kill("minecraft:skeleton", 1, "Kill skeleton"))
  .objective(kill("minecraft:spider", 1, "Kill spider"))
  .objective(kill("minecraft:creeper", 1, "Kill creeper"))
  .objective(kill("minecraft:enderman", 1, "Kill enderman", { after: ["kill_creeper"] }))
  .objective(kill("minecraft:witch", 1, "Kill witch", { after: ["kill_enderman"] }))
  .reward(itemReward("minecraft:book", 1)).xp(200).timeLimit(20*60*30).build();

// ── repeatable short ───────────────────────────────────────────────────
export const questQuickBounty = quest("bounty_quick_01")
  .title("Quick Bounty").desc("Fast: kill 3 creepers. Resets every 2 min.").category("side")
  .objective(kill("minecraft:creeper", 3, "Kill creepers"))
  .reward(itemReward("minecraft:emerald", 2)).xp(15)
  .repeatable(20*60*2).timeLimit(20*60*2).build();

// ── Multiple fail conditions + waypoint ────────────────────────────────
export const questLavaWalker = quest("lava_walker_01")
  .title("§4Lava Walker").desc("Reach Nether fortress at (100,64,100). Kill 3 blazes. Don't die or leave.").category("story")
  .objective(reachLocation(100, 64, 100, "minecraft:nether", 64, "Reach the fortress"))
  .objective(kill("minecraft:blaze", 3, "Kill blazes", { after: ["loc_100_64_100"] }))
  .failCondition("left_nether_lava", notInNether, "Left the Nether")
  .failCondition("lava_death", (pid) => {
    const p = world.getAllPlayers().find((x) => x.id === pid);
    return p !== undefined && (p.getComponent("health")?.currentValue ?? 0) <= 0;
  }, "You died")
  .location(100, 70, 100, "minecraft:nether", 64)
  .reward(itemReward("minecraft:fire_resistance_potion", 3)).reward(itemReward("minecraft:netherite_scrap", 2)).xp(250)
  .timeLimit(20*60*10).build();

// ── Supply chain (break → collect → deliver) ──────────────────────────
export const questSupplyLine = quest("supply_line_01")
  .title("Supply Line").desc("Mine iron ore, smelt to ingots, deliver to Blacksmith.").category("side")
  .objective(breakBlock("minecraft:iron_ore", 5, "Mine iron ore"))
  .objective(collect("minecraft:iron_ingot", 5, "Smelt iron", { after: ["break_iron_ore"] }))
  .objective(deliver("minecraft:iron_ingot", 5, "qs:giver:miner", "Deliver to blacksmith", { after: ["collect_iron_ingot"] }))
  .reward(itemReward("minecraft:iron_sword", 1)).reward(itemReward("minecraft:shield", 1)).xp(100).build();

// ═══════════════════════════════════════════════════════════════════════
// DAILY POOL (12 quests for variety)
// ═══════════════════════════════════════════════════════════════════════

export const dailyQuests: QuestDef[] = [
  quest("daily_miner").title("Daily Miner").desc("Mine 32 stone.").category("daily")
    .objective(breakBlock("minecraft:stone", 32, "Mine stone")).reward(itemReward("minecraft:iron_ingot", 2)).xp(30).timeLimit(20*60*20).build(),
  quest("daily_lumberjack").title("Daily Lumberjack").desc("Chop 20 oak logs.").category("daily")
    .objective(breakBlock("minecraft:oak_log", 20, "Break oak logs")).reward(itemReward("minecraft:emerald", 1)).xp(30).timeLimit(20*60*20).build(),
  quest("daily_hunter").title("Daily Hunter").desc("Kill 10 zombies.").category("daily")
    .objective(kill("minecraft:zombie", 10, "Kill zombies")).reward(itemReward("minecraft:rotten_flesh", 5)).xp(30).timeLimit(20*60*20).build(),
  quest("daily_archer").title("Daily Archer").desc("Kill 8 skeletons.").category("daily")
    .objective(kill("minecraft:skeleton", 8, "Kill skeletons")).reward(itemReward("minecraft:arrow", 16)).xp(30).timeLimit(20*60*20).build(),
  quest("daily_spider_slayer").title("Daily Spider Slayer").desc("Kill 8 spiders.").category("daily")
    .objective(kill("minecraft:spider", 8, "Kill spiders")).reward(itemReward("minecraft:string", 4)).xp(30).timeLimit(20*60*20).build(),
  quest("daily_gatherer").title("Daily Gatherer").desc("Collect 10 iron ingots.").category("daily")
    .objective(collect("minecraft:iron_ingot", 10, "Collect iron ingots")).reward(itemReward("minecraft:iron_pickaxe", 1)).xp(30).timeLimit(20*60*20).build(),
  quest("daily_creeper_hunt").title("Daily Creeper Hunt").desc("Kill 5 creepers.").category("daily")
    .objective(kill("minecraft:creeper", 5, "Kill creepers")).reward(itemReward("minecraft:gunpowder", 3)).xp(30).timeLimit(20*60*20).build(),
  quest("daily_digger").title("Daily Digger").desc("Mine 24 dirt.").category("daily")
    .objective(breakBlock("minecraft:dirt", 24, "Break dirt")).reward(itemReward("minecraft:bone_meal", 6)).xp(30).timeLimit(20*60*20).build(),
  quest("daily_builder").title("Daily Builder").desc("Place 20 stone bricks.").category("daily")
    .objective(placeBlock("minecraft:stone_bricks", 20, "Place stone bricks")).reward(itemReward("minecraft:emerald", 2)).xp(30).timeLimit(20*60*20).build(),
  quest("daily_chef").title("Daily Chef").desc("Eat 4 cooked chicken.").category("daily")
    .objective(consumeItem("minecraft:cooked_chicken", 4, "Eat cooked chicken")).reward(itemReward("minecraft:bread", 8)).xp(30).timeLimit(20*60*20).build(),
  quest("daily_villager").title("Daily Trader").desc("Trade with 3 villagers.").category("daily")
    .objective(interactEntity("minecraft:villager", 3, "Trade with villagers")).reward(itemReward("minecraft:emerald", 3)).xp(30).timeLimit(20*60*20).build(),
  quest("daily_walker").title("Daily Walker").desc("Walk 200 blocks.").category("daily")
    .objective(travelDistance(200, "Walk 200 blocks")).reward(itemReward("minecraft:leather_boots", 1)).xp(30).timeLimit(20*60*20).build(),
];

// ═══════════════════════════════════════════════════════════════════════
// EXPORTS
// ═══════════════════════════════════════════════════════════════════════

export const campaignQuests = [
  questWoodcutter, questZombieSlayer, questMiner, questOverworldDefender,
  questNetherPrep, questNetherExplore, questNetherWarlord,
];

export const advancedQuests: QuestDef[] = [
  questBuildersGuild, questChef, questEnderPearler, questVillageDiplomat,
  questMarathon, questSummit, questRealmWalker, questBlacksmithOrder,
  questDragonSlayers, questEnderLord, questWildernessSurvival, questBombSquad,
  questTreasureHunt, questBestiary, questQuickBounty, questLavaWalker, questSupplyLine,
];

export const allContentQuests: QuestDef[] = [
  ...campaignQuests, ...advancedQuests, ...dailyQuests,
];
