import { clamp } from './math';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';
export type VesselLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export type ToolId =
  | 'hook'
  | 'spear'
  | 'hammer'
  | 'crossbow'
  | 'harpoon'
  | 'autocannon'
  | 'railgun';
export type QualityLevel = 'low' | 'medium' | 'high';
export type LayoutMode = 'landscape' | 'portrait';
export type WeatherPhase =
  | 'clear'
  | 'overcast'
  | 'storm'
  | 'thunderstorm'
  | 'waterspout'
  | 'fog'
  | 'acid_rain'
  | 'tsunami';
export type SharkState = 'hidden' | 'circle' | 'telegraph' | 'bite' | 'retreat' | 'ko';
export type SeaZone = 'shallows' | 'sunken_city' | 'storm_abyss' | 'sky_frontier';

export const CLOUD_LAYER_BOTTOM = 68;
export const CLOUD_LAYER_TOP = 108;
export const TSUNAMI_SAFE_ALTITUDE = 78;

export interface VesselSpec {
  level: VesselLevel;
  name: string;
  maxHull: number;
  maxShield: number;
  deckLimit: number;
  halfSpan: number;
  stabilityDamp: number;
  draftBase: number;
  maxSpeed: number; // world m/s
  turnRate: number; // rad/s
  canSail: boolean;
  hasMotor: boolean;
  hasAutoNet: boolean;
  hasSpikes: boolean;
  hasCabinShield: boolean;
  hasSearchlight: boolean;
  hasAutoTurret: boolean;
  hasGreenhouse: boolean;
  hasReconDrone: boolean;
  maxAltitude: number; // 0 = sea only, 28 = Lv.9 hover, 165 = Lv.10 sky-carrier
  climbRate: number; // m/s vertical ascent/descent speed
  radarRange: number; // 0..380m
  fuelBurnPerSec: number;
}

export const VESSEL_SPECS: Record<VesselLevel, VesselSpec> = {
  1: {
    level: 1,
    name: '破舊木筏',
    maxHull: 100,
    maxShield: 0,
    deckLimit: 1.28,
    halfSpan: 1.55,
    stabilityDamp: 0.88,
    draftBase: 0.28,
    maxSpeed: 0,
    turnRate: 0,
    canSail: false,
    hasMotor: false,
    hasAutoNet: false,
    hasSpikes: false,
    hasCabinShield: false,
    hasSearchlight: false,
    hasAutoTurret: false,
    hasGreenhouse: false,
    hasReconDrone: false,
    maxAltitude: 0,
    climbRate: 0,
    radarRange: 0,
    fuelBurnPerSec: 0,
  },
  2: {
    level: 2,
    name: '加固木筏',
    maxHull: 180,
    maxShield: 0,
    deckLimit: 1.98,
    halfSpan: 2.35,
    stabilityDamp: 0.58,
    draftBase: 0.34,
    maxSpeed: 2.2,
    turnRate: 0.52,
    canSail: false,
    hasMotor: false,
    hasAutoNet: false,
    hasSpikes: false,
    hasCabinShield: false,
    hasSearchlight: false,
    hasAutoTurret: false,
    hasGreenhouse: false,
    hasReconDrone: false,
    maxAltitude: 0,
    climbRate: 0,
    radarRange: 0,
    fuelBurnPerSec: 0,
  },
  3: {
    level: 3,
    name: '雙體救生艇',
    maxHull: 250,
    maxShield: 0,
    deckLimit: 2.35,
    halfSpan: 2.9,
    stabilityDamp: 0.44,
    draftBase: 0.40,
    maxSpeed: 6.2,
    turnRate: 0.72,
    canSail: true,
    hasMotor: false,
    hasAutoNet: true,
    hasSpikes: false,
    hasCabinShield: false,
    hasSearchlight: false,
    hasAutoTurret: false,
    hasGreenhouse: false,
    hasReconDrone: false,
    maxAltitude: 0,
    climbRate: 0,
    radarRange: 0,
    fuelBurnPerSec: 0,
  },
  4: {
    level: 4,
    name: '廢土機動艇',
    maxHull: 320,
    maxShield: 0,
    deckLimit: 2.55,
    halfSpan: 3.15,
    stabilityDamp: 0.38,
    draftBase: 0.44,
    maxSpeed: 10.5,
    turnRate: 0.95,
    canSail: true,
    hasMotor: true,
    hasAutoNet: true,
    hasSpikes: true,
    hasCabinShield: false,
    hasSearchlight: false,
    hasAutoTurret: false,
    hasGreenhouse: false,
    hasReconDrone: false,
    maxAltitude: 0,
    climbRate: 0,
    radarRange: 0,
    fuelBurnPerSec: 0.045,
  },
  5: {
    level: 5,
    name: '改裝鋼鐵漁船',
    maxHull: 410,
    maxShield: 0,
    deckLimit: 2.95,
    halfSpan: 3.7,
    stabilityDamp: 0.30,
    draftBase: 0.50,
    maxSpeed: 12.8,
    turnRate: 0.85,
    canSail: true,
    hasMotor: true,
    hasAutoNet: true,
    hasSpikes: true,
    hasCabinShield: true,
    hasSearchlight: true,
    hasAutoTurret: false,
    hasGreenhouse: false,
    hasReconDrone: false,
    maxAltitude: 0,
    climbRate: 0,
    radarRange: 125,
    fuelBurnPerSec: 0.055,
  },
  6: {
    level: 6,
    name: '裝甲巡邏艦',
    maxHull: 520,
    maxShield: 0,
    deckLimit: 3.45,
    halfSpan: 4.3,
    stabilityDamp: 0.22,
    draftBase: 0.56,
    maxSpeed: 16.5,
    turnRate: 0.98,
    canSail: true,
    hasMotor: true,
    hasAutoNet: true,
    hasSpikes: true,
    hasCabinShield: true,
    hasSearchlight: true,
    hasAutoTurret: false,
    hasGreenhouse: false,
    hasReconDrone: false,
    maxAltitude: 0,
    climbRate: 0,
    radarRange: 195,
    fuelBurnPerSec: 0.065,
  },
  7: {
    level: 7,
    name: '末日驅逐艦',
    maxHull: 680,
    maxShield: 0,
    deckLimit: 4.15,
    halfSpan: 5.2,
    stabilityDamp: 0.16,
    draftBase: 0.65,
    maxSpeed: 19.5,
    turnRate: 0.90,
    canSail: true,
    hasMotor: true,
    hasAutoNet: true,
    hasSpikes: true,
    hasCabinShield: true,
    hasSearchlight: true,
    hasAutoTurret: true,
    hasGreenhouse: false,
    hasReconDrone: false,
    maxAltitude: 0,
    climbRate: 0,
    radarRange: 235,
    fuelBurnPerSec: 0.055,
  },
  8: {
    level: 8,
    name: '鋼鐵要塞艦',
    maxHull: 860,
    maxShield: 180,
    deckLimit: 4.85,
    halfSpan: 6.1,
    stabilityDamp: 0.12,
    draftBase: 0.72,
    maxSpeed: 21.0,
    turnRate: 0.84,
    canSail: true,
    hasMotor: true,
    hasAutoNet: true,
    hasSpikes: true,
    hasCabinShield: true,
    hasSearchlight: true,
    hasAutoTurret: true,
    hasGreenhouse: true,
    hasReconDrone: true,
    maxAltitude: 0,
    climbRate: 0,
    radarRange: 295,
    fuelBurnPerSec: 0.045,
  },
  9: {
    level: 9,
    name: '反重力浮空巡洋艦',
    maxHull: 1050,
    maxShield: 300,
    deckLimit: 5.35,
    halfSpan: 6.7,
    stabilityDamp: 0.08,
    draftBase: 0.78,
    maxSpeed: 26.0,
    turnRate: 0.95,
    canSail: true,
    hasMotor: true,
    hasAutoNet: true,
    hasSpikes: true,
    hasCabinShield: true,
    hasSearchlight: true,
    hasAutoTurret: true,
    hasGreenhouse: true,
    hasReconDrone: true,
    maxAltitude: 28,
    climbRate: 13,
    radarRange: 340,
    fuelBurnPerSec: 0.032,
  },
  10: {
    level: 10,
    name: '空天母艦',
    maxHull: 1400,
    maxShield: 500,
    deckLimit: 6.4,
    halfSpan: 8.2,
    stabilityDamp: 0.05,
    draftBase: 0.88,
    maxSpeed: 32.0,
    turnRate: 0.92,
    canSail: true,
    hasMotor: true,
    hasAutoNet: true,
    hasSpikes: true,
    hasCabinShield: true,
    hasSearchlight: true,
    hasAutoTurret: true,
    hasGreenhouse: true,
    hasReconDrone: true,
    maxAltitude: 165,
    climbRate: 26,
    radarRange: 420,
    fuelBurnPerSec: 0.018,
  },
};

