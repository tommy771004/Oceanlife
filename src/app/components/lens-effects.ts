import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-lens-effects',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed inset-0 z-10 pointer-events-none overflow-hidden">
      <!-- Subtle cinematic edge vignette for crisp borderless HUD legibility -->
      <div
        class="fixed inset-0"
        style="background: radial-gradient(ellipse at center, transparent 60%, rgba(5, 11, 17, 0.36) 100%);"
      ></div>

      <!-- Photorealistic circular bokeh sea-spray & raindrop beads clinging near lens edges -->
      @if (dropletOpacity() > 0.04) {
        <svg
          class="w-full h-full transition-opacity duration-200"
          [style.opacity]="dropletOpacity()"
          viewBox="0 0 1280 720"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="bokehDrop" cx="35%" cy="32%" r="65%">
              <stop offset="0%" stop-color="rgba(255,255,255,0.52)" />
              <stop offset="52%" stop-color="rgba(195,220,235,0.16)" />
              <stop offset="88%" stop-color="rgba(30,52,68,0.22)" />
              <stop offset="100%" stop-color="rgba(235,246,255,0.34)" />
            </radialGradient>
            <radialGradient id="acidDrop" cx="35%" cy="32%" r="65%">
              <stop offset="0%" stop-color="rgba(218,255,165,0.58)" />
              <stop offset="60%" stop-color="rgba(130,210,72,0.20)" />
              <stop offset="100%" stop-color="rgba(180,250,110,0.42)" />
            </radialGradient>
          </defs>

          @for (drop of drops; track drop.id) {
            <circle
              [attr.cx]="drop.x"
              [attr.cy]="drop.y"
              [attr.r]="drop.r"
              [attr.fill]="acidRain() ? 'url(#acidDrop)' : 'url(#bokehDrop)'"
            />
            <circle
              [attr.cx]="drop.x - drop.r * 0.28"
              [attr.cy]="drop.y - drop.r * 0.30"
              [attr.r]="drop.r * 0.22"
              fill="rgba(255,255,255,0.46)"
            />
          }
        </svg>
      }

      <!-- Slanting silver storm rain streaks during heavy squalls & thunderstorms -->
      @if (rainStreakOpacity() > 0.04) {
        <svg
          class="fixed inset-0 w-full h-full transition-opacity duration-200"
          [style.opacity]="rainStreakOpacity()"
          viewBox="0 0 1280 720"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          @for (s of rainStreaks; track s.id) {
            <line
              [attr.x1]="s.x"
              [attr.y1]="s.y"
              [attr.x2]="s.x - s.len * 0.34"
              [attr.y2]="s.y + s.len"
              [attr.stroke]="acidRain() ? 'rgba(182, 245, 118, 0.38)' : 'rgba(214, 232, 244, 0.32)'"
              [attr.stroke-width]="s.w"
              stroke-linecap="round"
            />
          }
        </svg>
      }

      <!-- Apocalyptic Acid Rain toxic peripheral haze -->
      @if (acidRain()) {
        <div
          class="fixed inset-0 transition-opacity duration-300"
          style="background: radial-gradient(circle at center, transparent 54%, rgba(76, 138, 28, 0.34) 100%);"
        ></div>
      }

      <!-- Cloud-Piercing Mist Envelope when ascending/descending through 68–108m cloud deck -->
      @if (cloudDensity() > 0.04) {
        <div
          class="fixed inset-0 transition-opacity duration-150"
          [style.opacity]="cloudDensity() * 0.88"
          style="background: radial-gradient(circle at center, rgba(226, 236, 244, 0.38) 0%, rgba(214, 226, 238, 0.80) 68%, rgba(232, 240, 248, 0.92) 100%);"
        ></div>
      }

      <!-- Low Hunger / Thirst subtle peripheral haze -->
      @if (lensVitalBlur() > 0.05) {
        <div
          class="fixed inset-0 transition-opacity duration-200"
          [style.opacity]="lensVitalBlur() * 0.72"
          style="background: radial-gradient(circle at center, transparent 48%, rgba(16, 22, 26, 0.78) 100%);"
        ></div>
      }

      <!-- Injury / Low HP Blood-Mist Vignette -->
      @if (lensDamage() > 0.04) {
        <div
          class="fixed inset-0"
          [class.animate-heartbeat]="lowHpHeartbeat()"
          [style.opacity]="lensDamage() * 0.85"
          style="background: radial-gradient(circle at center, transparent 44%, rgba(168, 22, 22, 0.72) 100%);"
        ></div>
      }

      <!-- Lightning exposure flash -->
      @if (lensLightning() > 0.03) {
        <div
          class="fixed inset-0 bg-[#e6f3ff]"
          [style.opacity]="lensLightning() * 0.48"
        ></div>
      }

      <!-- Vessel Upgrade celebratory golden flash -->
      @if (upgradeFlash() > 0.03) {
        <div
          class="fixed inset-0 bg-[#ffd58a]"
          [style.opacity]="upgradeFlash() * 0.34"
        ></div>
      }
    </div>
  `,
})
export class LensEffects {
  readonly lensRain = input.required<number>();
  readonly lensSplash = input.required<number>();
  readonly lensDamage = input.required<number>();
  readonly lensVitalBlur = input.required<number>();
  readonly lensLightning = input.required<number>();
  readonly lowHpHeartbeat = input.required<boolean>();
  readonly upgradeFlash = input.required<number>();
  readonly cloudDensity = input<number>(0);
  readonly acidRain = input<boolean>(false);

  // Keep subtle sea-spray lens beads even on overcast open water, intensifying in rain/splash
  readonly dropletOpacity = computed(() =>
    Math.min(1, Math.max(0.28, this.lensRain() * 0.92, this.lensSplash())),
  );

  readonly rainStreakOpacity = computed(() =>
    Math.max(0, Math.min(1, (this.lensRain() - 0.25) * 1.25)),
  );

  readonly drops = [
    { id: 1, x: 74, y: 68, r: 9 },
    { id: 2, x: 118, y: 126, r: 6 },
    { id: 3, x: 186, y: 92, r: 5 },
    { id: 4, x: 54, y: 248, r: 10 },
    { id: 5, x: 124, y: 312, r: 7 },
    { id: 6, x: 88, y: 458, r: 8 },
    { id: 7, x: 1138, y: 84, r: 11 },
    { id: 8, x: 1212, y: 146, r: 8 },
    { id: 9, x: 1168, y: 242, r: 12 },
    { id: 10, x: 1236, y: 318, r: 7 },
    { id: 11, x: 1152, y: 432, r: 9 },
    { id: 12, x: 1220, y: 540, r: 11 },
    { id: 13, x: 1086, y: 174, r: 5 },
    { id: 14, x: 148, y: 556, r: 6 },
  ];

  readonly rainStreaks = Array.from({ length: 42 }, (_, idx) => {
    const i = idx + 1;
    const x = ((i * 197 + 63) % 1360) - 20;
    const y = ((i * 131 + 29) % 700) - 60;
    const len = 115 + ((i * 53) % 115);
    const w = i % 3 === 0 ? 1.7 : i % 2 === 0 ? 1.25 : 0.95;
    return { id: i, x, y, len, w };
  });
}
