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
      gap: 1rem;
      padding: 1rem;
      border-bottom: 1px solid #d0d0d0;
    }
    a {
      color: #1a4fa0;
    }
    a.active {
      font-weight: 600;
    }
    main {
      padding: 1rem;
    }
  `,
})
export class App {}
