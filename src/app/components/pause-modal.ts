import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import type { HudSnapshot } from '../../game/game-controller';
import type { LayoutMode, QualityLevel } from '../../game/survival';

@Component({
  selector: 'app-pause-modal',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#030a12]/80 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="暫停與系統設定"
    >
      <div class="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl bg-[#081623] border border-[#8fb6cc]/32 shadow-2xl p-6 text-[#e7f0f6]">
        <div class="flex items-center justify-between pb-4 border-b border-[#8fb6cc]/18">
          <h2 class="text-xl font-bold text-[#f4f8fb] tracking-wide">暫停與畫質設定</h2>
          <span class="font-mono-num text-xs text-[#9cb8ca]">
            {{ snap().rendererKind === 'webgpu' ? 'WebGPU Native' : 'WebGL2 Engine' }} · {{ snap().fps }} FPS
          </span>
        </div>

        <!-- Primary Navigation Actions -->
        <div class="mt-4 grid grid-cols-3 gap-2.5">
          <button
            type="button"
            (click)="resumeRequested.emit()"
            class="py-2.5 px-3 rounded-lg bg-[#d98a36] hover:bg-[#ea9c46] text-[#07111a] font-bold text-sm cursor-pointer whitespace-nowrap"
          >
            繼續求生
          </button>
          <button
            type="button"
            (click)="restart.emit()"
            class="py-2.5 px-3 rounded-lg bg-[#11273a] hover:bg-[#193852] border border-[#8fb6cc]/26 text-[#e7f0f6] font-semibold text-sm cursor-pointer whitespace-nowrap"
          >
            重新開始
          </button>
          <button
            type="button"
            (click)="toTitle.emit()"
            class="py-2.5 px-3 rounded-lg bg-[#0d1f2e] hover:bg-[#152e42] border border-[#8fb6cc]/20 text-[#b7cfde] font-medium text-sm cursor-pointer whitespace-nowrap"
          >
            主畫面
          </button>
        </div>

        <!-- Graphics Quality Setting -->
        <div class="mt-5 flex flex-col gap-2">
          <span class="text-xs font-semibold text-[#b8cedc]">畫質與海浪網格密度</span>
          <div class="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#05101a] border border-[#8fb6cc]/18">
            @for (q of qualities; track q.id) {
              <button
                type="button"
                (click)="setQuality.emit(q.id)"
                class="py-2 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
                [class]="snap().quality === q.id
                  ? 'bg-[#1c4b66] text-white'
                  : 'text-[#8ea9bc] hover:text-[#d5e5ef]'"
              >
                {{ q.label }}
              </button>
            }
          </div>
        </div>

        <!-- Mobile Layout Mode & Gyroscope -->
        <div class="mt-4 grid grid-cols-2 gap-3">
          <div class="flex flex-col gap-1.5">
            <span class="text-xs font-semibold text-[#b8cedc]">手機操作佈局</span>
            <div class="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#05101a] border border-[#8fb6cc]/18">
              <button
                type="button"
                (click)="setLayout.emit('landscape')"
                class="py-1.5 rounded text-xs font-semibold cursor-pointer whitespace-nowrap"
                [class]="snap().layoutMode === 'landscape' ? 'bg-[#1c4b66] text-white' : 'text-[#8ea9bc]'"
              >
                橫向雙手
              </button>
              <button
                type="button"
                (click)="setLayout.emit('portrait')"
                class="py-1.5 rounded text-xs font-semibold cursor-pointer whitespace-nowrap"
                [class]="snap().layoutMode === 'portrait' ? 'bg-[#1c4b66] text-white' : 'text-[#8ea9bc]'"
              >
                直向單手
              </button>
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <span class="text-xs font-semibold text-[#b8cedc]">陀螺儀體感視角</span>
            <button
              type="button"
              (click)="toggleGyro.emit()"
              class="h-[38px] rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap"
              [class]="snap().gyroEnabled
                ? 'bg-[#1d5e6e] border-[#66c7de] text-white'
                : 'bg-[#0c1d2c] border-[#8fb6cc]/26 text-[#b8cedc]'"
            >
              {{ snap().gyroEnabled ? '陀螺儀：已開啟' : '陀螺儀：未開啟' }}
            </button>
          </div>
        </div>

        <!-- Local Auto-Save & Export / Import Save Code -->
        <div class="mt-5 pt-4 border-t border-[#8fb6cc]/18 flex flex-col gap-2.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold text-[#b8cedc]">存檔代碼（每 30 秒自動寫入本機）</span>
            <button
              type="button"
              (click)="onExport()"
              class="px-3 py-1 rounded bg-[#143248] hover:bg-[#1c4563] text-xs font-semibold text-[#b6e1f2] cursor-pointer whitespace-nowrap"
            >
              匯出存檔代碼
            </button>
          </div>

          @if (exportedCode()) {
            <div class="rounded-lg bg-[#05101a] border border-[#8fb6cc]/24 p-2.5 text-[11px] font-mono-num text-[#9ed9eb] break-all select-text">
              {{ exportedCode() }}
            </div>
          }

          <div class="flex items-center gap-2">
            <label for="save-code-input" class="sr-only">匯入存檔代碼</label>
            <input
              id="save-code-input"
              type="text"
              [formControl]="importControl"
              placeholder="貼上 ARK3-... 存檔代碼（相容舊版）"
              class="flex-1 px-3 py-2 rounded-lg bg-[#05101a] border border-[#8fb6cc]/28 text-xs font-mono-num text-[#e7f0f6] placeholder:text-[#668296] focus:outline-none focus:border-[#d99a4e]"
            />
            <button
              type="button"
              (click)="onImport()"
              class="px-3.5 py-2 rounded-lg bg-[#1c4b66] hover:bg-[#256285] text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              匯入
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class PauseModal {
  readonly snap = input.required<HudSnapshot>();
  readonly resumeRequested = output<void>();
  readonly restart = output<void>();
  readonly toTitle = output<void>();
  readonly setQuality = output<QualityLevel>();
  readonly setLayout = output<LayoutMode>();
  readonly toggleGyro = output<void>();
  readonly exportSave = output<void>();
  readonly importSave = output<string>();

  readonly exportedCode = input<string>('');
  readonly importControl = new FormControl('', { nonNullable: true });
  readonly copied = signal(false);

  readonly qualities: { id: QualityLevel; label: string }[] = [
    { id: 'low', label: '低（省電 60 FPS）' },
    { id: 'medium', label: '中（平衡）' },
    { id: 'high', label: '高（細膩海浪）' },
  ];

  onExport(): void {
    this.exportSave.emit();
  }

  onImport(): void {
    const val = this.importControl.value.trim();
    if (!val) return;
    this.importSave.emit(val);
    this.importControl.setValue('');
  }
}
