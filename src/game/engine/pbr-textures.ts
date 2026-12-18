/**
 * Procedural 1024x1024 Natural Low-Contrast PBR Material Atlas (Zero External Assets).
 * Designed specifically for two-octave anti-tiling triplanar shading without visible
 * wallpaper grid seams or harsh repeating stripes.
 *
 * Tile layout (2x2 grid of 512x512 seamless tiles):
 *   (0, 0) Tile 0 -> Continuous Weathered Driftwood Fibers & Salt Patina (patternId = 1)
 *   (1, 0) Tile 1 -> Brushed Marine Steel & Organic Micro-Oxidation (patternId = 2)
 *   (0, 1) Tile 2 -> Fine Woven Sailcloth / Hemp Fiber Grain (patternId = 3)
 *   (1, 1) Tile 3 -> Subtle Organic Skin Pores / Marine Flesh / Smooth Stone (patternId = 0, 4, 6)
 */

export interface PbrTextureAtlas {
  size: number;
  albedoRoughness: Uint8Array;
  normalAo: Uint8Array;
}

const TILE = 512;
const ATLAS = TILE * 2; // 1024x1024

function hash2(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileNoise(u: number, v: number, freq: number, seed: number): number {
  const fx = u * freq;
  const fy = v * freq;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const a = hash2(ix, iy, freq, seed);
  const b = hash2(ix + 1, iy, freq, seed);
  const c = hash2(ix, iy + 1, freq, seed);
  const d = hash2(ix + 1, iy + 1, freq, seed);

  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

function tileFbm(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += tileNoise(u, v, freq, seed + o * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function toByte(v: number): number {
  return Math.round(clamp01(v) * 255);
}

function buildNormalAndAoFromHeight(
  heights: Float32Array,
  aoExtra: Float32Array,
  normalStrength: number,
  outNormalAo: Uint8Array,
  tileOffsetX: number,
  tileOffsetY: number,
): void {
  for (let y = 0; y < TILE; y++) {
    const ym = (y - 1 + TILE) % TILE;
    const yp = (y + 1) % TILE;
    for (let x = 0; x < TILE; x++) {
      const xm = (x - 1 + TILE) % TILE;
      const xp = (x + 1) % TILE;

      // Sobel filter on seamless tile
      const tl = heights[ym * TILE + xm];
      const tc = heights[ym * TILE + x];
      const tr = heights[ym * TILE + xp];
      const ml = heights[y * TILE + xm];
      const mr = heights[y * TILE + xp];
      const bl = heights[yp * TILE + xm];
      const bc = heights[yp * TILE + x];
      const br = heights[yp * TILE + xp];

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * normalStrength;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * normalStrength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const nx = (-dx * invLen) * 0.5 + 0.5;
      const ny = (-dy * invLen) * 0.5 + 0.5;
      const nz = (dz * invLen) * 0.5 + 0.5;

      const idx = ((tileOffsetY + y) * ATLAS + (tileOffsetX + x)) * 4;
      outNormalAo[idx] = toByte(nx);
      outNormalAo[idx + 1] = toByte(ny);
      outNormalAo[idx + 2] = toByte(nz);
      outNormalAo[idx + 3] = toByte(aoExtra[y * TILE + x]);
    }
  }
}

let cachedAtlas: PbrTextureAtlas | null = null;

export function getPbrTextureAtlas(): PbrTextureAtlas {
  if (cachedAtlas) return cachedAtlas;

  const albedoRoughness = new Uint8Array(ATLAS * ATLAS * 4);
  const normalAo = new Uint8Array(ATLAS * ATLAS * 4);
  const hBuf = new Float32Array(TILE * TILE);
  const aoBuf = new Float32Array(TILE * TILE);

  // =========================================================================
  // TILE (0, 0): Continuous Natural Weathered Driftwood Grain (patternId = 1)
  // Zero harsh black plank seams or fake nail dots — geometry defines planks!
  // =========================================================================
  for (let y = 0; y < TILE; y++) {
    const v = y / TILE;
    for (let x = 0; x < TILE; x++) {
      const u = x / TILE;
      // Gentle domain-warped wood fibers stretched naturally along v
      const warp = tileFbm(u, v, 4, 3, 19) * 0.16;
      const fiberBroad = tileFbm(u + warp * 0.25, v, 8, 3, 47);
      const fiberFine = tileFbm(u + warp * 0.12, v, 24, 3, 83);
      const rings = Math.sin((u * 6.0 + warp * 8.0 + fiberBroad * 2.4) * Math.PI * 2) * 0.5 + 0.5;
      const micro = tileNoise(u, v, 64, 131);
      const moisture = tileFbm(u, v, 4, 3, 211);

      // Subtle low-contrast natural wood value modulation (0.78..1.04)
      const grainLum = 0.82 + rings * 0.10 + (fiberBroad - 0.5) * 0.14 + (fiberFine - 0.5) * 0.08 + (micro - 0.5) * 0.04;
      const damp = clamp01((moisture - 0.44) * 1.4);
      const salt = clamp01((fiberFine - 0.66) * 2.2) * 0.09;

      const r = grainLum * 1.01 * (1 - damp * 0.14) + salt * 0.86;
      const g = grainLum * 0.96 * (1 - damp * 0.15) + salt * 0.87;
      const b = grainLum * 0.90 * (1 - damp * 0.13) + salt * 0.86;

      const rough = clamp01(0.76 - damp * 0.26 - rings * 0.06 + (1 - fiberFine) * 0.08);
      const height = clamp01(0.42 + rings * 0.22 + fiberFine * 0.24 + micro * 0.10);
      const ao = clamp01(0.78 + 0.14 * rings + 0.08 * fiberBroad);

      const oIdx = (y * ATLAS + x) * 4;
      albedoRoughness[oIdx] = toByte(r);
      albedoRoughness[oIdx + 1] = toByte(g);
      albedoRoughness[oIdx + 2] = toByte(b);
      albedoRoughness[oIdx + 3] = toByte(rough);
      hBuf[y * TILE + x] = height;
      aoBuf[y * TILE + x] = ao;
    }
  }
  buildNormalAndAoFromHeight(hBuf, aoBuf, 1.65, normalAo, 0, 0);

  // =========================================================================
  // TILE (1, 0): Continuous Brushed Marine Steel & Soft Patina (patternId = 2)
  // Zero artificial 2x2 grid lines or polka-dot rivets!
  // =========================================================================
  for (let y = 0; y < TILE; y++) {
    const v = y / TILE;
    for (let x = 0; x < TILE; x++) {
      const u = x / TILE;
      const brushed = tileFbm(u, v, 16, 4, 307);
      const patina = tileFbm(u, v, 6, 4, 419);
      const microPits = tileFbm(u, v, 32, 3, 521);
      const fine = tileNoise(u, v, 96, 601);

      // Soft organic sea-air oxidation blotches (subtle, never cartoonish orange spots)
      const rustMask = clamp01((patina * 0.72 + microPits * 0.28 - 0.56) * 2.1) * 0.45;
      const baseSteel = 0.86 + (brushed - 0.5) * 0.14 + (fine - 0.5) * 0.05;

      const r = baseSteel * (1 - rustMask) + (0.74 + fine * 0.08) * rustMask;
      const g = baseSteel * 0.99 * (1 - rustMask) + (0.50 + fine * 0.06) * rustMask;
      const b = baseSteel * 1.01 * (1 - rustMask) + (0.38 + fine * 0.04) * rustMask;

      const rough = clamp01(0.36 + rustMask * 0.44 + (1 - brushed) * 0.12);
      const height = clamp01(0.50 + (brushed - 0.5) * 0.18 - rustMask * 0.14 + (microPits - 0.5) * 0.14);
      const ao = clamp01(0.84 + 0.14 * brushed - rustMask * 0.10);

      const oIdx = (y * ATLAS + (TILE + x)) * 4;
      albedoRoughness[oIdx] = toByte(r);
      albedoRoughness[oIdx + 1] = toByte(g);
      albedoRoughness[oIdx + 2] = toByte(b);
      albedoRoughness[oIdx + 3] = toByte(rough);
      hBuf[y * TILE + x] = height;
      aoBuf[y * TILE + x] = ao;
    }
  }
  buildNormalAndAoFromHeight(hBuf, aoBuf, 1.55, normalAo, TILE, 0);

  // =========================================================================
  // TILE (0, 1): Fine Woven Sailcloth & Hemp Linen Grain (patternId = 3)
  // Soft subtle micro-weave without harsh repeating zebra stripes!
  // =========================================================================
  for (let y = 0; y < TILE; y++) {
    const v = y / TILE;
    for (let x = 0; x < TILE; x++) {
      const u = x / TILE;
      const weaveU = Math.sin(u * 40 * Math.PI * 2) * 0.5 + 0.5;
      const weaveV = Math.sin(v * 40 * Math.PI * 2) * 0.5 + 0.5;
      const fineWeave = weaveU * 0.5 + weaveV * 0.5;
      const fold = tileFbm(u, v, 4, 3, 709);
      const stain = tileFbm(u, v, 8, 3, 761);
      const fuzz = tileNoise(u, v, 96, 811);

      const grime = clamp01((stain - 0.45) * 1.3);
      const lum = (0.86 + fineWeave * 0.09 + (fold - 0.5) * 0.12 + (fuzz - 0.5) * 0.05) * (1 - grime * 0.14);

      const oIdx = ((TILE + y) * ATLAS + x) * 4;
      albedoRoughness[oIdx] = toByte(lum * 1.01);
      albedoRoughness[oIdx + 1] = toByte(lum * 0.98);
      albedoRoughness[oIdx + 2] = toByte(lum * 0.93);
      albedoRoughness[oIdx + 3] = toByte(0.88 - fineWeave * 0.05);
      hBuf[y * TILE + x] = clamp01(0.45 + fineWeave * 0.26 + (fold - 0.5) * 0.20 + (fuzz - 0.5) * 0.08);
      aoBuf[y * TILE + x] = clamp01(0.82 + fineWeave * 0.12 + fold * 0.06);
    }
  }
  buildNormalAndAoFromHeight(hBuf, aoBuf, 1.35, normalAo, 0, TILE);

  // =========================================================================
  // TILE (1, 1): Smooth Organic Skin Pores / Marine Flesh (patternId = 0,4,6)
  // Soft, clean micro-variation so hands & sea creatures look natural, never muddy!
  // =========================================================================
  for (let y = 0; y < TILE; y++) {
    const v = y / TILE;
    for (let x = 0; x < TILE; x++) {
      const u = x / TILE;
      const macro = tileFbm(u, v, 4, 3, 907);
      const pores = tileFbm(u, v, 24, 3, 1013);
      const fine = tileNoise(u, v, 96, 1109);

      const lum = 0.93 + (macro - 0.5) * 0.10 + (pores - 0.5) * 0.06 + (fine - 0.5) * 0.03;

      const oIdx = ((TILE + y) * ATLAS + (TILE + x)) * 4;
      albedoRoughness[oIdx] = toByte(lum);
      albedoRoughness[oIdx + 1] = toByte(lum * 0.99);
      albedoRoughness[oIdx + 2] = toByte(lum * 0.98);
      albedoRoughness[oIdx + 3] = toByte(0.58 + (1 - pores) * 0.14);
      hBuf[y * TILE + x] = clamp01(0.48 + pores * 0.24 + macro * 0.14 + fine * 0.08);
      aoBuf[y * TILE + x] = clamp01(0.88 + 0.12 * pores);
    }
  }
  buildNormalAndAoFromHeight(hBuf, aoBuf, 0.85, normalAo, TILE, TILE);

  cachedAtlas = { size: ATLAS, albedoRoughness, normalAo };
  return cachedAtlas;
}
