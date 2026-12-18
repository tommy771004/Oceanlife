import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import {
  canAffordCost,
  CRAFT_RECIPES,
  getEffectiveRecipeCost,
  VESSEL_SPECS,
  type CraftRecipe,
  type Inventory,
  type SurvivalProgress,
} from '../../game/survival';

export type TabletTabId = 'materials' | 'ammo' | 'vessel' | 'survival' | 'systems';

interface TabletTabDef {
  id: TabletTabId;
  label: string;
}

const TABLET_TABS: readonly TabletTabDef[] = [
  { id: 'materials', label: '物資材料' },
  { id: 'ammo', label: '彈藥軍火' },
  { id: 'vessel', label: '艦體進化' },
  { id: 'survival', label: '淨水補給' },
  { id: 'systems', label: '設備系統' },
];

const MATERIAL_LABELS: Record<keyof Inventory, string> = {
  wood: '漂流木',
  plastic: '塑膠瓶',
  rope: '麻繩',
  cloth: '破布',
  rawFish: '生魚',
  cookedFish: '烤魚',
  cleanWater: '淨水',
  sharkTooth: '鯊魚齒',
  scrapSteel: '廢鋼板',
  copperWire: '銅線',
  gear: '齒輪',
  rubber: '橡膠',
  fuel: '柴油燃油',
  gunpowder: '火藥',
  titanium: '鈦合金',
  circuitBoard: '電路板',
  optics: '光學鏡片',
  blueprintT3: '巡艦藍圖',
  bolts: '魚叉弩箭',
  shells: '機砲彈鏈',
  antigravCore: '反重力核',
  fusionCell: '融合電池',
  carrierBlueprint: '母艦藍圖',
  railCells: '磁軌彈芯',
};

const ALL_INVENTORY_KEYS: readonly (keyof Inventory)[] = [
  'wood',
  'rope',
  'plastic',
  'cloth',
  'scrapSteel',
  'copperWire',
  'gear',
  'rubber',
  'fuel',
  'gunpowder',
  'cleanWater',
  'cookedFish',
  'rawFish',
  'sharkTooth',
  'bolts',
  'shells',
  'titanium',
  'circuitBoard',
  'optics',
  'blueprintT3',
  'antigravCore',
  'fusionCell',
  'carrierBlueprint',
  'railCells',
];

const SHORT_RECIPE_LABELS: Record<CraftRecipe['id'], string> = {
  purify_water: '淨水蒸餾',
  cook_fish: '營火烤魚',
  craft_rope: '編織麻繩',
  craft_bolts: '魚叉弩箭',
  craft_shells: '機砲彈鏈',
  craft_rail_cells: '磁軌彈芯',
  upgrade_lv2: 'Lv.2 加固',
  upgrade_lv3: 'Lv.3 雙體',
  upgrade_lv4: 'Lv.4 機動',
  upgrade_lv5: 'Lv.5 漁船',
  upgrade_lv6: 'Lv.6 巡艦',
  upgrade_lv7: 'Lv.7 驅逐',
  upgrade_lv8: 'Lv.8 要塞',
  upgrade_lv9: 'Lv.9 浮空',
  upgrade_lv10: 'Lv.10 母艦',
};

