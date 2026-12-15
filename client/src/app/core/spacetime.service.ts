import { Injectable, NgZone, inject, signal } from '@angular/core';
import { Identity } from 'spacetimedb';
import { DbConnection } from '../module_bindings';
import {
  AttackCardRow,
  GameLogRow,
  GamePhase,
  GameStateRow,
  GroupVisibility,
  HexTileRow,
  PlayerRole,
  PlayerRow,
  TerrainType,
  TurnSubPhase,
  UnitGroupRow,
  UnitStackRow,
  UnitTypeId,
} from './models';

function defaultServerUri(): string {
  if (typeof window === 'undefined') return 'ws://127.0.0.1:3000';
  if (window.location.port === '4200') return 'ws://127.0.0.1:3000';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}`;
}

@Injectable({ providedIn: 'root' })
export class SpacetimeService {
  private readonly ngZone = inject(NgZone);
  private conn: DbConnection | null = null;

  readonly connected = signal(false);
  readonly subscribed = signal(false);
  readonly identityHex = signal<string | null>(null);
  readonly connectionError = signal<string | null>(null);
  readonly serverUri = signal(defaultServerUri());
  readonly databaseName = signal('uttsbmkg-tcg');

  readonly gameState = signal<GameStateRow | null>(null);
  readonly players = signal<PlayerRow[]>([]);
  readonly tiles = signal<HexTileRow[]>([]);
  readonly unitGroups = signal<UnitGroupRow[]>([]);
  readonly unitStacks = signal<UnitStackRow[]>([]);
  readonly attackCards = signal<AttackCardRow[]>([]);
  readonly logs = signal<GameLogRow[]>([]);

  connect(uri = this.serverUri(), dbName = this.databaseName()): void {
    if (this.conn) {
      this.conn.disconnect();
      this.conn = null;
    }
    this.serverUri.set(uri);
    this.databaseName.set(dbName);
    this.connected.set(false);
    this.subscribed.set(false);
    this.connectionError.set(null);

    this.conn = DbConnection.builder()
      .withUri(uri)
      .withDatabaseName(dbName)
      .withAutomaticReconnect()
      .onConnect((conn, identity: Identity, _token: string) => {
        this.ngZone.run(() => {
          this.connected.set(true);
          this.identityHex.set(identity.toHexString());
          this.connectionError.set(null);
        });

        this.bindTableListeners(conn);

        conn
          .subscriptionBuilder()
          .onApplied(() => {
            this.ngZone.run(() => {
              this.subscribed.set(true);
              this.syncAllTables(conn);
            });
          })
          .subscribe([
            'SELECT * FROM game_state',
            'SELECT * FROM player',
            'SELECT * FROM hex_tile',
            'SELECT * FROM unit_group',
            'SELECT * FROM unit_stack',
            'SELECT * FROM attack_card',
            'SELECT * FROM game_log',
          ]);
      })
      .onConnectError((_ctx, err) => {
        this.ngZone.run(() => {
          this.connected.set(false);
          this.connectionError.set(err.message || 'Connection failed');
        });
      })
      .onDisconnect((_ctx, err) => {
        this.ngZone.run(() => {
          this.connected.set(false);
          if (err) {
            this.connectionError.set(err.message);
          }
        });
      })
      .build();
  }

  private bindTableListeners(conn: DbConnection): void {
    const refresh = () => {
      this.ngZone.run(() => this.syncAllTables(conn));
    };
    const db = conn.db;
    for (const tbl of [
      db.game_state,
      db.player,
      db.hex_tile,
      db.unit_group,
      db.unit_stack,
      db.attack_card,
      db.game_log,
    ]) {
      tbl.onInsert(refresh);
      tbl.onUpdate?.(refresh);
      tbl.onDelete(refresh);
    }
  }

  private syncAllTables(conn: DbConnection): void {
    const db = conn.db;

    const gsRows = Array.from(db.game_state.iter());
    if (gsRows.length > 0) {
      const r = gsRows[0];
      this.gameState.set({
        id: r.id,
        phase: r.phase.tag as GamePhase,
        turnNumber: r.turn_number,
        subPhase: r.sub_phase.tag as TurnSubPhase,
        initiativeSeat: r.initiative_seat,
        draftSeat: r.draft_seat,
        deathCounter: r.death_counter,
        mapSeed: r.map_seed,
        mapRadius: r.map_radius,
        winnerSeat: r.winner_seat ?? null,
        winReason: r.win_reason,
      });
    } else {
      this.gameState.set(null);
    }

    this.players.set(
      Array.from(db.player.iter())
        .map((p) => ({
          identityHex: p.identity.toHexString(),
          seat: p.seat,
          username: p.username,
          role: p.role.tag as PlayerRole,
          colorHex: p.color_hex,
          cityQ: p.city_q ?? null,
          cityR: p.city_r ?? null,
          connected: p.connected,
        }))
        .sort((a, b) => a.seat - b.seat)
    );

    this.tiles.set(
      Array.from(db.hex_tile.iter()).map((t) => ({
        id: t.id,
        q: t.q,
        r: t.r,
        terrain: t.terrain.tag as TerrainType,
        region: t.region,
        isSpawnCandidate: t.is_spawn_candidate,
        cityOwnerSeat: t.city_owner_seat ?? null,
      }))
    );

    this.unitGroups.set(
      Array.from(db.unit_group.iter()).map((g) => ({
        id: g.id,
        ownerSeat: g.owner_seat,
        q: g.q,
        r: g.r,
        visibility: g.visibility.tag as GroupVisibility,
        actedThisTurn: g.acted_this_turn,
      }))
    );

    this.unitStacks.set(
      Array.from(db.unit_stack.iter()).map((s) => ({
        id: s.id,
        groupId: s.group_id,
        unitType: s.unit_type.tag as UnitTypeId,
        count: s.count,
        placed: s.placed,
      }))
    );

    this.attackCards.set(
      Array.from(db.attack_card.iter()).map((c) => ({
        id: c.id,
        groupId: c.group_id,
        name: c.name,
        damage: c.damage,
        minRange: c.min_range,
        maxRange: c.max_range,
        requiredUnitType: c.required_unit_type ? (c.required_unit_type.tag as UnitTypeId) : null,
      }))
    );

    this.logs.set(
      Array.from(db.game_log.iter())
        .map((l) => ({
          id: l.id,
          turnNumber: l.turn_number,
          actorSeat: l.actor_seat ?? null,
          message: l.message,
        }))
        .sort((a, b) => Number(b.id - a.id))
        .slice(0, 80)
    );
  }

  private requireConn(): DbConnection {
    if (!this.conn || !this.connected()) {
      throw new Error('Not connected to SpacetimeDB');
    }
    return this.conn;
  }

  joinLobby(username: string, desiredRole: PlayerRole): Promise<void> {
    return this.requireConn().reducers.joinLobby({
      username,
      desired_role: { tag: desiredRole },
    });
  }

  leaveLobby(): Promise<void> {
    return this.requireConn().reducers.leaveLobby({});
  }

  pickSpawn(q: number, r: number): Promise<void> {
    return this.requireConn().reducers.pickSpawn({ q, r });
  }

  advancePhase(): Promise<void> {
    return this.requireConn().reducers.advancePhase({});
  }

  setInitiative(seat: number): Promise<void> {
    return this.requireConn().reducers.setInitiative({ seat });
  }

  setDeathCounter(value: number): Promise<void> {
    return this.requireConn().reducers.setDeathCounter({ value });
  }

  declareVictory(winnerSeat: number, reason: string): Promise<void> {
    return this.requireConn().reducers.declareVictory({ winner_seat: winnerSeat, reason });
  }

  resetGame(): Promise<void> {
    return this.requireConn().reducers.resetGame({});
  }

  sandboxSpawnUnit(
    q: number,
    r: number,
    unitType: UnitTypeId,
    count: number,
    startHidden: boolean
  ): Promise<void> {
    return this.requireConn().reducers.sandboxSpawnUnit({
      q,
      r,
      unit_type: { tag: unitType },
      count,
      start_hidden: startHidden,
    });
  }

  sandboxAddCard(
    groupId: bigint,
    name: string,
    damage: number,
    minRange: number,
    maxRange: number,
    requiredUnitType: UnitTypeId | null
  ): Promise<void> {
    return this.requireConn().reducers.sandboxAddCard({
      group_id: groupId,
      name,
      damage,
      min_range: minRange,
      max_range: maxRange,
      required_unit_type: requiredUnitType ? { tag: requiredUnitType } : undefined,
    });
  }

  sandboxAdjustStack(stackId: bigint, delta: number): Promise<void> {
    return this.requireConn().reducers.sandboxAdjustStack({ stack_id: stackId, delta });
  }

  moveUnit(groupId: bigint, targetQ: number, targetR: number): Promise<void> {
    return this.requireConn().reducers.moveUnit({ group_id: groupId, target_q: targetQ, target_r: targetR });
  }

  toggleVisibility(groupId: bigint, hidden: boolean): Promise<void> {
    return this.requireConn().reducers.toggleVisibility({ group_id: groupId, hidden });
  }

  mergeUnits(sourceGroupId: bigint, targetGroupId: bigint): Promise<void> {
    return this.requireConn().reducers.mergeUnits({
      source_group_id: sourceGroupId,
      target_group_id: targetGroupId,
    });
  }

  triggerForcedSplit(groupId: bigint): Promise<void> {
    return this.requireConn().reducers.triggerForcedSplit({ group_id: groupId });
  }

  placeSplitStack(stackId: bigint, targetQ: number, targetR: number): Promise<void> {
    return this.requireConn().reducers.placeSplitStack({
      stack_id: stackId,
      target_q: targetQ,
      target_r: targetR,
    });
  }

  assignSplitCard(cardId: bigint, targetGroupId: bigint): Promise<void> {
    return this.requireConn().reducers.assignSplitCard({
      card_id: cardId,
      target_group_id: targetGroupId,
    });
  }

  executeAttack(
    attackerGroupId: bigint,
    cardId: bigint,
    targetQ: number,
    targetR: number
  ): Promise<void> {
    return this.requireConn().reducers.executeAttack({
      attacker_group_id: attackerGroupId,
      card_id: cardId,
      target_q: targetQ,
      target_r: targetR,
    });
  }

  applyCasualties(targetGroupId: bigint, damage: number): Promise<void> {
    return this.requireConn().reducers.applyCasualties({
      target_group_id: targetGroupId,
      damage,
    });
  }
}

