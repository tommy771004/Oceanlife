import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { RendererBackendKind } from '../../game/engine/render-types';

@Component({
  selector: 'app-title-overlay',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10 md:p-14 pointer-events-none">
      <!-- Subtle upper-left gradient scrim for crisp legibility over bright sky -->
      <div
        class="fixed inset-0 pointer-events-none"
        style="background: linear-gradient(108deg, rgba(5,14,24,0.74) 0%, rgba(5,14,24,0.34) 44%, rgba(5,14,24,0.08) 100%);"
      ></div>

      <!-- Top-left Bespoke SVG Emblem & Title Lockup in calm negative space -->
      <div class="relative z-10 max-w-xl pt-4 sm:pt-8">
        <svg
          viewBox="0 0 460 128"
          class="w-[300px] sm:w-[410px] md:w-[460px] h-auto drop-shadow-[0_6px_18px_rgba(2,8,16,0.85)]"
          role="img"
          aria-label="末日浮舟 Abyssal Ark"
        >
          <!-- Nautical compass / hull crest -->
          <g transform="translate(8, 12)">
            <polygon
              points="46,4 86,28 86,74 46,98 6,74 6,28"
              fill="rgba(7,19,31,0.88)"
              stroke="#d99a4e"
              stroke-width="2.5"
            />
            <polygon
              points="46,16 74,33 74,69 46,86 18,69 18,33"
              fill="none"
              stroke="rgba(166,204,224,0.35)"
              stroke-width="1.2"
            />
            <!-- Stylized wave & raft keel silhouette -->
            <path
              d="M22,60 Q34,50 46,60 T70,60"
              fill="none"
              stroke="#5bc0d4"
              stroke-width="3"
              stroke-linecap="round"
            />
            <path
              d="M26,48 L66,48 L59,56 L33,56 Z"
              fill="#e4a95a"
            />
            <line x1="46" y1="24" x2="46" y2="48" stroke="#f0f6fa" stroke-width="2.5" />
            <polygon points="48,26 64,42 48,44" fill="#d9e6ee" />
          </g>

          <!-- Main Chinese Title -->
          <text
            x="114"
            y="64"
            fill="#f4f8fb"
            font-size="48"
            font-weight="700"
            letter-spacing="6"
            font-family="'Noto Sans TC', sans-serif"
          >
            末日浮舟
          </text>
          <!-- Subtitle English Lockup -->
          <text
            x="116"
            y="94"
            fill="#e4a95a"
            font-size="22"
            font-weight="700"
            letter-spacing="7"
            font-family="'Barlow Condensed', sans-serif"
          >
            ABYSSAL ARK
          </text>
          <!-- Hairline horizon rule -->
          <line x1="116" y1="106" x2="438" y2="106" stroke="rgba(166,204,224,0.42)" stroke-width="1.2" />
          <text
            x="116"
            y="122"
            fill="#b9d0de"
            font-size="13"
            letter-spacing="2.2"
            font-family="'Noto Sans TC', sans-serif"
          >
            階段三 · 巨艦要塞與空天母艦昇空
          </text>
        </svg>

        <!-- Primary & Secondary CTAs (<= 2 actions) -->
        <div class="mt-8 flex flex-wrap items-center gap-3 pointer-events-auto">
          <button
            type="button"
            data-start="true"
            (click)="startNew.emit()"
            class="px-7 py-3.5 rounded-lg bg-[#d98a36] hover:bg-[#ea9c46] active:scale-[0.98] text-[#07111a] font-bold text-base tracking-wider transition-all duration-150 shadow-[0_4px_20px_rgba(217,138,54,0.38)] cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5c27a]"
          >
            <span>開始求生</span>
          </button>

          @if (hasSavedGame()) {
            <button
              type="button"
              (click)="continueGame.emit()"
              class="px-6 py-3.5 rounded-lg bg-[#0b1d2d]/90 hover:bg-[#132d44] border border-[#8fb6cc]/35 text-[#e8f1f6] font-semibold text-base tracking-wide transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8fb6cc]"
            >
              繼續上次航程
            </button>
          }
        </div>
      </div>

      <!-- Bottom flat borderless control-hint line in safe margin -->
      <div class="relative z-10 flex flex-wrap items-center justify-between gap-4 text-xs sm:text-sm text-[#c8dae6]/90 hud-text-shadow">
        <p class="m-0 tracking-wide">
          WASD 移動/航行 · 滑鼠拖曳 · 空白鍵 打撈/開火 · 1-7 武裝/磁軌砲 · H 操舵 · R/F 昇降 · V 高空俯瞰 · T 防衛砲台 · B 合成
        </p>
        <span class="font-mono-num text-xs text-[#91b1c4]">
          {{ rendererKind() === 'webgpu' ? 'WebGPU Native' : 'WebGL2 Engine' }}
        </span>
      </div>
    </div>
  `,
})
export class TitleOverlay {
  readonly hasSavedGame = input.required<boolean>();
  readonly rendererKind = input.required<RendererBackendKind>();
  readonly startNew = output<void>();
  readonly continueGame = output<void>();
}
