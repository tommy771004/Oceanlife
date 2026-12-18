import type { MeshGeometry } from './engine/render-types';
import type { SkyLighting } from './ocean';
import { clamp } from './math';

export type LookDevPresetId = 'A' | 'B' | 'C' | 'D';
export type AuditRenderMode = 0 | 1 | 2; // 0 = PBR, 1 = Clay, 2 = Clay + Wireframe/Edge
export type AuditCameraId =
  | 'cam01_fp'
  | 'cam02_closeup'
  | 'cam03_three_quarter'
  | 'cam04_clay_wire';

export type AuditFocusTarget =
  | 'raft_knot'
  | 'raft_waterline'
  | 'lv2_canopy'
  | 'lv2_grill'
  | 'shark_bite'
  | 'tool_closeup';

export interface LookDevPresetState {
  id: LookDevPresetId;
  name: string;
  lighting: SkyLighting;
  stormIntensity: number;
  fogIntensity: number;
  acidIntensity: number;
  campfireIntensity: number;
  searchlightIntensity: number;
  altitude: number;
  cloudDensity: number;
  fogColorOverride?: [number, number, number];
}

function normalize3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

/**
 * Four standardized apocalyptic maritime Look-Dev lighting presets defined in real.md §五.
 * All color values are calibrated in linear physical space for AgX tone mapping.
 */
export function getLookDevPresetState(
  preset: LookDevPresetId,
  lightningFlash = 0,
): LookDevPresetState {
  const flash = clamp(lightningFlash, 0, 1);

  if (preset === 'A') {
    // Preset A — 末日烈日強海風 (Default verification baseline: 38° sun, ~5600K warm-white, crisp contrast)
    const elevRad = (38 * Math.PI) / 180;
    const azimRad = (32 * Math.PI) / 180;
    const sunDir = normalize3(
      Math.cos(elevRad) * Math.sin(azimRad),
      Math.sin(elevRad),
      -Math.cos(elevRad) * Math.cos(azimRad),
    );
    const skyZenith: [number, number, number] = [0.052, 0.145, 0.295];
    const skyHorizon: [number, number, number] = [0.35, 0.44, 0.52];
    return {
      id: 'A',
      name: '末日烈日強海風（5600K 基準）',
      lighting: {
        sunDir,
        sunColor: [2.65, 2.38, 1.98],
        skyZenith,
        skyHorizon,
        fogColor: [0.32, 0.41, 0.48],
        ambientColor: [0.15, 0.20, 0.26],
        dayFactor: 1.0,
        isNight: false,
      },
      stormIntensity: 0.14,
      fogIntensity: 0.0,
      acidIntensity: 0.0,
      campfireIntensity: 0.24,
      searchlightIntensity: 0.0,
      altitude: 0,
      cloudDensity: 0,
    };
  }

  if (preset === 'B') {
    // Preset B — 狂風暴雨／雷暴夜 (7200K cool storm dusk/night + lightning + 2200K campfire / 6000K searchlight)
    const sunDir = normalize3(-0.35, 0.52, -0.78);
    const skyZenith: [number, number, number] = [
      0.012 + flash * 0.46,
      0.022 + flash * 0.56,
      0.038 + flash * 0.72,
    ];
    const skyHorizon: [number, number, number] = [
      0.042 + flash * 0.52,
      0.064 + flash * 0.62,
      0.088 + flash * 0.78,
    ];
    return {
      id: 'B',
      name: '狂風暴雨／雷暴夜（7200K＋營火 2200K）',
      lighting: {
        sunDir,
        sunColor: [
          0.34 + flash * 1.85,
          0.46 + flash * 2.05,
          0.66 + flash * 2.35,
        ],
        skyZenith,
        skyHorizon,
        fogColor: skyHorizon,
        ambientColor: [
          0.048 + flash * 0.34,
          0.068 + flash * 0.40,
          0.095 + flash * 0.50,
        ],
        dayFactor: 0.12,
        isNight: true,
      },
      stormIntensity: 0.96,
      fogIntensity: 0.34,
      acidIntensity: 0.0,
      campfireIntensity: 2.15,
      searchlightIntensity: 2.4,
      altitude: 0,
      cloudDensity: 0,
    };
  }

  if (preset === 'C') {
    // Preset C — 末日酸雨濃霧 (Dark olive/yellow-green scattering atmosphere, 10-15m visibility)
    const sunDir = normalize3(0.28, 0.54, -0.79);
    const skyZenith: [number, number, number] = [0.062, 0.105, 0.048];
    const skyHorizon: [number, number, number] = [0.22, 0.30, 0.14];
    return {
      id: 'C',
      name: '末日酸雨濃霧（能見度 10-15m）',
      lighting: {
        sunDir,
        sunColor: [0.95, 1.18, 0.52],
        skyZenith,
        skyHorizon,
        fogColor: [0.21, 0.28, 0.13],
        ambientColor: [0.11, 0.15, 0.08],
        dayFactor: 0.55,
        isNight: false,
      },
      stormIntensity: 0.76,
      fogIntensity: 0.92,
      acidIntensity: 1.0,
      campfireIntensity: 1.15,
      searchlightIntensity: 1.8,
      altitude: 0,
      cloudDensity: 0,
      fogColorOverride: [0.21, 0.28, 0.13],
    };
  }

  // Preset D — 高空雲海破曉 (12° dawn golden rim light piercing multi-layer cloud sea)
  const elevRad = (12 * Math.PI) / 180;
  const azimRad = (48 * Math.PI) / 180;
  const sunDir = normalize3(
    Math.cos(elevRad) * Math.sin(azimRad),
    Math.sin(elevRad),
    -Math.cos(elevRad) * Math.cos(azimRad),
  );
  const skyZenith: [number, number, number] = [0.028, 0.082, 0.22];
  const skyHorizon: [number, number, number] = [0.64, 0.38, 0.20];
  return {
    id: 'D',
    name: '高空雲海破曉（12° 破曉斜射）',
    lighting: {
      sunDir,
      sunColor: [2.75, 1.55, 0.76],
      skyZenith,
      skyHorizon,
      fogColor: [0.42, 0.38, 0.36],
      ambientColor: [0.14, 0.19, 0.28],
      dayFactor: 0.72,
      isNight: false,
    },
    stormIntensity: 0.0,
    fogIntensity: 0.0,
    acidIntensity: 0.0,
    campfireIntensity: 0.0,
    searchlightIntensity: 0.0,
    altitude: 135,
    cloudDensity: 0.08,
  };
}

