import { Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldTree, form } from '@angular/forms/signals';
import { DEFAULT_SETTINGS } from '../core/producer/producer-protocol';
import { SettingsDraft, settingsSchema } from './settings-form';

function settingsForm(draft: SettingsDraft) {
  const injector = TestBed.inject(Injector);
  return form(signal(draft), settingsSchema, { injector });
}

function messages(field: FieldTree<number | null>): (string | undefined)[] {
  return field()
    .errors()
    .map((e) => e.message);
}

describe('settings validation', () => {
  it('[SET-01] accepts the default settings', () => {
    const f = settingsForm({ ...DEFAULT_SETTINGS });

    expect(f().valid()).toBe(true);
  });

  it('[SET-02] accepts both ends of every allowed range', () => {
    const low = settingsForm({ instrumentCount: 1, updatesPerBatch: 1, batchIntervalMs: 50 });
    const high = settingsForm({
      instrumentCount: 50,
      updatesPerBatch: 1000,
      batchIntervalMs: 2000,
    });

    expect(low().valid()).toBe(true);
    expect(high().valid()).toBe(true);
  });

  it('[SET-03] rejects a value just outside the range with the range in the message', () => {
    const below = settingsForm({ instrumentCount: 0, updatesPerBatch: 0, batchIntervalMs: 49 });
    const above = settingsForm({
      instrumentCount: 51,
      updatesPerBatch: 1001,
      batchIntervalMs: 2001,
    });

    for (const f of [below, above]) {
      expect(messages(f.instrumentCount)).toEqual(['Must be an integer from 1 to 50']);
      expect(messages(f.updatesPerBatch)).toEqual(['Must be an integer from 1 to 1,000']);
      expect(messages(f.batchIntervalMs)).toEqual(['Must be an integer from 50 to 2,000']);
    }
  });

  it('[SET-04] rejects a fractional value inside the range', () => {
    const f = settingsForm({ instrumentCount: 2.5, updatesPerBatch: 100, batchIntervalMs: 500 });

    expect(messages(f.instrumentCount)).toEqual(['Must be an integer from 1 to 50']);
  });

  it('[SET-05] rejects an empty field', () => {
    const f = settingsForm({ instrumentCount: 5, updatesPerBatch: null, batchIntervalMs: 500 });

    expect(messages(f.updatesPerBatch)).toEqual(['Must be an integer from 1 to 1,000']);
    expect(f().valid()).toBe(false);
  });

  it('[SET-06] reports an error only on the field that is wrong', () => {
    const f = settingsForm({ instrumentCount: 5, updatesPerBatch: 100, batchIntervalMs: 20 });

    expect(f.instrumentCount().valid()).toBe(true);
    expect(f.updatesPerBatch().valid()).toBe(true);
    expect(f.batchIntervalMs().valid()).toBe(false);
    expect(f().valid()).toBe(false);
  });
});
