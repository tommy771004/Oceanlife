import { clamp, lerp } from './math';
import { VESSEL_SPECS, type VesselLevel } from './survival';

export interface GerstnerWaveSpec {
  dirX: number;
  dirZ: number;
  steepness: number;
  wavelength: number;
  speed: number;
  amplitude: number;
}

/**
 * 4 synchronized primary Gerstner wave layers.
 * Exact same coefficients are uploaded to the WGSL & WebGL2 ocean shaders
 * so CPU raft/debris buoyancy matches rendered waves 1-to-1!
 */
export const GERSTNER_WAVES: readonly GerstnerWaveSpec[] = [
  { dirX: 0.86, dirZ: 0.51, steepness: 0.28, wavelength: 26.0, speed: 1.05, amplitude: 0.42 },
  { dirX: -0.42, dirZ: 0.91, steepness: 0.24, wavelength: 15.5, speed: 1.25, amplitude: 0.26 },
  { dirX: 0.28, dirZ: -0.96, steepness: 0.20, wavelength: 9.2, speed: 1.48, amplitude: 0.14 },
  { dirX: -0.93, dirZ: -0.36, steepness: 0.16, wavelength: 5.4, speed: 1.75, amplitude: 0.08 },
];

export interface OceanSample {
  height: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  foam: number;
}

export interface RaftBuoyancyState {
  heaveY: number;
  pitchX: number;
  rollZ: number;
  submergeFactor: number;
  waveSlopeSpeed: number;
}

/**
 * Evaluates multi-layer Gerstner ocean height, surface normal, and whitecap foam
 * at world position (x, z) and time t.
 * stormIntensity in [0, 1] scales amplitude up to 2.25x and wave speed up to 1.35x.
 */
export function sampleOcean(
  x: number,
  z: number,
  time: number,
  stormIntensity: number,
): OceanSample {
  const ampScale = lerp(1.0, 2.25, clamp(stormIntensity, 0, 1));
  const speedScale = lerp(1.0, 1.35, clamp(stormIntensity, 0, 1));

  let y = 0;
  let dYdX = 0;
  let dYdZ = 0;
  let crestAccum = 0;

  for (const w of GERSTNER_WAVES) {
    const k = (Math.PI * 2) / w.wavelength;
    const c = Math.sqrt(9.81 / k) * w.speed * speedScale;
    const phase = k * (w.dirX * x + w.dirZ * z) - c * time * 0.35;
    const a = w.amplitude * ampScale;

    const s = Math.sin(phase);
    const cs = Math.cos(phase);

    // Sharp wave crests (Gerstner-like vertical profile)
    y += a * (s + 0.18 * w.steepness * cs * cs);
    const slopeFactor = a * k * (cs - 0.36 * w.steepness * s * cs);
    dYdX += slopeFactor * w.dirX;
    dYdZ += slopeFactor * w.dirZ;
    crestAccum += Math.max(0, s) * w.steepness;
  }

  const nx = -dYdX;
  const ny = 1.0;
  const nz = -dYdZ;
  const invLen = 1.0 / Math.hypot(nx, ny, nz);

  const foam = clamp((crestAccum - 0.42) * 1.8 + stormIntensity * 0.22, 0, 1);

  return {
    height: y,
    normalX: nx * invLen,
    normalY: ny * invLen,
    normalZ: nz * invLen,
    foam,
  };
}

/**
 * Computes 4-corner hull buoyancy for realistic heave, pitch, and roll across Lv.1–Lv.6 vessels.
 * Higher vessel tiers have wider beams and stronger hydrodynamic damping for noticeable seaworthiness.
 */
