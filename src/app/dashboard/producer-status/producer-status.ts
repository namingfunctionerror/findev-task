import { Component, computed, input } from '@angular/core';
import { ProducerStatus as Status } from '../../core/producer/producer-service';

const LABELS: Record<Status['state'], string> = {
  starting: 'Starting…',
  running: 'Running',
  paused: 'Paused',
  error: 'Error',
};

/** "Producer" label, a state indicator and the state name, in a polite live region. */
@Component({
  selector: 'app-producer-status',
  template: `
    <span class="status" aria-live="polite">
      <!-- &ngsp; keeps a space so screen readers hear "Producer Running", not one word. -->
      <span class="status__label">Producer</span>&ngsp;
      <span [class]="indicatorClass()" aria-hidden="true"></span>
      <span>{{ label() }}</span>
    </span>
  `,
  styleUrl: './producer-status.css',
})
export class ProducerStatus {
  /** What the producer is doing now. */
  readonly status = input.required<Status>();

  protected readonly label = computed(() => LABELS[this.status().state]);
  protected readonly indicatorClass = computed(() => {
    const state = this.status().state;
    const modifier = state === 'starting' ? 'spinner' : state;
    return `status__indicator status__indicator--${modifier}`;
  });
}
