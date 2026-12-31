// 候选与试听台共用同一张混音图。每个上下文先等待 SA.AudioMix.prepare，再创建声音实例。
(() => {
  'use strict';
  const processor = 'sa-true-peak-v1';
  const latency = 160;

  // 同源文件也作为音频工作线程模块加载。双声道联动，保留原采样，只在检测支路插值。
  if (typeof AudioWorkletProcessor !== 'undefined') {
    // 四倍过采样。整数相位直接取样，另三相用 32 抽头 Blackman 窗 sinc，逐相校正直流。
    const kernels = [0.25, 0.5, 0.75].map(phase => {
      const taps = Float64Array.from({ length: 32 }, (_, i) => {
        const x = Math.PI * (i - 15 - phase);
        return Math.sin(x) / x * (0.42 + 0.5 * Math.cos(x / 16) + 0.08 * Math.cos(x / 8));
      });
      const sum = taps.reduce((a, b) => a + b);
      return taps.map(value => value / sum);
    });
    class PeakGuard extends AudioWorkletProcessor {
      constructor() {
        super();
        this.left = new Float32Array(512);
        this.right = new Float32Array(512);
        this.gains = new Float64Array(512).fill(1);
        this.sum = 96;
        this.pos = 0;
        this.gain = 1;
        this.restore = 1 - Math.exp(-1 / (sampleRate * 0.14));
        this.active = true;
        this.port.onmessage = () => { this.active = false; };
      }
      process(inputs, outputs) {
        if (!this.active) return false;
        const [l, r = l] = inputs[0], [a, b] = outputs[0];
        const { left, right, gains } = this;
        for (let i = 0; i < a.length; i++) {
          const n = this.pos++, j = n & 511;
          left[j] = Number.isFinite(l?.[i]) ? l[i] : 0;
          right[j] = Number.isFinite(r?.[i]) ? r[i] : 0;
          let peak = Math.max(Math.abs(left[(n - 16) & 511]), Math.abs(right[(n - 16) & 511]));
          for (let p = 0; p < 3; p++) {
            let x = 0, y = 0;
            const h = kernels[p];
            for (let k = 0; k < 32; k++) {
              const index = (n - 31 + k) & 511;
              x += h[k] * left[index];
              y += h[k] * right[index];
            }
            peak = Math.max(peak, Math.abs(x), Math.abs(y));
          }
          // −2.4 dBTP 起限，为接近奈奎斯特频率的长核重建留量。峰前平滑 96 帧，峰后保持 192 帧再释放。
          // 即使下一拍更重，也在其插值窗到来前完成衰减，不逐样本截波。
          const target = peak > 0.7585776 ? 0.7585776 / peak : 1;
          if (target < this.gain) {
            this.gain = target;
            this.hold = n + 192;
          } else if (n >= this.hold) {
            // 极端叠加时增益可能低于 0.02。用相对释放限制回升，避免前视窗内绝对步长超过增益自身。
            this.gain = Math.min(target, this.gain + Math.min(this.gain, 1 - this.gain) * this.restore);
          }
          gains[j] = this.gain;
          this.sum += this.gain - gains[(n - 96) & 511];
          const out = (n - latency) & 511;
          a[i] = left[out] * (this.sum / 96);
          b[i] = right[out] * (this.sum / 96);
        }
        return true;
      }
    }
    registerProcessor(processor, PeakGuard);
    return;
  }

  const SA = globalThis.SA ||= {};
  const src = globalThis.document?.currentScript?.src;
  const ready = new WeakMap();
  function prepare(ctx, url = src) {
    if (!ready.has(ctx)) ready.set(ctx, ctx.audioWorklet.addModule(url));
    return ready.get(ctx);
  }

  // 各轨的声部数与同源同动作冷却（秒）。持续声通过参数更新，不占新名额。
  const limits = { focus: [4, 0.045], feedback: [8, 0.055], ui: [4, 0.045], crowd: [10, 0.09],
    ambience: [2, 0.25], music: [2, 0], stinger: [1, 0] };
  // 全场上限按已排程的发声节点计算。主曲交接与乐句留在最高档，其余在轨内按动作和远近排序。
  const budget = 18;
  const rank = { crowd: 0, ambience: 1.5, feedback: 2, ui: 6, focus: 7, music: 12, stinger: 12 };
  const ducks = {
    focus: { targetsDb: { music: -3, crowd: -4, ambience: -3 }, attackMs: 12, holdMs: 100, releaseMs: 360 },
    stinger: { targetsDb: { music: -7, crowd: -2, ambience: -2 }, attackMs: 45, releaseMs: 500 },
  };
  const linear = db => 10 ** (db / 20);
  function spaceFor(id = '') {
    const key = id.replace(/^generated:/, '');
    if (/^(mine|tunnel|pithead|channel|karst|hoist|deep)$/.test(key)) return 'tunnel';
    if (/^(yard|parade|clock|tower|crystal|engine|pumphouse|artery|retort|foundry|garage)$/.test(key)) return 'hall';
    return 'open';
  }

  // 各轨单独卷积，返回声一起经过该轨推子。稀疏交错的早反射后接逐渐扩散、变暗的尾声。
  // 响应只由空间参数决定，不调用游戏随机源，也不能单独用作音色。
  function impulse(ctx, space) {
    const [first, length, level, count, blur] = {
      open: [0.044, 0.31, 0.095, 13, 3],
      hall: [0.063, 1.03, 0.16, 720, 4],
      tunnel: [0.014, 0.67, 0.18, 460, 9],
    }[space];
    const ir = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < count; i++) {
        const u = i / count, dt = first + (length - first) * Math.sqrt(u) * (0.85 + 0.14 * Math.sin(91 * i + ch));
        const index = Math.floor((dt + ch * 0.003) * ctx.sampleRate);
        const width = 1 + Math.floor(blur * Math.sqrt(u));
        const weight = level * Math.cos(35 * i + ch * 0.7) * Math.exp(-5 * Math.sqrt(u)) / width;
        for (let j = 0; j < width; j++) data[index + j] += weight;
      }
    }
    return ir;
  }

  // 给两条分段线性包络取逐点最小值。补齐交点，连续触发不叠乘，任意预排顺序都保留较深一轨。
  function envelope(a, b, now) {
    const knots = new Set([now]);
    for (const line of [a, b]) for (const [time] of line) if (time > now) knots.add(time);
    function reader(line) {
      let i = 0;
      return t => {
        while (i < line.length && line[i][0] < t) ++i;
        if (!i || i === line.length) return line[i]?.[0] === t ? line[i][1] : 1;
        const [x, v] = line[i - 1], [y, w] = line[i];
        return v + (w - v) * (t - x) / (y - x);
      };
    }
    const left = reader(a), right = reader(b), result = [];
    let prev, l, r;
    for (const time of [...knots].sort((x, y) => x - y)) {
      const x = left(time), y = right(time);
      if ((l - r) * (x - y) < 0) {
        const f = (l - r) / (l - r + y - x);
        result.push([prev + f * (time - prev), l + f * (x - l)]);
      }
      result.push([time, Math.min(x, y)]);
      prev = time; l = x; r = y;
    }
    return result;
  }

  /** 七轨的输入、独奏推子、设置音量与闪避包络相互独立，最后统一限峰。 */
  function create(ctx, { destination = ctx.destination, space = 'open', field } = {}) {
    const guard = new AudioWorkletNode(ctx, processor, { outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
    guard.connect(destination);
    // 实战的原有分镜门和耳压只接现场与人群。巨炮、播报、按钮与乐曲保留各自已校准的干声。
    field?.output.connect(guard);
    const tracks = {}, voices = new Set(), recent = new Map();
    let disposed = false, room;
    for (const bus of Object.keys(limits)) {
      const input = ctx.createGain(), duck = ctx.createGain(), solo = ctx.createGain(), volume = ctx.createGain();
      const onsite = field && (bus === 'crowd' || bus === 'ambience');
      input.connect(duck).connect(solo).connect(volume).connect(onsite ? field.input : guard);
      tracks[bus] = { input, duck, solo, volume, pulses: { focus: [], stinger: [] } };
    }
    function setSpace(next, flush = false) {
      if (disposed || (!flush && next === room)) return;
      room = next;
      const response = impulse(ctx, room);
      for (const bus of ['focus', 'feedback', 'crowd', 'ambience']) {
        const track = tracks[bus];
        if (track.wet) {
          track.input.disconnect(track.wet);
          track.wet.disconnect();
        }
        track.wet = ctx.createConvolver();
        track.wet.normalize = false;
        track.wet.buffer = response;
        track.input.connect(track.wet).connect(track.duck);
      }
    }
    setSpace(space);
    function setBus(bus, gain, at = ctx.currentTime) {
      tracks[bus].solo.gain.setValueAtTime(Math.max(0, Math.min(1, gain)), at);
    }
    function update(track, line, now) {
      const param = track.duck.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(line[0][1], now);
      for (let i = 1; i < line.length; i++) param.linearRampToValueAtTime(line[i][1], line[i][0]);
    }
    function trigger(kind, at = ctx.currentTime, duration = 0) {
      const spec = ducks[kind], now = ctx.currentTime;
      at = Math.max(now, at);
      const low = at + spec.attackMs / 1000;
      const hold = spec.holdMs == null ? Math.max(low, at + duration) : low + spec.holdMs / 1000;
      for (const [bus, db] of Object.entries(spec.targetsDb)) {
        const track = tracks[bus], v = linear(db);
        const pulse = [[at, 1], [low, v], [hold, v], [hold + spec.releaseMs / 1000, 1]];
        const p = track.pulses;
        p[kind] = envelope(p[kind], pulse, now);
        update(track, envelope(p.focus, p.stinger, now), now);
      }
    }
    // 早停时只撤销对应的未来段。另一轨仍按原时钟继续，不会在末击尚未恢复时跳回满幅。
    function cancel(kind) {
      const now = ctx.currentTime;
      for (const bus of Object.keys(ducks[kind].targetsDb)) {
        const track = tracks[bus], p = track.pulses;
        const value = envelope(p[kind], [], now)[0][1];
        p[kind] = [[now, value], [now + ducks[kind].releaseMs / 1000, 1]];
        update(track, envelope(p.focus, p.stinger, now), now);
      }
    }
    // 以动作、声源和实际起点合并。名额被抢时先停止旧声，不能等异步 ended 才释放。
    function reserve(bus, id, priority, at, stop, cost = 1) {
      const [max, gap] = limits[bus], now = ctx.currentTime;
      for (const [key, end] of recent) if (end <= now) recent.delete(key);
      const key = bus + '/' + id;
      if (disposed || at < recent.get(key)) return null;
      const score = rank[bus] + priority;
      let n = 0, total = cost, victim;
      for (const v of voices) {
        total += v.cost;
        if (v.bus !== bus) continue;
        n++;
        if (v.score < score && (!victim || v.score < victim.score)) victim = v;
      }
      // 先试算同轨与全场需要让出的名额。整组放不下时不抢半组，也不打断原本还在响的声音。
      const cuts = [];
      if (n >= max) {
        if (!victim) return null;
        cuts.push(victim);
        total -= victim.cost;
      }
      while (total > budget) {
        let next;
        for (const v of voices) {
          if (v.score >= score || (next && next.score <= v.score) || cuts.includes(v)) continue;
          next = v;
        }
        if (!next) return null;
        cuts.push(next);
        total -= next.cost;
      }
      for (const v of cuts) { v.stop(); voices.delete(v); }
      const slot = { bus, score, stop, cost };
      voices.add(slot);
      if (gap) recent.set(key, at + gap);
      // 淡出不提前归还，若下一击确需名额可先收束残声。持续声跟随本次现场力度调整顺位。
      const free = () => voices.delete(slot);
      free.retire = () => { slot.score = -Infinity; };
      free.update = value => { slot.score = rank[bus] + value; };
      return free;
    }
    function reset() {
      recent.clear();
      setSpace(room, true);
      const now = ctx.currentTime;
      for (const bus of ['music', 'ambience', 'crowd']) {
        tracks[bus].pulses = { focus: [], stinger: [] };
        update(tracks[bus], [[now, 1]], now);
      }
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      for (const voice of voices) voice.stop();
      voices.clear();
      for (const track of Object.values(tracks)) for (const node of Object.values(track)) node?.disconnect?.();
      guard.disconnect();
      field?.output.disconnect(guard);
      guard.port.postMessage(0);
      guard.port.close();
    }
    return { input: bus => tracks[bus].input, trigger, cancel, setSpace, setBus, dispose, reserve, reset,
      stopBus(bus) { for (const voice of voices) if (voice.bus === bus) voice.stop(); },
      volume: bus => tracks[bus].volume.gain, count: bus => [...voices].filter(v => v.bus === bus).length };
  }
  SA.AudioMix = { prepare, create, limits, spaceFor, linear, latency, budget };
})();
