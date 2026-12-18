import { clamp } from '../math';

export type SoundAssetId =
  | 'ocean_surf'
  | 'rain_storm'
  | 'engine_diesel'
  | 'thruster_loop'
  | 'water_splash'
  | 'thunder_crack'
  | 'tsunami_horn'
  | 'leviathan_roar'
  | 'wood_creak'
  | 'hook_cast'
  | 'spear_thrust'
  | 'hammer_repair'
  | 'barnacle_scrape'
  | 'shark_hit'
  | 'shark_bite'
  | 'shark_growl'
  | 'octopus_slam'
  | 'serpent_hiss'
  | 'heartbeat'
  | 'crossbow_fire'
  | 'harpoon_fire'
  | 'autocannon_fire'
  | 'railgun_fire'
  | 'turret_burst'
  | 'shield_hit'
  | 'cloud_breakthrough'
  | 'sonar_ping'
  | 'pickup'
  | 'consume_water'
  | 'consume_food'
  | 'loot_ruin'
  | 'upgrade_fanfare'
  | 'ui_click'
  | 'ui_tab'
  | 'ui_open'
  | 'ui_close';

/**
 * Complete manifest of bundled CC0 / Public Domain recorded MP3 audio assets
 * served locally from `/assets/audio/*.mp3` (zero oscillators or procedural synthesis).
 */
export const AUDIO_ASSET_URLS: Record<SoundAssetId, string> = {
  ocean_surf: '/assets/audio/ocean_surf.mp3',
  rain_storm: '/assets/audio/rain_storm.mp3',
  engine_diesel: '/assets/audio/engine_diesel.mp3',
  thruster_loop: '/assets/audio/thruster_loop.mp3',
  water_splash: '/assets/audio/water_splash.mp3',
  thunder_crack: '/assets/audio/thunder_crack.mp3',
  tsunami_horn: '/assets/audio/tsunami_horn.mp3',
  leviathan_roar: '/assets/audio/leviathan_roar.mp3',
  wood_creak: '/assets/audio/wood_creak.mp3',
  hook_cast: '/assets/audio/hook_cast.mp3',
  spear_thrust: '/assets/audio/spear_thrust.mp3',
  hammer_repair: '/assets/audio/hammer_repair.mp3',
  barnacle_scrape: '/assets/audio/barnacle_scrape.mp3',
  shark_hit: '/assets/audio/shark_hit.mp3',
  shark_bite: '/assets/audio/shark_bite.mp3',
  shark_growl: '/assets/audio/shark_growl.mp3',
  octopus_slam: '/assets/audio/octopus_slam.mp3',
  serpent_hiss: '/assets/audio/serpent_hiss.mp3',
  heartbeat: '/assets/audio/heartbeat.mp3',
  crossbow_fire: '/assets/audio/crossbow_fire.mp3',
  harpoon_fire: '/assets/audio/harpoon_fire.mp3',
  autocannon_fire: '/assets/audio/autocannon_fire.mp3',
  railgun_fire: '/assets/audio/railgun_fire.mp3',
  turret_burst: '/assets/audio/turret_burst.mp3',
  shield_hit: '/assets/audio/shield_hit.mp3',
  cloud_breakthrough: '/assets/audio/cloud_breakthrough.mp3',
  sonar_ping: '/assets/audio/sonar_ping.mp3',
  pickup: '/assets/audio/pickup.mp3',
  consume_water: '/assets/audio/consume_water.mp3',
  consume_food: '/assets/audio/consume_food.mp3',
  loot_ruin: '/assets/audio/loot_ruin.mp3',
  upgrade_fanfare: '/assets/audio/upgrade_fanfare.mp3',
  ui_click: '/assets/audio/ui_click.mp3',
  ui_tab: '/assets/audio/ui_tab.mp3',
  ui_open: '/assets/audio/ui_open.mp3',
  ui_close: '/assets/audio/ui_close.mp3',
};

const PRIORITY_ASSETS: readonly SoundAssetId[] = [
  'ocean_surf',
  'rain_storm',
  'water_splash',
  'hook_cast',
  'pickup',
  'wood_creak',
  'ui_open',
  'ui_close',
  'ui_tab',
  'ui_click',
];

interface LoopingTrack {
  source: AudioBufferSourceNode | null;
  gain: GainNode;
  filter?: BiquadFilterNode;
  started: boolean;
}

