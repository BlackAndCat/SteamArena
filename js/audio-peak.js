// 七轨主输出的音频工作线程。双声道联动，保留原采样，只在检测支路插值。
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
  constructor({ processorOptions }) {
    super();
    this.latency = processorOptions.latency;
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
      const out = (n - this.latency) & 511;
      a[i] = left[out] * (this.sum / 96);
      b[i] = right[out] * (this.sum / 96);
    }
    return true;
  }
}
registerProcessor('sa-true-peak-v1', PeakGuard);
