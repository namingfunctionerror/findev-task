import { producerErrorAlert } from './producer-error';

describe('producerErrorAlert', () => {
  it('[UI-51] adds what the user can do to the error, one hint per phase', () => {
    expect(producerErrorAlert('Wasm failed to load', 'init')).toBe(
      'Wasm failed to load. Reload the page to try again.',
    );
    expect(producerErrorAlert('Rejected settings.', 'run')).toBe(
      'Rejected settings. Apply settings to start a new run.',
    );
    expect(producerErrorAlert('Wasm trap', 'fatal')).toBe(
      'Wasm trap. Reload the page to start a new run.',
    );
  });
});
