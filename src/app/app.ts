import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <header>
      <nav aria-label="Main">
        <a
          routerLink="/"
          routerLinkActive="active"
          ariaCurrentWhenActive="page"
          [routerLinkActiveOptions]="{ exact: true }"
          >Dashboard</a
        >
        <a routerLink="/settings" routerLinkActive="active" ariaCurrentWhenActive="page"
          >Settings</a
        >
      </nav>
    </header>
    <main>
      <router-outlet />
    </main>
  `,
  styles: `
    nav {
      display: flex;
      gap: var(--space-16);
      padding: var(--space-16) var(--space-20);
      background: var(--color-surface);
      border-bottom: 1px solid var(--color-border);
    }
    a {
      color: var(--color-text-secondary);
    }
    a.active {
      color: var(--color-text);
    }
    main {
      padding: var(--space-20);
    }
  `,
})
export class App {}
