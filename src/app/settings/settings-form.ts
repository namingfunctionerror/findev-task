import { schema, SchemaPath, validate } from '@angular/forms/signals';
import { ProducerSettings } from '../core/producer/producer-protocol';

/** Draft settings as the form holds them: an empty field is `null`. */
export type SettingsDraft = { [K in keyof ProducerSettings]: number | null };

/** Inclusive integer range of one setting. */
export interface SettingRange {
  /** Smallest allowed value. */
  min: number;
  /** Largest allowed value. */
  max: number;
}

/** Allowed ranges (docs/requirements.md §2). */
export const SETTING_RANGES: Readonly<Record<keyof ProducerSettings, SettingRange>> = {
  instrumentCount: { min: 1, max: 50 },
  updatesPerBatch: { min: 1, max: 1000 },
  batchIntervalMs: { min: 50, max: 2000 },
};

const format = new Intl.NumberFormat('en-US');

/** "Integer, 1–1,000": the hint shown under a valid field. */
export function rangeHint({ min, max }: SettingRange): string {
  return `Integer, ${format.format(min)}–${format.format(max)}`;
}

/** "Must be an integer from 1 to 1,000": the one error of an invalid field. */
export function rangeError({ min, max }: SettingRange): string {
  return `Must be an integer from ${format.format(min)} to ${format.format(max)}`;
}

function integerInRange(path: SchemaPath<number | null>, range: SettingRange): void {
  validate(path, ({ value }) => {
    const v = value();
    const ok = v !== null && Number.isInteger(v) && v >= range.min && v <= range.max;
    return ok ? undefined : { kind: 'range', message: rangeError(range) };
  });
}

/**
 * Validation rules for the settings form: every field is a required integer
 * within its range, and an invalid field has exactly one error.
 */
export const settingsSchema = schema<SettingsDraft>((path) => {
  integerInRange(path.instrumentCount, SETTING_RANGES.instrumentCount);
  integerInRange(path.updatesPerBatch, SETTING_RANGES.updatesPerBatch);
  integerInRange(path.batchIntervalMs, SETTING_RANGES.batchIntervalMs);
});

/** The draft as settings to apply, or `null` while a field is empty. */
export function toSettings(draft: SettingsDraft): ProducerSettings | null {
  const { instrumentCount, updatesPerBatch, batchIntervalMs } = draft;
  if (instrumentCount === null || updatesPerBatch === null || batchIntervalMs === null) {
    return null;
  }
  return { instrumentCount, updatesPerBatch, batchIntervalMs };
}
