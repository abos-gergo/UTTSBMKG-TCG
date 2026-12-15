# System Architecture — UTTSBMKG-TCG

## Overview

UTTSBMKG-TCG is implemented as a **single-server, single-lobby digital tabletop prototype** built to mirror physical board game rules:

- **Backend (`server/`)**: A **Rust SpacetimeDB module** acting as the authoritative shared tabletop state and transaction log.
- **Frontend (`client/`)**: An **Angular (TypeScript)** single-page application combining an interactive **HTML5 `<canvas>`** hex board with **HTML/CSS UI panels** (lobby, player screen for hidden `?` stacks, local attack decks, sandbox controls, and turn/initiative HUD).

```
┌─────────────────────────────────────────────────────────────┐
│                   Browser (Angular + Canvas)                │
│                                                             │
│  ┌──────────────────────┐   ┌────────────────────────────┐  │
│  │  HTML5 Hex <canvas>  │   │   HTML UI Panels & HUD     │  │
│  │  - Island & Regions  │   │   - Lobby / Role Select    │  │
│  │  - Tokens & '?'      │   │   - Hidden '?' Player Tray │  │
│  │  - Vision/Move Aids  │   │   - Local Attack Decks     │  │
│  └──────────┬───────────┘   │   - Sandbox & Combat Log   │  │
│             │               └──────────────┬─────────────┘  │
│             └──────────────┬───────────────┘                │
│                            ▼                                │
│               SpacetimeService (TS SDK)                     │
└────────────────────────────┬────────────────────────────────┘
                             │ WebSocket (Subscribe + Reducers)
                             ▼
┌─────────────────────────────────────────────────────────────┐
│                SpacetimeDB Server (Rust Module)             │
│                                                             │
│  - Tables: GameState, Player, HexTile, UnitGroup,           │
│            UnitStack, AttackCard, GameLog                   │
│  - Reducers: Lobby, Draft, Manual Tabletop Actions,         │
│              Sandbox Spawners, Phase/Initiative             │
└─────────────────────────────────────────────────────────────┘
```

## Core Architectural Principles

### 1. Physical-First Manual Execution
Per [README.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/README.md), nothing happens automatically behind the scenes:
- Reducers represent **explicit manual player actions** (move token, merge into `?`, trigger/place forced split, play & discard card, apply casualties, pass initiative, advance phase).
- Lightweight validation enforces board invariants (passable terrain, 1 unit/group per hex, valid card consumption) without auto-triggering hidden cascades.
- The Canvas UI renders **visual helper overlays** (movespeed reach, `floor(1.5 × movespeed)` vision radius with mountain LOS blocking, attack range) to assist players at the virtual table.

### 2. Prototype Fog-of-War Visibility
- All SpacetimeDB tables are `public` for rapid prototyping and debugging.
- The Angular client enforces **player-screen secrecy**:
  - For any `UnitGroup` in `Hidden` (`?`) state owned by another player, the UI renders only the public `?` marker + ID on the map and hides unit types, counter stacks, and local attack cards.
  - The owning player inspects and manages all of their `?` groups and local decks inside their private HTML "Player Screen" tray.

### 3. No-Auth Single Lobby (Per-Tab Anonymous Identity)
- No login or account registration is required.
- Players connect to the single server database, enter a **username**, and pick a seat (**1 Király** or one of **4 Földesúr** slots).
- Each browser tab connects with a fresh ephemeral SpacetimeDB `Identity` (no `localStorage` token persistence), allowing 5 tabs in the same browser to join as 5 separate players during prototyping.

## Game State Machine

```
[Lobby] ──(5 players connected: 1 Király + 4 Földesúr)──▶ [Setup (Spawn Draft)]
                                                                 │
                                        (All 5 cities placed:    │
                                         Király first, then      │
                                         4 Földesúrs in order)   │
                                                                 ▼
[Finished] ◀──(Victory declared / Király overthrown)────── [Playing (Ticks)]
```

1. **Lobby**: Waits for 5 players to join with usernames and fill `1 Király` + `4 Földesúr` seats. Automatically generates the island map and enters `Setup` when the 5th seat is filled.
2. **Setup (Spawn Draft)**: Király selects 1 of 5 pre-designated candidate spawn hexes first, followed by the 4 Földesúrs in seat order. Turn 1 begins immediately after the 5th city is placed, with Király holding the starting Initiative marker.
3. **Playing (Ticks)**: Cycles through `ResourceGeneration` → `ResourceSpending` → `Action` phases. Players execute unit actions openly and simultaneously during `Action`, resolving any disputes using the rotating `Initiative` seat order.
4. **Finished**: Displays the winner (`Király` or usurping `Földesúr`) and offers a `Reset / New Game` reducer to return to the Lobby.

## Repository Layout

```
UTTSBMKG-TCG/
├── README.md               # Game overview & doc index
├── ARCHITECTURE.md         # System architecture (this file)
├── TECH_SPEC.md            # Tables, reducers, hex math, UI spec
├── GAMEPLAY.md             # Rules: players, victory, ticks, initiative
├── MAP.md                  # Rules: hex island, regions, terrain
├── UNITS.md                # Rules: occupancy, '?', vision, merge/split
├── ACTION.md               # Rules: action economy, cards, combat
├── ECONOMY.md              # Deferred economy notes (TBD)
├── server/                 # SpacetimeDB Rust module (Cargo crate)
│   ├── Cargo.toml
│   └── src/
│       ├── lib.rs          # Tables, lifecycle hooks, reducers
│       ├── hex.rs          # Axial hex math, distance, LOS raycast
│       └── map_gen.rs      # Deterministic procedural island generator
└── client/                 # Angular + HTML5 Canvas frontend
    ├── package.json
    ├── angular.json
    └── src/
        └── app/
            ├── core/       # SpacetimeDB service, hex math, state store
            ├── features/   # Lobby, Canvas Board, Player Screen, Sandbox
            └── module_bindings/ # Generated (or typed) SpacetimeDB bindings
```

