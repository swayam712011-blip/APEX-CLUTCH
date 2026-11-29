import type { Gear } from '../types/sim';

const GEAR_WHINE_FACTORS: Record<Gear, number> = {
  N: 0,
  R: 1.68,
  '1': 1.42,
  '2': 1.27,
  '3': 1.14,
  '4': 1.03,
  '5': 0.94,
  '6': 0.87,
  '7': 0.81,
  '8': 0.76,
  '9': 0.71,
  '10': 0.67,
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Straight-cut / motorsport transmission whine nodes
  private transOsc1: OscillatorNode | null = null;
  private transOsc2: OscillatorNode | null = null;
  private transFilter: BiquadFilterNode | null = null;
  private transGain: GainNode | null = null;

  // Final-drive differential ring & pinion gear noise nodes
  private diffOsc: OscillatorNode | null = null;
  private diffNoiseGain: GainNode | null = null;
  private diffFilter: BiquadFilterNode | null = null;
  private diffGain: GainNode | null = null;

  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private initialized = false;
  private mobileListenersBound = false;

  public unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    if (!this.mobileListenersBound && typeof document !== 'undefined') {
      this.mobileListenersBound = true;
      const resumeIfNeeded = () => {
        if (this.ctx && this.ctx.state === 'suspended') {
          void this.ctx.resume();
        }
      };
      window.addEventListener('touchstart', resumeIfNeeded, { passive: true });
      window.addEventListener('pointerdown', resumeIfNeeded, { passive: true });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          resumeIfNeeded();
        }
      });
    }

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.48;
    master.connect(ctx.destination);
    this.masterGain = master;

    // Generate shared white noise buffer (2 seconds)
    const sampleRate = ctx.sampleRate;
    const bufferSize = sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;

    // Engine multi-oscillator stack
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 260;
    engFilter.Q.value = 3.2;

    const engGain = ctx.createGain();
    engGain.gain.value = 0;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 45;

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 90;

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = 22.5;

    const g1 = ctx.createGain();
    g1.gain.value = 0.45;
    const g2 = ctx.createGain();
    g2.gain.value = 0.35;
    const gSub = ctx.createGain();
    gSub.gain.value = 0.55;

    osc1.connect(g1);
    osc2.connect(g2);
    sub.connect(gSub);
    g1.connect(engFilter);
    g2.connect(engFilter);
    gSub.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(master);

    osc1.start();
    osc2.start();
    sub.start();

    this.engineOsc1 = osc1;
    this.engineOsc2 = osc2;
    this.engineSubOsc = sub;
    this.engineFilter = engFilter;
    this.engineGain = engGain;

    // Transmission Whine (gear-mesh harmonic dual-oscillator through metallic bandpass)
    const transFilter = ctx.createBiquadFilter();
    transFilter.type = 'bandpass';
    transFilter.frequency.value = 520;
    transFilter.Q.value = 3.0;

    const transGain = ctx.createGain();
    transGain.gain.value = 0;

    const transOsc1 = ctx.createOscillator();
    transOsc1.type = 'triangle';
    transOsc1.frequency.value = 320;

    const transOsc2 = ctx.createOscillator();
    transOsc2.type = 'sine';
    transOsc2.frequency.value = 640;

    const transMix1 = ctx.createGain();
    transMix1.gain.value = 0.7;
    const transMix2 = ctx.createGain();
    transMix2.gain.value = 0.36;

    transOsc1.connect(transMix1);
    transOsc2.connect(transMix2);
    transMix1.connect(transFilter);
    transMix2.connect(transFilter);
    transFilter.connect(transGain);
    transGain.connect(master);

    transOsc1.start();
    transOsc2.start();

    this.transOsc1 = transOsc1;
    this.transOsc2 = transOsc2;
    this.transFilter = transFilter;
    this.transGain = transGain;

    // Differential Gear Noise (hypoid bevel gear hum + subtle bearing mesh texture)
    const diffFilter = ctx.createBiquadFilter();
    diffFilter.type = 'bandpass';
    diffFilter.frequency.value = 180;
    diffFilter.Q.value = 4.0;

    const diffGain = ctx.createGain();
    diffGain.gain.value = 0;

    const diffOsc = ctx.createOscillator();
    diffOsc.type = 'sawtooth';
    diffOsc.frequency.value = 110;

    const diffToneMix = ctx.createGain();
    diffToneMix.gain.value = 0.68;

    const diffNoiseSrc = ctx.createBufferSource();
    diffNoiseSrc.buffer = buffer;
    diffNoiseSrc.loop = true;

    const diffNoiseGain = ctx.createGain();
    diffNoiseGain.gain.value = 0.42;

    diffOsc.connect(diffToneMix);
    diffToneMix.connect(diffFilter);
    diffNoiseSrc.connect(diffNoiseGain);
    diffNoiseGain.connect(diffFilter);
    diffFilter.connect(diffGain);
    diffGain.connect(master);

    diffOsc.start();
    diffNoiseSrc.start();

    this.diffOsc = diffOsc;
    this.diffNoiseGain = diffNoiseGain;
    this.diffFilter = diffFilter;
    this.diffGain = diffGain;

    // Continuous tire screech noise loop
    const tireSrc = ctx.createBufferSource();
    tireSrc.buffer = buffer;
    tireSrc.loop = true;

    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 1150;
    tireFilter.Q.value = 5.5;

    const tireGain = ctx.createGain();
    tireGain.gain.value = 0;

    tireSrc.connect(tireFilter);
    tireFilter.connect(tireGain);
    tireGain.connect(master);
    tireSrc.start();

    this.tireFilter = tireFilter;
    this.tireGain = tireGain;

    // Continuous rain / storm ambiance loop
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = buffer;
    rainSrc.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'lowpass';
    rainFilter.frequency.value = 1400;
    rainFilter.Q.value = 0.7;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;

    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    rainSrc.start();

    this.rainFilter = rainFilter;
    this.rainGain = rainGain;

    this.initialized = true;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.48, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateContinuous(
    rpm: number,
    throttle: number,
    ignitionOn: boolean,
    stalled: boolean,
    wheelSlip: number,
    speedKmh: number,
    rainIntensity = 0,
    gear: Gear = 'N',
    clutch = 0,
  ) {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const clampedSpeed = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0;
    const clampedThrottle = Number.isFinite(throttle) ? Math.max(0, Math.min(1, throttle)) : 0;
    const clampedClutch = Number.isFinite(clutch) ? Math.max(0, Math.min(1, clutch)) : 0;
    const clampedRpm = Number.isFinite(rpm) ? Math.max(0, rpm) : 0;

    if (this.rainGain && this.rainFilter) {
      const targetRain = rainIntensity > 0 ? 0.06 + rainIntensity * 0.12 : 0;
      this.rainGain.gain.setTargetAtTime(targetRain, now, 0.18);
      this.rainFilter.frequency.setTargetAtTime(1100 + rainIntensity * 1400, now, 0.2);
    }

    if (
      this.engineOsc1 &&
      this.engineOsc2 &&
      this.engineSubOsc &&
      this.engineFilter &&
      this.engineGain
    ) {
      if (!ignitionOn || stalled || clampedRpm < 120) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.05);
      } else {
        // 6-cyl/8-cyl fundamental firing frequency ~ (rpm / 60) * 1.5
        const baseFreq = Math.max(22, (clampedRpm / 60) * 1.55);
        this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.025);
        this.engineOsc2.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.025);
        this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.025);

        const cutoff = 180 + (clampedRpm / 8000) * 1850 + clampedThrottle * 950;
        this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.03);

        const vol = 0.14 + clampedThrottle * 0.15 + (clampedRpm / 8000) * 0.1;
        this.engineGain.gain.setTargetAtTime(vol, now, 0.03);
      }
    }

    // Transmission Whine: scales in pitch and volume with speed, selected gear ratio, and drivetrain load
    if (this.transOsc1 && this.transOsc2 && this.transFilter && this.transGain) {
      const gearPitchFactor = GEAR_WHINE_FACTORS[gear] ?? 0;
      if (gear === 'N' || gearPitchFactor <= 0 || clampedSpeed < 2.5) {
        this.transGain.gain.setTargetAtTime(0, now, 0.045);
      } else {
        const rpmCoupling = Math.min(180, (clampedRpm / 8500) * 145);
        const whineFreq = 210 + clampedSpeed * (4.55 * gearPitchFactor) + rpmCoupling;
        this.transOsc1.frequency.setTargetAtTime(whineFreq, now, 0.03);
        this.transOsc2.frequency.setTargetAtTime(whineFreq * 2.0, now, 0.03);
        this.transFilter.frequency.setTargetAtTime(
          Math.min(3400, whineFreq * 1.18),
          now,
          0.035,
        );

        const speedNorm = Math.min(1, clampedSpeed / 240);
        const clutchLoad = Math.max(0.18, 1 - clampedClutch * 0.72);
        const driveLoad = 0.44 + clampedThrottle * 0.56;
        const reversePresence = gear === 'R' ? 1.24 : 1.0;
        const targetTransVol = Math.min(
          0.088,
          (0.011 + speedNorm * 0.062) * clutchLoad * driveLoad * reversePresence,
        );
        this.transGain.gain.setTargetAtTime(targetTransVol, now, 0.04);
      }
    }

    // Differential Gear Noise: final-drive hypoid gear hum scaling continuously with axle speed & gear load
    if (this.diffOsc && this.diffNoiseGain && this.diffFilter && this.diffGain) {
      if (clampedSpeed < 3) {
        this.diffGain.gain.setTargetAtTime(0, now, 0.05);
      } else {
        const gearIdxBoost =
          gear === 'R' ? 28 : gear === 'N' ? 0 : Math.max(0, 10 - Number(gear)) * 1.4;
        const diffFreq = 74 + clampedSpeed * 1.42 + gearIdxBoost;
        this.diffOsc.frequency.setTargetAtTime(diffFreq, now, 0.035);
        this.diffFilter.frequency.setTargetAtTime(
          Math.min(1400, diffFreq * 1.35),
          now,
          0.04,
        );

        const speedNorm = Math.min(1, clampedSpeed / 220);
        const loadFactor =
          gear === 'N'
            ? 0.42
            : (0.7 + clampedThrottle * 0.3) * Math.max(0.45, 1 - clampedClutch * 0.42);
        const targetDiffVol = Math.min(0.068, (0.008 + speedNorm * 0.054) * loadFactor);
        this.diffGain.gain.setTargetAtTime(targetDiffVol, now, 0.05);
        this.diffNoiseGain.gain.setTargetAtTime(0.32 + speedNorm * 0.28, now, 0.06);
      }
    }

    if (this.tireGain && this.tireFilter) {
      const slipLevel = clampedSpeed > 6 ? Math.max(0, wheelSlip - 0.14) : 0;
      const targetVol = Math.min(0.24, slipLevel * 0.34);
      this.tireGain.gain.setTargetAtTime(targetVol, now, 0.04);
      this.tireFilter.frequency.setTargetAtTime(980 + slipLevel * 650, now, 0.05);
    }
  }

  public playGearShiftClack() {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Two crisp metallic clicks 35ms apart for H-gate throw
    [0, 0.038].forEach((offset, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 420 : 290, now + offset);
      osc.frequency.exponentialRampToValueAtTime(90, now + offset + 0.045);

      gain.gain.setValueAtTime(0.28, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.05);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.055);
    });
  }

  public playGearGrind() {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) {
      return;
    }
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(640, now);
    filter.Q.value = 4;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    src.connect(filter);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(now);
    osc.start(now);
    src.stop(now + 0.25);
    osc.stop(now + 0.25);
  }

  public playStarterCrank() {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(115, t);
      osc.frequency.linearRampToValueAtTime(155, t + 0.06);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.08);
    }
  }

  public playStallChug() {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(75, now);
    osc.frequency.exponentialRampToValueAtTime(22, now + 0.22);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playBackfire() {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) {
      return;
    }
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.14);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.16);
  }

  public playCollision(intensity: number) {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) {
      return;
    }
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);

    gain.gain.setValueAtTime(0.36 * Math.min(1, intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playThunder() {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) {
      return;
    }
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160, now);
    filter.frequency.exponentialRampToValueAtTime(42, now + 1.4);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.35, now + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.6);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 1.65);
  }

  public dispose() {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