export interface Inventory {
  // T1
  wood: number;
  plastic: number;
  rope: number;
  cloth: number;
  rawFish: number;
  cookedFish: number;
  cleanWater: number;
  sharkTooth: number;
  // T2
  scrapSteel: number;
  copperWire: number;
  gear: number;
  rubber: number;
  fuel: number;
  gunpowder: number;
  // T3 & Blueprints
  titanium: number;
  circuitBoard: number;
  optics: number;
  blueprintT3: number;
  // T4 Lost Tech (Stage 3)
  antigravCore: number;
  fusionCell: number;
  carrierBlueprint: number;
  // Ranged Ammo
  bolts: number;
  shells: number;
  railCells: number;
}

export interface PlayerStats {
  hp: number;
  maxHp: number;
  hunger: number;
  thirst: number;
  stamina: number;
  hull: number;
  maxHull: number;
  shield: number;
  maxShield: number;
}

export interface CraftRecipe {
  id:
    | 'purify_water'
    | 'cook_fish'
    | 'craft_rope'
    | 'craft_bolts'
    | 'craft_shells'
    | 'craft_rail_cells'
    | 'upgrade_lv2'
    | 'upgrade_lv3'
    | 'upgrade_lv4'
    | 'upgrade_lv5'
    | 'upgrade_lv6'
    | 'upgrade_lv7'
    | 'upgrade_lv8'
    | 'upgrade_lv9'
    | 'upgrade_lv10';
  category: 'survival' | 'ammo' | 'vessel';
  name: string;
  description: string;
  cost: Partial<Inventory>;
  reward?: Partial<Inventory>;
  upgradesRaftTo?: VesselLevel;
  minVesselLevel?: VesselLevel;
}

export interface SurvivalProgress {
  raftLevel: VesselLevel;
  dayCount: number;
  timeOfDay: number; // 0..24 hours
  totalSurvivedSec: number;
  salvagedCount: number;
  sharksRepelled: number;
  monstersDefeated: number;
  ruinsExplored: number;
  distanceSailed: number; // meters
  seaZone: SeaZone;
  weatherPhase: WeatherPhase;
  weatherTimer: number;
  stormIntensity: number; // 0..1
  fogIntensity: number; // 0..1
  acidIntensity: number; // 0..1
  waterCollectorCharge: number; // 0..100
  greenhouseCharge: number; // 0..100
  altitude: number; // 0..165m
  tsunamisDodged: number;
  leviathansDefeated: number;
}

export interface SavePayload {
  version: 1 | 2 | 3;
  savedAt: number;
  stats: PlayerStats;
  inventory: Inventory;
  progress: SurvivalProgress;
  selectedTool: ToolId;
}

export const SAVE_STORAGE_KEY = 'abyssal_ark_stage3_save_v3';

