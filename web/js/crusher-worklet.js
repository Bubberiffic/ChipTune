// Bit-depth + sample-rate reducer ("bitcrusher") for that crunchy 8-bit edge.
class MMCrusher extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'bits', defaultValue: 16, minValue: 1, maxValue: 16, automationRate: 'k-rate' },
      { name: 'reduce', defaultValue: 1, minValue: 1, maxValue: 64, automationRate: 'k-rate' },
    ];
  }
  constructor() {
    super();
    this.ph = [0, 0];
    this.hold = [0, 0];
  }
  process(inputs, outputs, params) {
    const inp = inputs[0];
    const out = outputs[0];
    const bits = params.bits[0];
    const red = params.reduce[0];
    for (let c = 0; c < out.length; c++) {
      const o = out[c];
      const i = inp && inp.length ? inp[Math.min(c, inp.length - 1)] : null;
      if (!i) { o.fill(0); continue; }
      if (bits >= 15.99 && red <= 1.001) { o.set(i); continue; }
      const step = Math.pow(0.5, bits - 1);
      let ph = this.ph[c], hold = this.hold[c];
      for (let n = 0; n < o.length; n++) {
        ph += 1;
        if (ph >= red) {
          ph -= red;
          hold = bits >= 15.99 ? i[n] : step * Math.round(i[n] / step);
        }
        o[n] = hold;
      }
      this.ph[c] = ph; this.hold[c] = hold;
    }
    return true;
  }
}
registerProcessor('mm-crusher', MMCrusher);
