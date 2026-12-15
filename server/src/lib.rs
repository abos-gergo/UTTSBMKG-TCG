mod hex;
mod map_gen;

use spacetimedb::{reducer, table, Identity, ReducerContext, SpacetimeType, Table};

use hex::{encode_hex_id, hex_distance};
use map_gen::generate_island_map;

const DEFAULT_MAP_RADIUS: i32 = 7;
const DEFAULT_DEATH_COUNTER: u32 = 15;
const SEAT_COLORS: [&str; 5] = ["#f5b700", "#3b82f6", "#ef4444", "#10b981", "#a855f7"];

#[derive(SpacetimeType, Clone, Copy, Debug, PartialEq, Eq)]
pub enum GamePhase {
    Lobby,
    Setup,
    Playing,
    Finished,
}

#[derive(SpacetimeType, Clone, Copy, Debug, PartialEq, Eq)]
pub enum TurnSubPhase {
    ResourceGeneration,
    ResourceSpending,
    Action,
}

#[derive(SpacetimeType, Clone, Copy, Debug, PartialEq, Eq)]
pub enum PlayerRole {
    Kiraly,
    Foldesur,
}

#[derive(SpacetimeType, Clone, Copy, Debug, PartialEq, Eq)]
pub enum TerrainType {
    OffIsland,
    Land,
    Lake,
    Mountain,
}

#[derive(SpacetimeType, Clone, Copy, Debug, PartialEq, Eq)]
pub enum GroupVisibility {
    Hidden,
    Visible,
    Splitting,
}

#[derive(SpacetimeType, Clone, Copy, Debug, PartialEq, Eq)]
pub enum UnitTypeId {
    Infantry,
    Archer,
    Cavalry,
    Siege,
}

#[table(accessor = game_state, public)]
#[derive(Clone, Debug)]
pub struct GameState {
    #[primary_key]
    pub id: u32,
    pub phase: GamePhase,
    pub turn_number: u32,
    pub sub_phase: TurnSubPhase,
    pub initiative_seat: u8,
    pub draft_seat: u8,
    pub death_counter: u32,
    pub map_seed: u64,
    pub map_radius: i32,
    pub winner_seat: Option<u8>,
    pub win_reason: String,
}

#[table(accessor = player, public)]
#[derive(Clone, Debug)]
pub struct Player {
    #[primary_key]
    pub identity: Identity,
    pub seat: u8,
    pub username: String,
    pub role: PlayerRole,
    pub color_hex: String,
    pub city_q: Option<i32>,
    pub city_r: Option<i32>,
    pub connected: bool,
}

#[table(accessor = hex_tile, public)]
#[derive(Clone, Debug)]
pub struct HexTile {
    #[primary_key]
    pub id: u64,
    pub q: i32,
    pub r: i32,
    pub terrain: TerrainType,
    pub region: u8,
    pub is_spawn_candidate: bool,
    pub city_owner_seat: Option<u8>,
}

#[table(accessor = unit_group, public)]
#[derive(Clone, Debug)]
pub struct UnitGroup {
    #[primary_key]
    #[auto_inc]
    pub id: u64,
    pub owner_seat: u8,
    pub q: i32,
    pub r: i32,
    pub visibility: GroupVisibility,
    pub acted_this_turn: bool,
}

#[table(accessor = unit_stack, public)]
#[derive(Clone, Debug)]
pub struct UnitStack {
    #[primary_key]
    #[auto_inc]
    pub id: u64,
    pub group_id: u64,
    pub unit_type: UnitTypeId,
    pub count: u32,
    pub placed: bool,
}

#[table(accessor = attack_card, public)]
#[derive(Clone, Debug)]
pub struct AttackCard {
    #[primary_key]
    #[auto_inc]
    pub id: u64,
    pub group_id: u64,
    pub name: String,
    pub damage: u32,
    pub min_range: u32,
    pub max_range: u32,
    pub required_unit_type: Option<UnitTypeId>,
}

#[table(accessor = game_log, public)]
#[derive(Clone, Debug)]
pub struct GameLog {
    #[primary_key]
    #[auto_inc]
    pub id: u64,
    pub turn_number: u32,
    pub actor_seat: Option<u8>,
    pub message: String,
}

pub fn unit_hp(unit_type: UnitTypeId) -> u32 {
    match unit_type {
        UnitTypeId::Infantry => 10,
        UnitTypeId::Archer => 6,
        UnitTypeId::Cavalry => 12,
        UnitTypeId::Siege => 15,
    }
}

pub fn unit_movespeed(unit_type: UnitTypeId) -> i32 {
    match unit_type {
        UnitTypeId::Infantry => 2,
        UnitTypeId::Archer => 2,
        UnitTypeId::Cavalry => 4,
        UnitTypeId::Siege => 1,
    }
}

