# Technical Specification — UTTSBMKG-TCG

This document specifies the SpacetimeDB database schema, reducers, procedural hex map generation, LOS/vision algorithms, and Angular + Canvas client implementation.

---

## 1. SpacetimeDB Schema (`server/src/lib.rs`)

All tables are `public` for the prototype. Client components enforce visual secrecy for opponent `?` groups.

### 1.1 Enums & Value Types

- **`GamePhase`**: `Lobby | Setup | Playing | Finished`
- **`TurnSubPhase`**: `ResourceGeneration | ResourceSpending | Action`
- **`PlayerRole`**: `Kiraly | Foldesur`
- **`TerrainType`**: `OffIsland | Land | Lake | Mountain`
- **`GroupVisibility`**: `Hidden | Visible | Splitting`
- **`UnitTypeId`**: `Infantry | Archer | Cavalry | Siege` *(prototype unit catalog)*

### 1.2 Tables

#### `game_state` (singleton row, `id = 0`)
| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | `u32` (PK) | Always `0` |
| `phase` | `GamePhase` | Current game state |
| `turn_number` | `u32` | Starts at `1` when entering `Playing` |
| `sub_phase` | `TurnSubPhase` | `ResourceGeneration`, `ResourceSpending`, `Action` |
| `initiative_seat` | `u8` | Seat (`0..4`) currently holding the Initiative marker |
| `draft_seat` | `u8` | Seat (`0..4`) currently picking a starting spawn in `Setup` |
| `death_counter` | `u32` | Király survival countdown (TBD value, e.g. `15`, manually decremented per turn) |
| `map_seed` | `u64` | Seed used for procedural island generation |
| `map_radius` | `i32` | Axial hex radius (default `7`) |
| `winner_seat` | `Option<u8>` | Set when `phase == Finished` |
| `win_reason` | `String` | Description of victory condition met |

#### `player`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `identity` | `Identity` (PK) | SpacetimeDB caller identity |
| `seat` | `u8` | `0` = Király, `1..=4` = Földesúrs |
| `username` | `String` | Display name entered in lobby |
| `role` | `PlayerRole` | `Kiraly` or `Foldesur` |
| `color_hex` | `String` | Distinct seat color on the hex canvas |
| `city_q` | `Option<i32>` | Drafted starting city axial `q` |
| `city_r` | `Option<i32>` | Drafted starting city axial `r` |
| `connected` | `bool` | Updated via `client_connected` / `client_disconnected` |

#### `hex_tile`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | `u64` (PK) | Encoded `(q, r)` key |
| `q` | `i32` | Axial coordinate `q` |
| `r` | `i32` | Axial coordinate `r` |
| `terrain` | `TerrainType` | `OffIsland`, `Land`, `Lake`, `Mountain` |
| `region` | `u8` | `0..=4` for the 5 island regions (`255` if `OffIsland`) |
| `is_spawn_candidate` | `bool` | `true` for the 5 generated candidate city hexes |
| `city_owner_seat` | `Option<u8>` | Seat owning the city on this hex, if drafted |

#### `unit_group`
Represents either a visible single-type unit OR a hidden `?` group (or a group mid-split).
| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | `u64` (PK, auto-inc) | Also serves as the public `? #<id>` token label |
| `owner_seat` | `u8` | Seat `0..=4` |
| `q` | `i32` | Current axial `q` |
| `r` | `i32` | Current axial `r` |
| `visibility` | `GroupVisibility` | `Hidden` (`?`), `Visible` (single-type), or `Splitting` |
| `acted_this_turn` | `bool` | Resets to `false` each turn; forced to `true` on forced split |

#### `unit_stack`
Stackable unit-type counters belonging to a `unit_group`.
| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | `u64` (PK, auto-inc) | |
| `group_id` | `u64` | Foreign key to `unit_group.id` |
| `unit_type` | `UnitTypeId` | `Infantry`, `Archer`, `Cavalry`, `Siege` |
| `count` | `u32` | Number of units of this type in the group |
| `placed` | `bool` | Used during `Splitting` to track which types still need hex placement |