export const CRAFT_RECIPES: readonly CraftRecipe[] = [
  {
    id: 'purify_water',
    category: 'survival',
    name: '簡易過濾淨水',
    description: '將海水蒸餾過濾為可飲用淨水（Lv.2+ 淨水器耗材減半且雨天自動集水）',
    cost: { plastic: 1, wood: 1 },
    reward: { cleanWater: 1 },
  },
  {
    id: 'cook_fish',
    category: 'survival',
    name: '生火烤魚',
    description: '烤熟生魚，恢復大量飢餓值與生命值',
    cost: { rawFish: 1, wood: 1 },
    reward: { cookedFish: 1 },
  },
  {
    id: 'craft_rope',
    category: 'survival',
    name: '編織麻繩',
    description: '以破布與塑膠纖維快速編織加固用麻繩',
    cost: { cloth: 1, plastic: 1 },
    reward: { rope: 2 },
  },
  {
    id: 'craft_bolts',
    category: 'ammo',
    name: '製作十字弓箭／魚叉彈',
    description: '以漂流木與廢鋼削製 6 枚重型箭矢（十字弓與魚叉砲共用）',
    minVesselLevel: 3,
    cost: { wood: 2, scrapSteel: 1 },
    reward: { bolts: 6 },
  },
  {
    id: 'craft_shells',
    category: 'ammo',
    name: '壓製艦載機砲彈鏈',
    description: '以廢鋼板與火藥裝填 24 發雙聯裝機砲彈藥',
    minVesselLevel: 5,
    cost: { scrapSteel: 1, gunpowder: 1 },
    reward: { shells: 24 },
  },
  {
    id: 'craft_rail_cells',
    category: 'ammo',
    name: '充能高能磁軌彈芯',
    description: '以鈦合金與電路板組裝 8 發艦載電磁軌道砲穿甲彈（克制末日利維坦）',
    minVesselLevel: 7,
    cost: { titanium: 1, circuitBoard: 1 },
    reward: { railCells: 8 },
  },
  {
    id: 'upgrade_lv2',
    category: 'vessel',
    name: '進化：Lv.2 加固木筏',
    description: '雙層防浪寬甲板、圍欄、遮陽帆布、自動淨水器、營火烤架與木槳',
    cost: { wood: 10, plastic: 6, rope: 5, cloth: 3 },
    upgradesRaftTo: 2,
  },
  {
    id: 'upgrade_lv3',
    category: 'vessel',
    name: '進化：Lv.3 雙體救生艇',
    description: '雙浮筒高穩定船體、風帆航行 [H]、自動打撈網、解鎖 [4] 十字弓（附 12 箭）',
    cost: { wood: 12, plastic: 6, rope: 6, cloth: 4, scrapSteel: 3 },
    reward: { bolts: 12 },
    upgradesRaftTo: 3,
  },
  {
    id: 'upgrade_lv4',
    category: 'vessel',
    name: '進化：Lv.4 廢土機動艇',
    description: '柴油外掛馬達主動高速航行、船緣廢鐵尖刺反傷啃咬海怪',
    cost: { scrapSteel: 8, copperWire: 4, gear: 4, rubber: 3, fuel: 2 },
    reward: { fuel: 3 },
    upgradesRaftTo: 4,
  },
  {
    id: 'upgrade_lv5',
    category: 'vessel',
    name: '進化：Lv.5 改裝鋼鐵漁船',
    description: '避雷防雨駕駛艙、船頭強光探照燈 [L]、初階聲納雷達、解鎖 [5] 重型魚叉砲',
    cost: { scrapSteel: 14, copperWire: 6, gear: 5, fuel: 3, gunpowder: 2 },
    reward: { bolts: 10 },
    upgradesRaftTo: 5,
  },
  {
    id: 'upgrade_lv6',
    category: 'vessel',
    name: '進化：Lv.6 裝甲巡邏艦',
    description: '全鋼鐵流線裝甲艦體、廣域海域雷達、解鎖 [6] 雙聯裝旋轉機砲塔（附 60 彈藥）',
    cost: { scrapSteel: 16, copperWire: 8, gear: 6, titanium: 4, circuitBoard: 2, blueprintT3: 1 },
    reward: { shells: 60 },
    upgradesRaftTo: 6,
  },
  {
    id: 'upgrade_lv7',
    category: 'vessel',
    name: '進化：Lv.7 末日驅逐艦',
    description: '艦載半自動防衛砲台 [T] 自動鎖定海怪、解鎖 [7] 電磁軌道砲（附 12 磁軌彈）',
    cost: { scrapSteel: 18, titanium: 6, circuitBoard: 4, optics: 3, gunpowder: 4 },
    reward: { railCells: 12 },
    upgradesRaftTo: 7,
  },
  {
    id: 'upgrade_lv8',
    category: 'vessel',
    name: '進化：Lv.8 鋼鐵要塞艦',
    description: '180 點自動回復能量護盾、水耕溫室自動產糧水、偵察無人機擴增 295m 聲納掃描',
    cost: { scrapSteel: 22, titanium: 10, circuitBoard: 6, optics: 5, fuel: 6 },
    reward: { cleanWater: 3, cookedFish: 3 },
    upgradesRaftTo: 8,
  },
  {
    id: 'upgrade_lv9',
    category: 'vessel',
    name: '進化：Lv.9 反重力浮空巡洋艦',
    description: '四具反重力引擎實現 0→28m 低空懸浮 [R/F]、300 點高能護盾，免疫表層巨浪與藤壺',
    cost: { titanium: 14, circuitBoard: 8, optics: 6, antigravCore: 2, fusionCell: 2 },
    reward: { railCells: 12 },
    upgradesRaftTo: 9,
  },
  {
    id: 'upgrade_lv10',
    category: 'vessel',
    name: '終極進化：Lv.10 空天母艦',
    description: '海面↔165m 平流層雲海自由垂直昇降 [R/F]、高空俯瞰視角 [V]、500 點護盾，昇空躲避百米超級海嘯',
    cost: { titanium: 20, circuitBoard: 10, antigravCore: 4, fusionCell: 4, carrierBlueprint: 2 },
    reward: { shells: 100, railCells: 20 },
    upgradesRaftTo: 10,
  },
];

export function isToolUnlocked(tool: ToolId, level: VesselLevel): boolean {
  if (tool === 'hook' || tool === 'spear' || tool === 'hammer') return true;
  if (tool === 'crossbow') return level >= 3;
  if (tool === 'harpoon') return level >= 5;
  if (tool === 'autocannon') return level >= 6;
  if (tool === 'railgun') return level >= 7;
  return false;
}

export function getSeaZoneForDistance(distFromOrigin: number, altitude = 0): SeaZone {
  if (altitude >= CLOUD_LAYER_TOP) return 'sky_frontier';
  if (distFromOrigin < 110) return 'shallows';
  if (distFromOrigin < 280) return 'sunken_city';
  return 'storm_abyss';
}

/**
 * Evaluates smooth volumetric cloud-layer density (0..1) around 68m..108m altitude.
 * Peaks at 1.0 as the Sky-Carrier punches straight through the cloud ceiling (~88m).
 */
export function computeCloudDensity(altitude: number): number {
  const center = (CLOUD_LAYER_BOTTOM + CLOUD_LAYER_TOP) * 0.5; // 88m
  const halfWidth = 26;
  const dist = Math.abs(altitude - center);
  if (dist >= halfWidth) return 0;
  const t = 1 - dist / halfWidth;
  return t * t * (3 - 2 * t);
}

/**
 * Pure vertical flight / anti-gravity hover kinematics for Lv.9 (0..28m) and Lv.10 (0..165m).
 */