fn ensure_game_state(ctx: &ReducerContext) -> GameState {
    if let Some(gs) = ctx.db.game_state().id().find(0) {
        return gs;
    }
    let gs = GameState {
        id: 0,
        phase: GamePhase::Lobby,
        turn_number: 0,
        sub_phase: TurnSubPhase::ResourceGeneration,
        initiative_seat: 0,
        draft_seat: 0,
        death_counter: DEFAULT_DEATH_COUNTER,
        map_seed: 1,
        map_radius: DEFAULT_MAP_RADIUS,
        winner_seat: None,
        win_reason: String::new(),
    };
    ctx.db.game_state().insert(gs.clone());
    gs
}

fn append_log(ctx: &ReducerContext, turn_number: u32, actor_seat: Option<u8>, message: String) {
    ctx.db.game_log().insert(GameLog {
        id: 0,
        turn_number,
        actor_seat,
        message,
    });
}

fn require_player(ctx: &ReducerContext) -> Result<Player, String> {
    ctx.db
        .player()
        .identity()
        .find(ctx.sender())
        .ok_or_else(|| "Caller has not joined the game".to_string())
}

fn group_effective_movespeed(ctx: &ReducerContext, group_id: u64) -> Result<i32, String> {
    let min_speed = ctx
        .db
        .unit_stack()
        .iter()
        .filter(|s| s.group_id == group_id && s.count > 0)
        .map(|s| unit_movespeed(s.unit_type))
        .min();
    min_speed.ok_or_else(|| "Unit group has no units".to_string())
}

fn is_tile_passable(ctx: &ReducerContext, q: i32, r: i32) -> Result<(), String> {
    let tile = ctx
        .db
        .hex_tile()
        .id()
        .find(encode_hex_id(q, r))
        .ok_or_else(|| "Target hex does not exist".to_string())?;
    match tile.terrain {
        TerrainType::Land => Ok(()),
        TerrainType::Lake => Err("Internal lakes are impassable by default".to_string()),
        TerrainType::Mountain => Err("Extra-big mountains are uncrossable".to_string()),
        TerrainType::OffIsland => Err("Off-island hexes are out of play".to_string()),
    }
}

fn group_at_hex(ctx: &ReducerContext, q: i32, r: i32) -> Option<UnitGroup> {
    ctx.db
        .unit_group()
        .iter()
        .find(|g| g.q == q && g.r == r && g.visibility != GroupVisibility::Splitting)
}

fn start_setup_phase(ctx: &ReducerContext, mut gs: GameState) {
    for tile in ctx.db.hex_tile().iter().collect::<Vec<_>>() {
        ctx.db.hex_tile().id().delete(tile.id);
    }
    let seed = (ctx.timestamp.to_micros_since_unix_epoch() as u64) ^ 0x5A17_C0DE_BEEF_1234;
    gs.map_seed = seed;
    gs.map_radius = DEFAULT_MAP_RADIUS;
    for tile in generate_island_map(seed, DEFAULT_MAP_RADIUS) {
        ctx.db.hex_tile().insert(tile);
    }
    gs.phase = GamePhase::Setup;
    gs.draft_seat = 0;
    gs.turn_number = 0;
    gs.initiative_seat = 0;
    gs.death_counter = DEFAULT_DEATH_COUNTER;
    gs.winner_seat = None;
    gs.win_reason.clear();
    ctx.db.game_state().id().update(gs);
    append_log(
        ctx,
        0,
        None,
        "All 5 players joined. Island generated — Király picks starting city first.".to_string(),
    );
}

#[reducer(init)]
pub fn init(ctx: &ReducerContext) {
    ensure_game_state(ctx);
}

#[reducer(client_connected)]
pub fn client_connected(ctx: &ReducerContext) {
    ensure_game_state(ctx);
    if let Some(mut player) = ctx.db.player().identity().find(ctx.sender()) {
        player.connected = true;
        ctx.db.player().identity().update(player);
    }
}

#[reducer(client_disconnected)]
pub fn client_disconnected(ctx: &ReducerContext) {
    let gs = ensure_game_state(ctx);
    if let Some(mut player) = ctx.db.player().identity().find(ctx.sender()) {
        if gs.phase == GamePhase::Lobby {
            ctx.db.player().identity().delete(ctx.sender());
            append_log(
                ctx,
                0,
                Some(player.seat),
                format!("{} disconnected and left the lobby", player.username),
            );
        } else {
            player.connected = false;
            ctx.db.player().identity().update(player);
        }
    }
}

