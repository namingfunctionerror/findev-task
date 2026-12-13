import { ProducerErrorPhase } from '../../core/producer/producer-protocol';
import { withPeriod } from '../formatting/formatting';

/** What the user can do after each kind of producer error (ADR 0008, ADR 0011). */
const ERROR_HINTS: Readonly<Record<ProducerErrorPhase, string>> = {
  init: 'Reload the page to try again.',
  run: 'Apply settings to start a new run.',
  fatal: 'Reload the page to start a new run.',
};

/** The alert line for a producer error: the message, then what to do about it. */
export function producerErrorAlert(message: string, phase: ProducerErrorPhase): string {
  return `${withPeriod(message)} ${ERROR_HINTS[phase]}`;
}
