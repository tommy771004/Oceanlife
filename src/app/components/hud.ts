import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { HudSnapshot } from '../../game/game-controller';
import { isToolUnlocked, VESSEL_SPECS, type ToolId } from '../../game/survival';

interface ToolDockItem {
  id: ToolId;
  key: string;
  name: string;
  fullName: string;
  ammoKind?: 'bolts' | 'shells' | 'railCells';
}

const ALL_TOOLS: readonly ToolDockItem[] = [
  { id: 'hook', key: '1', name: '鉤爪', fullName: '簡易打撈鉤爪 (Lv.1)' },
  { id: 'spear', key: '2', name: '木矛', fullName: '近戰長矛' },
  { id: 'hammer', key: '3', name: '維修錘', fullName: '船體維修錘' },
  { id: 'crossbow', key: '4', name: '十字弓', fullName: '遠程十字弓', ammoKind: 'bolts' },
  { id: 'harpoon', key: '5', name: '魚叉砲', fullName: '重型魚叉砲 — 準備就緒', ammoKind: 'bolts' },
  { id: 'autocannon', key: '6', name: '機砲塔', fullName: '艦載雙聯機砲', ammoKind: 'shells' },
  { id: 'railgun', key: '7', name: '磁軌砲', fullName: '艦載電磁軌道砲 — 充能完畢', ammoKind: 'railCells' },
];

const STAMINA_SEGMENTS = [0, 1, 2, 3, 4, 5, 6, 7] as const;