#[reducer]
pub fn join_lobby(
    ctx: &ReducerContext,
    username: String,
    desired_role: PlayerRole,
) -> Result<(), String> {
    let clean_name = username.trim().to_string();
    if clean_name.is_empty() || clean_name.len() > 24 {
        return Err("Username must be 1-24 characters".to_string());
    }

    let gs = ensure_game_state(ctx);

    // Reconnecting existing identity updates display name if still in lobby.
    if let Some(mut existing) = ctx.db.player().identity().find(ctx.sender()) {
        existing.connected = true;
        if gs.phase == GamePhase::Lobby {
            existing.username = clean_name;
        }
        ctx.db.player().identity().update(existing);
        return Ok(());
    }

    if gs.phase != GamePhase::Lobby {
        return Err("Game already in progress".to_string());
    }

    let players: Vec<Player> = ctx.db.player().iter().collect();
    if players.iter().any(|p| p.username.eq_ignore_ascii_case(&clean_name)) {
        return Err("Username already taken in lobby".to_string());
    }

    let seat = match desired_role {
        PlayerRole::Kiraly => {
            if players.iter().any(|p| p.seat == 0) {
                return Err("Király seat is already taken".to_string());
            }
            0u8
        }
        PlayerRole::Foldesur => (1u8..=4u8)
            .find(|&s| !players.iter().any(|p| p.seat == s))
            .ok_or_else(|| "All 4 Földesúr seats are taken".to_string())?,
    };

    ctx.db.player().insert(Player {
        identity: ctx.sender(),
        seat,
        username: clean_name.clone(),
        role: desired_role,
        color_hex: SEAT_COLORS[seat as usize].to_string(),
        city_q: None,
        city_r: None,
        connected: true,
    });

    append_log(
        ctx,
        0,
        Some(seat),
        format!("{} joined as {:?}", clean_name, desired_role),
    );

    if ctx.db.player().iter().count() == 5 {
        start_setup_phase(ctx, gs);
    }
    Ok(())
}

#[reducer]
pub fn leave_lobby(ctx: &ReducerContext) -> Result<(), String> {
    let gs = ensure_game_state(ctx);
    if gs.phase != GamePhase::Lobby {
        return Err("Can only leave during Lobby phase".to_string());
    }
    if let Some(p) = ctx.db.player().identity().find(ctx.sender()) {
        ctx.db.player().identity().delete(ctx.sender());
        append_log(ctx, 0, Some(p.seat), format!("{} left the lobby", p.username));
    }
    Ok(())
}

#[reducer]
pub fn pick_spawn(ctx: &ReducerContext, q: i32, r: i32) -> Result<(), String> {
    let mut gs = ensure_game_state(ctx);
    if gs.phase != GamePhase::Setup {
        return Err("Not in Setup spawn draft phase".to_string());
    }
    let mut player = require_player(ctx)?;
    if player.seat != gs.draft_seat {
        return Err("Not your turn to draft a starting city".to_string());
    }
    let mut tile = ctx
        .db
        .hex_tile()
        .id()
        .find(encode_hex_id(q, r))
        .ok_or_else(|| "Hex not found".to_string())?;
    if !tile.is_spawn_candidate || tile.city_owner_seat.is_some() {
        return Err("Hex is not an available spawn candidate".to_string());
    }

    tile.city_owner_seat = Some(player.seat);
    ctx.db.hex_tile().id().update(tile);

    player.city_q = Some(q);
    player.city_r = Some(r);
    let username = player.username.clone();
    let seat = player.seat;
    ctx.db.player().identity().update(player);

    append_log(
        ctx,
        0,
        Some(seat),
        format!("{} claimed starting city at ({}, {})", username, q, r),
    );

    if gs.draft_seat < 4 {
        gs.draft_seat += 1;
    } else {
        gs.phase = GamePhase::Playing;
        gs.turn_number = 1;
        gs.sub_phase = TurnSubPhase::ResourceGeneration;
        gs.initiative_seat = 0;
        append_log(
            ctx,
            1,
            None,
            "All cities placed! Turn 1 begins (Resource Generation).".to_string(),
        );
    }
    ctx.db.game_state().id().update(gs);
    Ok(())
}

#[reducer]
pub fn advance_phase(ctx: &ReducerContext) -> Result<(), String> {
    require_player(ctx)?;
    let mut gs = ensure_game_state(ctx);
    if gs.phase != GamePhase::Playing {
        return Err("Game is not in Playing phase".to_string());
    }

    match gs.sub_phase {
        TurnSubPhase::ResourceGeneration => {
            gs.sub_phase = TurnSubPhase::ResourceSpending;
            append_log(ctx, gs.turn_number, None, "Phase -> Resource Spending".to_string());
        }
        TurnSubPhase::ResourceSpending => {
            gs.sub_phase = TurnSubPhase::Action;
            append_log(
                ctx,
                gs.turn_number,
                None,
                "Phase -> Action (open simultaneous play)".to_string(),
            );
        }
        TurnSubPhase::Action => {
            gs.turn_number += 1;
            gs.sub_phase = TurnSubPhase::ResourceGeneration;
            gs.initiative_seat = (gs.initiative_seat + 1) % 5;
            if gs.death_counter > 0 {
                gs.death_counter -= 1;
            }
            for mut group in ctx.db.unit_group().iter().collect::<Vec<_>>() {
                group.acted_this_turn = false;
                ctx.db.unit_group().id().update(group);
            }
            append_log(
                ctx,
                gs.turn_number,
                Some(gs.initiative_seat),
                format!(
                    "Turn {} begins! Initiative passes to seat {}. Death counter: {}",
                    gs.turn_number, gs.initiative_seat, gs.death_counter
                ),
            );
        }
    }

    ctx.db.game_state().id().update(gs);
    Ok(())
}

