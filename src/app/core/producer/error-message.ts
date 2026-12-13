import { ProducerErrorPhase } from './producer-protocol';

/** Readable text of anything thrown. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** What the user can do after each kind of producer error (ADR 0008, ADR 0011). */
export const ERROR_HINTS: Readonly<Record<ProducerErrorPhase, string>> = {
  init: 'Reload the page to try again.',
  run: 'Apply settings to start a new run.',
  fatal: 'Reload the page to start a new run.',
};