@Component({
  selector: 'app-crafting-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:keydown)': 'onWindowKey($event)',
  },
  template: `
    <div
      class="fixed inset-0 z-30 flex items-center justify-center px-2.5 pt-20 pb-3 sm:px-6 sm:pt-14 sm:pb-6 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="生存合成與物資管理終端"
    >
      <!-- Backdrop Click Catcher (keeps perimeter ocean & HUD bright like reference!) -->
      <div
        class="fixed inset-0 bg-[#03080e]/28"
        [class]="exiting() ? 'animate-backdrop-out' : 'animate-backdrop-in'"
        (click)="closeModal.emit()"
        aria-hidden="true"
      ></div>

      <!-- First-Person Tablet + Gloved Hands Assembly -->
      <div class="relative z-10 w-full max-w-[760px] flex items-center justify-center">
        <!-- LEFT FIRST-PERSON TACTICAL GLOVED HAND & SLEEVE (Grips outer bezel cleanly without covering cargo or HUD!) -->
        <svg
          viewBox="0 0 240 460"
          class="hidden xl:block pointer-events-none fixed left-[calc(50%-578px)] -bottom-10 w-[212px] h-[410px] z-20 drop-shadow-[0_14px_28px_rgba(0,0,0,0.88)]"
          [class.animate-glove-in]="!exiting()"
          [class.animate-glove-out]="exiting()"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="gloveL" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#353d40" />
              <stop offset="48%" stop-color="#22282a" />
              <stop offset="100%" stop-color="#131718" />
            </linearGradient>
            <linearGradient id="sleeveL" x1="0" y1="0" x2="1" y2="0.4">
              <stop offset="0%" stop-color="#272f29" />
              <stop offset="100%" stop-color="#161b18" />
            </linearGradient>
          </defs>
          <!-- Olive-charcoal jacket sleeve extending cleanly off bottom edge -->
          <path d="M-20,460 L72,225 L154,252 L88,465 Z" fill="url(#sleeveL)" stroke="#0c0f0e" stroke-width="2.5" />
          <path d="M44,335 C72,326 106,332 128,346" fill="none" stroke="#39443c" stroke-width="3" stroke-linecap="round" />
          <path d="M58,288 C86,282 114,286 138,298" fill="none" stroke="#343e37" stroke-width="2.5" stroke-linecap="round" />
          <!-- Tactical leather wrist strap & cuff -->
          <path d="M74,218 L156,238 L148,266 L66,246 Z" fill="#181c1d" stroke="#0c0e0f" stroke-width="2" />
          <rect x="92" y="230" width="22" height="12" rx="2" transform="rotate(14 92 230)" fill="#2d3436" stroke="#454f52" stroke-width="1" />
          <!-- Armored glove body & knuckle guard gripping chassis -->
          <path d="M76,222 C70,162 82,102 120,74 C144,56 172,62 184,96 L190,220 C190,242 158,256 122,250 C92,245 78,236 76,222 Z" fill="url(#gloveL)" stroke="#0d1112" stroke-width="2.5" />
          <!-- Leather crease & knuckle armor ridges -->
          <path d="M90,136 C106,126 136,128 152,140" fill="none" stroke="#475154" stroke-width="2.2" stroke-linecap="round" />
          <path d="M88,168 C108,160 134,163 150,174" fill="none" stroke="#3a4346" stroke-width="2" stroke-linecap="round" />
          <path d="M92,196 C112,190 136,192 150,202" fill="none" stroke="#161b1c" stroke-width="2" stroke-linecap="round" />
          <!-- Gripping Thumb resting over outer bezel edge -->
          <path d="M148,86 C178,74 212,92 218,124 C222,152 200,174 170,168 C154,165 142,148 144,124 Z" fill="url(#gloveL)" stroke="#0e1213" stroke-width="2.5" />
          <path d="M178,98 C196,98 208,110 208,126 C208,140 196,152 178,150 C172,135 172,112 178,98 Z" fill="#3b4346" opacity="0.72" />
          <path d="M162,126 C170,123 177,125 180,130" fill="none" stroke="#121617" stroke-width="2" stroke-linecap="round" />
        </svg>

        <!-- RIGHT FIRST-PERSON TACTICAL GLOVED HAND & SLEEVE -->
        <svg
          viewBox="0 0 240 460"
          class="hidden xl:block pointer-events-none fixed right-[calc(50%-578px)] -bottom-10 w-[212px] h-[410px] z-20 drop-shadow-[0_14px_28px_rgba(0,0,0,0.88)]"
          [class.animate-glove-in]="!exiting()"
          [class.animate-glove-out]="exiting()"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="gloveR" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#353d40" />
              <stop offset="48%" stop-color="#22282a" />
              <stop offset="100%" stop-color="#131718" />
            </linearGradient>
            <linearGradient id="sleeveR" x1="1" y1="0" x2="0" y2="0.4">
              <stop offset="0%" stop-color="#272f29" />
              <stop offset="100%" stop-color="#161b18" />
            </linearGradient>
          </defs>
          <!-- Olive-charcoal jacket sleeve extending cleanly off bottom edge -->
          <path d="M260,460 L168,225 L86,252 L152,465 Z" fill="url(#sleeveR)" stroke="#0c0f0e" stroke-width="2.5" />
          <path d="M196,335 C168,326 134,332 112,346" fill="none" stroke="#39443c" stroke-width="3" stroke-linecap="round" />
          <path d="M182,288 C154,282 126,286 102,298" fill="none" stroke="#343e37" stroke-width="2.5" stroke-linecap="round" />
          <!-- Tactical leather wrist strap & cuff -->
          <path d="M166,218 L84,238 L92,266 L174,246 Z" fill="#181c1d" stroke="#0c0e0f" stroke-width="2" />
          <rect x="126" y="235" width="22" height="12" rx="2" transform="rotate(-14 126 235)" fill="#2d3436" stroke="#454f52" stroke-width="1" />
          <!-- Armored glove body & knuckle guard gripping chassis -->
          <path d="M164,222 C170,162 158,102 120,74 C96,56 68,62 56,96 L50,220 C50,242 82,256 118,250 C148,245 162,236 164,222 Z" fill="url(#gloveR)" stroke="#0d1112" stroke-width="2.5" />
          <path d="M150,136 C134,126 104,128 88,140" fill="none" stroke="#475154" stroke-width="2.2" stroke-linecap="round" />
          <path d="M152,168 C132,160 106,163 90,174" fill="none" stroke="#3a4346" stroke-width="2" stroke-linecap="round" />
          <path d="M148,196 C128,190 104,192 90,202" fill="none" stroke="#161b1c" stroke-width="2" stroke-linecap="round" />
          <!-- Gripping Thumb resting over outer bezel edge -->
          <path d="M92,86 C62,74 28,92 22,124 C18,152 40,174 70,168 C86,165 98,148 96,124 Z" fill="url(#gloveR)" stroke="#0e1213" stroke-width="2.5" />
          <path d="M62,98 C44,98 32,110 32,126 C32,140 44,152 62,150 C68,135 68,112 62,98 Z" fill="#3b4346" opacity="0.72" />
          <path d="M78,126 C70,123 63,125 60,130" fill="none" stroke="#121617" stroke-width="2" stroke-linecap="round" />
        </svg>

        <!-- RUGGEDIZED MILITARY WATERPROOF TABLET CHASSIS -->
        <div
          class="relative w-full max-h-[calc(100vh-6rem)] sm:max-h-[528px] flex flex-col rounded-[20px] p-2.5 sm:p-4 border-2 border-[#465250] bg-gradient-to-b from-[#333c3a] via-[#242b2a] to-[#191f1e] shadow-[0_26px_65px_rgba(0,0,0,0.86),inset_0_1px_1px_rgba(255,255,255,0.14)]"
          [class.animate-tablet-in]="!exiting()"
          [class.animate-tablet-out]="exiting()"
        >
          <!-- Corner Armored Bumpers + Hex Bolts -->
          <div class="hidden sm:block pointer-events-none absolute -top-1 -left-1 w-9 h-9 rounded-tl-[20px] border-t-4 border-l-4 border-[#1b2221]"></div>
          <div class="hidden sm:block pointer-events-none absolute -top-1 -right-1 w-9 h-9 rounded-tr-[20px] border-t-4 border-r-4 border-[#1b2221]"></div>
          <div class="hidden sm:block pointer-events-none absolute -bottom-1 -left-1 w-9 h-9 rounded-bl-[20px] border-b-4 border-l-4 border-[#1b2221]"></div>
          <div class="hidden sm:block pointer-events-none absolute -bottom-1 -right-1 w-9 h-9 rounded-br-[20px] border-b-4 border-r-4 border-[#1b2221]"></div>

          <span class="hidden sm:block pointer-events-none absolute top-2 left-2.5 w-1.5 h-1.5 rounded-full bg-[#111615] border border-[#4c5957]"></span>
          <span class="hidden sm:block pointer-events-none absolute top-2 right-2.5 w-1.5 h-1.5 rounded-full bg-[#111615] border border-[#4c5957]"></span>
          <span class="hidden sm:block pointer-events-none absolute bottom-2 left-2.5 w-1.5 h-1.5 rounded-full bg-[#111615] border border-[#4c5957]"></span>
          <span class="hidden sm:block pointer-events-none absolute bottom-2 right-2.5 w-1.5 h-1.5 rounded-full bg-[#111615] border border-[#4c5957]"></span>

          <!-- Top Bezel Speaker Grille Slots (matches image_021b9b08.jpeg) -->
          <div class="flex items-center justify-between px-3 pb-1.5 sm:pb-2 pointer-events-none shrink-0">
            <div class="flex items-center gap-1.5">
              <span class="w-1.5 h-1.5 rounded-full bg-[#11181c] border border-[#4e5f61]"></span>
              <span class="text-[9px] font-mono-num tracking-widest text-[#7d8d8b] uppercase">MK-IV MARINE TERMINAL</span>
            </div>
            <div class="flex items-center gap-1">
              <span class="w-[3px] h-2.5 rounded-full bg-[#0d1211] border-b border-white/15"></span>
              <span class="w-[3px] h-2.5 rounded-full bg-[#0d1211] border-b border-white/15"></span>
              <span class="w-[3px] h-2.5 rounded-full bg-[#0d1211] border-b border-white/15"></span>
              <span class="w-[3px] h-2.5 rounded-full bg-[#0d1211] border-b border-white/15"></span>
            </div>
          </div>

          <!-- RECESSED TEMPERED GLASS SCREEN -->
          <div class="relative flex-1 min-h-0 flex flex-col rounded-[10px] bg-[#0b141b] border-2 border-[#10181d] shadow-[inset_0_2px_12px_rgba(0,0,0,0.92)] overflow-hidden text-[#e6f0f6]">
            <!-- Subtle glass specular diagonal reflection -->
            <div
              class="pointer-events-none absolute inset-0 z-20"
              style="background: linear-gradient(128deg, rgba(255,255,255,0.045) 0%, rgba(255,255,255,0.012) 34%, transparent 52%);"
            ></div>

            <!-- Screen Header Bar -->
            <div class="relative z-10 shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-[#22323d] bg-[#0e1a22]">
              <h2 class="font-display text-sm sm:text-base font-bold tracking-wider text-[#eef5fa] truncate">
                生存合成與物資艙 — LV.{{ progress().raftLevel }} {{ currentVesselName() }}
              </h2>
              <button
                type="button"
                (click)="closeModal.emit()"
                aria-label="關閉終端"
                title="關閉 [B / Esc]"
                class="w-7 h-7 shrink-0 rounded-[4px] border border-[#3a4f5c] bg-[#13222b] hover:bg-[#1c3240] text-[#cfe0eb] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <svg viewBox="0 0 16 16" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                  <line x1="3.5" y1="3.5" x2="12.5" y2="12.5" />
                  <line x1="12.5" y1="3.5" x2="3.5" y2="12.5" />
                </svg>
              </button>
            </div>

            <!-- [Q] / [E] 5-Tab Navigation Bar -->
            <div class="relative z-10 shrink-0 flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 border-b border-[#1c2b35] bg-[#0a131a]">
              <button
                type="button"
                (click)="stepTab(-1)"
                aria-label="上一分頁 [Q]"
                class="hidden sm:flex w-6 h-6 shrink-0 items-center justify-center rounded-[3px] border border-[#344956] bg-[#13222b] hover:bg-[#1b303d] text-[10px] font-mono-num font-bold text-[#c2d7e3] cursor-pointer"
              >
                Q
              </button>

              <div class="flex-1 flex items-center gap-1 overflow-x-auto no-scrollbar">
                @for (tab of tabs; track tab.id) {
                  <button
                    type="button"
                    (click)="selectTab(tab.id)"
                    [attr.data-testid]="'tablet-tab-' + tab.id"
                    class="flex-1 min-w-fit px-2 sm:px-2.5 py-1 rounded-[3px] border text-[11px] font-bold tracking-wider whitespace-nowrap cursor-pointer"
                    [class]="activeTab() === tab.id
                      ? 'bg-[#153947] border-[#5cc5e6] text-white shadow-[0_0_10px_rgba(92,197,230,0.2)]'
                      : 'bg-[#0e1921] border-[#263844] text-[#8ea5b4] hover:text-[#dcebf2] hover:border-[#3c5363]'"
                  >
                    {{ tab.label }}
                  </button>
                }
              </div>

              <button
                type="button"
                (click)="stepTab(1)"
                aria-label="下一分頁 [E]"
                class="hidden sm:flex w-6 h-6 shrink-0 items-center justify-center rounded-[3px] border border-[#344956] bg-[#13222b] hover:bg-[#1b303d] text-[10px] font-mono-num font-bold text-[#c2d7e3] cursor-pointer"
              >
                E
              </button>
            </div>

            <!-- 2-COLUMN SPLIT: INVENTORY & STORAGE (LEFT/TOP) | CRAFTING WORKBENCH (RIGHT/BOTTOM) -->
            <div class="relative z-10 flex-1 min-h-0 flex flex-col md:grid md:grid-cols-[44%_56%] overflow-y-auto md:overflow-hidden">
              <!-- LEFT COLUMN: INVENTORY & STORAGE -->
              <div class="shrink-0 md:shrink md:min-h-0 flex flex-col p-2.5 sm:p-3.5 border-b md:border-b-0 md:border-r border-[#1c2b35] bg-[#0b151c]">
                <div class="flex items-center justify-between gap-2 mb-1.5 sm:mb-2 shrink-0">
                  <span class="text-[11px] font-bold tracking-wider text-[#b7cbd8]">
                    物資倉儲庫存 (<span class="font-mono-num text-[#e6f3fa]">{{ totalItemUnits() }}</span> · <span class="font-mono-num">{{ ownedCategoryCount() }}/24</span>)
                  </span>
                  <div class="flex items-center gap-1">
                    <button
                      type="button"
                      [disabled]="inventory().cleanWater <= 0"
                      (click)="consume.emit('cleanWater')"
                      class="px-2 py-0.5 rounded-[3px] border border-[#3d7c94]/65 bg-[#102d3b] hover:bg-[#174154] disabled:opacity-35 text-[10px] font-semibold text-[#9be4fa] cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      喝水
                    </button>
                    <button
                      type="button"
                      [disabled]="inventory().cookedFish <= 0"
                      (click)="consume.emit('cookedFish')"
                      class="px-2 py-0.5 rounded-[3px] border border-[#966e35]/65 bg-[#291e0f] hover:bg-[#3b2a14] disabled:opacity-35 text-[10px] font-semibold text-[#f5cb87] cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      吃魚
                    </button>
                  </div>
                </div>

                <!-- 3-Column Tactical Cargo Grid (scrollable independently on both mobile & desktop!) -->
                <div class="grid grid-cols-3 gap-1.5 max-h-[192px] sm:max-h-[220px] md:max-h-none md:flex-1 md:min-h-0 overflow-y-auto pr-0.5 content-start">
                  @for (item of cargoEntries(); track item.key) {
                    <button
                      type="button"
                      (click)="onCargoTileClick(item.key, item.count)"
                      [title]="item.label + (item.consumable && item.count > 0 ? '（點擊食用／飲用）' : '')"
                      class="relative h-[68px] sm:h-[78px] md:h-auto md:aspect-[1.08] rounded-[4px] border p-1.5 flex flex-col items-center justify-center text-left"
                      [class]="item.count > 0
                        ? (item.consumable
                          ? 'bg-[#12202a] hover:bg-[#182c38] border-[#334d5c] hover:border-[#62c6e8] cursor-pointer'
                          : 'bg-[#111d26] border-[#293c49] cursor-default')
                        : 'bg-[#0c151c] border-[#192630] opacity-45 cursor-default'"
                    >
                      <!-- Multi-Tone Bespoke SVG Icon per Inventory Key -->
                      <div class="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center mb-1">
                        @switch (item.key) {
                          @case ('wood') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <polygon points="3,19 25,9 29,13 7,23" fill="#8b6343" stroke="#362214" stroke-width="1.2" />
                              <polygon points="5,23 26,14 29,18 8,27" fill="#6e4b30" stroke="#2d1c10" stroke-width="1.2" />
                              <line x1="9" y1="18" x2="23" y2="12" stroke="#b0845d" stroke-width="1" />
                            </svg>
                          }
                          @case ('rope') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <ellipse cx="16" cy="16" rx="10" ry="7.5" fill="none" stroke="#9e7f54" stroke-width="3.2" />
                              <ellipse cx="16" cy="15.5" rx="6.5" ry="4.5" fill="none" stroke="#c2a270" stroke-width="2.2" />
                              <path d="M9,19 C11,23 19,24 23,20" fill="none" stroke="#755a37" stroke-width="2" />
                            </svg>
                          }
                          @case ('plastic') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <rect x="13" y="4" width="6" height="3" rx="1" fill="#327ea8" />
                              <path d="M12,7 L20,7 L22,12 L22,26 C22,27.5 20.5,28 19,28 L13,28 C11.5,28 10,27.5 10,26 L10,12 Z" fill="#4696bf" stroke="#1c4961" stroke-width="1.2" />
                              <rect x="10.5" y="15" width="11" height="5" fill="#235c7a" />
                              <line x1="13" y1="10" x2="13" y2="25" stroke="#9ed9f5" stroke-width="1.3" stroke-linecap="round" />
                            </svg>
                          }
                          @case ('cloth') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <path d="M6,9 L24,7 L26,22 L8,25 Z" fill="#9c9484" stroke="#474238" stroke-width="1.2" />
                              <path d="M8,13 L23,11 M9,18 L24,16" stroke="#c2baa8" stroke-width="1.2" stroke-dasharray="3 2" />
                            </svg>
                          }
                          @case ('cleanWater') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <rect x="13" y="4" width="6" height="3" rx="1" fill="#7be0ff" />
                              <path d="M12,7 L20,7 L22,12 L22,26 C22,27.5 20.5,28 19,28 L13,28 C11.5,28 10,27.5 10,26 L10,12 Z" fill="#4ec0e8" stroke="#1f617a" stroke-width="1.2" />
                              <path d="M16,12 C14,15 12.5,17.2 12.5,19 A3.5,3.5 0 0 0 19.5,19 C19.5,17.2 18,15 16,12 Z" fill="#d9f7ff" />
                            </svg>
                          }
                          @case ('cookedFish') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <path d="M4,16 C8,10 16,9 22,13 L28,9 L26,16 L28,23 L22,19 C16,23 8,22 4,16 Z" fill="#d1843b" stroke="#59310f" stroke-width="1.2" />
                              <line x1="11" y1="12" x2="11" y2="20" stroke="#754114" stroke-width="1.3" />
                              <line x1="15" y1="12" x2="15" y2="20" stroke="#754114" stroke-width="1.3" />
                              <circle cx="8.5" cy="15" r="1.2" fill="#2b1605" />
                            </svg>
                          }
                          @case ('rawFish') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <path d="M4,16 C8,10 16,9 22,13 L28,9 L26,16 L28,23 L22,19 C16,23 8,22 4,16 Z" fill="#779ab0" stroke="#2f4757" stroke-width="1.2" />
                              <path d="M8,16 C12,13 17,13 21,15" fill="none" stroke="#c0d7e6" stroke-width="1.2" />
                              <circle cx="8.5" cy="15" r="1.2" fill="#17242e" />
                            </svg>
                          }
                          @case ('sharkTooth') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <path d="M11,6 L21,6 C20,14 19,21 15,27 C12,21 10,13 11,6 Z" fill="#ded7c8" stroke="#5e594f" stroke-width="1.2" />
                              <path d="M11,6 L21,6 L20,10 L11,10 Z" fill="#9c8f7a" />
                            </svg>
                          }
                          @case ('scrapSteel') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <polygon points="5,9 24,7 27,21 7,24" fill="#6f7a82" stroke="#2d3438" stroke-width="1.3" />
                              <polygon points="9,12 22,11 24,18 11,20" fill="#85929c" />
                              <circle cx="9" cy="11.5" r="1" fill="#32393d" />
                              <circle cx="22.5" cy="9.8" r="1" fill="#32393d" />
                              <circle cx="24" cy="19" r="1" fill="#32393d" />
                            </svg>
                          }
                          @case ('copperWire') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <circle cx="16" cy="16" r="10" fill="none" stroke="#b86b3a" stroke-width="3.2" />
                              <circle cx="16" cy="16" r="6.5" fill="none" stroke="#d98952" stroke-width="2" />
                              <path d="M23,21 L27,25" stroke="#d98952" stroke-width="2.2" stroke-linecap="round" />
                            </svg>
                          }
                          @case ('gear') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <circle cx="16" cy="16" r="7.5" fill="#7c8a94" stroke="#30383d" stroke-width="2.5" stroke-dasharray="3.5 2.5" />
                              <circle cx="16" cy="16" r="6" fill="#8b99a3" />
                              <circle cx="16" cy="16" r="2.6" fill="#111d26" />
                            </svg>
                          }
                          @case ('rubber') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <circle cx="16" cy="16" r="9.5" fill="#2c3136" stroke="#14171a" stroke-width="2" />
                              <circle cx="16" cy="16" r="4.5" fill="#121c24" stroke="#4f5861" stroke-width="1.3" />
                            </svg>
                          }
                          @case ('fuel') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <path d="M9,9 L15,9 L18,6 L23,6 L24,25 L8,25 Z" fill="#5e7844" stroke="#28361c" stroke-width="1.3" />
                              <rect x="17" y="5" width="4" height="3" fill="#b38936" />
                              <path d="M12,13 L20,21 M20,13 L12,21" stroke="#3d4f2b" stroke-width="1.6" />
                            </svg>
                          }
                          @case ('gunpowder') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <rect x="9" y="8" width="14" height="17" rx="2" fill="#4f5559" stroke="#222629" stroke-width="1.3" />
                              <rect x="9" y="13" width="14" height="6" fill="#a84338" />
                              <circle cx="16" cy="16" r="2" fill="#f0c76e" />
                            </svg>
                          }
                          @case ('titanium') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <polygon points="6,19 12,10 26,10 21,19" fill="#9fb5c4" stroke="#3c4f5c" stroke-width="1.2" />
                              <polygon points="6,19 21,19 21,23 6,23" fill="#6f8494" stroke="#3c4f5c" stroke-width="1.2" />
                            </svg>
                          }
                          @case ('circuitBoard') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <rect x="6" y="8" width="20" height="16" rx="1.5" fill="#235c46" stroke="#113326" stroke-width="1.2" />
                              <rect x="12" y="13" width="7" height="6" fill="#262c30" />
                              <path d="M8,11 L12,11 M19,15 L24,15 M15,19 L15,23" stroke="#e0b85c" stroke-width="1.3" />
                            </svg>
                          }
                          @case ('optics') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <circle cx="16" cy="16" r="9" fill="#2d3b45" stroke="#151e24" stroke-width="1.4" />
                              <circle cx="16" cy="16" r="6" fill="#4cbfe6" />
                              <path d="M12.5,13 A4.5,4.5 0 0 1 17,11.5" fill="none" stroke="#d9f8ff" stroke-width="1.5" stroke-linecap="round" />
                            </svg>
                          }
                          @case ('blueprintT3') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <rect x="6" y="8" width="20" height="16" rx="1.5" fill="#1e537d" stroke="#85d2ff" stroke-width="1.2" />
                              <path d="M9,18 L23,18 L21,14 L12,14 Z" fill="none" stroke="#c7ebff" stroke-width="1.1" />
                              <line x1="16" y1="10" x2="16" y2="14" stroke="#c7ebff" stroke-width="1.1" />
                            </svg>
                          }
                          @case ('bolts') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <line x1="6" y1="25" x2="23" y2="8" stroke="#99a8b3" stroke-width="2.2" />
                              <polygon points="26,5 18,8 23,13" fill="#cfdbe3" />
                              <line x1="10" y1="26" x2="26" y2="10" stroke="#7e8d96" stroke-width="1.6" />
                            </svg>
                          }
                          @case ('shells') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <rect x="8" y="12" width="4" height="12" fill="#cfa048" stroke="#5e4516" stroke-width="0.9" />
                              <polygon points="8,12 10,7 12,12" fill="#a8493b" />
                              <rect x="14" y="12" width="4" height="12" fill="#cfa048" stroke="#5e4516" stroke-width="0.9" />
                              <polygon points="14,12 16,7 18,12" fill="#a8493b" />
                              <rect x="20" y="12" width="4" height="12" fill="#cfa048" stroke="#5e4516" stroke-width="0.9" />
                              <polygon points="20,12 22,7 24,12" fill="#a8493b" />
                            </svg>
                          }
                          @case ('antigravCore') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <circle cx="16" cy="16" r="9.5" fill="#173847" stroke="#5be0ff" stroke-width="1.6" />
                              <circle cx="16" cy="16" r="4.5" fill="#8df2ff" />
                            </svg>
                          }
                          @case ('fusionCell') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <rect x="10" y="6" width="12" height="20" rx="2" fill="#2c3d47" stroke="#6ce7ff" stroke-width="1.3" />
                              <rect x="12.5" y="10" width="7" height="12" fill="#46d8f7" />
                            </svg>
                          }
                          @case ('carrierBlueprint') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <rect x="5" y="8" width="22" height="16" rx="1.5" fill="#164266" stroke="#75e3ff" stroke-width="1.3" />
                              <path d="M8,17 L24,17 L21,13 L11,13 Z" fill="none" stroke="#9cf0ff" stroke-width="1.2" />
                              <circle cx="11" cy="19.5" r="1.5" fill="#75e3ff" />
                              <circle cx="21" cy="19.5" r="1.5" fill="#75e3ff" />
                            </svg>
                          }
                          @case ('railCells') {
                            <svg viewBox="0 0 32 32" class="w-full h-full" aria-hidden="true">
                              <rect x="8" y="8" width="16" height="5" rx="1" fill="#4bd9f7" stroke="#184754" stroke-width="1" />
                              <rect x="8" y="16" width="16" height="5" rx="1" fill="#4bd9f7" stroke="#184754" stroke-width="1" />
                              <line x1="11" y1="10.5" x2="21" y2="10.5" stroke="#e0fbff" stroke-width="1.2" />
                            </svg>
                          }
                        }
                      </div>

                      <!-- Bottom Item Name + Tabular xN Count -->
                      <span class="w-full text-[9px] leading-none text-[#9eb4c2] truncate">{{ item.label }}</span>
                      <span class="absolute bottom-1 right-1.5 text-[11px] font-mono-num font-bold leading-none text-[#eef6fa]">
                        ×{{ item.count }}
                      </span>
                    </button>
                  }
                </div>
              </div>

              <!-- RIGHT COLUMN: CRAFTING WORKBENCH -->
              <div class="shrink-0 md:shrink md:min-h-0 flex flex-col p-2.5 sm:p-4 bg-[#0d171f]">
                <!-- Workbench Header + Active Recipe Title -->
                <div>
                  <div class="text-[11px] font-medium tracking-wider text-[#8fa6b5]">
                    合成工作台 — 當前配方：
                  </div>
                  <h3 class="font-display text-base sm:text-xl font-bold tracking-wide text-white leading-tight mt-0.5 truncate">
                    {{ selectedRecipe().name }}
                  </h3>
                </div>

                <!-- Recipe Switcher Strip (clean compact chips for tab recipes) -->
                <div class="flex flex-wrap items-center gap-1 mt-1.5">
                  @for (recipe of tabRecipes(); track recipe.id) {
                    <button
                      type="button"
                      (click)="selectRecipe(recipe.id)"
                      [attr.data-testid]="'recipe-chip-' + recipe.id"
                      class="px-2 py-0.5 rounded-[3px] border text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                      [class]="selectedRecipe().id === recipe.id
                        ? 'bg-[#173f4f] border-[#5cc5e6] text-white'
                        : 'bg-[#0f1c24] border-[#263844] text-[#95adb9] hover:text-white'"
                    >
                      {{ shortLabel(recipe.id) }}
                    </button>
                  }
                </div>

                <!-- Tactical Hardware / Blueprint Illustration Bay -->
                <div class="relative my-2 h-[108px] sm:h-[138px] rounded-[5px] border border-[#223440] bg-[#091218] flex items-center justify-center overflow-hidden shrink-0">
                  <!-- Subtle Blueprint Grid -->
                  <div
                    class="pointer-events-none absolute inset-0 opacity-20"
                    style="background-image: linear-gradient(to right, rgba(120,188,215,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(120,188,215,0.22) 1px, transparent 1px); background-size: 22px 22px;"
                  ></div>
                  <!-- Subtle Radial Center Backlight -->
                  <div
                    class="pointer-events-none absolute inset-0"
                    style="background: radial-gradient(circle at center, rgba(64,160,196,0.16) 0%, transparent 72%);"
                  ></div>

                  @switch (selectedIllustrationKind()) {
                    @case ('harpoon') {
                      <!-- Detailed Harpoon Launcher Schematic (echoes image_021b9b08.jpeg!) -->
                      <svg viewBox="0 0 280 120" class="relative z-10 w-[88%] h-[88%] drop-shadow-[0_6px_12px_rgba(0,0,0,0.75)]" aria-hidden="true">
                        <path d="M46,84 L82,66 L96,74 L74,98 L46,96 Z" fill="#704d31" stroke="#26190f" stroke-width="1.5" />
                        <path d="M104,72 L116,96 L104,98 L94,76 Z" fill="#5e4028" stroke="#26190f" stroke-width="1.5" />
                        <rect x="82" y="54" width="66" height="17" rx="2" fill="#4f5c63" stroke="#1b2226" stroke-width="1.5" />
                        <rect x="148" y="49" width="62" height="11" rx="2" fill="#3b454a" stroke="#181d20" stroke-width="1.5" />
                        <rect x="146" y="61" width="44" height="9" rx="1.5" fill="#7c5638" stroke="#2b1c10" stroke-width="1.2" />
                        <circle cx="152" cy="78" r="9" fill="#343d42" stroke="#161b1e" stroke-width="1.4" />
                        <circle cx="152" cy="78" r="5" fill="#9c8056" />
                        <line x1="194" y1="64" x2="178" y2="104" stroke="#465259" stroke-width="3" stroke-linecap="round" />
                        <line x1="198" y1="64" x2="214" y2="104" stroke="#465259" stroke-width="3" stroke-linecap="round" />
                        <line x1="145" y1="54.5" x2="246" y2="38" stroke="#b9c9d4" stroke-width="3" />
                        <polygon points="262,35 234,33 242,46" fill="#dce7ee" stroke="#2d3a42" stroke-width="1.2" />
                        <path d="M236,40 L226,48 M234,36 L224,33" stroke="#b9c9d4" stroke-width="2" stroke-linecap="round" />
                      </svg>
                    }
                    @case ('autocannon') {
                      <svg viewBox="0 0 280 120" class="relative z-10 w-[86%] h-[86%] drop-shadow-[0_6px_12px_rgba(0,0,0,0.75)]" aria-hidden="true">
                        <rect x="74" y="84" width="110" height="12" rx="2" fill="#364147" stroke="#151a1d" stroke-width="1.5" />
                        <path d="M90,84 L104,54 L158,54 L168,84 Z" fill="#4f5e66" stroke="#1a2124" stroke-width="1.5" />
                        <line x1="156" y1="58" x2="244" y2="40" stroke="#7d8f99" stroke-width="5" stroke-linecap="round" />
                        <line x1="156" y1="68" x2="248" y2="50" stroke="#64747d" stroke-width="5" stroke-linecap="round" />
                        <rect x="52" y="64" width="40" height="18" rx="2" fill="#9c7934" stroke="#36280f" stroke-width="1.3" />
                        <line x1="60" y1="66" x2="60" y2="80" stroke="#cfa44a" stroke-width="2" />
                        <line x1="68" y1="66" x2="68" y2="80" stroke="#cfa44a" stroke-width="2" />
                        <line x1="76" y1="66" x2="76" y2="80" stroke="#cfa44a" stroke-width="2" />
                      </svg>
                    }
                    @case ('railgun') {
                      <svg viewBox="0 0 280 120" class="relative z-10 w-[86%] h-[86%] drop-shadow-[0_6px_12px_rgba(0,0,0,0.75)]" aria-hidden="true">
                        <path d="M58,84 L82,58 L142,58 L152,84 Z" fill="#33434d" stroke="#131c21" stroke-width="1.5" />
                        <line x1="132" y1="58" x2="252" y2="42" stroke="#7994a6" stroke-width="4.5" />
                        <line x1="134" y1="70" x2="254" y2="54" stroke="#7994a6" stroke-width="4.5" />
                        <line x1="138" y1="64" x2="244" y2="49" stroke="#6ee7ff" stroke-width="2.4" />
                        <rect x="96" y="64" width="28" height="10" rx="2" fill="#46d8f7" />
                      </svg>
                    }
                    @case ('water') {
                      <svg viewBox="0 0 280 120" class="relative z-10 w-[82%] h-[84%]" aria-hidden="true">
                        <rect x="74" y="68" width="132" height="28" rx="3" fill="#455661" stroke="#1b2429" stroke-width="1.5" />
                        <polygon points="84,68 140,26 196,68" fill="rgba(120,210,240,0.28)" stroke="#72d2f0" stroke-width="1.6" />
                        <path d="M140,42 C134,50 130,55 130,59 A10,10 0 0 0 150,59 C150,55 146,50 140,42 Z" fill="#82e5ff" />
                      </svg>
                    }
                    @case ('food') {
                      <svg viewBox="0 0 280 120" class="relative z-10 w-[82%] h-[84%]" aria-hidden="true">
                        <line x1="78" y1="92" x2="202" y2="92" stroke="#66452a" stroke-width="5" stroke-linecap="round" />
                        <path d="M114,88 C116,66 130,54 140,46 C150,54 164,66 166,88 Z" fill="#d9722b" opacity="0.85" />
                        <line x1="94" y1="48" x2="186" y2="48" stroke="#99a8b3" stroke-width="2.6" />
                        <path d="M108,48 C122,30 148,28 168,40 L186,32 L180,48 L186,64 L168,56 C148,68 122,66 108,48 Z" fill="#cf8138" stroke="#522c0c" stroke-width="1.5" />
                      </svg>
                    }
                    @case ('rope') {
                      <svg viewBox="0 0 280 120" class="relative z-10 w-[82%] h-[84%]" aria-hidden="true">
                        <ellipse cx="120" cy="60" rx="44" ry="30" fill="none" stroke="#9c7c4f" stroke-width="10" />
                        <ellipse cx="120" cy="58" rx="30" ry="18" fill="none" stroke="#bfa06e" stroke-width="6" />
                        <path d="M156,64 L208,52 C222,48 228,62 216,72" fill="none" stroke="#8da0ad" stroke-width="4.5" stroke-linecap="round" />
                      </svg>
                    }
                    @case ('skycarrier') {
                      <svg viewBox="0 0 280 120" class="relative z-10 w-[90%] h-[88%]" aria-hidden="true">
                        <polygon points="36,62 244,62 224,84 58,84" fill="#3a4c57" stroke="#75e3ff" stroke-width="1.6" />
                        <rect x="44" y="54" width="188" height="8" fill="#526875" stroke="#85e8ff" stroke-width="1.1" />
                        <polygon points="154,54 198,54 192,32 162,32" fill="#465b69" stroke="#75e3ff" stroke-width="1.3" />
                        <ellipse cx="78" cy="84" rx="22" ry="8" fill="#1c4f61" stroke="#6ce7ff" stroke-width="1.6" />
                        <ellipse cx="202" cy="84" rx="22" ry="8" fill="#1c4f61" stroke="#6ce7ff" stroke-width="1.6" />
                        <line x1="176" y1="32" x2="176" y2="18" stroke="#94f0ff" stroke-width="1.4" />
                      </svg>
                    }
                    @default {
                      <svg viewBox="0 0 280 120" class="relative z-10 w-[90%] h-[88%]" aria-hidden="true">
                        <polygon points="44,68 232,68 214,90 62,90" fill="#44545e" stroke="#82d2f0" stroke-width="1.5" />
                        <rect x="64" y="58" width="146" height="10" fill="#63747d" stroke="#82d2f0" stroke-width="1" />
                        <polygon points="122,58 168,58 162,36 130,36" fill="#50626e" stroke="#82d2f0" stroke-width="1.3" />
                        <line x1="146" y1="36" x2="146" y2="20" stroke="#9fe4ff" stroke-width="1.6" />
                        <line x1="178" y1="54" x2="218" y2="42" stroke="#9ab0bd" stroke-width="3" stroke-linecap="round" />
                      </svg>
                    }
                  }

                  @if (selectedRecipe().upgradesRaftTo; as targetLv) {
                    <span class="absolute bottom-1.5 right-2 text-[10px] font-mono-num font-semibold text-[#8edcf5]">
                      TARGET LV.{{ targetLv }}
                    </span>
                  }
                </div>

                <!-- Required Materials (2-column tabular layout matching image_021b9b08.jpeg) -->
                <div class="flex-1 min-h-0 flex flex-col justify-between">
                  <div>
                    <div class="text-[11px] font-semibold text-[#b8ccd9] mb-1">所需材料：</div>
                    <div class="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                      @for (req of selectedCostList(); track req.key) {
                        <div class="flex items-center justify-between gap-2">
                          <span class="flex items-center gap-1.5 text-[#c7dae6] truncate">
                            <span
                              class="w-2 h-2 rounded-full shrink-0"
                              [class]="req.have >= req.need ? 'bg-[#63d48c]' : 'bg-[#e86b5e]'"
                            ></span>
                            <span class="truncate">{{ req.label }}</span>
                          </span>
                          <span
                            class="font-mono-num font-bold shrink-0"
                            [class]="req.have >= req.need ? 'text-[#e8f5ee]' : 'text-[#f28b7f]'"
                          >
                            {{ req.have }}/{{ req.need }}
                          </span>
                        </div>
                      }
                    </div>
                  </div>

                  <!-- Primary Action Button + Passive System Status -->
                  <div class="mt-2 pt-2 border-t border-[#1c2b35] flex flex-col items-center gap-1">
                    <button
                      type="button"
                      [disabled]="isDisabled(selectedRecipe())"
                      (click)="craft.emit(selectedRecipe().id)"
                      data-testid="craft-action-btn"
                      class="w-full sm:w-auto sm:min-w-[168px] px-5 py-1.5 rounded-[4px] border font-display text-sm font-bold tracking-wider uppercase cursor-pointer transition-[transform,background-color,border-color,box-shadow] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] enabled:hover:scale-[1.03] enabled:active:scale-[0.96] disabled:opacity-40 disabled:cursor-not-allowed"
                      [class]="isDisabled(selectedRecipe())
                        ? 'bg-[#111c24] border-[#30434f] text-[#7a92a1]'
                        : 'bg-[#163f4f] hover:bg-[#1e5469] border-[#5cc5e6] text-[#effaff] shadow-[0_0_16px_rgba(92,197,230,0.22)]'"
                    >
                      {{ buttonLabel(selectedRecipe()) }}
                    </button>

                    <div class="w-full flex items-center justify-between gap-2 text-[10px] text-[#7f98a8] px-0.5">
                      <span class="truncate">{{ selectedRecipe().description }}</span>
                      @if (progress().raftLevel >= 2) {
                        <span class="font-mono-num shrink-0 text-[#72cde8]">
                          淨水 {{ Math.round(progress().waterCollectorCharge) }}%
                          @if (progress().raftLevel >= 8) {
                            · 溫室 {{ Math.round(progress().greenhouseCharge) }}%
                          }
                        </span>
                      }
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class CraftingModal {
  readonly inventory = input.required<Inventory>();
  readonly progress = input.required<SurvivalProgress>();
  readonly exiting = input<boolean>(false);
  readonly craft = output<CraftRecipe['id']>();
  readonly consume = output<'cookedFish' | 'rawFish' | 'cleanWater'>();
  readonly closeModal = output<void>();
  readonly uiSound = output<'tab' | 'click'>();

  readonly Math = Math;
  readonly tabs = TABLET_TABS;
  readonly activeTab = signal<TabletTabId>('materials');
  readonly selectedRecipeId = signal<CraftRecipe['id'] | null>(null);

  readonly currentVesselName = computed(() => VESSEL_SPECS[this.progress().raftLevel].name);

  readonly totalItemUnits = computed(() => {
    const inv = this.inventory();
    let total = 0;
    for (const key of ALL_INVENTORY_KEYS) {
      total += Math.floor(inv[key] ?? 0);
    }
    return total;
  });

  readonly ownedCategoryCount = computed(() => {
    const inv = this.inventory();
    let count = 0;
    for (const key of ALL_INVENTORY_KEYS) {
      if ((inv[key] ?? 0) > 0) count += 1;
    }
    return count;
  });

  readonly cargoEntries = computed(() => {
    const inv = this.inventory();
    const list = ALL_INVENTORY_KEYS.map((key) => ({
      key,
      label: MATERIAL_LABELS[key],
      count: Math.floor(inv[key] ?? 0),
      consumable: key === 'cleanWater' || key === 'cookedFish' || key === 'rawFish',
    }));
    return list.sort((a, b) => {
      if (a.count > 0 && b.count === 0) return -1;
      if (a.count === 0 && b.count > 0) return 1;
      return 0;
    });
  });

  readonly tabRecipes = computed(() => {
    const tab = this.activeTab();
    const lv = this.progress().raftLevel;
    if (tab === 'ammo') {
      return CRAFT_RECIPES.filter((r) => r.category === 'ammo');
    }
    if (tab === 'vessel') {
      return CRAFT_RECIPES.filter((r) => r.category === 'vessel');
    }
    if (tab === 'survival') {
      return CRAFT_RECIPES.filter((r) => r.category === 'survival');
    }
    if (tab === 'systems') {
      return CRAFT_RECIPES.filter(
        (r) =>
          r.id === 'purify_water' ||
          r.id === 'craft_rope' ||
          (r.upgradesRaftTo !== undefined && r.upgradesRaftTo >= 5),
      );
    }
    const nextUpgrade = CRAFT_RECIPES.find((r) => r.upgradesRaftTo === lv + 1);
    const list: CraftRecipe[] = [];
    if (nextUpgrade) list.push(nextUpgrade);
    for (const r of CRAFT_RECIPES) {
      if (r.category !== 'vessel' && (!r.minVesselLevel || lv >= r.minVesselLevel)) {
        list.push(r);
      }
    }
    if (list.length === 0) {
      return CRAFT_RECIPES.filter((r) => r.category === 'survival');
    }
    return list;
  });

  readonly selectedRecipe = computed(() => {
    const list = this.tabRecipes();
    const explicit = this.selectedRecipeId();
    const found = explicit ? list.find((r) => r.id === explicit) : undefined;
    if (found) return found;
    const lv = this.progress().raftLevel;
    return list.find((r) => r.upgradesRaftTo === lv + 1) ?? list[0] ?? CRAFT_RECIPES[0];
  });

  readonly selectedCostList = computed(() => this.costList(this.selectedRecipe()));

  readonly selectedIllustrationKind = computed(() => {
    const rec = this.selectedRecipe();
    if (rec.id === 'craft_bolts') return 'harpoon';
    if (rec.id === 'craft_shells') return 'autocannon';
    if (rec.id === 'craft_rail_cells') return 'railgun';
    if (rec.id === 'purify_water') return 'water';
    if (rec.id === 'cook_fish') return 'food';
    if (rec.id === 'craft_rope') return 'rope';
    if (rec.upgradesRaftTo && rec.upgradesRaftTo >= 9) return 'skycarrier';
    return 'vessel';
  });

  onWindowKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (e.code === 'KeyQ') {
      e.preventDefault();
      e.stopPropagation();
      this.stepTab(-1);
    } else if (e.code === 'KeyE') {
      e.preventDefault();
      e.stopPropagation();
      this.stepTab(1);
    }
  }

  selectTab(id: TabletTabId): void {
    if (this.activeTab() !== id) {
      this.uiSound.emit('tab');
    }
    this.activeTab.set(id);
    this.selectedRecipeId.set(null);
  }

  selectRecipe(id: CraftRecipe['id']): void {
    if (this.selectedRecipe().id !== id) {
      this.uiSound.emit('click');
    }
    this.selectedRecipeId.set(id);
  }

  stepTab(delta: number): void {
    const idx = TABLET_TABS.findIndex((t) => t.id === this.activeTab());
    const nextIdx = (idx + delta + TABLET_TABS.length) % TABLET_TABS.length;
    this.selectTab(TABLET_TABS[nextIdx].id);
  }

  shortLabel(id: CraftRecipe['id']): string {
    return SHORT_RECIPE_LABELS[id];
  }

  onCargoTileClick(key: keyof Inventory, count: number): void {
    if (count <= 0) return;
    if (key === 'cleanWater' || key === 'cookedFish' || key === 'rawFish') {
      this.consume.emit(key);
    }
  }

  costList(recipe: CraftRecipe): { key: string; label: string; have: number; need: number }[] {
    const inv = this.inventory();
    const eff = getEffectiveRecipeCost(recipe, this.progress().raftLevel);
    return (Object.keys(eff) as (keyof Inventory)[]).map((key) => ({
      key,
      label: MATERIAL_LABELS[key],
      have: Math.floor(inv[key] ?? 0),
      need: eff[key] ?? 0,
    }));
  }

  isDisabled(recipe: CraftRecipe): boolean {
    const lv = this.progress().raftLevel;
    if (recipe.upgradesRaftTo) {
      if (lv >= recipe.upgradesRaftTo) return true;
      if (recipe.upgradesRaftTo > lv + 1) return true;
    }
    if (recipe.minVesselLevel && lv < recipe.minVesselLevel) {
      return true;
    }
    const eff = getEffectiveRecipeCost(recipe, lv);
    return !canAffordCost(this.inventory(), eff);
  }

  buttonLabel(recipe: CraftRecipe): string {
    const lv = this.progress().raftLevel;
    if (recipe.upgradesRaftTo) {
      if (lv >= recipe.upgradesRaftTo) return '已完成進化';
      if (recipe.upgradesRaftTo > lv + 1) return `需先達 Lv.${recipe.upgradesRaftTo - 1}`;
      return `立即進化 LV.${recipe.upgradesRaftTo}`;
    }
    if (recipe.minVesselLevel && lv < recipe.minVesselLevel) {
      return `需達 LV.${recipe.minVesselLevel} 解鎖`;
    }
    return '立即製作';
  }
}