#[reducer]
pub fn set_initiative(ctx: &ReducerContext, seat: u8) -> Result<(), String> {
    require_player(ctx)?;
    if seat > 4 {
        return Err("Seat must be 0..4".to_string());
    }
    let mut gs = ensure_game_state(ctx);
    gs.initiative_seat = seat;
    let turn = gs.turn_number;
    ctx.db.game_state().id().update(gs);
    append_log(ctx, turn, Some(seat), format!("Initiative manually set to seat {}", seat));
    Ok(())
}

#[reducer]
pub fn set_death_counter(ctx: &ReducerContext, value: u32) -> Result<(), String> {
    require_player(ctx)?;
    let mut gs = ensure_game_state(ctx);
    gs.death_counter = value;
    let turn = gs.turn_number;
    ctx.db.game_state().id().update(gs);
    append_log(ctx, turn, None, format!("Death counter manually set to {}", value));
    Ok(())
}

#[reducer]
pub fn declare_victory(
    ctx: &ReducerContext,
    winner_seat: u8,
    reason: String,
) -> Result<(), String> {
    require_player(ctx)?;
    if winner_seat > 4 {
        return Err("Invalid winner seat".to_string());
    }
    let mut gs = ensure_game_state(ctx);
    if gs.phase != GamePhase::Playing {
        return Err("Game is not active".to_string());
    }
    let clean_reason = if reason.trim().is_empty() {
        "Victory declared at tabletop".to_string()
    } else {
        reason.trim().to_string()
    };
    gs.phase = GamePhase::Finished;
    gs.winner_seat = Some(winner_seat);
    gs.win_reason = clean_reason.clone();
    let turn = gs.turn_number;
    ctx.db.game_state().id().update(gs);
    append_log(
        ctx,
        turn,
        Some(winner_seat),
        format!("Victory declared for seat {}: {}", winner_seat, clean_reason),
    );
    Ok(())
}

#[reducer]
pub fn reset_game(ctx: &ReducerContext) -> Result<(), String> {
    for row in ctx.db.attack_card().iter().collect::<Vec<_>>() {
        ctx.db.attack_card().id().delete(row.id);
    }
    for row in ctx.db.unit_stack().iter().collect::<Vec<_>>() {
        ctx.db.unit_stack().id().delete(row.id);
    }
    for row in ctx.db.unit_group().iter().collect::<Vec<_>>() {
        ctx.db.unit_group().id().delete(row.id);
    }
    for row in ctx.db.hex_tile().iter().collect::<Vec<_>>() {
        ctx.db.hex_tile().id().delete(row.id);
    }
    for row in ctx.db.player().iter().collect::<Vec<_>>() {
        ctx.db.player().identity().delete(row.identity);
    }
    for row in ctx.db.game_log().iter().collect::<Vec<_>>() {
        ctx.db.game_log().id().delete(row.id);
    }
    let mut gs = ensure_game_state(ctx);
    gs.phase = GamePhase::Lobby;
    gs.turn_number = 0;
    gs.sub_phase = TurnSubPhase::ResourceGeneration;
    gs.initiative_seat = 0;
    gs.draft_seat = 0;
    gs.death_counter = DEFAULT_DEATH_COUNTER;
    gs.winner_seat = None;
    gs.win_reason.clear();
    ctx.db.game_state().id().update(gs);
    Ok(())
}

#[reducer]
pub fn sandbox_spawn_unit(
    ctx: &ReducerContext,
    q: i32,
    r: i32,
    unit_type: UnitTypeId,
    count: u32,
    start_hidden: bool,
) -> Result<(), String> {
    let gs = ensure_game_state(ctx);
    if gs.phase != GamePhase::Playing {
        return Err("Can only spawn units during Playing phase".to_string());
    }
    if count == 0 {
        return Err("Count must be at least 1".to_string());
    }
    let player = require_player(ctx)?;
    is_tile_passable(ctx, q, r)?;

    if let Some(existing) = group_at_hex(ctx, q, r) {
        if existing.owner_seat != player.seat {
            return Err("Hex is occupied by another player's unit".to_string());
        }
        if existing.visibility != GroupVisibility::Hidden {
            return Err("Hex already has a visible unit; toggle '?' first to stack into a hidden group".to_string());
        }
        let existing_stack = ctx
            .db
            .unit_stack()
            .iter()
            .find(|s| s.group_id == existing.id && s.unit_type == unit_type);
        if let Some(mut stack) = existing_stack {
            stack.count += count;
            ctx.db.unit_stack().id().update(stack);
        } else {
            ctx.db.unit_stack().insert(UnitStack {
                id: 0,
                group_id: existing.id,
                unit_type,
                count,
                placed: true,
            });
        }
        append_log(
            ctx,
            gs.turn_number,
            Some(player.seat),
            format!("{} added units to ? #{} at ({}, {})", player.username, existing.id, q, r),
        );
        return Ok(());
    }

    let visibility = if start_hidden {
        GroupVisibility::Hidden
    } else {
        GroupVisibility::Visible
    };
    let group = ctx.db.unit_group().insert(UnitGroup {
        id: 0,
        owner_seat: player.seat,
        q,
        r,
        visibility,
        acted_this_turn: false,
    });
    ctx.db.unit_stack().insert(UnitStack {
        id: 0,
        group_id: group.id,
        unit_type,
        count,
        placed: true,
    });
    append_log(
        ctx,
        gs.turn_number,
        Some(player.seat),
        format!(
            "{} spawned {} at ({}, {}) [{}]",
            player.username,
            if start_hidden {
                format!("? #{}", group.id)
            } else {
                format!("{}x {:?}", count, unit_type)
            },
            q,
            r,
            if start_hidden { "Hidden" } else { "Visible" }
        ),
    );
    Ok(())
}

