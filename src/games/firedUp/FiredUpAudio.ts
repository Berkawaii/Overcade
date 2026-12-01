import { AVAILABLE_FIREDUP_SFX } from 'virtual:firedup-audio';
import { SoundFX } from '../../lib/soundEffects';
import type { CombatVehicleSpec } from './firedUpTypes';

export type FiredUpChassisType = CombatVehicleSpec['chassisType'];

export type FiredUpSfxName =
  | 'chaingun'
  | 'orbital_laser'
  | 'hydra_launch'
  | 'seeker_launch'
  | 'sabot_cannon'
  | 'mortar_launch'
  | 'emp_blast'
  | 'engine_light'
  | 'engine_heavy'
  | 'ram_impact'
  | 'hit_metal'
  | 'explosion'
  | 'missile_explosion'
  | 'pickup_weapon'
  | 'pickup_repair'
  | 'lock_on';

interface PlaySfxOptions {
  volume?: number;
  pitchMin?: number;
  pitchMax?: number;
  cooldownMs?: number;
  fallback?: () => void;
}

class FiredUpAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private rawBuffers = new Map<string, ArrayBuffer>();
  private decodedBuffers = new Map<string, AudioBuffer>();
  private loadingKeys = new Set<string>();
  private decodingKeys = new Set<string>();
  private lastPlayedAt = new Map<string, number>();

  private engineSource: AudioBufferSourceNode | null = null;
  private engineGain: GainNode | null = null;
  private activeEngineKey: 'engine_light' | 'engine_heavy' | null = null;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopEngineLoop();
    }
  }

  private getCtx(allowCreate = true): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx && allowCreate) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private decodeKeyWithContext(key: string, ac: AudioContext): void {
    if (this.decodedBuffers.has(key) || this.decodingKeys.has(key)) return;
    const raw = this.rawBuffers.get(key);
    if (!raw) return;

    this.decodingKeys.add(key);
    // Copy slice so decodeAudioData never detaches cached raw buffer if retried
    ac.decodeAudioData(raw.slice(0))
      .then((decoded) => {
        this.decodedBuffers.set(key, decoded);
      })
      .catch(() => {})
      .finally(() => {
        this.decodingKeys.delete(key);
      });
  }

  private ensureLoaded(key: string): void {
    const url = AVAILABLE_FIREDUP_SFX[key];
    if (!url) return;

    if (this.rawBuffers.has(key)) {
      const ac = this.getCtx(false);
      if (ac) this.decodeKeyWithContext(key, ac);
      return;
    }

    if (this.loadingKeys.has(key)) return;
    this.loadingKeys.add(key);
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        this.rawBuffers.set(key, buf);
        const ac = this.getCtx(false);
        if (ac) {
          this.decodeKeyWithContext(key, ac);
        }
      })
      .catch(() => {})
      .finally(() => {
        this.loadingKeys.delete(key);
      });
  }

  /** Pre-fetch all Fired Up ElevenLabs SFX files so combat playback has zero network latency. */
  public preload(): void {
    for (const key of Object.keys(AVAILABLE_FIREDUP_SFX)) {
      this.ensureLoaded(key);
    }
  }

  private playSfx(key: FiredUpSfxName, opts: PlaySfxOptions = {}): void {
    if (this.muted) return;

    const now = performance.now();
    const cooldownMs = opts.cooldownMs ?? 0;
    if (cooldownMs > 0) {
      const prev = this.lastPlayedAt.get(key) ?? 0;
      if (now - prev < cooldownMs) return;
      this.lastPlayedAt.set(key, now);
    }

    const ac = this.getCtx(true);
    if (!ac) return;

    this.ensureLoaded(key);
    const buffer = this.decodedBuffers.get(key);
    if (!buffer) {
      this.decodeKeyWithContext(key, ac);
      opts.fallback?.();
      return;
    }

    const src = ac.createBufferSource();
    src.buffer = buffer;
    const pMin = opts.pitchMin ?? 1.0;
    const pMax = opts.pitchMax ?? 1.0;
    src.playbackRate.value = pMin + Math.random() * (pMax - pMin);

    const gain = ac.createGain();
    gain.gain.value = opts.volume ?? 0.5;
    src.connect(gain);
    gain.connect(ac.destination);
    src.start(0);
  }

  public playChaingun(): void {
    this.playSfx('chaingun', {
      volume: 0.36,
      pitchMin: 0.93,
      pitchMax: 1.07,
      cooldownMs: 75,
      fallback: () => SoundFX.playAutocannon(),
    });
  }

  public playOrbitalLaser(): void {
    this.playSfx('orbital_laser', {
      volume: 0.62,
      pitchMin: 0.97,
      pitchMax: 1.03,
      cooldownMs: 180,
      fallback: () => SoundFX.playBargeBlast(),
    });
  }

  public playHydraLaunch(): void {
    this.playSfx('hydra_launch', {
      volume: 0.58,
      pitchMin: 0.95,
      pitchMax: 1.05,
      cooldownMs: 140,
      fallback: () => SoundFX.playRocketLaunch(),
    });
  }

  public playSeekerLaunch(): void {
    this.playSfx('seeker_launch', {
      volume: 0.54,
      pitchMin: 0.95,
      pitchMax: 1.06,
      cooldownMs: 120,
      fallback: () => SoundFX.playRocketLaunch(),
    });
  }

  public playSabotCannon(): void {
    this.playSfx('sabot_cannon', {
      volume: 0.66,
      pitchMin: 0.95,
      pitchMax: 1.04,
      cooldownMs: 160,
      fallback: () => SoundFX.playHeavySlam(),
    });
  }

  public playMortarLaunch(): void {
    this.playSfx('mortar_launch', {
      volume: 0.58,
      pitchMin: 0.94,
      pitchMax: 1.04,
      cooldownMs: 150,
      fallback: () => SoundFX.playRocketLaunch(),
    });
  }

  public playDumbRocket(): void {
    this.playSfx('seeker_launch', {
      volume: 0.54,
      pitchMin: 0.80,
      pitchMax: 0.88,
      cooldownMs: 130,
      fallback: () => SoundFX.playRocketLaunch(),
    });
  }

  public playEmpBlast(): void {
    this.playSfx('emp_blast', {
      volume: 0.64,
      pitchMin: 0.96,
      pitchMax: 1.04,
      cooldownMs: 200,
      fallback: () => SoundFX.playEmpShockwave(),
    });
  }

  public playExplosion(scale = 1): void {
    this.playSfx('explosion', {
      volume: Math.max(0.2, Math.min(0.82, 0.55 * scale)),
      pitchMin: 0.88,
      pitchMax: 1.05,
      cooldownMs: 120,
      fallback: () => SoundFX.playExplosion(),
    });
  }

  public playMissileExplosion(volumeScale = 1): void {
    this.playSfx('missile_explosion', {
      volume: Math.max(0.14, Math.min(0.65, 0.52 * volumeScale)),
      pitchMin: 0.90,
      pitchMax: 1.10,
      cooldownMs: 90,
      fallback: () => SoundFX.playExplosion(),
    });
  }

  public playRamImpact(): void {
    this.playSfx('ram_impact', {
      volume: 0.55,
      pitchMin: 0.90,
      pitchMax: 1.08,
      cooldownMs: 220,
    });
  }

  public playHitMetal(volumeScale = 1): void {
    this.playSfx('hit_metal', {
      volume: Math.max(0.14, Math.min(0.45, 0.34 * volumeScale)),
      pitchMin: 0.90,
      pitchMax: 1.14,
      cooldownMs: 95,
    });
  }

  public playPickupWeapon(): void {
    this.playSfx('pickup_weapon', {
      volume: 0.52,
      pitchMin: 0.97,
      pitchMax: 1.03,
      cooldownMs: 120,
      fallback: () => SoundFX.playPowerupPickup(),
    });
  }

  public playPickupRepair(): void {
    this.playSfx('pickup_repair', {
      volume: 0.54,
      pitchMin: 0.97,
      pitchMax: 1.03,
      cooldownMs: 120,
      fallback: () => SoundFX.playHeal(),
    });
  }

  public playLockOn(): void {
    this.playSfx('lock_on', {
      volume: 0.34,
      pitchMin: 0.98,
      pitchMax: 1.03,
      cooldownMs: 450,
    });
  }

  /**
   * Drives a continuous speed-modulated engine loop for the primary human vehicle.
   * Safe to call each frame; stops cleanly when inactive, muted, or eliminated.
   */
  public updateEngineLoop(
    chassisType: FiredUpChassisType,
    speedRatio: number,
    active: boolean
  ): void {
    if (!active || this.muted) {
      this.stopEngineLoop();
      return;
    }

    const ac = this.getCtx(true);
    if (!ac) return;

    const targetKey: 'engine_light' | 'engine_heavy' =
      chassisType === 'apc' || chassisType === 'tank' ? 'engine_heavy' : 'engine_light';

    this.ensureLoaded(targetKey);
    const buffer = this.decodedBuffers.get(targetKey);
    if (!buffer) {
      this.decodeKeyWithContext(targetKey, ac);
      return;
    }

    if (this.activeEngineKey !== targetKey || !this.engineSource || !this.engineGain) {
      this.stopEngineLoop();
      const src = ac.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.001, ac.currentTime);
      src.connect(gain);
      gain.connect(ac.destination);
      src.start(0);

      this.engineSource = src;
      this.engineGain = gain;
      this.activeEngineKey = targetKey;
    }

    const s = Math.max(0, Math.min(1.25, speedRatio));
    const isHeavy = targetKey === 'engine_heavy';
    const targetRate = isHeavy ? 0.76 + s * 0.48 : 0.78 + s * 0.62;
    const targetVol = isHeavy ? 0.095 + s * 0.16 : 0.075 + s * 0.14;
    const now = ac.currentTime;

    this.engineSource.playbackRate.setTargetAtTime(targetRate, now, 0.08);
    this.engineGain.gain.setTargetAtTime(targetVol, now, 0.08);
  }

  /** Immediately tears down any active looping engine source node. */
  public stopEngineLoop(): void {
    if (this.engineGain && this.ctx) {
      try {
        this.engineGain.gain.setValueAtTime(0, this.ctx.currentTime);
        this.engineGain.disconnect();
      } catch {
        // Ignore teardown race when AudioContext is closed
      }
    }
    if (this.engineSource) {
      try {
        this.engineSource.stop();
        this.engineSource.disconnect();
      } catch {
        // Ignore already-stopped source nodes
      }
    }
    this.engineSource = null;
    this.engineGain = null;
    this.activeEngineKey = null;
  }
}

export const FiredUpAudio = new FiredUpAudioEngine();
