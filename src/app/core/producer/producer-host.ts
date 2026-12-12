import { ProducerCommand } from './producer-protocol';
import { RunController, RunControllerDeps } from './run-controller';

/** What the Worker host needs; `loadGenerator` replaces the ready-made factory. */
export interface ProducerHostDeps extends Omit<RunControllerDeps, 'createGenerator'> {
  /** Loads the generator once and resolves to its factory. */
  loadGenerator(): Promise<RunControllerDeps['createGenerator']>;
}

/**
 * The Worker side of the producer: loads the generator once, then passes
 * every command to the run controller in arrival order. Commands that arrive
 * while loading wait for it; if loading fails, each command is answered with
 * an init error for its run.
 */
export class ProducerHost {
  private readonly controller: Promise<RunController>;

  constructor(private readonly deps: ProducerHostDeps) {
    this.controller = deps
      .loadGenerator()
      .then((createGenerator) => new RunController({ ...deps, createGenerator }));
    // Each command handles the failure; this only marks the rejection as observed.
    this.controller.catch(() => undefined);
  }

  /** Executes a command once the generator is loaded; resolves when done. */
  handle(command: ProducerCommand): Promise<void> {
    return this.controller.then(
      (controller) => controller.handle(command),
      (error: unknown) =>
        this.deps.post({
          type: 'error',
          runId: command.runId,
          phase: 'init',
          message: `Failed to load the market data generator: ${errorMessage(error)}`,
        }),
    );
  }
}

/** Readable text of anything thrown. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
