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

  /** Fires the Worker's `error` event, as when its script fails to load. */
  fail(message: string): void {
    this.onerror?.(new ErrorEvent('error', { message }));
  }
}
