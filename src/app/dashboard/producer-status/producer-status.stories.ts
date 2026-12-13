import preview from '../../../../.storybook/preview';
import { ProducerStatus as Status } from '../../core/producer/producer-service';
import { ProducerStatus } from './producer-status';

type State = Status['state'];

function status(state: State): Status {
  return state === 'error' ? { state, phase: 'run', message: 'Generator failed' } : { state };
}

const meta = preview.type<{ args: { state: State } }>().meta({
  title: 'Design system/Producer status',
  component: ProducerStatus,
  tags: ['autodocs'],
  args: { state: 'running' },
  argTypes: {
    state: { control: 'inline-radio', options: ['starting', 'running', 'paused', 'error'] },
  },
  render: ({ state }) => ({
    props: { status: status(state) },
    template: `<app-producer-status [status]="status" />`,
  }),
});

export const Starting = meta.story({ args: { state: 'starting' } });
export const Running = meta.story({ args: { state: 'running' } });
export const Paused = meta.story({ args: { state: 'paused' } });
export const Failed = meta.story({ args: { state: 'error' } });