#### `attack_card`
Local attack cards attached to a `unit_group`.
| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | `u64` (PK, auto-inc) | |
| `group_id` | `u64` | Local owner `unit_group.id` |
| `name` | `String` | Card name (e.g., `"Volley"`, `"Cavalry Charge"`) |
| `damage` | `u32` | `DMG` dealt by this card |
| `min_range` | `u32` | Minimum hex distance |
| `max_range` | `u32` | Maximum hex distance |
| `required_unit_type` | `Option<UnitTypeId>` | Optional type requirement to execute |

#### `game_log`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | `u64` (PK, auto-inc) | |
| `turn_number` | `u32` | |
| `actor_seat` | `Option<u8>` | |
| `message` | `String` | Public tabletop action log entry |

---

## 2. Prototype Unit Catalog (Placeholder Stats)

Since final unit stats are TBD, the prototype includes 4 placeholder unit types:

| Unit Type | `HP/unit` | `Movespeed` | Vision Radius (`floor(1.5 × speed)`) | Notes |
| :--- | :---: | :---: | :---: | :--- |
| **Infantry** | 10 | 2 | 3 | Balanced frontline stack |
| **Archer** | 6 | 2 | 3 | Suited for ranged cards |
| **Cavalry** | 12 | 4 | 6 | High mobility & vision |
| **Siege** | 15 | 1 | 1 | Slow, heavy artillery |

And quick-add Attack Card presets in the Sandbox panel (or custom values):
- **Skirmish Strike** (`DMG 12`, range `1..1`, any unit)
- **Arrow Volley** (`DMG 14`, range `1..3`, requires `Archer`)
- **Lance Charge** (`DMG 24`, range `1..1`, requires `Cavalry`)
- **Bombard** (`DMG 35`, range `2..4`, requires `Siege`)

---

## 3. SpacetimeDB Reducers

### 3.1 Lifecycle & Lobby
- `init` / `client_connected` / `client_disconnected`: Initializes singleton `GameState` on first boot; updates `player.connected` during an active match, or removes the player from the lobby if `phase == Lobby`.
- `join_lobby(username: String, desired_role: PlayerRole)`:
  - Validates `phase == Lobby`, non-empty username, and seat availability (`Kiraly` = seat `0`; `Foldesur` = first open seat in `1..=4`).
  - Reconnecting with an existing `Identity` updates `username` / `connected = true`.
  - When all 5 seats (`0..=4`) are filled, calls internal `generate_map()` and transitions `phase` to `Setup` with `draft_seat = 0` (`Kiraly`).
- `leave_lobby()`: Removes caller during `Lobby` phase.
- `pick_spawn(q: i32, r: i32)`:
  - Validates `phase == Setup`, caller is `draft_seat`, and `(q, r)` is an unclaimed `is_spawn_candidate` hex.
  - Assigns `city_owner_seat`, `player.city_q/r`.
  - Advances `draft_seat` (`0 -> 1 -> 2 -> 3 -> 4`). After seat `4` picks, sets `phase = Playing`, `turn_number = 1`, `sub_phase = ResourceGeneration`, `initiative_seat = 0` (`Kiraly`).

### 3.2 Turn & Initiative Controls (Manual)
- `advance_phase()`: Moves `ResourceGeneration -> ResourceSpending -> Action -> next turn ResourceGeneration` (resets all `unit_group.acted_this_turn = false`, advances `initiative_seat = (initiative_seat + 1) % 5`, decrements `death_counter` if `> 0`).
- `set_initiative(seat: u8)`: Manual override if tabletop players want to adjust the Initiative marker.
- `declare_victory(winner_seat: u8, reason: String)`: Manually ends the game (`phase = Finished`) when a player meets an overthrow condition or `death_counter == 0`.
- `reset_game()`: Clears board/units/cards/players and returns to `Lobby`.

