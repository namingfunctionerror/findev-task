import { definePreview } from '@storybook/angular-vite';
import addonA11y from '@storybook/addon-a11y';
import addonDocs from '@storybook/addon-docs';
import { themes } from 'storybook/theming';

export default definePreview({
  addons: [addonA11y(), addonDocs()],
  parameters: {
    layout: 'padded',
    // The app is dark-only (src/styles/tokens.css), so the docs pages match it.
    docs: { theme: themes.dark },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
});
