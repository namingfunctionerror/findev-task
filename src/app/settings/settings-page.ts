import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { form, FormRoot } from '@angular/forms/signals';
import { ProducerService } from '../core/producer/producer-service';
import { RouterLink } from '@angular/router';
import { Button } from '../shared/button/button';
import { Panel } from '../shared/panel/panel';
import { producerErrorAlert } from '../shared/producer-error/producer-error';
import { NumberField } from '../shared/number-field/number-field';
import {
  rangeHint,
  SETTING_RANGES,
  SettingsDraft,
  settingsSchema,
  toSettings,
} from './settings-form';

/**
 * Producer settings form. The form edits a draft that starts from the current
 * run's settings each time the page opens; only Apply turns it into a new run
 * (ADR 0013). Apply stays enabled: an invalid draft blocks it, shows every
 * field's error and moves focus to the first invalid field.
 */
@Component({
  selector: 'app-settings-page',
  imports: [Button, FormRoot, NumberField, Panel, RouterLink],
  templateUrl: './settings-page.html',
  styles: `
    .settings {
      max-width: var(--size-form-max-width);
    }

    .settings__fields {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
      padding: var(--space-16);
    }

    .settings__footer {
      display: flex;
      align-items: center;
      gap: var(--space-16);
      padding: var(--space-12) var(--space-16);
      border-top: 1px solid var(--color-border);
    }

    .settings__note {
      margin: 0;
      font-size: var(--font-size-11);
      color: var(--color-text-secondary);
    }

    .settings__note a {
      color: var(--color-text);
    }
  `,
})
export class SettingsPage {
  private readonly producer = inject(ProducerService);

  protected readonly ranges = SETTING_RANGES;
  protected readonly rangeHint = rangeHint;

  private readonly draft = signal<SettingsDraft>({ ...this.producer.settings() });
  protected readonly settings = form(this.draft, settingsSchema, {
    submission: {
      action: async () => {
        const settings = toSettings(this.draft());
        if (settings !== null && this.alert() === null) {
          this.producer.apply(settings);
          this.justApplied.set(true);
        }
        return undefined;
      },
      // Moves focus to the first error, so a blocked Apply is not silent for keyboard and screen-reader users.
      onInvalid: (field) => field().errorSummary()[0]?.fieldTree().focusBoundControl(),
    },
  });

  /** True right after a valid Apply; any edit of the draft resets it. */
  private readonly justApplied = linkedSignal({ source: this.draft, computation: () => false });

  /**
   * A failed Worker or a trapped generator ignores Apply until a reload
   * (ADR 0011), so the page says so and Apply sends nothing while it is shown.
   * A run error is not shown: Apply fixes it.
   */
  protected readonly alert = computed(() => {
    const status = this.producer.status();
    if (status.state !== 'error' || status.phase === 'run') return null;
    return producerErrorAlert(status.message, status.phase);
  });

  /**
   * Confirms Apply only while the producer reports no error: Apply sends
   * nothing while a reload-only error is shown, and the Worker may answer the
   * new run with an error.
   */
  protected readonly confirmed = computed(
    () => this.justApplied() && this.producer.status().state !== 'error',
  );
}
