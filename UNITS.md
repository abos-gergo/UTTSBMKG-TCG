A unit is a moveable tile on the map.
Units can be "spawned" at a city containing the required buildings (see BUILDING_CARDS.md).
Units can be also recruited at objectives.
A unit is a mix of unit types, moving as a ? mark on the map, until out of vision for anybody else.
Each init type has a counter, meaning how many of that unit is present. (stackable markers)
Once in vision, they must be split into units each with a single unit type. They can be split into tiles in radius of that types movespeed from the original tile
Vision radius is 1,5x movespeed.
Movespeed in the case of merged unit types is the minimum of the unit types' speed.
Each merged unit has an attack deck, the deck must be purchased at rest of that group card-by-card (e.g at barracks), it is local to that unit group afterwards.
