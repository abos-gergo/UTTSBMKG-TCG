import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { SpacetimeService } from './core/spacetime.service';
import { BoardCanvasComponent } from './features/board/board-canvas.component';
import { HudBarComponent } from './features/hud/hud-bar.component';
import { UnitInspectorComponent } from './features/inspector/unit-inspector.component';
import { LobbyComponent } from './features/lobby/lobby.component';
import { PlayerScreenComponent } from './features/player-screen/player-screen.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    LobbyComponent,
    HudBarComponent,
    BoardCanvasComponent,
    UnitInspectorComponent,
    PlayerScreenComponent,
  ],
  template: `
    @if (!st.gameState() || st.gameState()?.phase === 'Lobby') {
      <app-lobby />
    } @else {
      <div class="app-shell">
        <app-hud-bar />
        <main class="workspace">
          <section class="board-pane">
            <app-board-canvas />
          </section>
          <aside class="side-pane">
            <app-unit-inspector />
            <app-player-screen />
          </aside>
        </main>
      </div>
    }
  `,
  styles: [`
    .app-shell {
      display: flex;
      flex-direction: column;
      height: 100vh;
      overflow: hidden;
    }
    .workspace {
      flex: 1;
      display: grid;
      grid-template-columns: 1fr 370px;
      min-height: 0;
    }
    .board-pane {
      min-width: 0;
      min-height: 0;
    }
    .side-pane {
      background: #121720;
      border-left: 1px solid var(--border);
      padding: 10px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    @media (max-width: 960px) {
      .workspace {
        grid-template-columns: 1fr;
        grid-template-rows: 55vh 1fr;
      }
      .side-pane {
        border-left: none;
        border-top: 1px solid var(--border);
      }
    }
  `],
})
export class AppComponent implements OnInit {
  readonly st = inject(SpacetimeService);

  ngOnInit(): void {
    this.st.connect();
  }
}