export function stepVesselAltitude(
  dt: number,
  level: VesselLevel,
  currentAltitude: number,
  targetAltitude: number,
  verticalInput: number, // -1 descend, 0 hold target, +1 ascend
): {
  altitude: number;
  targetAltitude: number;
  verticalSpeed: number;
  cloudDensity: number;
  aboveClouds: boolean;
  isHovering: boolean;
} {
  const spec = VESSEL_SPECS[level];
  if (spec.maxAltitude <= 0) {
    return {
      altitude: 0,
      targetAltitude: 0,
      verticalSpeed: 0,
      cloudDensity: 0,
      aboveClouds: false,
      isHovering: false,
    };
  }

  let nextTarget = clamp(targetAltitude, 0, spec.maxAltitude);
  if (Math.abs(verticalInput) > 0.05) {
    nextTarget = clamp(currentAltitude + verticalInput * spec.climbRate * dt * 2.2, 0, spec.maxAltitude);
  }

  const diff = nextTarget - currentAltitude;
  const maxStep = spec.climbRate * dt;
  const step = clamp(diff, -maxStep, maxStep);
  const nextAlt = clamp(currentAltitude + step, 0, spec.maxAltitude);
  const verticalSpeed = dt > 0.0001 ? (nextAlt - currentAltitude) / dt : 0;

  return {
    altitude: nextAlt,
    targetAltitude: nextTarget,
    verticalSpeed,
    cloudDensity: computeCloudDensity(nextAlt),
    aboveClouds: nextAlt >= CLOUD_LAYER_TOP,
    isHovering: nextAlt > 1.2,
  };
}

/**
 * Routes incoming damage through Lv.8+ Energy Shield before touching Hull Integrity.
 */
export function applyDamageWithShield(
  stats: PlayerStats,
  rawDamage: number,
  bypassShield = false,
): { shieldAbsorbed: number; hullDamage: number; shieldBroken: boolean } {
  const dmg = Math.max(0, rawDamage);
  if (dmg <= 0) {
    return { shieldAbsorbed: 0, hullDamage: 0, shieldBroken: false };
  }
  let remaining = dmg;
  let shieldAbsorbed = 0;
  let shieldBroken = false;

  if (!bypassShield && stats.shield > 0) {
    const before = stats.shield;
    shieldAbsorbed = Math.min(stats.shield, remaining);
    stats.shield = clamp(stats.shield - shieldAbsorbed, 0, stats.maxShield);
    remaining -= shieldAbsorbed;
    if (before > 0 && stats.shield <= 0.01) {
      shieldBroken = true;
    }
  }

  if (remaining > 0) {
    stats.hull = clamp(stats.hull - remaining, 0, stats.maxHull);
  }

  return {
    shieldAbsorbed,
    hullDamage: remaining,
    shieldBroken,
  };
}

/**
 * Evaluates whether the vessel successfully escaped the 100-meter Super Tsunami by ascending
 * above the crest threshold (78m), or suffers catastrophic hydrodynamic impact below the crest.
 */
export function evaluateTsunamiImpact(
  altitude: number,
  stats: PlayerStats,
): { dodged: boolean; shieldAbsorbed: number; hullDamage: number } {
  if (altitude >= TSUNAMI_SAFE_ALTITUDE) {
    return { dodged: true, shieldAbsorbed: 0, hullDamage: 0 };
  }
  const exposure = clamp(1 - altitude / TSUNAMI_SAFE_ALTITUDE, 0.28, 1.0);
  const rawImpact = Math.round(310 * exposure);
  const res = applyDamageWithShield(stats, rawImpact, false);
  return {
    dodged: false,
    shieldAbsorbed: res.shieldAbsorbed,
    hullDamage: res.hullDamage,
  };
}

export function createInitialInventory(): Inventory {
  return {
    wood: 6,
    plastic: 4,
    rope: 3,
    cloth: 2,
    rawFish: 1,
    cookedFish: 1,
    cleanWater: 2,
    sharkTooth: 0,
    scrapSteel: 2,
    copperWire: 0,
    gear: 0,
    rubber: 0,
    fuel: 1,
    gunpowder: 0,
    titanium: 0,
    circuitBoard: 0,
    optics: 0,
    blueprintT3: 0,
    antigravCore: 0,
    fusionCell: 0,
    carrierBlueprint: 0,
    bolts: 8,
    shells: 0,
    railCells: 0,
  };
}

export function createInitialStats(raftLevel: VesselLevel = 1): PlayerStats {
  const spec = VESSEL_SPECS[raftLevel];
  return {
    hp: 100,
    maxHp: 100,
    hunger: 90,
    thirst: 88,
    stamina: 100,
    hull: spec.maxHull,
    maxHull: spec.maxHull,
    shield: spec.maxShield,
    maxShield: spec.maxShield,
  };
}

export function createInitialProgress(): SurvivalProgress {
  return {
    raftLevel: 1,
    dayCount: 1,
    timeOfDay: 9.2,
    totalSurvivedSec: 0,
    salvagedCount: 0,
    sharksRepelled: 0,
    monstersDefeated: 0,
    ruinsExplored: 0,
    distanceSailed: 0,
    seaZone: 'shallows',
    weatherPhase: 'clear',
    weatherTimer: 52,
    stormIntensity: 0,
    fogIntensity: 0,
    acidIntensity: 0,
    waterCollectorCharge: 0,
    greenhouseCharge: 0,
    altitude: 0,
    tsunamisDodged: 0,
    leviathansDefeated: 0,
  };
}

export function getEffectiveRecipeCost(
  recipe: CraftRecipe,
  raftLevel: VesselLevel,
): Partial<Inventory> {
  if (recipe.id === 'purify_water' && raftLevel >= 2) {
    return { plastic: 1 };
  }
  return recipe.cost;
}

export function canAffordCost(
  inventory: Inventory,
  cost: Partial<Inventory>,
): boolean {
  for (const key of Object.keys(cost) as (keyof Inventory)[]) {
    const needed = cost[key] ?? 0;
    if ((inventory[key] ?? 0) < needed) {
      return false;
    }
  }
  return true;
}

