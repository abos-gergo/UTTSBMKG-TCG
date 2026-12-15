import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { GameStoreService } from '../../core/game-store.service';
import { PlayerRole } from '../../core/models';
import { SpacetimeService } from '../../core/spacetime.service';

@Component({
  selector: 'app-lobby',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="lobby-wrap">
      <div class="lobby-card">
        <h1>UTTSBMKG-TCG</h1>
        <p class="subtitle">Physical-First Tabletop Prototype · Single Lobby (5 Players)</p>

        <div class="conn-box">
          <div class="row">
            <label>Server URI</label>
            <input [(ngModel)]="uriInput" placeholder="ws://127.0.0.1:3000" />
          </div>
          <div class="row">
            <label>Database</label>
            <input [(ngModel)]="dbInput" placeholder="uttsbmkg-tcg" />
          </div>
          <div class="row actions">
            <button (click)="reconnect()">Connect</button>
            <span class="status" [class.ok]="st.connected()">
              {{ st.connected() ? 'Connected' : 'Disconnected' }}
            </span>
          </div>
          @if (st.connectionError()) {
            <div class="error">{{ st.connectionError() }}</div>
          }
        </div>

        <div class="join-box">
          <h3>Join Match</h3>
          <div class="row">
            <label>Username</label>
            <input [(ngModel)]="username" maxlength="24" placeholder="Enter your name" />
          </div>
          <div class="row">
            <label>Role</label>
            <div class="role-picks">
              <button
                type="button"
                [class.primary]="desiredRole() === 'Kiraly'"
                [disabled]="kiralyTaken()"
                (click)="desiredRole.set('Kiraly')"
              >
                Király (1 slot) {{ kiralyTaken() ? '— Taken' : '' }}
              </button>
              <button
                type="button"
                [class.primary]="desiredRole() === 'Foldesur'"
                [disabled]="foldesurFull()"
                (click)="desiredRole.set('Foldesur')"
              >
                Földesúr ({{ foldesurCount() }}/4)
              </button>
            </div>
          </div>

          <div class="row actions">
            @if (!store.me()) {
              <button
                class="primary"
                [disabled]="!st.connected() || !username.trim()"
                (click)="join()"
              >
                Join Lobby
              </button>
            } @else {
              <button class="danger" (click)="leave()">Leave Lobby</button>
            }
          </div>
          @if (store.errorBanner()) {
            <div class="error">{{ store.errorBanner() }}</div>
          }
        </div>

        <div class="roster">
          <h3>Lobby Roster ({{ st.players().length }} / 5)</h3>
          <p class="hint">Game begins automatically once all 5 seats are filled.</p>
          @for (seat of [0, 1, 2, 3, 4]; track seat) {
            <div class="seat-row">
              <span class="seat-tag">{{ seat === 0 ? 'Király' : 'Földesúr #' + seat }}</span>
              @if (playerAtSeat(seat); as p) {
                <span class="dot" [style.background]="p.colorHex"></span>
                <span class="name">
                  {{ p.username }}
                  @if (store.me()?.seat === p.seat) {
                    <em>(You)</em>
                  }
                </span>
                <span class="online">{{ p.connected ? 'online' : 'offline' }}</span>
              } @else {
                <span class="empty">Waiting for player...</span>
              }
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: [`
    .lobby-wrap {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .lobby-card {
      width: 100%;
      max-width: 520px;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    h1 { margin: 0; font-size: 22px; color: var(--accent); }
    h3 { margin: 0 0 8px 0; font-size: 14px; }
    .subtitle { margin: 0; color: var(--muted); }
    .conn-box, .join-box, .roster {
      background: var(--panel-2);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .row { display: flex; flex-direction: column; gap: 4px; }
    .row.actions { flex-direction: row; align-items: center; gap: 10px; margin-top: 4px; }
    label { font-size: 11px; color: var(--muted); text-transform: uppercase; }
    .role-picks { display: flex; gap: 8px; }
    .role-picks button { flex: 1; }
    .status { font-size: 12px; color: var(--danger); }
    .status.ok { color: var(--success); }
    .error { color: #fca5a5; font-size: 12px; }
    .hint { margin: 0 0 6px 0; color: var(--muted); font-size: 12px; }
    .seat-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 8px;
      border-radius: 6px;
      background: var(--bg);
    }
    .seat-tag { width: 92px; color: var(--muted); font-weight: 600; }
    .dot { width: 10px; height: 10px; border-radius: 50%; }
    .name { flex: 1; font-weight: 600; }
    .empty { flex: 1; color: var(--muted); font-style: italic; }
    .online { font-size: 11px; color: var(--muted); }
  `],
})
export class LobbyComponent {
  readonly st = inject(SpacetimeService);
  readonly store = inject(GameStoreService);

  uriInput = this.st.serverUri();
  dbInput = this.st.databaseName();
  username = '';
  readonly desiredRole = signal<PlayerRole>('Foldesur');

  readonly kiralyTaken = computed(() => this.st.players().some((p) => p.seat === 0));
  readonly foldesurCount = computed(() => this.st.players().filter((p) => p.seat > 0).length);
  readonly foldesurFull = computed(() => this.foldesurCount() >= 4);

  playerAtSeat(seat: number) {
    return this.st.players().find((p) => p.seat === seat);
  }

  reconnect(): void {
    this.st.connect(this.uriInput.trim(), this.dbInput.trim());
  }

  join(): void {
    const role = this.kiralyTaken() && this.desiredRole() === 'Kiraly' ? 'Foldesur' : this.desiredRole();
    this.store.runAction(() => this.st.joinLobby(this.username, role));
  }

  leave(): void {
    this.store.runAction(() => this.st.leaveLobby());
  }
}

