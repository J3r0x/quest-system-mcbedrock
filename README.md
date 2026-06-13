# QuestForge — Quest Framework for Minecraft Bedrock

A **complete, extensible quest framework** for Minecraft Bedrock Edition, built with TypeScript and the Scripting API 2.7.0. Features a pluggable tracker system, event-driven architecture, 11 game modules, and a fluent DSL for defining quests.

---

## Architecture

```
main.ts  →  QuestEngine  →  EventBus  →  11 Modules (notifications, progression, daily, …)
              ↕                      
         TrackerRegistry (11 built-in trackers)
              ↕
         Persistence v2 (versioned, chunked DP store)
```

---

## Project Structure

```
scripts/
├── main.ts                          Bootstrap
├── framework/                        THE FRAMEWORK
│   ├── index.ts                      Public API facade
│   ├── QuestEngine.ts                Quest lifecycle
│   ├── EventBus.ts                   Typed pub/sub
│   ├── TrackerRegistry.ts            Pluggable trackers
│   ├── builder.ts                    Fluent DSL
│   ├── types.ts                      Type definitions (v2)
│   ├── trackers/index.ts            11 built-in trackers
│   └── persistence/store.ts          Versioned KV store + chunking
├── modules/                          GAMEPLAY
│   ├── notifications/                Titles, sounds, particles
│   ├── progression/                  XP, levels
│   ├── daily/                        Daily rotation
│   ├── leaderboard/                  Top 10 + speed records
│   ├── procedural/                   Generated contracts
│   ├── npc/                          Quest givers
│   ├── party/                        Co-op parties
│   ├── community/                    Server-wide objectives
│   ├── season/                       Season pass (20 tiers)
│   ├── achievements/                 8 achievements + titles
│   ├── waypoints/                    Compass + particles
│   └── editor/                       In-game quest editor
├── ui/
│   └── Journal.ts                    8-tab journal UI
└── content/
    └── quests/index.ts               Campaign + daily quests (DSL)
```

---

## Quick Start

```ts
import { quest, kill, item, xpReward } from "./framework/builder";

const myQuest = quest("slay_dragon")
  .title("Slay the Dragon")
  .desc("Defeat the Ender Dragon.")
  .category("story")
  .objective(kill("minecraft:ender_dragon", 1))
  .reward(item("minecraft:diamond", 64))
  .xp(1000)
  .timeLimit(20 * 60 * 30)
  .build();

engine.registerDefinition(myQuest);
engine.startQuest(player, "slay_dragon");
```

---

## Features

### Framework
- Quest chains, time limits, repeatable quests, fail conditions, staged requirements
- 11 pluggable trackers (kill, break, place, collect, use, consume, interact, travel, location, dimension, deliver)
- EventBus-driven architecture (engine emits, modules subscribe)
- DSL builder: `quest().title().objective().reward().xp().build()`
- Persistence v2 with schema versioning, chunking for >32KB values, auto-migration

### Game Modules
| Module | Key Feature |
|---|---|
| Daily | 3/day from 8-quest pool, deterministic rotation, bonus |
| Leaderboard | Top 10 + speed records per quest |
| Procedural | Random contracts scaled to player level |
| NPC | Bind quests to tagged entities (`qs:giver:name`) |
| Party | Create/invite/accept/leave; shared progress |
| Community | Server-wide objectives, milestones, global rewards |
| Season | 30-day pass, 20 tiers, claimable rewards |
| Achievements | 8 unlocks + cosmetic titles |
| Waypoints | Compass HUD + particle trails |
| Editor | In-game admin tool (data-driven, persisted) |

---

## Admin Commands

```
/scriptevent qs:ui
/scriptevent qs:start <id>
/scriptevent qs:complete <id>
/scriptevent qs:reset <id>
/scriptevent qs:editor          (requires qs:admin tag)
/scriptevent qs:party create|invite <player>|accept|leave
```

---

## Persistence

### Player Properties
`qs:active`, `qs:completed`, `qs:failed`, `qs:stats` (completed, failed, streak, bestStreak, xp, level, seasonXp, unlockedTitles), `qs:p:{questId}`, `qs:t:{questId}`, `qs:cd:{questId}`, `qs:travel:{questId}`, `qs:daily:day`, `qs:daily:bonus:{day}`, `qs:season:xp`, `qs:season:tiers`, `qs:achievements`

### World Properties
`qs:lb:{playerId}`, `qs:rec:{questId}`, `qs:community:active`, `qs:season:state`, `qs:party:{partyId}`, `qs:custom:quests`, `qs:v`

---

## Development

```bash
npm install
npm run build
npm run local-deploy
npm run mcaddon
```

**Requirements:** Node.js 18+, Minecraft Bedrock 1.26+

**Tech:** TypeScript 5.5 | `@minecraft/server` v2.7.0 | `@minecraft/server-ui` v2.0.0
