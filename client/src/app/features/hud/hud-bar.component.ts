import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { GameStoreService } from '../../core/game-store.service';
import { SpacetimeService } from '../../core/spacetime.service';

@Component({
  selector: 'app-hud-bar',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <header class="hud-bar">
      <div class="brand">
        <strong>UTTSBMKG-TCG</strong>
        @if (store.me(); as me) {
          <span class="me-pill" [style.borderColor]="me.colorHex">
            <span class="dot" [style.background]="me.colorHex"></span>
            {{ me.username }} ({{ me.role === 'Kiraly' ? 'Király' : 'Földesúr' }})
          </span>
        }
      </div>

      @if (st.gameState(); as gs) {
        <div class="state-pills">
          <span class="pill">Phase: <strong>{{ gs.phase }}</strong></span>
          @if (gs.phase === 'Setup') {
            <span class="pill highlight">
              Drafting City:
              <strong>{{ store.playerBySeat(gs.draftSeat)?.username ?? 'Seat ' + gs.draftSeat }}</strong>
            </span>
          }
          @if (gs.phase === 'Playing') {
            <span class="pill">Turn <strong>{{ gs.turnNumber }}</strong></span>
            <span class="pill highlight">Sub-phase: <strong>{{ gs.subPhase }}</strong></span>
            <span class="pill">
              Initiative:
              <strong [style.color]="store.playerBySeat(gs.initiativeSeat)?.colorHex">
                {{ store.playerBySeat(gs.initiativeSeat)?.username ?? 'Seat ' + gs.initiativeSeat }}
              </strong>
            </span>
            <span class="pill">
              Death Counter: <strong>{{ gs.deathCounter }}</strong>
            </span>
          }
          @if (gs.phase === 'Finished') {
            <span class="pill win">
              Winner:
              <strong>{{ store.playerBySeat(gs.winnerSeat ?? 0)?.username }}</strong>
              — {{ gs.winReason }}
            </span>
          }
        </div>

        <div class="controls">
          <label class="toggle">
            <input
              type="checkbox"
              [checked]="store.showVisionOverlay()"
              (change)="store.showVisionOverlay.set(!store.showVisionOverlay())"
            />
            Vision Aid
          </label>

          @if (gs.phase === 'Playing') {
            <button class="primary" (click)="advance()">Advance Phase</button>
            <button (click)="showVictoryModal.set(!showVictoryModal())">Declare Win</button>
          }
          <button class="danger" (click)="reset()">Reset Match</button>
        </div>
      }
    </header>

    @if (showVictoryModal() && st.gameState()?.phase === 'Playing') {
      <div class="victory-bar">
        <span>Declare Winner:</span>
        <select [(ngModel)]="winnerSeat">
          @for (p of st.players(); track p.seat) {
            <option [ngValue]="p.seat">{{ p.username }} ({{ p.role }})</option>
          }
        </select>
        <input [(ngModel)]="winReason" placeholder="Reason (e.g. Király Palotája destroyed)" />
        <button class="primary" (click)="submitVictory()">Confirm Victory</button>
        <button (click)="showVictoryModal.set(false)">Close</button>
      </div>
    }
  `,
  styles: [`
    .hud-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 8px 14px;
      background: var(--panel);
      border-bottom: 1px solid var(--border);
      flex-wrap: wrap;
    }
    .brand { display: flex; align-items: center; gap: 10px; }
    .me-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 8px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--bg);
      font-size: 12px;
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; }
    .state-pills, .controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .pill {
      background: var(--panel-2);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 4px 8px;
    }
    .pill.highlight { border-color: var(--accent); color: var(--accent); }
    .pill.win { border-color: var(--success); color: var(--success); }
    .toggle { display: inline-flex; align-items: center; gap: 5px; color: var(--muted); cursor: pointer; }
    .victory-bar {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      background: #231b12;
      border-bottom: 1px solid var(--accent);
    }
    .victory-bar input { flex: 1; max-width: 320px; }
  `],
})
export class HudBarComponent {
  readonly st = inject(SpacetimeService);
  readonly store = inject(GameStoreService);

  readonly showVictoryModal = signal(false);
  winnerSeat = 0;
  winReason = '';

  advance(): void {
    this.store.runAction(() => this.st.advancePhase());
  }

  submitVictory(): void {
    this.store.runAction(async () => {
      await this.st.declareVictory(Number(this.winnerSeat), this.winReason);
      this.showVictoryModal.set(false);
    });
  }

  reset(): void {
    this.store.runAction(() => this.st.resetGame());
  }
}

