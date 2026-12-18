import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  PLATFORM_ID,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  OceanGameController,
  type CraftSuccessNotice,
  type HudSnapshot,
} from '../game/game-controller';
import {
  createInitialInventory,
  createInitialProgress,
  createInitialStats,
  type CraftRecipe,
  type LayoutMode,
  type QualityLevel,
  type ToolId,
} from '../game/survival';
import { TitleOverlay } from './components/title-overlay';
import { LensEffects } from './components/lens-effects';
import { GameHud } from './components/hud';
import { CraftingModal } from './components/crafting-modal';
import { CraftSuccessPopup } from './components/craft-success-popup';
import { PauseModal } from './components/pause-modal';
import { GameOverModal } from './components/gameover-modal';

function createDefaultSnapshot(): HudSnapshot {
  return {
    phase: 'title',
    rendererKind: 'webgpu',
    hasSavedGame: false,
    stats: createInitialStats(1),
    inventory: createInitialInventory(),
    progress: createInitialProgress(),
    selectedTool: 'hook',
    hookCharge: 0,
    hookActive: false,
    sharkActive: false,
    sharkState: 'hidden',
    sharkHpPct: 100,
    sharkBearingDeg: 0,
    compassDeg: 0,
    interactHint: null,
    toastText: null,
    fps: 60,
    muted: false,
    quality: 'high',
    layoutMode: 'landscape',
    gyroEnabled: false,
    gyroSupported: false,
    arSkyEnabled: false,
    craftingOpen: false,
    helmMode: false,
    vesselSpeedKts: 0,
    throttlePct: 0,
    searchlightOn: false,
    hasSearchlight: false,
    radarRange: 0,
    radarBlips: [],
    radarSweepDeg: 0,
    barnacleCount: 0,
    activeThreatLabel: null,
    activeThreatHpPct: 0,
    nearbyRuinLabel: null,
    lensRain: 0,
    lensSplash: 0,
    lensDamage: 0,
    lensVitalBlur: 0,
    lensLightning: 0,
    lowHpHeartbeat: false,
    deathReason: '',
    upgradeFlash: 0,
    altitude: 0,
    maxAltitude: 0,
    targetAltitude: 0,
    cloudDensity: 0,
    aboveClouds: false,
    overlookCamera: false,
    hasAutoTurret: false,
    turretsEnabled: true,
    hasGreenhouse: false,
    hasReconDrone: false,
    tsunamiActive: false,
    tsunamiDistM: 0,
    acidRainActive: false,
    leviathanActive: false,
    lastCraftSuccess: null,
  };
}