export function executeCraftRecipe(
  recipeId: CraftRecipe['id'],
  inventory: Inventory,
  stats: PlayerStats,
  progress: SurvivalProgress,
): { ok: boolean; reason?: string; upgradedTo?: VesselLevel } {
  const recipe = CRAFT_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return { ok: false, reason: '未知配方' };

  if (recipe.minVesselLevel && progress.raftLevel < recipe.minVesselLevel) {
    return { ok: false, reason: `需先升級至 Lv.${recipe.minVesselLevel}` };
  }

  if (recipe.upgradesRaftTo) {
    if (progress.raftLevel >= recipe.upgradesRaftTo) {
      return { ok: false, reason: `載具已達 Lv.${progress.raftLevel}` };
    }
    if (recipe.upgradesRaftTo !== progress.raftLevel + 1) {
      return { ok: false, reason: `請先升級至 Lv.${progress.raftLevel + 1}` };
    }
  }

  const effectiveCost = getEffectiveRecipeCost(recipe, progress.raftLevel);
  if (!canAffordCost(inventory, effectiveCost)) {
    return { ok: false, reason: '物資不足' };
  }

  for (const key of Object.keys(effectiveCost) as (keyof Inventory)[]) {
    inventory[key] -= effectiveCost[key] ?? 0;
  }

  if (recipe.reward) {
    for (const key of Object.keys(recipe.reward) as (keyof Inventory)[]) {
      inventory[key] += recipe.reward[key] ?? 0;
    }
  }

  if (recipe.upgradesRaftTo) {
    const nextLv = recipe.upgradesRaftTo;
    progress.raftLevel = nextLv;
    const spec = VESSEL_SPECS[nextLv];
    stats.maxHull = spec.maxHull;
    stats.hull = spec.maxHull;
    stats.maxShield = spec.maxShield;
    stats.shield = spec.maxShield;
    stats.hp = Math.min(stats.maxHp, stats.hp + 35);
    return { ok: true, upgradedTo: nextLv };
  }

  return { ok: true };
}

export function consumeItem(
  item: 'cookedFish' | 'rawFish' | 'cleanWater',
  inventory: Inventory,
  stats: PlayerStats,
): { ok: boolean; message: string } {
  if (inventory[item] <= 0) {
    return { ok: false, message: '沒有足夠的食物或飲水' };
  }

  inventory[item] -= 1;

  if (item === 'cookedFish') {
    stats.hunger = clamp(stats.hunger + 38, 0, 100);
    stats.hp = clamp(stats.hp + 14, 0, stats.maxHp);
    stats.stamina = clamp(stats.stamina + 20, 0, 100);
    return { ok: true, message: '享用新鮮熟食（飢餓 +38 · 生命 +14）' };
  }
  if (item === 'rawFish') {
    stats.hunger = clamp(stats.hunger + 16, 0, 100);
    stats.thirst = clamp(stats.thirst - 4, 0, 100);
    return { ok: true, message: '生吃海魚應急（飢餓 +16 · 口渴 -4）' };
  }
  stats.thirst = clamp(stats.thirst + 42, 0, 100);
  stats.stamina = clamp(stats.stamina + 15, 0, 100);
  return { ok: true, message: '飲用過濾淨水（口渴 +42）' };
}

export function repairRaftHull(
  inventory: Inventory,
  stats: PlayerStats,
  raftLevel: VesselLevel,
): { ok: boolean; repairedAmount: number; message: string } {
  if (stats.hull >= stats.maxHull - 0.5) {
    return { ok: false, repairedAmount: 0, message: '船體結構完好，無需修補' };
  }
  const usesTitanium = raftLevel >= 8 && inventory.titanium >= 1;
  const usesSteel = !usesTitanium && raftLevel >= 5 && inventory.scrapSteel >= 1;
  if (!usesTitanium && !usesSteel && inventory.wood < 1) {
    return {
      ok: false,
      repairedAmount: 0,
      message:
        raftLevel >= 8
          ? '需要 1 鈦合金、1 廢鋼板或 1 漂流木修補艦體'
          : raftLevel >= 5
            ? '需要 1 廢鋼板或 1 漂流木修補船體'
            : '需要 1 塊漂流木才能修補船體',
    };
  }
  if (stats.stamina < 8) {
    return { ok: false, repairedAmount: 0, message: '體力不足，稍候片刻再修補' };
  }

  if (usesTitanium) {
    inventory.titanium -= 1;
  } else if (usesSteel) {
    inventory.scrapSteel -= 1;
  } else {
    inventory.wood -= 1;
  }
  stats.stamina = clamp(stats.stamina - 9, 0, 100);
  const amount = usesTitanium ? 140 : usesSteel ? 62 : raftLevel >= 3 ? 34 : 26;
  const before = stats.hull;
  stats.hull = clamp(stats.hull + amount, 0, stats.maxHull);
  const actual = Math.round(stats.hull - before);
  return {
    ok: true,
    repairedAmount: actual,
    message: usesTitanium
      ? `以鈦合金裝甲修復艦體 +${actual}`
      : usesSteel
        ? `以廢鋼板焊接修補 +${actual}`
        : `修補船體結構 +${actual}`,
  };
}

/**
 * Pure sailing & airborne cruise kinematics solver for Lv.2 raft through Lv.10 Sky-Carrier.
 */
export function stepVesselNavigation(
  dt: number,
  level: VesselLevel,
  throttleInput: number, // -1..1
  steerInput: number, // -1..1
  currentSpeed: number,
  currentYaw: number,
  inventory: Inventory,
  barnacleCount: number,
  octopusTrapped: boolean,
  altitude = 0,
): {
  speed: number;
  yaw: number;
  dx: number;
  dz: number;
  outOfFuel: boolean;
} {
  const spec = VESSEL_SPECS[level];
  if (!spec.canSail && level < 2) {
    return { speed: 0, yaw: currentYaw, dx: 0, dz: 0, outOfFuel: false };
  }

  const isAirborne = altitude > 2.0;

  if (octopusTrapped && !isAirborne) {
    return {
      speed: currentSpeed * Math.max(0, 1 - dt * 5),
      yaw: currentYaw,
      dx: 0,
      dz: 0,
      outOfFuel: false,
    };
  }

  let effectiveThrottle = clamp(throttleInput, -0.5, 1);
  let outOfFuel = false;

  if (spec.hasMotor && Math.abs(effectiveThrottle) > 0.05) {
    if (level >= 9) {
      // Anti-gravity / fusion core ships burn minimal fuel and never stall out
      if (inventory.fuel > 0) {
        inventory.fuel = Math.max(0, inventory.fuel - spec.fuelBurnPerSec * Math.abs(effectiveThrottle) * dt);
      }
    } else if (inventory.fuel > 0) {
      const burn = spec.fuelBurnPerSec * Math.abs(effectiveThrottle) * dt;
      inventory.fuel = Math.max(0, inventory.fuel - burn);
    } else {
      outOfFuel = true;
      effectiveThrottle *= 0.42;
    }
  }

  const barnacleDrag = !isAirborne && barnacleCount > 0 ? Math.max(0.45, 1 - barnacleCount * 0.16) : 1.0;
  const airSpeedBonus = isAirborne ? (altitude >= CLOUD_LAYER_TOP ? 1.28 : 1.15) : 1.0;
  const targetSpeed = effectiveThrottle * spec.maxSpeed * barnacleDrag * airSpeedBonus;
  const accelRate = isAirborne ? 3.1 : spec.hasMotor ? 2.4 : 1.45;
  const nextSpeed = currentSpeed + (targetSpeed - currentSpeed) * (1 - Math.exp(-accelRate * dt));

  const steerAuthority = isAirborne
    ? 0.95
    : 0.45 + 0.55 * clamp(Math.abs(nextSpeed) / Math.max(1, spec.maxSpeed * 0.4), 0, 1);
  const reverseSign = nextSpeed < -0.25 ? -1 : 1;
  const nextYaw = currentYaw - steerInput * spec.turnRate * steerAuthority * reverseSign * dt;

  const dx = -Math.sin(nextYaw) * nextSpeed * dt;
  const dz = -Math.cos(nextYaw) * nextSpeed * dt;

  return { speed: nextSpeed, yaw: nextYaw, dx, dz, outOfFuel };
}