#[reducer]
pub fn sandbox_add_card(
    ctx: &ReducerContext,
    group_id: u64,
    name: String,
    damage: u32,
    min_range: u32,
    max_range: u32,
    required_unit_type: Option<UnitTypeId>,
) -> Result<(), String> {
    let gs = ensure_game_state(ctx);
    let player = require_player(ctx)?;
    let group = ctx
        .db
        .unit_group()
        .id()
        .find(group_id)
        .ok_or_else(|| "Unit group not found".to_string())?;
    if group.owner_seat != player.seat {
        return Err("Cannot add cards to another player's unit".to_string());
    }
    let clean_name = name.trim().to_string();
    if clean_name.is_empty() {
        return Err("Card name required".to_string());
    }
    if min_range > max_range {
        return Err("min_range cannot exceed max_range".to_string());
    }
    ctx.db.attack_card().insert(AttackCard {
        id: 0,
        group_id,
        name: clean_name.clone(),
        damage,
        min_range,
        max_range,
        required_unit_type,
    });
    append_log(
        ctx,
        gs.turn_number,
        Some(player.seat),
        format!("{} added an attack card to unit #{}", player.username, group_id),
    );
    Ok(())
}

#[reducer]
pub fn sandbox_adjust_stack(ctx: &ReducerContext, stack_id: u64, delta: i32) -> Result<(), String> {
    let gs = ensure_game_state(ctx);
    let player = require_player(ctx)?;
    let mut stack = ctx
        .db
        .unit_stack()
        .id()
        .find(stack_id)
        .ok_or_else(|| "Stack not found".to_string())?;
    let group = ctx
        .db
        .unit_group()
        .id()
        .find(stack.group_id)
        .ok_or_else(|| "Group not found".to_string())?;
    if group.owner_seat != player.seat {
        return Err("Not your unit stack".to_string());
    }
    let next = (stack.count as i64) + (delta as i64);
    if next <= 0 {
        ctx.db.unit_stack().id().delete(stack.id);
        let remaining = ctx
            .db
            .unit_stack()
            .iter()
            .filter(|s| s.group_id == group.id)
            .count();
        if remaining == 0 {
            for card in ctx
                .db
                .attack_card()
                .iter()
                .filter(|c| c.group_id == group.id)
                .collect::<Vec<_>>()
            {
                ctx.db.attack_card().id().delete(card.id);
            }
            ctx.db.unit_group().id().delete(group.id);
        }
    } else {
        stack.count = next as u32;
        ctx.db.unit_stack().id().update(stack);
    }
    append_log(
        ctx,
        gs.turn_number,
        Some(player.seat),
        format!("{} adjusted stack in unit #{}", player.username, group.id),
    );
    Ok(())
}

#[reducer]
pub fn move_unit(
    ctx: &ReducerContext,
    group_id: u64,
    target_q: i32,
    target_r: i32,
) -> Result<(), String> {
    let gs = ensure_game_state(ctx);
    if gs.phase != GamePhase::Playing || gs.sub_phase != TurnSubPhase::Action {
        return Err("Units can only move during the Action phase".to_string());
    }
    let player = require_player(ctx)?;
    let mut group = ctx
        .db
        .unit_group()
        .id()
        .find(group_id)
        .ok_or_else(|| "Unit group not found".to_string())?;
    if group.owner_seat != player.seat {
        return Err("Not your unit".to_string());
    }
    if group.visibility == GroupVisibility::Splitting {
        return Err("Finish placing split units before moving".to_string());
    }
    if group.acted_this_turn {
        return Err("Unit already used its action this turn".to_string());
    }
    is_tile_passable(ctx, target_q, target_r)?;
    if let Some(occupant) = group_at_hex(ctx, target_q, target_r) {
        if occupant.id != group.id {
            return Err("Destination hex is occupied (use Merge for friendly '?' groups)".to_string());
        }
    }
    let dist = hex_distance(group.q, group.r, target_q, target_r);
    let speed = group_effective_movespeed(ctx, group.id)?;
    if dist == 0 || dist > speed {
        return Err(format!("Target hex distance {} exceeds movespeed {}", dist, speed));
    }

    let from = (group.q, group.r);
    group.q = target_q;
    group.r = target_r;
    group.acted_this_turn = true;
    ctx.db.unit_group().id().update(group);

    append_log(
        ctx,
        gs.turn_number,
        Some(player.seat),
        format!(
            "{} moved unit #{} from ({}, {}) to ({}, {})",
            player.username, group_id, from.0, from.1, target_q, target_r
        ),
    );
    Ok(())
}

