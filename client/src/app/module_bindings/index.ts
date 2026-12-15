import {
  DbConnectionBuilder as __DbConnectionBuilder,
  DbConnectionImpl as __DbConnectionImpl,
  type DbConnectionConfig as __DbConnectionConfig,
  type ErrorContextInterface as __ErrorContextInterface,
  type EventContextInterface as __EventContextInterface,
  type ReducerEventContextInterface as __ReducerEventContextInterface,
  type SubscriptionEventContextInterface as __SubscriptionEventContextInterface,
  procedures as __procedures,
  reducerSchema as __reducerSchema,
  reducers as __reducers,
  schema as __schema,
  t as __t,
  table as __table,
} from 'spacetimedb';

export const GamePhaseEnum = __t.enum('GamePhase', ['Lobby', 'Setup', 'Playing', 'Finished']);
export const TurnSubPhaseEnum = __t.enum('TurnSubPhase', ['ResourceGeneration', 'ResourceSpending', 'Action']);
export const PlayerRoleEnum = __t.enum('PlayerRole', ['Kiraly', 'Foldesur']);
export const TerrainTypeEnum = __t.enum('TerrainType', ['OffIsland', 'Land', 'Lake', 'Mountain']);
export const GroupVisibilityEnum = __t.enum('GroupVisibility', ['Hidden', 'Visible', 'Splitting']);
export const UnitTypeIdEnum = __t.enum('UnitTypeId', ['Infantry', 'Archer', 'Cavalry', 'Siege']);

const tablesSchema = __schema({
  game_state: __table(
    { name: 'game_state', public: true },
    {
      id: __t.u32().primaryKey(),
      phase: GamePhaseEnum,
      turn_number: __t.u32(),
      sub_phase: TurnSubPhaseEnum,
      initiative_seat: __t.u8(),
      draft_seat: __t.u8(),
      death_counter: __t.u32(),
      map_seed: __t.u64(),
      map_radius: __t.i32(),
      winner_seat: __t.option(__t.u8()),
      win_reason: __t.string(),
    }
  ),
  player: __table(
    { name: 'player', public: true },
    {
      identity: __t.identity().primaryKey(),
      seat: __t.u8(),
      username: __t.string(),
      role: PlayerRoleEnum,
      color_hex: __t.string(),
      city_q: __t.option(__t.i32()),
      city_r: __t.option(__t.i32()),
      connected: __t.bool(),
    }
  ),
  hex_tile: __table(
    { name: 'hex_tile', public: true },
    {
      id: __t.u64().primaryKey(),
      q: __t.i32(),
      r: __t.i32(),
      terrain: TerrainTypeEnum,
      region: __t.u8(),
      is_spawn_candidate: __t.bool(),
      city_owner_seat: __t.option(__t.u8()),
    }
  ),
  unit_group: __table(
    { name: 'unit_group', public: true },
    {
      id: __t.u64().primaryKey().autoInc(),
      owner_seat: __t.u8(),
      q: __t.i32(),
      r: __t.i32(),
      visibility: GroupVisibilityEnum,
      acted_this_turn: __t.bool(),
    }
  ),
  unit_stack: __table(
    { name: 'unit_stack', public: true },
    {
      id: __t.u64().primaryKey().autoInc(),
      group_id: __t.u64(),
      unit_type: UnitTypeIdEnum,
      count: __t.u32(),
      placed: __t.bool(),
    }
  ),
  attack_card: __table(
    { name: 'attack_card', public: true },
    {
      id: __t.u64().primaryKey().autoInc(),
      group_id: __t.u64(),
      name: __t.string(),
      damage: __t.u32(),
      min_range: __t.u32(),
      max_range: __t.u32(),
      required_unit_type: __t.option(UnitTypeIdEnum),
    }
  ),
  game_log: __table(
    { name: 'game_log', public: true },
    {
      id: __t.u64().primaryKey().autoInc(),
      turn_number: __t.u32(),
      actor_seat: __t.option(__t.u8()),
      message: __t.string(),
    }
  ),
});

const reducersSchema = __reducers(
  __reducerSchema('join_lobby', { username: __t.string(), desired_role: PlayerRoleEnum }),
  __reducerSchema('leave_lobby', {}),
  __reducerSchema('pick_spawn', { q: __t.i32(), r: __t.i32() }),
  __reducerSchema('advance_phase', {}),
  __reducerSchema('set_initiative', { seat: __t.u8() }),
  __reducerSchema('set_death_counter', { value: __t.u32() }),
  __reducerSchema('declare_victory', { winner_seat: __t.u8(), reason: __t.string() }),
  __reducerSchema('reset_game', {}),
  __reducerSchema('sandbox_spawn_unit', {
    q: __t.i32(),
    r: __t.i32(),
    unit_type: UnitTypeIdEnum,
    count: __t.u32(),
    start_hidden: __t.bool(),
  }),
  __reducerSchema('sandbox_add_card', {
    group_id: __t.u64(),
    name: __t.string(),
    damage: __t.u32(),
    min_range: __t.u32(),
    max_range: __t.u32(),
    required_unit_type: __t.option(UnitTypeIdEnum),
  }),
  __reducerSchema('sandbox_adjust_stack', { stack_id: __t.u64(), delta: __t.i32() }),
  __reducerSchema('move_unit', { group_id: __t.u64(), target_q: __t.i32(), target_r: __t.i32() }),
  __reducerSchema('toggle_visibility', { group_id: __t.u64(), hidden: __t.bool() }),
  __reducerSchema('merge_units', { source_group_id: __t.u64(), target_group_id: __t.u64() }),
  __reducerSchema('trigger_forced_split', { group_id: __t.u64() }),
  __reducerSchema('place_split_stack', { stack_id: __t.u64(), target_q: __t.i32(), target_r: __t.i32() }),
  __reducerSchema('assign_split_card', { card_id: __t.u64(), target_group_id: __t.u64() }),
  __reducerSchema('execute_attack', {
    attacker_group_id: __t.u64(),
    card_id: __t.u64(),
    target_q: __t.i32(),
    target_r: __t.i32(),
  }),
  __reducerSchema('apply_casualties', { target_group_id: __t.u64(), damage: __t.u32() })
);

const REMOTE_MODULE = {
  ...tablesSchema.schemaType,
  ...reducersSchema.reducersType,
  ...__procedures(),
  versionInfo: { cliVersion: '2.0.0' },
};

export type EventContext = __EventContextInterface<typeof REMOTE_MODULE>;
export type ReducerEventContext = __ReducerEventContextInterface<typeof REMOTE_MODULE>;
export type SubscriptionEventContext = __SubscriptionEventContextInterface<typeof REMOTE_MODULE>;
export type ErrorContext = __ErrorContextInterface<typeof REMOTE_MODULE>;

export class DbConnection extends __DbConnectionImpl<typeof REMOTE_MODULE> {
  static builder(): __DbConnectionBuilder<DbConnection> {
    return new __DbConnectionBuilder<DbConnection>(
      REMOTE_MODULE,
      (config: __DbConnectionConfig<typeof REMOTE_MODULE>) => new DbConnection(config)
    );
  }
}

