Each unit has individual single action per turn.

Unit actions:
 - Movement - Based on movement speed
 - Attack

Attack: 
 - Every unit can attack any other tile in its range, that tile can be anything.
 - On attack, a player chooses 1 card from their attack deck, and executes that attack. Then discards the attack card.
 - A unit cannot attack if it has no attack cards.
 - Damaging a unit by DMG amount:
    - Each unit type has a hp/unit stat, the group has an overall HP (hp/unit * unit count)
    - DMG removes DMG/(hp/unit) units, rounded down.
    - Allied units can also damage allies. (Friendly Fire fenabled!)