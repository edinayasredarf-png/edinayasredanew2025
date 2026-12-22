// Mono 16 kHz. Keep a short pre-roll so initial consonants survive the gate.
class Voice extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Int16Array(96000);
    this.size = this.silence = this.voiced = 0;
  }
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    const loud = channel.some(x=>Math.abs(x)>0.022);
    if (loud) {
      this.voiced += channel.length;
      this.silence = 0;
    } else this.silence += channel.length;
    for (const x of channel) this.samples[this.size++] = Math.max(-32768, Math.min(32767,x*32768));
    if (this.size >= 95872 || this.silence >= 5120) {
      if (this.voiced >= 1024) {
        const pcm = this.samples.slice(0,this.size);
        this.port.postMessage(pcm,[pcm.buffer]);
      }
      this.samples.copyWithin(0,this.size-2048,this.size);
      this.size = 2048;
      this.silence = this.voiced = 0;
    }
    return true;
  }
}
registerProcessor("voice",Voice);
