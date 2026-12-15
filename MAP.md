# Map & Terrain

## Map Generation & Structure

- **Grid**: Hexagonal tile map.
- **Island Layout**: Randomly generated per game; the playable landmass must form an **island**.
- **Off-Island Hexes**: Water/void hexes outside the island do not participate in play.
- **Regions**: The island is split into **5 regions** *(exact biomes and regional mechanics TBD)*.
- **Candidate City Spawns**: Map generation designates **5 starting city hexes** for players to draft/choose from during setup (see [GAMEPLAY.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/GAMEPLAY.md)).

## Terrain Features & Passability

| Feature | Movement Passability | Line of Sight (Vision) | Notes |
| :--- | :--- | :--- | :--- |
| **Standard Island Hex** | Passable | Clear | Region biome rules TBD |
| **Internal Lakes** | **Impassable by default** | Clear *(unless specified otherwise)* | Can only be crossed if a specific unit type or card explicitly grants water/lake crossing |
| **Extra-Big Mountains** | **Completely uncrossable** by any units | **Blocks line of sight** | Hard obstacle for both movement and vision |
| **Off-Island Hexes** | Out of play | Out of play | Cannot be entered or targeted |
