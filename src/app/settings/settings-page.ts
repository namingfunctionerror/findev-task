import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { form, FormRoot } from '@angular/forms/signals';
import { ERROR_HINTS } from '../core/producer/error-message';
import { ProducerService } from '../core/producer/producer-service';
import { RouterLink } from '@angular/router';
import { Button } from '../shared/button/button';
import { withPeriod } from '../shared/formatting/formatting';
import { Panel } from '../shared/panel/panel';
import { NumberField } from '../shared/number-field/number-field';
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

  /** True right after a valid Apply; any edit of the draft resets it. */
  private readonly justApplied = linkedSignal({ source: this.draft, computation: () => false });

  /**
   * A failed Worker or a trapped generator ignores Apply until a reload
   * (ADR 0011), so the page says so. A run error is not shown: Apply fixes it.
   */
  protected readonly alert = computed(() => {
    const status = this.producer.status();
    if (status.state !== 'error' || status.phase === 'run') return null;
    return `${withPeriod(status.message)} ${ERROR_HINTS[status.phase]}`;
  });

  /**
   * Confirms Apply only while no error says the run cannot start: a failed
   * Worker ignores Apply, and a trapped generator answers it with an error.
   */
  protected readonly confirmed = computed(() => this.justApplied() && this.alert() === null);
}