/**
 * Advances survival vitals, 24h day/night clock, 8-state apocalyptic weather cycle
 * (including Acid Rain & 100m Super Tsunami), Energy Shield recharge, Water Purifier,
 * and Lv.8+ Hydroponic Greenhouse passive harvest.
 */
export function stepSurvivalTick(
  dt: number,
  stats: PlayerStats,
  inventory: Inventory,
  progress: SurvivalProgress,
  isExerting: boolean,
  barnacleCount = 0,
  shieldRegenAllowed = true,
): {
  died: boolean;
  deathReason?: string;
  collectedRainWater: boolean;
  harvestedGreenhouse: boolean;
  acidCorroding: boolean;
  weatherChangedTo?: WeatherPhase;
} {
  const spec = VESSEL_SPECS[progress.raftLevel];
  progress.totalSurvivedSec += dt;

  const prevHour = progress.timeOfDay;
  progress.timeOfDay = (progress.timeOfDay + dt * (24 / 240)) % 24;
  if (progress.timeOfDay < prevHour) {
    progress.dayCount += 1;
  }

  // Dynamic 8-state Weather Cycle scaled by vessel tier & sea zone
  let weatherChangedTo: WeatherPhase | undefined;
  progress.weatherTimer -= dt;
  if (progress.weatherTimer <= 0) {
    if (progress.weatherPhase === 'clear') {
      progress.weatherPhase = 'overcast';
      progress.weatherTimer = 15;
      weatherChangedTo = 'overcast';
    } else if (progress.weatherPhase === 'overcast') {
      const r = Math.random();
      if (progress.raftLevel >= 7 || progress.seaZone === 'storm_abyss' || progress.seaZone === 'sky_frontier') {
        if (r < 0.26) {
          progress.weatherPhase = 'tsunami';
          progress.weatherTimer = 26;
        } else if (r < 0.52) {
          progress.weatherPhase = 'acid_rain';
          progress.weatherTimer = 28;
        } else if (r < 0.72) {
          progress.weatherPhase = 'thunderstorm';
          progress.weatherTimer = 28;
        } else if (r < 0.88) {
          progress.weatherPhase = 'waterspout';
          progress.weatherTimer = 28;
        } else {
          progress.weatherPhase = 'fog';
          progress.weatherTimer = 24;
        }
      } else if (progress.raftLevel >= 3 || progress.seaZone !== 'shallows') {
        if (r < 0.24) {
          progress.weatherPhase = 'thunderstorm';
          progress.weatherTimer = 28;
        } else if (r < 0.46) {
          progress.weatherPhase = 'fog';
          progress.weatherTimer = 26;
        } else if (r < 0.68) {
          progress.weatherPhase = 'waterspout';
          progress.weatherTimer = 28;
        } else if (r < 0.84) {
          progress.weatherPhase = 'acid_rain';
          progress.weatherTimer = 24;
        } else {
          progress.weatherPhase = 'storm';
          progress.weatherTimer = 28;
        }
      } else {
        if (r < 0.52) {
          progress.weatherPhase = 'storm';
          progress.weatherTimer = 28;
        } else if (r < 0.78) {
          progress.weatherPhase = 'thunderstorm';
          progress.weatherTimer = 24;
        } else {
          progress.weatherPhase = 'fog';
          progress.weatherTimer = 24;
        }
      }
      weatherChangedTo = progress.weatherPhase;
    } else {
      progress.weatherPhase = 'clear';
      progress.weatherTimer = 46;
      weatherChangedTo = 'clear';
    }
  }

  const aboveClouds = progress.altitude >= CLOUD_LAYER_TOP;
  const targetStorm = aboveClouds
    ? 0.0
    : progress.weatherPhase === 'thunderstorm' ||
        progress.weatherPhase === 'waterspout' ||
        progress.weatherPhase === 'tsunami'
      ? 1.0
      : progress.weatherPhase === 'storm' || progress.weatherPhase === 'acid_rain'
        ? 0.88
        : progress.weatherPhase === 'overcast'
          ? 0.40
          : progress.weatherPhase === 'fog'
            ? 0.22
            : 0.0;
  const targetFog = aboveClouds
    ? 0.0
    : progress.weatherPhase === 'fog'
      ? 1.0
      : progress.weatherPhase === 'storm' ||
          progress.weatherPhase === 'thunderstorm' ||
          progress.weatherPhase === 'acid_rain'
        ? 0.35
        : progress.weatherPhase === 'overcast'
          ? 0.16
          : 0.0;
  const targetAcid = !aboveClouds && progress.weatherPhase === 'acid_rain' ? 1.0 : 0.0;

  progress.stormIntensity += clamp(targetStorm - progress.stormIntensity, -0.18 * dt, 0.22 * dt);
  progress.fogIntensity += clamp(targetFog - progress.fogIntensity, -0.20 * dt, 0.24 * dt);
  progress.acidIntensity += clamp(targetAcid - progress.acidIntensity, -0.22 * dt, 0.26 * dt);

  const exertionMult = isExerting ? 1.45 : 1.0;
  stats.hunger = clamp(stats.hunger - 0.28 * exertionMult * dt, 0, 100);
  stats.thirst = clamp(stats.thirst - 0.38 * exertionMult * dt, 0, 100);

  if (!isExerting) {
    const recoveryPenalty = stats.hunger <= 0 || stats.thirst <= 0 ? 0.35 : 1.0;
    stats.stamina = clamp(stats.stamina + 20 * recoveryPenalty * dt, 0, 100);
  }

  // Energy Shield auto-recharge (Lv.8+)
  if (stats.maxShield > 0 && shieldRegenAllowed && stats.shield < stats.maxShield) {
    const rechargeRate = progress.raftLevel >= 10 ? 28 : progress.raftLevel >= 9 ? 20 : 14;
    stats.shield = clamp(stats.shield + rechargeRate * dt, 0, stats.maxShield);
  }

  // Acid Rain corrosion (blocked above clouds >= 95m, or absorbed by Shield, reduced 75% by Cabin)
  let acidCorroding = false;
  if (progress.weatherPhase === 'acid_rain' && progress.altitude < 95) {
    const cabinMult = spec.hasCabinShield ? 0.25 : 1.0;
    const rawAcid = 3.2 * cabinMult * dt;
    const acidRes = applyDamageWithShield(stats, rawAcid, false);
    if (acidRes.hullDamage > 0.001) {
      acidCorroding = true;
      if (!spec.hasCabinShield) {
        stats.hp = clamp(stats.hp - 1.2 * dt, 0, stats.maxHp);
      }
    }
  }

  // Parasitic barnacles steadily corrode hull durability when on water!
  if (barnacleCount > 0 && progress.altitude < 2) {
    stats.hull = clamp(stats.hull - barnacleCount * 0.75 * dt, 0, stats.maxHull);
  }

  let deathReason: string | undefined;
  if (stats.hunger <= 0) {
    stats.hp = clamp(stats.hp - 1.8 * dt, 0, stats.maxHp);
    if (stats.hp <= 0) deathReason = '極度飢餓耗盡體力';
  }
  if (stats.thirst <= 0) {
    stats.hp = clamp(stats.hp - 2.4 * dt, 0, stats.maxHp);
    if (stats.hp <= 0) deathReason = '嚴重脫水失去意識';
  }
  if (stats.hull <= 0) {
    stats.hp = clamp(stats.hp - 6.0 * dt, 0, stats.maxHp);
    if (stats.hp <= 0) deathReason = '載具艦體解體沉沒於末日深海';
  }
  if (stats.hp <= 0 && !deathReason && acidCorroding) {
    deathReason = '在末日酸雨的強腐蝕中失去意識';
  }

  // Lv.2+ Water Purifier passive rain collection (pauses during acid_rain unless above clouds)
  let collectedRainWater = false;
  if (progress.raftLevel >= 2 && progress.weatherPhase !== 'acid_rain') {
    const baseRate = 2.4;
    const isRain =
      progress.weatherPhase === 'storm' ||
      progress.weatherPhase === 'thunderstorm' ||
      progress.weatherPhase === 'waterspout';
    const stormBonus = !aboveClouds && isRain ? 4.0 : progress.weatherPhase === 'overcast' ? 1.8 : 1.0;
    progress.waterCollectorCharge += baseRate * stormBonus * dt;
    if (progress.waterCollectorCharge >= 100) {
      progress.waterCollectorCharge -= 100;
      inventory.cleanWater += 1;
      collectedRainWater = true;
    }
  }

  // Lv.8+ Hydroponic Greenhouse passive food + clean water harvest!
  let harvestedGreenhouse = false;
  if (spec.hasGreenhouse) {
    const sunBonus = aboveClouds ? 1.8 : progress.stormIntensity > 0.5 ? 0.85 : 1.2;
    progress.greenhouseCharge += 3.2 * sunBonus * dt;
    if (progress.greenhouseCharge >= 100) {
      progress.greenhouseCharge -= 100;
      inventory.cookedFish += 1;
      inventory.cleanWater += 1;
      harvestedGreenhouse = true;
    }
  }

  return {
    died: stats.hp <= 0,
    deathReason,
    collectedRainWater,
    harvestedGreenhouse,
    acidCorroding,
    weatherChangedTo,
  };
}

