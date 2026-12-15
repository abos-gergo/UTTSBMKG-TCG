export type GamePhase = 'Lobby' | 'Setup' | 'Playing' | 'Finished';
export type TurnSubPhase = 'ResourceGeneration' | 'ResourceSpending' | 'Action';
export type PlayerRole = 'Kiraly' | 'Foldesur';
export type TerrainType = 'OffIsland' | 'Land' | 'Lake' | 'Mountain';
export type GroupVisibility = 'Hidden' | 'Visible' | 'Splitting';
export type UnitTypeId = 'Infantry' | 'Archer' | 'Cavalry' | 'Siege';

export interface GameStateRow {
  id: number;
  phase: GamePhase;
  turnNumber: number;
  subPhase: TurnSubPhase;
  initiativeSeat: number;
  draftSeat: number;
  deathCounter: number;
  mapSeed: bigint;
  mapRadius: number;
  winnerSeat: number | null;
  winReason: string;
}

export interface PlayerRow {
  identityHex: string;
  seat: number;
  username: string;
  role: PlayerRole;
  colorHex: string;
  cityQ: number | null;
  cityR: number | null;
  connected: boolean;
}

export interface HexTileRow {
  id: bigint;
  q: number;
  r: number;
  terrain: TerrainType;
  region: number;
  isSpawnCandidate: boolean;
  cityOwnerSeat: number | null;
}

export interface UnitGroupRow {
  id: bigint;
  ownerSeat: number;
  q: number;
  r: number;
  visibility: GroupVisibility;
  actedThisTurn: boolean;
}

export interface UnitStackRow {
  id: bigint;
  groupId: bigint;
  unitType: UnitTypeId;
  count: number;
  placed: boolean;
}

export interface AttackCardRow {
  id: bigint;
  groupId: bigint;
  name: string;
  damage: number;
  minRange: number;
  maxRange: number;
  requiredUnitType: UnitTypeId | null;
}

export interface GameLogRow {
  id: bigint;
  turnNumber: number;
  actorSeat: number | null;
  message: string;
}

export interface UnitTypeStats {
  type: UnitTypeId;
  label: string;
  hpPerUnit: number;
  movespeed: number;
  shortCode: string;
}

export const UNIT_CATALOG: Record<UnitTypeId, UnitTypeStats> = {
  Infantry: { type: 'Infantry', label: 'Infantry', hpPerUnit: 10, movespeed: 2, shortCode: 'INF' },
  Archer: { type: 'Archer', label: 'Archer', hpPerUnit: 6, movespeed: 2, shortCode: 'ARC' },
  Cavalry: { type: 'Cavalry', label: 'Cavalry', hpPerUnit: 12, movespeed: 4, shortCode: 'CAV' },
  Siege: { type: 'Siege', label: 'Siege', hpPerUnit: 15, movespeed: 1, shortCode: 'SGE' },
};

export interface CardPreset {
  name: string;
  damage: number;
  minRange: number;
  maxRange: number;
  requiredUnitType: UnitTypeId | null;
}

export const CARD_PRESETS: CardPreset[] = [
  { name: 'Skirmish Strike', damage: 12, minRange: 1, maxRange: 1, requiredUnitType: null },
  { name: 'Arrow Volley', damage: 14, minRange: 1, maxRange: 3, requiredUnitType: 'Archer' },
  { name: 'Lance Charge', damage: 24, minRange: 1, maxRange: 1, requiredUnitType: 'Cavalry' },
  { name: 'Bombard', damage: 35, minRange: 2, maxRange: 4, requiredUnitType: 'Siege' },
];

