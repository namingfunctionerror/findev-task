import { ProducerMessage, ProducerSettings } from './producer-protocol';
import { ProducerHost } from './producer-host';
import { BatchGenerator } from './run-controller';

const SETTINGS: ProducerSettings = {
  instrumentCount: 2,
  updatesPerBatch: 10,
  batchIntervalMs: 500,
};

const stubGenerator: BatchGenerator = {
  nextBatch: (size) => new Int32Array(size * 7),
  symbols: () => ['ALFA', 'BETA'],
  free: () => undefined,
};

/** A promise the test resolves or rejects by hand. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup() {
  const messages: ProducerMessage[] = [];
  const load = deferred<(seed: number, instrumentCount: number) => BatchGenerator>();
  const host = new ProducerHost({
    loadGenerator: () => load.promise,
    post: (m) => messages.push(m),
    nextSeed: () => 1,
    now: () => 0,
  });
  return { host, messages, load };
}

describe('ProducerHost', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('[RUN-10] runs commands that arrive while the generator loads, in order, once it is loaded', async () => {
    const t = setup();

    const applied = t.host.handle({ type: 'apply', runId: 1, settings: SETTINGS });
    const paused = t.host.handle({ type: 'pause', runId: 1 });
    expect(t.messages).toEqual([]);
    t.load.resolve(() => stubGenerator);
    await Promise.all([applied, paused]);

    expect(t.messages.map((m) => [m.type, m.runId, m.type === 'status' ? m.state : ''])).toEqual([
      ['status', 1, 'running'],
      ['snapshot', 1, ''],
      ['snapshot', 1, ''],
      ['status', 1, 'paused'],
    ]);
  });

  it('[RUN-11] answers every command with an init error when the generator fails to load', async () => {
    const t = setup();

    t.load.reject(new Error('404 Not Found'));
    await t.host.handle({ type: 'apply', runId: 1, settings: SETTINGS });
    await t.host.handle({ type: 'apply', runId: 2, settings: SETTINGS });

    expect(t.messages).toEqual([
      {
        type: 'error',
        runId: 1,
        phase: 'init',
        message: 'Failed to load the market data generator: 404 Not Found',
      },
      {
        type: 'error',
        runId: 2,
        phase: 'init',
        message: 'Failed to load the market data generator: 404 Not Found',
      },
    ]);
  });
});
