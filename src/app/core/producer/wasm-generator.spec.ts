import { readFileSync } from 'node:fs';
import { UPDATE_STRIDE } from '../market-update';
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
});