@Component({
  selector: 'app-root',
  imports: [
    TitleOverlay,
    LensEffects,
    GameHud,
    CraftingModal,
    CraftSuccessPopup,
    PauseModal,
    GameOverModal,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements AfterViewInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('oceanCanvas');

  private controller: OceanGameController | null = null;
  private downX = 0;
  private downY = 0;
  private pointerDownMs = 0;
  private lastCraftNoticeId = 0;
  private craftAutoHideTimer: ReturnType<typeof setTimeout> | null = null;
  private craftExitTimer: ReturnType<typeof setTimeout> | null = null;
  private craftingModalExitTimer: ReturnType<typeof setTimeout> | null = null;

  readonly snap = signal<HudSnapshot>(createDefaultSnapshot());
  readonly exportedSaveCode = signal<string>('');
  readonly initError = signal<string | null>(null);
  readonly craftingMounted = signal<boolean>(false);
  readonly craftingExiting = signal<boolean>(false);
  readonly activeCraftNotice = signal<CraftSuccessNotice | null>(null);
  readonly craftNoticeLeaving = signal<boolean>(false);

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;

    const params = new URLSearchParams(window.location.search);
    const autoStart = params.get('autostart') === '1';

    this.controller = new OceanGameController(canvas, (nextSnap) => {
      this.snap.set(nextSnap);
      this.syncCraftingModalAnimation(nextSnap.phase === 'playing' && nextSnap.craftingOpen);
      const notice = nextSnap.lastCraftSuccess;
      if (notice && notice.id !== this.lastCraftNoticeId) {
        this.lastCraftNoticeId = notice.id;
        this.showCraftSuccessNotice(notice);
      }
    });

    void this.controller.init(autoStart).catch(() => {
      this.initError.set('無法初始化 3D 繪圖環境（需要支援 WebGPU 或 WebGL2 的瀏覽器）。');
    });
  }

  ngOnDestroy(): void {
    this.clearPopupTimers();
    this.controller?.dispose();
    this.controller = null;
  }

  private clearPopupTimers(): void {
    if (this.craftAutoHideTimer !== null) {
      clearTimeout(this.craftAutoHideTimer);
      this.craftAutoHideTimer = null;
    }
    if (this.craftExitTimer !== null) {
      clearTimeout(this.craftExitTimer);
      this.craftExitTimer = null;
    }
    if (this.craftingModalExitTimer !== null) {
      clearTimeout(this.craftingModalExitTimer);
      this.craftingModalExitTimer = null;
    }
  }

  private syncCraftingModalAnimation(shouldOpen: boolean): void {
    if (shouldOpen) {
      if (this.craftingModalExitTimer !== null) {
        clearTimeout(this.craftingModalExitTimer);
        this.craftingModalExitTimer = null;
      }
      this.craftingExiting.set(false);
      this.craftingMounted.set(true);
    } else if (this.craftingMounted() && !this.craftingExiting()) {
      this.craftingExiting.set(true);
      this.craftingModalExitTimer = setTimeout(() => {
        this.craftingMounted.set(false);
        this.craftingExiting.set(false);
        this.craftingModalExitTimer = null;
      }, 175);
    }
  }

  private showCraftSuccessNotice(notice: CraftSuccessNotice): void {
    if (this.craftAutoHideTimer !== null) {
      clearTimeout(this.craftAutoHideTimer);
      this.craftAutoHideTimer = null;
    }
    if (this.craftExitTimer !== null) {
      clearTimeout(this.craftExitTimer);
      this.craftExitTimer = null;
    }
    this.craftNoticeLeaving.set(false);
    this.activeCraftNotice.set(notice);

    const visibleMs = notice.isUpgrade ? 3600 : 2400;
    this.craftAutoHideTimer = setTimeout(() => {
      this.craftAutoHideTimer = null;
      this.dismissCraftNotice();
    }, visibleMs);
  }

  dismissCraftNotice(): void {
    if (!this.activeCraftNotice() || this.craftNoticeLeaving()) return;
    if (this.craftAutoHideTimer !== null) {
      clearTimeout(this.craftAutoHideTimer);
      this.craftAutoHideTimer = null;
    }
    this.craftNoticeLeaving.set(true);
    this.craftExitTimer = setTimeout(() => {
      this.activeCraftNotice.set(null);
      this.craftNoticeLeaving.set(false);
      this.craftExitTimer = null;
    }, 205);
  }

  onCanvasPointerDown(e: PointerEvent): void {
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.pointerDownMs = performance.now();
    this.controller?.onCanvasPointerDown(e);
  }

  onCanvasPointerUp(e: PointerEvent): void {
    // Quick tap (< 8px drag and < 260ms) fires active tool for seamless mouse/touch play
    const dist = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
    const elapsed = performance.now() - this.pointerDownMs;
    if (dist < 8 && elapsed < 260 && this.snap().phase === 'playing' && !this.snap().craftingOpen) {
      this.controller?.onPrimaryActionDown();
      if (this.snap().selectedTool === 'hook') {
        this.controller?.onPrimaryActionUp();
      }
    }
  }

  startNew(): void {
    this.exportedSaveCode.set('');
    this.controller?.startNewGame();
  }

  continueGame(): void {
    this.exportedSaveCode.set('');
    this.controller?.continueSavedGame();
  }

  resumeGame(): void {
    this.controller?.resumeGame();
  }

  pauseGame(): void {
    this.exportedSaveCode.set('');
    this.controller?.pauseGame();
  }

  returnToTitle(): void {
    this.controller?.returnToTitle();
  }

  respawnOnRaft(): void {
    this.controller?.respawnOnRaft();
  }

  selectTool(tool: ToolId): void {
    this.controller?.selectTool(tool);
  }

  cycleTool(): void {
    this.controller?.cycleTool();
  }

  openCrafting(): void {
    this.controller?.toggleCrafting(true);
  }

  closeCrafting(): void {
    this.controller?.toggleCrafting(false);
  }

  craftRecipe(id: CraftRecipe['id']): void {
    this.controller?.craftRecipe(id);
  }

  consumeItem(item: 'cookedFish' | 'rawFish' | 'cleanWater'): void {
    this.controller?.consumeFoodOrWater(item);
  }

  toggleGyro(): void {
    void this.controller?.toggleGyroscope();
  }

  toggleMute(): void {
    this.controller?.toggleMute();
  }

  setQuality(q: QualityLevel): void {
    this.controller?.setQuality(q);
  }

  setLayout(m: LayoutMode): void {
    this.controller?.setLayoutMode(m);
  }

  exportSave(): void {
    const code = this.controller?.exportSaveCode() ?? '';
    this.exportedSaveCode.set(code);
    if (code && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(code).catch(() => undefined);
    }
  }

  importSave(code: string): void {
    this.controller?.importSaveCode(code);
  }

  onPrimaryDown(): void {
    this.controller?.onPrimaryActionDown();
  }

  onPrimaryUp(): void {
    this.controller?.onPrimaryActionUp();
  }

  triggerInteract(): void {
    this.controller?.triggerInteract();
  }

  onMoveJoystick(v: { x: number; y: number }): void {
    this.controller?.setVirtualMove(v.x, v.y);
  }

  toggleHelm(): void {
    this.controller?.toggleHelmMode();
  }

  toggleSearchlight(): void {
    this.controller?.toggleSearchlight();
  }

  setThrottle(v: number): void {
    this.controller?.setThrottlePreset(v);
  }

  setAltitudePreset(meters: number): void {
    this.controller?.setAltitudePreset(meters);
  }

  nudgeAltitude(delta: number): void {
    this.controller?.nudgeAltitude(delta);
  }

  toggleOverlook(): void {
    this.controller?.toggleOverlookCamera();
  }

  toggleTurrets(): void {
    this.controller?.toggleAutoTurrets();
  }

  onUiSound(kind: 'tab' | 'click'): void {
    if (kind === 'tab') {
      this.controller?.playUiTab();
    } else {
      this.controller?.playUiClick();
    }
  }
}
