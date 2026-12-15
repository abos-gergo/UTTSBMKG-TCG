# Units, Hidden Groups (`?`), Vision & Decks

## Core Unit Model

- **Map Presence**: A unit (or unit group) is a moveable tile/token on the hexagonal map.
- **Unit Counters**: Each unit type uses **stackable counters** indicating how many individual units of that type are present in the stack.
- **Spawning & Recruitment** *(details TBD)*:
  - Units can be spawned at a friendly city containing the required buildings (see `BUILDING_CARDS.md`, TBD).
  - Units can also be recruited at map objectives (TBD).

## Hex Occupancy & Movement Rules

- **One Unit/Group Per Hex**: Strictly **one** visible single-type unit or **`?` group** may occupy a hex at a time. No two units (friendly or enemy) may share a tile, except temporarily when merging into a `?` group out of enemy vision.
- **Passing Through Units**:
  - Units **may pass through** hexes occupied by **friendly** units during movement, but must end their movement on an unoccupied hex (unless merging out of enemy vision).
  - **Enemy** units block movement through their hexes.
- **Group Movespeed**: The effective movespeed of a mixed `?` group is the **minimum** `movespeed` among all unit types currently in that group.

## Physical Fog of War (`?` Tokens)

To support physical tabletop play without computer-enforced fog of war:

- **Public Position, Hidden Composition**: Any unit or unit group that is **out of all enemies' vision** moves on the board as a **`?` token** (even if it contains only a single unit type).
  - The token's **hex position** is public to all players.
  - Its **composition** (unit types, stackable counter quantities, and local attack deck) is kept secret off-board / behind a player screen, linked to that `?` token's ID.
- **Re-hiding**: Whenever a visible single-type unit exits all enemies' vision, it flips back into a `?` token.

## Vision & Line of Sight

- **Vision Radius**:
  $$\text{Vision Radius} = \lfloor 1.5 \times \text{Effective Movespeed} \rfloor$$
  - Uses the unit's `movespeed` (or the **minimum** `movespeed` for a mixed `?` group), rounded **down** (`floor`).
- **Terrain Blocking**: Extra-big mountains block line of sight (see [MAP.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/MAP.md)).

## Merging

- **Condition**: Friendly units can **only merge when out of all enemies' vision**. Moving onto a friendly `?` hex out of enemy vision combines them into a single `?` group.
- **Attack Deck Pooling**: When units merge, their local attack decks are pooled together into the `?` group's single local attack deck.

## Forced Splitting (Entering Vision)

- **Trigger**: As soon as **any enemy gains vision** of a `?` group (or when an attack hits a `?` group; see [ACTION.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/ACTION.md)), it is **immediately and involuntarily** revealed and split into single-type units.
- **Action Cost & Penalty**:
  - Splitting itself is involuntary and free (does not spend an action to execute the split).
  - However, **any unit involved in a forced split loses its remaining action for the current turn** (whether it had already acted or not).
- **Placement**:
  - Each unit type in the `?` group becomes its own single-type unit stack, placed on valid unoccupied hexes within radius of **that unit type's own `movespeed`** from the original `?` tile (respecting the 1-unit-per-hex limit and terrain passability).
  - **Insufficient Space**: If fewer valid unoccupied hexes exist within that radius than unit types to place, excess unit types are placed on the **nearest valid hexes outside the radius** (or **destroyed** if completely trapped with no reachable valid hexes).
- **Attack Deck Distribution**: Upon splitting, the owning player **freely divides** the `?` group's pooled local attack deck among the newly split units *(individual cards may still require specific unit types to be played)*.

## Local Attack Decks

- Every unit / `?` group has its own **local attack deck**.
- Cards are purchased **card-by-card at rest** (e.g., at a barracks/city, *details TBD*) and remain local to that unit/group afterward.
- See [ACTION.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/ACTION.md) for how attack cards are executed and consumed.
