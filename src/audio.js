export class AmbientScore {
  constructor(initialVolume = 0.45) {
    this.context = null;
    this.master = null;
    this.filter = null;
    this.timer = null;
    this.started = false;
    this.muted = false;
    this.volume = initialVolume;
    this.noteIndex = 0;
  }

  async start() {
    try {
      if (!this.context) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return false;
        this.context = new AudioContextClass();
        this.master = this.context.createGain();
        this.filter = this.context.createBiquadFilter();
        this.filter.type = "lowpass";
        this.filter.frequency.value = 2250;
        this.master.gain.value = 0.0001;
        this.filter.connect(this.master).connect(this.context.destination);
        this.makePad();
      }
      await this.context.resume();
      this.started = this.context.state === "running";
      if (this.started) {
        this.setVolume(this.volume);
        this.playPhrase();
        if (!this.timer) this.timer = window.setInterval(() => this.playPhrase(), 5700);
      }
      return this.started;
    } catch {
      return false;
    }
  }

  makePad() {
    const chord = [65.41, 98, 130.81, 164.81, 196];
    for (const frequency of chord) {
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.value = frequency < 100 ? 0.07 : 0.026;
      oscillator.connect(gain).connect(this.filter);
      oscillator.start();
    }
    for (const frequency of [261.63, 329.63, 392]) {
      const string = this.context.createOscillator();
      const stringGain = this.context.createGain();
      string.type = "triangle";
      string.frequency.value = frequency;
      string.detune.value = frequency === 329.63 ? 3 : -2;
      stringGain.gain.value = 0.0045;
      string.connect(stringGain).connect(this.filter);
      string.start();
    }
    const shimmer = this.context.createOscillator();
    const shimmerGain = this.context.createGain();
    shimmer.type = "triangle";
    shimmer.frequency.value = 523.25;
    shimmerGain.gain.value = 0.006;
    shimmer.connect(shimmerGain).connect(this.filter);
    shimmer.start();
  }

  playPhrase() {
    if (!this.context || !this.started) return;
    const scale = [392, 523.25, 587.33, 523.25, 440, 392, 329.63, 392, 440, 523.25, 659.25, 587.33];
    const now = this.context.currentTime;
    for (let i = 0; i < 4; i += 1) {
      const note = scale[(this.noteIndex + i) % scale.length];
      const osc = this.context.createOscillator();
      const envelope = this.context.createGain();
      const harmonic = this.context.createOscillator();
      const harmonicEnvelope = this.context.createGain();
      const start = now + i * 0.76;
      osc.type = "sine";
      osc.frequency.setValueAtTime(note, start);
      osc.frequency.exponentialRampToValueAtTime(note * 0.998, start + 1.55);
      harmonic.type = "triangle";
      harmonic.frequency.setValueAtTime(note * 2, start);
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(0.041, start + 0.018);
      envelope.gain.exponentialRampToValueAtTime(0.012, start + 0.24);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + 1.85);
      harmonicEnvelope.gain.setValueAtTime(0.0001, start);
      harmonicEnvelope.gain.exponentialRampToValueAtTime(0.007, start + 0.01);
      harmonicEnvelope.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);
      osc.connect(envelope).connect(this.filter);
      harmonic.connect(harmonicEnvelope).connect(this.filter);
      osc.start(start);
      harmonic.start(start);
      osc.stop(start + 1.95);
      harmonic.stop(start + 0.46);
      osc.onended = () => { osc.disconnect(); envelope.disconnect(); };
      harmonic.onended = () => { harmonic.disconnect(); harmonicEnvelope.disconnect(); };
    }
    this.noteIndex = (this.noteIndex + 3) % scale.length;
  }

  setVolume(value) {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(this.muted ? 0.0001 : this.volume * 0.22, this.context.currentTime, 0.25);
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    this.setVolume(this.volume);
    return this.muted;
  }

  setJourneyMood(progress) {
    if (!this.filter || !this.context) return;
    const frequency = progress < 0.35 ? 2050 : progress < 0.75 ? 2550 : 2250;
    this.filter.frequency.setTargetAtTime(frequency, this.context.currentTime, 1.8);
  }

  dispose() {
    if (this.timer) window.clearInterval(this.timer);
    this.context?.close().catch(() => {});
  }
}
