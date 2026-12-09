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

  jump(): void {
    this.tone(360, 720, 0.14, 'square', 0.1);
  }

  doubleJump(): void {
    this.tone(540, 1080, 0.12, 'square', 0.09);
  }

  bone(): void {
    this.tone(880, 880, 0.07, 'triangle', 0.22);
    this.tone(1320, 1320, 0.14, 'triangle', 0.22, 0.07);
  }

  bump(): void {
    this.tone(180, 50, 0.28, 'sawtooth', 0.22);
  }

  bark(): void {
    this.tone(560, 280, 0.09, 'sawtooth', 0.14);
    this.tone(600, 300, 0.1, 'sawtooth', 0.14, 0.13);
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
