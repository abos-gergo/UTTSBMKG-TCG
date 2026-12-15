import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  effect,
  inject,
} from '@angular/core';
import { GameStoreService } from '../../core/game-store.service';
import { axialToPixel, hexKey, pixelToAxial } from '../../core/hex-math';
import { HexTileRow, UNIT_CATALOG } from '../../core/models';
import { SpacetimeService } from '../../core/spacetime.service';

const REGION_FILLS = ['#1f2e24', '#262b38', '#302624', '#252e33', '#2e2636'];

@Component({
  selector: 'app-board-canvas',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="canvas-shell" #container>
      <canvas
        #boardCanvas
        (mousedown)="onMouseDown($event)"
        (mousemove)="onMouseMove($event)"
        (mouseup)="onMouseUp($event)"
        (wheel)="onWheel($event)"
        (contextmenu)="$event.preventDefault()"
      ></canvas>

      <div class="canvas-legend">
        @if (store.mode().kind !== 'select') {
          <span class="mode-pill">
            Mode: <strong>{{ store.mode().kind }}</strong>
            <button (click)="store.clearMode()">Cancel</button>
          </span>
        }
        <span class="hint-text">Left-click: Select / Act · Right-drag or Shift+drag: Pan · Wheel: Zoom</span>
      </div>
    </div>
  `,
  styles: [`
    .canvas-shell {
      position: relative;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #0a0f17;
    }
    canvas {
      display: block;
      width: 100%;
      height: 100%;
      cursor: crosshair;
    }
    .canvas-legend {
      position: absolute;
      left: 12px;
      bottom: 12px;
      display: flex;
      align-items: center;
      gap: 10px;
      pointer-events: none;
    }
    .mode-pill {
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: rgba(23, 29, 39, 0.92);
      border: 1px solid var(--accent);
      padding: 5px 10px;
      border-radius: 999px;
      color: var(--accent);
    }
    .hint-text {
      background: rgba(15, 19, 26, 0.8);
      border: 1px solid var(--border);
      padding: 4px 10px;
      border-radius: 6px;
      color: var(--muted);
      font-size: 11px;
    }
  `],
})
export class BoardCanvasComponent implements AfterViewInit, OnDestroy {
  readonly st = inject(SpacetimeService);
  readonly store = inject(GameStoreService);

  @ViewChild('boardCanvas', { static: true }) canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('container', { static: true }) containerRef!: ElementRef<HTMLDivElement>;

  private hexSize = 36;
  private panX = 0;
  private panY = 0;
  private isPanning = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private resizeObserver?: ResizeObserver;

  constructor() {
    effect(() => {
      // Track reactive signals to redraw whenever board state or mode changes.
      this.st.tiles();
      this.st.unitGroups();
      this.st.unitStacks();
      this.st.players();
      this.st.gameState();
      this.store.selectedHex();
      this.store.mode();
      this.store.showVisionOverlay();
      this.store.myVisibleHexes();
      this.store.highlightedHexes();
      this.draw();
    });
  }

  ngAfterViewInit(): void {
    this.resizeCanvas();
    this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
    this.resizeObserver.observe(this.containerRef.nativeElement);
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
  }

  private resizeCanvas(): void {
    const canvas = this.canvasRef.nativeElement;
    const rect = this.containerRef.nativeElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    this.draw();
  }

  onMouseDown(ev: MouseEvent): void {
    if (ev.button === 2 || ev.button === 1 || ev.shiftKey) {
      this.isPanning = true;
      this.dragStartX = ev.clientX - this.panX;
      this.dragStartY = ev.clientY - this.panY;
      return;
    }
    if (ev.button !== 0) return;

    const coord = this.pickHex(ev);
    if (!coord) return;
    this.handleHexClick(coord.q, coord.r);
  }

  onMouseMove(ev: MouseEvent): void {
    if (!this.isPanning) return;
    this.panX = ev.clientX - this.dragStartX;
    this.panY = ev.clientY - this.dragStartY;
    this.draw();
  }

  onMouseUp(_ev: MouseEvent): void {
    this.isPanning = false;
  }

  onWheel(ev: WheelEvent): void {
    ev.preventDefault();
    const factor = ev.deltaY < 0 ? 1.1 : 0.9;
    this.hexSize = Math.max(18, Math.min(72, this.hexSize * factor));
    this.draw();
  }

  private pickHex(ev: MouseEvent): { q: number; r: number } | null {
    const rect = this.canvasRef.nativeElement.getBoundingClientRect();
    const worldX = ev.clientX - rect.left - rect.width / 2 - this.panX;
    const worldY = ev.clientY - rect.top - rect.height / 2 - this.panY;
    const { q, r } = pixelToAxial(worldX, worldY, this.hexSize);
    if (!this.store.tileMap().has(hexKey(q, r))) return null;
    return { q, r };
  }

  private handleHexClick(q: number, r: number): void {
    const gs = this.st.gameState();
    const me = this.store.me();
    const tile = this.store.tileMap().get(hexKey(q, r));
    if (!tile) return;

    if (gs?.phase === 'Setup' && me && gs.draftSeat === me.seat) {
      if (tile.isSpawnCandidate && tile.cityOwnerSeat === null) {
        this.store.runAction(() => this.st.pickSpawn(q, r));
        return;
      }
    }

    const mode = this.store.mode();
    if (mode.kind === 'move') {
      if (this.store.highlightedHexes().has(hexKey(q, r))) {
        this.store.runAction(async () => {
          await this.st.moveUnit(mode.groupId, q, r);
          this.store.clearMode();
          this.store.selectedHex.set({ q, r });
        });
        return;
      }
    } else if (mode.kind === 'merge') {
      const targetGroup = this.store.groupAt(q, r);
      if (targetGroup && me && targetGroup.ownerSeat === me.seat && targetGroup.id !== mode.sourceGroupId) {
        this.store.runAction(async () => {
          await this.st.mergeUnits(mode.sourceGroupId, targetGroup.id);
          this.store.clearMode();
          this.store.selectedHex.set({ q, r });
        });
        return;
      }
    } else if (mode.kind === 'attack') {
      if (this.store.highlightedHexes().has(hexKey(q, r))) {
        this.store.runAction(async () => {
          await this.st.executeAttack(mode.groupId, mode.card.id, q, r);
          this.store.clearMode();
          this.store.selectedHex.set({ q, r });
        });
        return;
      }
    } else if (mode.kind === 'placeSplit') {
      if (this.store.highlightedHexes().has(hexKey(q, r))) {
        this.store.runAction(async () => {
          await this.st.placeSplitStack(mode.stack.id, q, r);
          this.store.clearMode();
          this.store.selectedHex.set({ q, r });
        });
        return;
      }
    }

    this.store.selectedHex.set({ q, r });
  }

  private draw(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#0a0f17';
    ctx.fillRect(0, 0, width, height);

    const cx = width / 2 + this.panX;
    const cy = height / 2 + this.panY;

    const tiles = this.st.tiles();
    const visibleSet = this.store.myVisibleHexes();
    const highlightSet = this.store.highlightedHexes();
    const selected = this.store.selectedHex();
    const mode = this.store.mode();
    const gs = this.st.gameState();

    for (const tile of tiles) {
      const pos = axialToPixel(tile.q, tile.r, this.hexSize);
      const px = cx + pos.x;
      const py = cy + pos.y;
      const key = hexKey(tile.q, tile.r);

      this.drawHexPath(ctx, px, py, this.hexSize - 1);
      ctx.fillStyle = this.tileFill(tile);
      ctx.fill();

      ctx.lineWidth = 1;
      ctx.strokeStyle = tile.terrain === 'OffIsland' ? '#131d2b' : '#324056';
      ctx.stroke();

      // Vision helper overlay
      if (this.store.showVisionOverlay() && visibleSet.has(key) && tile.terrain !== 'OffIsland') {
        this.drawHexPath(ctx, px, py, this.hexSize - 3);
        ctx.fillStyle = 'rgba(245, 183, 0, 0.09)';
        ctx.fill();
      }

      // Action / Setup highlight
      if (highlightSet.has(key)) {
        this.drawHexPath(ctx, px, py, this.hexSize - 3);
        ctx.lineWidth = 2;
        ctx.strokeStyle =
          mode.kind === 'attack' ? '#ef4444' : mode.kind === 'placeSplit' ? '#f59e0b' : '#22c55e';
        ctx.stroke();
      } else if (gs?.phase === 'Setup' && tile.isSpawnCandidate && tile.cityOwnerSeat === null) {
        this.drawHexPath(ctx, px, py, this.hexSize - 4);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#f5b700';
        ctx.stroke();
        ctx.fillStyle = '#f5b700';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('SPAWN', px, py);
      }

      // Terrain symbols
      if (tile.terrain === 'Mountain') {
        ctx.fillStyle = '#64748b';
        ctx.beginPath();
        ctx.moveTo(px, py - this.hexSize * 0.42);
        ctx.lineTo(px + this.hexSize * 0.36, py + this.hexSize * 0.28);
        ctx.lineTo(px - this.hexSize * 0.36, py + this.hexSize * 0.28);
        ctx.closePath();
        ctx.fill();
      } else if (tile.terrain === 'Lake') {
        ctx.fillStyle = '#38bdf8';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('≈≈', px, py);
      }

      // City marker
      if (tile.cityOwnerSeat !== null) {
        const owner = this.store.playerBySeat(tile.cityOwnerSeat);
        ctx.strokeStyle = owner?.colorHex ?? '#fff';
        ctx.lineWidth = 2.5;
        this.drawHexPath(ctx, px, py, this.hexSize - 5);
        ctx.stroke();

        ctx.fillStyle = owner?.colorHex ?? '#fff';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(tile.cityOwnerSeat === 0 ? 'PALOTA' : 'CITY', px, py + this.hexSize * 0.72);
      }

      // Selected outline
      if (selected && selected.q === tile.q && selected.r === tile.r) {
        this.drawHexPath(ctx, px, py, this.hexSize - 2);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
    }

    // Draw unit groups on top
    for (const group of this.st.unitGroups()) {
      if (group.visibility === 'Splitting') continue;
      const pos = axialToPixel(group.q, group.r, this.hexSize);
      const px = cx + pos.x;
      const py = cy + pos.y;
      const owner = this.store.playerBySeat(group.ownerSeat);
      const color = owner?.colorHex ?? '#cbd5e1';

      const r = this.hexSize * 0.46;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = group.visibility === 'Hidden' ? '#111827' : color;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = color;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (group.visibility === 'Hidden') {
        ctx.fillStyle = color;
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText(`? #${group.id}`, px, py);
      } else {
        const stacks = this.store.stacksForGroup(group.id);
        const first = stacks[0];
        const code = first ? UNIT_CATALOG[first.unitType].shortCode : '?';
        const cnt = first ? first.count : 0;
        ctx.fillStyle = '#0b0f17';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(`${code}×${cnt}`, px, py);
      }

      if (group.actedThisTurn) {
        ctx.beginPath();
        ctx.arc(px + r * 0.72, py - r * 0.72, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#94a3b8';
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private tileFill(tile: HexTileRow): string {
    switch (tile.terrain) {
      case 'OffIsland':
        return '#0d1522';
      case 'Lake':
        return '#13314a';
      case 'Mountain':
        return '#282f3b';
      case 'Land':
        return REGION_FILLS[tile.region % REGION_FILLS.length];
    }
  }

  private drawHexPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number): void {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = ((60 * i - 30) * Math.PI) / 180;
      const x = cx + radius * Math.cos(angle);
      const y = cy + radius * Math.sin(angle);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
}

