import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { CraftSuccessNotice } from '../../game/game-controller';

@Component({
  selector: 'app-craft-success-popup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (n of noticeList(); track n.id) {
      <div
        class="fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,390px)] pointer-events-none"
        role="status"
        aria-live="polite"
      >
        <button
          type="button"
          data-testid="craft-success-popup"
          [attr.data-state]="leaving() ? 'leaving' : 'visible'"
          (click)="dismiss.emit()"
          class="pointer-events-auto block w-full text-left relative overflow-hidden rounded-[8px] border bg-[#0a1620]/94 px-4 py-3 cursor-pointer select-none"
          [class]="(leaving() ? 'animate-craft-popup-out ' : 'animate-craft-popup-in ') +
            (n.isUpgrade
              ? 'border-[#f2c46d]/80 shadow-[0_18px_44px_rgba(0,0,0,0.82),0_0_24px_rgba(242,196,109,0.22)]'
              : 'border-[#5cc5e6]/75 shadow-[0_18px_42px_rgba(0,0,0,0.78),0_0_20px_rgba(92,197,230,0.18)]')"
        >
          <div class="flex items-center gap-3">
            <!-- Reward Emblem -->
            <div
              class="w-11 h-11 shrink-0 rounded-[6px] border flex items-center justify-center relative"
              [class]="n.isUpgrade
                ? 'bg-[#2a200f] border-[#f2c46d]/65 text-[#f7d894]'
                : 'bg-[#102836] border-[#5cc5e6]/55 text-[#8ce6ff]'"
            >
              @switch (n.kind) {
                @case ('water') {
                  <svg viewBox="0 0 28 28" class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <path d="M14 4C10.5 9 8 12.6 8 16.2a6 6 0 0 0 12 0C20 12.6 17.5 9 14 4z" fill="currentColor" fill-opacity="0.22" />
                    <path d="M11.6 16.5a2.4 2.4 0 0 0 2.4 2.4" stroke-linecap="round" />
                  </svg>
                }
                @case ('food') {
                  <svg viewBox="0 0 28 28" class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <path d="M4 14c3.6-5 9.2-5.6 14.4-2.2l4.8-3-1.6 5.2 1.6 5.2-4.8-3C13.2 19.6 7.6 19 4 14z" fill="currentColor" fill-opacity="0.2" />
                    <circle cx="9.2" cy="13.2" r="1.1" fill="currentColor" />
                  </svg>
                }
                @case ('rope') {
                  <svg viewBox="0 0 28 28" class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <ellipse cx="14" cy="14" rx="8.5" ry="6" />
                    <ellipse cx="14" cy="14" rx="4.5" ry="3" />
                  </svg>
                }
                @case ('ammo') {
                  <svg viewBox="0 0 28 28" class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                    <line x1="6" y1="22" x2="21" y2="7" />
                    <polygon points="23,5 16.5,6.8 21.2,11.5" fill="currentColor" />
                    <line x1="9" y1="23" x2="22" y2="10" opacity="0.65" />
                  </svg>
                }
                @case ('skycarrier') {
                  <svg viewBox="0 0 28 28" class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
                    <polygon points="3,15 25,15 22,20 6,20" fill="currentColor" fill-opacity="0.22" />
                    <rect x="6" y="12" width="15" height="3" />
                    <polygon points="15,12 20,12 19,7 16,7" />
                  </svg>
                }
                @default {
                  <svg viewBox="0 0 28 28" class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
                    <polygon points="4,17 24,17 21,22 7,22" fill="currentColor" fill-opacity="0.22" />
                    <line x1="14" y1="6" x2="14" y2="17" />
                    <polygon points="14,7 22,14 14,14" />
                  </svg>
                }
              }

              <!-- Crisp Check Seal -->
              <span
                class="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full flex items-center justify-center border border-[#0a1620]"
                [class]="n.isUpgrade ? 'bg-[#f2c46d] text-[#09121a]' : 'bg-[#56d694] text-[#071510]'"
              >
                <svg viewBox="0 0 12 12" class="w-2.5 h-2.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polyline points="2.2,6.2 4.8,8.8 9.8,3.4" />
                </svg>
              </span>
            </div>

            <!-- Copy -->
            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <span
                  class="text-[11px] font-bold tracking-wider"
                  [class]="n.isUpgrade ? 'text-[#f2c46d]' : 'text-[#6fd9f7]'"
                >
                  {{ n.title }}
                </span>
                <span
                  class="font-mono-num text-xs font-bold shrink-0"
                  [class]="n.isUpgrade ? 'text-[#ffebb8]' : 'text-[#dff7ff]'"
                >
                  {{ n.rewardLabel }}
                </span>
              </div>
              <p class="mt-0.5 text-xs text-[#d6e5ef] leading-snug line-clamp-2">
                {{ n.detail }}
              </p>
            </div>
          </div>

          <!-- Auto-dismiss hairline progress bar -->
          <div class="absolute bottom-0 left-0 right-0 h-[2px] bg-white/10 overflow-hidden">
            <div
              class="h-full animate-craft-timer"
              [class]="n.isUpgrade ? 'bg-[#f2c46d]' : 'bg-[#5cc5e6]'"
              [style.--craft-duration]="n.isUpgrade ? '3600ms' : '2400ms'"
            ></div>
          </div>
        </button>
      </div>
    }
  `,
})
export class CraftSuccessPopup {
  readonly notice = input<CraftSuccessNotice | null>(null);
  readonly leaving = input<boolean>(false);
  readonly dismiss = output<void>();

  readonly noticeList = computed(() => {
    const n = this.notice();
    return n ? [n] : [];
  });
}
