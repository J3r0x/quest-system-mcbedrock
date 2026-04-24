import { world } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import type { QuestDefinition } from "./types";

export const QUEST_WOODCUTTER: QuestDefinition = {
  id: "fetch_logs_01",
  title: "Woodcutter",
  description: "The village needs wood. Break 10 oak logs and bring back proof of your work.",
  requirements: [
    {
      id: "oak_logs",
      type: "counter",
      label: "Break oak logs",
      tracker: { type: "block_break", blockTypeId: "minecraft:oak_log" },
      target: 10,
    },
  ],
  rewards: [
    { type: "item", itemTypeId: "minecraft:emerald", amount: 1 },
  ],
  repeatable: { cooldownTicks: 20 * 60 * 5 },   // 5 minute cooldown
};

export const QUEST_ZOMBIE_SLAYER: QuestDefinition = {
  id: "hunt_zombies_01",
  title: "Zombie Slayer",
  description: "The undead have been spotted near the village. Kill 5 zombies before dawn.",
  requirements: [
    {
      id: "zombies",
      type: "counter",
      label: "Kill zombies",
      tracker: { type: "entity_kill", entityTypeId: "minecraft:zombie" },
      target: 5,
    },
  ],
  rewards: [
    { type: "item", itemTypeId: "minecraft:diamond", amount: 1 },
  ],
  repeatable: { cooldownTicks: 20 * 60 * 10 },  // 10 minute cooldown
};



export const QUEST_OVERWORLD_DEFENDER: QuestDefinition = {
  id: "overworld_defender_01",
  title: "Overworld Defender",
  description: "Hold the line. Kill 10 skeletons and 5 spiders — but stay in the Overworld. Leaving the dimension counts as abandoning your post.",
  requirements: [
    {
      id: "skeletons",
      type: "counter",
      label: "Kill skeletons",
      tracker: { type: "entity_kill", entityTypeId: "minecraft:skeleton" },
      target: 10,
    },
    {
      id: "spiders",
      type: "counter",
      label: "Kill spiders",
      tracker: { type: "entity_kill", entityTypeId: "minecraft:spider" },
      target: 5,
    },
  ],
  failConditions: [
    {
      id: "left_overworld",
      check: (playerId) => {
        const player = world.getAllPlayers().find((p) => p.id === playerId);
        return player !== undefined && player.dimension.id !== "minecraft:overworld";
      },
      reason: "You left the Overworld",
    },
  ],
  rewards: [
    { type: "item", itemTypeId: "minecraft:bow", amount: 1 },
    { type: "item", itemTypeId: "minecraft:arrow", amount: 16 },
  ],
  timeLimit: 20 * 60 * 15,   // 15 minutes to clear the Overworld
};

// ── Nether Expedition chain ───────────────────────────────────────────────────
// Three quests that unlock in sequence. Completing one starts the next
// automatically via a custom reward. The chain is built with buildQuests()
// so the reward callbacks can reference the QuestManager instance.

const NETHER_PREP_ID     = "nether_prep_01";
const NETHER_EXPLORE_ID  = "nether_explore_01";
const NETHER_WARLORD_ID  = "nether_warlord_01";

