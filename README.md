# Quest System — Minecraft Bedrock Add-on

A quest system for Minecraft Bedrock Edition, built with TypeScript and the Scripting API. Features quest chains, time limits, repeatable quests, a full in-game UI, and player statistics.

---

## Features

- **Quest chains** — completing one quest automatically unlocks the next
- **Time-limited quests** — quests with countdown timers that fail on expiry
- **Repeatable quests** — quests that can be replayed after a cooldown
- **Fail conditions** — custom logic that fails a quest mid-progress (e.g., leaving a dimension)
- **Staged requirements** — later objectives are hidden until earlier ones are done (`showCondition`)
- **Quest Journal** — in-game book item that opens a 4-tab UI (Active / Completed / Failed / Stats)
- **Player statistics** — tracks total completions, failures, current streak, and best streak
- **Screen notifications** — title/subtitle pop-ups on quest start, completion, and failure
- **Action bar** — live progress and time remaining shown while quests are active
- **Admin commands** — `/scriptevent` commands for starting, completing, resetting, and inspecting quests

---

## Project Structure

```
scripts/
├── main.ts                 Entry point — wires up events, commands, and first-spawn logic
└── quest/
    ├── types.ts            All shared TypeScript interfaces and type definitions
    ├── QuestManager.ts     Core quest lifecycle (start, tick, complete, fail, persist)
    ├── QuestUI.ts          In-game UI — Quest Journal with 4 tabs and stats screen
    ├── persistence.ts      Load/save quest state to player dynamic properties
    └── registry.ts         All quest definitions and the Nether expedition chain
```

---

## Quests

| Quest | Type | Key Mechanic |
|---|---|---|
| Woodcutter | Repeatable (5 min cd) | Break 10 oak logs |
| Zombie Slayer | Repeatable (10 min cd) | Kill 5 zombies |
| Overworld Defender | Time-limited (15 min) + Fail condition | Kill 10 skeletons & 5 spiders without leaving the Overworld |
| Miner | Chain starter | Mine stone → iron → diamond ore; unlocks Nether chain |
| [1/3] Nether Preparation | Chain | Mine obsidian, collect iron, craft flint & steel |
| [2/3] Into the Nether | Chain + Fail condition | Kill blazes & wither skeletons without leaving the Nether |
| [3/3] Nether Warlord | Chain + Fail condition | Eliminate ghasts, blazes, and wither skeletons — final boss quest |

---

## Architecture

### QuestManager

Central state machine. Each active quest is tracked as an `ActiveQuestState` keyed by `{playerId}:{questId}`. On every tick interval it:

1. Checks fail conditions for all active quests
2. Checks time limits and fails quests that expired
3. Checks repeatable cooldowns and auto-restarts quests when the cooldown expires
4. Updates the action bar for each player

State is persisted to player dynamic properties so progress survives world reloads.

### Persistence

All state is stored in player dynamic properties:

| Key | Contents |
|---|---|
| `qs:active` | JSON array of active quest IDs |
| `qs:completed` | JSON array of completed quest IDs |
| `qs:failed` | JSON array of failed quest IDs |
| `qs:stats` | JSON object with `completed`, `failed`, `streak`, `bestStreak` |
| `qs:p:{questId}` | JSON map of requirement progress |
| `qs:t:{questId}` | Tick timestamp when the quest started (for time limits) |
| `qs:cd:{questId}` | Tick timestamp when the cooldown expires (for repeatables) |

---

## Defining a Quest

```ts
const MY_QUEST: QuestDefinition = {
  id: "my_quest_01",
  title: "My Quest",
  description: "Do something cool.",
  requirements: [
    {
      id: "kills",
      type: "counter",
      label: "Kill creepers",
      tracker: { type: "entity_kill", entityTypeId: "minecraft:creeper" },
      target: 3,
    },
    {
      id: "collect",
      type: "counter",
      label: "Collect gunpowder",
      tracker: { type: "item_collect", itemTypeId: "minecraft:gunpowder" },
      target: 3,
      showCondition: ["kills"], // hidden until "kills" is done
    },
  ],
  rewards: [
    { type: "item", itemTypeId: "minecraft:emerald", amount: 5 },
  ],
  timeLimit: 20 * 60 * 10,                   // optional: 10-minute time limit
  repeatable: { cooldownTicks: 20 * 60 * 5 }, // optional: repeatable, 5-min cooldown
};
```

Add it to the list passed to `buildQuests()` / `new QuestManager()`.

### Tracker types

| Type | Triggers on |
|---|---|
| `block_break` | Player breaks a specific block |
| `entity_kill` | Player kills a specific entity |
| `item_collect` | Player picks up a specific item |
| `custom` | Any event you wire up yourself |

Custom trackers receive a `playerId` and an `emit` callback, and must return an unsubscribe function:

```ts
tracker: {
  type: "custom",
  subscribe: (playerId, emit) => {
    const handler = world.afterEvents.someEvent.subscribe((ev) => {
      if (ev.player.id !== playerId) return;
      emit(1); // advance by 1
    });
    return () => world.afterEvents.someEvent.unsubscribe(handler);
  },
}
```

### Fail conditions

Polled every tick. If the check returns `true`, the quest fails immediately.

```ts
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
```

---

## Admin Commands

All commands use `/scriptevent` and require operator permissions.

| Command | Description |
|---|---|
| `/scriptevent qs:ui` | Open the Quest Journal UI |
| `/scriptevent qs:journal` | Give yourself a Quest Journal book |
| `/scriptevent qs:stats` | Open the stats screen |
| `/scriptevent qs:start <quest_id>` | Force-start a quest |
| `/scriptevent qs:complete <quest_id>` | Force-complete a quest |
| `/scriptevent qs:reset <quest_id>` | Reset and restart a quest |

---

## Setup & Development

**Requirements:** Node.js, Minecraft Bedrock 1.26+

```bash
# Install dependencies
npm install

# Build
npm run build

# Build and deploy to local Minecraft installation
npm run local-deploy

# Package as .mcaddon
npm run mcaddon
```

The deploy command copies the behavior pack and compiled scripts directly into:
```
%AppData%\Minecraft Bedrock\Users\Shared\games\com.mojang\development_behavior_packs\quest_system
```

---

## Tech Stack

- **Language:** TypeScript 5.5, compiled to ES2015
- **API:** `@minecraft/server` v2.6.0, `@minecraft/server-ui` v2.0.0
- **Build:** `@minecraft/core-build-tasks` (just-scripts + esbuild)
- **Min engine version:** 1.26.0
