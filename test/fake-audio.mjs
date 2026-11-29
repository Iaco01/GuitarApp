// Minimal fake of the Web Audio API for the unit tests of the engines: nodes record how they are connected and what is scheduled on them.

export class FakeParam {
  constructor(v = 0) { this.value = v; this.events = []; }
  setValueAtTime(v, t) { this.events.push({ type: 'set', v, t }); return this; }
  linearRampToValueAtTime(v, t) { this.events.push({ type: 'lin', v, t }); return this; }
  exponentialRampToValueAtTime(v, t) { this.events.push({ type: 'exp', v, t }); return this; }
  setTargetAtTime(v, t, tau) { this.events.push({ type: 'target', v, t, tau }); return this; }
  cancelScheduledValues(t) { this.events = this.events.filter((e) => e.t < t); return this; }
}

class FakeNode {
  constructor(ctx, kind) { this.ctx = ctx; this.kind = kind; this.outs = []; ctx.nodes.push(this); }
  connect(n) { this.outs.push(n); return n; }
  disconnect() { this.outs = []; }
}

export class FakeContext {
  constructor({ sampleRate = 44100 } = {}) {
    this.sampleRate = sampleRate;
    this.currentTime = 0;
    this.state = 'running';
    this.nodes = [];
    this.destination = new FakeNode(this, 'destination');
  }
  _node(kind, params = {}, extra = {}) {
    const n = new FakeNode(this, kind);
    for (const [k, v] of Object.entries(params)) n[k] = new FakeParam(v);
    return Object.assign(n, extra);
  }
  createGain() { return this._node('gain', { gain: 1 }); }
  createDynamicsCompressor() { return this._node('comp', { threshold: 0, knee: 0, ratio: 0, attack: 0, release: 0 }); }
  createBiquadFilter() { return this._node('biquad', { frequency: 350, Q: 1, gain: 0 }, { type: 'lowpass' }); }
  createWaveShaper() { return this._node('shaper', {}, { curve: null, oversample: 'none' }); }
  createConvolver() { return this._node('conv', {}, { buffer: null, normalize: true }); }
  createOscillator() {
    const ctx = this;
    return this._node('osc', { frequency: 440 }, { started: [], stopped: [], start(t) { this.started.push(t); }, stop(t) { this.stopped.push(t); }, ctx });
  }
  createBuffer(ch, len, sr) { return fakeBuffer(len, sr, ch); }
  decodeAudioData(bytes) { return Promise.resolve(fakeBuffer(bytes.byteLength * 1000, this.sampleRate)); }
  createBufferSource() {
    return this._node('src', { playbackRate: 1, detune: 0 }, {
      buffer: null, started: [], stopped: [], onended: null,
      start(t, off = 0) { this.started.push({ t, off }); },
      stop(t) { this.stopped.push(t); },
    });
  }
  sources() { return this.nodes.filter((n) => n.kind === 'src'); }
}

export function fakeBuffer(len, sr = 44100, ch = 1) {
  return { length: len, sampleRate: sr, numberOfChannels: ch, duration: len / sr, getChannelData() { return new Float32Array(len); } };
}
