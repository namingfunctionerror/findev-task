import { ProducerCommand, ProducerMessage } from '../producer-protocol';
import { ProducerWorker } from '../producer-service';

/** Records commands and lets the test play the Worker's side. */
export class FakeWorker implements ProducerWorker {
  readonly posted: ProducerCommand[] = [];
  terminated = false;
  onmessage: ((event: MessageEvent<ProducerMessage>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;

  postMessage(command: ProducerCommand): void {
    this.posted.push(command);
  }

  terminate(): void {
    this.terminated = true;
  }

  /** Delivers a message as if the Worker had posted it. */
  emit(message: ProducerMessage): void {
    this.onmessage?.(new MessageEvent('message', { data: message }));
  }

  /**
   * Fires the Worker's `error` event: a plain `Event` without a message, as
   * browsers send when the script fails to load, or an `ErrorEvent` with the
   * message of an uncaught error.
   */
  fail(message?: string): void {
    this.onerror?.(
      message === undefined
        ? // What browsers really send, despite the DOM lib's `ErrorEvent` type.
          (new Event('error') as ErrorEvent)
        : new ErrorEvent('error', { message }),
    );
  }
}