@Component({
  selector: 'app-game-hud',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed inset-0 z-20 pointer-events-none select-none">
      <!-- TOP-LEFT HEADER: Adapts between Normal Gameplay & Reference Crafting/Resource Mode -->
      @if (snap().craftingOpen) {
        <div class="fixed top-3 left-3 sm:top-5 sm:left-6 flex flex-col gap-0.5 max-w-[46vw] sm:max-w-[460px]">
          <h1
            class="font-display text-base sm:text-2xl font-bold tracking-wider text-white leading-tight truncate"
            style="text-shadow: 0 2px 8px rgba(0,0,0,0.9);"
          >
            合成與物資管理
          </h1>
          <p
            class="text-[10px] sm:text-xs font-medium tracking-wider text-[#cbd6de] uppercase truncate"
            style="text-shadow: 0 1px 4px rgba(0,0,0,0.92);"
          >
            背包與製造介面 · Lv.{{ snap().progress.raftLevel }} {{ vesselName() }}
          </p>
        </div>

        <!-- TOP-RIGHT OBJECTIVE SCRIM (Matches image_021b9b08.jpeg) -->
        <div
          class="fixed top-3 right-0 sm:top-5 pl-8 pr-3 sm:pl-12 sm:pr-6 py-1.5 sm:py-2 flex flex-col items-end text-right max-w-[52vw] sm:max-w-[420px]"
          style="background: linear-gradient(90deg, transparent 0%, rgba(6,12,18,0.78) 28%, rgba(6,12,18,0.90) 100%);"
        >
          <span
            class="font-display text-[11px] sm:text-sm font-bold tracking-wider text-[#e9bf6e]"
            style="text-shadow: 0 1px 4px rgba(0,0,0,0.9);"
          >
            目前目標：
          </span>
          <span
            class="text-[10px] sm:text-xs font-medium tracking-wide text-[#f2f6f9] mt-0.5 line-clamp-2"
            style="text-shadow: 0 1px 4px rgba(0,0,0,0.92);"
          >
            {{ objectiveText() }}
          </span>
        </div>
      } @else {
        <!-- TOP-LEFT: Ultra-Minimalist Objective Header -->
        <div class="fixed top-3.5 left-4 sm:top-5 sm:left-5 flex flex-col gap-1 max-w-[58vw] sm:max-w-[440px]">
          <div
            class="flex items-center gap-2 text-xs sm:text-[13px] tracking-wide text-[#f2f6f9]"
            style="text-shadow: 0 1px 4px rgba(0,0,0,0.88);"
          >
            <svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0 text-[#f2c46d]" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
              <polygon points="8,1.5 14.5,8 8,14.5 1.5,8" />
            </svg>
            <span class="font-bold tracking-wider text-[#f6d084] shrink-0">{{ objectiveTag() }}</span>
            <span class="text-[#eef4f8] truncate">{{ objectiveText() }}</span>
          </div>

          <div
            class="flex items-center gap-1.5 pl-0.5 text-[11px] text-[#cfdce4]/88 font-medium whitespace-nowrap"
            style="text-shadow: 0 1px 3px rgba(0,0,0,0.9);"
          >
            <span class="font-mono-num text-[#f2c46d]">D{{ snap().progress.dayCount }}</span>
            <span class="font-mono-num">{{ formattedTime() }}</span>
            <span aria-hidden="true" class="opacity-45">·</span>
            <span [class]="weatherColorClass()">{{ weatherLabel() }}</span>
            <span aria-hidden="true" class="hidden sm:inline opacity-45">·</span>
            <span class="hidden sm:inline text-[#b8d0de]">{{ seaZoneLabel() }}</span>
            <span aria-hidden="true" class="opacity-45">·</span>
            <span class="truncate">Lv.{{ snap().progress.raftLevel }} {{ vesselName() }}</span>
          </div>
        </div>
      }

      <!-- TOP-CENTER: Sleek Borderless Gradient-Scrim Boss / Tsunami Alert -->
      @if (!snap().craftingOpen && (snap().tsunamiActive || snap().activeThreatLabel || snap().barnacleCount > 0)) {
        <div class="fixed top-14 sm:top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 w-[90vw] sm:w-auto max-w-[560px]">
          @if (snap().tsunamiActive) {
            <div
              class="w-full px-8 py-1.5 text-center"
              style="background: linear-gradient(90deg, transparent 0%, rgba(16,8,10,0.82) 18%, rgba(16,8,10,0.82) 82%, transparent 100%);"
              data-testid="tsunami-banner"
            >
              <div class="text-xs sm:text-sm tracking-wide whitespace-nowrap" style="text-shadow: 0 1px 3px rgba(0,0,0,0.9);">
                <span [class]="snap().altitude >= 78 ? 'font-bold text-[#66ebb0]' : 'font-bold text-[#ff5c52]'">
                  {{ snap().altitude >= 78 ? '安全空域：' : '海嘯警報：' }}
                </span>
                <span class="text-[#f2f6f9]">
                  百米級超級海嘯逼近 (<span class="font-mono-num">{{ snap().tsunamiDistM }}m</span>)
                </span>
              </div>
              <div class="text-[11px] mt-0.5" [class]="snap().altitude >= 78 ? 'text-[#8cf5c8]' : 'text-[#ffb299]'">
                @if (snap().altitude >= 78) {
                  高度 {{ snap().altitude }}m，浪牆正從艦底安全掠過
                } @else if (snap().maxAltitude >= 120) {
                  按 [R] 或點擊「雲上 135m」垂直昇空躲避
                } @else {
                  保持護盾並面向浪峰防禦
                }
              </div>
            </div>
          }

          @if (snap().activeThreatLabel) {
            <div
              class="w-full px-8 py-1.5 flex flex-col items-center gap-1"
              style="background: linear-gradient(90deg, transparent 0%, rgba(12,14,18,0.82) 18%, rgba(12,14,18,0.82) 82%, transparent 100%);"
            >
              <div class="flex items-center gap-2 text-xs sm:text-[13px] whitespace-nowrap" style="text-shadow: 0 1px 3px rgba(0,0,0,0.9);">
                <span class="font-bold tracking-wide text-[#ff5c52]">威脅遭遇：</span>
                <span class="text-[#f1f5f8] font-medium">{{ snap().activeThreatLabel }}</span>
                <span class="font-mono-num text-[#d7e2ea]">({{ snap().activeThreatHpPct }}% HP · {{ sharkDirectionText() }})</span>
              </div>
              <div class="w-48 h-[3px] bg-white/15 overflow-hidden">
                <div
                  class="h-full bg-[#e64d42] transition-transform duration-150 origin-left"
                  [style.transform]="'scaleX(' + (snap().activeThreatHpPct / 100) + ')'"
                ></div>
              </div>
            </div>
          }

          @if (snap().barnacleCount > 0) {
            <div
              class="px-5 py-0.5 text-[11px] text-[#ffd894] whitespace-nowrap"
              style="background: linear-gradient(90deg, transparent 0%, rgba(28,18,6,0.78) 20%, rgba(28,18,6,0.78) 80%, transparent 100%);"
            >
              寄生藤壺 ×{{ snap().barnacleCount }} · 切換 [3] 維修錘清除
            </div>
          }
        </div>
      }

      <!-- TOP-RIGHT: Low-Profile Utility Triggers + Hairline Translucent Compass Radar -->
      @if (!snap().craftingOpen) {
      <div class="fixed top-3.5 right-3.5 sm:top-5 sm:right-5 flex flex-col items-end gap-2.5">
        <div class="flex flex-wrap justify-end items-center gap-1 max-w-[164px] sm:max-w-none pointer-events-auto">
          @if (snap().progress.raftLevel >= 2) {
            <button
              type="button"
              tabindex="-1"
              (click)="onButtonBlur($event); helmToggled.emit()"
              aria-label="切換操舵航行模式"
              title="操舵航行 [H]"
              [class]="snap().helmMode
                ? 'h-8 px-2 bg-[#1e5c72]/80 border border-[#8ce6ff]/80 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors'
                : 'h-8 px-2 bg-[#060f17]/48 hover:bg-[#0d1f2e]/75 border border-white/22 text-[#dce8f0] text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors'"
            >
              <svg viewBox="0 0 24 24" class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <circle cx="12" cy="12" r="7" />
                <circle cx="12" cy="12" r="2" />
                <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
              </svg>
              <span class="hidden sm:inline">{{ snap().helmMode ? '掌舵 [H]' : '操舵 [H]' }}</span>
            </button>
          }

          @if (snap().progress.raftLevel >= 7) {
            <button
              type="button"
              tabindex="-1"
              (click)="onButtonBlur($event); overlookToggled.emit()"
              aria-label="切換高空俯瞰視角"
              title="高空俯瞰視角 [V]"
              [class]="snap().overlookCamera
                ? 'h-8 px-2 bg-[#1e5c72]/80 border border-[#8ce6ff]/80 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors'
                : 'h-8 px-2 bg-[#060f17]/48 hover:bg-[#0d1f2e]/75 border border-white/22 text-[#dce8f0] text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors'"
            >
              <svg viewBox="0 0 24 24" class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6z" />
                <circle cx="12" cy="12" r="2.6" />
              </svg>
              <span class="hidden sm:inline">俯瞰 [V]</span>
            </button>
          }

          @if (snap().hasAutoTurret) {
            <button
              type="button"
              tabindex="-1"
              (click)="onButtonBlur($event); turretsToggled.emit()"
              aria-label="切換艦載半自動防衛砲台"
              title="防衛砲台 [T]"
              [class]="snap().turretsEnabled
                ? 'h-8 px-2 bg-[#164a38]/78 border border-[#6ce8b4]/75 text-[#e2fff2] text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors'
                : 'h-8 px-2 bg-[#060f17]/48 hover:bg-[#0d1f2e]/75 border border-white/22 text-[#b8c8d4] text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors'"
            >
              <svg viewBox="0 0 24 24" class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <circle cx="12" cy="12" r="7" />
                <line x1="12" y1="2" x2="12" y2="7" />
                <line x1="12" y1="17" x2="12" y2="22" />
                <line x1="2" y1="12" x2="7" y2="12" />
                <line x1="17" y1="12" x2="22" y2="12" />
              </svg>
              <span class="hidden lg:inline">砲台 [T]</span>
            </button>
          }

          @if (snap().hasSearchlight) {
            <button
              type="button"
              tabindex="-1"
              (click)="onButtonBlur($event); searchlightToggled.emit()"
              aria-label="切換船頭探照燈"
              title="探照燈 [L]"
              [class]="snap().searchlightOn
                ? 'w-8 h-8 bg-[#d69b3a]/85 border border-[#ffe6a3] text-[#081018] flex items-center justify-center cursor-pointer transition-colors'
                : 'w-8 h-8 bg-[#060f17]/48 hover:bg-[#0d1f2e]/75 border border-white/22 text-[#dce8f0] flex items-center justify-center cursor-pointer transition-colors'"
            >
              <svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v3M12 19v3M4.9 4.9l2.2 2.2M16.9 16.9l2.2 2.2M2 12h3M19 12h3M4.9 19.1l2.2-2.2M16.9 7.1l2.2-2.2" />
              </svg>
            </button>
          }

          <button
            type="button"
            tabindex="-1"
            (click)="onButtonBlur($event); openCrafting.emit()"
            aria-label="開啟背包與合成"
            title="合成與升級 [B]"
            class="h-8 px-2.5 bg-[#060f17]/52 hover:bg-[#122638]/80 border border-[#e5a849]/55 text-[#f6d598] text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <svg viewBox="0 0 24 24" class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
            </svg>
            <span class="hidden sm:inline">合成 [B]</span>
          </button>

          @if (snap().gyroSupported) {
            <button
              type="button"
              tabindex="-1"
              (click)="onButtonBlur($event); toggleGyro.emit()"
              [attr.aria-label]="snap().gyroEnabled ? '關閉陀螺儀體感' : '開啟陀螺儀體感'"
              [class]="snap().gyroEnabled
                ? 'w-8 h-8 bg-[#1f6278]/85 border border-[#8ce6ff]/80 text-white flex items-center justify-center cursor-pointer transition-colors'
                : 'w-8 h-8 bg-[#060f17]/48 hover:bg-[#0d1f2e]/75 border border-white/22 text-[#dce8f0] flex items-center justify-center cursor-pointer transition-colors'"
              title="陀螺儀體感視角"
            >
              <svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <ellipse cx="12" cy="12" rx="9" ry="3.5" />
                <circle cx="12" cy="12" r="1.4" fill="currentColor" />
              </svg>
            </button>
          }

          <button
            type="button"
            tabindex="-1"
            (click)="onButtonBlur($event); toggleMute.emit()"
            [attr.aria-label]="snap().muted ? '開啟音效' : '靜音'"
            class="w-8 h-8 bg-[#060f17]/48 hover:bg-[#0d1f2e]/75 border border-white/22 text-[#dce8f0] flex items-center justify-center cursor-pointer transition-colors"
            title="音效 [M]"
          >
            @if (snap().muted) {
              <svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            } @else {
              <svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              </svg>
            }
          </button>

          <button
            type="button"
            tabindex="-1"
            (click)="onButtonBlur($event); pauseRequested.emit()"
            aria-label="暫停與設定"
            class="w-8 h-8 bg-[#060f17]/48 hover:bg-[#0d1f2e]/75 border border-white/22 text-[#dce8f0] flex items-center justify-center cursor-pointer transition-colors"
            title="暫停與設定 [P]"
          >
            <svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="currentColor" aria-hidden="true">
              <rect x="6" y="5" width="3.5" height="14" rx="0.5" />
              <rect x="14.5" y="5" width="3.5" height="14" rx="0.5" />
            </svg>
          </button>
        </div>

        <!-- HAIRLINE TRANSLUCENT CIRCULAR COMPASS-RADAR (Lv.5–Lv.10) -->
        @if (snap().radarRange > 0) {
          <div
            class="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#061018]/34"
            data-testid="sonar-radar"
          >
            <svg viewBox="0 0 120 120" class="w-full h-full" aria-label="艦載羅盤聲納雷達">
              <!-- Outer crisp hairline ring & inner range circles -->
              <circle cx="60" cy="60" r="46" fill="none" stroke="rgba(220,238,248,0.48)" stroke-width="0.9" />
              <circle cx="60" cy="60" r="30" fill="none" stroke="rgba(220,238,248,0.18)" stroke-width="0.7" />
              <circle cx="60" cy="60" r="15" fill="none" stroke="rgba(220,238,248,0.16)" stroke-width="0.7" />
              <line x1="60" y1="14" x2="60" y2="106" stroke="rgba(220,238,248,0.14)" stroke-width="0.6" />
              <line x1="14" y1="60" x2="106" y2="60" stroke="rgba(220,238,248,0.14)" stroke-width="0.6" />

              <!-- North red pointer triangle & N/E/S/W cardinal markings -->
              <polygon points="60,15 57.5,21 62.5,21" fill="#e04f44" />
              <text x="60" y="9.5" text-anchor="middle" fill="rgba(240,248,255,0.88)" font-size="8" font-weight="600">N</text>
              <text x="60" y="116" text-anchor="middle" fill="rgba(220,236,246,0.72)" font-size="7.5">S</text>
              <text x="113.5" y="62.5" text-anchor="middle" fill="rgba(220,236,246,0.72)" font-size="7.5">E</text>
              <text x="6.5" y="62.5" text-anchor="middle" fill="rgba(220,236,246,0.72)" font-size="7.5">W</text>

              <!-- Subtle rotating sonar sweep sector -->
              <g [attr.transform]="'rotate(' + snap().radarSweepDeg + ' 60 60)'">
                <line x1="60" y1="60" x2="60" y2="15" stroke="rgba(160,224,242,0.58)" stroke-width="1" />
                <path d="M60,60 L60,15 A45,45 0 0,0 35,22 Z" fill="rgba(140,218,240,0.12)" />
              </g>

              <!-- Radar contacts -->
              @for (blip of radarPlotBlips(); track $index) {
                <circle
                  [attr.cx]="blip.cx"
                  [attr.cy]="blip.cy"
                  [attr.r]="blip.r"
                  [attr.fill]="blip.color"
                />
              }

              <!-- Own vessel heading chevron -->
              <polygon points="60,54 56.5,63.5 60,61.5 63.5,63.5" fill="#d9f5ff" />
            </svg>
          </div>
        }
      </div>
      }

      <!-- CENTER TACTICAL SEGMENTED CROSSHAIR (Hidden during Overlook Camera or Tablet) -->
      @if (!snap().overlookCamera && !snap().craftingOpen) {
        <div class="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
          <svg viewBox="0 0 48 48" class="w-10 h-10" aria-hidden="true">
            <!-- Sleek thin segmented tactical arcs -->
            <path d="M16.5 14.5 A12 12 0 0 1 31.5 14.5" fill="none" stroke="rgba(240,248,255,0.45)" stroke-width="1.1" />
            <path d="M31.5 33.5 A12 12 0 0 1 16.5 33.5" fill="none" stroke="rgba(240,248,255,0.45)" stroke-width="1.1" />
            <path d="M11 24h7M30 24h7M24 11v7M24 30v7" stroke="rgba(244,250,255,0.82)" stroke-width="1.25" stroke-linecap="round" />
            <circle cx="24" cy="24" r="1.4" fill="#ffffff" />

            @if (snap().hookCharge > 0.05) {
              <circle
                cx="24"
                cy="24"
                r="17"
                fill="none"
                stroke="#f0ab4c"
                stroke-width="2.4"
                stroke-linecap="round"
                [attr.stroke-dasharray]="106.8"
                [attr.stroke-dashoffset]="106.8 * (1 - snap().hookCharge)"
                transform="rotate(-90 24 24)"
              />
            }
          </svg>

          @if (snap().interactHint) {
            <div
              class="mt-2 px-3 py-0.5 text-xs text-[#f2f7fa] whitespace-nowrap"
              style="background: linear-gradient(90deg, transparent, rgba(6,14,22,0.78) 18%, rgba(6,14,22,0.78) 82%, transparent); text-shadow: 0 1px 3px rgba(0,0,0,0.9);"
            >
              {{ snap().interactHint }}
            </div>
          }
        </div>
      }

      <!-- TOAST NOTIFICATION (Sleek Borderless Gradient Scrim with smooth fade/scale entry) -->
      @if (snap().toastText && !snap().craftingOpen) {
        @for (toast of toastTrack(); track toast) {
          <div
            class="fixed top-24 sm:top-auto sm:bottom-24 left-1/2 -translate-x-1/2 max-w-[88vw] px-7 py-1.5 text-xs sm:text-[13px] text-[#f4f8fb] text-center animate-hotbar-label-in"
            style="background: linear-gradient(90deg, transparent 0%, rgba(8,16,24,0.84) 16%, rgba(8,16,24,0.84) 84%, transparent 100%); text-shadow: 0 1px 3px rgba(0,0,0,0.9);"
          >
            {{ toast }}
          </div>
        }
      }

      <!-- ACTIVE HELM NAVIGATION STRIP -->
      @if (snap().helmMode && !snap().craftingOpen) {
        <div
          class="fixed bottom-36 sm:bottom-20 left-1/2 -translate-x-1/2 flex items-center gap-2 px-4 py-1 bg-[#06111b]/72 border border-white/20 text-xs text-[#e6f3fa] pointer-events-auto whitespace-nowrap"
          data-testid="helm-bar"
        >
          <span class="font-bold text-[#7ce2f7]">操舵</span>
          <span class="font-mono-num font-bold text-white">{{ snap().vesselSpeedKts }} KTS</span>
          @if (hasMotor()) {
            <span class="font-mono-num text-[#f2c46d]">油 {{ snap().inventory.fuel }}</span>
          }
          <div class="flex items-center gap-1 ml-1">
            @for (preset of throttlePresets; track preset.value) {
              <button
                type="button"
                tabindex="-1"
                (click)="onButtonBlur($event); throttlePresetSelected.emit(preset.value)"
                class="px-2 py-0.5 text-[11px] font-semibold cursor-pointer transition-colors border"
                [class]="isPresetActive(preset.value)
                  ? 'bg-[#216c85] border-[#8ce6ff] text-white'
                  : 'bg-black/40 hover:bg-black/65 border-white/18 text-[#c2d7e3]'"
              >
                {{ preset.label }}
              </button>
            }
          </div>
        </div>
      }

      <!-- BOTTOM-LEFT: Borderless Bare Minimalist Survival Bars (+ Inline Flight Strip on Lv.9-10) -->
      <div
        class="fixed left-4 sm:left-5 flex-col gap-1.5 w-[172px] sm:w-[224px]"
        [class]="(snap().craftingOpen ? 'hidden sm:flex ' : 'flex ') + (snap().layoutMode === 'landscape' ? 'bottom-36 sm:bottom-5' : 'bottom-36')"
      >
        <!-- Compact Translucent Altitude Control Strip (Lv.9 Hover & Lv.10 Sky-Carrier) -->
        @if (snap().maxAltitude > 0 && !snap().craftingOpen) {
          <div
            class="flex flex-col gap-1 mb-1 px-2 py-1.5 bg-[#06111c]/62 border border-[#6be6ff]/42 pointer-events-auto"
            data-testid="flight-bar"
          >
            <div class="flex items-center justify-between text-[11px]" style="text-shadow: 0 1px 2px rgba(0,0,0,0.9);">
              <span class="font-mono-num font-bold text-[#8ef0ff]">ALT {{ snap().altitude }}m</span>
              <span class="text-[10px] text-[#cce6f2]">{{ altitudeZoneLabel() }}</span>
            </div>
            <div class="flex items-center gap-1">
              <button
                type="button"
                tabindex="-1"
                (click)="onButtonBlur($event); altitudePresetSelected.emit(0)"
                class="flex-1 py-0.5 text-[10px] font-medium cursor-pointer border transition-colors"
                [class]="snap().targetAltitude < 5
                  ? 'bg-[#1c627a]/90 border-[#8ce6ff] text-white'
                  : 'bg-black/40 hover:bg-black/65 border-white/18 text-[#c2d9e6]'"
              >
                海面
              </button>
              <button
                type="button"
                tabindex="-1"
                (click)="onButtonBlur($event); altitudePresetSelected.emit(22)"
                class="flex-1 py-0.5 text-[10px] font-medium cursor-pointer border transition-colors"
                [class]="snap().targetAltitude >= 5 && snap().targetAltitude < 70
                  ? 'bg-[#1c627a]/90 border-[#8ce6ff] text-white'
                  : 'bg-black/40 hover:bg-black/65 border-white/18 text-[#c2d9e6]'"
              >
                低空
              </button>
              @if (snap().maxAltitude >= 120) {
                <button
                  type="button"
                  tabindex="-1"
                  (click)="onButtonBlur($event); altitudePresetSelected.emit(135)"
                  class="flex-1 py-0.5 text-[10px] font-bold cursor-pointer border transition-colors whitespace-nowrap"
                  [class]="snap().targetAltitude >= 70
                    ? 'bg-[#267c9c]/95 border-[#9cf2ff] text-white'
                    : 'bg-black/40 hover:bg-black/65 border-white/18 text-[#a6ebff]'"
                >
                  雲上 135m
                </button>
              }
            </div>
            <div class="grid grid-cols-2 gap-1">
              <button
                type="button"
                tabindex="-1"
                (click)="onButtonBlur($event); altitudeNudged.emit(24)"
                class="py-0.5 bg-[#0c2d42]/75 hover:bg-[#174a69] border border-[#6be6ff]/40 text-[10px] font-semibold text-[#d2f7ff] cursor-pointer"
              >
                ▲ 昇空 [R]
              </button>
              <button
                type="button"
                tabindex="-1"
                (click)="onButtonBlur($event); altitudeNudged.emit(-24)"
                class="py-0.5 bg-black/45 hover:bg-[#122e42] border border-white/20 text-[10px] text-[#c8dce8] cursor-pointer"
              >
                ▼ 下降 [F]
              </button>
            </div>
          </div>
        }

        <!-- Segmented Stamina / Thruster Energy Row (hidden when tablet is open for clean reference match) -->
        @if (!snap().craftingOpen) {
          <div class="flex items-center gap-2">
            <svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0 text-[#c9e9f5] drop-shadow" fill="currentColor" aria-hidden="true">
              <path d="M9.4 1.2L3.6 8.6h4L6.6 14.8l5.8-7.4h-4l1-6.2z" />
            </svg>
            <div class="flex-1 flex items-center gap-[2px] h-[6px]">
              @for (seg of staminaSegments; track seg) {
                <div
                  class="flex-1 h-full border border-white/18"
                  [class]="staminaRatio() * 8 > seg ? 'bg-[#7cd4ee]' : 'bg-black/45'"
                ></div>
              }
            </div>
            <span class="w-8 text-right text-[10px] font-mono-num text-[#d4e4ee]" style="text-shadow: 0 1px 3px rgba(0,0,0,0.95);">{{ staminaInt() }}%</span>
          </div>
        }

        <!-- HP Bar (Bare Slim Red) -->
        <div class="flex items-center gap-2">
          <svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0 text-white drop-shadow" fill="currentColor" aria-hidden="true">
            <path d="M6.3 2h3.4v4.3H14v3.4H9.7V14H6.3V9.7H2V6.3h4.3V2z" />
          </svg>
          <div class="flex-1 h-[8px] bg-[#060c11]/72 border border-white/24 overflow-hidden">
            <div class="h-full bg-[#cf453a] transition-transform duration-150 origin-left" [style.transform]="'scaleX(' + hpRatio() + ')'"></div>
          </div>
          <span class="w-8 text-right text-[11px] font-mono-num font-semibold text-[#f3f7fa]" style="text-shadow: 0 1px 3px rgba(0,0,0,0.95);">{{ hpPct() }}%</span>
        </div>

        <!-- Thirst Bar (Bare Slim Blue) -->
        <div class="flex items-center gap-2">
          <svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0 text-white drop-shadow" fill="currentColor" aria-hidden="true">
            <path d="M8 1.6C5.6 5.1 3.6 7.8 3.6 10.2a4.4 4.4 0 0 0 8.8 0C12.4 7.8 10.4 5.1 8 1.6z" />
          </svg>
          <div class="flex-1 h-[8px] bg-[#060c11]/72 border border-white/24 overflow-hidden">
            <div class="h-full bg-[#439cc4] transition-transform duration-150 origin-left" [style.transform]="'scaleX(' + thirstRatio() + ')'"></div>
          </div>
          <span class="w-8 text-right text-[11px] font-mono-num font-semibold text-[#f3f7fa]" style="text-shadow: 0 1px 3px rgba(0,0,0,0.95);">{{ thirstInt() }}%</span>
        </div>

        <!-- Hunger Bar (Bare Slim Natural Green — matches reference HUD!) -->
        <div class="flex items-center gap-2">
          <svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0 text-white drop-shadow" fill="currentColor" aria-hidden="true">
            <path d="M2 8c2.2-3.2 5.7-3.7 9-1.6l3-1.8-1 3.4 1 3.4-3-1.8C7.7 11.7 4.2 11.2 2 8z" />
          </svg>
          <div class="flex-1 h-[8px] bg-[#060c11]/72 border border-white/24 overflow-hidden">
            <div
              class="h-full transition-transform duration-150 origin-left"
              [class]="hungerRatio() < 0.25 ? 'bg-[#d97b38]' : 'bg-[#67a64f]'"
              [style.transform]="'scaleX(' + hungerRatio() + ')'"
            ></div>
          </div>
          <span class="w-8 text-right text-[11px] font-mono-num font-semibold text-[#f3f7fa]" style="text-shadow: 0 1px 3px rgba(0,0,0,0.95);">{{ hungerInt() }}%</span>
        </div>

        <!-- Hull Integrity Bar (Crisp White/Silver healthy, Red when damaged — matches reference HUD!) -->
        <div class="flex items-center gap-2">
          <svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0 text-white drop-shadow" fill="currentColor" aria-hidden="true">
            <path d="M2.2 8.8h11.6l-1.6 4H3.8l-1.6-4zM4 5.5h8v2H4v-2z" />
          </svg>
          <div class="flex-1 h-[8px] bg-[#060c11]/72 border border-white/24 overflow-hidden">
            <div
              class="h-full transition-transform duration-150 origin-left"
              [class]="hullRatio() < 0.35 ? 'bg-[#d9483b]' : 'bg-[#e6edf2]'"
              [style.transform]="'scaleX(' + hullRatio() + ')'"
            ></div>
          </div>
          <span class="w-8 text-right text-[11px] font-mono-num font-semibold text-[#f3f7fa]" style="text-shadow: 0 1px 3px rgba(0,0,0,0.95);">{{ hullPct() }}%</span>
        </div>

        <!-- Optional Energy Shield Bar (Lv.8+ Vessels) -->
        @if (snap().stats.maxShield > 0) {
          <div class="flex items-center gap-2" data-testid="shield-bar">
            <svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0 text-[#8ef0ff] drop-shadow" fill="currentColor" aria-hidden="true">
              <path d="M8 1.5L3 3.7v4c0 3.3 2.1 6.2 5 7 2.9-.8 5-3.7 5-7v-4L8 1.5z" />
            </svg>
            <div class="flex-1 h-[8px] bg-[#060c11]/72 border border-[#7ce8ff]/35 overflow-hidden">
              <div class="h-full bg-[#66dff7] transition-transform duration-150 origin-left" [style.transform]="'scaleX(' + shieldRatio() + ')'"></div>
            </div>
            <span class="w-8 text-right text-[10px] font-mono-num font-bold text-[#a4f3ff]" style="text-shadow: 0 1px 3px rgba(0,0,0,0.95);">SHLD</span>
          </div>
        }
      </div>

      <!-- BOTTOM-RIGHT DESKTOP HOTBAR: Active Weapon Label + Square Translucent Outline Slots -->
      @if (snap().layoutMode === 'landscape') {
        <div
          data-testid="desktop-hotbar"
          class="fixed bottom-5 right-5 hidden sm:flex flex-col items-end gap-1.5 origin-bottom-right transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
          [class.opacity-0]="snap().craftingOpen"
          [class.scale-95]="snap().craftingOpen"
          [class.translate-y-2]="snap().craftingOpen"
          [class.pointer-events-none]="snap().craftingOpen"
          [class.opacity-100]="!snap().craftingOpen"
          [class.scale-100]="!snap().craftingOpen"
          [class.translate-y-0]="!snap().craftingOpen"
          [class.pointer-events-auto]="!snap().craftingOpen"
          [attr.aria-hidden]="snap().craftingOpen"
        >
          <!-- Weapon Status Title directly above slots (Smooth fade/lift when switching tools) -->
          <div
            class="flex items-center gap-2 text-xs font-medium tracking-wide text-[#f2f6fa] pb-1 border-b border-white/25"
            style="text-shadow: 0 1px 4px rgba(0,0,0,0.92);"
          >
            @for (toolLabel of activeToolLabelTrack(); track toolLabel.id) {
              <span class="animate-hotbar-label-in">{{ toolLabel.text }}</span>
            }
            @if (snap().nearbyRuinLabel) {
              <button
                type="button"
                tabindex="-1"
                (click)="onButtonBlur($event); interact.emit()"
                class="px-2 py-0.5 bg-[#d98a36]/85 hover:bg-[#e59a45] text-[#081018] text-[10px] font-bold cursor-pointer transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-105 active:scale-95 animate-hotbar-slot-enter"
              >
                搜刮 [E]
              </button>
            }
          </div>

          <div class="flex items-center gap-1.5">
            <!-- Quick Consume Square Tiles (Water & Cooked Fish when available) -->
            @if (snap().inventory.cleanWater > 0) {
              <button
                type="button"
                tabindex="-1"
                (click)="onButtonBlur($event); consume.emit('cleanWater')"
                aria-label="飲用淨水"
                title="飲用淨水"
                class="relative w-10 h-10 bg-[#06131c]/48 hover:bg-[#0e2a3d]/75 border border-[#62c6e8]/45 text-[#9ce5fc] flex items-center justify-center cursor-pointer transition-[transform,background-color,border-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.07] active:scale-[0.92] animate-hotbar-slot-enter"
              >
                <svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                  <path d="M12 3C8.8 7.5 6 11 6 14.5a6 6 0 0 0 12 0C18 11 15.2 7.5 12 3z" />
                </svg>
                <span class="absolute bottom-0.5 right-1 text-[9px] font-mono-num text-[#d9f6ff]">{{ snap().inventory.cleanWater }}</span>
              </button>
            }

            @if (snap().inventory.cookedFish > 0) {
              <button
                type="button"
                tabindex="-1"
                (click)="onButtonBlur($event); consume.emit('cookedFish')"
                aria-label="吃烤魚"
                title="吃烤魚"
                class="relative w-10 h-10 bg-[#1a1208]/48 hover:bg-[#33220d]/75 border border-[#e5a849]/45 text-[#f7cf8d] flex items-center justify-center cursor-pointer transition-[transform,background-color,border-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.07] active:scale-[0.92] animate-hotbar-slot-enter"
              >
                <svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                  <path d="M3 12c3.2-4.4 8.2-5 12.8-2l4.2-2.6-1.4 4.6 1.4 4.6-4.2-2.6C11.2 17 6.2 16.4 3 12z" />
                </svg>
                <span class="absolute bottom-0.5 right-1 text-[9px] font-mono-num text-[#ffe6b8]">{{ snap().inventory.cookedFish }}</span>
              </button>
            }

            <!-- Square Outline Tool / Weapon Slots (Bespoke Line-Art Icons with smooth scale feedback!) -->
            @for (tool of unlockedTools(); track tool.id) {
              <button
                type="button"
                tabindex="-1"
                (click)="onButtonBlur($event); selectTool.emit(tool.id)"
                [title]="tool.name + ' [' + tool.key + ']'"
                [attr.aria-label]="tool.name"
                [attr.data-testid]="'hotbar-slot-' + tool.id"
                [attr.data-selected]="snap().selectedTool === tool.id"
                class="relative w-11 h-11 flex items-center justify-center cursor-pointer transition-[transform,background-color,border-color,color,box-shadow] duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.92]"
                [class]="snap().selectedTool === tool.id
                  ? 'bg-white/18 border border-white text-white shadow-[0_0_14px_rgba(255,255,255,0.28),inset_0_0_0_1px_rgba(255,255,255,0.5)] animate-hotbar-slot-pop z-10'
                  : 'bg-[#060f17]/48 hover:bg-[#0f2233]/75 hover:border-white/55 hover:scale-[1.06] border border-white/28 text-[#d4e2ec] animate-hotbar-slot-enter'"
              >
                <span class="absolute top-0.5 left-1 text-[9px] font-mono-num opacity-75 leading-none">{{ tool.key }}</span>

                @switch (tool.id) {
                  @case ('hook') {
                    <svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M8 20l4-6V9a4 4 0 1 1 8 0c0 2-1.2 3.3-2.5 4" />
                      <path d="M16.5 11.5l1 1.8 2-.5" />
                    </svg>
                  }
                  @case ('spear') {
                    <svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <line x1="4" y1="20" x2="17" y2="7" />
                      <polygon points="20,4 13.5,6.5 17.5,10.5" />
                    </svg>
                  }
                  @case ('hammer') {
                    <svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M14 6l4 4-2 2-4-4z" />
                      <line x1="13" y1="9" x2="5" y2="19" />
                    </svg>
                  }
                  @case ('crossbow') {
                    <svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M6 6c5 0 10 4 12 12" />
                      <line x1="4" y1="20" x2="19" y2="5" />
                      <line x1="6" y1="6" x2="10" y2="14" />
                      <line x1="18" y1="18" x2="10" y2="14" />
                    </svg>
                  }
                  @case ('harpoon') {
                    <svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <line x1="4" y1="20" x2="19" y2="5" />
                      <path d="M19 5l-6 1.5M19 5l-1.5 6" />
                      <path d="M12 12l-3.5-.8M12 12l.8 3.5" />
                    </svg>
                  }
                  @case ('autocannon') {
                    <svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <rect x="4" y="13" width="9" height="6" rx="1" />
                      <line x1="10" y1="13" x2="19" y2="5" />
                      <line x1="13" y1="15" x2="21" y2="8" />
                    </svg>
                  }
                  @case ('railgun') {
                    <svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <line x1="4" y1="17" x2="18" y2="5" />
                      <line x1="7" y1="20" x2="21" y2="8" />
                      <path d="M9 13l4-3.5" stroke="#7ceeff" />
                    </svg>
                  }
                }

                @if (tool.ammoKind === 'bolts') {
                  <span class="absolute bottom-0.5 right-1 text-[9px] font-mono-num leading-none text-[#e5f2fa]">{{ snap().inventory.bolts }}</span>
                } @else if (tool.ammoKind === 'shells') {
                  <span class="absolute bottom-0.5 right-1 text-[9px] font-mono-num leading-none text-[#ffd39c]">{{ snap().inventory.shells }}</span>
                } @else if (tool.ammoKind === 'railCells') {
                  <span class="absolute bottom-0.5 right-1 text-[9px] font-mono-num leading-none text-[#8ef0ff]">{{ snap().inventory.railCells }}</span>
                }
              </button>
            }
          </div>
        </div>
      }

      <!-- MOBILE / TOUCH VIRTUAL JOYSTICK (Smooth scale/fade on tablet toggle!) -->
      <div
        class="fixed bottom-5 left-4 touch-none transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
        [class.sm:hidden]="snap().layoutMode === 'landscape'"
        [class.opacity-0]="snap().craftingOpen"
        [class.scale-90]="snap().craftingOpen"
        [class.pointer-events-none]="snap().craftingOpen"
        [class.opacity-100]="!snap().craftingOpen"
        [class.scale-100]="!snap().craftingOpen"
        [class.pointer-events-auto]="!snap().craftingOpen"
        (pointerdown)="onJoyDown($event)"
        (pointermove)="onJoyMove($event)"
        (pointerup)="onJoyUp()"
        (pointercancel)="onJoyUp()"
      >
        <div class="w-26 h-26 rounded-full bg-[#06111c]/48 border border-white/28 flex items-center justify-center relative">
          <div
            class="w-10 h-10 rounded-full bg-white/75 border border-white shadow-sm transition-transform duration-75"
            [style.transform]="'translate(' + joyKnobX + 'px,' + joyKnobY + 'px)'"
          ></div>
        </div>
      </div>

      <!-- MOBILE / TOUCH RIGHT ACTION CLUSTER (Smooth scale/fade on tablet toggle!) -->
      <div
        class="fixed bottom-5 right-4 flex flex-col items-end gap-2 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
        [class.sm:hidden]="snap().layoutMode === 'landscape'"
        [class.opacity-0]="snap().craftingOpen"
        [class.scale-90]="snap().craftingOpen"
        [class.pointer-events-none]="snap().craftingOpen"
        [class.opacity-100]="!snap().craftingOpen"
        [class.scale-100]="!snap().craftingOpen"
        [class.pointer-events-auto]="!snap().craftingOpen"
      >
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            tabindex="-1"
            (click)="onButtonBlur($event); interact.emit()"
            aria-label="互動或搜刮遺址"
            class="h-10 px-3 bg-[#06111c]/58 transition-transform duration-150 active:scale-92 border border-white/30 text-[#eef5fa] text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            {{ snap().nearbyRuinLabel ? '搜刮' : '互動' }}
          </button>
          <button
            type="button"
            tabindex="-1"
            (click)="onButtonBlur($event); cycleTool.emit()"
            aria-label="切換手持工具或武器"
            class="h-10 px-3 bg-[#06111c]/58 transition-transform duration-150 active:scale-92 border border-white/30 text-[#eef5fa] text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            {{ activeToolName() }}
          </button>
        </div>

        <button
          type="button"
          tabindex="-1"
          (pointerdown)="primaryDown.emit()"
          (pointerup)="primaryUp.emit()"
          (pointercancel)="primaryUp.emit()"
          (pointerleave)="primaryUp.emit()"
          [attr.aria-label]="primaryActionLabel()"
          class="w-18 h-18 rounded-full bg-[#d98a36]/88 transition-transform duration-150 active:scale-92 border border-[#f8d79b] text-[#07111a] font-bold text-xs flex flex-col items-center justify-center shadow-md cursor-pointer select-none touch-none"
        >
          <span>{{ primaryActionLabel() }}</span>
          <span class="text-[10px] opacity-80">{{ primaryActionHint() }}</span>
        </button>
      </div>
    </div>
  `,
})
export class GameHud {
  readonly snap = input.required<HudSnapshot>();
  readonly selectTool = output<ToolId>();
  readonly cycleTool = output<void>();
  readonly openCrafting = output<void>();
  readonly toggleGyro = output<void>();
  readonly toggleMute = output<void>();
  readonly pauseRequested = output<void>();
  readonly helmToggled = output<void>();
  readonly searchlightToggled = output<void>();
  readonly throttlePresetSelected = output<number>();
  readonly altitudePresetSelected = output<number>();
  readonly altitudeNudged = output<number>();
  readonly overlookToggled = output<void>();
  readonly turretsToggled = output<void>();
  readonly primaryDown = output<void>();
  readonly primaryUp = output<void>();
  readonly interact = output<void>();
  readonly consume = output<'cookedFish' | 'cleanWater'>();
  readonly moveJoystick = output<{ x: number; y: number }>();

  readonly staminaSegments = STAMINA_SEGMENTS;

  joyKnobX = 0;
  joyKnobY = 0;
  private joyActive = false;
  private joyCenterX = 0;
  private joyCenterY = 0;

  readonly throttlePresets = [
    { label: '倒', value: -0.45 },
    { label: '停', value: 0 },
    { label: '半', value: 0.55 },
    { label: '全', value: 1 },
  ];

  readonly unlockedTools = computed(() => {
    const lv = this.snap().progress.raftLevel;
    return ALL_TOOLS.filter((t) => isToolUnlocked(t.id, lv));
  });

  readonly activeToolLabelTrack = computed(() => {
    const id = this.snap().selectedTool;
    const item = ALL_TOOLS.find((t) => t.id === id);
    return [{ id, text: item?.fullName ?? '簡易打撈鉤爪 (Lv.1)' }];
  });

  readonly toastTrack = computed(() => {
    const t = this.snap().toastText;
    return t ? [t] : [];
  });

  readonly vesselName = computed(() => VESSEL_SPECS[this.snap().progress.raftLevel].name);
  readonly hasMotor = computed(() => VESSEL_SPECS[this.snap().progress.raftLevel].hasMotor);

  readonly objectiveTag = computed(() => {
    const lv = this.snap().progress.raftLevel;
    if (lv >= 10) return '終局：';
    if (lv >= 4) return '造艦：';
    return '求生：';
  });

  readonly objectiveText = computed(() => {
    const s = this.snap();
    const lv = s.progress.raftLevel;
    if (lv === 1) {
      return `打撈漂流木 (${s.inventory.wood}/12) 與塑膠 (${s.inventory.plastic}/6) 升級木筏`;
    }
    if (lv < 10) {
      const nextSpec = VESSEL_SPECS[(lv + 1) as keyof typeof VESSEL_SPECS];
      return `強化艦體並升級至 Lv.${lv + 1} ${nextSpec.name}`;
    }
    if (s.aboveClouds) {
      return '於平流層巡航，鎮壓風暴海域與末日利維坦';
    }
    return '啟動反重力昇空突破雲層並討伐末日利維坦';
  });

  readonly radarPlotBlips = computed(() =>
    this.snap().radarBlips.map((b) => ({
      cx: Math.round((60 + b.x * 42) * 10) / 10,
      cy: Math.round((60 + b.z * 42) * 10) / 10,
      r: b.kind === 'monster' ? 2.8 : b.kind === 'hazard' ? 3.0 : 2.3,
      color: b.kind === 'monster' ? '#ff5952' : b.kind === 'hazard' ? '#6be8ff' : '#f2c46d',
    })),
  );

  readonly hpPct = computed(() => Math.round(this.hpRatio() * 100));
  readonly hungerInt = computed(() => Math.round(this.snap().stats.hunger));
  readonly thirstInt = computed(() => Math.round(this.snap().stats.thirst));
  readonly hullPct = computed(() => Math.round(this.hullRatio() * 100));
  readonly staminaInt = computed(() => Math.round(this.snap().stats.stamina));

  readonly hpRatio = computed(() => Math.max(0, Math.min(1, this.snap().stats.hp / this.snap().stats.maxHp)));
  readonly hungerRatio = computed(() => Math.max(0, Math.min(1, this.snap().stats.hunger / 100)));
  readonly thirstRatio = computed(() => Math.max(0, Math.min(1, this.snap().stats.thirst / 100)));
  readonly hullRatio = computed(() => Math.max(0, Math.min(1, this.snap().stats.hull / this.snap().stats.maxHull)));
  readonly shieldRatio = computed(() => {
    const maxS = this.snap().stats.maxShield;
    return maxS > 0 ? Math.max(0, Math.min(1, this.snap().stats.shield / maxS)) : 0;
  });
  readonly staminaRatio = computed(() => Math.max(0, Math.min(1, this.snap().stats.stamina / 100)));

  readonly altitudeZoneLabel = computed(() => {
    const s = this.snap();
    if (s.aboveClouds) return '平流層雲海';
    if (s.cloudDensity > 0.2) return '穿透雲層';
    if (s.altitude >= 6) return '低空懸浮';
    return '海面巡航';
  });

  readonly formattedTime = computed(() => {
    const t = this.snap().progress.timeOfDay;
    const h = Math.floor(t);
    const m = Math.floor((t - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  });

  readonly weatherLabel = computed(() => {
    const w = this.snap().progress.weatherPhase;
    switch (w) {
      case 'tsunami':
        return '超級海嘯';
      case 'acid_rain':
        return '末日酸雨';
      case 'thunderstorm':
        return '雷暴';
      case 'waterspout':
        return '水龍捲';
      case 'fog':
        return '濃霧';
      case 'storm':
        return '暴風雨';
      case 'overcast':
        return '陰雲';
      default:
        return '晴朗';
    }
  });

  readonly weatherColorClass = computed(() => {
    const w = this.snap().progress.weatherPhase;
    if (w === 'tsunami') return 'text-[#ff6961] font-bold';
    if (w === 'acid_rain') return 'text-[#a5f056] font-bold';
    if (w === 'thunderstorm') return 'text-[#ffe066] font-bold';
    if (w === 'waterspout') return 'text-[#ffa46b] font-bold';
    if (w === 'fog') return 'text-[#c9d8e0]';
    if (w === 'storm') return 'text-[#89d6eb] font-semibold';
    return 'text-[#dce6ec]';
  });

  readonly seaZoneLabel = computed(() => {
    const z = this.snap().progress.seaZone;
    if (z === 'sky_frontier') return '平流層雲海';
    if (z === 'storm_abyss') return '風暴深淵';
    if (z === 'sunken_city') return '沉沒都市';
    return '淺海區';
  });

  readonly activeToolName = computed(() => {
    const id = this.snap().selectedTool;
    const found = ALL_TOOLS.find((t) => t.id === id);
    return found ? found.name : '鉤爪';
  });

  readonly activeToolFullName = computed(() => {
    const id = this.snap().selectedTool;
    const found = ALL_TOOLS.find((t) => t.id === id);
    return found ? found.fullName : '簡易打撈鉤爪 (Lv.1)';
  });

  readonly primaryActionLabel = computed(() => {
    const id = this.snap().selectedTool;
    switch (id) {
      case 'hook':
        return '投擲鉤爪';
      case 'spear':
        return '木矛刺擊';
      case 'hammer':
        return '修補船體';
      case 'crossbow':
        return '十字弓';
      case 'harpoon':
        return '魚叉砲';
      case 'autocannon':
        return '機砲連射';
      case 'railgun':
        return '磁軌齊射';
    }
  });

  readonly primaryActionHint = computed(() => {
    const id = this.snap().selectedTool;
    if (id === 'hook') return '長按蓄力';
    if (id === 'autocannon') return '長按連射';
    if (id === 'railgun') return '穿甲電磁';
    return '點擊';
  });

  readonly sharkDirectionText = computed(() => {
    const deg = this.snap().sharkBearingDeg;
    if (Math.abs(deg) <= 28) return '正前方 ↑';
    if (deg > 28 && deg < 145) return '右側 →';
    if (deg < -28 && deg > -145) return '左側 ←';
    return '後方 ↓';
  });

  isPresetActive(val: number): boolean {
    return Math.abs(this.snap().throttlePct - Math.round(val * 100)) < 15;
  }

  onButtonBlur(e: Event): void {
    (e.currentTarget as HTMLElement | null)?.blur();
  }

  onJoyDown(e: PointerEvent): void {
    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    target.setPointerCapture(e.pointerId);
    this.joyActive = true;
    this.joyCenterX = rect.left + rect.width * 0.5;
    this.joyCenterY = rect.top + rect.height * 0.5;
    this.updateJoy(e.clientX, e.clientY);
  }

  onJoyMove(e: PointerEvent): void {
    if (!this.joyActive) return;
    this.updateJoy(e.clientX, e.clientY);
  }

  onJoyUp(): void {
    this.joyActive = false;
    this.joyKnobX = 0;
    this.joyKnobY = 0;
    this.moveJoystick.emit({ x: 0, y: 0 });
  }

  private updateJoy(cx: number, cy: number): void {
    const maxR = 36;
    const dx = cx - this.joyCenterX;
    const dy = cy - this.joyCenterY;
    const dist = Math.hypot(dx, dy);
    const scale = dist > maxR ? maxR / dist : 1;
    this.joyKnobX = dx * scale;
    this.joyKnobY = dy * scale;
    this.moveJoystick.emit({
      x: this.joyKnobX / maxR,
      y: -this.joyKnobY / maxR,
    });
  }
}
