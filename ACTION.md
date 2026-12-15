# Unit Actions & Combat

## Action Economy

- Each unit (or `?` group) has a **single individual action per turn**:
  - **Movement**: Move up to the unit's (or group's minimum) `movespeed` across valid hexes (see [UNITS.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/UNITS.md) and [MAP.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/MAP.md)).
  - **Attack**: Execute one attack using a card from the unit's local attack deck.
- **Forced Split Penalty**: Any unit involved in a forced split loses its remaining action for that turn (see [UNITS.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/UNITS.md)).

## Attack Execution & Cards

1. **Target Any Tile in Range**: Every unit can attack any other tile within its range — **that tile can be anything** (an enemy unit, a friendly unit, a `?` token, or an empty hex).
2. **Range Source**: Attack range is defined by the **Attack Card** *(or the unit type sets a maximum range and the card defines the attack pattern/AoE within it)*.
3. **Play & Permanently Consume 1 Card**:
   - On an Attack action, the player chooses **1 card** from that unit's **local attack deck**, executes the attack, and discards the card.
   - **Consumable Ammo**: Discarded attack cards are **permanently spent** (removed from the unit's deck) until new cards are purchased at rest (e.g., at a barracks/city).
   - A unit with **no attack cards** cannot execute an Attack action.

## Hidden `?` Groups in Combat

- **Attacking While Hidden**: A `?` group **can** execute an Attack while out of all enemies' vision (e.g., ambush or long-range artillery). Even though the played attack card is public, the attacking group remains a `?` token as long as no enemy has vision of its hex.
- **Attacking a Hidden `?` Target**: Hitting a `?` group with an attack **immediately reveals and splits it** (following the forced-split rules in [UNITS.md](file:///home/darkauran/Documents/UTTSBMKG-TCG/UNITS.md)) **before** damage is applied, allowing the attacker to target one of the newly split single-type units.

## Damage & Casualties

- **Unit HP Stat**: Each unit type has an `HP/unit` stat (theoretical group overall HP = `HP/unit × unit count`).
- **Casualty Calculation**: Dealing `DMG` to a single-type unit removes:
  $$\text{Units Removed} = \left\lfloor \frac{\text{DMG}}{\text{HP/unit}} \right\rfloor$$
- **No Wound Carryover**: Damage is evaluated strictly **per attack**. Any leftover `DMG` that is insufficient to remove another full unit is **lost** (no persistent partial wound counters).
- **Friendly Fire**: Allied units can also damage allies — **friendly fire is enabled**.
