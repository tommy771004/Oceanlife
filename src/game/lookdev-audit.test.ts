import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildAllGameMeshes } from './engine/geometry';
import {
  auditStage1Budgets,
  getLookDevPresetState,
  inspectMeshGeometry,
  STAGE1_TRIANGLE_BUDGETS,
  type LookDevPresetId,
} from './lookdev-audit';

describe('Look-Dev Presets A–D (real.md §五)', () => {
  const presets: LookDevPresetId[] = ['A', 'B', 'C', 'D'];

  for (const id of presets) {
    it(`Preset ${id} yields valid unit sunDir and finite physical colors`, () => {
      const state = getLookDevPresetState(id, id === 'B' ? 0.5 : 0);
      assert.equal(state.id, id);
      const [sx, sy, sz] = state.lighting.sunDir;
      const len = Math.hypot(sx, sy, sz);
      assert.ok(Math.abs(len - 1) < 1e-4, `sunDir must be unit length, got ${len}`);
      for (const c of [
        ...state.lighting.sunColor,
        ...state.lighting.skyZenith,
        ...state.lighting.skyHorizon,
        ...state.lighting.fogColor,
        ...state.lighting.ambientColor,
      ]) {
        assert.ok(Number.isFinite(c) && c >= 0, `invalid color component ${c}`);
      }
    });
  }

  it('Preset A uses ~38° sun elevation baseline and calm daylight storm intensity', () => {
    const a = getLookDevPresetState('A');
    const elevDeg = (Math.asin(a.lighting.sunDir[1]) * 180) / Math.PI;
    assert.ok(Math.abs(elevDeg - 38) < 0.5, `expected ~38° elevation, got ${elevDeg}`);
    assert.equal(a.lighting.isNight, false);
    assert.ok(a.stormIntensity < 0.25);
  });

  it('Preset B sets storm night with 2200K campfire and responds to lightning flash', () => {
    const b0 = getLookDevPresetState('B', 0);
    const b1 = getLookDevPresetState('B', 1);
    assert.equal(b0.lighting.isNight, true);
    assert.ok(b0.stormIntensity >= 0.9);
    assert.ok(b0.campfireIntensity > 1.0);
    assert.ok(b1.lighting.sunColor[2] > b0.lighting.sunColor[2] + 1.5);
  });

  it('Preset C sets acid rain + dense marine fog', () => {
    const c = getLookDevPresetState('C');
    assert.ok(c.acidIntensity >= 0.8);
    assert.ok(c.fogIntensity >= 0.7);
  });

  it('Preset D sets above-clouds dawn rim light (altitude >= 100m, ~12° sun)', () => {
    const d = getLookDevPresetState('D');
    const elevDeg = (Math.asin(d.lighting.sunDir[1]) * 180) / Math.PI;
    assert.ok(Math.abs(elevDeg - 12) < 0.5, `expected ~12° elevation, got ${elevDeg}`);
    assert.ok(d.altitude >= 100);
    assert.ok(d.cloudDensity > 0);
  });
});

describe('Stage 1 Geometry Audit & Triangle Budgets (real.md §六.2)', () => {
  const meshes = buildAllGameMeshes();
  const report = auditStage1Budgets(meshes);

  it('every Stage 1 mesh passes triangle budget, valid normals, and finite positions', () => {
    for (const check of report.checks) {
      assert.equal(
        check.passed,
        true,
        `${check.asset} failed audit: ${check.triangleCount}/${check.budgetMax} tris, invalidNormals=${check.invalidNormals}, invalidPositions=${check.invalidPositions}`,
      );
      assert.ok(check.triangleCount > 100, `${check.asset} unexpectedly empty (${check.triangleCount} tris)`);
    }
    assert.equal(report.allPassed, true);
  });

  it('Lv.1 and Lv.2 rafts satisfy realistic human-scale metric dimensions', () => {
    const lv1 = inspectMeshGeometry('raft_lv1', meshes['raft_lv1']);
    const lv2 = inspectMeshGeometry('raft_lv2', meshes['raft_lv2']);
    assert.ok(lv1.bounds.width >= 3.2 && lv1.bounds.width <= 4.2, `Lv.1 width out of range: ${lv1.bounds.width}`);
    assert.ok(lv1.bounds.length >= 2.8 && lv1.bounds.length <= 3.8, `Lv.1 length out of range: ${lv1.bounds.length}`);
    assert.ok(lv2.bounds.width >= 4.4 && lv2.bounds.width <= 5.4, `Lv.2 width out of range: ${lv2.bounds.width}`);
    assert.ok(lv2.bounds.height >= 2.6 && lv2.bounds.height <= 3.6, `Lv.2 height out of range: ${lv2.bounds.height}`);
    assert.ok(lv1.triangleCount <= STAGE1_TRIANGLE_BUDGETS.raftLv1);
    assert.ok(lv2.triangleCount <= STAGE1_TRIANGLE_BUDGETS.raftLv2);
  });

  it('Mutant shark combined assembly stays under 6,000 triangles and spans ~3.5m+ body', () => {
    const body = inspectMeshGeometry('shark_body', meshes['shark_body']);
    const tail = inspectMeshGeometry('shark_tail', meshes['shark_tail']);
    const jaw = inspectMeshGeometry('shark_jaw', meshes['shark_jaw']);
    const total = body.triangleCount + tail.triangleCount + jaw.triangleCount;
    assert.ok(total <= STAGE1_TRIANGLE_BUDGETS.mutantShark, `Shark total ${total} exceeds 6000`);
    assert.ok(body.bounds.length >= 3.5, `Shark body too short: ${body.bounds.length}`);
  });
});
