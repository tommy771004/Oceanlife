import {
  clamp,
  createMat4,
  damp,
  isSphereInFrustum,
  lerp,
  mat4FromTRS,
  mat4LookAt,
  mat4Multiply,
  mat4PerspectiveZO,
  type Mat4,
} from './math';
import { computeRaftBuoyancy, computeSkyLighting, sampleOcean } from './ocean';
import {
  applyDamageWithShield,
  applyRespawnPenalty,
  CLOUD_LAYER_TOP,
  computeCloudDensity,
  consumeItem,
  createInitialInventory,
  createInitialProgress,
  createInitialStats,
  deserializeSaveCode,
  evaluateTsunamiImpact,
  executeCraftRecipe,
  getSeaZoneForDistance,
  isToolUnlocked,
  repairRaftHull,
  SAVE_STORAGE_KEY,
  serializeSaveCode,
  stepSurvivalTick,
  stepVesselAltitude,
  stepVesselNavigation,
  TSUNAMI_SAFE_ALTITUDE,
  VESSEL_SPECS,
  type CraftRecipe,
  type GamePhase,
  type Inventory,
  type LayoutMode,
  type PlayerStats,
  type QualityLevel,
  type SavePayload,
  type SharkState,
  type SurvivalProgress,
  type ToolId,
  type VesselLevel,
} from './survival';
import { buildAllGameMeshes } from './engine/geometry';
import { createOceanRenderer } from './engine/renderer-factory';
import type {
  FrameUniforms,
  OceanRenderBackend,
  RendererBackendKind,
  RenderObject,
} from './engine/render-types';
import { OceanSoundEngine } from './audio/sound-engine';
import {
  auditStage1Budgets,
  getLookDevPresetState,
  type AuditCameraId,
  type AuditFocusTarget,
  type AuditRenderMode,
  type LookDevPresetId,
  type Stage1AuditReport,
} from './lookdev-audit';

export type DebrisType = 'wood' | 'plastic' | 'rope' | 'crate' | 'fish';
export type RuinKind = 'buoy' | 'skyscraper' | 'oilrig' | 'research_station';

export interface RadarBlip {
  x: number; // -1..1 relative to player right
  z: number; // -1..1 relative to player forward (-1 = straight ahead/top of radar)
  kind: 'ruin' | 'monster' | 'hazard';
  label: string;
}

interface DebrisEntity {
  active: boolean;
  type: DebrisType;
  x: number;
  y: number;
  z: number;
  yaw: number;
  spinSpeed: number;
  scale: number;
  snagged: boolean;
  model: Mat4;
}

interface RuinEntity {
  active: boolean;
  kind: RuinKind;
  x: number;
  z: number;
  yaw: number;
  looted: boolean;
  model: Mat4;
}

interface ProjectileEntity {
  active: boolean;
  kind: 'bolt' | 'harpoon' | 'shell' | 'acid' | 'rail' | 'plasma';
  fromPlayer: boolean;
  damage: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  model: Mat4;
}

interface TsunamiEntity {
  active: boolean;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  distance: number;
  impactChecked: boolean;
  model: Mat4;
}

interface LeviathanEntity {
  active: boolean;
  state: 'hidden' | 'orbit' | 'breach' | 'ko';
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  orbitAngle: number;
  stateTimer: number;
  attackTimer: number;
  hitFlash: number;
  respawnTimer: number;
  headMat: Mat4;
  bodyMats: Mat4[];
  tailMat: Mat4;
}

interface BarnacleSlot {
  active: boolean;
  localX: number;
  localZ: number;
  model: Mat4;
}

interface AcidPoolEntity {
  active: boolean;
  localX: number;
  localZ: number;
  life: number;
  model: Mat4;
}

interface SerpentEntity {
  active: boolean;
  state: 'hidden' | 'orbit' | 'charging' | 'ko';
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  orbitAngle: number;
  orbitRadius: number;
  stateTimer: number;
  hitFlash: number;
  respawnTimer: number;
  headMat: Mat4;
  segMats: Mat4[];
}

interface OctopusTentacle {
  alive: boolean;
  hp: number;
  maxHp: number;
  angle: number; // around hull
  slamPhase: number;
  slamTimer: number;
  hitFlash: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  model: Mat4;
}

interface OctopusEntity {
  active: boolean;
  phase: 'hidden' | 'tentacles' | 'mantle' | 'ko';
  mantleHp: number;
  mantleMaxHp: number;
  mantleX: number;
  mantleY: number;
  mantleZ: number;
  mantleYaw: number;
  mantleHitFlash: number;
  phaseTimer: number;
  respawnTimer: number;
  tentacles: OctopusTentacle[];
  mantleMat: Mat4;
}

interface WaterspoutEntity {
  active: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  spin: number;
  model: Mat4;
}

interface LightningBoltVisual {
  active: boolean;
  x: number;
  z: number;
  life: number;
  model: Mat4;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  maxLife: number;
  r: number;
  g: number;
  b: number;
  alpha: number;
  gravity: number;
}

interface HookProjectileState {
  phase: 'idle' | 'charging' | 'flying' | 'reeling';
  charge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  snaggedIndices: number[];
}

interface SharkEntity {
  state: SharkState;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  orbitAngle: number;
  orbitRadius: number;
  stateTimer: number;
  biteTimer: number;
  hitFlash: number;
  jawOpen: number;
  tailPhase: number;
  targetEdgeX: number;
  targetEdgeZ: number;
  respawnTimer: number;
  bodyMat: Mat4;
  tailMat: Mat4;
  jawMat: Mat4;
}

export interface CraftSuccessNotice {
  id: number;
  title: string;
  rewardLabel: string;
  detail: string;
  kind: 'water' | 'food' | 'rope' | 'ammo' | 'vessel' | 'skycarrier';
  isUpgrade: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  rendererKind: RendererBackendKind;
  hasSavedGame: boolean;
  stats: PlayerStats;
  inventory: Inventory;
  progress: SurvivalProgress;
  selectedTool: ToolId;
  hookCharge: number; // 0..1
  hookActive: boolean;
  sharkActive: boolean;
  sharkState: SharkState;
  sharkHpPct: number;
  sharkBearingDeg: number; // -180..180 relative to player look
  compassDeg: number; // 0..360
  interactHint: string | null;
  toastText: string | null;
  fps: number;
  muted: boolean;
  quality: QualityLevel;
  layoutMode: LayoutMode;
  gyroEnabled: boolean;
  gyroSupported: boolean;
  arSkyEnabled: boolean;
  craftingOpen: boolean;
  // Stage 2 Navigation, Radar & Combat HUD fields
  helmMode: boolean;
  vesselSpeedKts: number;
  throttlePct: number; // -50..100
  searchlightOn: boolean;
  hasSearchlight: boolean;
  radarRange: number;
  radarBlips: RadarBlip[];
  radarSweepDeg: number;
  barnacleCount: number;
  activeThreatLabel: string | null;
  activeThreatHpPct: number;
  nearbyRuinLabel: string | null;
  // Stage 3 Vertical Flight, Shield, Turrets & Apocalyptic Disasters HUD fields
  altitude: number;
  maxAltitude: number;
  targetAltitude: number;
  cloudDensity: number;
  aboveClouds: boolean;
  overlookCamera: boolean;
  hasAutoTurret: boolean;
  turretsEnabled: boolean;
  hasGreenhouse: boolean;
  hasReconDrone: boolean;
  tsunamiActive: boolean;
  tsunamiDistM: number;
  acidRainActive: boolean;
  leviathanActive: boolean;
  // Screen-space immersive lens effects
  lensRain: number; // 0..1
  lensSplash: number; // 0..1
  lensDamage: number; // 0..1
  lensVitalBlur: number; // 0..1
  lensLightning: number; // 0..1
  lowHpHeartbeat: boolean;
  deathReason: string;
  upgradeFlash: number; // 0..1
  lastCraftSuccess: CraftSuccessNotice | null;
}

const MAX_DEBRIS = 24;
const MAX_RUINS = 6;
const MAX_PROJECTILES = 36;
const MAX_PARTICLES = 900;
const HORIZON_RUINS: readonly { x: number; z: number; yaw: number; scale: number; meshId: string }[] = [
  { x: -165, z: -210, yaw: 0.25, scale: 1.05, meshId: 'horizon_ruin_tower' },
  { x: 185, z: -195, yaw: -0.45, scale: 0.98, meshId: 'horizon_ruin_bridge' },
  { x: -215, z: -65, yaw: 0.75, scale: 0.92, meshId: 'horizon_ruin_rig' },
  { x: 220, z: -20, yaw: -1.3, scale: 0.88, meshId: 'horizon_ruin_tower' },
  { x: -160, z: 165, yaw: 2.1, scale: 0.92, meshId: 'horizon_ruin_bridge' },
  { x: 110, z: 215, yaw: 3.0, scale: 1.0, meshId: 'horizon_ruin_rig' },
];

export class OceanGameController {
  private canvas: HTMLCanvasElement;
  private onSnapshot: (snap: HudSnapshot) => void;
  private renderer: OceanRenderBackend | null = null;
  private sound = new OceanSoundEngine();

  private phase: GamePhase = 'title';
  private stats: PlayerStats = createInitialStats(1);
  private inventory: Inventory = createInitialInventory();
  private progress: SurvivalProgress = createInitialProgress();
  private selectedTool: ToolId = 'hook';
  private quality: QualityLevel = 'high';
  private layoutMode: LayoutMode = 'landscape';
  private gyroEnabled = false;
  private gyroSupported = false;
  private arSkyEnabled = false;
  private craftingOpen = false;
  private deathReason = '';
  private hasSavedGame = false;

  // Stage 2 Vessel Navigation & Ship Systems
  private helmMode = false;
  private cruiseThrottle = 0; // persistent throttle -0.5..1 when in helm mode
  private vesselSpeed = 0; // m/s
  private searchlightOn = false;
  private outOfFuelWarnTimer = 0;
  private radarSweepDeg = 0;

  // Stage 3 Vertical Flight, Shield, Turrets & Apocalyptic Disasters
  private targetAltitude = 0;
  private verticalSpeed = 0;
  private cloudDensity = 0;
  private wasAboveClouds = false;
  private overlookCamera = false;
  private turretsEnabled = true;
  private turretFireTimer = 0;
  private turretYawLeft = 0;
  private turretYawRight = 0;
  private shieldHitCooldown = 0;
  private shieldFlash = 0;
  private tsunamiHornTimer = 0;

  // World & Player kinematic state
  private simTime = 0;
  private hitstopTimer = 0;
  private raftX = 0;
  private raftZ = 0;
  private raftYaw = 0;
  private raftHeaveY = 0;
  private raftPitchX = 0;
  private raftRollZ = 0;
  private impactPitchImpulse = 0;
  private impactRollImpulse = 0;

  private playerLocalX = 0;
  private playerLocalZ = 0.85;
  private playerYaw = 0; // 0 = looking -Z
  private playerPitch = -0.22;
  private walkBobPhase = 0;
  private trauma = 0;

  // Action animations & triggers
  private primaryHeld = false;
  private autocannonBarrelAlt = 0;
  private toolSwingAnim = 0; // 0..1
  private toolCooldown = 0;
  private upgradeFlash = 0;
  private lensSplash = 0;
  private lensDamage = 0;
  private lightningFlash = 0;
  private lightningTimer = 7;
  private autoSaveTimer = 0;
  private toastText: string | null = null;
  private toastTimer = 0;
  private craftSuccessSeq = 0;
  private lastCraftSuccess: CraftSuccessNotice | null = null;
  private interactHint: string | null = null;
  private nearbyRuinLabel: string | null = null;

  // Input states
  private keys = new Set<string>();
  private virtualMoveX = 0;
  private virtualMoveY = 0;
  private isDraggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastGyroAlpha: number | null = null;
  private lastGyroBeta: number | null = null;

  // Entities & Pools
  private debrisPool: DebrisEntity[] = [];
  private ruinPool: RuinEntity[] = [];
  private projectilePool: ProjectileEntity[] = [];
  private barnacles: BarnacleSlot[] = [];
  private barnacleSpawnTimer = 28;
  private acidPools: AcidPoolEntity[] = [];
  private particlePool: ParticleSlot[] = [];
  private particleUploadBuf = new Float32Array(MAX_PARTICLES * 8);
  private particleCursor = 0;

  private hook: HookProjectileState = {
    phase: 'idle',
    charge: 0,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    snaggedIndices: [],
  };
  private shark: SharkEntity;
  private serpent: SerpentEntity;
  private octopus: OctopusEntity;
  private leviathan: LeviathanEntity;
  private waterspout: WaterspoutEntity;
  private tsunami: TsunamiEntity;
  private lightningBolt: LightningBoltVisual;

  // Scratch matrices (zero allocations inside RAF)
  private projMat = createMat4();
  private viewMat = createMat4();
  private vpMat = createMat4();
  private raftMat = createMat4();
  private radarDishMat = createMat4();
  private turretMats = [createMat4(), createMat4()];
  private droneMat = createMat4();
  private shieldRingMat = createMat4();
  private crackMats = [createMat4(), createMat4(), createMat4()];
  private hookMat = createMat4();
  private ropeMat = createMat4();
  private vmMat = createMat4();
  private horizonMats = HORIZON_RUINS.map(() => createMat4());
  private tmpMat = createMat4();
  private worldObjects: RenderObject[] = [];
  private viewModelObjects: RenderObject[] = [];

  // Loop & perf tracking
  private rafId = 0;
  private timeoutId = 0;
  private lastFrameMs = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lastHudPushMs = 0;
  private destroyed = false;
  private resizeObserver: ResizeObserver | null = null;

  // Dev-only programmatic Look-Dev verification overrides (zero player-facing UI)
  private lookdevPreset: LookDevPresetId | null = null;
  private lookdevLightning = 0;
  private lookdevCamera: AuditCameraId | null = null;
  private lookdevFocus: AuditFocusTarget = 'raft_knot';
  private lookdevAuditMode: AuditRenderMode = 0;
  private lookdevFreeze = false;
  private stage1AuditReport: Stage1AuditReport | null = null;

