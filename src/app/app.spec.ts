import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { App } from './app';
import { routes } from './app.routes';

function heading(harness: RouterTestingHarness): string | undefined {
  return harness.routeNativeElement?.querySelector('h1')?.textContent?.trim();
}

describe('App routing', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
  });

  it('[APP-01] opens the dashboard at the root URL', async () => {
    const harness = await RouterTestingHarness.create('/');

    expect(heading(harness)).toBe('Dashboard');
    expect(TestBed.inject(Title).getTitle()).toBe('Dashboard | Findev');
  });

  it('[APP-02] opens the settings page at /settings', async () => {
    const harness = await RouterTestingHarness.create('/settings');

    expect(heading(harness)).toBe('Settings');
    expect(TestBed.inject(Title).getTitle()).toBe('Settings | Findev');
  });

  it('[APP-03] redirects an unknown URL to the dashboard', async () => {
    const harness = await RouterTestingHarness.create('/no-such-page');

    expect(TestBed.inject(Router).url).toBe('/');
    expect(heading(harness)).toBe('Dashboard');
  });
});

@Component({ template: '' })
class EmptyPage {}

describe('App shell', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([
          { path: '', component: EmptyPage },
          { path: 'settings', component: EmptyPage },
        ]),
      ],
    });
  });

  function navLinks(root: HTMLElement): HTMLAnchorElement[] {
    return Array.from(root.querySelectorAll<HTMLAnchorElement>('nav a'));
  }

  it('[APP-04] renders nav links to the dashboard and the settings page', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    const links = navLinks(fixture.nativeElement as HTMLElement).map((a) => ({
      text: a.textContent?.trim(),
      href: a.getAttribute('href'),
    }));
    expect(links).toEqual([
      { text: 'Dashboard', href: '/' },
      { text: 'Settings', href: '/settings' },
    ]);
  });

  it('[APP-05] marks only the link of the current page with aria-current', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const current = () =>
      navLinks(fixture.nativeElement as HTMLElement).map((a) => a.getAttribute('aria-current'));

    await router.navigateByUrl('/');
    await fixture.whenStable();
    expect(current()).toEqual(['page', null]);

    await router.navigateByUrl('/settings');
    await fixture.whenStable();
    expect(current()).toEqual([null, 'page']);
  });

  it('[APP-06] navigates in-app when a nav link is clicked', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await fixture.whenStable();
    const [dashboard, settings] = navLinks(fixture.nativeElement as HTMLElement);

    settings.click();
    await fixture.whenStable();
    expect(router.url).toBe('/settings');

    dashboard.click();
    await fixture.whenStable();
    expect(router.url).toBe('/');
  });
});