export interface MeshInspectionReport {
  meshId: string;
  vertexCount: number;
  triangleCount: number;
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
    width: number;
    height: number;
    length: number;
  };
  invalidNormals: number;
  invalidPositions: number;
  degenerateTriangles: number;
}

/**
 * Read-only mesh geometry inspector mirroring real.md §三 Step 2 (Read-only Inspection Script).
 * Verifies metric bounding boxes, triangle budgets, finite vertices, and valid unit normals.
 */
export function inspectMeshGeometry(
  meshId: string,
  geom: MeshGeometry,
): MeshInspectionReport {
  const v = geom.vertices;
  const idx = geom.indices;
  const stride = 12;
  const vertexCount = Math.floor(v.length / stride);
  const triangleCount = Math.floor(idx.length / 3);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let invalidNormals = 0;
  let invalidPositions = 0;

  for (let i = 0; i < vertexCount; i++) {
    const o = i * stride;
    const x = v[o];
    const y = v[o + 1];
    const z = v[o + 2];
    const nx = v[o + 3];
    const ny = v[o + 4];
    const nz = v[o + 5];

    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      invalidPositions++;
    } else {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }

    const nLen = Math.hypot(nx, ny, nz);
    if (!Number.isFinite(nLen) || nLen < 0.5 || nLen > 1.5) {
      invalidNormals++;
    }
  }

  let degenerateTriangles = 0;
  for (let t = 0; t < triangleCount; t++) {
    const i0 = idx[t * 3] * stride;
    const i1 = idx[t * 3 + 1] * stride;
    const i2 = idx[t * 3 + 2] * stride;
    const ax = v[i1] - v[i0];
    const ay = v[i1 + 1] - v[i0 + 1];
    const az = v[i1 + 2] - v[i0 + 2];
    const bx = v[i2] - v[i0];
    const by = v[i2 + 1] - v[i0 + 1];
    const bz = v[i2 + 2] - v[i0 + 2];
    const cx = ay * bz - az * by;
    const cy = az * bx - ax * bz;
    const cz = ax * by - ay * bx;
    if (cx * cx + cy * cy + cz * cz < 1e-12) {
      degenerateTriangles++;
    }
  }

  if (vertexCount === 0) {
    minX = maxX = minY = maxY = minZ = maxZ = 0;
  }

  return {
    meshId,
    vertexCount,
    triangleCount,
    bounds: {
      minX,
      maxX,
      minY,
      maxY,
      minZ,
      maxZ,
      width: Number((maxX - minX).toFixed(3)),
      height: Number((maxY - minY).toFixed(3)),
      length: Number((maxZ - minZ).toFixed(3)),
    },
    invalidNormals,
    invalidPositions,
    degenerateTriangles,
  };
}

