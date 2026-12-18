import test from 'node:test';
import assert from 'node:assert/strict';
import { computeRaftBuoyancy, computeSkyLighting, sampleOcean } from './ocean';
import {
  applyDamageWithShield,
  CLOUD_LAYER_TOP,
  computeCloudDensity,
  createInitialInventory,
  createInitialProgress,
  createInitialStats,
  deserializeSaveCode,
  evaluateTsunamiImpact,
  executeCraftRecipe,
  getSeaZoneForDistance,
  isToolUnlocked,
  repairRaftHull,
  serializeSaveCode,
  stepSurvivalTick,
  stepVesselAltitude,
  stepVesselNavigation,
  TSUNAMI_SAFE_ALTITUDE,
  VESSEL_SPECS,
} from './survival';

test('Gerstner ocean amplifies wave height during storm and computes unit normals', () => {
  let maxCalm = 0;
  let maxStorm = 0;
  for (let i = 0; i < 40; i++) {
    const calm = sampleOcean(i * 1.7, i * 0.9, 12.5, 0);
    const storm = sampleOcean(i * 1.7, i * 0.9, 12.5, 1);
    maxCalm = Math.max(maxCalm, Math.abs(calm.height));
    maxStorm = Math.max(maxStorm, Math.abs(storm.height));
    const nLen = Math.hypot(storm.normalX, storm.normalY, storm.normalZ);
    assert.ok(Math.abs(nLen - 1) < 1e-4, 'ocean normal must be unit length');
  }
  assert.ok(maxStorm > maxCalm * 1.8, 'storm waves must be significantly taller than calm waves');
});

test('Vessel hydrodynamic stability scales smoothly from Lv.1 Raft to Lv.10 Sky-Carrier', () => {
  const lv1 = computeRaftBuoyancy(0, 0, 0, 5.2, 0.7, 1, 100);
  const lv6 = computeRaftBuoyancy(0, 0, 0, 5.2, 0.7, 6, 520);
  const lv10 = computeRaftBuoyancy(0, 0, 0, 5.2, 0.7, 10, 1400);
  assert.ok(lv10.waveSlopeSpeed < lv6.waveSlopeSpeed, 'Lv.10 Sky-Carrier must be steadier than Lv.6 Corvette');
  assert.ok(lv6.waveSlopeSpeed < lv1.waveSlopeSpeed, 'Lv.6 Corvette must be steadier than Lv.1 Raft');
});

test('Sky lighting transitions cleanly between noon, sunset, night, acid rain, and stratosphere', () => {
  const noon = computeSkyLighting(12, 0, 0, 0, 0);
  const night = computeSkyLighting(23.5, 0, 0, 0, 0);
  const acid = computeSkyLighting(12, 0.85, 0, 0, 1.0);
  const strato = computeSkyLighting(12, 1.0, 0, 140, 0);
  assert.equal(noon.isNight, false);
  assert.equal(night.isNight, true);
  assert.ok(acid.skyHorizon[1] > acid.skyHorizon[2], 'acid rain horizon should lean toxic green');
  assert.ok(strato.skyZenith[2] > strato.skyZenith[0] * 2.5, 'stratosphere sky zenith should be deep cobalt blue');
});

test('Full Lv.1 -> Lv.10 sequential vessel evolution unlocks weapons, shields, greenhouse, and flight', () => {
  const inv = createInitialInventory();
  inv.wood = 80;
  inv.plastic = 50;
  inv.rope = 40;
  inv.cloth = 30;
  inv.scrapSteel = 120;
  inv.copperWire = 60;
  inv.gear = 40;
  inv.rubber = 20;
  inv.fuel = 40;
  inv.gunpowder = 30;
  inv.titanium = 80;
  inv.circuitBoard = 50;
  inv.optics = 30;
  inv.blueprintT3 = 4;
  inv.antigravCore = 10;
  inv.fusionCell = 10;
  inv.carrierBlueprint = 4;

  const stats = createInitialStats(1);
  const prog = createInitialProgress();

  assert.equal(isToolUnlocked('railgun', 6), false);
  assert.equal(executeCraftRecipe('upgrade_lv10', inv, stats, prog).ok, false, 'cannot skip levels');

  const ids = [
    'upgrade_lv2',
    'upgrade_lv3',
    'upgrade_lv4',
    'upgrade_lv5',
    'upgrade_lv6',
    'upgrade_lv7',
    'upgrade_lv8',
    'upgrade_lv9',
    'upgrade_lv10',
  ] as const;

  for (let i = 0; i < ids.length; i++) {
    const res = executeCraftRecipe(ids[i], inv, stats, prog);
    assert.equal(res.ok, true, `${ids[i]} should succeed`);
    assert.equal(prog.raftLevel, i + 2);
  }

  assert.equal(isToolUnlocked('railgun', 10), true);
  assert.equal(stats.maxHull, VESSEL_SPECS[10].maxHull);
  assert.equal(stats.maxShield, 500);
  assert.equal(VESSEL_SPECS[10].maxAltitude, 165);
  assert.equal(VESSEL_SPECS[8].hasGreenhouse, true);
  assert.equal(VESSEL_SPECS[8].hasReconDrone, true);
  assert.equal(VESSEL_SPECS[7].hasAutoTurret, true);
});