function buildNetherChain(manager: { startQuest: (player: Player, questId: string) => void }): QuestDefinition[] {
  const inNether = (playerId: string) => {
    const p = world.getAllPlayers().find((p) => p.id === playerId);
    return p !== undefined && p.dimension.id === "minecraft:nether";
  };

  const notInNether = (playerId: string) => !inNether(playerId);

  const prep: QuestDefinition = {
    id: NETHER_PREP_ID,
    title: "§6[1/3] Nether Preparation",
    description: "The Nether is no place for the unprepared. Gather 10 obsidian, collect 16 iron ingots, and craft a flint & steel. Only then will the portal open for you.",
    requirements: [
      {
        id: "obsidian",
        type: "counter",
        label: "Mine obsidian",
        tracker: { type: "block_break", blockTypeId: "minecraft:obsidian" },
        target: 10,
      },
      {
        id: "iron_ingots",
        type: "counter",
        label: "Collect iron ingots",
        tracker: { type: "item_collect", itemTypeId: "minecraft:iron_ingot" },
        target: 16,
        showCondition: ["obsidian"],
      },
      {
        id: "has_flint_steel",
        type: "check",
        label: "Have a flint & steel",
        check: (playerId) => {
          const p = world.getAllPlayers().find((p) => p.id === playerId);
          if (p === undefined) return false;
          const inv = p.getComponent("inventory");
          if (inv?.container === undefined) return false;
          for (let i = 0; i < inv.container.size; i++) {
            if (inv.container.getItem(i)?.typeId === "minecraft:flint_and_steel") return true;
          }
          return false;
        },
        showCondition: ["iron_ingots"],
      },
    ],
    rewards: [
      { type: "item", itemTypeId: "minecraft:golden_apple", amount: 2 },
      {
        type: "custom",
        grant: (player) => {
          manager.startQuest(player, NETHER_EXPLORE_ID);
          player.sendMessage("§c[Quests]§r The portal is ready. §eInto the Nether Expedition§r — Part 2 unlocked!");
        },
      },
    ],
  };

  const explore: QuestDefinition = {
    id: NETHER_EXPLORE_ID,
    title: "§c[2/3] Into the Nether",
    description: "You are in the Nether now. Hunt blazes, wither skeletons, and gather their drops. Do not come back until the job is done — and do NOT leave the Nether or the quest fails immediately.",
    requirements: [
      {
        id: "blazes",
        type: "counter",
        label: "Kill blazes",
        tracker: { type: "entity_kill", entityTypeId: "minecraft:blaze" },
        target: 8,
      },
      {
        id: "wither_skeletons",
        type: "counter",
        label: "Kill wither skeletons",
        tracker: { type: "entity_kill", entityTypeId: "minecraft:wither_skeleton" },
        target: 5,
        showCondition: ["blazes"],
      },
      {
        id: "blaze_rods",
        type: "counter",
        label: "Collect blaze rods",
        tracker: { type: "item_collect", itemTypeId: "minecraft:blaze_rod" },
        target: 6,
        showCondition: ["wither_skeletons"],
      },
    ],
    failConditions: [
      {
        id: "left_nether",
        check: notInNether,
        reason: "You left the Nether",
      },
    ],
    rewards: [
      { type: "item", itemTypeId: "minecraft:golden_apple", amount: 4 },
      { type: "item", itemTypeId: "minecraft:ender_pearl", amount: 4 },
      {
        type: "custom",
        grant: (player) => {
          manager.startQuest(player, NETHER_WARLORD_ID);
          player.sendMessage("§4[Quests]§r You have proven yourself. §eNether Warlord§r — Final part unlocked!");
        },
      },
    ],
  };

  const warlord: QuestDefinition = {
    id: NETHER_WARLORD_ID,
    title: "§4[3/3] Nether Warlord",
    description: "Prove your dominance. Bring down 3 ghasts, 15 blazes, and 10 wither skeletons without retreating. Leave the Nether and you lose everything.",
    requirements: [
      {
        id: "ghasts",
        type: "counter",
        label: "Kill ghasts",
        tracker: { type: "entity_kill", entityTypeId: "minecraft:ghast" },
        target: 3,
      },
      {
        id: "more_blazes",
        type: "counter",
        label: "Kill more blazes",
        tracker: { type: "entity_kill", entityTypeId: "minecraft:blaze" },
        target: 15,
        showCondition: ["ghasts"],
      },
      {
        id: "more_wither_skeletons",
        type: "counter",
        label: "Eliminate wither skeletons",
        tracker: { type: "entity_kill", entityTypeId: "minecraft:wither_skeleton" },
        target: 10,
        showCondition: ["more_blazes"],
      },
    ],
    failConditions: [
      {
        id: "left_nether",
        check: notInNether,
        reason: "You left the Nether",
      },
    ],
    rewards: [
      { type: "item", itemTypeId: "minecraft:netherite_ingot", amount: 1 },
      { type: "item", itemTypeId: "minecraft:blaze_rod", amount: 12 },
      { type: "item", itemTypeId: "minecraft:nether_star", amount: 1 },
      { type: "command", command: "title {player} title §4Nether Warlord" },
    ],
  };

  return [prep, explore, warlord];
}

export function buildQuests(manager: { startQuest: (player: Player, questId: string) => void }): QuestDefinition[] {
  const QUEST_MINER: QuestDefinition = {
    id: "miner_01",
    title: "Miner",
    description: "Prove your worth underground. Start with stone, work your way to iron, then diamonds. Each step unlocks the next.",
    requirements: [
      {
        id: "stone",
        type: "counter",
        label: "Mine stone",
        tracker: { type: "block_break", blockTypeId: "minecraft:stone" },
        target: 16,
      },
      {
        id: "iron_ore",
        type: "counter",
        label: "Mine iron ore",
        tracker: { type: "block_break", blockTypeId: "minecraft:iron_ore" },
        target: 8,
        showCondition: ["stone"],
      },
      {
        id: "diamond_ore",
        type: "counter",
        label: "Mine diamond ore",
        tracker: { type: "block_break", blockTypeId: "minecraft:diamond_ore" },
        target: 3,
        showCondition: ["iron_ore"],
      },
    ],
    rewards: [
      { type: "item", itemTypeId: "minecraft:diamond_pickaxe", amount: 1 },
      { type: "custom", grant: (player: Player) => manager.startQuest(player, NETHER_PREP_ID) },
    ],
  };

  return [
    QUEST_WOODCUTTER,
    QUEST_ZOMBIE_SLAYER,
    QUEST_MINER,
    QUEST_OVERWORLD_DEFENDER,
    ...buildNetherChain(manager),
  ];
}


