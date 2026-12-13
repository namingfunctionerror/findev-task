import preview from '../../../../.storybook/preview';
import { Button } from '../button/button';
import { Panel } from './panel';

const meta = preview.meta({
  title: 'Design system/Panel',
  component: Panel,
  tags: ['autodocs'],
  args: { heading: 'Market', error: null, warning: null },
  render: (args) => ({
    props: args,
    moduleMetadata: { imports: [Button] },
    template: `
      <app-panel [heading]="heading" [error]="error" [warning]="warning">
        <button appButton panelActions variant="secondary" type="button">Pause</button>
        <p style="margin: 0">Panel body: any content goes here.</p>
      </app-panel>
    `,
  }),
});

export const Default = meta.story();

export const WithError = meta.story({
  args: { error: 'Generator failed. Reload the page to try again.' },
});

export const WithWarning = meta.story({
  args: { warning: '3 batches were dropped because the page could not keep up.' },
});