#[reducer]
pub fn toggle_visibility(
    ctx: &ReducerContext,
    group_id: u64,
    hidden: bool,
) -> Result<(), String> {
    let gs = ensure_game_state(ctx);
    let player = require_player(ctx)?;
    let mut group = ctx
        .db
        .unit_group()
        .id()
        .find(group_id)
        .ok_or_else(|| "Unit group not found".to_string())?;
    if group.owner_seat != player.seat {
        return Err("Not your unit".to_string());
    }
    if group.visibility == GroupVisibility::Splitting {
        return Err("Group is currently splitting".to_string());
    }
    if !hidden {
        let stack_count = ctx
            .db
            .unit_stack()
            .iter()
            .filter(|s| s.group_id == group_id)
            .count();
        if stack_count > 1 {
            return Err("Mixed groups cannot become Visible without splitting".to_string());
        }
    }
    group.visibility = if hidden {
        GroupVisibility::Hidden
    } else {
        GroupVisibility::Visible
    };
    ctx.db.unit_group().id().update(group);
    append_log(
        ctx,
        gs.turn_number,
        Some(player.seat),
        format!(
            "{} flipped unit #{} to {}",
            player.username,
            group_id,
            if hidden { "?" } else { "Visible" }
        ),
    );
    Ok(())
}

#[reducer]
pub fn merge_units(
    ctx: &ReducerContext,
    source_group_id: u64,
    target_group_id: u64,
) -> Result<(), String> {
    let gs = ensure_game_state(ctx);
    if gs.phase != GamePhase::Playing || gs.sub_phase != TurnSubPhase::Action {
        return Err("Can only merge during Action phase".to_string());
    }
    if source_group_id == target_group_id {
        return Err("Cannot merge a group with itself".to_string());
    }
    let player = require_player(ctx)?;
    let source = ctx
        .db
        .unit_group()
        .id()
        .find(source_group_id)
        .ok_or_else(|| "Source unit not found".to_string())?;
    let mut target = ctx
        .db
        .unit_group()
        .id()
        .find(target_group_id)
        .ok_or_else(|| "Target unit not found".to_string())?;
    if source.owner_seat != player.seat || target.owner_seat != player.seat {
        return Err("Can only merge your own units".to_string());
    }
    if source.acted_this_turn {
        return Err("Source unit already acted this turn".to_string());
    }
    if source.visibility == GroupVisibility::Splitting
        || target.visibility == GroupVisibility::Splitting
    {
        return Err("Cannot merge while splitting".to_string());
    }
    let dist = hex_distance(source.q, source.r, target.q, target.r);
    let speed = group_effective_movespeed(ctx, source.id)?;
    if dist > speed {
        return Err("Target group is out of source movespeed range".to_string());
    }

    let source_stacks: Vec<UnitStack> = ctx
        .db
        .unit_stack()
        .iter()
        .filter(|s| s.group_id == source.id)
        .collect();
    for s_stack in source_stacks {
        if let Some(mut existing) = ctx
            .db
            .unit_stack()
            .iter()
            .find(|t| t.group_id == target.id && t.unit_type == s_stack.unit_type)
        {
            existing.count += s_stack.count;
            ctx.db.unit_stack().id().update(existing);
            ctx.db.unit_stack().id().delete(s_stack.id);
        } else {
            let mut moved = s_stack;
            moved.group_id = target.id;
            ctx.db.unit_stack().id().update(moved);
        }
    }

    for mut card in ctx
        .db
        .attack_card()
        .iter()
        .filter(|c| c.group_id == source.id)
        .collect::<Vec<_>>()
    {
        card.group_id = target.id;
        ctx.db.attack_card().id().update(card);
    }

    target.visibility = GroupVisibility::Hidden;
    target.acted_this_turn = true;
    ctx.db.unit_group().id().update(target);
    ctx.db.unit_group().id().delete(source.id);

    append_log(
        ctx,
        gs.turn_number,
        Some(player.seat),
        format!(
            "{} merged unit #{} into ? #{}",
            player.username, source_group_id, target_group_id
        ),
    );
    Ok(())
}

