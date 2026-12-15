import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { GameStoreService } from '../../core/game-store.service';
import { CARD_PRESETS, UnitTypeId } from '../../core/models';
import { SpacetimeService } from '../../core/spacetime.service';

@Component({
  selector: 'app-player-screen',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="screen-panel">
      <div class="tabs">
        <button [class.primary]="tab() === 'tray'" (click)="tab.set('tray')">
          Player Screen ({{ store.myGroups().length }})
        </button>
        <button [class.primary]="tab() === 'sandbox'" (click)="tab.set('sandbox')">
          Sandbox Spawn / Cards
        </button>
        <button [class.primary]="tab() === 'log'" (click)="tab.set('log')">
          Tabletop Log
        </button>
      </div>

      @if (tab() === 'tray') {
        <div class="tray-list">
          @if (store.myGroups().length === 0) {
            <p class="muted">No units yet. Use 'Sandbox Spawn / Cards' to place units at your city or on the map.</p>
          }
          @for (g of store.myGroups(); track g.id) {
            <div class="tray-item" (click)="focusGroup(g.q, g.r)">
              <div class="top">
                <strong>{{ g.visibility === 'Hidden' ? '? #' + g.id : 'Unit #' + g.id }}</strong>
                <span>({{ g.q }}, {{ g.r }}) · Spd {{ store.effectiveMovespeed(g.id) }}</span>
              </div>
              <div class="sub">
                @for (s of store.stacksForGroup(g.id); track s.id) {
                  <span class="chip">{{ s.count }}× {{ s.unitType }}</span>
                }
                <span class="chip cards">{{ store.cardsForGroup(g.id).length }} cards</span>
              </div>
            </div>
          }
        </div>
      }

      @if (tab() === 'sandbox') {
        <div class="sandbox">
          <div class="block">
            <h5>Spawn Unit Stack</h5>
            <div class="inline">
              <select [(ngModel)]="spawnType">
                <option value="Infantry">Infantry (HP 10, Spd 2)</option>
                <option value="Archer">Archer (HP 6, Spd 2)</option>
                <option value="Cavalry">Cavalry (HP 12, Spd 4)</option>
                <option value="Siege">Siege (HP 15, Spd 1)</option>
              </select>
              <input type="number" min="1" [(ngModel)]="spawnCount" style="width: 64px" />
            </div>
            <div class="inline">
              <label class="chk">
                <input type="checkbox" [(ngModel)]="spawnHidden" />
                Start as '?'
              </label>
              <button class="primary" (click)="spawnAtSelected()">
                Spawn at {{ selectedLabel() }}
              </button>
            </div>
          </div>

          <div class="block">
            <h5>Add Attack Card</h5>
            @if (selectedMyGroup(); as grp) {
              <div class="preset-row">
                @for (p of presets; track p.name) {
                  <button (click)="addPresetCard(grp.id, p)">+ {{ p.name }}</button>
                }
              </div>
              <div class="inline">
                <input [(ngModel)]="customCardName" placeholder="Custom card" />
                <input type="number" [(ngModel)]="customDamage" placeholder="DMG" style="width: 58px" />
                <input type="number" [(ngModel)]="customMinRange" placeholder="Min" style="width: 48px" />
                <input type="number" [(ngModel)]="customMaxRange" placeholder="Max" style="width: 48px" />
                <button class="primary" (click)="addCustomCard(grp.id)">Add</button>
              </div>
            } @else {
              <p class="muted">Select one of your units on the map to add attack cards to its local deck.</p>
            }
          </div>
        </div>
      }

      @if (tab() === 'log') {
        <div class="log-list">
          @for (entry of st.logs(); track entry.id) {
            <div class="log-row">
              <span class="turn">[T{{ entry.turnNumber }}]</span>
              <span>{{ entry.message }}</span>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .screen-panel {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .tabs { display: flex; gap: 6px; }
    .tabs button { flex: 1; }
    .tray-list, .log-list { display: flex; flex-direction: column; gap: 6px; max-height: 240px; overflow-y: auto; }
    .tray-item {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 7px 9px;
      cursor: pointer;
    }
    .tray-item:hover { border-color: var(--accent); }
    .tray-item .top { display: flex; justify-content: space-between; margin-bottom: 4px; }
    .tray-item .sub { display: flex; flex-wrap: wrap; gap: 4px; }
    .chip { background: var(--panel-2); padding: 2px 6px; border-radius: 4px; font-size: 11px; }
    .chip.cards { color: var(--accent); }
    .sandbox { display: flex; flex-direction: column; gap: 10px; }
    .block { display: flex; flex-direction: column; gap: 6px; background: var(--bg); padding: 8px; border-radius: 6px; }
    h5 { margin: 0; }
    .inline { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .preset-row { display: flex; flex-wrap: wrap; gap: 4px; }
    .chk { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--muted); }
    .muted { color: var(--muted); margin: 0; font-size: 11px; }
    .log-row { font-size: 12px; padding: 3px 0; border-bottom: 1px solid #1e2634; }
    .turn { color: var(--accent); margin-right: 6px; font-weight: 600; }
  `],
})
export class PlayerScreenComponent {
  readonly st = inject(SpacetimeService);
  readonly store = inject(GameStoreService);

  readonly tab = signal<'tray' | 'sandbox' | 'log'>('tray');
  readonly presets = CARD_PRESETS;

  spawnType: UnitTypeId = 'Infantry';
  spawnCount = 3;
  spawnHidden = true;

  customCardName = 'Slash';
  customDamage = 15;
  customMinRange = 1;
  customMaxRange = 1;

  selectedMyGroup() {
    const g = this.store.selectedGroup();
    const me = this.store.me();
    if (!g || !me || g.ownerSeat !== me.seat) return null;
    return g;
  }

  selectedLabel(): string {
    const sel = this.store.selectedHex();
    if (sel) return `(${sel.q}, ${sel.r})`;
    const me = this.store.me();
    if (me?.cityQ !== null && me?.cityQ !== undefined && me?.cityR !== null && me?.cityR !== undefined) {
      return `City (${me.cityQ}, ${me.cityR})`;
    }
    return 'Selected Hex';
  }

  focusGroup(q: number, r: number): void {
    this.store.selectedHex.set({ q, r });
  }

  spawnAtSelected(): void {
    const sel = this.store.selectedHex();
    const me = this.store.me();
    const q = sel?.q ?? me?.cityQ ?? null;
    const r = sel?.r ?? me?.cityR ?? null;
    if (q === null || r === null) {
      this.store.errorBanner.set('Select a hex on the map first');
      return;
    }
    this.store.runAction(() =>
      this.st.sandboxSpawnUnit(q, r, this.spawnType, Math.max(1, Number(this.spawnCount)), this.spawnHidden)
    );
  }

  addPresetCard(groupId: bigint, preset: (typeof CARD_PRESETS)[number]): void {
    this.store.runAction(() =>
      this.st.sandboxAddCard(
        groupId,
        preset.name,
        preset.damage,
        preset.minRange,
        preset.maxRange,
        preset.requiredUnitType
      )
    );
  }

  addCustomCard(groupId: bigint): void {
    this.store.runAction(() =>
      this.st.sandboxAddCard(
        groupId,
        this.customCardName,
        Math.max(0, Number(this.customDamage)),
        Math.max(0, Number(this.customMinRange)),
        Math.max(0, Number(this.customMaxRange)),
        null
      )
    );
  }
}