test('Lv.9 hover and Lv.10 Sky-Carrier vertical takeoff pierce clouds and dodge 100m Super Tsunami', () => {
  // Lv.9 caps at 28m low-altitude hover
  let alt9 = 0;
  for (let i = 0; i < 60; i++) {
    const step = stepVesselAltitude(0.1, 9, alt9, 150, 0);
    alt9 = step.altitude;
  }
  assert.equal(Math.round(alt9), 28, 'Lv.9 hover cruiser caps at 28m');

  // Lv.10 ascends cleanly from 0m through cloud layer (~88m) to 140m stratosphere!
  let alt10 = 0;
  let peakCloud = 0;
  for (let i = 0; i < 80; i++) {
    const step = stepVesselAltitude(0.1, 10, alt10, 140, 0);
    alt10 = step.altitude;
    peakCloud = Math.max(peakCloud, step.cloudDensity);
  }
  assert.ok(peakCloud > 0.95, 'vertical ascent must pass through dense volumetric cloud ceiling');
  assert.ok(alt10 >= CLOUD_LAYER_TOP + 20, 'Lv.10 Sky-Carrier must climb well above cloud layer');
  assert.equal(computeCloudDensity(145), 0, 'above-clouds stratosphere must be crystal clear');

  // Tsunami avoidance test
  const surfaceStats = createInitialStats(10);
  const surfaceHit = evaluateTsunamiImpact(10, surfaceStats);
  assert.equal(surfaceHit.dodged, false);
  assert.ok(surfaceHit.shieldAbsorbed + surfaceHit.hullDamage > 200, 'surface ship takes massive tsunami impact');

  const highStats = createInitialStats(10);
  const highAvoid = evaluateTsunamiImpact(TSUNAMI_SAFE_ALTITUDE + 25, highStats);
  assert.equal(highAvoid.dodged, true);
  assert.equal(highAvoid.hullDamage, 0);
  assert.equal(highAvoid.shieldAbsorbed, 0);
});

test('Energy Shield absorbs damage first, Greenhouse harvests food/water, and Acid Rain spares high altitude', () => {
  const stats = createInitialStats(8);
  const hit1 = applyDamageWithShield(stats, 120);
  assert.equal(hit1.shieldAbsorbed, 120);
  assert.equal(hit1.hullDamage, 0);
  assert.equal(stats.shield, 60);

  const hit2 = applyDamageWithShield(stats, 100);
  assert.equal(hit2.shieldAbsorbed, 60);
  assert.equal(hit2.hullDamage, 40);
  assert.equal(hit2.shieldBroken, true);

  // Acid rain on surface Lv.1 raft corrodes hull
  const inv1 = createInitialInventory();
  const s1 = createInitialStats(1);
  const p1 = createInitialProgress();
  p1.weatherPhase = 'acid_rain';
  p1.weatherTimer = 30;
  const tick1 = stepSurvivalTick(4, s1, inv1, p1, false, 0, false);
  assert.equal(tick1.acidCorroding, true);
  assert.ok(s1.hull < s1.maxHull);

  // Above clouds Lv.10 Sky-Carrier is immune to acid rain AND greenhouse harvests food+water
  const inv10 = createInitialInventory();
  const s10 = createInitialStats(10);
  const p10 = createInitialProgress();
  p10.raftLevel = 10;
  p10.altitude = 135;
  p10.weatherPhase = 'acid_rain';
  p10.weatherTimer = 30;
  const startFish = inv10.cookedFish;
  let harvested = false;
  for (let i = 0; i < 30; i++) {
    const r = stepSurvivalTick(1.0, s10, inv10, p10, false, 0, true);
    assert.equal(r.acidCorroding, false);
    if (r.harvestedGreenhouse) harvested = true;
  }
  assert.equal(harvested, true, 'Lv.8+ Hydroponic Greenhouse must passively harvest food & water');
  assert.ok(inv10.cookedFish > startFish);
  assert.equal(s10.hull, s10.maxHull);
});

test('Vessel navigation, sea zones, titanium repair, and ARK3 save code round-trip work', () => {
  const inv = createInitialInventory();
  inv.titanium = 3;
  inv.antigravCore = 2;
  inv.carrierBlueprint = 1;
  inv.railCells = 18;
  const stats = createInitialStats(10);
  stats.hull = 1100;
  const rep = repairRaftHull(inv, stats, 10);
  assert.equal(rep.ok, true);
  assert.equal(rep.repairedAmount, 140);

  // Airborne Sky-Carrier ignores octopus trap & barnacle drag
  const nav = stepVesselNavigation(0.5, 10, 1, 0.2, 0, 0, inv, 3, true, 120);
  assert.ok(nav.speed > 20, 'airborne Sky-Carrier flies freely above surface traps');
  assert.equal(getSeaZoneForDistance(10, 130), 'sky_frontier');
  assert.equal(getSeaZoneForDistance(320, 0), 'storm_abyss');

  const prog = createInitialProgress();
  prog.raftLevel = 10;
  prog.altitude = 132;
  prog.tsunamisDodged = 2;
  prog.leviathansDefeated = 1;
  const code = serializeSaveCode({
    version: 3,
    savedAt: 1700000000000,
    stats,
    inventory: inv,
    progress: prog,
    selectedTool: 'railgun',
  });
  assert.ok(code.startsWith('ARK3-'));
  const restored = deserializeSaveCode(code);
  assert.ok(restored);
  assert.equal(restored.progress.raftLevel, 10);
  assert.equal(restored.progress.altitude, 132);
  assert.equal(restored.inventory.antigravCore, 2);
  assert.equal(restored.inventory.railCells, 18);
  assert.equal(restored.selectedTool, 'railgun');
  assert.equal(deserializeSaveCode('BAD-CODE'), null);
});
