// Phone Watcher - listening with the phone's microphone: sudden loud sounds (bang, shouting, glass) and a smoke alarm's beeping.
// The phone has ONE microphone, so it can't tell inside from outside the way the laptop's split check does: in a hotel
// room that is what you want; at home use the laptop version for "outside only".
export class Listener {
  constructor(stream, onEvent) {
    this.on = onEvent; const A = window.AudioContext || window.webkitAudioContext; this.ctx = new A();
    this.src = this.ctx.createMediaStreamSource(stream); this.an = this.ctx.createAnalyser(); this.an.fftSize = 2048; this.src.connect(this.an);
    this.buf = new Float32Array(this.an.fftSize); this.fft = new Float32Array(this.an.frequencyBinCount);
    this.levels = []; this.loudSince = 0; this.beeps = []; this.beepOn = false; this.lastLoud = 0; this.lastSmoke = 0;
    this.timer = setInterval(() => this.tick(), 100);
  }
  stop() { clearInterval(this.timer); try { this.ctx.close(); } catch { } }
  level() { this.an.getFloatTimeDomainData(this.buf); let s = 0; for (const v of this.buf) s += v * v; return 10 * Math.log10(s / this.buf.length + 1e-12); }
  tick() {
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => { });
    const now = Date.now(), db = this.level(); this.levels.push(db); if (this.levels.length > 600) this.levels.shift();
    const sorted = [...this.levels].sort((a, b) => a - b), base = sorted[Math.floor(sorted.length / 2)] ?? -60;
    if (db > -30 && db > base + 20) { if (!this.loudSince) this.loudSince = now; if (now - this.loudSince >= 300 && now - this.lastLoud > 20000) { this.lastLoud = now; this.on({ type: 'sound', level: 'alert', text: 'A sudden loud sound (' + Math.round(db - base) + ' dB above the usual level). Listen to the clip.', at: now, box: null }); } }
    else this.loudSince = 0;
    // smoke alarm: a strong tone around 2.8 to 3.6 kHz, beeping on and off
    this.an.getFloatFrequencyData(this.fft); const hz = this.ctx.sampleRate / this.an.fftSize; let peak = -200, sum = 0, n = 0, band = -200;
    for (let i = 5; i < this.fft.length; i++) { const v = this.fft[i]; sum += v; n++; if (v > peak) peak = v; if (i * hz >= 2800 && i * hz <= 3600 && v > band) band = v; }
    const tone = band > -45 && band >= peak - 3 && band > sum / n + 30;
    if (tone && !this.beepOn) { this.beeps.push(now); this.beeps = this.beeps.filter(t => now - t < 6000); }
    this.beepOn = tone;
    if (this.beeps.length >= 3 && now - this.lastSmoke > 60000) { this.lastSmoke = now; this.on({ type: 'smoke-alarm', level: 'red', text: 'RED ALARM: a smoke alarm is beeping (heard by the phone).', at: now, box: null }); }
  }
}
