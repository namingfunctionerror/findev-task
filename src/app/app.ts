import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

/** App shell: header with the brand and the main nav, and the routed page. */
@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <header class="app-header">
      <span class="brand">
        <span class="brand__logo" aria-hidden="true"></span>
        <span class="brand__name">Findev&ngsp;<span class="brand__suffix">Test</span></span>
      </span>
      <nav class="nav" aria-label="Main">
        <a
          class="nav__link"
          routerLink="/"
          routerLinkActive="nav__link--active"
          ariaCurrentWhenActive="page"
          [routerLinkActiveOptions]="{ exact: true }"
          >Dashboard</a
        >
        <a
          class="nav__link"
          routerLink="/settings"
          routerLinkActive="nav__link--active"
          ariaCurrentWhenActive="page"
          >Settings</a
        >
      </nav>
    </header>
    <main class="content">
      <router-outlet />
    </main>
  `,
  styleUrl: './app.css',
})
export class App {}
