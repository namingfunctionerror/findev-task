import { readFileSync } from 'node:fs';
import { UPDATE_STRIDE } from '../market-update';
import { ProducerMessage, ProducerSettings } from './producer-protocol';
import { RunController } from './run-controller';
import { checkUpdateStride, loadWasmGenerator } from './wasm-generator';

/** The module `bun run build:wasm` compiled; `bun run test` builds it first. */
const wasmBytes = () => readFileSync('generator/pkg/generator_bg.wasm');

describe('Wasm generator loader', () => {
  it('[RUN-12] rejects a Wasm module whose update stride differs from the app layout', () => {
    expect(() => checkUpdateStride(UPDATE_STRIDE)).not.toThrow();
    expect(() => checkUpdateStride(8)).toThrow(
      'The generator writes 8 ints per update but the app reads 7; rebuild the Wasm module',
    );
  });

  it('[RUN-13] loads the compiled Wasm module, whose stride matches the app layout', async () => {
    const createGenerator = await loadWasmGenerator(wasmBytes());

    const generator = createGenerator(1, 3);
    expect(generator.symbols()).toHaveLength(3);
    expect(generator.nextBatch(10)).toHaveLength(10 * UPDATE_STRIDE);
    generator.free();
  });

  describe('errors of the compiled generator reach the run controller as readable messages', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    async function runWith(settings: ProducerSettings): Promise<ProducerMessage[]> {
      const messages: ProducerMessage[] = [];
      const controller = new RunController({
        createGenerator: await loadWasmGenerator(wasmBytes()),
        post: (m) => messages.push(m),
        nextSeed: () => 7,
        now: () => Date.now(),
      });
      controller.handle({ type: 'apply', runId: 1, settings });
      vi.advanceTimersByTime(settings.batchIntervalMs);
      return messages;
    }

    it('[RUN-21] reports an instrument count the Wasm constructor rejects with the Rust message', async () => {
      const messages = await runWith({
        instrumentCount: 0,
        updatesPerBatch: 100,
        batchIntervalMs: 500,
      });

      expect(messages).toEqual([
        {
          type: 'error',
          runId: 1,
          phase: 'run',
          message:
            'Settings rejected by the generator: instrument count must be between 1 and 50, got 0',
        },
      ]);
    });

    it('[RUN-22] drops a batch size the Wasm rejects and reports the Rust message', async () => {
      const messages = await runWith({
        instrumentCount: 2,
        updatesPerBatch: 1_001,
        batchIntervalMs: 500,
      });

      expect(messages.at(-1)).toMatchObject({
        type: 'snapshot',
        runId: 1,
        droppedBatches: 1,
        lastBatchError: 'batch size must be between 1 and 1000, got 1001',
      });
    });
  });
});