export class OceanSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private readonly buffers = new Map<SoundAssetId, AudioBuffer>();
  private readonly loading = new Set<SoundAssetId>();

  private oceanTrack: LoopingTrack | null = null;
  private rainTrack: LoopingTrack | null = null;
  private engineTrack: LoopingTrack | null = null;
  private thrusterTrack: LoopingTrack | null = null;

  private muted = false;
  private paused = false;
  private unlocked = false;
  private disposed = false;

  private lastCreakTime = 0;
  private lastHeartbeatTime = 0;
  private lastSonarTime = 0;

  unlock(): void {
    if (this.disposed) return;
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted || this.paused ? 0 : 0.78;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Setup gain/filter buses for the 4 real-recording ambient loop beds
      const oceanFilter = ctx.createBiquadFilter();
      oceanFilter.type = 'lowpass';
      oceanFilter.frequency.value = 1800;
      const oceanGain = ctx.createGain();
      oceanGain.gain.value = 0.0;
      oceanFilter.connect(oceanGain);
      oceanGain.connect(master);
      this.oceanTrack = { source: null, gain: oceanGain, filter: oceanFilter, started: false };

      const rainGain = ctx.createGain();
      rainGain.gain.value = 0.0;
      rainGain.connect(master);
      this.rainTrack = { source: null, gain: rainGain, started: false };

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;
      engineGain.connect(master);
      this.engineTrack = { source: null, gain: engineGain, started: false };

      const thrusterGain = ctx.createGain();
      thrusterGain.gain.value = 0.0;
      thrusterGain.connect(master);
      this.thrusterTrack = { source: null, gain: thrusterGain, started: false };

      this.unlocked = true;
      void this.preloadAllAssets();
    } catch {
      // Ignore Web Audio initialization failures in headless environments
    }
  }

  private async preloadAllAssets(): Promise<void> {
    // Load priority maritime ambience & core UI/salvage samples first
    await Promise.all(PRIORITY_ASSETS.map((id) => this.loadBuffer(id)));
    if (this.disposed) return;

    // Load remaining combat, monster, vessel & disaster samples in background
    const allIds = Object.keys(AUDIO_ASSET_URLS) as SoundAssetId[];
    const rest = allIds.filter((id) => !PRIORITY_ASSETS.includes(id));
    await Promise.all(rest.map((id) => this.loadBuffer(id)));
  }

  private async loadBuffer(id: SoundAssetId): Promise<AudioBuffer | null> {
    if (this.disposed || !this.ctx) return null;
    const existing = this.buffers.get(id);
    if (existing) return existing;
    if (this.loading.has(id)) return null;
    this.loading.add(id);

    try {
      const resp = await fetch(AUDIO_ASSET_URLS[id]);
      if (!resp.ok) return null;
      const arrayBuf = await resp.arrayBuffer();
      if (this.disposed || !this.ctx) return null;
      const decoded = await this.ctx.decodeAudioData(arrayBuf.slice(0));
      if (this.disposed) return null;
      this.buffers.set(id, decoded);

      if (id === 'ocean_surf') this.startLoopTrack(this.oceanTrack, decoded, 0.24);
      if (id === 'rain_storm') this.startLoopTrack(this.rainTrack, decoded, 0.0);
      if (id === 'engine_diesel') this.startLoopTrack(this.engineTrack, decoded, 0.0);
      if (id === 'thruster_loop') this.startLoopTrack(this.thrusterTrack, decoded, 0.0);

      return decoded;
    } catch {
      return null;
    } finally {
      this.loading.delete(id);
    }
  }

  private startLoopTrack(
    track: LoopingTrack | null,
    buffer: AudioBuffer,
    initialGain: number,
  ): void {
    if (!this.ctx || !track || track.started || this.disposed) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      if (track.filter) {
        src.connect(track.filter);
      } else {
        src.connect(track.gain);
      }
      src.start();
      track.source = src;
      track.started = true;
      if (initialGain > 0) {
        track.gain.gain.setTargetAtTime(initialGain, this.ctx.currentTime, 0.35);
      }
    } catch {
      // Ignore if AudioContext closed during teardown
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.applyMasterGain();
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted || this.paused ? 0 : 0.78;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
  }

  private playSample(
    id: SoundAssetId,
    volume = 0.5,
    pan = 0,
    rate = 1.0,
    rateJitter = 0.05,
    delaySec = 0,
  ): void {
    if (!this.ctx || !this.masterGain || this.muted || this.paused || this.disposed) {
      return;
    }
    const buffer = this.buffers.get(id);
    if (!buffer) {
      void this.loadBuffer(id);
      return;
    }

    try {
      const now = this.ctx.currentTime + delaySec;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      const jitter = rateJitter > 0 ? 1 + (Math.random() * 2 - 1) * rateJitter : 1;
      src.playbackRate.setValueAtTime(clamp(rate * jitter, 0.45, 2.2), now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(clamp(volume, 0, 1.4), now);
      src.connect(gain);

      if (typeof this.ctx.createStereoPanner === 'function') {
        const panner = this.ctx.createStereoPanner();
        panner.pan.setValueAtTime(clamp(pan, -1, 1), now);
        gain.connect(panner);
        panner.connect(this.masterGain);
      } else {
        gain.connect(this.masterGain);
      }

      src.start(now);
    } catch {
      // Ignore playback race errors
    }
  }

  updateAmbient(
    time: number,
    stormIntensity: number,
    waveSlopeSpeed: number,
    lowHpHeartbeat: boolean,
    enginePower = 0,
    sonarActive = false,
  ): void {
    if (!this.ctx || this.muted || this.paused || this.disposed) return;
    const now = this.ctx.currentTime;

    // Modulate real ocean waves loop volume & warmth with wave swell & storm intensity
    if (this.oceanTrack && this.oceanTrack.started) {
      const swell = 0.5 + 0.5 * Math.sin(time * 0.55);
      const targetOcean = 0.20 + swell * 0.09 + stormIntensity * 0.24;
      this.oceanTrack.gain.gain.setTargetAtTime(targetOcean, now, 0.18);
      if (this.oceanTrack.filter) {
        const targetFreq = 1400 + swell * 550 + stormIntensity * 2600;
        this.oceanTrack.filter.frequency.setTargetAtTime(targetFreq, now, 0.2);
      }
    }

    // Fade in real recorded rain storm bed during squalls & thunderstorms
    if (this.rainTrack && this.rainTrack.started) {
      const targetRain = stormIntensity > 0.22 ? (stormIntensity - 0.22) * 0.44 : 0;
      this.rainTrack.gain.gain.setTargetAtTime(targetRain, now, 0.22);
    }

    // Modulate real 6.2L diesel engine sample RPM pitch & volume with active throttle
    if (this.engineTrack && this.engineTrack.started && this.engineTrack.source) {
      const p = clamp(enginePower, 0, 1);
      this.engineTrack.gain.gain.setTargetAtTime(p > 0.02 ? 0.10 + p * 0.22 : 0, now, 0.15);
      this.engineTrack.source.playbackRate.setTargetAtTime(0.84 + p * 0.52, now, 0.14);
    }

    // Real wooden boat plank creak when raft rolls sharply on waves
    if (waveSlopeSpeed > 0.18 && now - this.lastCreakTime > 3.8) {
      this.lastCreakTime = now;
      this.playSample('wood_creak', 0.26, (Math.random() - 0.5) * 0.75, 0.96, 0.08);
    }

    // Real muffled double-thump heartbeat when HP < 30%
    if (lowHpHeartbeat && now - this.lastHeartbeatTime > 1.15) {
      this.lastHeartbeatTime = now;
      this.playSample('heartbeat', 0.48, 0, 0.85, 0.03, 0);
      this.playSample('heartbeat', 0.34, 0, 0.78, 0.03, 0.22);
    }

    // Real resonant sonar ping on Lv.5+ radar contacts
    if (sonarActive && now - this.lastSonarTime > 4.4) {
      this.lastSonarTime = now;
      this.playSonarPing();
    }
  }

  updateThrusterAudio(altitude: number, verticalSpeed: number, maxAltitude: number): void {
    if (!this.ctx || !this.thrusterTrack || !this.thrusterTrack.started || !this.thrusterTrack.source) {
      return;
    }
    const now = this.ctx.currentTime;
    if (maxAltitude <= 0 || (altitude < 0.4 && Math.abs(verticalSpeed) < 0.5)) {
      this.thrusterTrack.gain.gain.setTargetAtTime(0.0, now, 0.16);
      return;
    }
    const climbSurge = clamp(Math.abs(verticalSpeed) / 22, 0, 1);
    const hoverNorm = clamp(altitude / Math.max(1, maxAltitude), 0, 1);
    const gain = this.muted || this.paused ? 0 : 0.12 + hoverNorm * 0.12 + climbSurge * 0.22;
    this.thrusterTrack.gain.gain.setTargetAtTime(gain, now, 0.12);
    this.thrusterTrack.source.playbackRate.setTargetAtTime(0.88 + hoverNorm * 0.22 + climbSurge * 0.34, now, 0.1);
  }

  playHookCast(charge: number): void {
    this.playSample('hook_cast', 0.48 + charge * 0.22, 0.18, 0.92 + charge * 0.24, 0.06);
  }

  playSplash(weight = 0.7, pan = 0): void {
    const w = clamp(weight, 0.35, 1.35);
    this.playSample('water_splash', 0.42 * w, pan, 1.12 - w * 0.18, 0.08);
  }

  playPickup(): void {
    this.playSample('pickup', 0.42, 0, 1.0, 0.06);
  }

  playSpearThrust(): void {
    this.playSample('spear_thrust', 0.46, 0.22, 1.0, 0.07);
  }

  playSharkHit(killed: boolean, pan = 0): void {
    this.playSample('shark_hit', killed ? 0.68 : 0.54, pan, killed ? 0.88 : 1.02, 0.06);
    this.playSplash(killed ? 1.2 : 0.75, pan);
  }

  playSharkGrowl(pan = 0): void {
    this.playSample('shark_growl', 0.62, pan, 0.86, 0.07);
  }

  playSharkBite(pan = 0): void {
    this.playSample('shark_bite', 0.72, pan, 0.92, 0.06);
  }

  playHammerRepair(): void {
    this.playSample('hammer_repair', 0.56, 0.15, 1.0, 0.07);
  }

  playThunder(): void {
    this.playSample('thunder_crack', 0.78, (Math.random() - 0.5) * 0.85, 0.95, 0.07);
  }

  playConsume(kind: 'water' | 'food'): void {
    this.playSample(kind === 'water' ? 'consume_water' : 'consume_food', 0.52, 0, 1.0, 0.05);
  }

  playUpgradeFanfare(): void {
    this.playSample('upgrade_fanfare', 0.64, 0, 1.0, 0.02);
  }

  playCrossbowFire(): void {
    this.playSample('crossbow_fire', 0.54, 0.12, 1.08, 0.06);
  }

  playHarpoonFire(): void {
    this.playSample('harpoon_fire', 0.66, 0.08, 0.94, 0.05);
  }

  playAutocannonFire(): void {
    this.playSample('autocannon_fire', 0.52, (Math.random() - 0.5) * 0.2, 1.08, 0.07);
  }

  playSonarPing(): void {
    this.playSample('sonar_ping', 0.26, 0, 1.35, 0.02);
  }

  playSerpentHiss(pan = 0): void {
    this.playSample('serpent_hiss', 0.58, pan, 1.02, 0.08);
  }

  playBarnacleScrape(): void {
    this.playSample('barnacle_scrape', 0.48, 0.12, 1.05, 0.07);
  }

  playOctopusSlam(pan = 0): void {
    this.playSample('octopus_slam', 0.74, pan, 0.92, 0.05);
    this.playSplash(1.25, pan);
  }

  playLootRuin(): void {
    this.playSample('loot_ruin', 0.56, 0, 1.0, 0.03);
  }

  playCloudBreakthrough(): void {
    this.playSample('cloud_breakthrough', 0.68, 0, 0.92, 0.04);
  }

  playRailgunFire(): void {
    this.playSample('railgun_fire', 0.68, 0, 0.94, 0.04);
  }

  playTurretBurst(pan = 0): void {
    this.playSample('turret_burst', 0.36, pan, 1.12, 0.07);
  }

  playShieldHit(): void {
    this.playSample('shield_hit', 0.54, 0, 1.04, 0.06);
  }

  playTsunamiHorn(): void {
    this.playSample('tsunami_horn', 0.78, 0, 0.96, 0.02);
  }

  playLeviathanRoar(pan = 0): void {
    this.playSample('leviathan_roar', 0.82, pan, 0.92, 0.04);
  }

  playUiClick(): void {
    this.playSample('ui_click', 0.36, 0, 1.0, 0.04);
  }

  playUiTab(): void {
    this.playSample('ui_tab', 0.38, 0, 1.0, 0.03);
  }

  playUiOpen(): void {
    this.playSample('ui_open', 0.42, 0, 1.0, 0.02);
  }

  playUiClose(): void {
    this.playSample('ui_close', 0.40, 0, 1.0, 0.02);
  }

  dispose(): void {
    this.disposed = true;
    for (const track of [this.oceanTrack, this.rainTrack, this.engineTrack, this.thrusterTrack]) {
      if (track?.source) {
        try {
          track.source.stop();
        } catch {
          // ignore
        }
      }
    }
    this.oceanTrack = null;
    this.rainTrack = null;
    this.engineTrack = null;
    this.thrusterTrack = null;
    this.buffers.clear();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.unlocked = false;
  }
}
