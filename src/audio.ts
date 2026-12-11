/**
 * Tiny synthesized sound effects (no audio files).
 *
 * Safari only lets audio start inside a user gesture, so `unlock()` must be
 * called from a tap or click before anything is heard.
 */
export class Sound {
  muted = false;
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;

  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.5;
      this.out.connect(this.ctx.destination);
      // Older iOS needs a sound started inside the gesture to wake up.
      const src = this.ctx.createBufferSource();
      src.buffer = this.ctx.createBuffer(1, 1, 22050);
      src.connect(this.ctx.destination);
      src.start(0);
    }
    if (this.ctx.state !== 'running') void this.ctx.resume();
  }

  suspend(): void {
    if (this.ctx?.state === 'running') void this.ctx.suspend();
  }

  /** A watcher starts to notice the dog. */
  notice(): void {
    this.tone(700, 1000, 0.12, 'triangle', 0.16);
  }

  /** Into a cabinet. */
  hide(): void {
    this.tone(320, 180, 0.12, 'triangle', 0.18);
  }

  /** Picked up the plant disguise. */
  pickup(): void {
    this.tone(660, 660, 0.07, 'triangle', 0.2);
    this.tone(990, 990, 0.14, 'triangle', 0.2, 0.07);
  }

  /** Finished turning into a plant. */
  plant(): void {
    this.tone(500, 900, 0.1, 'sine', 0.18);
    this.tone(700, 1200, 0.12, 'sine', 0.14, 0.08);
  }

  win(): void {
    this.tone(523, 523, 0.1, 'triangle', 0.22);
    this.tone(659, 659, 0.1, 'triangle', 0.22, 0.1);
    this.tone(784, 784, 0.1, 'triangle', 0.22, 0.2);
    this.tone(1047, 1047, 0.3, 'triangle', 0.22, 0.3);
    // Happy barking at the door: "Woof! Woof! Woof-woof!"
    this.bark(0.15);
    this.bark(0.5);
    this.bark(0.85, 1.12);
    this.bark(1.03, 1.12);
  }

  /** One "woof": a pitch that jumps up then drops, through a mouth-like filter, plus a breathy burst. */
  bark(delay = 0, pitch = 1): void {
    if (this.muted || !this.ctx || !this.out || this.ctx.state !== 'running') return;
    const ac = this.ctx;
    const t = ac.currentTime + delay;
    const dur = 0.16;

    const osc = ac.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320 * pitch, t);
    osc.frequency.linearRampToValueAtTime(520 * pitch, t + 0.03);
    osc.frequency.exponentialRampToValueAtTime(210 * pitch, t + dur);

    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(900 * pitch, t);
    filter.frequency.linearRampToValueAtTime(1500 * pitch, t + 0.03);
    filter.frequency.exponentialRampToValueAtTime(600 * pitch, t + dur);

    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.5, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(filter).connect(gain).connect(this.out);
    osc.start(t);
    osc.stop(t + dur + 0.02);

    // Breathy noise at the start of the woof.
    const len = Math.floor(ac.sampleRate * 0.06);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const noise = ac.createBufferSource();
    noise.buffer = buf;
    const nf = ac.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 1200 * pitch;
    const ng = ac.createGain();
    ng.gain.value = 0.25;
    noise.connect(nf).connect(ng).connect(this.out);
    noise.start(t);
  }

  caught(): void {
    this.tone(620, 410, 0.18, 'triangle', 0.22);
    this.tone(500, 330, 0.18, 'triangle', 0.22, 0.2);
    this.tone(400, 160, 0.45, 'triangle', 0.22, 0.4);
  }

  /** Ran into a laser beam. */
  zap(): void {
    this.tone(1800, 200, 0.25, 'sawtooth', 0.12);
    this.tone(1200, 150, 0.3, 'square', 0.08, 0.05);
    this.noise(0.25, 3000, 0.25);
  }

  /** A box stack tumbles over. */
  crash(): void {
    this.noise(0.35, 500, 0.5);
    this.tone(180, 70, 0.25, 'triangle', 0.3);
    this.tone(140, 60, 0.2, 'triangle', 0.25, 0.12);
  }

  /** A metal crate slides one tile. */
  scrape(): void {
    this.noise(0.22, 1800, 0.2);
    this.tone(220, 180, 0.2, 'square', 0.05);
  }

  /** Stepped on a switch. */
  press(): void {
    this.tone(900, 600, 0.06, 'square', 0.12);
    this.tone(1200, 1200, 0.08, 'triangle', 0.15, 0.06);
  }

  /** A door unlocks and opens: a wooden creak, or a heavy metal rumble. */
  doorOpen(metal: boolean): void {
    if (metal) {
      this.noise(0.6, 250, 0.4, 0.1);
      this.tone(120, 90, 0.5, 'sawtooth', 0.08, 0.1);
      this.tone(660, 990, 0.15, 'triangle', 0.15, 0.6);
    } else {
      this.tone(300, 450, 0.25, 'triangle', 0.15, 0.08);
      this.tone(520, 780, 0.15, 'triangle', 0.15, 0.3);
    }
  }

  /** A crate that won't budge. */
  bump(): void {
    this.tone(160, 110, 0.12, 'triangle', 0.25);
  }

  /** A bouncy ball. */
  boing(strength: number): void {
    const v = Math.min(0.18, 0.05 + strength * 0.03);
    this.tone(300, 600, 0.12, 'sine', v);
  }

  /** A squeaky rubber duck. */
  squeak(): void {
    this.tone(1300, 1700, 0.08, 'square', 0.06);
    this.tone(1700, 1200, 0.1, 'square', 0.05, 0.08);
  }

  /** A toy or a box bumped. */
  thump(strength: number, cardboard: boolean): void {
    const v = Math.min(0.3, 0.06 + strength * 0.05);
    if (cardboard) this.noise(0.08, 700, v);
    else this.tone(500, 300, 0.06, 'triangle', v * 0.6);
  }

  /** A burst of filtered noise. */
  private noise(dur: number, freq: number, vol: number, delay = 0): void {
    if (this.muted || !this.ctx || !this.out || this.ctx.state !== 'running') return;
    const ac = this.ctx;
    const t = ac.currentTime + delay;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 0.8;
    const g = ac.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.out);
    src.start(t);
  }

  private tone(from: number, to: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
    if (this.muted || !this.ctx || !this.out || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
}
