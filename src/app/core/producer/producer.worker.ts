/// <reference lib="webworker" />
/**
 * Entry point of the single producer Worker: wires the host to the real Wasm
 * generator, Worker messaging, a random seed per run (ADR 0007) and a
 * monotonic clock. All behavior lives in tested modules.
 */
import { ProducerHost } from './producer-host';
import { ProducerCommand } from './producer-protocol';
import { loadWasmGenerator } from './wasm-generator';

const host = new ProducerHost({
  loadGenerator: () => loadWasmGenerator(),
  post: (message) => postMessage(message),
  nextSeed: () => crypto.getRandomValues(new Uint32Array(1))[0],
  now: () => performance.now(),
});

addEventListener('message', (event: MessageEvent<ProducerCommand>) => {
  void host.handle(event.data);
});
