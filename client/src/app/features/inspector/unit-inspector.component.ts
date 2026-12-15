import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { GameStoreService } from '../../core/game-store.service';
import { hexVisionRadius } from '../../core/hex-math';
import { UNIT_CATALOG, UnitGroupRow, UnitStackRow } from '../../core/models';
import { SpacetimeService } from '../../core/spacetime.service';

@Component({
  selector: 'app-unit-inspector',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="inspector">
      @if (store.errorBanner()) {
        <div class="error-box">{{ store.errorBanner() }}</div>
      }

      <!-- Forced Split Resolution Queue -->
      @for (sg of store.mySplittingGroups(); track sg.id) {
        <div class="card split-card">
          <h4>Forced Split Required: Group #{{ sg.id }} at ({{ sg.q }}, {{ sg.r }})</h4>
          <p class="muted">Place each unit type onto a valid hex within its movespeed radius:</p>
          @for (stack of store.stacksForGroup(sg.id); track stack.id) {
            <div class="split-row">
              <span>{{ stack.count }}x {{ stack.unitType }} (spd {{ unitSpeed(stack.unitType) }})</span>
              @if (!stack.placed) {
                <button class="primary" (click)="startPlaceSplit(stack, sg)">Place on Map</button>
              } @else {
                <span class="ok">Placed</span>
              }
            </div>
          }

          @if (store.cardsForGroup(sg.id).length > 0) {
            <div class="divider"></div>
            <h5>Pooled Attack Cards ({{ store.cardsForGroup(sg.id).length }})</h5>
            <p class="muted">Assign cards to any of your visible units (unassigned cards move to the last placed unit):</p>
            @for (card of store.cardsForGroup(sg.id); track card.id) {
              <div class="card-assign">
                <span>{{ card.name }} ({{ card.damage }} DMG)</span>
                <select #targetSel>
                  @for (g of myVisibleOrHiddenGroups(sg.id); track g.id) {
                    <option [value]="g.id">Unit #{{ g.id }} ({{ g.q }}, {{ g.r }})</option>
                  }
                </select>
                <button (click)="assignCard(card.id, targetSel.value)">Assign</button>
              </div>
            }
          }
        </div>
      }

      <!-- Selected Hex Details -->
      @if (store.selectedTile(); as tile) {
        <div class="card">
          <h4>Hex ({{ tile.q }}, {{ tile.r }})</h4>
          <div class="meta">
            <span>Terrain: <strong>{{ tile.terrain }}</strong></span>
            @if (tile.terrain !== 'OffIsland') {
              <span>Region: <strong>#{{ tile.region + 1 }}</strong></span>
            }
          </div>
          @if (tile.cityOwnerSeat !== null) {
            <div class="city-tag">
              {{ tile.cityOwnerSeat === 0 ? 'Király Palotája' : 'City' }} —
              {{ store.playerBySeat(tile.cityOwnerSeat)?.username }}
            </div>
          }
        </div>
      } @else {
        <div class="card muted">Click any hex on the map to inspect or command units.</div>
      }

      <!-- Selected Unit Group -->
      @if (store.selectedGroup(); as group) {
        <div class="card">
          <div class="group-header">
            <h4>
              {{ group.visibility === 'Hidden' ? '? #' + group.id : 'Unit #' + group.id }}
            </h4>
            <span class="owner" [style.color]="store.playerBySeat(group.ownerSeat)?.colorHex">
              {{ store.playerBySeat(group.ownerSeat)?.username }}
            </span>
          </div>

          <div class="meta">
            <span>State: <strong>{{ group.visibility }}</strong></span>
            <span>Acted: <strong>{{ group.actedThisTurn ? 'Yes' : 'No' }}</strong></span>
          </div>

          @if (store.canSeeGroupDetails(group)) {
            <div class="meta">
              <span>Movespeed: <strong>{{ store.effectiveMovespeed(group.id) }}</strong></span>
              <span>Vision: <strong>{{ visionFor(group.id) }}</strong></span>
            </div>

            <div class="stacks">
              @for (s of store.stacksForGroup(group.id); track s.id) {
                <div class="stack-row">
                  <span>
                    <strong>{{ s.count }}x</strong> {{ s.unitType }}
                    ({{ unitHp(s.unitType) }} HP/u, spd {{ unitSpeed(s.unitType) }})
                  </span>
                  @if (isMine(group)) {
                    <div class="mini-btns">
                      <button (click)="adjustStack(s.id, -1)">-1</button>
                      <button (click)="adjustStack(s.id, 1)">+1</button>
                    </div>
                  }
                </div>
              }
            </div>
          } @else {
            <p class="muted">Composition & attack deck hidden behind owner's screen.</p>
          }

          <!-- Tabletop Controls -->
          <div class="btn-grid">
            @if (isMine(group)) {
              <button
                class="primary"
                [disabled]="group.actedThisTurn || st.gameState()?.subPhase !== 'Action'"
                (click)="startMove(group.id)"
              >
                Move
              </button>
              <button
                [disabled]="group.actedThisTurn || st.gameState()?.subPhase !== 'Action'"
                (click)="startMerge(group.id)"
              >
                Merge Into...
              </button>
              <button (click)="toggleVis(group)">
                Flip to {{ group.visibility === 'Hidden' ? 'Visible' : '?' }}
              </button>
            }
            @if (group.visibility === 'Hidden') {
              <button class="danger" (click)="triggerSplit(group.id)">
                Trigger Forced Split
              </button>
            }
          </div>

          <!-- Attack Cards (Owner only) -->
          @if (isMine(group)) {
            <div class="divider"></div>
            <h5>Local Attack Deck ({{ store.cardsForGroup(group.id).length }})</h5>
            @if (store.cardsForGroup(group.id).length === 0) {
              <p class="muted">No attack cards left. Add cards via Sandbox / Restock.</p>
            }
            @for (card of store.cardsForGroup(group.id); track card.id) {
              <div class="attack-card-row">
                <div>
                  <strong>{{ card.name }}</strong>
                  <div class="muted">
                    {{ card.damage }} DMG · Range {{ card.minRange }}-{{ card.maxRange }}
                    @if (card.requiredUnitType) {
                      · Req: {{ card.requiredUnitType }}
                    }
                  </div>
                </div>
                <button
                  class="primary"
                  [disabled]="group.actedThisTurn || st.gameState()?.subPhase !== 'Action'"
                  (click)="startAttack(group.id, card)"
                >
                  Attack
                </button>
              </div>
            }
          }

          <!-- Casualty Application (for Visible targets) -->
          @if (group.visibility === 'Visible') {
            <div class="divider"></div>
            <div class="casualty-row">
              <input type="number" min="0" [(ngModel)]="casualtyDmg" placeholder="DMG" />
              <button class="danger" (click)="applyDamage(group.id)">Apply Casualties</button>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .inspector { display: flex; flex-direction: column; gap: 10px; }
    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .split-card { border-color: var(--accent); background: #211c11; }
    .error-box {
      background: #450a0a;
      border: 1px solid var(--danger);
      color: #fecaca;
      padding: 8px 10px;
      border-radius: 6px;
    }
    h4, h5 { margin: 0; }
    .muted { color: var(--muted); margin: 0; font-size: 11px; }
    .meta { display: flex; gap: 12px; font-size: 12px; color: var(--muted); }
    .meta strong { color: var(--text); }
    .group-header { display: flex; justify-content: space-between; align-items: center; }
    .owner { font-weight: 700; }
    .city-tag { color: var(--accent); font-weight: 600; }
    .stacks { display: flex; flex-direction: column; gap: 4px; }
    .stack-row, .split-row, .card-assign, .attack-card-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      background: var(--bg);
      padding: 6px 8px;
      border-radius: 6px;
    }
    .mini-btns { display: flex; gap: 4px; }
    .mini-btns button { padding: 2px 6px; font-size: 11px; }
    .btn-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .divider { height: 1px; background: var(--border); margin: 2px 0; }
    .casualty-row { display: flex; gap: 6px; }
    .casualty-row input { width: 80px; }
    .casualty-row button { flex: 1; }
    .ok { color: var(--success); font-weight: 600; }
  `],
})
export class UnitInspectorComponent {
  readonly st = inject(SpacetimeService);
  readonly store = inject(GameStoreService);

  casualtyDmg = 12;

  isMine(group: UnitGroupRow): boolean {
    return this.store.me()?.seat === group.ownerSeat;
  }

  unitHp(t: keyof typeof UNIT_CATALOG): number {
    return UNIT_CATALOG[t].hpPerUnit;
  }

  unitSpeed(t: keyof typeof UNIT_CATALOG): number {
    return UNIT_CATALOG[t].movespeed;
  }

  visionFor(groupId: bigint): number {
    return hexVisionRadius(this.store.effectiveMovespeed(groupId));
  }

  myVisibleOrHiddenGroups(excludeId: bigint): UnitGroupRow[] {
    return this.store.myGroups().filter((g) => g.id !== excludeId && g.visibility !== 'Splitting');
  }

  startMove(groupId: bigint): void {
    this.store.mode.set({ kind: 'move', groupId });
  }

  startMerge(sourceGroupId: bigint): void {
    this.store.mode.set({ kind: 'merge', sourceGroupId });
  }

  startAttack(groupId: bigint, card: ReturnType<GameStoreService['cardsForGroup']>[number]): void {
    this.store.mode.set({ kind: 'attack', groupId, card });
  }

  startPlaceSplit(stack: UnitStackRow, parentGroup: UnitGroupRow): void {
    this.store.mode.set({ kind: 'placeSplit', stack, parentGroup });
  }

  toggleVis(group: UnitGroupRow): void {
    this.store.runAction(() => this.st.toggleVisibility(group.id, group.visibility !== 'Hidden'));
  }

  triggerSplit(groupId: bigint): void {
    this.store.runAction(() => this.st.triggerForcedSplit(groupId));
  }

  assignCard(cardId: bigint, targetGroupIdRaw: string): void {
    if (!targetGroupIdRaw) return;
    this.store.runAction(() => this.st.assignSplitCard(cardId, BigInt(targetGroupIdRaw)));
  }

  adjustStack(stackId: bigint, delta: number): void {
    this.store.runAction(() => this.st.sandboxAdjustStack(stackId, delta));
  }

  applyDamage(groupId: bigint): void {
    this.store.runAction(() => this.st.applyCasualties(groupId, Math.max(0, Number(this.casualtyDmg))));
  }
}

