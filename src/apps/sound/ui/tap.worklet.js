/* Hands every block of the microphone to the page and nothing to the loudspeaker. */
class Tap extends AudioWorkletProcessor {
  process([input]) {
    if (input[0]) this.port.postMessage(input[0].slice());
    return true;
  }
}
registerProcessor('sound-tap', Tap);