export function applyRespawnPenalty(
  stats: PlayerStats,
  inventory: Inventory,
  progress: SurvivalProgress,
): void {
  const spec = VESSEL_SPECS[progress.raftLevel];
  stats.hp = stats.maxHp;
  stats.hunger = 70;
  stats.thirst = 70;
  stats.stamina = 100;
  stats.maxHull = spec.maxHull;
  stats.hull = Math.max(Math.round(spec.maxHull * 0.65), stats.hull);
  stats.maxShield = spec.maxShield;
  stats.shield = spec.maxShield;

  inventory.wood = Math.max(2, Math.floor(inventory.wood * 0.78));
  inventory.plastic = Math.floor(inventory.plastic * 0.78);
  inventory.scrapSteel = Math.floor(inventory.scrapSteel * 0.85);
  progress.weatherPhase = 'clear';
  progress.stormIntensity = 0;
  progress.fogIntensity = 0;
  progress.acidIntensity = 0;
  progress.weatherTimer = 45;
}

export function serializeSaveCode(payload: SavePayload): string {
  const json = JSON.stringify({ ...payload, version: 3 });
  if (typeof btoa === 'function') {
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (const b of bytes) {
      bin += String.fromCharCode(b);
    }
    return 'ARK3-' + btoa(bin);
  }
  return 'ARK3-' + Buffer.from(json, 'utf8').toString('base64');
}

