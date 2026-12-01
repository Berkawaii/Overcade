import {
  AVAILABLE_WYRMKEBAB_SFX,
  AVAILABLE_WYRMKEBAB_TRACKS,
} from 'virtual:wyrmkebab-audio';

export type WyrmSfxName =
  | 'pickup'
  | 'drop'
  | 'chop'
  | 'shave'
  | 'cook_done'
  | 'serve_good'
  | 'order_fail'
  | 'dash'
  | 'throw'
  | 'portal'
  | 'wash'
  | 'churn'
  | 'fire_alarm'
  | 'frost'
  | 'dragon_wake'
  | 'dragon_roar'
  | 'goblin_bonk'
  | 'countdown'
  | 'countdown_go'
  | 'victory';

const PENTATONIC_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

class WyrmKebabAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private bgmAudio: HTMLAudioElement | null = null;
  private bgmStep = 0;
  private bgmTimer: number | null = null;
  private lastSfxTime = new Map<string, number>();
  private decodedBuffers = new Map<WyrmSfxName, AudioBuffer>();
  private decodingInFlight = new Set<WyrmSfxName>();

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.bgmAudio) {
      this.bgmAudio.muted = muted;
    }
    if (muted) {
      this.stopSynthBgm();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private getCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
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

  private ensureDecoded(name: WyrmSfxName): void {
    const fileUrl = AVAILABLE_WYRMKEBAB_SFX[name];
    const ac = this.getCtx();
    if (!fileUrl || !ac || this.decodedBuffers.has(name) || this.decodingInFlight.has(name)) {
      return;
    }
    this.decodingInFlight.add(name);
    fetch(fileUrl)
      .then((res) => res.arrayBuffer())
      .then((buf) => ac.decodeAudioData(buf))
      .then((decoded) => {
        this.decodedBuffers.set(name, decoded);
      })
      .catch(() => {})
      .finally(() => {
        this.decodingInFlight.delete(name);
      });
  }

  private playBufferWithRate(name: WyrmSfxName, playbackRate = 1.0, volume = 0.56): boolean {
    const ac = this.getCtx();
    if (!ac) return false;
    this.ensureDecoded(name);
    const buffer = this.decodedBuffers.get(name);
    if (!buffer) return false;
    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = playbackRate;
    const gain = ac.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(ac.destination);
    src.start(0);
    return true;
  }

  public startBgm(theme: 'tavern' | 'duel' | 'rush' = 'tavern'): void {
    if (this.muted) return;
    const trackUrl =
      AVAILABLE_WYRMKEBAB_TRACKS[theme] ||
      AVAILABLE_WYRMKEBAB_TRACKS.tavern ||
      Object.values(AVAILABLE_WYRMKEBAB_TRACKS)[0] ||
      null;

    if (trackUrl) {
      this.stopBgm();
      const audio = new Audio(trackUrl);
      audio.loop = true;
      audio.volume = 0.25;
      audio.muted = this.muted;
      audio.play().catch(() => {});
      this.bgmAudio = audio;
      return;
    }

    if (this.bgmTimer !== null) return;
    const melodyHz =
      theme === 'duel'
        ? [293.66, 369.99, 392.0, 440.0, 466.16, 440.0, 392.0, 369.99]
        : [293.66, 311.13, 369.99, 392.0, 369.99, 311.13, 293.66, 220.0];
    const bassHz = [146.83, 146.83, 196.0, 146.83, 155.56, 146.83, 130.81, 146.83];

    this.bgmTimer = window.setInterval(() => {
      if (this.muted) return;
      const ac = this.getCtx();
      if (!ac) return;
      const step = this.bgmStep++ % melodyHz.length;
      const now = ac.currentTime;

      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(melodyHz[step], now);
      gain.gain.setValueAtTime(0.032, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.2);

      if (step % 2 === 0) {
        const bass = ac.createOscillator();
        const bGain = ac.createGain();
        bass.type = 'sine';
        bass.frequency.setValueAtTime(bassHz[step], now);
        bGain.gain.setValueAtTime(0.04, now);
        bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        bass.connect(bGain);
        bGain.connect(ac.destination);
        bass.start(now);
        bass.stop(now + 0.25);
      }
    }, 240);
  }

  private stopSynthBgm(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  public stopBgm(): void {
    if (this.bgmAudio) {
      this.bgmAudio.pause();
      this.bgmAudio = null;
    }
    this.stopSynthBgm();
  }

  private synthTone(
    freq: number,
    endFreq: number,
    dur: number,
    type: OscillatorType = 'triangle',
    vol = 0.08,
    delay = 0
  ): void {
    const ac = this.getCtx();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + delay);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + delay + dur);
    g.gain.setValueAtTime(vol, now + delay);
    g.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now + delay);
    osc.stop(now + delay + dur + 0.01);
  }

  /**
   * Hypercasual rhythmic climbing chop/shave/wash/churn/poke feedback with rising pitch & bouncy pop!
   */
  public playHyperWorkTick(
    action: 'chop' | 'shave' | 'wash' | 'churn' | 'poke',
    progress01: number
  ): void {
    if (this.muted) return;
    const clamped = Math.max(0, Math.min(1, progress01));
    const rate = 0.9 + clamped * 0.52;
    const sfxName: WyrmSfxName =
      action === 'poke' ? 'dragon_wake' : action;

    if (!this.playBufferWithRate(sfxName, rate, 0.42)) {
      const fileUrl = AVAILABLE_WYRMKEBAB_SFX[sfxName];
      if (fileUrl) {
        const a = new Audio(fileUrl);
        a.volume = 0.42;
        a.play().catch(() => {});
      }
    }

    // Crisp hypercasual ascending marimba/bubble pop layered cleanly on top
    const noteIdx = Math.min(
      PENTATONIC_SCALE.length - 1,
      Math.floor(clamped * PENTATONIC_SCALE.length)
    );
    const freq = PENTATONIC_SCALE[noteIdx];
    if (action === 'wash' || action === 'churn') {
      // Water/ayran ascending droplet pop
      this.synthTone(freq * 0.8, freq * 1.45, 0.075, 'sine', 0.095);
    } else {
      // Crisp woody/kitchen knife marimba snap
      this.synthTone(freq * 1.15, freq * 0.65, 0.055, 'triangle', 0.09);
    }
  }

  /**
   * Satisfying hypercasual bubble-pop + sparkle bell chord when chop/shave/wash/grill finishes!
   */
  public playHyperPopComplete(): void {
    if (this.muted) return;
    this.playBufferWithRate('cook_done', 1.08, 0.48);
    this.synthTone(659.25, 987.77, 0.09, 'sine', 0.11, 0);
    this.synthTone(1046.5, 1318.51, 0.14, 'triangle', 0.1, 0.06);
  }

  /**
   * Bouncy plate snap sound climbing higher as each ingredient stacks onto the plate!
   */
  public playPlateStackPop(layerCount: number, completed = false): void {
    if (this.muted) return;
    const idx = Math.max(0, Math.min(PENTATONIC_SCALE.length - 1, layerCount));
    const base = PENTATONIC_SCALE[idx];
    this.playBufferWithRate('pickup', 1.0 + layerCount * 0.12, 0.44);
    this.synthTone(base * 0.85, base * 1.4, 0.08, 'sine', 0.11, 0);
    if (completed) {
      this.synthTone(783.99, 783.99, 0.08, 'triangle', 0.09, 0.05);
      this.synthTone(1046.5, 1318.51, 0.18, 'triangle', 0.11, 0.11);
    }
  }

  /**
   * Rising sizzle/bubble pops during grill/cauldron cook, or urgent double beep if burning!
   */
  public playGrillSizzleTick(cookProgress: number): void {
    if (this.muted) return;
    if (cookProgress > 1.25) {
      this.synthTone(920, 740, 0.07, 'square', 0.06, 0);
      this.synthTone(920, 740, 0.07, 'square', 0.05, 0.09);
      return;
    }
    const idx = Math.min(4, Math.floor(cookProgress * 4));
    const freq = PENTATONIC_SCALE[idx];
    this.synthTone(freq * 0.75, freq * 1.25, 0.07, 'sine', 0.07);
  }

  /**
   * Serve fanfare boosted with ascending coin combo chimes based on streak!
   */
  public playServeStreak(streak: number): void {
    if (this.muted) return;
    if (!this.playBufferWithRate('serve_good', Math.min(1.25, 0.96 + (streak - 1) * 0.05), 0.56)) {
      this.playSfx('serve_good');
    }
    const notes = Math.min(5, Math.max(2, streak + 1));
    for (let i = 0; i < notes; i++) {
      const f = PENTATONIC_SCALE[i % PENTATONIC_SCALE.length];
      this.synthTone(f, f * 1.08, 0.11, 'triangle', 0.095, i * 0.055);
    }
  }

  /**
   * Rhythmic wooden horse wagon hoof clip-clop sound for overworld travel.
   */
  public playHoofstep(): void {
    if (this.muted) return;
    const nowMs = performance.now();
    const prev = this.lastSfxTime.get('hoof') || 0;
    if (nowMs - prev < 190) return;
    this.lastSfxTime.set('hoof', nowMs);
    this.synthTone(240, 110, 0.045, 'triangle', 0.055, 0);
    this.synthTone(195, 95, 0.045, 'triangle', 0.045, 0.085);
  }

  /**
   * Metallic padlock rattle when approaching a locked stage gate on the overworld.
   */
  public playLockedRattle(): void {
    if (this.muted) return;
    const nowMs = performance.now();
    const prev = this.lastSfxTime.get('lock') || 0;
    if (nowMs - prev < 260) return;
    this.lastSfxTime.set('lock', nowMs);
    this.synthTone(210, 140, 0.08, 'sawtooth', 0.08, 0);
    this.synthTone(160, 95, 0.14, 'sawtooth', 0.08, 0.08);
  }

  public playSfx(name: WyrmSfxName): void {
    if (this.muted) return;
    const nowMs = performance.now();
    const minCooldown =
      name === 'chop' || name === 'shave' || name === 'wash' || name === 'churn' ? 170 : 55;
    const prev = this.lastSfxTime.get(name) || 0;
    if (nowMs - prev < minCooldown) return;
    this.lastSfxTime.set(name, nowMs);

    if (this.playBufferWithRate(name, 1.0, 0.56)) {
      return;
    }

    const fileUrl = AVAILABLE_WYRMKEBAB_SFX[name];
    if (fileUrl) {
      const a = new Audio(fileUrl);
      a.volume = 0.56;
      a.play().catch(() => {});
      return;
    }

    switch (name) {
      case 'pickup':
        this.synthTone(340, 560, 0.07, 'triangle', 0.09);
        break;
      case 'drop':
        this.synthTone(280, 170, 0.07, 'triangle', 0.08);
        break;
      case 'chop':
        this.synthTone(520, 140, 0.055, 'sawtooth', 0.08);
        break;
      case 'shave':
        this.synthTone(680, 320, 0.06, 'sawtooth', 0.065);
        break;
      case 'cook_done':
        this.playHyperPopComplete();
        break;
      case 'serve_good':
        this.synthTone(523.25, 523.25, 0.09, 'triangle', 0.11, 0);
        this.synthTone(659.25, 659.25, 0.09, 'triangle', 0.11, 0.07);
        this.synthTone(783.99, 1046.5, 0.2, 'triangle', 0.12, 0.14);
        break;
      case 'order_fail':
        this.synthTone(240, 120, 0.25, 'sawtooth', 0.1);
        break;
      case 'dash':
        this.synthTone(420, 160, 0.1, 'sine', 0.08);
        break;
      case 'throw':
        this.synthTone(300, 620, 0.09, 'sine', 0.07);
        break;
      case 'portal':
        this.synthTone(440, 1200, 0.15, 'sine', 0.09);
        this.synthTone(900, 480, 0.12, 'triangle', 0.06, 0.05);
        break;
      case 'wash':
        this.synthTone(420, 740, 0.08, 'sine', 0.06);
        break;
      case 'churn':
        this.synthTone(220, 480, 0.1, 'triangle', 0.07);
        break;
      case 'fire_alarm':
        this.synthTone(740, 520, 0.12, 'square', 0.07);
        break;
      case 'frost':
        this.synthTone(980, 420, 0.14, 'triangle', 0.06);
        break;
      case 'dragon_wake':
        this.synthTone(360, 720, 0.12, 'triangle', 0.08);
        break;
      case 'dragon_roar':
        this.synthTone(170, 70, 0.35, 'sawtooth', 0.12);
        break;
      case 'goblin_bonk':
        this.synthTone(310, 95, 0.14, 'square', 0.11);
        break;
      case 'countdown':
        this.synthTone(440, 440, 0.1, 'triangle', 0.09);
        break;
      case 'countdown_go':
        this.synthTone(587.33, 880, 0.24, 'triangle', 0.12);
        break;
      case 'victory':
        this.synthTone(523.25, 523.25, 0.12, 'triangle', 0.11, 0);
        this.synthTone(659.25, 659.25, 0.12, 'triangle', 0.11, 0.11);
        this.synthTone(783.99, 783.99, 0.12, 'triangle', 0.11, 0.22);
        this.synthTone(1046.5, 1046.5, 0.32, 'triangle', 0.13, 0.33);
        break;
    }
  }
}

export const WyrmKebabAudio = new WyrmKebabAudioEngine();
