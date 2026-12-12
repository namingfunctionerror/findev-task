/// <reference lib="webworker" />
/**
 * Entry point of the single producer Worker: wires the host to the real Wasm
 * generator, Worker messaging, a random seed per run (ADR 0007) and a
 * monotonic clock. The logic behind it is unit-tested; this wiring is checked
 * by `tsc -p tsconfig.worker.json` (in `bun run build:app`). `ProducerService`
 * creates this Worker once per application.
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
  // because handle returns Promise
  void host.handle(event.data);
});
