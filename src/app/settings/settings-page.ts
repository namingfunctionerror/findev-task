import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { form, FormRoot } from '@angular/forms/signals';
import { ProducerService } from '../core/producer/producer-service';
import { Button } from '../shared/button/button';
import { withPeriod } from '../shared/formatting/formatting';
import { Panel } from '../shared/panel/panel';
import { NumberField } from './number-field/number-field';
import {
  rangeError,
  rangeHint,
  SETTING_RANGES,
  SettingsDraft,
  settingsSchema,
  toSettings,
} from './settings-form';

/**
 * Producer settings form. The form edits a draft that starts from the current
 * run's settings each time the page opens; only Apply turns it into a new run
 * (ADR 0013). Apply stays enabled: an invalid draft blocks it and shows every
 * field's error.
 */
@Component({
  selector: 'app-settings-page',
  imports: [Button, FormRoot, NumberField, Panel],
  templateUrl: './settings-page.html',
  styleUrl: './settings-page.css',
})
export class SettingsPage {
  private readonly producer = inject(ProducerService);

  protected readonly ranges = SETTING_RANGES;
  protected readonly rangeHint = rangeHint;
  protected readonly rangeError = rangeError;

  private readonly draft = signal<SettingsDraft>({ ...this.producer.settings() });
  protected readonly settings = form(this.draft, settingsSchema, {
    submission: {
      action: async () => {
        const settings = toSettings(this.draft());
        if (settings !== null) {
          this.producer.apply(settings);
          this.justApplied.set(true);
        }
        return undefined;
      },
    },
  });

  /** True right after a successful Apply; any edit of the draft resets it. */
  protected readonly justApplied = linkedSignal({ source: this.draft, computation: () => false });

  /** A failed Worker ignores Apply (ADR 0011), so the page says so. */
  protected readonly alert = computed(() => {
    const status = this.producer.status();
    if (status.state !== 'error' || status.phase !== 'init') return null;
    return `${withPeriod(status.message)} Reload the page to try again.`;
  });
}