### 3.3 Sandbox Spawning (Prototype Helpers)
- `sandbox_spawn_unit(q: i32, r: i32, unit_type: UnitTypeId, count: u32, start_hidden: bool)`:
  - Spawns a unit stack on `(q, r)` (creates a `UnitGroup` owned by caller, or adds to caller's `?` group on that hex if merging out of vision).
- `sandbox_add_card(group_id: u64, name: String, damage: u32, min_range: u32, max_range: u32, required_unit_type: Option<UnitTypeId>)`:
  - Adds an attack card directly to a unit group's local deck.
- `sandbox_adjust_stack(stack_id: u64, delta: i32)`:
  - Manually increments/decrements unit counters (deletes stack/group if count reaches `0`).

### 3.4 Manual Board Actions
- `move_unit(group_id: u64, target_q: i32, target_r: i32)`:
  - Validates `phase == Playing`, `sub_phase == Action`, ownership, `!acted_this_turn`, passable destination (not `Mountain`/`OffIsland`; `Lake` blocked unless special rule), hex distance `<= effective_movespeed`, and destination unoccupied (no unit/group on target hex).
  - Updates `(q, r)` and marks `acted_this_turn = true`.
- `toggle_visibility(group_id: u64, visibility: GroupVisibility)`:
  - Manual tabletop toggle to flip a single-type unit between `Visible` and `Hidden` (`?`) when leaving/entering vision.
- `merge_units(source_group_id: u64, target_group_id: u64)`:
  - Validates both groups belong to caller, are within `source`'s movespeed, and `source` has `!acted_this_turn`.
  - Combines `UnitStack` rows (summing counts for matching `UnitTypeId`) and transfers all `AttackCard` rows onto `target_group_id`. Sets `target_group.visibility = Hidden` (`?`) and marks `acted_this_turn = true`. Deletes `source_group_id`.
- `trigger_forced_split(group_id: u64)`:
  - Any player (spotting enemy, attacker, or owner) can manually trigger a forced split on a `Hidden` (`?`) group.
  - Marks `group.visibility = Splitting` and **`acted_this_turn = true`** (unit involved in forced split loses its remaining action for the turn). If the `?` group only has 1 stack type, it immediately becomes `Visible` in place with `acted_this_turn = true`.
- `place_split_stack(stack_id: u64, target_q: i32, target_r: i32)`:
  - Owner manually places each `UnitStack` of a `Splitting` group onto a valid unoccupied passable hex (prioritizing within `unit_type.movespeed`, or nearest valid hex outside if space is insufficient).
  - Creates a new `Visible` single-type `UnitGroup` (`acted_this_turn = true`) at `(target_q, target_r)` and moves the `UnitStack` to it.
  - Once all stacks of the `Splitting` group are placed, the original group holds the remaining pool of `AttackCard`s until assigned (or transfers remaining cards to the last placed unit if unassigned) via `assign_split_card`.
- `assign_split_card(card_id: u64, target_group_id: u64)`:
  - Moves an attack card from a splitting pool (or between split sibling units during split resolution) to the chosen split unit owned by caller.
- `execute_attack(attacker_group_id: u64, card_id: u64, target_q: i32, target_r: i32)`:
  - Validates ownership, `!acted_this_turn`, `card_id` belongs to `attacker_group_id`, distance `(attacker -> target)` within `[min_range, max_range]`, and `required_unit_type` (if set) is present in `attacker_group_id`.
  - Permanently deletes `card_id` (consumable ammo), marks `acted_this_turn = true`, and logs the attack (`DMG`, target hex `(target_q, target_r)`).
  - Note: If `(target_q, target_r)` holds a `Hidden` (`?`) group, players trigger `trigger_forced_split` before applying casualties via `apply_casualties`.
- `apply_casualties(target_group_id: u64, damage: u32)`:
  - Computes `removed = damage / hp_per_unit` (integer floor division) for a `Visible` single-type unit, decrements the stack counter (removing the unit if `0` remain), and logs the result. (Per-attack threshold only; remainder damage is discarded.)

---

## 4. Hex Math, Procedural Island & LOS

### 4.1 Axial Hex Coordinates `(q, r)`
Pointy-top axial coordinates with cube conversion `(x = q, z = r, y = -q - r)`:
- **Hex Distance**: `max(|dq|, |dr|, |dq + dr|)`
- **Map Radius `R = 7`**: Generates `169` hexes (`3R^2 + 3R + 1`).
- **Procedural Island**:
  - Uses deterministic PRNG (`SplitMix64`) from `map_seed`.
  - Outer boundary ring (`dist == R`) is `OffIsland`, plus irregular coastal indentations (`dist >= R - 1` noise) while keeping a connected central island (`BFS` connectivity check).
  - Assigns 5 angular/Voronoi **regions (`0..=4`)** across island land hexes.
  - Places **Extra-Big Mountains** (~8–10% of interior hexes) and **Internal Lakes** (~6–8% of interior hexes), ensuring all 5 regions remain connected.
  - Picks **5 well-spaced `is_spawn_candidate` Land hexes** (1 per region where possible, maximizing minimum pairwise distance).

### 4.2 Vision & Line of Sight (LOS)
- **Vision Radius**: `floor(1.5 * effective_movespeed)`.
- **LOS Check (Helper Overlay)**: Cube-lerp line sampling between `(q1, r1)` and `(q2, r2)` across `N = hex_distance` steps (with tiny epsilon nudge `(1e-6, 2e-6, -3e-6)` to break hex-edge ties consistently). If any strictly intermediate hex is `Mountain`, LOS is blocked.

---

## 5. Frontend Specification (`client/`)

### 5.1 Tech Stack
- **Angular** (standalone components, Signals for reactive state)
- **SpacetimeDB TypeScript SDK** (`spacetimedb`)
- **HTML5 `<canvas>`** for interactive hex map rendering (pan, zoom, hover/selection, region tinting, terrain icons, `?` tokens, unit badges, vision/movespeed/attack-range overlays)

### 5.2 Key Angular Components & Services
- `SpacetimeService`: Manages WebSocket `DbConnection` (ephemeral anonymous identity per tab), table subscriptions, and typed reducer wrappers.
- `GameStoreService`: Reactive signals derived from synced SpacetimeDB tables (`gameState`, `players`, `me`, `tiles`, `unitGroups`, `unitStacks`, `attackCards`, `logs`) plus current UI interaction mode (`Select`, `Move`, `Attack`, `Merge`, `PlaceSplit`).
- `HexMath`: Pointy-top axial-to-pixel projection, pixel-to-axial picking, hex distance, reachable BFS tiles, and LOS-filtered vision hex set.
- `LobbyComponent`: Username input, Király / Földesúr seat selector, live 5-slot roster, connection status.
- `BoardCanvasComponent`: Responsive full-bleed `<canvas>` rendering hex grid, 5 regions, lakes, mountains, cities, `?` tokens, single-type unit stacks with count badges, and interactive range/vision overlays.
- `HudBarComponent`: Phase indicator, turn counter, Death counter, rotating Initiative seat indicator, `Advance Phase`, `Declare Victory`, and `Reset` controls.
- `UnitInspectorComponent`: Shows selected hex/unit info (hides enemy `?` composition!), manual `Move`, `Merge`, `Trigger Split`, `Place Split`, `Toggle ?`, and `Attack` workflow.
- `PlayerScreenComponent`: Owner-only private tray listing all of the player's `?` groups, hidden stack counts, and local attack decks.
- `SandboxPanelComponent`: Spawn units at city/hex, add preset or custom attack cards, adjust stack counts.
- `GameLogComponent`: Live chronological action & combat feed.

