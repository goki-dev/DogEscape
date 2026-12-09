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
