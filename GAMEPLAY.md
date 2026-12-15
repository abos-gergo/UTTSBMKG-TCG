# Gameplay & Turn Structure

## Players & Setup

- **Player Count**: 5 players — **1 Király** and **4 Földesúr**.
- **Starting Cities**: Each player starts with 1 city.
- **Starting Placement**: Map generation defines **5 pre-designated candidate city hexes** across the island (see [MAP.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/MAP.md)). Players draft/choose their starting locations from these spawn points *(draft order TBD)*.

## Goals & Victory Conditions

The game uses **asymmetric immediate victory**:

- **Király (King)**:
  - Plays defensively to keep power until their **Death counter** expires *(exact counter value and decrement timing TBD)*.
  - Wins immediately if the Death counter expires while they still hold power.
- **Földesúr (Lords)**:
  - Each Földesúr plays **individually** (not collaboratively) to overthrow the Király.
  - A Földesúr **wins immediately** upon becoming Király by fulfilling any of the following conditions:
    1. **Regicide / Destruction**: Destroy the `Király Palotája` card.
    2. **Usurpation by Reputation**: Hold significantly higher Reputation *(threshold TBD)* and move a unit onto a tile adjacent to `Király Palotája`.
    3. **Economic Collapse**: Bankrupt the Király *(exact bankruptcy rule TBD)*.

## Turn ("Tick") Structure

UTTSBMKG-TCG is a turn-based game where players execute **"ticks" simultaneously**. Each turn consists of three phases in order:

1. **Resource Generation** *(details TBD)*
2. **Resource Spending** *(details TBD)*
3. **Action** — Units execute their actions on the map (see [ACTION.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/ACTION.md)).

## Open Simultaneous Play & Rotating Initiative

- **Open Simultaneous Execution**: During the **Action** phase, all players act openly and simultaneously around the table (no secret programmed orders).
- **Rotating Initiative**: Players track a rotating **Initiative** (first-player) marker that passes to the next player each round.
- **Conflict Resolution**: Initiative only becomes relevant when two or more players' actions conflict (e.g., contesting the same hex, simultaneous movement/attack timing disputes, or overlapping reactions). Conflicts resolve in **Initiative order** starting from the current first player.
