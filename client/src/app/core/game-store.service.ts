import { Injectable, computed, inject, signal } from '@angular/core';
import { computeVisionSet, hexDistance, hexKey } from './hex-math';
import {
  AttackCardRow,
  HexTileRow,
  PlayerRow,
  UNIT_CATALOG,
  UnitGroupRow,
  UnitStackRow,
} from './models';
import { SpacetimeService } from './spacetime.service';

export type InteractionMode =
  | { kind: 'select' }
  | { kind: 'move'; groupId: bigint }
  | { kind: 'merge'; sourceGroupId: bigint }
  | { kind: 'attack'; groupId: bigint; card: AttackCardRow }
  | { kind: 'placeSplit'; stack: UnitStackRow; parentGroup: UnitGroupRow };

@Injectable({ providedIn: 'root' })
export class GameStoreService {
  readonly st = inject(SpacetimeService);

  readonly selectedHex = signal<{ q: number; r: number } | null>(null);
  readonly mode = signal<InteractionMode>({ kind: 'select' });
  readonly showVisionOverlay = signal(true);
  readonly errorBanner = signal<string | null>(null);

  readonly me = computed<PlayerRow | null>(() => {
    const id = this.st.identityHex();
    if (!id) return null;
    return this.st.players().find((p) => p.identityHex === id) ?? null;
  });

  readonly tileMap = computed(() => {
    const map = new Map<string, HexTileRow>();
    for (const t of this.st.tiles()) {
      map.set(hexKey(t.q, t.r), t);
    }
    return map;
  });

  readonly selectedTile = computed<HexTileRow | null>(() => {
    const sel = this.selectedHex();
    if (!sel) return null;
    return this.tileMap().get(hexKey(sel.q, sel.r)) ?? null;
  });

  readonly selectedGroup = computed<UnitGroupRow | null>(() => {
    const sel = this.selectedHex();
    if (!sel) return null;
    return (
      this.st
        .unitGroups()
        .find((g) => g.q === sel.q && g.r === sel.r && g.visibility !== 'Splitting') ?? null
    );
  });

  readonly myGroups = computed(() => {
    const me = this.me();
    if (!me) return [];
    return this.st.unitGroups().filter((g) => g.ownerSeat === me.seat);
  });

  readonly mySplittingGroups = computed(() => {
    return this.myGroups().filter((g) => g.visibility === 'Splitting');
  });

  readonly myVisibleHexes = computed(() => {
    const me = this.me();
    const tMap = this.tileMap();
    const visible = new Set<string>();
    if (!me) return visible;
    for (const g of this.myGroups()) {
      if (g.visibility === 'Splitting') continue;
      const speed = this.effectiveMovespeed(g.id);
      if (speed <= 0) continue;
      const set = computeVisionSet(g.q, g.r, speed, tMap);
      for (const k of set) visible.add(k);
    }
    return visible;
  });

  readonly highlightedHexes = computed(() => {
    const m = this.mode();
    const tMap = this.tileMap();
    const result = new Set<string>();

    if (m.kind === 'move') {
      const group = this.st.unitGroups().find((g) => g.id === m.groupId);
      if (!group) return result;
      const speed = this.effectiveMovespeed(group.id);
      for (const t of tMap.values()) {
        if (t.terrain !== 'Land') continue;
        const d = hexDistance(group.q, group.r, t.q, t.r);
        if (d > 0 && d <= speed && !this.groupAt(t.q, t.r)) {
          result.add(hexKey(t.q, t.r));
        }
      }
    } else if (m.kind === 'attack') {
      const group = this.st.unitGroups().find((g) => g.id === m.groupId);
      if (!group) return result;
      for (const t of tMap.values()) {
        if (t.terrain === 'OffIsland') continue;
        const d = hexDistance(group.q, group.r, t.q, t.r);
        if (d >= m.card.minRange && d <= m.card.maxRange) {
          result.add(hexKey(t.q, t.r));
        }
      }
    } else if (m.kind === 'placeSplit') {
      const speed = UNIT_CATALOG[m.stack.unitType].movespeed;
      let anyInRadius = false;
      for (const t of tMap.values()) {
        if (t.terrain !== 'Land' || this.groupAt(t.q, t.r)) continue;
        if (hexDistance(m.parentGroup.q, m.parentGroup.r, t.q, t.r) <= speed) {
          result.add(hexKey(t.q, t.r));
          anyInRadius = true;
        }
      }
      if (!anyInRadius) {
        for (const t of tMap.values()) {
          if (t.terrain === 'Land' && !this.groupAt(t.q, t.r)) {
            result.add(hexKey(t.q, t.r));
          }
        }
      }
    }
    return result;
  });

  stacksForGroup(groupId: bigint): UnitStackRow[] {
    return this.st.unitStacks().filter((s) => s.groupId === groupId);
  }

  cardsForGroup(groupId: bigint): AttackCardRow[] {
    return this.st.attackCards().filter((c) => c.groupId === groupId);
  }

  groupAt(q: number, r: number): UnitGroupRow | undefined {
    return this.st
      .unitGroups()
      .find((g) => g.q === q && g.r === r && g.visibility !== 'Splitting');
  }

  effectiveMovespeed(groupId: bigint): number {
    const stacks = this.stacksForGroup(groupId).filter((s) => s.count > 0);
    if (stacks.length === 0) return 0;
    return Math.min(...stacks.map((s) => UNIT_CATALOG[s.unitType].movespeed));
  }

  playerBySeat(seat: number): PlayerRow | undefined {
    return this.st.players().find((p) => p.seat === seat);
  }

  canSeeGroupDetails(group: UnitGroupRow): boolean {
    if (group.visibility === 'Visible') return true;
    const me = this.me();
    return !!me && group.ownerSeat === me.seat;
  }

  clearMode(): void {
    this.mode.set({ kind: 'select' });
  }

  async runAction(fn: () => Promise<void>): Promise<void> {
    this.errorBanner.set(null);
    try {
      await fn();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.errorBanner.set(msg);
    }
  }
}

