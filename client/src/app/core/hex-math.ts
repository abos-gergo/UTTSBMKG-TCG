import { HexTileRow } from './models';

export const SQRT3 = Math.sqrt(3);

export function hexKey(q: number, r: number): string {
  return `${q},${r}`;
}

export function hexDistance(q1: number, r1: number, q2: number, r2: number): number {
  const dq = q1 - q2;
  const dr = r1 - r2;
  const ds = -q1 - r1 - (-q2 - r2);
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(ds));
}

export function axialToPixel(q: number, r: number, size: number): { x: number; y: number } {
  return {
    x: size * SQRT3 * (q + r / 2),
    y: size * 1.5 * r,
  };
}

export function pixelToAxial(x: number, y: number, size: number): { q: number; r: number } {
  const qf = ((SQRT3 / 3) * x - (1 / 3) * y) / size;
  const rf = ((2 / 3) * y) / size;
  return cubeRound(qf, rf, -qf - rf);
}

function cubeRound(xf: number, yf: number, zf: number): { q: number; r: number } {
  let rx = Math.round(xf);
  let ry = Math.round(yf);
  let rz = Math.round(zf);

  const xDiff = Math.abs(rx - xf);
  const yDiff = Math.abs(ry - yf);
  const zDiff = Math.abs(rz - zf);

  if (xDiff > yDiff && xDiff > zDiff) {
    rx = -ry - rz;
  } else if (yDiff > zDiff) {
    ry = -rx - rz;
  } else {
    rz = -rx - ry;
  }
  return { q: rx, r: ry };
}

export function hexVisionRadius(effectiveMovespeed: number): number {
  return Math.floor(1.5 * effectiveMovespeed);
}

/**
 * Checks line of sight between (q1, r1) and (q2, r2).
 * Extra-big mountains on strictly intermediate hexes block LOS.
 */
export function hasLineOfSight(
  q1: number,
  r1: number,
  q2: number,
  r2: number,
  tileMap: Map<string, HexTileRow>
): boolean {
  const n = hexDistance(q1, r1, q2, r2);
  if (n <= 1) return true;

  const s1 = -q1 - r1;
  const s2 = -q2 - r2;
  const epsQ = 1e-6;
  const epsR = 2e-6;
  const epsS = -3e-6;

  for (let i = 1; i < n; i++) {
    const t = i / n;
    const fq = q1 + (q2 - q1) * t + epsQ;
    const fr = r1 + (r2 - r1) * t + epsR;
    const fs = s1 + (s2 - s1) * t + epsS;
    const rounded = cubeRound(fq, fr, fs);
    const tile = tileMap.get(hexKey(rounded.q, rounded.r));
    if (!tile || tile.terrain === 'OffIsland' || tile.terrain === 'Mountain') {
      return false;
    }
  }
  return true;
}

export function computeVisionSet(
  originQ: number,
  originR: number,
  effectiveMovespeed: number,
  tileMap: Map<string, HexTileRow>
): Set<string> {
  const radius = hexVisionRadius(effectiveMovespeed);
  const visible = new Set<string>();
  for (const tile of tileMap.values()) {
    if (tile.terrain === 'OffIsland') continue;
    const dist = hexDistance(originQ, originR, tile.q, tile.r);
    if (dist <= radius && hasLineOfSight(originQ, originR, tile.q, tile.r, tileMap)) {
      visible.add(hexKey(tile.q, tile.r));
    }
  }
  return visible;
}

