import preview from '../../../../.storybook/preview';
import { fn } from 'storybook/test';
import { Button } from './button';

interface ButtonArgs {
  label: string;
  variant: 'primary' | 'secondary';
  disabled: boolean;
  click: () => void;
}

const meta = preview.type<{ args: ButtonArgs }>().meta({
  title: 'Design system/Button',
  component: Button,
  tags: ['autodocs'],
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'secondary'] },
  },
  args: { label: 'Apply', variant: 'primary', disabled: false, click: fn() },
  render: (args) => ({
    props: args,
    template: `<button appButton type="button" [variant]="variant" [disabled]="disabled" (click)="click()">{{ label }}</button>`,
  }),
});

export const Primary = meta.story();

export const Secondary = meta.story({ args: { label: 'Pause', variant: 'secondary' } });

export const Disabled = meta.story({ args: { disabled: true } });

/** An icon goes inside as content, hidden from screen readers. */
export const WithIcon = meta.story({
  args: { label: 'Resume', variant: 'secondary' },
  render: (args) => ({
    props: args,
    template: `<button appButton type="button" [variant]="variant" [disabled]="disabled" (click)="click()"><span aria-hidden="true">▶</span>{{ label }}</button>`,
  }),
});
