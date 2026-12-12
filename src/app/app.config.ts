import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { ProducerService } from './core/producer/producer-service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    // Start the single producer at bootstrap, whatever page opens first (ADR 0009).
    provideAppInitializer(() => {
      inject(ProducerService);
    }),
  ],
};
