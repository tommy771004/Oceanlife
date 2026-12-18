import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { HudSnapshot } from '../../game/game-controller';

@Component({
  selector: 'app-gameover-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#070406]/84 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="求生失敗"
    >
      <div class="w-full max-w-md rounded-xl bg-[#0e141c] border border-[#e05246]/45 shadow-2xl p-6 text-[#f0f5f8]">
        <h2 class="text-2xl font-bold text-[#ff867c] tracking-wide">求生失敗</h2>
        <p class="mt-1.5 text-sm text-[#c7d5df]">{{ snap().deathReason || '你在末日海洋中失去意識' }}</p>

        <!-- 3 Tabular Run Metrics -->
        <div class="mt-5 grid grid-cols-3 gap-2.5">
          <div class="rounded-lg bg-[#081018] border border-[#8fb6cc]/18 p-3 text-center">
            <div class="text-2xl font-bold font-mono-num text-[#f2b866]">{{ snap().progress.dayCount }}</div>
            <div class="text-[11px] text-[#9cb8ca] mt-0.5">存活天數</div>
          </div>
          <div class="rounded-lg bg-[#081018] border border-[#8fb6cc]/18 p-3 text-center">
            <div class="text-2xl font-bold font-mono-num text-[#7fd3ea]">{{ snap().progress.salvagedCount }}</div>
            <div class="text-[11px] text-[#9cb8ca] mt-0.5">打撈物資</div>
          </div>
          <div class="rounded-lg bg-[#081018] border border-[#8fb6cc]/18 p-3 text-center">
            <div class="text-2xl font-bold font-mono-num text-[#f2f6fa]">{{ snap().progress.sharksRepelled }}</div>
            <div class="text-[11px] text-[#9cb8ca] mt-0.5">擊退巨鯊</div>
          </div>
        </div>

        <!-- Respawn vs Restart Actions -->
        <div class="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            (click)="respawn.emit()"
            class="w-full py-3 rounded-lg bg-[#d98a36] hover:bg-[#ea9c46] text-[#07111a] font-bold text-sm cursor-pointer transition-colors"
          >
            消耗 25% 基礎物資於木筏重生（保留 Lv.{{ snap().progress.raftLevel }}）
          </button>
          <button
            type="button"
            (click)="restart.emit()"
            class="w-full py-2.5 rounded-lg bg-[#132536] hover:bg-[#1b354d] border border-[#8fb6cc]/25 text-[#d7e5ee] font-semibold text-sm cursor-pointer transition-colors"
          >
            重新開始新航程
          </button>
        </div>
      </div>
    </div>
  `,
})
export class GameOverModal {
  readonly snap = input.required<HudSnapshot>();
  readonly respawn = output<void>();
  readonly restart = output<void>();
}