export function deserializeSaveCode(code: string): SavePayload | null {
  try {
    const trimmed = code.trim();
    const b64 =
      trimmed.startsWith('ARK3-') ||
      trimmed.startsWith('ARK2-') ||
      trimmed.startsWith('ARK1-')
        ? trimmed.slice(5)
        : trimmed;
    let json: string;
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      json = new TextDecoder().decode(bytes);
    } else {
      json = Buffer.from(b64, 'base64').toString('utf8');
    }
    const parsed = JSON.parse(json) as Partial<SavePayload>;
    if (
      (parsed.version !== 1 && parsed.version !== 2 && parsed.version !== 3) ||
      !parsed.stats ||
      !parsed.inventory ||
      !parsed.progress
    ) {
      return null;
    }
    const rawLv = Number(parsed.progress.raftLevel) || 1;
    const raftLevel = clamp(Math.floor(rawLv), 1, 10) as VesselLevel;
    const spec = VESSEL_SPECS[raftLevel];
    const baseInv = createInitialInventory();
    const validTools: ToolId[] = [
      'hook',
      'spear',
      'hammer',
      'crossbow',
      'harpoon',
      'autocannon',
      'railgun',
    ];
    const tool = validTools.includes(parsed.selectedTool as ToolId)
      ? (parsed.selectedTool as ToolId)
      : 'hook';
    const validWeathers: WeatherPhase[] = [
      'clear',
      'overcast',
      'storm',
      'thunderstorm',
      'waterspout',
      'fog',
      'acid_rain',
      'tsunami',
    ];
    const wp = validWeathers.includes(parsed.progress.weatherPhase as WeatherPhase)
      ? (parsed.progress.weatherPhase as WeatherPhase)
      : 'clear';
    const validZones: SeaZone[] = ['shallows', 'sunken_city', 'storm_abyss', 'sky_frontier'];
    const zone = validZones.includes(parsed.progress.seaZone as SeaZone)
      ? (parsed.progress.seaZone as SeaZone)
      : 'shallows';

    return {
      version: 3,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      selectedTool: isToolUnlocked(tool, raftLevel) ? tool : 'hook',
      stats: {
        hp: clamp(Number(parsed.stats.hp) || 100, 1, 100),
        maxHp: 100,
        hunger: clamp(Number(parsed.stats.hunger) || 80, 0, 100),
        thirst: clamp(Number(parsed.stats.thirst) || 80, 0, 100),
        stamina: clamp(Number(parsed.stats.stamina) || 100, 0, 100),
        hull: clamp(Number(parsed.stats.hull) || spec.maxHull, 1, spec.maxHull),
        maxHull: spec.maxHull,
        shield: clamp(
          parsed.stats.shield !== undefined ? Number(parsed.stats.shield) : spec.maxShield,
          0,
          spec.maxShield,
        ),
        maxShield: spec.maxShield,
      },
      inventory: {
        ...baseInv,
        wood: Math.max(0, Math.floor(Number(parsed.inventory.wood) || 0)),
        plastic: Math.max(0, Math.floor(Number(parsed.inventory.plastic) || 0)),
        rope: Math.max(0, Math.floor(Number(parsed.inventory.rope) || 0)),
        cloth: Math.max(0, Math.floor(Number(parsed.inventory.cloth) || 0)),
        rawFish: Math.max(0, Math.floor(Number(parsed.inventory.rawFish) || 0)),
        cookedFish: Math.max(0, Math.floor(Number(parsed.inventory.cookedFish) || 0)),
        cleanWater: Math.max(0, Math.floor(Number(parsed.inventory.cleanWater) || 0)),
        sharkTooth: Math.max(0, Math.floor(Number(parsed.inventory.sharkTooth) || 0)),
        scrapSteel: Math.max(0, Math.floor(Number(parsed.inventory.scrapSteel) || 0)),
        copperWire: Math.max(0, Math.floor(Number(parsed.inventory.copperWire) || 0)),
        gear: Math.max(0, Math.floor(Number(parsed.inventory.gear) || 0)),
        rubber: Math.max(0, Math.floor(Number(parsed.inventory.rubber) || 0)),
        fuel: Math.max(0, Number(parsed.inventory.fuel) || 0),
        gunpowder: Math.max(0, Math.floor(Number(parsed.inventory.gunpowder) || 0)),
        titanium: Math.max(0, Math.floor(Number(parsed.inventory.titanium) || 0)),
        circuitBoard: Math.max(0, Math.floor(Number(parsed.inventory.circuitBoard) || 0)),
        optics: Math.max(0, Math.floor(Number(parsed.inventory.optics) || 0)),
        blueprintT3: Math.max(0, Math.floor(Number(parsed.inventory.blueprintT3) || 0)),
        antigravCore: Math.max(0, Math.floor(Number(parsed.inventory.antigravCore) || 0)),
        fusionCell: Math.max(0, Math.floor(Number(parsed.inventory.fusionCell) || 0)),
        carrierBlueprint: Math.max(0, Math.floor(Number(parsed.inventory.carrierBlueprint) || 0)),
        bolts: Math.max(0, Math.floor(Number(parsed.inventory.bolts) || 0)),
        shells: Math.max(0, Math.floor(Number(parsed.inventory.shells) || 0)),
        railCells: Math.max(0, Math.floor(Number(parsed.inventory.railCells) || 0)),
      },
      progress: {
        raftLevel,
        dayCount: Math.max(1, Math.floor(Number(parsed.progress.dayCount) || 1)),
        timeOfDay: (((Number(parsed.progress.timeOfDay) || 9) % 24) + 24) % 24,
        totalSurvivedSec: Math.max(0, Number(parsed.progress.totalSurvivedSec) || 0),
        salvagedCount: Math.max(0, Math.floor(Number(parsed.progress.salvagedCount) || 0)),
        sharksRepelled: Math.max(0, Math.floor(Number(parsed.progress.sharksRepelled) || 0)),
        monstersDefeated: Math.max(0, Math.floor(Number(parsed.progress.monstersDefeated) || 0)),
        ruinsExplored: Math.max(0, Math.floor(Number(parsed.progress.ruinsExplored) || 0)),
        distanceSailed: Math.max(0, Number(parsed.progress.distanceSailed) || 0),
        seaZone: zone,
        weatherPhase: wp,
        weatherTimer: Math.max(5, Number(parsed.progress.weatherTimer) || 40),
        stormIntensity: clamp(Number(parsed.progress.stormIntensity) || 0, 0, 1),
        fogIntensity: clamp(Number(parsed.progress.fogIntensity) || 0, 0, 1),
        acidIntensity: clamp(Number(parsed.progress.acidIntensity) || 0, 0, 1),
        waterCollectorCharge: clamp(Number(parsed.progress.waterCollectorCharge) || 0, 0, 100),
        greenhouseCharge: clamp(Number(parsed.progress.greenhouseCharge) || 0, 0, 100),
        altitude: clamp(Number(parsed.progress.altitude) || 0, 0, spec.maxAltitude),
        tsunamisDodged: Math.max(0, Math.floor(Number(parsed.progress.tsunamisDodged) || 0)),
        leviathansDefeated: Math.max(0, Math.floor(Number(parsed.progress.leviathansDefeated) || 0)),
      },
    };
  } catch {
    return null;
  }
}