#[reducer]
pub fn trigger_forced_split(ctx: &ReducerContext, group_id: u64) -> Result<(), String> {
    let gs = ensure_game_state(ctx);
    let caller = require_player(ctx)?;
    let mut group = ctx
        .db
        .unit_group()
        .id()
        .find(group_id)
        .ok_or_else(|| "Unit group not found".to_string())?;
    if group.visibility != GroupVisibility::Hidden {
        return Err("Only Hidden '?' groups can be forced to split".to_string());
    }

    let stacks: Vec<UnitStack> = ctx
        .db
        .unit_stack()
        .iter()
        .filter(|s| s.group_id == group_id && s.count > 0)
        .collect();

    if stacks.len() <= 1 {
        group.visibility = GroupVisibility::Visible;
        group.acted_this_turn = true;
        ctx.db.unit_group().id().update(group);
        append_log(
            ctx,
            gs.turn_number,
            Some(caller.seat),
            format!(
                "{} revealed ? #{} (single unit type; loses remaining action)",
                caller.username, group_id
            ),
        );
        return Ok(());
    }

    group.visibility = GroupVisibility::Splitting;
    group.acted_this_turn = true;
    ctx.db.unit_group().id().update(group);

    for mut stack in stacks {
        stack.placed = false;
        ctx.db.unit_stack().id().update(stack);
    }

    append_log(
        ctx,
        gs.turn_number,
        Some(caller.seat),
        format!(
            "{} triggered forced split on ? #{}! Owner must place split units.",
            caller.username, group_id
        ),
    );
    Ok(())
}

#[reducer]
pub fn place_split_stack(
    ctx: &ReducerContext,
    stack_id: u64,
    target_q: i32,
    target_r: i32,
) -> Result<(), String> {
    let gs = ensure_game_state(ctx);
    let player = require_player(ctx)?;
    let stack = ctx
        .db
        .unit_stack()
        .id()
        .find(stack_id)
        .ok_or_else(|| "Unit stack not found".to_string())?;
    let parent = ctx
        .db
        .unit_group()
        .id()
        .find(stack.group_id)
        .ok_or_else(|| "Parent group not found".to_string())?;
    if parent.owner_seat != player.seat {
        return Err("Not your splitting unit".to_string());
    }
    if parent.visibility != GroupVisibility::Splitting {
        return Err("Group is not currently in Splitting state".to_string());
    }
    if stack.placed {
        return Err("This unit stack has already been placed".to_string());
    }
    is_tile_passable(ctx, target_q, target_r)?;
    if group_at_hex(ctx, target_q, target_r).is_some() {
        return Err("Target hex is already occupied".to_string());
    }

    let dist = hex_distance(parent.q, parent.r, target_q, target_r);
    let max_speed = unit_movespeed(stack.unit_type);
    if dist > max_speed {
        // Check whether any free passable hex exists within `max_speed` radius.
        let has_free_in_radius = ctx.db.hex_tile().iter().any(|t| {
            t.terrain == TerrainType::Land
                && hex_distance(parent.q, parent.r, t.q, t.r) <= max_speed
                && group_at_hex(ctx, t.q, t.r).is_none()
        });
        if has_free_in_radius {
            return Err(format!(
                "Must place within {} movespeed radius ({} hexes) while free hexes remain",
                max_speed, max_speed
            ));
        }
    }

    let new_group = ctx.db.unit_group().insert(UnitGroup {
        id: 0,
        owner_seat: player.seat,
        q: target_q,
        r: target_r,
        visibility: GroupVisibility::Visible,
        acted_this_turn: true,
    });

    let mut updated_stack = stack;
    updated_stack.group_id = new_group.id;
    updated_stack.placed = true;
    ctx.db.unit_stack().id().update(updated_stack);

    let unplaced_remaining = ctx
        .db
        .unit_stack()
        .iter()
        .filter(|s| s.group_id == parent.id && !s.placed)
        .count();

    // If that was the last stack, auto-move any unassigned cards onto the last split unit so no card is orphaned,
    // and clean up the empty parent group (cards can still be reassigned manually if needed, or moved beforehand).
    if unplaced_remaining == 0 {
        for mut card in ctx
            .db
            .attack_card()
            .iter()
            .filter(|c| c.group_id == parent.id)
            .collect::<Vec<_>>()
        {
            card.group_id = new_group.id;
            ctx.db.attack_card().id().update(card);
        }
        ctx.db.unit_group().id().delete(parent.id);
    }

    append_log(
        ctx,
        gs.turn_number,
        Some(player.seat),
        format!(
            "{} placed split unit #{} at ({}, {})",
            player.username, new_group.id, target_q, target_r
        ),
    );
    Ok(())
}

#[reducer]
pub fn assign_split_card(
    ctx: &ReducerContext,
    card_id: u64,
    target_group_id: u64,
) -> Result<(), String> {
    let player = require_player(ctx)?;
    let mut card = ctx
        .db
        .attack_card()
        .id()
        .find(card_id)
        .ok_or_else(|| "Attack card not found".to_string())?;
    let source_group = ctx
        .db
        .unit_group()
        .id()
        .find(card.group_id)
        .ok_or_else(|| "Source group not found".to_string())?;
    let target_group = ctx
        .db
        .unit_group()
        .id()
        .find(target_group_id)
        .ok_or_else(|| "Target group not found".to_string())?;
    if source_group.owner_seat != player.seat || target_group.owner_seat != player.seat {
        return Err("Can only assign your own attack cards".to_string());
    }
    card.group_id = target_group_id;
    ctx.db.attack_card().id().update(card);
    Ok(())
}

