import init, { InitInput, Producer, updateStride } from '../../../../generator/pkg/generator';
import { UPDATE_STRIDE } from '../market-update';
import { RunControllerDeps } from './run-controller';

/** Where the build serves the compiled generator (ADR 0003). */
export const WASM_URL = '/wasm/generator_bg.wasm';

/** Throws when the Wasm module encodes updates with a different stride than the app decodes. */
export function checkUpdateStride(wasmStride: number): void {
  if (wasmStride !== UPDATE_STRIDE) {
    throw new Error(
      `The generator writes ${wasmStride} ints per update but the app reads ${UPDATE_STRIDE}; rebuild the Wasm module`,
    );
  }
}

/**
 * Instantiates the Wasm generator, checks its update layout and resolves to a
 * factory for one producer per run. Rejects when loading or the check fails.
 */
export async function loadWasmGenerator(
  source: InitInput = WASM_URL,
): Promise<RunControllerDeps['createGenerator']> {
  await init({ module_or_path: source });
  checkUpdateStride(updateStride());
  return (seed, instrumentCount) => new Producer(seed, instrumentCount);
}
