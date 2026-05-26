/**
 * AudioManager — synthesized arcade sound for the Roller Coaster Physics Game.
 *
 * All sounds are generated with the Web Audio API (oscillators, filtered noise,
 * gain envelopes). No external files or npm audio libraries.
 *
 * Design rules:
 *  - One shared AudioContext, lazy-created on the first user gesture.
 *  - Master mute toggle, persisted in localStorage.
 *  - Rolling sound is a single persistent node graph (start/stop), never
 *    recreated per-frame.
 *  - Nudge ticks are throttled so key-hold doesn't machine-gun.
 *  - Finished nodes are disconnected automatically (no leaks).
 */

const MUTE_KEY = 'rc-muted';
const NUDGE_THROTTLE_MS = 80;

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted: boolean;
  private initialized = false;

  // Rolling sound persistent graph
  private rollNoise: AudioBufferSourceNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private rollGain: GainNode | null = null;
  private rolling = false;

  // Nudge throttle
  private lastNudgeTime = 0;

  constructor() {
    this.muted = localStorage.getItem(MUTE_KEY) === 'true';
  }

  // ------------------------------------------------------------------
  // Init (must be called from a user-gesture handler)
  // ------------------------------------------------------------------

  /** Call on the first click/keydown to unlock the AudioContext. */
  init(): void {
    if (this.initialized) return;
    this.initialized = true;
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.ctx.destination);
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // Audio not available — silently degrade
    }
  }

  private ensure(): AudioContext | null {
    if (!this.initialized) this.init();
    if (!this.ctx || !this.master) return null;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  // ------------------------------------------------------------------
  // Mute control
  // ------------------------------------------------------------------

  get isMuted(): boolean { return this.muted; }

  toggleMute(): void {
    this.muted = !this.muted;
    localStorage.setItem(MUTE_KEY, String(this.muted));
    if (this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx!.currentTime, 0.04);
    }
  }

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------

  private now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /** Create a one-shot oscillator that fades out. Auto-disconnects when done. */
  private oneshot(
    type: OscillatorType,
    freq: number,
    gainPeak: number,
    attackS: number,
    decayS: number,
    freqEnd?: number,
  ): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = this.now();
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (freqEnd !== undefined) osc.frequency.exponentialRampToValueAtTime(freqEnd, t + attackS + decayS);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + attackS);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attackS + decayS);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + attackS + decayS + 0.02);
    osc.onended = () => { osc.disconnect(); g.disconnect(); };
  }

  /** Create a burst of band-pass filtered white noise. */
  private noiseBurst(
    freq: number,
    q: number,
    gainPeak: number,
    durationS: number,
    decayS?: number,
  ): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = this.now();
    const dur = durationS;
    const buf = this.makeNoiseBuffer(ctx, dur + 0.05);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = freq;
    filt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainPeak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (decayS ?? dur));
    src.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.05);
    src.onended = () => { src.disconnect(); filt.disconnect(); g.disconnect(); };
  }

  private makeNoiseBuffer(ctx: AudioContext, durationS: number): AudioBuffer {
    const len = Math.ceil(ctx.sampleRate * durationS);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  // ------------------------------------------------------------------
  // UI sounds
  // ------------------------------------------------------------------

  /** Soft blip for any interactive UI button click. */
  uiClick(): void {
    this.oneshot('sine', 880, 0.12, 0.005, 0.08, 660);
  }

  /** Satisfying snap when placing a track piece. */
  placePiece(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = this.now();
    // High tick
    const o1 = ctx.createOscillator();
    o1.type = 'square';
    o1.frequency.setValueAtTime(1200, t);
    o1.frequency.exponentialRampToValueAtTime(400, t + 0.06);
    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.18, t);
    g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o1.connect(g1);
    g1.connect(this.master);
    o1.start(t);
    o1.stop(t + 0.14);
    o1.onended = () => { o1.disconnect(); g1.disconnect(); };
    // Low body thump
    this.noiseBurst(300, 8, 0.14, 0.07);
  }

  /** Lower thunk for deleting a piece. */
  deletePiece(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = this.now();
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(80, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + 0.18);
    o.onended = () => { o.disconnect(); g.disconnect(); };
  }

  /** Quick reverse blip for undo. */
  undo(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = this.now();
    // Two descending tones in quick succession
    const freq1 = 700, freq2 = 500;
    [[freq1, t], [freq2, t + 0.08]].forEach(([f, when]) => {
      const o = ctx!.createOscillator();
      o.type = 'sine';
      o.frequency.value = f as number;
      const g = ctx!.createGain();
      g.gain.setValueAtTime(0.1, when as number);
      g.gain.exponentialRampToValueAtTime(0.0001, (when as number) + 0.07);
      o.connect(g);
      g.connect(this.master!);
      o.start(when as number);
      o.stop((when as number) + 0.09);
      o.onended = () => { o.disconnect(); g.disconnect(); };
    });
  }

  /**
   * Tiny tick for arrow-key nudge.
   * Throttled: holding a key fires at most ~12/s, not every frame.
   */
  nudgeTick(): void {
    const now = performance.now();
    if (now - this.lastNudgeTime < NUDGE_THROTTLE_MS) return;
    this.lastNudgeTime = now;
    this.oneshot('sine', 1100, 0.06, 0.003, 0.04);
  }

  // ------------------------------------------------------------------
  // Ride sounds
  // ------------------------------------------------------------------

  /** Ready / launch cue before the ride begins. */
  testRideStart(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = this.now();
    // Three ascending chimes
    [330, 440, 660].forEach((f, i) => {
      const when = t + i * 0.1;
      const o = ctx!.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx!.createGain();
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(0.18, when + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.22);
      o.connect(g);
      g.connect(this.master!);
      o.start(when);
      o.stop(when + 0.25);
      o.onended = () => { o.disconnect(); g.disconnect(); };
    });
  }

  /**
   * Start the continuous rolling sound.
   * speed = current cart speed in m/s (call updateRolling() every frame).
   */
  startRolling(speed: number): void {
    const ctx = this.ensure();
    if (!ctx || !this.master || this.rolling) return;
    this.rolling = true;

    // Noise through a low-pass filter — sounds like rumbling wheels on rails.
    // A persistent 2-second looping noise buffer keeps memory flat.
    const sampleRate = ctx.sampleRate;
    const bufLen = sampleRate * 2;
    const buf = ctx.createBuffer(1, bufLen, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;

    this.rollNoise = ctx.createBufferSource();
    this.rollNoise.buffer = buf;
    this.rollNoise.loop = true;

    this.rollFilter = ctx.createBiquadFilter();
    this.rollFilter.type = 'lowpass';
    this.rollFilter.frequency.value = this.rollFreq(speed);
    this.rollFilter.Q.value = 0.8;

    this.rollGain = ctx.createGain();
    this.rollGain.gain.value = this.rollVol(speed);

    this.rollNoise.connect(this.rollFilter);
    this.rollFilter.connect(this.rollGain);
    this.rollGain.connect(this.master);
    this.rollNoise.start();
  }

  /** Update rolling sound parameters every animation frame. speed in m/s. */
  updateRolling(speed: number): void {
    if (!this.rolling || !this.rollFilter || !this.rollGain || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.rollFilter.frequency.setTargetAtTime(this.rollFreq(speed), t, 0.05);
    this.rollGain.gain.setTargetAtTime(this.rollVol(speed), t, 0.05);
  }

  /** Stop the rolling sound, fading out gracefully. */
  stopRolling(): void {
    if (!this.rolling || !this.ctx || !this.rollGain || !this.rollNoise) return;
    this.rolling = false;
    const t = this.ctx.currentTime;
    this.rollGain.gain.setTargetAtTime(0, t, 0.12);
    const src = this.rollNoise;
    const filt = this.rollFilter;
    const gain = this.rollGain;
    setTimeout(() => {
      try { src?.stop(); } catch { /* already stopped */ }
      src?.disconnect(); filt?.disconnect(); gain?.disconnect();
    }, 600);
    this.rollNoise = null;
    this.rollFilter = null;
    this.rollGain = null;
  }

  private rollFreq(speed: number): number {
    // 200 Hz at rest → 2 000 Hz at 30 m/s (caps out to keep it pleasant)
    return Math.min(2000, 200 + speed * 60);
  }

  private rollVol(speed: number): number {
    // Nearly silent at rest, peaks at ~0.22 around 20 m/s
    return Math.min(0.22, speed * 0.011);
  }

  /** Whoosh sound when the cart goes ballistic (launch ramp). */
  launchWhoosh(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = this.now();
    // Filtered noise sweep upward
    const buf = this.makeNoiseBuffer(ctx, 0.6);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(400, t);
    filt.frequency.exponentialRampToValueAtTime(2200, t + 0.35);
    filt.Q.value = 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + 0.65);
    src.onended = () => { src.disconnect(); filt.disconnect(); g.disconnect(); };
  }

  // ------------------------------------------------------------------
  // Outcome sounds
  // ------------------------------------------------------------------

  /** Success fanfare — level cleared. Ascending arpeggio, extra top note, sparkle shimmer tail, gentle final chord. */
  levelCleared(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = this.now();

    // Ascending arpeggio: C5 E5 G5 C6 E6 (one extra note vs before)
    const arpNotes = [523, 659, 784, 1047, 1319]; // C5 E5 G5 C6 E6
    arpNotes.forEach((f, i) => {
      const when = t + i * 0.1;
      const o = ctx!.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx!.createGain();
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(0.2, when + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.3);
      o.connect(g);
      g.connect(this.master!);
      o.start(when);
      o.stop(when + 0.32);
      o.onended = () => { o.disconnect(); g.disconnect(); };
    });

    // Sparkle shimmer tail — two soft high triangle pings offset after the arpeggio
    const sparkleOffset = t + arpNotes.length * 0.1 + 0.05;
    const sparkles: [number, number][] = [[2093, 0], [2637, 0.07]];
    sparkles.forEach(([f, delay]) => {
      const when = sparkleOffset + delay;
      const o = ctx!.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx!.createGain();
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(0.07, when + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.35);
      o.connect(g);
      g.connect(this.master!);
      o.start(when);
      o.stop(when + 0.37);
      o.onended = () => { o.disconnect(); g.disconnect(); };
    });

    // Gentle final chord — C5 + G5 + C6 together, soft sine, rings out
    const chordStart = sparkleOffset + 0.18;
    [523, 784, 1047].forEach((f) => {
      const o = ctx!.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx!.createGain();
      g.gain.setValueAtTime(0, chordStart);
      g.gain.linearRampToValueAtTime(0.08, chordStart + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, chordStart + 0.55);
      o.connect(g);
      g.connect(this.master!);
      o.start(chordStart);
      o.stop(chordStart + 0.58);
      o.onended = () => { o.disconnect(); g.disconnect(); };
    });
  }

  /** Gentle "no" sound — run failed. */
  runFailed(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = this.now();
    // Two descending tones — a minor "bwomp"
    [[220, t], [165, t + 0.15]].forEach(([f, when]) => {
      const o = ctx!.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f as number, when as number);
      o.frequency.exponentialRampToValueAtTime((f as number) * 0.7, (when as number) + 0.2);
      const g = ctx!.createGain();
      g.gain.setValueAtTime(0.18, when as number);
      g.gain.exponentialRampToValueAtTime(0.0001, (when as number) + 0.22);
      o.connect(g);
      g.connect(this.master!);
      o.start(when as number);
      o.stop((when as number) + 0.24);
      o.onended = () => { o.disconnect(); g.disconnect(); };
    });
  }

  // ------------------------------------------------------------------
  // FRQ sounds
  // ------------------------------------------------------------------

  /** Correct FRQ answer cue — bright ping. */
  frqCorrect(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = this.now();
    [880, 1320].forEach((f, i) => {
      const when = t + i * 0.08;
      const o = ctx!.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx!.createGain();
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(0.15, when + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.18);
      o.connect(g);
      g.connect(this.master!);
      o.start(when);
      o.stop(when + 0.2);
      o.onended = () => { o.disconnect(); g.disconnect(); };
    });
  }

  /** Incorrect FRQ answer cue — soft buzz. */
  frqIncorrect(): void {
    this.noiseBurst(150, 3, 0.12, 0.18, 0.18);
  }

  // ------------------------------------------------------------------
  // Crash / landing / clack sounds
  // ------------------------------------------------------------------

  /**
   * Explosion — cart misses landing and blows up.
   * Three layered hits: deep sub boom, broadband noise blast, bright crackle debris.
   * Total length ~0.75 s.
   */
  explode(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = this.now();

    // Layer 1: deep sub boom — low sine/triangle drops 90→40 Hz exponentially
    const boom = ctx.createOscillator();
    boom.type = 'triangle';
    boom.frequency.setValueAtTime(90, t);
    boom.frequency.exponentialRampToValueAtTime(40, t + 0.55);
    const boomGain = ctx.createGain();
    boomGain.gain.setValueAtTime(0.28, t);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    boom.connect(boomGain);
    boomGain.connect(this.master);
    boom.start(t);
    boom.stop(t + 0.62);
    boom.onended = () => { boom.disconnect(); boomGain.disconnect(); };

    // Layer 2: broadband noise blast — lowpass-filtered white noise, ~0.5 s decay
    const blastBuf = this.makeNoiseBuffer(ctx, 0.55);
    const blastSrc = ctx.createBufferSource();
    blastSrc.buffer = blastBuf;
    const blastFilt = ctx.createBiquadFilter();
    blastFilt.type = 'lowpass';
    blastFilt.frequency.setValueAtTime(3500, t);
    blastFilt.frequency.exponentialRampToValueAtTime(400, t + 0.5);
    blastFilt.Q.value = 0.5;
    const blastGain = ctx.createGain();
    blastGain.gain.setValueAtTime(0.22, t);
    blastGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
    blastSrc.connect(blastFilt);
    blastFilt.connect(blastGain);
    blastGain.connect(this.master);
    blastSrc.start(t);
    blastSrc.stop(t + 0.58);
    blastSrc.onended = () => { blastSrc.disconnect(); blastFilt.disconnect(); blastGain.disconnect(); };

    // Layer 3: bright crackle/debris — three quick high-passed noise ticks staggered
    [0, 0.04, 0.09].forEach((delay) => {
      const when = t + delay;
      const crackBuf = this.makeNoiseBuffer(ctx, 0.08);
      const crackSrc = ctx.createBufferSource();
      crackSrc.buffer = crackBuf;
      const crackFilt = ctx.createBiquadFilter();
      crackFilt.type = 'highpass';
      crackFilt.frequency.value = 4000;
      crackFilt.Q.value = 1;
      const crackGain = ctx.createGain();
      crackGain.gain.setValueAtTime(0.14, when);
      crackGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.07);
      crackSrc.connect(crackFilt);
      crackFilt.connect(crackGain);
      crackGain.connect(this.master!);
      crackSrc.start(when);
      crackSrc.stop(when + 0.09);
      crackSrc.onended = () => { crackSrc.disconnect(); crackFilt.disconnect(); crackGain.disconnect(); };
    });
  }

  /**
   * Land thud — cart successfully hits its target pad.
   * Quick pitch-dropping triangle impact + small filtered-noise body. ~0.22 s.
   */
  landThud(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = this.now();

    // Impact tone: triangle drops 180→70 Hz fast
    const imp = ctx.createOscillator();
    imp.type = 'triangle';
    imp.frequency.setValueAtTime(180, t);
    imp.frequency.exponentialRampToValueAtTime(70, t + 0.18);
    const impGain = ctx.createGain();
    impGain.gain.setValueAtTime(0.26, t);
    impGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    imp.connect(impGain);
    impGain.connect(this.master);
    imp.start(t);
    imp.stop(t + 0.22);
    imp.onended = () => { imp.disconnect(); impGain.disconnect(); };

    // Short bandpass noise body — adds mass to the thud
    const bodyBuf = this.makeNoiseBuffer(ctx, 0.14);
    const bodySrc = ctx.createBufferSource();
    bodySrc.buffer = bodyBuf;
    const bodyFilt = ctx.createBiquadFilter();
    bodyFilt.type = 'bandpass';
    bodyFilt.frequency.value = 280;
    bodyFilt.Q.value = 2;
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.18, t);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    bodySrc.connect(bodyFilt);
    bodyFilt.connect(bodyGain);
    bodyGain.connect(this.master);
    bodySrc.start(t);
    bodySrc.stop(t + 0.16);
    bodySrc.onended = () => { bodySrc.disconnect(); bodyFilt.disconnect(); bodyGain.disconnect(); };
  }

  /**
   * Rail clack — single dry wheel-over-joint tick during a ride.
   * Very short (~0.055 s), high-passed noise tick plus a faint click.
   * Quiet (peak ~0.08) — called repeatedly, must not muddy the rolling rumble.
   */
  railClack(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t = this.now();

    // High-passed noise tick — the clack body
    const tickBuf = this.makeNoiseBuffer(ctx, 0.06);
    const tickSrc = ctx.createBufferSource();
    tickSrc.buffer = tickBuf;
    const tickFilt = ctx.createBiquadFilter();
    tickFilt.type = 'highpass';
    tickFilt.frequency.value = 3200;
    tickFilt.Q.value = 1.5;
    const tickGain = ctx.createGain();
    tickGain.gain.setValueAtTime(0.08, t);
    tickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    tickSrc.connect(tickFilt);
    tickFilt.connect(tickGain);
    tickGain.connect(this.master);
    tickSrc.start(t);
    tickSrc.stop(t + 0.07);
    tickSrc.onended = () => { tickSrc.disconnect(); tickFilt.disconnect(); tickGain.disconnect(); };

    // Faint click transient at the attack — sharpens the articulation
    const click = ctx.createOscillator();
    click.type = 'square';
    click.frequency.value = 1800;
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.05, t);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
    click.connect(clickGain);
    clickGain.connect(this.master);
    click.start(t);
    click.stop(t + 0.015);
    click.onended = () => { click.disconnect(); clickGain.disconnect(); };
  }

  /**
   * Select piece — soft short blip, slightly higher than uiClick,
   * confirms selecting a track piece. Very quiet.
   */
  selectPiece(): void {
    this.oneshot('sine', 990, 0.09, 0.004, 0.07, 880);
  }
}