export function computeRaftBuoyancy(
  raftX: number,
  raftZ: number,
  raftYaw: number,
  time: number,
  stormIntensity: number,
  raftLevel: VesselLevel,
  hullIntegrity: number,
  impactPitchImpulse = 0,
  impactRollImpulse = 0,
): RaftBuoyancyState {
  const spec = VESSEL_SPECS[raftLevel];
  const halfSpan = spec.halfSpan;
  const stabilityDamp = spec.stabilityDamp;
  const cosY = Math.cos(raftYaw);
  const sinY = Math.sin(raftYaw);

  const sampleCorner = (lx: number, lz: number): number => {
    const wx = raftX + lx * cosY + lz * sinY;
    const wz = raftZ - lx * sinY + lz * cosY;
    return sampleOcean(wx, wz, time, stormIntensity).height;
  };

  const hFL = sampleCorner(-halfSpan, -halfSpan);
  const hFR = sampleCorner(halfSpan, -halfSpan);
  const hBL = sampleCorner(-halfSpan, halfSpan);
  const hBR = sampleCorner(halfSpan, halfSpan);
  const hC = sampleOcean(raftX, raftZ, time, stormIntensity).height;

  const avgHeight = (hFL + hFR + hBL + hBR + hC * 2) / 6;

  const damageRatio = 1 - clamp(hullIntegrity / spec.maxHull, 0, 1);
  const draftOffset = spec.draftBase - damageRatio * 0.24;

  const frontAvg = (hFL + hFR) * 0.5;
  const backAvg = (hBL + hBR) * 0.5;
  const leftAvg = (hFL + hBL) * 0.5;
  const rightAvg = (hFR + hBR) * 0.5;

  const rawPitch = Math.atan2(frontAvg - backAvg, halfSpan * 2) * stabilityDamp;
  const rawRoll = Math.atan2(leftAvg - rightAvg, halfSpan * 2) * stabilityDamp;

  const damageListRoll = damageRatio > 0.35 ? (damageRatio - 0.35) * 0.16 : 0;

  const pitchX = clamp(rawPitch + impactPitchImpulse, -0.34, 0.34);
  const rollZ = clamp(rawRoll + damageListRoll + impactRollImpulse, -0.34, 0.34);
  const waveSlopeSpeed = Math.abs(rawPitch) + Math.abs(rawRoll);

  return {
    heaveY: avgHeight + draftOffset,
    pitchX,
    rollZ,
    submergeFactor: clamp(damageRatio * 0.8 + stormIntensity * 0.25, 0, 1),
    waveSlopeSpeed,
  };
}

export interface SkyLighting {
  sunDir: [number, number, number];
  sunColor: [number, number, number];
  skyZenith: [number, number, number];
  skyHorizon: [number, number, number];
  fogColor: [number, number, number];
  ambientColor: [number, number, number];
  dayFactor: number; // 0 = night, 1 = noon
  isNight: boolean;
}

/**
 * Computes physically pleasing 24-hour day/night and storm sky lighting.
 * timeOfDay is in [0, 24) hours (e.g., 8.5 = bright morning, 18.0 = golden sunset, 23.0 = moonlit night).
 */