export interface Stage1BudgetCheck {
  asset: string;
  meshIds: string[];
  triangleCount: number;
  budgetMax: number;
  passed: boolean;
  boundsSummary: string;
  invalidNormals: number;
  invalidPositions: number;
}

export const STAGE1_TRIANGLE_BUDGETS = {
  raftLv1: 8000,
  raftLv2: 8000,
  toolHook: 2500,
  toolSpear: 2500,
  toolHammer: 2500,
  mutantShark: 6000,
  debrisEach: 1500,
} as const;

export interface Stage1AuditReport {
  allPassed: boolean;
  checks: Stage1BudgetCheck[];
}

/**
 * Validates every Stage 1 asset against real.md §六.2 mobile WebGL polygon budgets
 * and geometry integrity criteria.
 */
export function auditStage1Budgets(
  meshes: Record<string, MeshGeometry>,
): Stage1AuditReport {
  const evalGroup = (
    asset: string,
    meshIds: string[],
    budgetMax: number,
  ): Stage1BudgetCheck => {
    let totalTris = 0;
    let invalidNormals = 0;
    let invalidPositions = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const id of meshIds) {
      const geom = meshes[id];
      if (!geom) continue;
      const rep = inspectMeshGeometry(id, geom);
      totalTris += rep.triangleCount;
      invalidNormals += rep.invalidNormals;
      invalidPositions += rep.invalidPositions;
      minX = Math.min(minX, rep.bounds.minX);
      maxX = Math.max(maxX, rep.bounds.maxX);
      minY = Math.min(minY, rep.bounds.minY);
      maxY = Math.max(maxY, rep.bounds.maxY);
      minZ = Math.min(minZ, rep.bounds.minZ);
      maxZ = Math.max(maxZ, rep.bounds.maxZ);
    }

    const w = Number.isFinite(minX) ? (maxX - minX).toFixed(2) : '0.00';
    const l = Number.isFinite(minZ) ? (maxZ - minZ).toFixed(2) : '0.00';
    const h = Number.isFinite(minY) ? (maxY - minY).toFixed(2) : '0.00';
    const passed =
      totalTris > 0 &&
      totalTris <= budgetMax &&
      invalidNormals === 0 &&
      invalidPositions === 0;

    return {
      asset,
      meshIds,
      triangleCount: totalTris,
      budgetMax,
      passed,
      boundsSummary: `${w}m × ${l}m × ${h}m`,
      invalidNormals,
      invalidPositions,
    };
  };

  const checks: Stage1BudgetCheck[] = [
    evalGroup('Lv.1 破舊木筏', ['raft_lv1'], STAGE1_TRIANGLE_BUDGETS.raftLv1),
    evalGroup('Lv.2 加固木筏', ['raft_lv2'], STAGE1_TRIANGLE_BUDGETS.raftLv2),
    evalGroup('第一人稱鉤爪', ['tool_hook'], STAGE1_TRIANGLE_BUDGETS.toolHook),
    evalGroup('第一人稱木矛', ['tool_spear'], STAGE1_TRIANGLE_BUDGETS.toolSpear),
    evalGroup('第一人稱維修錘', ['tool_hammer'], STAGE1_TRIANGLE_BUDGETS.toolHammer),
    evalGroup(
      '變異巨鯊（軀幹＋尾鰭＋下顎）',
      ['shark_body', 'shark_tail', 'shark_jaw'],
      STAGE1_TRIANGLE_BUDGETS.mutantShark,
    ),
    evalGroup('漂流物：木板', ['debris_wood'], STAGE1_TRIANGLE_BUDGETS.debrisEach),
    evalGroup('漂流物：塑膠瓶', ['debris_plastic'], STAGE1_TRIANGLE_BUDGETS.debrisEach),
    evalGroup('漂流物：麻繩', ['debris_rope'], STAGE1_TRIANGLE_BUDGETS.debrisEach),
    evalGroup('漂流物：木箱', ['debris_crate'], STAGE1_TRIANGLE_BUDGETS.debrisEach),
    evalGroup('漂流物：海魚', ['debris_fish'], STAGE1_TRIANGLE_BUDGETS.debrisEach),
  ];

  return {
    allPassed: checks.every((c) => c.passed),
    checks,
  };
}
