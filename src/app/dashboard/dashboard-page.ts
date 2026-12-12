import { Component, computed, inject } from '@angular/core';
import { ProducerService } from '../core/producer/producer-service';
import { Button } from '../shared/button/button';
import {
  imbalanceTone,
  ImbalancePipe,
  PricePipe,
  VolumePipe,
} from '../shared/formatting/formatting';
import { Panel } from '../shared/panel/panel';
import { ProducerStatus } from './producer-status/producer-status';

/** Live market table with the producer status and the Pause/Resume control. */
@Component({
  selector: 'app-dashboard-page',
  imports: [Button, Panel, ProducerStatus, PricePipe, VolumePipe, ImbalancePipe],
  templateUrl: './dashboard-page.html',
})
export class DashboardPage {
  protected readonly producer = inject(ProducerService);
  protected readonly imbalanceTone = imbalanceTone;

  protected readonly paused = computed(() => this.producer.status().state === 'paused');
  /** Pause/Resume works only while a run is running or paused. */
  protected readonly controlDisabled = computed(() => {
    const state = this.producer.status().state;
    return state === 'starting' || state === 'error';
  });

  /** The error line under the panel header: a stopped producer, or skipped batches. */
  protected readonly alert = computed(() => {
    const status = this.producer.status();
    if (status.state === 'error') {
      const hint =
        status.phase === 'init'
          ? 'Reload the page to try again.'
          : 'Apply settings to start a new run.';
      return `${withPeriod(status.message)} ${hint}`;
    }
    const dropped = this.producer.droppedBatches();
    if (dropped === 0) return null;
    const what = dropped === 1 ? 'batch failed and was skipped' : 'batches failed and were skipped';
    const last = this.producer.lastBatchError();
    return last === null ? `${dropped} ${what}.` : `${dropped} ${what}. Last error: ${last}`;
  });

  /** Text of the single row shown while there are no instrument rows. */
  protected readonly placeholder = computed(() =>
    this.producer.status().state === 'error' ? 'No data.' : 'Waiting for data…',
  );

  protected toggle(): void {
    if (this.paused()) this.producer.resume();
    else this.producer.pause();
  }
}

function withPeriod(message: string): string {
  return /[.!?]$/.test(message) ? message : `${message}.`;
}
