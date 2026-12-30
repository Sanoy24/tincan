// Batches microphone audio into 100 ms chunks for the speech worker.
class Capture extends AudioWorkletProcessor {
  #chunk = new Float32Array(sampleRate / 10);
  #length = 0;

  process([input]) {
    const channel = input[0];
    if (!channel) return true;
    let read = 0;
    while (read < channel.length) {
      const part = channel.subarray(read, read + this.#chunk.length - this.#length);
      this.#chunk.set(part, this.#length);
      this.#length += part.length;
      read += part.length;
      if (this.#length === this.#chunk.length) {
        this.port.postMessage(this.#chunk, [this.#chunk.buffer]);
        this.#chunk = new Float32Array(sampleRate / 10);
        this.#length = 0;
      }
    }
    return true;
  }
}

registerProcessor("capture", Capture);