export function computeSkyLighting(
  timeOfDay: number,
  stormIntensity: number,
  lightningFlash: number,
  altitude = 0,
  acidIntensity = 0,
): SkyLighting {
  const hour = ((timeOfDay % 24) + 24) % 24;
  // Sun angle: 6:00 sunrise (0), 12:00 zenith (PI/2), 18:00 sunset (PI)
  const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
  const sunElev = Math.sin(sunAngle);
  const sunHoriz = Math.cos(sunAngle);

  const dayFactor = clamp((sunElev + 0.15) / 0.65, 0, 1);
  const sunsetFactor = clamp(1 - Math.abs(sunElev) * 4.2, 0, 1);
  const highAltFactor = clamp((altitude - 85) / 55, 0, 1);
  const storm = clamp(stormIntensity, 0, 1) * (1 - highAltFactor * 0.92);
  const acid = clamp(acidIntensity, 0, 1) * (1 - highAltFactor);

  // Use moon direction when sun is below horizon so night still has cool specular highlights
  const isNight = sunElev < -0.05;
  const lightElev = isNight ? Math.max(0.28, -sunElev * 0.85) : Math.max(0.14, sunElev);
  const lightX = (isNight ? -sunHoriz : sunHoriz) * Math.cos(lightElev);
  const lightY = Math.sin(lightElev);
  const lightZ = -0.45 * Math.cos(lightElev);
  const invLen = 1 / Math.hypot(lightX, lightY, lightZ);

  const mix3 = (
    a: [number, number, number],
    b: [number, number, number],
    t: number,
  ): [number, number, number] => [
    lerp(a[0], b[0], t),
    lerp(a[1], b[1], t),
    lerp(a[2], b[2], t),
  ];

  // Physically calibrated LINEAR-SPACE moody maritime overcast + golden sun-break palette
  const nightZenith: [number, number, number] = [0.008, 0.018, 0.040];
  const dayZenith: [number, number, number] = [0.055, 0.088, 0.118];
  const sunsetZenith: [number, number, number] = [0.058, 0.072, 0.112];

  const nightHorizon: [number, number, number] = [0.020, 0.040, 0.068];
  const dayHorizon: [number, number, number] = [0.24, 0.285, 0.30];
  const sunsetHorizon: [number, number, number] = [0.68, 0.32, 0.13];

  let skyZenith = mix3(nightZenith, dayZenith, dayFactor);
  skyZenith = mix3(skyZenith, sunsetZenith, sunsetFactor * 0.78);

  let skyHorizon = mix3(nightHorizon, dayHorizon, dayFactor);
  skyHorizon = mix3(skyHorizon, sunsetHorizon, sunsetFactor * 0.88);

  // Heavy thunderhead storm desaturation & moody dark slate-teal contrast
  const stormZenith: [number, number, number] = [0.022, 0.036, 0.048];
  const stormHorizon: [number, number, number] = [0.095, 0.128, 0.148];
  skyZenith = mix3(skyZenith, stormZenith, storm * 0.88);
  skyHorizon = mix3(skyHorizon, stormHorizon, storm * 0.84);

  // Toxic Acid Rain chartreuse-olive atmospheric tint
  if (acid > 0.001) {
    skyZenith = mix3(skyZenith, [0.055, 0.11, 0.042], acid * 0.84);
    skyHorizon = mix3(skyHorizon, [0.22, 0.34, 0.11], acid * 0.86);
  }

  // Stratosphere deep cobalt zenith + silver-warm dramatic cloud-sea horizon above 95m
  if (highAltFactor > 0.001) {
    const stratoZenith: [number, number, number] = isNight ? [0.006, 0.014, 0.045] : [0.022, 0.078, 0.26];
    const stratoHorizon: [number, number, number] = isNight ? [0.048, 0.078, 0.13] : [0.34, 0.39, 0.44];
    skyZenith = mix3(skyZenith, stratoZenith, highAltFactor * 0.88);
    skyHorizon = mix3(skyHorizon, stratoHorizon, highAltFactor * 0.78);
  }

  // Sun / Moon directional color (rich warm golden sun-break piercing clouds)
  const nightSun: [number, number, number] = [0.28, 0.42, 0.65];
  const daySun: [number, number, number] = [2.15, 1.72, 1.24];
  const sunsetSun: [number, number, number] = [2.45, 1.05, 0.42];
  let sunColor = mix3(nightSun, daySun, dayFactor);
  sunColor = mix3(sunColor, sunsetSun, sunsetFactor * 0.85);
  sunColor = mix3(sunColor, [0.78, 0.84, 0.90], storm * 0.66);
  if (acid > 0.001) {
    sunColor = mix3(sunColor, [0.95, 1.22, 0.48], acid * 0.65);
  }
  if (highAltFactor > 0.001 && !isNight) {
    sunColor = mix3(sunColor, [2.25, 1.92, 1.48], highAltFactor * 0.68);
  }

  // Lightning flash spike
  const flash = clamp(lightningFlash, 0, 1);
  if (flash > 0.001) {
    skyZenith = [
      skyZenith[0] + flash * 0.52,
      skyZenith[1] + flash * 0.60,
      skyZenith[2] + flash * 0.72,
    ];
    skyHorizon = [
      skyHorizon[0] + flash * 0.60,
      skyHorizon[1] + flash * 0.68,
      skyHorizon[2] + flash * 0.78,
    ];
    sunColor = [
      sunColor[0] + flash * 1.65,
      sunColor[1] + flash * 1.80,
      sunColor[2] + flash * 2.10,
    ];
  }

  const ambientColor: [number, number, number] = [
    lerp(0.045, 0.14, dayFactor) * lerp(1, 0.56, storm) + highAltFactor * 0.05 + flash * 0.36,
    lerp(0.068, 0.17, dayFactor) * lerp(1, 0.62, storm) + highAltFactor * 0.06 + acid * 0.05 + flash * 0.40,
    lerp(0.095, 0.19, dayFactor) * lerp(1, 0.68, storm) + highAltFactor * 0.08 + flash * 0.48,
  ];

  return {
    sunDir: [lightX * invLen, lightY * invLen, lightZ * invLen],
    sunColor,
    skyZenith,
    skyHorizon,
    fogColor: skyHorizon,
    ambientColor,
    dayFactor,
    isNight,
  };
}