#[reducer]
pub fn execute_attack(
    ctx: &ReducerContext,
    attacker_group_id: u64,
    card_id: u64,
    target_q: i32,
    target_r: i32,
) -> Result<(), String> {
    let gs = ensure_game_state(ctx);
    if gs.phase != GamePhase::Playing || gs.sub_phase != TurnSubPhase::Action {
        return Err("Can only attack during Action phase".to_string());
    }
    let player = require_player(ctx)?;
    let mut attacker = ctx
        .db
        .unit_group()
        .id()
        .find(attacker_group_id)
        .ok_or_else(|| "Attacker group not found".to_string())?;
    if attacker.owner_seat != player.seat {
        return Err("Not your unit".to_string());
    }
    if attacker.visibility == GroupVisibility::Splitting {
        return Err("Cannot attack while splitting".to_string());
    }
    if attacker.acted_this_turn {
        return Err("Unit already used its action this turn".to_string());
    }

    let target_tile = ctx
        .db
        .hex_tile()
        .id()
        .find(encode_hex_id(target_q, target_r))
        .ok_or_else(|| "Target hex does not exist".to_string())?;
    if target_tile.terrain == TerrainType::OffIsland {
        return Err("Cannot target off-island hexes".to_string());
    }

    let card = ctx
        .db
        .attack_card()
        .id()
        .find(card_id)
        .ok_or_else(|| "Attack card not found".to_string())?;
    if card.group_id != attacker.id {
        return Err("Card does not belong to attacking unit".to_string());
    }

    if let Some(req_type) = card.required_unit_type {
        let has_type = ctx
            .db
            .unit_stack()
            .iter()
            .any(|s| s.group_id == attacker.id && s.unit_type == req_type && s.count > 0);
        if !has_type {
            return Err(format!("Attack card requires {:?} in unit group", req_type));
        }
    }

    let dist = hex_distance(attacker.q, attacker.r, target_q, target_r) as u32;
    if dist < card.min_range || dist > card.max_range {
        return Err(format!(
            "Target distance {} outside card range {}..={}",
            dist, card.min_range, card.max_range
        ));
    }

    let card_name = card.name.clone();
    let dmg = card.damage;
    ctx.db.attack_card().id().delete(card.id);
    attacker.acted_this_turn = true;
    ctx.db.unit_group().id().update(attacker);

    append_log(
        ctx,
        gs.turn_number,
        Some(player.seat),
        format!(
            "{} attacked ({}, {}) with '{}' for {} DMG (unit #{})",
            player.username, target_q, target_r, card_name, dmg, attacker_group_id
        ),
    );
    Ok(())
}

#[reducer]
pub fn apply_casualties(
    ctx: &ReducerContext,
    target_group_id: u64,
    damage: u32,
) -> Result<(), String> {
    let gs = ensure_game_state(ctx);
    let caller = require_player(ctx)?;
    let target = ctx
        .db
        .unit_group()
        .id()
        .find(target_group_id)
        .ok_or_else(|| "Target unit not found".to_string())?;
    if target.visibility != GroupVisibility::Visible {
        return Err("Target '?' group must be revealed/split before applying casualties".to_string());
    }

    let mut stack = ctx
        .db
        .unit_stack()
        .iter()
        .find(|s| s.group_id == target.id)
        .ok_or_else(|| "Target unit has no stacks".to_string())?;
    let hp_per_unit = unit_hp(stack.unit_type);
    let removed = damage / hp_per_unit;

    if removed == 0 {
        append_log(
            ctx,
            gs.turn_number,
            Some(caller.seat),
            format!(
                "{} applied {} DMG to unit #{} (0 casualties; remainder lost)",
                caller.username, damage, target_group_id
            ),
        );
        return Ok(());
    }

    let actual_removed = removed.min(stack.count);
    stack.count -= actual_removed;
    let remaining = stack.count;
    let utype = stack.unit_type;

    if remaining == 0 {
        ctx.db.unit_stack().id().delete(stack.id);
        for card in ctx
            .db
            .attack_card()
            .iter()
            .filter(|c| c.group_id == target.id)
            .collect::<Vec<_>>()
        {
            ctx.db.attack_card().id().delete(card.id);
        }
        ctx.db.unit_group().id().delete(target.id);
        append_log(
            ctx,
            gs.turn_number,
            Some(caller.seat),
            format!(
                "{} applied {} DMG to unit #{}: {}x {:?} removed — unit destroyed!",
                caller.username, damage, target_group_id, actual_removed, utype
            ),
        );
    } else {
        ctx.db.unit_stack().id().update(stack);
        append_log(
            ctx,
            gs.turn_number,
            Some(caller.seat),
            format!(
                "{} applied {} DMG to unit #{}: {}x {:?} removed ({} left)",
                caller.username, damage, target_group_id, actual_removed, utype, remaining
            ),
        );
    }

    Ok(())
}