  // Bound event listeners
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onBlurBound: () => void;
  private onDeviceOrientBound: (e: DeviceOrientationEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: () => void;

  constructor(canvas: HTMLCanvasElement, onSnapshot: (snap: HudSnapshot) => void) {
    this.canvas = canvas;
    this.onSnapshot = onSnapshot;
    this.gyroSupported = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;

    if (typeof window !== 'undefined' && window.innerHeight > window.innerWidth) {
      this.layoutMode = 'portrait';
    }

    this.hasSavedGame = this.peekSavedGame() !== null;

    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debrisPool.push({
        active: false,
        type: 'wood',
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        spinSpeed: 0,
        scale: 1,
        snagged: false,
        model: createMat4(),
      });
    }

    for (let i = 0; i < MAX_RUINS; i++) {
      this.ruinPool.push({
        active: false,
        kind: 'buoy',
        x: 0,
        z: 0,
        yaw: 0,
        looted: false,
        model: createMat4(),
      });
    }

    for (let i = 0; i < MAX_PROJECTILES; i++) {
      this.projectilePool.push({
        active: false,
        kind: 'bolt',
        fromPlayer: true,
        damage: 0,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        model: createMat4(),
      });
    }

    for (let i = 0; i < 4; i++) {
      this.barnacles.push({
        active: false,
        localX: 0,
        localZ: 0,
        model: createMat4(),
      });
    }

    for (let i = 0; i < 3; i++) {
      this.acidPools.push({
        active: false,
        localX: 0,
        localZ: 0,
        life: 0,
        model: createMat4(),
      });
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particlePool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 0.2,
        life: 0,
        maxLife: 1,
        r: 1,
        g: 1,
        b: 1,
        alpha: 0,
        gravity: 0,
      });
    }

    this.shark = this.createInitialShark();
    this.serpent = this.createInitialSerpent();
    this.octopus = this.createInitialOctopus();
    this.leviathan = this.createInitialLeviathan();
    this.waterspout = {
      active: false,
      x: 50,
      z: -50,
      vx: 0,
      vz: 0,
      spin: 0,
      model: createMat4(),
    };
    this.tsunami = {
      active: false,
      x: 0,
      z: -240,
      dirX: 0,
      dirZ: 1,
      distance: 240,
      impactChecked: false,
      model: createMat4(),
    };
    this.lightningBolt = {
      active: false,
      x: 0,
      z: -30,
      life: 0,
      model: createMat4(),
    };

    this.seedInitialDebris();
    this.seedInitialRuins();

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onBlurBound = this.clearHeldInputs.bind(this);
    this.onDeviceOrientBound = this.handleDeviceOrientation.bind(this);
    this.onPointerMoveBound = this.handleGlobalPointerMove.bind(this);
    this.onPointerUpBound = this.handleGlobalPointerUp.bind(this);
  }

  async init(autoStart: boolean): Promise<void> {
    const renderer = await createOceanRenderer(this.canvas);
    if (!renderer || this.destroyed) {
      return;
    }
    this.renderer = renderer;
    if (renderer.isSoftwareFallback) {
      this.quality = 'low';
    }

    const meshes = buildAllGameMeshes();
    this.stage1AuditReport = auditStage1Budgets(meshes);
    for (const [id, geom] of Object.entries(meshes)) {
      renderer.uploadMesh(id, geom);
    }

    this.installLookDevHook();

    this.handleResize();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.canvas);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('deviceorientation', this.onDeviceOrientBound);

    if (autoStart) {
      this.startNewGame();
    } else {
      this.setPhase('title');
    }

    this.lastFrameMs = performance.now();
    this.scheduleNextFrame();
  }

  private installLookDevHook(): void {
    if (typeof window === 'undefined') return;
    const syncLookdevBuoyancy = () => {
      const activeStorm = this.lookdevPreset
        ? getLookDevPresetState(this.lookdevPreset, this.lookdevLightning).stormIntensity
        : this.progress.stormIntensity;
      const buoy = computeRaftBuoyancy(
        this.raftX,
        this.raftZ,
        this.raftYaw,
        this.simTime,
        activeStorm,
        this.progress.raftLevel,
        this.stats.hull,
      );
      this.raftHeaveY = buoy.heaveY + (activeStorm > 0.5 ? 0.18 : 0.06);
      this.raftPitchX = buoy.pitchX * 0.65;
      this.raftRollZ = buoy.rollZ * 0.65;
    };

    const api = {
      setPreset: (preset: LookDevPresetId | null, lightningFlash = 0) => {
        this.lookdevPreset = preset;
        this.lookdevLightning = clamp(lightningFlash, 0, 1);
        if (this.lookdevFreeze) {
          syncLookdevBuoyancy();
        }
        this.renderScene();
      },
      setCamera: (camera: AuditCameraId | null, focus?: AuditFocusTarget) => {
        this.lookdevCamera = camera;
        if (focus) this.lookdevFocus = focus;
        this.renderScene();
      },
      setAuditMode: (mode: AuditRenderMode) => {
        this.lookdevAuditMode = mode;
        this.renderScene();
      },
      setStage1Scene: (opts: {
        raftLevel?: 1 | 2;
        tool?: 'hook' | 'spear' | 'hammer';
        sharkBite?: boolean;
        freezeSim?: boolean;
        hideHud?: boolean;
        playerPitch?: number;
        playerYaw?: number;
        preset?: LookDevPresetId | null;
        lightningFlash?: number;
        camera?: AuditCameraId | null;
        focus?: AuditFocusTarget;
        auditMode?: AuditRenderMode;
      }) => {
        if (this.phase !== 'playing') {
          this.startNewGame();
        }
        if (opts.preset !== undefined) {
          this.lookdevPreset = opts.preset;
        }
        if (typeof opts.lightningFlash === 'number') {
          this.lookdevLightning = clamp(opts.lightningFlash, 0, 1);
        }
        if (opts.camera !== undefined) {
          this.lookdevCamera = opts.camera;
        }
        if (opts.focus !== undefined) {
          this.lookdevFocus = opts.focus;
        }
        if (opts.auditMode !== undefined) {
          this.lookdevAuditMode = opts.auditMode;
        }
        if (opts.raftLevel) {
          this.progress.raftLevel = opts.raftLevel;
          this.progress.altitude = 0;
          this.targetAltitude = 0;
          this.cloudDensity = 0;
          this.raftYaw = 0;
          this.playerLocalX = 0;
          this.playerLocalZ = opts.raftLevel === 1 ? 0.55 : 0.72;
        }
        if (opts.tool) {
          this.selectedTool = opts.tool;
        }
        if (typeof opts.playerYaw === 'number') this.playerYaw = opts.playerYaw;
        if (typeof opts.playerPitch === 'number') this.playerPitch = opts.playerPitch;
        const wasFrozen = this.lookdevFreeze;
        if (typeof opts.freezeSim === 'boolean') this.lookdevFreeze = opts.freezeSim;
        if (this.lookdevFreeze) {
          if (this.timeoutId) {
            clearTimeout(this.timeoutId);
            this.timeoutId = 0;
          }
          if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = 0;
          }
          syncLookdevBuoyancy();
        }
        if (typeof opts.hideHud === 'boolean' && typeof document !== 'undefined') {
          document.body.classList.toggle('lookdev-hide-hud', opts.hideHud);
        }
        if (typeof opts.sharkBite === 'boolean') {
          if (opts.sharkBite) {
            const spec = VESSEL_SPECS[this.progress.raftLevel];
            const edgeRadius = spec.halfSpan + 1.85;
            const ang = -Math.PI * 0.28;
            const s = this.shark;
            s.state = 'bite';
            s.hp = 100;
            s.maxHp = 100;
            s.orbitAngle = ang;
            s.x = this.raftX + Math.cos(ang) * edgeRadius;
            s.z = this.raftZ + Math.sin(ang) * edgeRadius;
            const dx = this.raftX - s.x;
            const dz = this.raftZ - s.z;
            s.yaw = Math.atan2(-dx, -dz);
            const activeStorm = this.lookdevPreset
              ? getLookDevPresetState(this.lookdevPreset, this.lookdevLightning).stormIntensity
              : this.progress.stormIntensity;
            const wave = sampleOcean(s.x, s.z, this.simTime, activeStorm);
            s.y = wave.height + 0.14;
            s.jawOpen = 0.52;
            s.tailPhase = 0.6;
            s.hitFlash = 0;
            this.updateSharkMatrices();
          } else {
            this.shark.state = 'hidden';
          }
        }
        this.pushSnapshotNow();
        this.renderScene();
        if (wasFrozen && !this.lookdevFreeze) {
          this.lastFrameMs = performance.now();
          this.scheduleNextFrame();
        }
      },
      reset: () => {
        const wasFrozen = this.lookdevFreeze;
        this.lookdevPreset = null;
        this.lookdevLightning = 0;
        this.lookdevCamera = null;
        this.lookdevAuditMode = 0;
        this.lookdevFreeze = false;
        if (typeof document !== 'undefined') {
          document.body.classList.remove('lookdev-hide-hud');
        }
        if (wasFrozen) {
          this.lastFrameMs = performance.now();
          this.scheduleNextFrame();
        }
      },
      inspect: () => ({
        rendererKind: this.renderer?.kind ?? null,
        raftLevel: this.progress.raftLevel,
        selectedTool: this.selectedTool,
        preset: this.lookdevPreset,
        camera: this.lookdevCamera,
        focus: this.lookdevFocus,
        auditMode: this.lookdevCamera === 'cam04_clay_wire' ? 2 : this.lookdevAuditMode,
        sharkState: this.shark.state,
        stage1Audit: this.stage1AuditReport,
      }),
    };
    (window as unknown as Record<string, unknown>)['__abyssalLookdev'] = api;
  }

  private createInitialShark(): SharkEntity {
    return {
      state: 'hidden',
      hp: 100,
      maxHp: 100,
      x: 24,
      y: -1.5,
      z: -24,
      yaw: 0,
      orbitAngle: -0.9,
      orbitRadius: 11.5,
      stateTimer: 0,
      biteTimer: 0,
      hitFlash: 0,
      jawOpen: 0,
      tailPhase: 0,
      targetEdgeX: 0,
      targetEdgeZ: -1.8,
      respawnTimer: 16,
      bodyMat: createMat4(),
      tailMat: createMat4(),
      jawMat: createMat4(),
    };
  }

  private createInitialSerpent(): SerpentEntity {
    return {
      active: false,
      state: 'hidden',
      hp: 150,
      maxHp: 150,
      x: 28,
      y: -2,
      z: -28,
      yaw: 0,
      orbitAngle: 0.6,
      orbitRadius: 17.5,
      stateTimer: 0,
      hitFlash: 0,
      respawnTimer: 26,
      headMat: createMat4(),
      segMats: [createMat4(), createMat4(), createMat4(), createMat4(), createMat4()],
    };
  }

  private createInitialOctopus(): OctopusEntity {
    const angles = [0.25, Math.PI * 0.5 + 0.25, Math.PI + 0.25, Math.PI * 1.5 + 0.25];
    return {
      active: false,
      phase: 'hidden',
      mantleHp: 220,
      mantleMaxHp: 220,
      mantleX: 0,
      mantleY: -5,
      mantleZ: -14,
      mantleYaw: 0,
      mantleHitFlash: 0,
      phaseTimer: 0,
      respawnTimer: 48,
      tentacles: angles.map((angle, i) => ({
        alive: false,
        hp: 75,
        maxHp: 75,
        angle,
        slamPhase: 0,
        slamTimer: 2.2 + i * 1.1,
        hitFlash: 0,
        worldX: 0,
        worldY: -3,
        worldZ: 0,
        model: createMat4(),
      })),
      mantleMat: createMat4(),
    };
  }

  private createInitialLeviathan(): LeviathanEntity {
    return {
      active: false,
      state: 'hidden',
      hp: 900,
      maxHp: 900,
      x: 0,
      y: -8,
      z: -60,
      yaw: 0,
      orbitAngle: -1.1,
      stateTimer: 0,
      attackTimer: 4.5,
      hitFlash: 0,
      respawnTimer: 36,
      headMat: createMat4(),
      bodyMats: [createMat4(), createMat4(), createMat4(), createMat4(), createMat4()],
      tailMat: createMat4(),
    };
  }

  private seedInitialDebris(): void {
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.respawnDebris(this.debrisPool[i], true, i);
    }
  }

  private respawnDebris(d: DebrisEntity, initialScatter: boolean, seedIdx = 0): void {
    const roll = Math.random();
    const type: DebrisType =
      roll < 0.34
        ? 'wood'
        : roll < 0.58
          ? 'plastic'
          : roll < 0.75
            ? 'rope'
            : roll < 0.90
              ? 'crate'
              : 'fish';
    d.active = true;
    d.type = type;
    d.snagged = false;
    d.yaw = Math.random() * Math.PI * 2;
    d.spinSpeed = (Math.random() - 0.5) * 0.45;
    d.scale = 0.88 + Math.random() * 0.28;

    if (initialScatter) {
      if (seedIdx < 5) {
        d.x = this.raftX + (seedIdx - 2) * 3.4 + (Math.random() - 0.5) * 1.2;
        d.z = this.raftZ - 7.5 - seedIdx * 3.2;
      } else {
        d.x = this.raftX + (Math.random() - 0.5) * 44;
        d.z = this.raftZ - 46 + Math.random() * 58;
        if (Math.hypot(d.x - this.raftX, d.z - this.raftZ) < 5.5) d.z -= 9;
      }
    } else {
      // Spawn ahead of vessel heading when moving, or upstream (-Z) when drifting
      const fwdX = -Math.sin(this.raftYaw);
      const fwdZ = -Math.cos(this.raftYaw);
      const rightX = Math.cos(this.raftYaw);
      const rightZ = -Math.sin(this.raftYaw);
      const ahead = 34 + Math.random() * 24;
      const side = (Math.random() - 0.5) * 42;
      d.x = this.raftX + fwdX * ahead + rightX * side;
      d.z = this.raftZ + fwdZ * ahead + rightZ * side;
    }
  }

  private seedInitialRuins(): void {
    const initialSeeds: { kind: RuinKind; dx: number; dz: number }[] = [
      { kind: 'buoy', dx: -68, dz: -82 },
      { kind: 'buoy', dx: 82, dz: -96 },
      { kind: 'skyscraper', dx: -124, dz: -154 },
      { kind: 'skyscraper', dx: 138, dz: -162 },
      { kind: 'oilrig', dx: -152, dz: 62 },
      { kind: 'research_station', dx: 148, dz: 94 },
    ];
    for (let i = 0; i < MAX_RUINS; i++) {
      const r = this.ruinPool[i];
      const seed = initialSeeds[i];
      r.active = true;
      r.kind = seed.kind;
      r.x = this.raftX + seed.dx;
      r.z = this.raftZ + seed.dz;
      r.yaw = (i * 1.15) % (Math.PI * 2);
      r.looted = false;
    }
    // Immediately populate world matrices so title screen never renders identity-origin ruins
    this.stepRuinsStreaming();
  }

  private recycleRuinAhead(r: RuinEntity): void {
    const fwdX = -Math.sin(this.raftYaw);
    const fwdZ = -Math.cos(this.raftYaw);
    const rightX = Math.cos(this.raftYaw);
    const rightZ = -Math.sin(this.raftYaw);
    const dist = 82 + Math.random() * 92;
    const spread = (Math.random() - 0.5) * 150;
    r.x = this.raftX + fwdX * dist + rightX * spread;
    r.z = this.raftZ + fwdZ * dist + rightZ * spread;
    r.yaw = Math.random() * Math.PI * 2;
    r.looted = false;

    const zone = this.progress.seaZone;
    const roll = Math.random();
    if (zone === 'storm_abyss' || zone === 'sky_frontier' || this.progress.raftLevel >= 7) {
      r.kind = roll < 0.36 ? 'research_station' : roll < 0.68 ? 'oilrig' : roll < 0.88 ? 'skyscraper' : 'buoy';
    } else if (zone === 'sunken_city') {
      r.kind = roll < 0.14 ? 'research_station' : roll < 0.36 ? 'oilrig' : roll < 0.76 ? 'skyscraper' : 'buoy';
    } else {
      r.kind = roll < 0.16 ? 'oilrig' : roll < 0.48 ? 'skyscraper' : 'buoy';
    }
  }

  private getRuinDisplayName(kind: RuinKind): string {
    if (kind === 'buoy') return '廢棄浮標 (T2)';
    if (kind === 'skyscraper') return '沉沒高樓 (T2/T3)';
    if (kind === 'oilrig') return '廢棄鑽油平台 (T3 藍圖)';
    return '浮空研究站殘骸 (T4 失落科技)';
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    if (typeof document !== 'undefined') {
      document.body.dataset['state'] = phase;
    }
    this.sound.setPaused(phase === 'paused');
    if (phase !== 'playing') {
      this.clearHeldInputs();
      this.craftingOpen = false;
      if (typeof document !== 'undefined' && document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    }
    this.pushSnapshotNow();
  }

  // === Public Actions wired to Angular UI ===

  startNewGame(): void {
    this.sound.unlock();
    this.stats = createInitialStats(1);
    this.inventory = createInitialInventory();
    this.progress = createInitialProgress();
    this.selectedTool = 'hook';
    this.helmMode = false;
    this.cruiseThrottle = 0;
    this.vesselSpeed = 0;
    this.searchlightOn = false;
    this.targetAltitude = 0;
    this.verticalSpeed = 0;
    this.cloudDensity = 0;
    this.wasAboveClouds = false;
    this.overlookCamera = false;
    this.turretsEnabled = true;
    this.shieldHitCooldown = 0;
    this.shieldFlash = 0;
    this.playerLocalX = 0;
    this.playerLocalZ = 0.85;
    this.playerYaw = 0;
    this.playerPitch = -0.22;
    this.raftX = 0;
    this.raftZ = 0;
    this.raftYaw = 0;
    this.hook.phase = 'idle';
    this.hook.charge = 0;
    this.shark = this.createInitialShark();
    this.serpent = this.createInitialSerpent();
    this.octopus = this.createInitialOctopus();
    this.leviathan = this.createInitialLeviathan();
    this.waterspout.active = false;
    this.tsunami.active = false;
    this.lightningBolt.active = false;
    for (const b of this.barnacles) b.active = false;
    for (const ap of this.acidPools) ap.active = false;
    for (const pr of this.projectilePool) pr.active = false;
    this.seedInitialDebris();
    this.seedInitialRuins();
    this.deathReason = '';
    this.craftingOpen = false;
    this.lastCraftSuccess = null;
    this.showToast('歡迎來到末日海洋 — 從破舊木筏起步，一路進化建造終極空天母艦！');
    this.setPhase('playing');
  }

  continueSavedGame(): void {
    this.sound.unlock();
    const saved = this.peekSavedGame();
    if (!saved) {
      this.startNewGame();
      return;
    }
    this.applySavePayload(saved);
    this.lastCraftSuccess = null;
    const spec = VESSEL_SPECS[saved.progress.raftLevel];
    this.showToast(`已載入第 ${saved.progress.dayCount} 天存檔（Lv.${saved.progress.raftLevel} ${spec.name}）`);
    this.setPhase('playing');
  }

  resumeGame(): void {
    this.sound.unlock();
    if (this.phase === 'paused') {
      this.setPhase('playing');
    }
  }

  pauseGame(): void {
    if (this.phase === 'playing') {
      this.saveToLocalStorage();
      this.setPhase('paused');
    }
  }

  returnToTitle(): void {
    this.saveToLocalStorage();
    this.hasSavedGame = this.peekSavedGame() !== null;
    this.setPhase('title');
  }

  respawnOnRaft(): void {
    this.sound.unlock();
    applyRespawnPenalty(this.stats, this.inventory, this.progress);
    this.shark = this.createInitialShark();
    this.serpent = this.createInitialSerpent();
    this.octopus = this.createInitialOctopus();
    this.leviathan = this.createInitialLeviathan();
    this.waterspout.active = false;
    this.tsunami.active = false;
    for (const ap of this.acidPools) ap.active = false;
    this.hook.phase = 'idle';
    this.vesselSpeed = 0;
    this.cruiseThrottle = 0;
    this.deathReason = '';
    this.saveToLocalStorage();
    this.showToast('已消耗部分物資於載具甲板緊急重生！');
    this.setPhase('playing');
  }

  selectTool(tool: ToolId): void {
    this.sound.unlock();
    if (!isToolUnlocked(tool, this.progress.raftLevel)) {
      const req = tool === 'crossbow' ? 3 : tool === 'harpoon' ? 5 : tool === 'autocannon' ? 6 : 7;
      this.showToast(`需先將載具升級至 Lv.${req} 才能使用此武裝`);
      return;
    }
    if (this.selectedTool === tool) return;
    this.selectedTool = tool;
    this.sound.playUiClick();
    this.primaryHeld = false;
    if (this.hook.phase === 'charging') {
      this.hook.phase = 'idle';
      this.hook.charge = 0;
    }
    this.pushSnapshotNow();
  }

  playUiClick(): void {
    this.sound.unlock();
    this.sound.playUiClick();
  }

  playUiTab(): void {
    this.sound.unlock();
    this.sound.playUiTab();
  }

  cycleTool(): void {
    const order: ToolId[] = ['hook', 'spear', 'hammer', 'crossbow', 'harpoon', 'autocannon', 'railgun'];
    const unlocked = order.filter((t) => isToolUnlocked(t, this.progress.raftLevel));
    const idx = (unlocked.indexOf(this.selectedTool) + 1) % unlocked.length;
    this.selectTool(unlocked[idx]);
  }

  toggleHelmMode(): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    if (this.progress.raftLevel < 2) {
      this.showToast('破舊木筏沒有船舵，升級至 Lv.2+ 或 Lv.3 雙體救生艇即可操舵航行！');
      return;
    }
    this.helmMode = !this.helmMode;
    this.sound.playUiClick();
    if (this.helmMode) {
      // Position player at helm station facing bow
      this.playerLocalX = 0;
      this.playerLocalZ = this.progress.raftLevel >= 5 ? 0.55 : -0.6;
      this.playerYaw = this.raftYaw;
      this.showToast('已切換【操舵航行模式】：W/S 油門 · A/D 轉向 · R/F 昇降 · [H] 步行');
    } else {
      this.cruiseThrottle = 0;
      this.showToast('已切換【甲板步行模式】');
    }
    this.pushSnapshotNow();
  }

  setThrottlePreset(val: number): void {
    if (this.progress.raftLevel < 2) return;
    this.sound.unlock();
    this.sound.playUiClick();
    this.helmMode = true;
    this.cruiseThrottle = clamp(val, -0.5, 1);
    this.pushSnapshotNow();
  }

  setAltitudePreset(meters: number): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    const spec = VESSEL_SPECS[this.progress.raftLevel];
    if (spec.maxAltitude <= 0) {
      this.showToast('升級至 Lv.9 浮空巡洋艦或 Lv.10 空天母艦即可垂直昇空！');
      return;
    }
    this.sound.playUiClick();
    const clamped = clamp(meters, 0, spec.maxAltitude);
    this.targetAltitude = clamped;
    if (clamped >= 110) {
      this.showToast(`空天母艦全推力垂直起飛！目標平流層雲海 ${Math.round(clamped)}m！`);
    } else if (clamped >= 15) {
      this.showToast(`反重力引擎啟動：低空懸浮巡航 ${Math.round(clamped)}m`);
    } else {
      this.showToast('反重力緩降程序啟動：返回海面 0m');
    }
    this.pushSnapshotNow();
  }

  nudgeAltitude(delta: number): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    const spec = VESSEL_SPECS[this.progress.raftLevel];
    if (spec.maxAltitude <= 0) return;
    this.targetAltitude = clamp(this.targetAltitude + delta, 0, spec.maxAltitude);
    this.pushSnapshotNow();
  }

  toggleOverlookCamera(): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    if (this.progress.raftLevel < 7) {
      this.showToast('升級至 Lv.7+ 巨艦或 Lv.10 空天母艦即可切換高空俯瞰視角 [V]');
      return;
    }
    this.overlookCamera = !this.overlookCamera;
    this.sound.playUiClick();
    this.showToast(
      this.overlookCamera
        ? '已切換【高空俯瞰視角 [V]】：拖曳環繞觀賞巨艦與雲海，按 [V] 返回艦橋第一人稱'
        : '已返回【第一人稱艦橋視角】',
    );
    this.pushSnapshotNow();
  }

  toggleAutoTurrets(): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    if (!VESSEL_SPECS[this.progress.raftLevel].hasAutoTurret) {
      this.showToast('升級至 Lv.7 末日驅逐艦即可啟用艦載半自動防衛砲台 [T]');
      return;
    }
    this.turretsEnabled = !this.turretsEnabled;
    this.sound.playUiClick();
    this.showToast(this.turretsEnabled ? '半自動防衛砲台：已啟動自由索敵開火' : '半自動防衛砲台：已切換待機');
    this.pushSnapshotNow();
  }

  toggleSearchlight(): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    if (!VESSEL_SPECS[this.progress.raftLevel].hasSearchlight) {
      this.showToast('升級至 Lv.5 改裝鋼鐵漁船即可解鎖船頭強光探照燈');
      return;
    }
    this.searchlightOn = !this.searchlightOn;
    this.sound.playUiClick();
    this.showToast(this.searchlightOn ? '船頭探照燈：已開啟' : '船頭探照燈：已關閉');
    this.pushSnapshotNow();
  }

  toggleCrafting(force?: boolean): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    const next = force !== undefined ? force : !this.craftingOpen;
    if (next !== this.craftingOpen) {
      if (next) {
        this.sound.playUiOpen();
      } else {
        this.sound.playUiClose();
      }
    }
    this.craftingOpen = next;
    if (this.craftingOpen) {
      this.clearHeldInputs();
    }
    this.pushSnapshotNow();
  }

  craftRecipe(id: CraftRecipe['id']): void {
    this.sound.unlock();
    const res = executeCraftRecipe(id, this.inventory, this.stats, this.progress);
    if (!res.ok) {
      this.showToast(res.reason ?? '無法合成');
      return;
    }
    if (res.upgradedTo) {
      const lv = res.upgradedTo;
      const spec = VESSEL_SPECS[lv];
      this.upgradeFlash = 1.0;
      this.trauma = Math.min(1, this.trauma + 0.52);
      this.sound.playUpgradeFanfare();
      this.spawnBurst(this.raftX, this.raftHeaveY + 1.2, this.raftZ, 48, [0.42, 0.92, 1.0], 5.4);
      if (lv >= 5) {
        this.searchlightOn = true;
      }
      if (lv >= 7) {
        this.turretsEnabled = true;
      }
      if (lv === 3) this.selectedTool = 'crossbow';
      if (lv === 5) this.selectedTool = 'harpoon';
      if (lv === 6) this.selectedTool = 'autocannon';
      if (lv === 7 || lv === 10) this.selectedTool = 'railgun';

      const unlockMsg: Record<VesselLevel, string> = {
        1: '',
        2: '載具進化完成！Lv.2 加固木筏解鎖淨水器、營火烤架與木槳操舵！',
        3: '進化完成！Lv.3 雙體救生艇解鎖風帆航行 [H]、自動打撈網與 [4] 十字弓！',
        4: '進化完成！Lv.4 廢土機動艇解鎖柴油高速引擎與船緣反傷尖刺！',
        5: '進化完成！Lv.5 改裝鋼鐵漁船解鎖避雷駕駛艙、探照燈 [L]、聲納雷達與 [5] 重型魚叉砲！',
        6: '進化完成！Lv.6 裝甲巡邏艦解鎖廣域雷達與 [6] 雙聯裝旋轉機砲塔！',
        7: '巨艦就緒！Lv.7 末日驅逐艦解鎖半自動防衛砲台 [T]、高空視角 [V] 與 [7] 電磁軌道砲！',
        8: '要塞落成！Lv.8 鋼鐵要塞艦解鎖 180 點能量護盾、水耕溫室與偵察無人機！',
        9: '反重力浮空！Lv.9 浮空巡洋艦啟動 0→28m 低空懸浮 [R/F] 與 300 點高能護盾！',
        10: '終極奇蹟完工！Lv.10 空天母艦解鎖 165m 衝破雲層垂直昇降 [R/F] 與高空俯瞰視角 [V]！',
      };
      const detailText = unlockMsg[lv] || `已升級至 Lv.${lv} ${spec.name}`;
      this.showToast(detailText);
      this.craftSuccessSeq += 1;
      this.lastCraftSuccess = {
        id: this.craftSuccessSeq,
        title: lv >= 9 ? '空天艦體進化完成' : '艦體進化完成',
        rewardLabel: `LV.${lv} ${spec.name}`,
        detail: detailText,
        kind: lv >= 9 ? 'skycarrier' : 'vessel',
        isUpgrade: true,
      };
      this.craftingOpen = false;
    } else {
      this.sound.playPickup();
      const craftMeta: Record<
        string,
        { reward: string; detail: string; kind: CraftSuccessNotice['kind'] }
      > = {
        purify_water: { reward: '+1 淨水', detail: '蒸餾過濾完成，已存入物資艙', kind: 'water' },
        cook_fish: { reward: '+1 烤魚', detail: '營火烘烤完成，可於道具列快速食用', kind: 'food' },
        craft_rope: { reward: '+2 麻繩', detail: '纖維編織完成，已存入物資艙', kind: 'rope' },
        craft_bolts: { reward: '+6 弩箭', detail: '十字弓箭／魚叉彈削製完成', kind: 'ammo' },
        craft_shells: { reward: '+24 機砲彈', detail: '艦載雙聯機砲彈鏈壓製完成', kind: 'ammo' },
        craft_rail_cells: { reward: '+8 磁軌彈芯', detail: '高能電磁軌道砲彈芯充能完成', kind: 'ammo' },
      };
      const meta = craftMeta[id] ?? { reward: '製作完成', detail: '已存入物資艙', kind: 'rope' };
      this.showToast(`${meta.reward} · ${meta.detail}`);
      this.craftSuccessSeq += 1;
      this.lastCraftSuccess = {
        id: this.craftSuccessSeq,
        title: '合成成功',
        rewardLabel: meta.reward,
        detail: meta.detail,
        kind: meta.kind,
        isUpgrade: false,
      };
    }
    this.saveToLocalStorage();
    this.pushSnapshotNow();
  }

  consumeFoodOrWater(item: 'cookedFish' | 'rawFish' | 'cleanWater'): void {
    this.sound.unlock();
    const res = consumeItem(item, this.inventory, this.stats);
    this.showToast(res.message);
    if (res.ok) {
      this.sound.playConsume(item === 'cleanWater' ? 'water' : 'food');
      this.saveToLocalStorage();
    }
    this.pushSnapshotNow();
  }

  toggleMute(): void {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.isMuted());
    this.pushSnapshotNow();
  }

  setQuality(q: QualityLevel): void {
    this.quality = q;
    this.renderer?.setQuality(q);
    this.handleResize();
    this.pushSnapshotNow();
  }

  setLayoutMode(mode: LayoutMode): void {
    this.layoutMode = mode;
    this.pushSnapshotNow();
  }

  async toggleGyroscope(): Promise<void> {
    if (!this.gyroSupported) {
      this.showToast('此裝置瀏覽器未支援陀螺儀感測器');
      return;
    }
    if (this.gyroEnabled) {
      this.gyroEnabled = false;
      this.lastGyroAlpha = null;
      this.lastGyroBeta = null;
      this.showToast('已關閉陀螺儀體感視角');
      this.pushSnapshotNow();
      return;
    }

    const DOE = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DOE.requestPermission === 'function') {
      try {
        const perm = await DOE.requestPermission();
        if (perm !== 'granted') {
          this.showToast('未取得 iOS 陀螺儀權限');
          return;
        }
      } catch {
        this.showToast('陀螺儀權限請求失敗');
        return;
      }
    }
    this.gyroEnabled = true;
    this.lastGyroAlpha = null;
    this.lastGyroBeta = null;
    this.showToast('已啟用陀螺儀體感環顧');
    this.pushSnapshotNow();
  }

  exportSaveCode(): string {
    const payload = this.buildSavePayload();
    this.saveToLocalStorage();
    return serializeSaveCode(payload);
  }

  importSaveCode(code: string): boolean {
    const payload = deserializeSaveCode(code);
    if (!payload) {
      this.showToast('存檔代碼無效或格式錯誤');
      return false;
    }
    this.applySavePayload(payload);
    this.saveToLocalStorage();
    const spec = VESSEL_SPECS[payload.progress.raftLevel];
    this.showToast(`已成功匯入存檔（第 ${payload.progress.dayCount} 天 · Lv.${payload.progress.raftLevel} ${spec.name}）`);
    this.setPhase('playing');
    return true;
  }

  // === Direct Input Hooks (Canvas & Mobile Controls) ===

  setVirtualMove(x: number, y: number): void {
    this.virtualMoveX = clamp(x, -1, 1);
    this.virtualMoveY = clamp(y, -1, 1);
  }

  addLookDelta(dx: number, dy: number): void {
    if (this.phase !== 'playing' || this.craftingOpen) return;
    const sens = 0.0044;
    this.playerYaw -= dx * sens;
    this.playerPitch = clamp(this.playerPitch - dy * sens, -1.18, 1.05);
  }

  onCanvasPointerDown(e: PointerEvent): void {
    if (this.phase !== 'playing' || this.craftingOpen) return;
    this.sound.unlock();
    if (e.button === 0) {
      this.isDraggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  }

  onPrimaryActionDown(): void {
    if (this.phase !== 'playing' || this.craftingOpen) return;
    this.sound.unlock();
    this.primaryHeld = true;
    if (this.selectedTool === 'hook') {
      if (this.hook.phase === 'idle') {
        this.hook.phase = 'charging';
        this.hook.charge = 0.18;
      }
    } else if (this.selectedTool === 'spear') {
      this.performSpearAttack();
    } else if (this.selectedTool === 'hammer') {
      this.performHammerRepair();
    } else if (this.selectedTool === 'crossbow') {
      this.fireRangedWeapon('crossbow');
    } else if (this.selectedTool === 'harpoon') {
      this.fireRangedWeapon('harpoon');
    } else if (this.selectedTool === 'autocannon') {
      this.fireRangedWeapon('autocannon');
    } else if (this.selectedTool === 'railgun') {
      this.fireRangedWeapon('railgun');
    }
  }

  onPrimaryActionUp(): void {
    this.primaryHeld = false;
    if (this.phase !== 'playing') return;
    if (this.selectedTool === 'hook' && this.hook.phase === 'charging') {
      this.launchHook();
    }
  }

  triggerInteract(): void {
    if (this.phase !== 'playing' || this.craftingOpen) return;
    this.sound.unlock();

    // 1. Check nearby Explorable Sea Ruin within 22m
    const ruin = this.findNearestLootableRuin(22);
    if (ruin) {
      this.lootRuin(ruin);
      return;
    }

    // 2. Scrape parasitic barnacles if any are clinging to the hull
    if (this.tryScrapeBarnacle()) {
      return;
    }

    // 3. Check nearby floating debris within direct hand-grab reach (4.2m)
    const pWorld = this.getPlayerWorldXZ();
    let closestIdx = -1;
    let closestDist = 4.4;
    for (let i = 0; i < this.debrisPool.length; i++) {
      const d = this.debrisPool[i];
      if (!d.active || d.snagged) continue;
      const dist = Math.hypot(d.x - pWorld[0], d.z - pWorld[1]);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    }
    if (closestIdx >= 0) {
      this.collectDebris(this.debrisPool[closestIdx]);
      return;
    }

    // 4. Check Lv.2+ raft facilities (Purifier / Campfire)
    if (this.progress.raftLevel >= 2) {
      const distPurifier = Math.hypot(this.playerLocalX - -1.45, this.playerLocalZ - 1.35);
      const distCampfire = Math.hypot(this.playerLocalX - 1.42, this.playerLocalZ - 1.28);
      if (distPurifier < 1.85) {
        this.craftRecipe('purify_water');
        return;
      }
      if (distCampfire < 1.85) {
        this.craftRecipe('cook_fish');
        return;
      }
    }

    // Fallback: open crafting panel
    this.toggleCrafting(true);
  }

  private handleGlobalPointerMove(e: PointerEvent): void {
    if (!this.isDraggingLook) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.addLookDelta(dx, dy);
  }

  private handleGlobalPointerUp(): void {
    this.isDraggingLook = false;
  }

  private handleDeviceOrientation(e: DeviceOrientationEvent): void {
    if (!this.gyroEnabled || this.phase !== 'playing' || this.craftingOpen) return;
    if (e.alpha === null || e.beta === null) return;
    if (this.lastGyroAlpha !== null && this.lastGyroBeta !== null) {
      let dAlpha = e.alpha - this.lastGyroAlpha;
      if (dAlpha > 180) dAlpha -= 360;
      if (dAlpha < -180) dAlpha += 360;
      const dBeta = e.beta - this.lastGyroBeta;
      this.playerYaw += dAlpha * (Math.PI / 180) * 0.9;
      this.playerPitch = clamp(
        this.playerPitch + dBeta * (Math.PI / 180) * 0.65,
        -1.15,
        1.05,
      );
    }
    this.lastGyroAlpha = e.alpha;
    this.lastGyroBeta = e.beta;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement
    ) {
      return;
    }
    const code = e.code;

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.startNewGame();
      }
      return;
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      e.preventDefault();
      if (this.craftingOpen) {
        this.toggleCrafting(false);
      } else if (this.phase === 'playing') {
        this.pauseGame();
      } else if (this.phase === 'paused') {
        this.resumeGame();
      }
      return;
    }

    if (this.phase !== 'playing') return;

    if (code === 'KeyB' || code === 'Tab') {
      e.preventDefault();
      this.toggleCrafting();
      return;
    }

    if (this.craftingOpen) return;

    if (code === 'Digit1') this.selectTool('hook');
    if (code === 'Digit2') this.selectTool('spear');
    if (code === 'Digit3') this.selectTool('hammer');
    if (code === 'Digit4') this.selectTool('crossbow');
    if (code === 'Digit5') this.selectTool('harpoon');
    if (code === 'Digit6') this.selectTool('autocannon');
    if (code === 'Digit7') this.selectTool('railgun');
    if (code === 'KeyH') this.toggleHelmMode();
    if (code === 'KeyL') this.toggleSearchlight();
    if (code === 'KeyV') this.toggleOverlookCamera();
    if (code === 'KeyT') this.toggleAutoTurrets();
    if (code === 'KeyE') this.triggerInteract();
    if (code === 'KeyF' && VESSEL_SPECS[this.progress.raftLevel].maxAltitude <= 0) {
      this.triggerInteract();
    }

    if (code === 'Space' && !e.repeat) {
      e.preventDefault();
      this.onPrimaryActionDown();
    }

    this.keys.add(code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (e.code === 'Space' && this.phase === 'playing') {
      this.onPrimaryActionUp();
    }
  }

  private clearHeldInputs(): void {
    this.keys.clear();
    this.virtualMoveX = 0;
    this.virtualMoveY = 0;
    this.isDraggingLook = false;
    this.primaryHeld = false;
    if (this.hook.phase === 'charging') {
      this.hook.phase = 'idle';
      this.hook.charge = 0;
    }
  }

  // === Core Combat, Ranged Weapons, Hook, Ruins & Repair Actions ===

  private launchHook(): void {
    if (this.stats.stamina < 8) {
      this.hook.phase = 'idle';
      this.hook.charge = 0;
      this.showToast('體力不足，無法投擲鉤爪');
      return;
    }
    this.stats.stamina = clamp(this.stats.stamina - 10, 0, 100);
    const charge = clamp(this.hook.charge, 0.2, 1);
    const camPos = this.getCameraWorldPos();
    const fwd = this.getLookForward();
    const speed = lerp(11.5, 23.5, charge);

    this.hook.phase = 'flying';
    this.hook.charge = 0;
    this.hook.x = camPos[0] + fwd[0] * 0.9;
    this.hook.y = camPos[1] + fwd[1] * 0.9 - 0.15;
    this.hook.z = camPos[2] + fwd[2] * 0.9;
    this.hook.vx = fwd[0] * speed;
    this.hook.vy = fwd[1] * speed + lerp(3.4, 6.2, charge);
    this.hook.vz = fwd[2] * speed;
    this.hook.snaggedIndices = [];
    this.toolSwingAnim = 1.0;

    this.sound.playHookCast(charge);
  }

  private fireRangedWeapon(weapon: 'crossbow' | 'harpoon' | 'autocannon' | 'railgun'): void {
    if (this.toolCooldown > 0) return;

    if (weapon === 'crossbow' || weapon === 'harpoon') {
      if (this.inventory.bolts < 1) {
        this.showToast('十字弓箭／魚叉彈耗盡！請按 [B] 開啟工藝台製作彈藥');
        return;
      }
      this.inventory.bolts -= 1;
    } else if (weapon === 'autocannon') {
      if (this.inventory.shells < 1) {
        this.showToast('艦載機砲彈藥耗盡！請按 [B] 開啟工藝台壓製彈鏈');
        return;
      }
      this.inventory.shells -= 1;
    } else {
      if (this.inventory.railCells < 1) {
        this.showToast('高能磁軌彈芯耗盡！請按 [B] 開啟工藝台充能彈芯');
        return;
      }
      this.inventory.railCells -= 1;
    }

    const slot = this.projectilePool.find((p) => !p.active);
    if (!slot) return;

    const camPos = this.getCameraWorldPos();
    const fwd = this.getLookForward();
    const rightX = Math.cos(this.playerYaw);
    const rightZ = -Math.sin(this.playerYaw);

    let speed = 42;
    let dmg = 44;
    let sideOff = 0.20;
    if (weapon === 'crossbow') {
      this.toolCooldown = 0.52;
      this.toolSwingAnim = 1.0;
      this.trauma = Math.min(1, this.trauma + 0.08);
      this.sound.playCrossbowFire();
      speed = 46;
      dmg = 44;
    } else if (weapon === 'harpoon') {
      this.toolCooldown = 0.92;
      this.toolSwingAnim = 1.0;
      this.trauma = Math.min(1, this.trauma + 0.24);
      this.sound.playHarpoonFire();
      speed = 54;
      dmg = 92;
    } else if (weapon === 'autocannon') {
      this.toolCooldown = 0.13;
      this.toolSwingAnim = 0.72;
      this.trauma = Math.min(1, this.trauma + 0.12);
      this.autocannonBarrelAlt = 1 - this.autocannonBarrelAlt;
      sideOff = this.autocannonBarrelAlt === 0 ? -0.14 : 0.14;
      this.sound.playAutocannonFire();
      speed = 76;
      dmg = 28;
    } else {
      this.toolCooldown = 0.85;
      this.toolSwingAnim = 1.0;
      this.trauma = Math.min(1, this.trauma + 0.36);
      this.sound.playRailgunFire();
      speed = 138;
      dmg = 175;
      sideOff = 0.16;
    }

    slot.active = true;
    slot.kind =
      weapon === 'crossbow'
        ? 'bolt'
        : weapon === 'harpoon'
          ? 'harpoon'
          : weapon === 'autocannon'
            ? 'shell'
            : 'rail';
    slot.fromPlayer = true;
    slot.damage = dmg;
    slot.x = camPos[0] + fwd[0] * 1.15 + rightX * sideOff;
    slot.y = camPos[1] + fwd[1] * 1.15 - 0.12;
    slot.z = camPos[2] + fwd[2] * 1.15 + rightZ * sideOff;
    slot.vx = fwd[0] * speed;
    slot.vy = fwd[1] * speed + (weapon === 'crossbow' ? 1.4 : weapon === 'harpoon' ? 0.9 : 0.0);
    slot.vz = fwd[2] * speed;
    slot.life = weapon === 'railgun' ? 2.8 : 2.4;

    // Muzzle flash sparks
    const flashColor: [number, number, number] = weapon === 'railgun' ? [0.28, 0.94, 1.0] : [1.0, 0.78, 0.28];
    this.spawnBurst(slot.x, slot.y, slot.z, weapon === 'railgun' ? 18 : weapon === 'autocannon' ? 6 : 10, flashColor, weapon === 'railgun' ? 5.2 : 3.2);
    this.pushSnapshotNow();
  }

  private performSpearAttack(): void {
    if (this.toolCooldown > 0) return;
    if (this.stats.stamina < 10) {
      this.showToast('體力不足，無法刺擊');
      return;
    }
    this.stats.stamina = clamp(this.stats.stamina - 12, 0, 100);
    this.toolSwingAnim = 1.0;
    this.toolCooldown = 0.42;
    this.sound.playSpearThrust();

    const camPos = this.getCameraWorldPos();
    const fwd = this.getLookForward();

    // 1. Check melee hit against Giant Octopus Tentacles
    if (this.octopus.active && this.octopus.phase === 'tentacles') {
      for (const t of this.octopus.tentacles) {
        if (!t.alive) continue;
        const dx = t.worldX - camPos[0];
        const dz = t.worldZ - camPos[2];
        const dist = Math.hypot(dx, dz);
        const dot = (dx * fwd[0] + dz * fwd[2]) / Math.max(dist, 0.001);
        if (dist < 7.2 && dot > 0.35) {
          this.damageOctopusTentacle(t, 36);
          return;
        }
      }
    }

    // 2. Check hit against Mutant Shark
    if (
      this.shark.state === 'circle' ||
      this.shark.state === 'telegraph' ||
      this.shark.state === 'bite'
    ) {
      const dx = this.shark.x - camPos[0];
      const dy = this.shark.y + 0.2 - camPos[1];
      const dz = this.shark.z - camPos[2];
      const dist = Math.hypot(dx, dy, dz);
      const dot = (dx * fwd[0] + dy * fwd[1] + dz * fwd[2]) / Math.max(dist, 0.001);

      if (dist < 6.8 && dot > 0.45) {
        const isWeakpoint = this.shark.state === 'telegraph' || this.shark.state === 'bite';
        this.damageShark(isWeakpoint ? 38 : 24, isWeakpoint, '木矛');
        return;
      }
    }

    // 3. Scrape parasitic barnacles
    if (this.tryScrapeBarnacle()) {
      return;
    }

    // 4. Spear nearby fish
    const pWorld = this.getPlayerWorldXZ();
    for (const d of this.debrisPool) {
      if (!d.active || d.type !== 'fish') continue;
      if (Math.hypot(d.x - pWorld[0], d.z - pWorld[1]) < 4.5) {
        this.collectDebris(d);
        return;
      }
    }
  }

  private performHammerRepair(): void {
    if (this.toolCooldown > 0) return;
    this.toolSwingAnim = 1.0;
    this.toolCooldown = 0.48;

    // Scrape clinging barnacles first if present!
    if (this.tryScrapeBarnacle()) {
      return;
    }

    const res = repairRaftHull(this.inventory, this.stats, this.progress.raftLevel);
    if (res.ok) {
      this.sound.playHammerRepair();
      const camPos = this.getCameraWorldPos();
      const fwd = this.getLookForward();
      this.spawnBurst(
        camPos[0] + fwd[0] * 1.1,
        this.raftHeaveY + 0.25,
        camPos[2] + fwd[2] * 1.1,
        14,
        [0.72, 0.54, 0.30],
        2.6,
      );
      this.saveToLocalStorage();
    }
    this.showToast(res.message);
    this.pushSnapshotNow();
  }

  private tryScrapeBarnacle(): boolean {
    const active = this.barnacles.find((b) => b.active);
    if (!active) return false;
    active.active = false;
    this.sound.playBarnacleScrape();
    const cosY = Math.cos(this.raftYaw);
    const sinY = Math.sin(this.raftYaw);
    const wx = this.raftX + active.localX * cosY + active.localZ * sinY;
    const wz = this.raftZ - active.localX * sinY + active.localZ * cosY;
    this.spawnBurst(wx, this.raftHeaveY + 0.3, wz, 16, [0.85, 0.36, 0.28], 3.2);
    const remaining = this.countActiveBarnacles();
    if (Math.random() < 0.5) {
      this.inventory.scrapSteel += 1;
      this.showToast(`已清除 1 處寄生藤壺（剩餘 ${remaining}）· 刮下廢鋼板 ×1`);
    } else {
      this.showToast(`已清除 1 處寄生藤壺（剩餘 ${remaining}），船速與耐久腐蝕減緩！`);
    }
    this.pushSnapshotNow();
    return true;
  }

  private countActiveBarnacles(): number {
    let c = 0;
    for (const b of this.barnacles) {
      if (b.active) c++;
    }
    return c;
  }

  private findNearestLootableRuin(maxDist: number): RuinEntity | null {
    let best: RuinEntity | null = null;
    let bestD = maxDist;
    for (const r of this.ruinPool) {
      if (!r.active || r.looted) continue;
      const d = Math.hypot(r.x - this.raftX, r.z - this.raftZ);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  }

  private lootRuin(r: RuinEntity): void {
    r.looted = true;
    this.progress.ruinsExplored += 1;
    this.sound.playLootRuin();
    this.spawnBurst(r.x, 3.0, r.z, 34, [0.30, 0.92, 0.98], 5.2);

    if (r.kind === 'buoy') {
      this.inventory.scrapSteel += 3;
      this.inventory.copperWire += 2;
      this.inventory.gear += 2;
      this.inventory.rubber += 1;
      this.inventory.fuel += 2;
      this.showToast('搜刮廢棄浮標完成！廢鋼×3 · 銅線×2 · 齒輪×2 · 橡膠×1 · 燃油×2');
    } else if (r.kind === 'skyscraper') {
      this.inventory.scrapSteel += 4;
      this.inventory.copperWire += 3;
      this.inventory.gear += 2;
      this.inventory.gunpowder += 2;
      this.inventory.fuel += 2;
      this.inventory.circuitBoard += 1;
      this.inventory.titanium += 1;
      this.showToast('搜刮沉沒高樓完成！廢鋼×4 · 銅線×3 · 火藥×2 · 電路板×1 · 鈦合金×1');
    } else if (r.kind === 'oilrig') {
      this.inventory.scrapSteel += 4;
      this.inventory.fuel += 4;
      this.inventory.gunpowder += 2;
      this.inventory.titanium += 3;
      this.inventory.circuitBoard += 2;
      this.inventory.optics += 1;
      this.inventory.blueprintT3 += 1;
      this.showToast('攻克廢棄鑽油平台！獲得 鈦合金×3 · 電路板×2 · 光學鏡片×1 · T3 藍圖×1！');
    } else {
      this.inventory.titanium += 5;
      this.inventory.circuitBoard += 3;
      this.inventory.optics += 2;
      this.inventory.antigravCore += 2;
      this.inventory.fusionCell += 2;
      this.inventory.carrierBlueprint += 1;
      this.inventory.railCells += 6;
      this.showToast('攻克浮空研究站殘骸！獲得 反重力核心×2 · 核融合電池×2 · 空天母艦藍圖×1！');
    }
    this.saveToLocalStorage();
    this.pushSnapshotNow();
  }

  private applyHullDamage(rawDamage: number): { shieldAbsorbed: number; hullDamage: number } {
    const res = applyDamageWithShield(this.stats, rawDamage, false);
    if (res.shieldAbsorbed > 0) {
      this.shieldHitCooldown = 5.0;
      this.shieldFlash = 1.0;
      this.sound.playShieldHit();
      if (res.shieldBroken) {
        this.showToast('⚡ 艦載能量護盾已過載破裂！5 秒脫戰後自動充能');
      }
    }
    return res;
  }

  private damageLeviathan(baseDmg: number, isHeadCrit: boolean, sourceName: string): void {
    const dmg = isHeadCrit ? Math.round(baseDmg * 1.55) : baseDmg;
    this.leviathan.hp -= dmg;
    this.leviathan.hitFlash = 1.0;
    this.hitstopTimer = 0.045;
    this.trauma = Math.min(1, this.trauma + 0.28);
    const pan = this.computeSoundPan(this.leviathan.x, this.leviathan.z);
    this.spawnBurst(this.leviathan.x, this.leviathan.y + 1.4, this.leviathan.z, 30, [0.22, 0.92, 1.0], 6.4);

    if (this.leviathan.hp <= 0) {
      this.leviathan.state = 'ko';
      this.leviathan.stateTimer = 1.8;
      this.progress.monstersDefeated += 1;
      this.progress.leviathansDefeated += 1;
      this.inventory.antigravCore += 2;
      this.inventory.fusionCell += 2;
      this.inventory.carrierBlueprint += 1;
      this.inventory.titanium += 6;
      this.inventory.railCells += 8;
      this.sound.playUpgradeFanfare();
      this.showToast('🏆 擊殺史詩級 Boss 末日利維坦！獲得 反重力核心×2 · 核融合電池×2 · 空天母艦藍圖×1！');
      this.saveToLocalStorage();
    } else {
      this.sound.playSharkHit(false, pan);
      this.showToast(
        isHeadCrit
          ? `${sourceName}貫穿末日利維坦頭部核心！暴擊 -${dmg}！`
          : `${sourceName}命中末日利維坦（-${dmg}）`,
      );
    }
  }

  private damageShark(dmg: number, isWeakpoint: boolean, sourceName: string): void {
    this.shark.hp -= dmg;
    this.shark.hitFlash = 1.0;
    this.hitstopTimer = 0.045;
    this.trauma = Math.min(1, this.trauma + 0.30);

    const pan = this.computeSoundPan(this.shark.x, this.shark.z);
    this.spawnBurst(this.shark.x, this.shark.y + 0.35, this.shark.z, 20, [0.85, 0.22, 0.20], 3.8);
    this.spawnBurst(this.shark.x, this.shark.y + 0.4, this.shark.z, 14, [0.84, 0.92, 0.96], 4.4);

    if (this.shark.hp <= 0) {
      this.shark.state = 'ko';
      this.shark.stateTimer = 0.75;
      this.progress.sharksRepelled += 1;
      this.progress.monstersDefeated += 1;
      this.inventory.rawFish += 2;
      this.inventory.sharkTooth += 1;
      this.inventory.scrapSteel += 1;
      this.sound.playSharkHit(true, pan);
      this.showToast('擊殺變異巨鯊！獲得 生魚×2 · 鯊魚齒×1 · 廢鋼板×1');
      this.saveToLocalStorage();
    } else {
      this.sound.playSharkHit(false, pan);
      if (this.shark.state === 'bite' || this.shark.state === 'telegraph') {
        this.shark.state = 'retreat';
        this.shark.stateTimer = 3.2;
        this.showToast(`${sourceName}命中巨鯊弱點（-${dmg}）並擊退！`);
      } else {
        this.showToast(`${sourceName}命中變異巨鯊（-${dmg}${isWeakpoint ? ' 暴擊' : ''}）`);
      }
    }
  }

  private damageSerpent(baseDmg: number, sourceName: string): void {
    const interrupted = this.serpent.state === 'charging';
    const dmg = interrupted ? Math.round(baseDmg * 1.5) : baseDmg;
    this.serpent.hp -= dmg;
    this.serpent.hitFlash = 1.0;
    this.hitstopTimer = 0.04;
    this.trauma = Math.min(1, this.trauma + 0.24);

    const pan = this.computeSoundPan(this.serpent.x, this.serpent.z);
    this.spawnBurst(this.serpent.x, this.serpent.y + 0.5, this.serpent.z, 22, [0.46, 0.98, 0.24], 4.2);

    if (this.serpent.hp <= 0) {
      this.serpent.state = 'ko';
      this.serpent.stateTimer = 0.9;
      this.progress.monstersDefeated += 1;
      this.inventory.scrapSteel += 2;
      this.inventory.copperWire += 1;
      this.inventory.gunpowder += 2;
      this.inventory.fuel += 1;
      this.sound.playSharkHit(true, pan);
      this.showToast('擊殺腐蝕酸液海蛇！獲得 廢鋼×2 · 銅線×1 · 火藥×2 · 燃油×1');
      this.saveToLocalStorage();
    } else {
      this.sound.playSharkHit(false, pan);
      if (interrupted) {
        this.serpent.state = 'orbit';
        this.serpent.stateTimer = 5.5;
        this.showToast(`打斷酸液海蛇蓄力吐息！${sourceName}暴擊造成 -${dmg} 傷害！`);
      } else {
        this.showToast(`${sourceName}命中腐蝕酸液海蛇（-${dmg}）`);
      }
    }
  }

  private damageOctopusTentacle(t: OctopusTentacle, dmg: number): void {
    t.hp -= dmg;
    t.hitFlash = 1.0;
    this.hitstopTimer = 0.04;
    this.trauma = Math.min(1, this.trauma + 0.24);
    const pan = this.computeSoundPan(t.worldX, t.worldZ);
    this.spawnBurst(t.worldX, t.worldY + 2.2, t.worldZ, 22, [0.76, 0.22, 0.34], 4.4);

    if (t.hp <= 0) {
      t.alive = false;
      this.sound.playSharkHit(true, pan);
      const left = this.octopus.tentacles.filter((x) => x.alive).length;
      if (left === 0) {
        this.octopus.phase = 'mantle';
        this.octopus.phaseTimer = 16;
        this.octopus.mantleHp = this.octopus.mantleMaxHp;
        const fwdX = -Math.sin(this.raftYaw);
        const fwdZ = -Math.cos(this.raftYaw);
        this.octopus.mantleX = this.raftX + fwdX * 14;
        this.octopus.mantleZ = this.raftZ + fwdZ * 14;
        this.octopus.mantleY = -3.5;
        this.showToast('全數斬斷章魚觸手！深海巨型章魚主體浮出船首，全力集火！');
      } else {
        this.showToast(`斬斷一條深海章魚觸手！（剩餘 ${left} 條觸手束縛船體）`);
      }
    } else {
      this.sound.playSharkHit(false, pan);
      this.showToast(`命中章魚觸手（-${dmg}）`);
    }
  }

  private damageOctopusMantle(dmg: number): void {
    this.octopus.mantleHp -= dmg;
    this.octopus.mantleHitFlash = 1.0;
    this.hitstopTimer = 0.05;
    this.trauma = Math.min(1, this.trauma + 0.32);
    const pan = this.computeSoundPan(this.octopus.mantleX, this.octopus.mantleZ);
    this.spawnBurst(this.octopus.mantleX, this.octopus.mantleY + 1.8, this.octopus.mantleZ, 28, [0.82, 0.24, 0.36], 5.0);

    if (this.octopus.mantleHp <= 0) {
      this.octopus.phase = 'ko';
      this.octopus.phaseTimer = 1.2;
      this.progress.monstersDefeated += 1;
      this.inventory.titanium += 3;
      this.inventory.circuitBoard += 2;
      this.inventory.optics += 1;
      this.inventory.blueprintT3 += 1;
      this.inventory.rawFish += 4;
      this.sound.playUpgradeFanfare();
      this.showToast('擊敗深海巨型章魚！獲得 鈦合金×3 · 電路板×2 · 光學鏡片×1 · T3 藍圖×1！');
      this.saveToLocalStorage();
    } else {
      this.sound.playSharkHit(false, pan);
      this.showToast(`重創巨型章魚主體（-${dmg}）！`);
    }
  }

  private collectDebris(d: DebrisEntity, silentAuto = false): void {
    this.progress.salvagedCount += 1;
    let msg = '';
    switch (d.type) {
      case 'wood':
        this.inventory.wood += 2;
        msg = '打撈到 漂流木 ×2';
        break;
      case 'plastic':
        this.inventory.plastic += 2;
        msg = '打撈到 塑膠瓶 ×2';
        break;
      case 'rope':
        this.inventory.rope += 1;
        this.inventory.cloth += 1;
        msg = '打撈到 麻繩 ×1 · 破布 ×1';
        break;
      case 'crate':
        this.inventory.wood += 2;
        this.inventory.plastic += 1;
        this.inventory.rope += 1;
        this.inventory.cloth += 1;
        if (Math.random() < 0.65) {
          this.inventory.scrapSteel += 1;
          msg = '開啟物資箱！木×2 塑×1 繩×1 布×1 · 廢鋼板×1';
        } else {
          msg = '開啟漂流物資箱！獲得 漂流木×2 塑膠×1 麻繩×1 破布×1';
        }
        break;
      case 'fish':
        this.inventory.rawFish += 1;
        msg = '捕獲 生魚 ×1';
        break;
    }
    this.sound.playPickup();
    this.spawnBurst(d.x, d.y + 0.2, d.z, 10, [0.85, 0.93, 0.98], 2.5);
    this.respawnDebris(d, false);
    this.showToast(silentAuto ? `自動攔截網：${msg}` : msg);
    this.pushSnapshotNow();
  }

  // === Main Frame Loop ===

  private scheduleNextFrame(): void {
    if (this.destroyed || this.lookdevFreeze) return;
    if (this.renderer?.isSoftwareFallback) {
      this.timeoutId = window.setTimeout(() => {
        this.rafId = requestAnimationFrame((now) => this.tick(now));
      }, 24);
    } else {
      this.rafId = requestAnimationFrame((now) => this.tick(now));
    }
  }

  private tick(nowMs: number): void {
    if (this.destroyed || this.lookdevFreeze) return;

    const rawDt = Math.max(0.001, (nowMs - this.lastFrameMs) * 0.001);
    this.lastFrameMs = nowMs;
    const dt = Math.min(rawDt, 0.05);

    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.phase !== 'paused' && !this.lookdevFreeze) {
      this.trauma = Math.max(0, this.trauma - dt * 1.9);
      this.lensSplash = Math.max(0, this.lensSplash - dt * 0.65);
      this.lensDamage = Math.max(0, this.lensDamage - dt * 0.85);
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.8);
      this.upgradeFlash = Math.max(0, this.upgradeFlash - dt * 1.4);
      this.toolSwingAnim = Math.max(0, this.toolSwingAnim - dt * 3.4);
      this.toolCooldown = Math.max(0, this.toolCooldown - dt);
      this.outOfFuelWarnTimer = Math.max(0, this.outOfFuelWarnTimer - dt);
      this.shieldHitCooldown = Math.max(0, this.shieldHitCooldown - dt);
      this.shieldFlash = Math.max(0, this.shieldFlash - dt * 2.8);
      this.tsunamiHornTimer = Math.max(0, this.tsunamiHornTimer - dt);
      if (this.toastTimer > 0) {
        this.toastTimer -= dt;
        if (this.toastTimer <= 0) this.toastText = null;
      }

      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        this.stepSimulation(dt);
      }
    }

    this.renderScene();

    if (nowMs - this.lastHudPushMs >= 100) {
      this.lastHudPushMs = nowMs;
      this.pushSnapshotNow();
    }

    this.scheduleNextFrame();
  }

  private stepSimulation(dt: number): void {
    this.simTime += dt;
    this.radarSweepDeg = (this.radarSweepDeg + dt * 108) % 360;
    const spec = VESSEL_SPECS[this.progress.raftLevel];

    // 1. Vertical Anti-Gravity Flight (Lv.9 Hover 0..28m / Lv.10 Sky-Carrier 0..165m)
    if (this.phase === 'playing' && spec.maxAltitude > 0) {
      let vertInput = 0;
      if (!this.craftingOpen) {
        if (this.keys.has('KeyR')) vertInput += 1;
        if (this.keys.has('KeyF')) vertInput -= 1;
      }
      const altRes = stepVesselAltitude(
        dt,
        this.progress.raftLevel,
        this.progress.altitude,
        this.targetAltitude,
        vertInput,
      );
      this.progress.altitude = altRes.altitude;
      this.targetAltitude = altRes.targetAltitude;
      this.verticalSpeed = altRes.verticalSpeed;
      this.cloudDensity = altRes.cloudDensity;

      if (!this.wasAboveClouds && altRes.aboveClouds) {
        this.sound.playCloudBreakthrough();
        this.trauma = Math.min(1, this.trauma + 0.34);
        this.showToast('☁️ 突破平流層雲海！空天母艦已進入高空巡航領域（免疫百米海嘯與酸雨）！');
      } else if (this.wasAboveClouds && !altRes.aboveClouds && altRes.altitude < 74) {
        this.showToast('穿透雲層下降中，準備返回末日海面！');
      }
      this.wasAboveClouds = altRes.aboveClouds;

      // Anti-gravity thruster downwash plasma trails beneath wing nacelles
      if ((altRes.isHovering || Math.abs(this.verticalSpeed) > 0.6) && Math.random() < dt * 26) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const fore = Math.random() < 0.5 ? -1 : 1;
        const cosY = Math.cos(this.raftYaw);
        const sinY = Math.sin(this.raftYaw);
        const lx = side * (spec.halfSpan * 0.85);
        const lz = fore * (spec.halfSpan * 0.45);
        const wx = this.raftX + lx * cosY + lz * sinY;
        const wz = this.raftZ - lx * sinY + lz * cosY;
        this.spawnParticle(
          wx + (Math.random() - 0.5) * 0.8,
          this.raftHeaveY - 0.35,
          wz + (Math.random() - 0.5) * 0.8,
          (Math.random() - 0.5) * 1.4,
          -6.5 - Math.max(0, this.verticalSpeed) * 0.4,
          (Math.random() - 0.5) * 1.4,
          0.38,
          0.55,
          [0.32, 0.90, 1.0],
          0.72,
          0,
        );
      }
    } else {
      this.verticalSpeed = 0;
      this.cloudDensity = computeCloudDensity(this.progress.altitude);
    }

    // 2. Vessel Buoyancy Physics blended smoothly into Anti-Gravity Hover
    this.impactPitchImpulse = damp(this.impactPitchImpulse, 0, 5.5, dt);
    this.impactRollImpulse = damp(this.impactRollImpulse, 0, 5.5, dt);

    const buoy = computeRaftBuoyancy(
      this.raftX,
      this.raftZ,
      this.raftYaw,
      this.simTime,
      this.progress.stormIntensity,
      this.progress.raftLevel,
      this.stats.hull,
      this.impactPitchImpulse,
      this.impactRollImpulse,
    );
    const airBlend = clamp(this.progress.altitude / 3.5, 0, 1);
    const targetHeaveY = lerp(
      buoy.heaveY,
      this.progress.altitude + 1.0 + Math.sin(this.simTime * 1.6) * 0.16,
      airBlend,
    );
    const targetPitchX = lerp(buoy.pitchX, clamp(-this.verticalSpeed * 0.0035, -0.07, 0.07), airBlend);
    const targetRollZ = lerp(buoy.rollZ, 0, airBlend);

    this.raftHeaveY = damp(this.raftHeaveY, targetHeaveY, airBlend > 0.3 ? 14 : 10, dt);
    this.raftPitchX = damp(this.raftPitchX, targetPitchX, 8, dt);
    this.raftRollZ = damp(this.raftRollZ, targetRollZ, 8, dt);

    // 3. Active Gameplay Systems
    if (this.phase === 'playing') {
      // Hold-to-fire rapid Twin Autocannon on Lv.6
      if (this.primaryHeld && this.selectedTool === 'autocannon' && !this.craftingOpen) {
        this.fireRangedWeapon('autocannon');
      }

      let moveForward = this.virtualMoveY;
      let moveRight = this.virtualMoveX;
      if (!this.craftingOpen) {
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;
      }

      const barnacleCount = this.countActiveBarnacles();
      const octopusTrapped = this.octopus.active && this.octopus.phase === 'tentacles';

      if (this.helmMode && this.progress.raftLevel >= 2) {
        // Active Helm Sailing Mode!
        if (Math.abs(moveForward) > 0.08) {
          this.cruiseThrottle = clamp(this.cruiseThrottle + moveForward * dt * 0.95, -0.5, 1.0);
        }
        const steerInput = clamp(moveRight, -1, 1);
        const nav = stepVesselNavigation(
          dt,
          this.progress.raftLevel,
          this.cruiseThrottle,
          steerInput,
          this.vesselSpeed,
          this.raftYaw,
          this.inventory,
          barnacleCount,
          octopusTrapped,
          this.progress.altitude,
        );
        const dYaw = nav.yaw - this.raftYaw;
        this.vesselSpeed = nav.speed;
        this.raftYaw = nav.yaw;
        this.playerYaw += dYaw; // Camera rotates seamlessly with bow heading!
        this.raftX += nav.dx;
        this.raftZ += nav.dz;

        const stepDist = Math.hypot(nav.dx, nav.dz);
        if (stepDist > 0.001) {
          this.progress.distanceSailed += stepDist;
          const prevZone = this.progress.seaZone;
          const nextZone = getSeaZoneForDistance(Math.hypot(this.raftX, this.raftZ), this.progress.altitude);
          if (nextZone !== prevZone) {
            this.progress.seaZone = nextZone;
            const zoneLabel =
              nextZone === 'sky_frontier'
                ? '平流層雲海航道（高空無浪巡航）'
                : nextZone === 'shallows'
                  ? '淺海安全帶'
                  : nextZone === 'sunken_city'
                    ? '沉沒都市海域（T2/T3 高樓遺址與酸液海蛇出沒！）'
                    : '風暴深淵危險帶（T4 浮空研究站與末日利維坦出沒！）';
            this.showToast(`進入新領域：${zoneLabel}`);
          }
          // Bow wake foam trail on surface (skip when hovering high above water)
          if (this.progress.altitude < 2.0 && Math.random() < dt * (8 + Math.abs(this.vesselSpeed) * 2.5)) {
            const backX = Math.sin(this.raftYaw) * (spec.halfSpan + 0.8);
            const backZ = Math.cos(this.raftYaw) * (spec.halfSpan + 0.8);
            this.spawnParticle(
              this.raftX + backX + (Math.random() - 0.5) * 1.4,
              this.raftHeaveY - 0.1,
              this.raftZ + backZ + (Math.random() - 0.5) * 1.4,
              (Math.random() - 0.5) * 1.2,
              0.75,
              (Math.random() - 0.5) * 1.2,
              0.32,
              0.85,
              [0.86, 0.94, 0.98],
              0.68,
              1.6,
            );
          }
        }
        if (nav.outOfFuel && this.outOfFuelWarnTimer <= 0) {
          this.outOfFuelWarnTimer = 9;
          this.showToast('燃油耗盡！已切換備用帆低速巡航（搜刮海上浮標／遺址補充燃油）');
        }
      } else {
        // Gentle coasting stop when leaving helm mode + Q/R trim steering (surface vessels only)
        if (Math.abs(this.vesselSpeed) > 0.05) {
          const nav = stepVesselNavigation(
            dt,
            this.progress.raftLevel,
            0,
            0,
            this.vesselSpeed,
            this.raftYaw,
            this.inventory,
            barnacleCount,
            octopusTrapped,
            this.progress.altitude,
          );
          this.vesselSpeed = nav.speed;
          this.raftX += nav.dx;
          this.raftZ += nav.dz;
          this.progress.distanceSailed += Math.hypot(nav.dx, nav.dz);
        } else {
          this.vesselSpeed = 0;
        }

        if (!this.craftingOpen && this.progress.raftLevel >= 2 && spec.maxAltitude === 0) {
          if (this.keys.has('KeyQ')) this.raftYaw += 0.42 * dt;
          if (this.keys.has('KeyR')) this.raftYaw -= 0.42 * dt;
        }

        // Player walk on vessel deck (local coords)
        const moveLen = Math.hypot(moveForward, moveRight);
        if (moveLen > 0.05) {
          const nf = moveForward / Math.max(1, moveLen);
          const nr = moveRight / Math.max(1, moveLen);
          const walkSpeed = this.stats.hunger <= 0 || this.stats.thirst <= 0 ? 1.55 : 2.85;
          const relYaw = this.playerYaw - this.raftYaw;
          const sinY = Math.sin(relYaw);
          const cosY = Math.cos(relYaw);
          const lx = (-sinY * nf + cosY * nr) * walkSpeed * dt;
          const lz = (-cosY * nf - sinY * nr) * walkSpeed * dt;
          const limit = spec.deckLimit;
          this.playerLocalX = clamp(this.playerLocalX + lx, -limit, limit);
          this.playerLocalZ = clamp(this.playerLocalZ + lz, -limit, limit);
          this.walkBobPhase += Math.hypot(lx, lz) * 4.2;
        }
      }

      // Sync seaZone if ascending/descending across cloud layer while stationary
      const zoneNow = getSeaZoneForDistance(Math.hypot(this.raftX, this.raftZ), this.progress.altitude);
      if (zoneNow !== this.progress.seaZone) {
        this.progress.seaZone = zoneNow;
      }

      // Hook charging
      const isExerting = this.hook.phase === 'charging' || this.toolCooldown > 0.1;
      if (this.hook.phase === 'charging') {
        this.hook.charge = clamp(this.hook.charge + dt * 1.15, 0, 1);
      }

      // Survival vitals, 24h clock, 8-state apocalyptic weather, Energy Shield & Hydroponics
      const tickRes = stepSurvivalTick(
        dt,
        this.stats,
        this.inventory,
        this.progress,
        isExerting,
        barnacleCount,
        this.shieldHitCooldown <= 0,
      );
      if (tickRes.collectedRainWater) {
        this.sound.playPickup();
        this.showToast('淨水器收集完成：獲得 淨水 ×1');
      }
      if (tickRes.harvestedGreenhouse) {
        this.sound.playPickup();
        this.showToast('🌿 艦載水耕溫室自動收成：獲得 烤魚 ×1 · 淨水 ×1！');
      }
      if (tickRes.weatherChangedTo) {
        const wMsg: Record<string, string> = {
          overcast: '海面烏雲壓境，極端氣候正在醞釀…',
          storm: '暴風雨來襲！海浪加劇，淨水器集水效率 +300%！',
          thunderstorm: spec.hasCabinShield
            ? '⚡ 閃電雷暴爆發！Lv.5+ 鋼鐵駕駛艙已啟動避雷防護！'
            : '⚡ 閃電雷暴爆發！露天甲板面臨落雷風險（升級至 Lv.5 駕駛艙可防雷）！',
          waterspout: '🌪️ 警告：海上水龍捲形成！注意雷達與海面吸力，操舵繞行避開！',
          fog: '🌫️ 末日濃霧盲區降臨！能見度驟降，開啟探照燈 [L] 與聲納雷達警戒！',
          acid_rain:
            this.progress.altitude >= 95
              ? '☢️ 雲層下方爆發末日酸雨！空天母艦位於平流層高空安全無虞！'
              : '☢️ 末日酸雨降臨！強腐蝕酸雨侵蝕艦體，能量護盾／昇空至雲層上可完全免疫！',
          tsunami:
            spec.maxAltitude >= TSUNAMI_SAFE_ALTITUDE
              ? '🌊 最高警報：百米級超級海嘯逼近！立即按 [R] 或點【雲上 135m】垂直起飛躲避！'
              : '🌊 最高警報：百米級超級海嘯來襲！全力維持護盾與船體耐久！',
          clear: '極端天災逐漸消散，海面恢復平靜。',
        };
        if (wMsg[tickRes.weatherChangedTo]) {
          this.showToast(wMsg[tickRes.weatherChangedTo]);
        }
        if (tickRes.weatherChangedTo === 'waterspout') {
          this.spawnWaterspout();
        } else if (tickRes.weatherChangedTo === 'tsunami') {
          this.spawnTsunami();
        } else if (tickRes.weatherChangedTo === 'clear') {
          this.waterspout.active = false;
        }
      }

      // Ensure active tsunami spawns if loaded directly into a tsunami weather save
      if (this.progress.weatherPhase === 'tsunami' && !this.tsunami.active) {
        this.spawnTsunami();
      }

      if (tickRes.died) {
        this.deathReason = tickRes.deathReason ?? '在末日海洋中失去生命跡象';
        this.saveToLocalStorage();
        this.setPhase('gameover');
        return;
      }

      // Weather Disasters Simulation (Thunderstorm bolts, Waterspout vortex, Acid Rain, 100m Tsunami)
      this.stepWeatherDisasters(dt, spec.hasCabinShield);
      this.stepTsunami(dt);

      if (
        this.progress.altitude < 3 &&
        buoy.waveSlopeSpeed > 0.22 &&
        Math.random() < dt * (0.4 + this.progress.stormIntensity * 1.4)
      ) {
        this.lensSplash = Math.min(1, this.lensSplash + 0.45);
      }

      this.stepHookPhysics(dt);
      this.stepProjectiles(dt);
      this.stepAutoTurrets(dt);
      this.stepAcidPools(dt);
      this.stepBarnacles(dt);
      this.stepSharkAI(dt);
      this.stepSerpentAI(dt);
      this.stepOctopusAI(dt);
      this.stepLeviathanAI(dt);
      this.stepRuinsStreaming();
      this.updateInteractHint();

      this.autoSaveTimer += dt;
      if (this.autoSaveTimer >= 30) {
        this.autoSaveTimer = 0;
        this.saveToLocalStorage();
      }
    }

    // 4. Floating Debris Pool drift, wrap, Lv.3+ Auto-Salvage Net, & buoyancy
    const currentSpeed = lerp(1.15, 2.35, this.progress.stormIntensity);
    for (let i = 0; i < this.debrisPool.length; i++) {
      const d = this.debrisPool[i];
      if (!d.active) continue;
      if (!d.snagged) {
        d.z += currentSpeed * dt;
        d.x += Math.sin(this.simTime * 0.4 + i) * 0.18 * dt;
        d.yaw += d.spinSpeed * dt;
        const distFromShip = Math.hypot(d.x - this.raftX, d.z - this.raftZ);
        if (this.phase === 'playing' && spec.hasAutoNet && this.progress.altitude < 4 && distFromShip < spec.halfSpan + 1.45) {
          this.collectDebris(d, true);
          continue;
        }
        if (distFromShip > 68) {
          this.respawnDebris(d, false);
        }
      }
      const wave = sampleOcean(d.x, d.z, this.simTime, this.progress.stormIntensity);
      d.y = wave.height + 0.04;
      mat4FromTRS(
        d.model,
        d.x,
        d.y,
        d.z,
        wave.normalZ * 0.35,
        d.yaw,
        -wave.normalX * 0.35,
        d.scale,
        d.scale,
        d.scale,
      );
    }

    // 5. Campfire embers on Lv.2-Lv.4 vessels
    if (this.progress.raftLevel >= 2 && this.progress.raftLevel <= 4 && Math.random() < dt * 12) {
      const cosY = Math.cos(this.raftYaw);
      const sinY = Math.sin(this.raftYaw);
      const fx = this.raftX + 1.55 * cosY + 1.65 * sinY;
      const fz = this.raftZ - 1.55 * sinY + 1.65 * cosY;
      this.spawnParticle(
        fx + (Math.random() - 0.5) * 0.25,
        this.raftHeaveY + 0.52,
        fz + (Math.random() - 0.5) * 0.25,
        (Math.random() - 0.5) * 0.4,
        1.1 + Math.random() * 0.9,
        (Math.random() - 0.5) * 0.4,
        0.075,
        0.95,
        [1.0, 0.58, 0.16],
        0.92,
        -0.4,
      );
    }

    // 6. Update pooled particles
    this.stepParticles(dt);

    // 7. Ambient Web Audio (Ocean + Rain + Diesel Engine + Anti-Gravity Thruster + Sonar Ping)
    const enginePower = spec.hasMotor ? clamp(Math.abs(this.vesselSpeed) / spec.maxSpeed, 0, 1) : 0;
    const sonarActive = this.phase === 'playing' && spec.radarRange > 0 && (
      this.shark.state !== 'hidden' ||
      this.serpent.active ||
      this.octopus.active ||
      this.leviathan.active ||
      this.waterspout.active ||
      this.tsunami.active
    );
    this.sound.updateAmbient(
      this.simTime,
      this.progress.altitude >= CLOUD_LAYER_TOP ? 0 : this.progress.stormIntensity,
      this.progress.altitude > 4 ? 0 : buoy.waveSlopeSpeed,
      this.phase === 'playing' && this.stats.hp < 30,
      enginePower,
      sonarActive,
    );
    this.sound.updateThrusterAudio(
      this.phase === 'playing' ? this.progress.altitude : 0,
      this.phase === 'playing' ? this.verticalSpeed : 0,
      spec.maxAltitude,
    );
  }

  private spawnWaterspout(): void {
    const fwdX = -Math.sin(this.raftYaw);
    const fwdZ = -Math.cos(this.raftYaw);
    const rightX = Math.cos(this.raftYaw);
    const rightZ = -Math.sin(this.raftYaw);
    const side = Math.random() < 0.5 ? -1 : 1;
    this.waterspout.active = true;
    this.waterspout.x = this.raftX + fwdX * 44 + rightX * side * 26;
    this.waterspout.z = this.raftZ + fwdZ * 44 + rightZ * side * 26;
    this.waterspout.vx = -rightX * side * 3.2;
    this.waterspout.vz = -rightZ * side * 3.2;
    this.waterspout.spin = 0;
  }

  private spawnTsunami(): void {
    const fwdX = -Math.sin(this.raftYaw);
    const fwdZ = -Math.cos(this.raftYaw);
    const startDist = 235;
    this.tsunami.active = true;
    this.tsunami.x = this.raftX + fwdX * startDist;
    this.tsunami.z = this.raftZ + fwdZ * startDist;
    this.tsunami.dirX = -fwdX;
    this.tsunami.dirZ = -fwdZ;
    this.tsunami.distance = startDist;
    this.tsunami.impactChecked = false;
    this.tsunamiHornTimer = 0;
    this.sound.playTsunamiHorn();
  }

  private stepTsunami(dt: number): void {
    const ts = this.tsunami;
    if (!ts.active) return;

    const waveSpeed = 14.5;
    ts.x += ts.dirX * waveSpeed * dt;
    ts.z += ts.dirZ * waveSpeed * dt;

    // Signed distance along tsunami travel vector to ship
    const toShipX = this.raftX - ts.x;
    const toShipZ = this.raftZ - ts.z;
    const signedDist = toShipX * ts.dirX + toShipZ * ts.dirZ;
    ts.distance = Math.max(0, signedDist);

    const wallYaw = Math.atan2(-ts.dirX, -ts.dirZ);
    mat4FromTRS(ts.model, ts.x, -1.5, ts.z, 0, wallYaw, 0, 1, 1, 1);

    if (this.tsunamiHornTimer <= 0 && signedDist > 18) {
      this.tsunamiHornTimer = 6.5;
      this.sound.playTsunamiHorn();
    }

    // Roaring crest sea-spray particles
    if (Math.random() < dt * 22) {
      const perpX = -ts.dirZ;
      const perpZ = ts.dirX;
      const along = (Math.random() - 0.5) * 160;
      this.spawnParticle(
        ts.x + perpX * along,
        72 + Math.random() * 14,
        ts.z + perpZ * along,
        ts.dirX * 14,
        2.5,
        ts.dirZ * 14,
        2.6,
        1.2,
        [0.82, 0.94, 0.98],
        0.55,
        4.5,
      );
    }

    // Camera rumble as colossal 100m wall passes beneath or slams ship
    if (Math.abs(signedDist) < 42) {
      this.trauma = Math.max(this.trauma, (1 - Math.abs(signedDist) / 42) * (this.progress.altitude >= TSUNAMI_SAFE_ALTITUDE ? 0.22 : 0.72));
    }

    if (!ts.impactChecked && signedDist <= 14) {
      ts.impactChecked = true;
      const res = evaluateTsunamiImpact(this.progress.altitude, this.stats);
      if (res.dodged) {
        this.progress.tsunamisDodged += 1;
        this.sound.playCloudBreakthrough();
        this.showToast('🏆 完美昇空！空天母艦從百米級超級海嘯浪頂從容掠過（零損傷）！');
      } else {
        if (res.shieldAbsorbed > 0) {
          this.shieldHitCooldown = 6.0;
          this.shieldFlash = 1.0;
          this.sound.playShieldHit();
        }
        this.trauma = 1.0;
        this.lensSplash = 1.0;
        this.lensDamage = 0.85;
        this.impactPitchImpulse += 0.45;
        this.impactRollImpulse += 0.42;
        this.sound.playOctopusSlam(0);
        this.showToast(
          `🌊 遭百米級超級海嘯正面吞噬！護盾吸收 ${Math.round(res.shieldAbsorbed)} · 艦體受損 -${Math.round(res.hullDamage)}！`,
        );
      }
      this.saveToLocalStorage();
    }

    if (signedDist < -140) {
      ts.active = false;
    }
  }

  private stepWeatherDisasters(dt: number, hasCabinShield: boolean): void {
    const aboveClouds = this.progress.altitude >= CLOUD_LAYER_TOP;
    // 3D Lightning Bolt fade
    if (this.lightningBolt.active) {
      this.lightningBolt.life -= dt;
      if (this.lightningBolt.life <= 0) this.lightningBolt.active = false;
    }

    // Storm & Thunderstorm lightning strikes (stay below cloud ceiling)
    if (!aboveClouds && this.progress.stormIntensity > 0.45) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        const isThunder = this.progress.weatherPhase === 'thunderstorm';
        this.lightningTimer = isThunder ? 4.5 + Math.random() * 4.5 : 8 + Math.random() * 10;
        this.lightningFlash = 1.0;
        this.trauma = Math.min(1, this.trauma + (isThunder ? 0.34 : 0.18));
        this.sound.playThunder();

        // Spawn visible 3D lightning bolt
        const directHit = isThunder && Math.random() < 0.42;
        const bx = directHit ? this.raftX : this.raftX + (Math.random() - 0.5) * 70;
        const bz = directHit ? this.raftZ : this.raftZ - 25 - Math.random() * 45;
        this.lightningBolt.active = true;
        this.lightningBolt.x = bx;
        this.lightningBolt.z = bz;
        this.lightningBolt.life = 0.28;
        mat4FromTRS(this.lightningBolt.model, bx, this.raftHeaveY, bz, 0, Math.random() * 6, 0, 1, 1, 1);

        if (directHit) {
          this.spawnBurst(this.raftX, this.raftHeaveY + 2.2, this.raftZ, 26, [0.75, 0.94, 1.0], 5.5);
          if (hasCabinShield) {
            this.showToast('⚡ 落雷擊中避雷駕駛艙頂棚！全額吸收電擊傷害！');
          } else {
            this.applyHullDamage(12);
            this.stats.hp = clamp(this.stats.hp - 10, 0, this.stats.maxHp);
            this.lensDamage = Math.min(1, this.lensDamage + 0.7);
            this.showToast('⚡ 露天甲板遭閃電直擊！生命 -10 · 船體 -12！');
          }
        }
      }

      // Falling 3D rain streaks (toxic acid green during Acid Rain!)
      const isAcid = this.progress.weatherPhase === 'acid_rain';
      const rainDrops = this.quality === 'high' ? 8 : this.quality === 'medium' ? 5 : 3;
      const rainCol: [number, number, number] = isAcid ? [0.54, 0.96, 0.32] : [0.74, 0.84, 0.92];
      for (let i = 0; i < rainDrops; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 2 + Math.random() * 14;
        this.spawnParticle(
          this.raftX + Math.cos(ang) * dist,
          this.raftHeaveY + 6 + Math.random() * 4,
          this.raftZ + Math.sin(ang) * dist,
          -2.4,
          -16.5,
          1.8,
          isAcid ? 0.11 : 0.09,
          0.65,
          rainCol,
          isAcid ? 0.62 : 0.48,
          0,
        );
      }
    }

    // Roaming Ocean Waterspout vortex suction (airborne vessels above 20m escape vortex!)
    if (this.waterspout.active) {
      this.waterspout.x += this.waterspout.vx * dt;
      this.waterspout.z += this.waterspout.vz * dt;
      this.waterspout.spin += dt * 7.5;
      const wWave = sampleOcean(this.waterspout.x, this.waterspout.z, this.simTime, 1);
      mat4FromTRS(
        this.waterspout.model,
        this.waterspout.x,
        wWave.height - 0.6,
        this.waterspout.z,
        0,
        this.waterspout.spin,
        0,
        1,
        1,
        1,
      );

      const dx = this.waterspout.x - this.raftX;
      const dz = this.waterspout.z - this.raftZ;
      const dist = Math.hypot(dx, dz);
      if (this.progress.altitude < 22 && dist < 30 && dist > 1) {
        const pullFactor = (1 - dist / 30) * 5.4;
        this.raftX += (dx / dist) * pullFactor * dt;
        this.raftZ += (dz / dist) * pullFactor * dt;
        this.trauma = Math.max(this.trauma, (1 - dist / 30) * 0.45);
        this.lensSplash = Math.min(1, this.lensSplash + dt * 0.7);
        if (dist < 9.5) {
          this.applyHullDamage(8.5 * dt);
          this.impactRollImpulse += Math.sin(this.simTime * 14) * 0.08;
        }
      }
      if (dist > 110) {
        this.waterspout.active = false;
      }
    }
  }

  private stepRuinsStreaming(): void {
    for (const r of this.ruinPool) {
      if (!r.active) continue;
      const dist = Math.hypot(r.x - this.raftX, r.z - this.raftZ);
      if (dist > 175) {
        this.recycleRuinAhead(r);
      }
      const wave = sampleOcean(r.x, r.z, this.simTime, this.progress.stormIntensity);
      const bobY = r.kind === 'buoy' ? wave.height - 0.12 : -0.65;
      const tiltX = r.kind === 'buoy' ? wave.normalZ * 0.42 : 0;
      const tiltZ = r.kind === 'buoy' ? -wave.normalX * 0.42 : 0;
      mat4FromTRS(r.model, r.x, bobY, r.z, tiltX, r.yaw, tiltZ, 1, 1, 1);
    }
  }

  private stepProjectiles(dt: number): void {
    const pWorld = this.getPlayerWorldXZ();
    for (const p of this.projectilePool) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      const grav =
        p.kind === 'rail' || p.kind === 'plasma'
          ? 0
          : p.kind === 'shell'
            ? 1.8
            : p.kind === 'harpoon'
              ? 4.2
              : p.kind === 'bolt'
                ? 6.5
                : 10.5;
      p.vy -= grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const pYaw = Math.atan2(-p.vx, -p.vz);
      const horiz = Math.hypot(p.vx, p.vz);
      const pPitch = Math.atan2(p.vy, Math.max(horiz, 0.01));
      mat4FromTRS(p.model, p.x, p.y, p.z, pPitch, pYaw, 0, 1, 1, 1);

      if (p.fromPlayer) {
        const wName =
          p.kind === 'rail'
            ? '電磁軌道砲'
            : p.kind === 'bolt'
              ? '十字弓箭'
              : p.kind === 'harpoon'
                ? '重型魚叉'
                : '艦載機砲';
        // Hit Epic Boss: Apocalypse Leviathan
        if (this.leviathan.active && this.leviathan.state !== 'ko') {
          if (Math.hypot(p.x - this.leviathan.x, p.y - (this.leviathan.y + 1.2), p.z - this.leviathan.z) < 5.6) {
            p.active = false;
            this.damageLeviathan(p.damage, true, wName);
            continue;
          }
          // Check body segments hit
          const backX = Math.sin(this.leviathan.yaw);
          const backZ = Math.cos(this.leviathan.yaw);
          let hitBody = false;
          for (let s = 1; s <= 5; s++) {
            const bx = this.leviathan.x + backX * s * 4.8;
            const bz = this.leviathan.z + backZ * s * 4.8;
            if (Math.hypot(p.x - bx, p.y - this.leviathan.y, p.z - bz) < 4.5) {
              p.active = false;
              this.damageLeviathan(p.damage, false, wName);
              hitBody = true;
              break;
            }
          }
          if (hitBody) continue;
        }
        // Hit Mutant Shark
        if (this.shark.state !== 'hidden' && this.shark.state !== 'ko') {
          if (Math.hypot(p.x - this.shark.x, p.y - (this.shark.y + 0.3), p.z - this.shark.z) < 2.2) {
            p.active = false;
            this.damageShark(p.damage, this.shark.state === 'telegraph', wName);
            continue;
          }
        }
        // Hit Acid Sea Serpent (head or body)
        if (this.serpent.active && this.serpent.state !== 'ko') {
          if (Math.hypot(p.x - this.serpent.x, p.y - (this.serpent.y + 0.4), p.z - this.serpent.z) < 2.4) {
            p.active = false;
            this.damageSerpent(p.damage, wName);
            continue;
          }
        }
        // Hit Giant Octopus Tentacles or Mantle
        if (this.octopus.active) {
          let hitOcto = false;
          if (this.octopus.phase === 'tentacles') {
            for (const t of this.octopus.tentacles) {
              if (!t.alive) continue;
              const hDist = Math.hypot(p.x - t.worldX, p.z - t.worldZ);
              if (hDist < 1.9 && p.y > t.worldY - 0.5 && p.y < t.worldY + 5.8) {
                p.active = false;
                this.damageOctopusTentacle(t, p.damage);
                hitOcto = true;
                break;
              }
            }
          } else if (this.octopus.phase === 'mantle') {
            if (Math.hypot(p.x - this.octopus.mantleX, p.y - (this.octopus.mantleY + 1.8), p.z - this.octopus.mantleZ) < 3.4) {
              p.active = false;
              this.damageOctopusMantle(p.damage);
              hitOcto = true;
            }
          }
          if (hitOcto) continue;
        }
      } else if (p.kind === 'plasma') {
        // Leviathan plasma orb colliding with ship (works at any altitude!)
        const hitR = VESSEL_SPECS[this.progress.raftLevel].halfSpan + 1.6;
        if (Math.hypot(p.x - this.raftX, p.y - (this.raftHeaveY + 1.4), p.z - this.raftZ) < hitR) {
          p.active = false;
          const res = this.applyHullDamage(p.damage);
          this.trauma = Math.min(1, this.trauma + 0.44);
          this.spawnBurst(p.x, p.y, p.z, 26, [0.28, 0.90, 1.0], 5.8);
          if (res.hullDamage > 0) {
            this.lensDamage = Math.min(1, this.lensDamage + 0.5);
          }
          this.showToast(
            res.shieldAbsorbed > 0 && res.hullDamage === 0
              ? `能量護盾攔截利維坦電漿彈（吸收 ${Math.round(res.shieldAbsorbed)}）！`
              : `遭利維坦電漿砲擊中（艦體 -${Math.round(res.hullDamage)}）！`,
          );
          continue;
        }
      } else {
        // Enemy Acid Spit colliding with ship deck!
        const dShip = Math.hypot(p.x - this.raftX, p.z - this.raftZ);
        if (dShip < VESSEL_SPECS[this.progress.raftLevel].halfSpan + 0.6 && p.y <= this.raftHeaveY + 0.9) {
          p.active = false;
          this.spawnAcidPoolAtWorld(p.x, p.z);
          this.applyHullDamage(9);
          this.trauma = Math.min(1, this.trauma + 0.3);
          this.spawnBurst(p.x, this.raftHeaveY + 0.4, p.z, 22, [0.46, 1.0, 0.22], 4.2);
          if (Math.hypot(p.x - pWorld[0], p.z - pWorld[1]) < 2.2) {
            this.stats.hp = clamp(this.stats.hp - 10, 0, this.stats.maxHp);
            this.lensDamage = Math.min(1, this.lensDamage + 0.65);
          }
          this.showToast('腐蝕酸液擊中甲板！躲開綠色酸液池並射擊海蛇發光咽喉！');
          continue;
        }
      }

      // Splash on ocean surface
      const wave = sampleOcean(p.x, p.z, this.simTime, this.progress.stormIntensity);
      if (p.y <= wave.height) {
        p.active = false;
        this.spawnBurst(p.x, wave.height + 0.1, p.z, 8, [0.85, 0.93, 0.98], 2.8);
      }
    }
  }

  private stepAutoTurrets(dt: number): void {
    const spec = VESSEL_SPECS[this.progress.raftLevel];
    if (!spec.hasAutoTurret || !this.turretsEnabled) return;

    // Pick highest-priority active monster within 105m
    let target: [number, number, number] | null = null;
    if (this.leviathan.active && this.leviathan.state !== 'ko') {
      target = [this.leviathan.x, this.leviathan.y + 1.2, this.leviathan.z];
    } else if (this.octopus.active && this.octopus.phase !== 'ko') {
      if (this.octopus.phase === 'mantle') {
        target = [this.octopus.mantleX, this.octopus.mantleY + 1.6, this.octopus.mantleZ];
      } else {
        const alive = this.octopus.tentacles.find((t) => t.alive);
        if (alive) target = [alive.worldX, alive.worldY + 2.4, alive.worldZ];
      }
    } else if (this.serpent.active && this.serpent.state !== 'ko') {
      target = [this.serpent.x, this.serpent.y + 0.5, this.serpent.z];
    } else if (this.shark.state !== 'hidden' && this.shark.state !== 'ko') {
      target = [this.shark.x, this.shark.y + 0.3, this.shark.z];
    }

    if (!target) return;

    const dx = target[0] - this.raftX;
    const dz = target[2] - this.raftZ;
    const dist = Math.hypot(dx, target[1] - this.raftHeaveY, dz);
    if (dist > 105) return;

    const aimYaw = Math.atan2(-dx, -dz) - this.raftYaw;
    this.turretYawLeft = aimYaw;
    this.turretYawRight = aimYaw;

    this.turretFireTimer -= dt;
    if (this.turretFireTimer <= 0) {
      this.turretFireTimer = this.progress.raftLevel >= 10 ? 0.32 : 0.44;
      const slot = this.projectilePool.find((p) => !p.active);
      if (!slot) return;
      const side = Math.random() < 0.5 ? -1 : 1;
      const cosY = Math.cos(this.raftYaw);
      const sinY = Math.sin(this.raftYaw);
      const lx = side * (spec.halfSpan * 0.62);
      const lz = -spec.halfSpan * 0.25;
      const ox = this.raftX + lx * cosY + lz * sinY;
      const oy = this.raftHeaveY + 2.3;
      const oz = this.raftZ - lx * sinY + lz * cosY;

      const tdx = target[0] - ox;
      const tdy = target[1] - oy;
      const tdz = target[2] - oz;
      const len = Math.max(0.1, Math.hypot(tdx, tdy, tdz));
      const spd = 88;

      slot.active = true;
      slot.kind = 'shell';
      slot.fromPlayer = true;
      slot.damage = this.progress.raftLevel >= 9 ? 26 : 18;
      slot.x = ox;
      slot.y = oy;
      slot.z = oz;
      slot.vx = (tdx / len) * spd;
      slot.vy = (tdy / len) * spd;
      slot.vz = (tdz / len) * spd;
      slot.life = 1.8;

      this.sound.playTurretBurst(this.computeSoundPan(ox, oz));
      this.spawnBurst(ox, oy, oz, 5, [1.0, 0.82, 0.35], 3.0);
    }
  }

  private spawnAcidPoolAtWorld(wx: number, wz: number): void {
    const slot = this.acidPools.find((a) => !a.active) ?? this.acidPools[0];
    const dx = wx - this.raftX;
    const dz = wz - this.raftZ;
    const cosY = Math.cos(this.raftYaw);
    const sinY = Math.sin(this.raftYaw);
    const lim = VESSEL_SPECS[this.progress.raftLevel].deckLimit * 0.85;
    slot.active = true;
    slot.localX = clamp(dx * cosY - dz * sinY, -lim, lim);
    slot.localZ = clamp(dx * sinY + dz * cosY, -lim, lim);
    slot.life = 6.5;
  }

  private stepAcidPools(dt: number): void {
    for (const ap of this.acidPools) {
      if (!ap.active) continue;
      ap.life -= dt;
      if (ap.life <= 0) {
        ap.active = false;
        continue;
      }
      // Corrode hull gently and damage player if standing in pool
      this.stats.hull = clamp(this.stats.hull - 1.5 * dt, 0, this.stats.maxHull);
      if (Math.hypot(this.playerLocalX - ap.localX, this.playerLocalZ - ap.localZ) < 1.15) {
        this.stats.hp = clamp(this.stats.hp - 7.5 * dt, 0, this.stats.maxHp);
        this.lensDamage = Math.min(1, this.lensDamage + dt * 0.9);
      }
      mat4FromTRS(this.tmpMat, ap.localX, 0.18, ap.localZ, 0, this.simTime * 0.5, 0, 1, 1, 1);
      mat4Multiply(ap.model, this.raftMat, this.tmpMat);
    }
  }

  private stepBarnacles(dt: number): void {
    if (this.progress.raftLevel >= 2 && this.progress.altitude < 2) {
      this.barnacleSpawnTimer -= dt;
      if (this.barnacleSpawnTimer <= 0) {
        this.barnacleSpawnTimer = 34 + Math.random() * 20;
        const slot = this.barnacles.find((b) => !b.active);
        if (slot) {
          const edge = VESSEL_SPECS[this.progress.raftLevel].deckLimit + 0.35;
          const side = Math.random() < 0.5 ? -1 : 1;
          slot.active = true;
          slot.localX = side * edge;
          slot.localZ = (Math.random() - 0.5) * edge * 1.4;
          this.showToast('警告：寄生藤壺群附著船殼！會拖慢航速並腐蝕耐久（按 [E] 或 [3] 維修錘清除）');
        }
      }
    }
    for (const b of this.barnacles) {
      if (!b.active) continue;
      mat4FromTRS(this.tmpMat, b.localX, 0.22, b.localZ, 0, b.localX > 0 ? -0.5 : 0.5, 0, 1, 1, 1);
      mat4Multiply(b.model, this.raftMat, this.tmpMat);
    }
  }

  private stepHookPhysics(dt: number): void {
    const pWorld = this.getPlayerWorldXZ();
    if (this.hook.phase === 'flying') {
      this.hook.vy -= 14.8 * dt;
      this.hook.x += this.hook.vx * dt;
      this.hook.y += this.hook.vy * dt;
      this.hook.z += this.hook.vz * dt;

      this.trySnagNearbyDebris(2.25);

      const wave = sampleOcean(this.hook.x, this.hook.z, this.simTime, this.progress.stormIntensity);
      if (this.hook.y <= wave.height + 0.08) {
        this.hook.y = wave.height + 0.08;
        this.trySnagNearbyDebris(2.75);
        this.hook.phase = 'reeling';
        const pan = this.computeSoundPan(this.hook.x, this.hook.z);
        this.sound.playSplash(0.85, pan);
        this.spawnBurst(this.hook.x, this.hook.y + 0.15, this.hook.z, 14, [0.85, 0.93, 0.98], 3.5);
      }
    } else if (this.hook.phase === 'reeling') {
      const dx = pWorld[0] - this.hook.x;
      const dz = pWorld[1] - this.hook.z;
      const dist = Math.hypot(dx, dz);

      const reelSpeed = 14.5;
      if (dist < 2.0) {
        for (const idx of this.hook.snaggedIndices) {
          const d = this.debrisPool[idx];
          if (d && d.active) {
            this.collectDebris(d);
          }
        }
        this.hook.snaggedIndices = [];
        this.hook.phase = 'idle';
        this.hook.charge = 0;
        return;
      }

      this.hook.x += (dx / dist) * reelSpeed * dt;
      this.hook.z += (dz / dist) * reelSpeed * dt;
      const wave = sampleOcean(this.hook.x, this.hook.z, this.simTime, this.progress.stormIntensity);
      this.hook.y = wave.height + 0.1;

      this.trySnagNearbyDebris(1.9);

      for (const idx of this.hook.snaggedIndices) {
        const d = this.debrisPool[idx];
        if (d) {
          d.x = lerp(d.x, this.hook.x, 1 - Math.exp(-16 * dt));
          d.z = lerp(d.z, this.hook.z, 1 - Math.exp(-16 * dt));
        }
      }
      if (Math.random() < dt * 18) {
        this.spawnParticle(
          this.hook.x,
          this.hook.y + 0.12,
          this.hook.z,
          (Math.random() - 0.5) * 1.2,
          1.4,
          (Math.random() - 0.5) * 1.2,
          0.16,
          0.45,
          [0.86, 0.94, 0.98],
          0.7,
          5.5,
        );
      }
    }
  }

  private trySnagNearbyDebris(radius: number): void {
    if (this.hook.snaggedIndices.length >= 2) return;
    for (let i = 0; i < this.debrisPool.length; i++) {
      const d = this.debrisPool[i];
      if (!d.active || d.snagged) continue;
      if (Math.hypot(d.x - this.hook.x, d.z - this.hook.z) <= radius) {
        d.snagged = true;
        this.hook.snaggedIndices.push(i);
        if (this.hook.snaggedIndices.length >= 2) break;
      }
    }
  }

  private stepSharkAI(dt: number): void {
    const s = this.shark;
    s.hitFlash = Math.max(0, s.hitFlash - dt * 6.5);
    const spec = VESSEL_SPECS[this.progress.raftLevel];
    // Calibrated so snout (local z = -1.82) clamps cleanly onto outer raft rim without clipping deck planks
    const edgeRadius = spec.halfSpan + 1.85;

    if (s.state === 'hidden') {
      s.respawnTimer -= dt;
      if (s.respawnTimer <= 0 && !this.octopus.active) {
        s.state = 'circle';
        s.hp = 100;
        s.maxHp = 100;
        s.orbitAngle = Math.random() * Math.PI * 2;
        s.orbitRadius = edgeRadius + 9.5;
        s.stateTimer = 8 + Math.random() * 5;
        s.jawOpen = 0;
        this.showToast('警告：變異巨鯊出現！正在船體周圍盤旋偵查');
        this.sound.playSharkGrowl(this.computeSoundPan(this.raftX + Math.cos(s.orbitAngle) * 11, this.raftZ + Math.sin(s.orbitAngle) * 11));
      }
      return;
    }

    s.tailPhase += dt * (s.state === 'bite' || s.state === 'telegraph' ? 11.5 : 5.8);

    if (s.state === 'circle') {
      s.orbitAngle += dt * 0.52;
      s.orbitRadius = damp(s.orbitRadius, edgeRadius + 7.2, 0.8, dt);
      s.x = this.raftX + Math.cos(s.orbitAngle) * s.orbitRadius;
      s.z = this.raftZ + Math.sin(s.orbitAngle) * s.orbitRadius;
      s.yaw = Math.atan2(-Math.sin(s.orbitAngle), Math.cos(s.orbitAngle)) + Math.PI;
      const wave = sampleOcean(s.x, s.z, this.simTime, this.progress.stormIntensity);
      s.y = wave.height - 0.14;
      s.jawOpen = damp(s.jawOpen, 0.05, 6, dt);

      if (Math.random() < dt * 14) {
        this.spawnParticle(s.x, wave.height + 0.08, s.z, 0, 0.7, 0, 0.28, 0.7, [0.85, 0.93, 0.96], 0.55, 1.5);
      }

      s.stateTimer -= dt;
      if (s.stateTimer <= 0) {
        s.state = 'telegraph';
        s.stateTimer = 0.95;
        s.targetEdgeX = this.raftX + Math.cos(s.orbitAngle) * edgeRadius;
        s.targetEdgeZ = this.raftZ + Math.sin(s.orbitAngle) * edgeRadius;
        this.sound.playSharkGrowl(this.computeSoundPan(s.x, s.z));
        this.showToast('巨鯊張口蓄力撲咬！用近戰或遠程武器擊退牠！');
      }
    } else if (s.state === 'telegraph') {
      const targetX = this.raftX + Math.cos(s.orbitAngle) * edgeRadius;
      const targetZ = this.raftZ + Math.sin(s.orbitAngle) * edgeRadius;
      const dx = targetX - s.x;
      const dz = targetZ - s.z;
      const dist = Math.hypot(dx, dz);
      s.yaw = Math.atan2(-dx, -dz);
      if (dist > 0.35) {
        s.x += (dx / dist) * 11.5 * dt;
        s.z += (dz / dist) * 11.5 * dt;
      }
      const wave = sampleOcean(s.x, s.z, this.simTime, this.progress.stormIntensity);
      s.y = wave.height + 0.12;
      s.jawOpen = damp(s.jawOpen, 0.65, 9, dt);
      s.hitFlash = 0.25 + 0.25 * Math.sin(this.simTime * 28);

      s.stateTimer -= dt;
      if (s.stateTimer <= 0 || dist < 0.75) {
        s.state = 'bite';
        s.stateTimer = 7.5;
        s.biteTimer = 0.15;
      }
    } else if (s.state === 'bite') {
      s.x = this.raftX + Math.cos(s.orbitAngle) * edgeRadius;
      s.z = this.raftZ + Math.sin(s.orbitAngle) * edgeRadius;
      const dx = this.raftX - s.x;
      const dz = this.raftZ - s.z;
      s.yaw = Math.atan2(-dx, -dz);
      const wave = sampleOcean(s.x, s.z, this.simTime, this.progress.stormIntensity);
      s.y = wave.height + 0.18 + Math.sin(this.simTime * 16) * 0.08;
      s.jawOpen = 0.28 + 0.34 * Math.abs(Math.sin(this.simTime * 12));

      s.biteTimer -= dt;
      if (s.biteTimer <= 0) {
        s.biteTimer = 1.65;
        if (this.progress.altitude > 3.5) {
          s.state = 'retreat';
          s.stateTimer = 4.0;
          return;
        }
        const hullDmg = this.progress.raftLevel === 1 ? 12 : 9;
        this.applyHullDamage(hullDmg);
        this.impactPitchImpulse += (Math.random() - 0.5) * 0.24;
        this.impactRollImpulse += (Math.random() - 0.5) * 0.28;
        this.trauma = Math.min(1, this.trauma + 0.52);
        this.lensSplash = Math.min(1, this.lensSplash + 0.55);

        const pWorld = this.getPlayerWorldXZ();
        if (Math.hypot(pWorld[0] - s.x, pWorld[1] - s.z) < 3.4) {
          this.stats.hp = clamp(this.stats.hp - 8, 0, this.stats.maxHp);
          this.lensDamage = Math.min(1, this.lensDamage + 0.7);
        }

        const pan = this.computeSoundPan(s.x, s.z);
        this.sound.playSharkBite(pan);
        this.spawnBurst(s.x, s.y + 0.3, s.z, 16, [0.76, 0.58, 0.34], 4.2);

        // Lv.4+ Hull Scrap Spikes reflect thorn damage!
        if (spec.hasSpikes) {
          this.spawnBurst(s.x, s.y + 0.4, s.z, 18, [1.0, 0.76, 0.28], 4.8);
          this.damageShark(26, false, '船緣廢鐵尖刺反傷');
          return;
        }
        this.showToast(`船體遭巨鯊啃咬（耐久 -${hullDmg}）！擊退牠並以 [3] 維修錘修補！`);
      }

      s.stateTimer -= dt;
      if (s.stateTimer <= 0) {
        s.state = 'retreat';
        s.stateTimer = 3.0;
      }
    } else if (s.state === 'retreat') {
      const dx = s.x - this.raftX;
      const dz = s.z - this.raftZ;
      const dist = Math.max(0.1, Math.hypot(dx, dz));
      s.yaw = Math.atan2(-dx, -dz);
      s.x += (dx / dist) * 8.5 * dt;
      s.z += (dz / dist) * 8.5 * dt;
      const wave = sampleOcean(s.x, s.z, this.simTime, this.progress.stormIntensity);
      s.y = wave.height - 0.35;
      s.jawOpen = damp(s.jawOpen, 0, 8, dt);

      s.stateTimer -= dt;
      if (s.stateTimer <= 0) {
        s.state = 'circle';
        s.orbitAngle = Math.atan2(s.z - this.raftZ, s.x - this.raftX);
        s.orbitRadius = Math.max(edgeRadius + 8, dist);
        s.stateTimer = 7 + Math.random() * 6;
      }
    } else if (s.state === 'ko') {
      s.y -= 1.8 * dt;
      s.stateTimer -= dt;
      if (s.stateTimer <= 0) {
        s.state = 'hidden';
        s.respawnTimer = 28 + Math.random() * 14;
      }
    }

    this.updateSharkMatrices();
  }

  private updateSharkMatrices(): void {
    const s = this.shark;
    const koRoll = s.state === 'ko' ? 2.4 : 0;
    const swimRoll = Math.sin(s.tailPhase) * 0.08 + koRoll;
    const bitePitch = s.state === 'bite' ? 0.14 : s.state === 'telegraph' ? 0.08 : 0;
    mat4FromTRS(s.bodyMat, s.x, s.y, s.z, bitePitch, s.yaw, swimRoll, 1, 1, 1);

    mat4FromTRS(this.tmpMat, 0, 0.04, 1.92, 0, Math.sin(s.tailPhase) * 0.42, 0, 1, 1, 1);
    mat4Multiply(s.tailMat, s.bodyMat, this.tmpMat);

    mat4FromTRS(this.tmpMat, 0, -0.06, -1.02, -s.jawOpen, 0, 0, 1, 1, 1);
    mat4Multiply(s.jawMat, s.bodyMat, this.tmpMat);
  }

  private stepSerpentAI(dt: number): void {
    const sp = this.serpent;
    sp.hitFlash = Math.max(0, sp.hitFlash - dt * 6);

    if (!sp.active) {
      if (this.progress.raftLevel >= 3 || this.progress.seaZone !== 'shallows') {
        sp.respawnTimer -= dt;
        if (sp.respawnTimer <= 0 && !this.octopus.active) {
          sp.active = true;
          sp.state = 'orbit';
          sp.hp = 150;
          sp.maxHp = 150;
          sp.orbitAngle = this.raftYaw + (Math.random() - 0.5) * 1.4;
          sp.orbitRadius = 18.5;
          sp.stateTimer = 5.5;
          this.sound.playSerpentHiss(0);
          this.showToast('警告：腐蝕酸液海蛇現身！使用 [4-6] 遠程武器打斷牠的發光酸液吐息！');
        }
      }
      return;
    }

    if (sp.state === 'ko') {
      sp.y -= 2.2 * dt;
      sp.stateTimer -= dt;
      if (sp.stateTimer <= 0) {
        sp.active = false;
        sp.state = 'hidden';
        sp.respawnTimer = 36 + Math.random() * 18;
      }
    } else if (sp.state === 'orbit') {
      sp.orbitAngle += dt * 0.36;
      sp.x = this.raftX + Math.cos(sp.orbitAngle) * sp.orbitRadius;
      sp.z = this.raftZ + Math.sin(sp.orbitAngle) * sp.orbitRadius;
      const wave = sampleOcean(sp.x, sp.z, this.simTime, this.progress.stormIntensity);
      sp.y = wave.height + 1.05 + Math.sin(this.simTime * 3.5) * 0.35;
      sp.yaw = Math.atan2(-(this.raftX - sp.x), -(this.raftZ - sp.z));

      sp.stateTimer -= dt;
      if (sp.stateTimer <= 0) {
        sp.state = 'charging';
        sp.stateTimer = 2.3;
        this.sound.playSerpentHiss(this.computeSoundPan(sp.x, sp.z));
        this.showToast('酸液海蛇咽喉亮起綠光蓄力！快開火打斷（1.5 倍暴擊）！');
      }
    } else if (sp.state === 'charging') {
      sp.x = this.raftX + Math.cos(sp.orbitAngle) * sp.orbitRadius;
      sp.z = this.raftZ + Math.sin(sp.orbitAngle) * sp.orbitRadius;
      const wave = sampleOcean(sp.x, sp.z, this.simTime, this.progress.stormIntensity);
      sp.y = wave.height + 1.85;
      sp.yaw = Math.atan2(-(this.raftX - sp.x), -(this.raftZ - sp.z));
      sp.hitFlash = 0.25 + 0.25 * Math.sin(this.simTime * 22);

      sp.stateTimer -= dt;
      if (sp.stateTimer <= 0) {
        // Spit acid glob arcing onto the ship deck!
        const slot = this.projectilePool.find((p) => !p.active);
        if (slot) {
          const flightT = 1.25;
          slot.active = true;
          slot.kind = 'acid';
          slot.fromPlayer = false;
          slot.damage = 10;
          slot.x = sp.x;
          slot.y = sp.y + 0.3;
          slot.z = sp.z;
          slot.vx = (this.raftX - sp.x) / flightT;
          slot.vz = (this.raftZ - sp.z) / flightT;
          slot.vy = (this.raftHeaveY + 0.5 - sp.y + 0.5 * 10.5 * flightT * flightT) / flightT;
          slot.life = 2.2;
        }
        sp.state = 'orbit';
        sp.stateTimer = 6.2;
      }
    }

    mat4FromTRS(sp.headMat, sp.x, sp.y, sp.z, 0, sp.yaw, 0, 1.15, 1.15, 1.15);
    const backX = Math.sin(sp.yaw);
    const backZ = Math.cos(sp.yaw);
    const sideX = Math.cos(sp.yaw);
    const sideZ = -Math.sin(sp.yaw);
    for (let i = 0; i < sp.segMats.length; i++) {
      const distBack = (i + 1) * 1.45;
      const sway = Math.sin(this.simTime * 4.2 - i * 0.9) * 0.85;
      const sx = sp.x + backX * distBack + sideX * sway;
      const sz = sp.z + backZ * distBack + sideZ * sway;
      const sWave = sampleOcean(sx, sz, this.simTime, this.progress.stormIntensity);
      const sy = lerp(sp.y - 0.35, sWave.height + 0.15, (i + 1) / sp.segMats.length);
      const segScale = 1.0 - i * 0.10;
      mat4FromTRS(sp.segMats[i], sx, sy, sz, 0, sp.yaw + sway * 0.22, 0, segScale, segScale, segScale);
    }
  }

  private stepOctopusAI(dt: number): void {
    const o = this.octopus;
    o.mantleHitFlash = Math.max(0, o.mantleHitFlash - dt * 6);
    const spec = VESSEL_SPECS[this.progress.raftLevel];

    if (!o.active) {
      if (this.progress.raftLevel >= 5 || this.progress.seaZone === 'storm_abyss') {
        o.respawnTimer -= dt;
        if (o.respawnTimer <= 0) {
          o.active = true;
          o.phase = 'tentacles';
          o.mantleHp = o.mantleMaxHp;
          for (let i = 0; i < o.tentacles.length; i++) {
            const t = o.tentacles[i];
            t.alive = true;
            t.hp = t.maxHp;
            t.slamPhase = 0;
            t.slamTimer = 2.8 + i * 1.4;
            t.hitFlash = 0;
          }
          this.sound.playOctopusSlam(0);
          this.trauma = Math.min(1, this.trauma + 0.65);
          this.showToast('🐙 深海巨型章魚來襲！四條巨型觸手鎖死船體，斬斷所有觸手逼出主體！');
        }
      }
      return;
    }

    if (o.phase === 'tentacles') {
      const ringR = spec.halfSpan + 1.15;
      for (const t of o.tentacles) {
        if (!t.alive) continue;
        t.hitFlash = Math.max(0, t.hitFlash - dt * 6);
        const worldAng = t.angle + this.raftYaw;
        t.worldX = this.raftX + Math.cos(worldAng) * ringR;
        t.worldZ = this.raftZ + Math.sin(worldAng) * ringR;
        const wave = sampleOcean(t.worldX, t.worldZ, this.simTime, this.progress.stormIntensity);
        t.worldY = wave.height - 0.55;

        t.slamTimer -= dt;
        let tiltTowardShip = Math.sin(this.simTime * 2.4 + t.angle) * 0.18;
        if (t.slamTimer < 0.9 && t.slamTimer > 0) {
          // Windup telegraph rear-back
          tiltTowardShip = -0.35;
          t.hitFlash = 0.25 + 0.25 * Math.sin(this.simTime * 24);
        } else if (t.slamTimer <= 0) {
          // Slam onto deck!
          t.slamTimer = 4.6 + Math.random() * 2.0;
          t.slamPhase = 1.0;
          if (this.progress.altitude < 4) {
            this.applyHullDamage(14);
            this.trauma = Math.min(1, this.trauma + 0.62);
            this.impactRollImpulse += (Math.random() - 0.5) * 0.34;
            this.lensSplash = Math.min(1, this.lensSplash + 0.65);
            this.sound.playOctopusSlam(this.computeSoundPan(t.worldX, t.worldZ));
            this.spawnBurst(t.worldX, this.raftHeaveY + 0.8, t.worldZ, 24, [0.85, 0.93, 0.98], 4.8);
            this.showToast('巨型章魚觸手重砸甲板（船體 -14）！快射擊斬斷觸手！');
          }
        }
        if (t.slamPhase > 0) {
          t.slamPhase = Math.max(0, t.slamPhase - dt * 3.5);
          tiltTowardShip = lerp(0, 0.72, t.slamPhase);
        }

        const faceShipYaw = Math.atan2(-(this.raftX - t.worldX), -(this.raftZ - t.worldZ));
        mat4FromTRS(t.model, t.worldX, t.worldY, t.worldZ, tiltTowardShip, faceShipYaw, 0, 1, 1, 1);
      }
    } else if (o.phase === 'mantle') {
      const wave = sampleOcean(o.mantleX, o.mantleZ, this.simTime, this.progress.stormIntensity);
      o.mantleY = damp(o.mantleY, wave.height + 0.4, 3.2, dt);
      o.mantleYaw = Math.atan2(-(this.raftX - o.mantleX), -(this.raftZ - o.mantleZ));
      mat4FromTRS(o.mantleMat, o.mantleX, o.mantleY, o.mantleZ, 0, o.mantleYaw, Math.sin(this.simTime * 2) * 0.08, 1.15, 1.15, 1.15);

      o.phaseTimer -= dt;
      if (o.phaseTimer <= 0) {
        o.active = false;
        o.phase = 'hidden';
        o.respawnTimer = 46;
        this.showToast('深海巨型章魚潛回深淵撤退了。');
      }
    } else if (o.phase === 'ko') {
      o.mantleY -= 2.8 * dt;
      mat4FromTRS(o.mantleMat, o.mantleX, o.mantleY, o.mantleZ, 0.4, o.mantleYaw, 0, 1.15, 1.15, 1.15);
      o.phaseTimer -= dt;
      if (o.phaseTimer <= 0) {
        o.active = false;
        o.phase = 'hidden';
        o.respawnTimer = 64;
      }
    }
  }

  private stepLeviathanAI(dt: number): void {
    const lv = this.leviathan;
    lv.hitFlash = Math.max(0, lv.hitFlash - dt * 5.5);

    if (!lv.active) {
      if (
        this.progress.raftLevel >= 7 ||
        this.progress.seaZone === 'storm_abyss'
      ) {
        lv.respawnTimer -= dt;
        if (lv.respawnTimer <= 0 && !this.octopus.active) {
          lv.active = true;
          lv.state = 'orbit';
          lv.hp = lv.maxHp;
          lv.orbitAngle = this.raftYaw + 0.3;
          lv.stateTimer = 8.0;
          lv.attackTimer = 4.2;
          this.sound.playLeviathanRoar(0);
          this.trauma = Math.min(1, this.trauma + 0.55);
          this.showToast('🐉 史詩級 Boss「末日利維坦」破浪現身！使用 [7] 電磁軌道砲與防衛砲台集火頭部核心！');
        }
      }
      return;
    }

    const orbitR = 46;
    if (lv.state === 'ko') {
      lv.y -= 5.5 * dt;
      lv.stateTimer -= dt;
      if (lv.stateTimer <= 0) {
        lv.active = false;
        lv.state = 'hidden';
        lv.respawnTimer = 78;
      }
    } else {
      lv.orbitAngle += dt * (lv.state === 'breach' ? 0.26 : 0.19);
      lv.x = this.raftX + Math.cos(lv.orbitAngle) * orbitR;
      lv.z = this.raftZ + Math.sin(lv.orbitAngle) * orbitR;
      const wave = sampleOcean(lv.x, lv.z, this.simTime, this.progress.stormIntensity);
      const breachHeight = lv.state === 'breach' ? 11.5 + Math.sin(this.simTime * 2.6) * 4.5 : 3.2 + Math.sin(this.simTime * 1.8) * 1.6;
      lv.y = damp(lv.y, wave.height + breachHeight, 3.2, dt);
      lv.yaw = Math.atan2(-(this.raftX - lv.x), -(this.raftZ - lv.z));

      lv.stateTimer -= dt;
      if (lv.stateTimer <= 0) {
        if (lv.state === 'orbit') {
          lv.state = 'breach';
          lv.stateTimer = 7.5;
          this.sound.playLeviathanRoar(this.computeSoundPan(lv.x, lv.z));
          this.showToast('末日利維坦騰空躍出水面，正蓄力發射高能電漿水球！');
        } else {
          lv.state = 'orbit';
          lv.stateTimer = 9.0;
        }
      }

      // Fires glowing plasma hydro-orbs even at hovering vessels (up to 95m altitude)
      lv.attackTimer -= dt;
      if (lv.attackTimer <= 0 && this.progress.altitude < CLOUD_LAYER_TOP) {
        lv.attackTimer = lv.state === 'breach' ? 3.2 : 5.2;
        const slot = this.projectilePool.find((p) => !p.active);
        if (slot) {
          const dx = this.raftX - lv.x;
          const dy = this.raftHeaveY + 1.6 - (lv.y + 1.4);
          const dz = this.raftZ - lv.z;
          const dist = Math.max(0.1, Math.hypot(dx, dy, dz));
          const spd = 44;
          slot.active = true;
          slot.kind = 'plasma';
          slot.fromPlayer = false;
          slot.damage = 38;
          slot.x = lv.x;
          slot.y = lv.y + 1.4;
          slot.z = lv.z;
          slot.vx = (dx / dist) * spd;
          slot.vy = (dy / dist) * spd;
          slot.vz = (dz / dist) * spd;
          slot.life = 3.5;
          this.spawnBurst(lv.x, lv.y + 1.4, lv.z, 18, [0.28, 0.92, 1.0], 5.0);
        }
      }
    }

    mat4FromTRS(lv.headMat, lv.x, lv.y, lv.z, 0, lv.yaw, 0, 1, 1, 1);
    const backX = Math.sin(lv.yaw);
    const backZ = Math.cos(lv.yaw);
    const sideX = Math.cos(lv.yaw);
    const sideZ = -Math.sin(lv.yaw);
    for (let i = 0; i < lv.bodyMats.length; i++) {
      const distBack = (i + 1) * 5.0;
      const sway = Math.sin(this.simTime * 2.8 - i * 0.85) * 2.8;
      const bx = lv.x + backX * distBack + sideX * sway;
      const bz = lv.z + backZ * distBack + sideZ * sway;
      const by = lv.y - (i + 1) * 0.95 + Math.cos(this.simTime * 2.6 - i * 0.7) * 1.1;
      const sc = 1.0 - i * 0.08;
      mat4FromTRS(lv.bodyMats[i], bx, by, bz, 0, lv.yaw + sway * 0.08, 0, sc, sc, sc);
    }
    const tailDist = 30.5;
    const tailSway = Math.sin(this.simTime * 3.2 - 4.5) * 3.6;
    mat4FromTRS(
      lv.tailMat,
      lv.x + backX * tailDist + sideX * tailSway,
      lv.y - 4.5,
      lv.z + backZ * tailDist + sideZ * tailSway,
      0,
      lv.yaw + tailSway * 0.14,
      0,
      1,
      1,
      1,
    );
  }

  private updateInteractHint(): void {
    const ruin = this.findNearestLootableRuin(22);
    if (ruin) {
      const name = this.getRuinDisplayName(ruin.kind);
      this.nearbyRuinLabel = name;
      this.interactHint = `[E] 搜刮遺址：${name}`;
      return;
    }
    this.nearbyRuinLabel = null;

    if (this.countActiveBarnacles() > 0) {
      this.interactHint = '[E] 刮除船殼寄生藤壺（恢復船速與耐久）';
      return;
    }

    const pWorld = this.getPlayerWorldXZ();
    for (const d of this.debrisPool) {
      if (!d.active || d.snagged) continue;
      if (Math.hypot(d.x - pWorld[0], d.z - pWorld[1]) < 4.2) {
        this.interactHint = '[E] 直接撈取漂流物';
        return;
      }
    }

    if (this.progress.raftLevel >= 2 && !this.helmMode) {
      if (Math.hypot(this.playerLocalX - -1.45, this.playerLocalZ - 1.35) < 1.8) {
        this.interactHint = '[E] 操作淨水器（過濾淨水）';
        return;
      }
      if (Math.hypot(this.playerLocalX - 1.42, this.playerLocalZ - 1.28) < 1.8) {
        this.interactHint = '[E] 使用營火烤架（烤熟生魚）';
        return;
      }
    }

    if (this.stats.hull < this.stats.maxHull * 0.72 && this.selectedTool !== 'hammer') {
      this.interactHint = '船體受損！按 [3] 切換維修錘進行修補';
      return;
    }

    this.interactHint = null;
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    maxLife: number,
    color: [number, number, number],
    alpha: number,
    gravity: number,
  ): void {
    const p = this.particlePool[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = size;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.r = color[0];
    p.g = color[1];
    p.b = color[2];
    p.alpha = alpha;
    p.gravity = gravity;
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    color: [number, number, number],
    speed: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.75);
      this.spawnParticle(
        x + (Math.random() - 0.5) * 0.35,
        y + Math.random() * 0.25,
        z + (Math.random() - 0.5) * 0.35,
        Math.cos(ang) * spd,
        1.2 + Math.random() * speed * 0.9,
        Math.sin(ang) * spd,
        0.11 + Math.random() * 0.14,
        0.45 + Math.random() * 0.45,
        color,
        0.85,
        9.8,
      );
    }
  }

  private stepParticles(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
  }

  // === Camera & Render Submission ===

  private getPlayerWorldXZ(): [number, number] {
    const cosY = Math.cos(this.raftYaw);
    const sinY = Math.sin(this.raftYaw);
    return [
      this.raftX + this.playerLocalX * cosY + this.playerLocalZ * sinY,
      this.raftZ - this.playerLocalX * sinY + this.playerLocalZ * cosY,
    ];
  }

  private getCameraWorldPos(): [number, number, number] {
    const bobY = this.helmMode ? 0 : Math.sin(this.walkBobPhase) * 0.045;
    const eyeHeight = (this.progress.raftLevel >= 5 ? 1.85 : 1.65) + bobY;
    const [wx, wz] = this.getPlayerWorldXZ();
    const deckYOffset = -this.playerLocalX * Math.sin(this.raftRollZ) + this.playerLocalZ * Math.sin(this.raftPitchX);
    return [wx, this.raftHeaveY + eyeHeight + deckYOffset, wz];
  }

  private getLookForward(): [number, number, number] {
    const cp = Math.cos(this.playerPitch);
    return [
      -Math.sin(this.playerYaw) * cp,
      Math.sin(this.playerPitch),
      -Math.cos(this.playerYaw) * cp,
    ];
  }

  private computeSoundPan(wx: number, wz: number): number {
    const [px, pz] = this.getPlayerWorldXZ();
    const dx = wx - px;
    const dz = wz - pz;
    const rightX = Math.cos(this.playerYaw);
    const rightZ = -Math.sin(this.playerYaw);
    const dist = Math.max(1, Math.hypot(dx, dz));
    return clamp((dx * rightX + dz * rightZ) / dist, -1, 1);
  }

  private computeSharkBearingDeg(): number {
    const [px, pz] = this.getPlayerWorldXZ();
    let tx = this.shark.x;
    let tz = this.shark.z;
    if (this.leviathan.active && this.leviathan.state !== 'ko') {
      tx = this.leviathan.x;
      tz = this.leviathan.z;
    } else if (this.octopus.active) {
      if (this.octopus.phase === 'mantle') {
        tx = this.octopus.mantleX;
        tz = this.octopus.mantleZ;
      } else {
        const alive = this.octopus.tentacles.find((t) => t.alive);
        if (alive) {
          tx = alive.worldX;
          tz = alive.worldZ;
        }
      }
    } else if (this.serpent.active && this.serpent.state !== 'ko') {
      tx = this.serpent.x;
      tz = this.serpent.z;
    } else if (this.shark.state === 'hidden') {
      return 0;
    }
    const dx = tx - px;
    const dz = tz - pz;
    const worldAngle = Math.atan2(-dx, -dz);
    let diff = worldAngle - this.playerYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return Math.round((diff * 180) / Math.PI);
  }

  private computeRadarBlips(): RadarBlip[] {
    const range = VESSEL_SPECS[this.progress.raftLevel].radarRange;
    if (range <= 0) return [];
    const blips: RadarBlip[] = [];
    const rightX = Math.cos(this.playerYaw);
    const rightZ = -Math.sin(this.playerYaw);
    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);

    const pushBlip = (wx: number, wz: number, kind: RadarBlip['kind'], label: string) => {
      const dx = wx - this.raftX;
      const dz = wz - this.raftZ;
      const dist = Math.hypot(dx, dz);
      if (dist > range) return;
      const rx = (dx * rightX + dz * rightZ) / range;
      const rz = -(dx * fwdX + dz * fwdZ) / range; // -1 = top of radar (straight ahead)
      blips.push({ x: clamp(rx, -0.92, 0.92), z: clamp(rz, -0.92, 0.92), kind, label });
    };

    for (const r of this.ruinPool) {
      if (r.active && !r.looted) {
        pushBlip(
          r.x,
          r.z,
          'ruin',
          r.kind === 'research_station' ? '研究站' : r.kind === 'oilrig' ? '鑽油台' : r.kind === 'skyscraper' ? '高樓' : '浮標',
        );
      }
    }
    if (this.shark.state !== 'hidden' && this.shark.state !== 'ko') {
      pushBlip(this.shark.x, this.shark.z, 'monster', '巨鯊');
    }
    if (this.serpent.active && this.serpent.state !== 'ko') {
      pushBlip(this.serpent.x, this.serpent.z, 'monster', '酸液海蛇');
    }
    if (this.octopus.active && this.octopus.phase !== 'ko') {
      pushBlip(
        this.octopus.phase === 'mantle' ? this.octopus.mantleX : this.raftX,
        this.octopus.phase === 'mantle' ? this.octopus.mantleZ : this.raftZ,
        'monster',
        '巨型章魚',
      );
    }
    if (this.leviathan.active && this.leviathan.state !== 'ko') {
      pushBlip(this.leviathan.x, this.leviathan.z, 'monster', '利維坦');
    }
    if (this.waterspout.active) {
      pushBlip(this.waterspout.x, this.waterspout.z, 'hazard', '水龍捲');
    }
    if (this.tsunami.active) {
      pushBlip(this.tsunami.x, this.tsunami.z, 'hazard', '超級海嘯');
    }
    return blips;
  }

  private renderScene(): void {
    if (!this.renderer) return;

    const w = this.canvas.width || 1;
    const h = this.canvas.height || 1;
    const aspect = w / h;
    const fov = (this.layoutMode === 'portrait' ? 76 : 68) * (Math.PI / 180);
    // Extended far clip (960m) so 165m high-altitude Sky-Carrier sees ocean, cloud sea & 100m tsunami!
    mat4PerspectiveZO(this.projMat, fov, aspect, 0.08, 960);

    let camX = 0;
    let camY = 2.0;
    let camZ = 5.0;
    let lookX = 0;
    let lookY = 0.6;
    let lookZ = -10.0;
    let upX = 0;
    let upY = 1;
    let upZ = 0;
    const isOverlook = this.phase === 'playing' && this.overlookCamera && this.progress.raftLevel >= 7;
    const lookdevExternalCam =
      this.lookdevCamera === 'cam03_three_quarter' ||
      this.lookdevCamera === 'cam04_clay_wire' ||
      (this.lookdevCamera === 'cam02_closeup' && this.lookdevFocus !== 'tool_closeup');

    if (lookdevExternalCam) {
      const lv = this.progress.raftLevel;
      const baseY = this.raftHeaveY;
      if (this.lookdevCamera === 'cam02_closeup') {
        if (this.lookdevFocus === 'raft_knot') {
          camX = this.raftX - 2.25;
          camY = baseY + 0.92;
          camZ = this.raftZ - 2.05;
          lookX = this.raftX - 1.02;
          lookY = baseY + 0.22;
          lookZ = this.raftZ - 0.96;
        } else if (this.lookdevFocus === 'raft_waterline') {
          camX = this.raftX + 2.85;
          camY = baseY + 0.56;
          camZ = this.raftZ - 1.55;
          lookX = this.raftX + 1.15;
          lookY = baseY + 0.08;
          lookZ = this.raftZ - 0.35;
        } else if (this.lookdevFocus === 'lv2_canopy') {
          camX = this.raftX - 3.65;
          camY = baseY + 2.35;
          camZ = this.raftZ - 2.35;
          lookX = this.raftX - 0.55;
          lookY = baseY + 1.38;
          lookZ = this.raftZ + 0.85;
        } else if (this.lookdevFocus === 'lv2_grill') {
          camX = this.raftX + 3.05;
          camY = baseY + 1.35;
          camZ = this.raftZ + 2.65;
          lookX = this.raftX + 1.15;
          lookY = baseY + 0.45;
          lookZ = this.raftZ + 1.25;
        } else if (this.lookdevFocus === 'shark_bite') {
          const sx = this.shark.x;
          const sz = this.shark.z;
          // Side-front 3/4 framing clearly inspecting open jaws, gills, wet Clearcoat sheen & raft rim contact
          camX = sx + 1.25;
          camY = baseY + 1.15;
          camZ = sz - 2.65;
          lookX = sx * 0.58 + this.raftX * 0.42;
          lookY = baseY + 0.16;
          lookZ = sz * 0.58 + this.raftZ * 0.42;
        }
      } else {
        // Camera 03 (3/4 Overview) & Camera 04 (Clay + Wireframe Inspection)
        if (this.lookdevFocus === 'shark_bite' && this.shark.state !== 'hidden') {
          camX = this.shark.x + 1.85;
          camY = baseY + 1.85;
          camZ = this.shark.z - 3.35;
          lookX = this.shark.x * 0.55 + this.raftX * 0.45;
          lookY = baseY + 0.22;
          lookZ = this.shark.z * 0.55 + this.raftZ * 0.45;
        } else {
          const dist = lv === 1 ? 5.6 : 8.2;
          camX = this.raftX + dist * 0.72;
          camY = baseY + (lv === 1 ? 2.55 : 4.55);
          camZ = this.raftZ - dist * 0.78;
          lookX = this.raftX;
          lookY = baseY + (lv === 1 ? 0.35 : 0.92);
          lookZ = this.raftZ + 0.15;
        }
      }
    } else if (this.phase === 'title') {
      const orbit = this.simTime * 0.14 - 0.55;
      const orbitDist = 7.8 + Math.min(this.progress.raftLevel - 1, 9) * 1.4;
      camX = this.raftX + Math.sin(orbit) * orbitDist;
      camZ = this.raftZ + Math.cos(orbit) * orbitDist;
      camY = this.raftHeaveY + 3.2 + Math.min(this.progress.raftLevel - 1, 9) * 0.45 + Math.sin(this.simTime * 0.45) * 0.25;
      lookX = this.raftX - 2.0;
      lookY = this.raftHeaveY + 1.0;
      lookZ = this.raftZ - 12.0;
    } else if (isOverlook) {
      // High-Altitude Cinematic Overlook Camera [V] orbiting the colossal Destroyer / Sky-Carrier
      const dist = this.progress.raftLevel >= 10 ? 34 : this.progress.raftLevel >= 9 ? 26 : 20;
      const lift = this.progress.raftLevel >= 10 ? 15.5 : this.progress.raftLevel >= 9 ? 11.5 : 9.0;
      const pitchOff = clamp(-this.playerPitch * 12, -5.5, 14.0);
      camX = this.raftX + Math.sin(this.playerYaw) * dist;
      camZ = this.raftZ + Math.cos(this.playerYaw) * dist;
      camY = this.raftHeaveY + lift + pitchOff;
      lookX = this.raftX - Math.sin(this.playerYaw) * 14;
      lookY = this.raftHeaveY + 1.8 - clamp(this.progress.altitude * 0.04, 0, 5.5);
      lookZ = this.raftZ - Math.cos(this.playerYaw) * 14;
    } else {
      const pos = this.getCameraWorldPos();
      const shake = this.trauma * this.trauma;
      const shakeYaw = shake * Math.sin(this.simTime * 48) * 0.065;
      const shakePitch = shake * Math.cos(this.simTime * 57) * 0.055;
      const yaw = this.playerYaw + shakeYaw;
      const pitch = clamp(this.playerPitch + shakePitch + this.raftPitchX * 0.20, -1.22, 1.08);
      const cp = Math.cos(pitch);
      const fx = -Math.sin(yaw) * cp;
      const fy = Math.sin(pitch);
      const fz = -Math.cos(yaw) * cp;

      camX = pos[0];
      camY = pos[1];
      camZ = pos[2];
      lookX = camX + fx;
      lookY = camY + fy;
      lookZ = camZ + fz;

      const roll = this.raftRollZ * 0.25 + shake * Math.sin(this.simTime * 39) * 0.05;
      upX = Math.sin(roll);
      upY = Math.cos(roll);
      upZ = 0;
    }

    mat4LookAt(this.viewMat, camX, camY, camZ, lookX, lookY, lookZ, upX, upY, upZ);
    mat4Multiply(this.vpMat, this.projMat, this.viewMat);

    const camRight: [number, number, number] = [this.viewMat[0], this.viewMat[4], this.viewMat[8]];
    const camUp: [number, number, number] = [this.viewMat[1], this.viewMat[5], this.viewMat[9]];

    this.worldObjects.length = 0;

    // 1. Player Vessel (Lv.1 -> Lv.6)
    mat4FromTRS(
      this.raftMat,
      this.raftX,
      this.raftHeaveY,
      this.raftZ,
      this.raftPitchX,
      this.raftYaw,
      this.raftRollZ,
      1,
      1,
      1,
    );
    this.worldObjects.push({
      meshId: `raft_lv${this.progress.raftLevel}`,
      modelMatrix: this.raftMat,
      tint: [1, 1, 1, this.upgradeFlash * 0.55],
      emissiveBoost: this.progress.raftLevel >= 2 ? 0.5 : 0,
    });

    // Spinning Naval Radar Dish on Lv.5+ mast
    if (this.progress.raftLevel >= 5) {
      const lv = this.progress.raftLevel;
      const mastX = lv >= 10 ? 5.2 : 0;
      const mastY = lv >= 10 ? 8.6 : lv >= 9 ? 6.6 : lv >= 8 ? 6.4 : lv >= 7 ? 5.9 : lv === 6 ? 5.05 : 4.48;
      const mastZ = lv >= 10 ? 2.4 : lv >= 7 ? 2.8 : lv === 6 ? 2.20 : 2.00;
      mat4FromTRS(this.tmpMat, mastX, mastY, mastZ, 0, this.simTime * 2.4, 0, 1, 1, 1);
      mat4Multiply(this.radarDishMat, this.raftMat, this.tmpMat);
      this.worldObjects.push({
        meshId: 'radar_dish',
        modelMatrix: this.radarDishMat,
        tint: [1, 1, 1, 0],
        emissiveBoost: 0.4,
      });
    }

    // Lv.7+ Twin Semi-Auto Defense Turrets
    if (VESSEL_SPECS[this.progress.raftLevel].hasAutoTurret) {
      const specNow = VESSEL_SPECS[this.progress.raftLevel];
      const tx = specNow.halfSpan * 0.56;
      const ty = this.progress.raftLevel >= 10 ? 2.55 : 1.85;
      const tz = -specNow.halfSpan * 0.25;
      mat4FromTRS(this.tmpMat, -tx, ty, tz, 0, this.turretYawLeft, 0, 1, 1, 1);
      mat4Multiply(this.turretMats[0], this.raftMat, this.tmpMat);
      mat4FromTRS(this.tmpMat, tx, ty, tz, 0, this.turretYawRight, 0, 1, 1, 1);
      mat4Multiply(this.turretMats[1], this.raftMat, this.tmpMat);
      const tEmissive = this.turretsEnabled ? 0.9 : 0.15;
      this.worldObjects.push(
        { meshId: 'auto_turret', modelMatrix: this.turretMats[0], tint: [1, 1, 1, 0], emissiveBoost: tEmissive },
        { meshId: 'auto_turret', modelMatrix: this.turretMats[1], tint: [1, 1, 1, 0], emissiveBoost: tEmissive },
      );
    }

    // Lv.8+ Orbiting Recon Drone
    if (VESSEL_SPECS[this.progress.raftLevel].hasReconDrone) {
      const dAng = this.simTime * 0.72;
      const dRad = VESSEL_SPECS[this.progress.raftLevel].halfSpan + 8.5;
      const dx = this.raftX + Math.cos(dAng) * dRad;
      const dz = this.raftZ + Math.sin(dAng) * dRad;
      const dy = this.raftHeaveY + 11.5 + Math.sin(this.simTime * 2.1) * 1.2;
      mat4FromTRS(this.droneMat, dx, dy, dz, 0, -dAng, 0.18, 1.3, 1.3, 1.3);
      this.worldObjects.push({
        meshId: 'recon_drone',
        modelMatrix: this.droneMat,
        tint: [1, 1, 1, 0],
        emissiveBoost: 1.2,
      });
    }

    // Lv.8+ Glowing Energy Shield Ring around vessel hull
    if (this.stats.maxShield > 0 && this.stats.shield > 1) {
      const shieldScale = (VESSEL_SPECS[this.progress.raftLevel].halfSpan + 2.2) / 6.8;
      mat4FromTRS(this.tmpMat, 0, 1.35, 0, 0, this.simTime * 0.45, 0, shieldScale, 1.0, shieldScale);
      mat4Multiply(this.shieldRingMat, this.raftMat, this.tmpMat);
      this.worldObjects.push({
        meshId: 'shield_ring',
        modelMatrix: this.shieldRingMat,
        tint: [0.65, 0.95, 1.0, clamp(this.shieldFlash * 0.8, 0, 0.85)],
        emissiveBoost: 0.75 + this.shieldFlash * 1.4,
      });
    }

    // Hull cracks on damaged ship
    const hullPct = this.stats.hull / this.stats.maxHull;
    const crackOffsets: [number, number][] = [
      [-0.75, -0.85],
      [0.85, 0.35],
      [-0.35, 0.95],
    ];
    const crackCount = hullPct < 0.35 ? 3 : hullPct < 0.65 ? 2 : hullPct < 0.88 ? 1 : 0;
    for (let i = 0; i < crackCount; i++) {
      mat4FromTRS(this.tmpMat, crackOffsets[i][0], 0.17, crackOffsets[i][1], 0, i * 1.1, 0, 1, 1, 1);
      mat4Multiply(this.crackMats[i], this.raftMat, this.tmpMat);
      this.worldObjects.push({
        meshId: 'hull_crack',
        modelMatrix: this.crackMats[i],
        tint: [1, 1, 1, 0],
        emissiveBoost: 0,
      });
    }

    // Parasitic Barnacles & Deck Acid Pools
    for (const b of this.barnacles) {
      if (!b.active) continue;
      this.worldObjects.push({
        meshId: 'barnacle_cluster',
        modelMatrix: b.model,
        tint: [1, 1, 1, 0],
        emissiveBoost: 0.5,
      });
    }
    for (const ap of this.acidPools) {
      if (!ap.active) continue;
      this.worldObjects.push({
        meshId: 'acid_pool',
        modelMatrix: ap.model,
        tint: [1, 1, 1, 0],
        emissiveBoost: 0.8,
      });
    }

    // 2. Distant horizon skyline landmarks (follow ship lazily on horizon so ocean feels vast)
    for (let i = 0; i < HORIZON_RUINS.length; i++) {
      const r = HORIZON_RUINS[i];
      const hx = this.raftX + r.x;
      const hz = this.raftZ + r.z;
      if (isSphereInFrustum(this.vpMat, hx, 12, hz, 38)) {
        mat4FromTRS(this.horizonMats[i], hx, -2.0, hz, 0, r.yaw, 0, r.scale, r.scale, r.scale);
        this.worldObjects.push({
          meshId: r.meshId,
          modelMatrix: this.horizonMats[i],
          tint: [1, 1, 1, 0],
          emissiveBoost: 0.35,
        });
      }
    }

    // 3. Explorable Streaming Sea Ruins (Buoy, Skyscraper, Oil Rig, Research Station)
    for (const r of this.ruinPool) {
      if (!r.active) continue;
      if (!isSphereInFrustum(this.vpMat, r.x, 8, r.z, 30)) continue;
      const meshId =
        r.kind === 'buoy'
          ? 'ruin_buoy'
          : r.kind === 'skyscraper'
            ? 'ruin_skyscraper'
            : r.kind === 'oilrig'
              ? 'ruin_oilrig'
              : 'ruin_research_station';
      this.worldObjects.push({
        meshId,
        modelMatrix: r.model,
        tint: r.looted ? [0.68, 0.72, 0.75, 0] : [1, 1, 1, 0],
        emissiveBoost: r.looted ? 0 : 0.95,
      });
    }

    // 3b. High-altitude volumetric cloud sea is rendered seamlessly in the sky shader (zero hard low-poly cloud plates!)
    // Emit soft translucent volumetric cloud wisps around the Sky-Carrier when soaring above 48m
    if (this.progress.altitude > 48 && Math.random() < 0.45) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 16 + Math.random() * 58;
      this.spawnParticle(
        this.raftX + Math.cos(ang) * rad,
        this.progress.altitude - 6 - Math.random() * 22,
        this.raftZ + Math.sin(ang) * rad,
        1.8, 0.05, 0.9,
        14 + Math.random() * 14,
        4.2,
        [0.86, 0.90, 0.95],
        0.24,
        0,
      );
    }

    // 4. Floating Debris Pool
    for (const d of this.debrisPool) {
      if (!d.active) continue;
      if (!isSphereInFrustum(this.vpMat, d.x, d.y, d.z, 1.8)) continue;
      this.worldObjects.push({
        meshId: `debris_${d.type}`,
        modelMatrix: d.model,
        tint: [1, 1, 1, d.snagged ? 0.3 : 0],
        emissiveBoost: 0,
      });
    }

    // 5. Sea Monsters: Mutant Shark, Acid Sea Serpent, Deep-Sea Giant Octopus
    if (this.shark.state !== 'hidden') {
      const flash = clamp(this.shark.hitFlash, 0, 1);
      this.worldObjects.push(
        { meshId: 'shark_body', modelMatrix: this.shark.bodyMat, tint: [1, 1, 1, flash], emissiveBoost: this.shark.state === 'telegraph' ? 1.2 : 0.4 },
        { meshId: 'shark_tail', modelMatrix: this.shark.tailMat, tint: [1, 1, 1, flash], emissiveBoost: 0 },
        { meshId: 'shark_jaw', modelMatrix: this.shark.jawMat, tint: [1, 1, 1, flash], emissiveBoost: 0 },
      );
    }

    if (this.serpent.active) {
      const flash = clamp(this.serpent.hitFlash, 0, 1);
      const glow = this.serpent.state === 'charging' ? 1.6 : 0.35;
      this.worldObjects.push({
        meshId: 'serpent_head',
        modelMatrix: this.serpent.headMat,
        tint: [1, 1, 1, flash],
        emissiveBoost: glow,
      });
      for (const sm of this.serpent.segMats) {
        this.worldObjects.push({
          meshId: 'serpent_seg',
          modelMatrix: sm,
          tint: [1, 1, 1, flash * 0.7],
          emissiveBoost: 0,
        });
      }
    }

    if (this.octopus.active) {
      if (this.octopus.phase === 'tentacles') {
        for (const t of this.octopus.tentacles) {
          if (!t.alive) continue;
          this.worldObjects.push({
            meshId: 'octopus_tentacle',
            modelMatrix: t.model,
            tint: [1, 1, 1, clamp(t.hitFlash, 0, 1)],
            emissiveBoost: 0,
          });
        }
      } else {
        this.worldObjects.push({
          meshId: 'octopus_mantle',
          modelMatrix: this.octopus.mantleMat,
          tint: [1, 1, 1, clamp(this.octopus.mantleHitFlash, 0, 1)],
          emissiveBoost: 0.9,
        });
      }
    }

    if (this.leviathan.active) {
      const flash = clamp(this.leviathan.hitFlash, 0, 1);
      this.worldObjects.push({
        meshId: 'leviathan_head',
        modelMatrix: this.leviathan.headMat,
        tint: [1, 1, 1, flash],
        emissiveBoost: this.leviathan.state === 'breach' ? 1.5 : 0.85,
      });
      for (const bm of this.leviathan.bodyMats) {
        this.worldObjects.push({
          meshId: 'leviathan_body',
          modelMatrix: bm,
          tint: [1, 1, 1, flash * 0.75],
          emissiveBoost: 0.65,
        });
      }
      this.worldObjects.push({
        meshId: 'leviathan_tail',
        modelMatrix: this.leviathan.tailMat,
        tint: [1, 1, 1, flash * 0.6],
        emissiveBoost: 0.5,
      });
    }

    // 6. Ranged Projectiles & Weather 3D Disasters
    for (const p of this.projectilePool) {
      if (!p.active) continue;
      this.worldObjects.push({
        meshId: `proj_${p.kind}`,
        modelMatrix: p.model,
        tint: [1, 1, 1, 0],
        emissiveBoost:
          p.kind === 'rail' || p.kind === 'plasma'
            ? 1.9
            : p.kind === 'shell' || p.kind === 'acid'
              ? 1.1
              : 0.3,
      });
    }

    if (this.waterspout.active) {
      this.worldObjects.push({
        meshId: 'waterspout_funnel',
        modelMatrix: this.waterspout.model,
        tint: [1, 1, 1, 0],
        emissiveBoost: 0,
      });
    }

    if (this.tsunami.active) {
      this.worldObjects.push({
        meshId: 'tsunami_wall',
        modelMatrix: this.tsunami.model,
        tint: [1, 1, 1, 0],
        emissiveBoost: 0.35,
      });
    }

    if (this.lightningBolt.active) {
      this.worldObjects.push({
        meshId: 'lightning_bolt',
        modelMatrix: this.lightningBolt.model,
        tint: [1, 1, 1, 0],
        emissiveBoost: 2.0,
      });
    }

    // 7. Grappling Hook + Rope
    if (this.hook.phase === 'flying' || this.hook.phase === 'reeling') {
      mat4FromTRS(this.hookMat, this.hook.x, this.hook.y, this.hook.z, this.simTime * 4, this.playerYaw, 0, 1, 1, 1);
      this.worldObjects.push({ meshId: 'hook_projectile', modelMatrix: this.hookMat, tint: [1, 1, 1, 0], emissiveBoost: 0 });

      const fwd = this.getLookForward();
      const handX = camX + camRight[0] * 0.24 - camUp[0] * 0.24 + fwd[0] * 0.55;
      const handY = camY + camRight[1] * 0.24 - camUp[1] * 0.24 + fwd[1] * 0.55;
      const handZ = camZ + camRight[2] * 0.24 - camUp[2] * 0.24 + fwd[2] * 0.55;
      const rdx = this.hook.x - handX;
      const rdy = this.hook.y - handY;
      const rdz = this.hook.z - handZ;
      const ropeLen = Math.hypot(rdx, rdy, rdz);
      if (ropeLen > 0.1) {
        const ropeYaw = Math.atan2(rdx, rdz);
        const ropePitch = -Math.asin(clamp(rdy / ropeLen, -1, 1));
        mat4FromTRS(this.ropeMat, handX, handY, handZ, ropePitch, ropeYaw, 0, 1, 1, ropeLen);
        this.worldObjects.push({ meshId: 'rope_segment', modelMatrix: this.ropeMat, tint: [1, 1, 1, 0], emissiveBoost: 0 });
      }
    }

    // 8. First-Person Tool / Weapon Viewmodel (hidden in external High-Altitude Overlook or External Look-Dev Camera)
    this.viewModelObjects.length = 0;
    if (this.phase === 'playing' && !isOverlook && !lookdevExternalCam) {
      const idleBobY = Math.sin(this.simTime * 2.4) * 0.013 + Math.sin(this.walkBobPhase * 2) * 0.016;
      const idleBobX = Math.cos(this.walkBobPhase) * 0.014;
      const swingCurve = Math.sin(this.toolSwingAnim * Math.PI);

      let vx = 0.22 + idleBobX;
      let vy = -0.22 + idleBobY;
      let vz = -0.52;
      let vrx = 0;
      let vry = this.selectedTool === 'autocannon' || this.selectedTool === 'harpoon' ? 0 : 0.04;
      let vrz = 0;

      if (this.selectedTool === 'hook') {
        const pullback = this.hook.phase === 'charging' ? this.hook.charge * 0.22 : 0;
        vz += pullback - swingCurve * 0.25;
        vrx = pullback * 1.4 - swingCurve * 0.85;
        if (this.hook.phase === 'flying' || this.hook.phase === 'reeling') vy -= 0.16;
      } else if (this.selectedTool === 'spear') {
        vx = 0.27 + idleBobX;
        vy = -0.21 + idleBobY;
        vz = -0.38 - swingCurve * 0.52;
        vrx = 0.04 + swingCurve * 0.14;
        vry = 0.12;
      } else if (this.selectedTool === 'hammer') {
        vx = 0.34 + idleBobX;
        vy = -0.27 + idleBobY + swingCurve * 0.12;
        vz = -0.49 - swingCurve * 0.18;
        vrx = -swingCurve * 1.25;
        vry = 0.24;
        vrz = swingCurve * 0.35;
      } else if (this.selectedTool === 'crossbow') {
        vx = 0.24 + idleBobX;
        vy = -0.24 + idleBobY;
        vz = -0.46 + swingCurve * 0.08;
        vrx = swingCurve * 0.16;
      } else if (this.selectedTool === 'harpoon') {
        vx = 0.18 + idleBobX * 0.35;
        vy = -0.32 + idleBobY * 0.45;
        vz = -0.68 + swingCurve * 0.16;
        vrx = swingCurve * 0.18;
      } else if (this.selectedTool === 'autocannon') {
        vx = 0.0 + idleBobX * 0.4;
        vy = -0.30 + idleBobY * 0.5;
        vz = -0.54 + swingCurve * 0.10;
        vrx = swingCurve * 0.07;
      } else if (this.selectedTool === 'railgun') {
        vx = 0.26 + idleBobX * 0.5;
        vy = -0.25 + idleBobY * 0.6;
        vz = -0.44 + swingCurve * 0.18;
        vrx = swingCurve * 0.16;
      }

      mat4FromTRS(this.vmMat, vx, vy, vz, vrx, vry, vrz, 1, 1, 1);
      this.viewModelObjects.push({
        meshId: `tool_${this.selectedTool}`,
        modelMatrix: this.vmMat,
        tint: [1, 1, 1, 0],
        emissiveBoost: this.selectedTool === 'railgun' ? 1.2 : 0.2,
        isViewModel: true,
      });
    }

    // Pack particles
    let pCount = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      const o = pCount * 8;
      const lifeRatio = clamp(p.life / p.maxLife, 0, 1);
      this.particleUploadBuf[o] = p.x;
      this.particleUploadBuf[o + 1] = p.y;
      this.particleUploadBuf[o + 2] = p.z;
      this.particleUploadBuf[o + 3] = p.size * (0.55 + lifeRatio * 0.45);
      this.particleUploadBuf[o + 4] = p.r;
      this.particleUploadBuf[o + 5] = p.g;
      this.particleUploadBuf[o + 6] = p.b;
      this.particleUploadBuf[o + 7] = p.alpha * lifeRatio;
      pCount++;
    }

    const presetOverride = this.lookdevPreset
      ? getLookDevPresetState(this.lookdevPreset, this.lookdevLightning)
      : null;

    const sky = presetOverride
      ? presetOverride.lighting
      : computeSkyLighting(
          this.progress.timeOfDay,
          this.progress.stormIntensity,
          this.lightningFlash,
          this.progress.altitude,
          this.progress.acidIntensity,
        );
    const activeStorm = presetOverride ? presetOverride.stormIntensity : this.progress.stormIntensity;
    const activeFog = presetOverride ? presetOverride.fogIntensity : this.progress.fogIntensity;
    const activeAcid = presetOverride ? presetOverride.acidIntensity : this.progress.acidIntensity;
    const activeAlt = presetOverride ? presetOverride.altitude : this.progress.altitude;
    const activeClouds = presetOverride ? presetOverride.cloudDensity : this.cloudDensity;
    const activeLightning = presetOverride ? this.lookdevLightning : this.lightningFlash;

    const fireFlicker =
      this.progress.raftLevel >= 2 && this.progress.raftLevel <= 4
        ? presetOverride
          ? presetOverride.campfireIntensity
          : 0.95 + 0.25 * Math.sin(this.simTime * 15.0) + (sky.isNight ? 0.8 : 0.2)
        : 0;

    // Marine Searchlight (Lv.5+): points slightly downward along camera/bow look direction
    const lightActive = this.searchlightOn && VESSEL_SPECS[this.progress.raftLevel].hasSearchlight;
    const lookFwd = this.getLookForward();
    const searchDir: [number, number, number] = [lookFwd[0], clamp(lookFwd[1] - 0.14, -0.55, 0.35), lookFwd[2]];
    const sLen = Math.hypot(searchDir[0], searchDir[1], searchDir[2]) || 1;
    const activeSearchlight = presetOverride
      ? this.progress.raftLevel >= 5
        ? presetOverride.searchlightIntensity
        : 0
      : lightActive
        ? sky.isNight
          ? 2.4
          : 1.5
        : 0;

    const activeAuditMode: AuditRenderMode =
      this.lookdevCamera === 'cam04_clay_wire' ? 2 : this.lookdevAuditMode;

    const uniforms: FrameUniforms = {
      viewProjection: this.vpMat,
      viewMatrix: this.viewMat,
      projectionMatrix: this.projMat,
      cameraPos: [camX, camY, camZ],
      cameraRight: camRight,
      cameraUp: camUp,
      raftPos: [this.raftX, this.raftHeaveY, this.raftZ],
      time: this.simTime,
      stormIntensity: activeStorm,
      lightningFlash: activeLightning,
      sunDir: sky.sunDir,
      sunColor: sky.sunColor,
      skyZenith: sky.skyZenith,
      skyHorizon: sky.skyHorizon,
      fogColor: presetOverride?.fogColorOverride
        ? presetOverride.fogColorOverride
        : activeFog > 0.25
          ? [
              lerp(sky.fogColor[0], 0.50, activeFog * 0.75),
              lerp(sky.fogColor[1], 0.58, activeFog * 0.75),
              lerp(sky.fogColor[2], 0.62, activeFog * 0.75),
            ]
          : sky.fogColor,
      ambientColor: sky.ambientColor,
      campfirePos: [this.raftX + 1.42, this.raftHeaveY + 0.55, this.raftZ + 1.28],
      campfireIntensity: fireFlicker,
      fogIntensity: activeFog,
      searchlightPos: [this.raftX, this.raftHeaveY + 3.2, this.raftZ],
      searchlightDir: [searchDir[0] / sLen, searchDir[1] / sLen, searchDir[2] / sLen],
      searchlightIntensity: activeSearchlight,
      altitude: activeAlt,
      cloudDensity: activeClouds,
      acidIntensity: activeAcid,
      arTransparentSky: this.arSkyEnabled,
      auditMode: activeAuditMode,
    };

    this.renderer.renderFrame(
      uniforms,
      this.worldObjects,
      this.viewModelObjects,
      this.particleUploadBuf,
      pCount,
    );
  }

  // === Persistence ===

  private buildSavePayload(): SavePayload {
    return {
      version: 3,
      savedAt: Date.now(),
      stats: { ...this.stats },
      inventory: { ...this.inventory },
      progress: { ...this.progress },
      selectedTool: this.selectedTool,
    };
  }

  private saveToLocalStorage(): void {
    try {
      const code = serializeSaveCode(this.buildSavePayload());
      localStorage.setItem(SAVE_STORAGE_KEY, code);
      this.hasSavedGame = true;
    } catch {
      // Ignore storage quota errors
    }
  }

  private peekSavedGame(): SavePayload | null {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return null;
      return deserializeSaveCode(raw);
    } catch {
      return null;
    }
  }

  private applySavePayload(p: SavePayload): void {
    this.stats = { ...p.stats };
    this.inventory = { ...p.inventory };
    this.progress = { ...p.progress };
    this.selectedTool = isToolUnlocked(p.selectedTool, p.progress.raftLevel) ? p.selectedTool : 'hook';
    this.helmMode = false;
    this.cruiseThrottle = 0;
    this.vesselSpeed = 0;
    this.searchlightOn = VESSEL_SPECS[p.progress.raftLevel].hasSearchlight;
    this.targetAltitude = p.progress.altitude;
    this.verticalSpeed = 0;
    this.cloudDensity = computeCloudDensity(p.progress.altitude);
    this.wasAboveClouds = p.progress.altitude >= CLOUD_LAYER_TOP;
    this.overlookCamera = false;
    this.turretsEnabled = VESSEL_SPECS[p.progress.raftLevel].hasAutoTurret;
    this.raftHeaveY = p.progress.altitude > 1 ? p.progress.altitude + 1.0 : 0;
    this.hook.phase = 'idle';
    this.hook.charge = 0;
    this.shark = this.createInitialShark();
    this.serpent = this.createInitialSerpent();
    this.octopus = this.createInitialOctopus();
    this.leviathan = this.createInitialLeviathan();
    this.waterspout.active = false;
    this.tsunami.active = false;
    if (p.progress.weatherPhase === 'tsunami') {
      this.spawnTsunami();
    }
    for (const b of this.barnacles) b.active = false;
    for (const ap of this.acidPools) ap.active = false;
  }

  private showToast(text: string): void {
    this.toastText = text;
    this.toastTimer = 3.8;
  }

  private handleResize(): void {
    if (!this.renderer) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.renderer.resize(rect.width, rect.height, window.devicePixelRatio || 1);
    }
  }

  private pushSnapshotNow(): void {
    const lowVital = Math.max(
      this.stats.hunger < 25 ? (25 - this.stats.hunger) / 25 : 0,
      this.stats.thirst < 25 ? (25 - this.stats.thirst) / 25 : 0,
    );
    const compassDeg = (((-this.playerYaw * 180) / Math.PI) % 360 + 360) % 360;
    const spec = VESSEL_SPECS[this.progress.raftLevel];

    let activeThreatLabel: string | null = null;
    let activeThreatHpPct = 0;
    if (this.leviathan.active && this.leviathan.state !== 'ko') {
      activeThreatLabel =
        this.leviathan.state === 'breach'
          ? '🐉 史詩 Boss 末日利維坦（電漿蓄力！）'
          : '🐉 史詩 Boss 末日利維坦';
      activeThreatHpPct = clamp((this.leviathan.hp / this.leviathan.maxHp) * 100, 0, 100);
    } else if (this.octopus.active && this.octopus.phase !== 'ko') {
      if (this.octopus.phase === 'tentacles') {
        const left = this.octopus.tentacles.filter((t) => t.alive).length;
        activeThreatLabel = `深海巨型章魚 · 觸手剩餘 ${left}/4`;
        activeThreatHpPct = (left / 4) * 100;
      } else {
        activeThreatLabel = '深海巨型章魚 · 主體';
        activeThreatHpPct = clamp((this.octopus.mantleHp / this.octopus.mantleMaxHp) * 100, 0, 100);
      }
    } else if (this.serpent.active && this.serpent.state !== 'ko') {
      activeThreatLabel = this.serpent.state === 'charging' ? '酸液海蛇（蓄力吐息！）' : '腐蝕酸液海蛇';
      activeThreatHpPct = clamp((this.serpent.hp / this.serpent.maxHp) * 100, 0, 100);
    } else if (this.shark.state !== 'hidden' && this.shark.state !== 'ko') {
      activeThreatLabel = this.shark.state === 'bite' ? '變異巨鯊（啃咬中！）' : this.shark.state === 'telegraph' ? '變異巨鯊（撲咬蓄力！）' : '變異巨鯊';
      activeThreatHpPct = clamp((this.shark.hp / this.shark.maxHp) * 100, 0, 100);
    }

    this.onSnapshot({
      phase: this.phase,
      rendererKind: this.renderer?.kind ?? 'webgpu',
      hasSavedGame: this.hasSavedGame,
      stats: { ...this.stats },
      inventory: { ...this.inventory },
      progress: { ...this.progress },
      selectedTool: this.selectedTool,
      hookCharge: this.hook.charge,
      hookActive: this.hook.phase === 'flying' || this.hook.phase === 'reeling',
      sharkActive: activeThreatLabel !== null,
      sharkState: this.shark.state,
      sharkHpPct: activeThreatHpPct,
      sharkBearingDeg: this.computeSharkBearingDeg(),
      compassDeg: Math.round(compassDeg),
      interactHint: this.interactHint,
      toastText: this.toastText,
      fps: this.currentFps,
      muted: this.sound.isMuted(),
      quality: this.quality,
      layoutMode: this.layoutMode,
      gyroEnabled: this.gyroEnabled,
      gyroSupported: this.gyroSupported,
      arSkyEnabled: this.arSkyEnabled,
      craftingOpen: this.craftingOpen,
      helmMode: this.helmMode,
      vesselSpeedKts: Math.round(this.vesselSpeed * 1.94 * 10) / 10,
      throttlePct: Math.round(this.cruiseThrottle * 100),
      searchlightOn: this.searchlightOn,
      hasSearchlight: spec.hasSearchlight,
      radarRange: spec.radarRange,
      radarBlips: this.computeRadarBlips(),
      radarSweepDeg: Math.round(this.radarSweepDeg),
      barnacleCount: this.countActiveBarnacles(),
      activeThreatLabel,
      activeThreatHpPct,
      nearbyRuinLabel: this.nearbyRuinLabel,
      altitude: Math.round(this.progress.altitude),
      maxAltitude: spec.maxAltitude,
      targetAltitude: Math.round(this.targetAltitude),
      cloudDensity: this.cloudDensity,
      aboveClouds: this.progress.altitude >= CLOUD_LAYER_TOP,
      overlookCamera: this.overlookCamera,
      hasAutoTurret: spec.hasAutoTurret,
      turretsEnabled: this.turretsEnabled,
      hasGreenhouse: spec.hasGreenhouse,
      hasReconDrone: spec.hasReconDrone,
      tsunamiActive: this.tsunami.active,
      tsunamiDistM: Math.round(this.tsunami.distance),
      acidRainActive: this.progress.weatherPhase === 'acid_rain' && this.progress.altitude < 95,
      leviathanActive: this.leviathan.active && this.leviathan.state !== 'ko',
      lensRain: clamp(this.progress.stormIntensity, 0, 1),
      lensSplash: clamp(this.lensSplash, 0, 1),
      lensDamage: clamp(this.lensDamage + (this.stats.hp < 30 ? 0.35 : 0), 0, 1),
      lensVitalBlur: clamp(lowVital, 0, 1),
      lensLightning: clamp(this.lightningFlash, 0, 1),
      lowHpHeartbeat: this.phase === 'playing' && this.stats.hp < 30,
      deathReason: this.deathReason,
      upgradeFlash: this.upgradeFlash,
      lastCraftSuccess: this.lastCraftSuccess,
    });
  }

  dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.timeoutId);
    this.resizeObserver?.disconnect();
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('deviceorientation', this.onDeviceOrientBound);
    this.sound.dispose();
    this.renderer?.dispose();
    this.renderer = null;
    if (typeof window !== 'undefined') {
      delete (window as unknown as Record<string, unknown>)['__abyssalLookdev'];
    }
    if (typeof document !== 'undefined') {
      document.body.classList.remove('lookdev-hide-hud');
    }
  }
}
