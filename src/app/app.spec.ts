import { ApplicationInitStatus, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { App } from './app';
import { appConfig } from './app.config';
import { routes } from './app.routes';
import { DEFAULT_SETTINGS } from './core/producer/producer-protocol';
import { PRODUCER_WORKER_FACTORY, ProducerService } from './core/producer/producer-service';
import { FakeWorker } from './core/producer/testing/fake-producer-worker';

function heading(harness: RouterTestingHarness): string | undefined {
  return harness.routeNativeElement?.querySelector('h1')?.textContent?.trim();
}

describe('App routing', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        // The dashboard reads ProducerService; jsdom has no Worker.
        { provide: PRODUCER_WORKER_FACTORY, useValue: () => new FakeWorker() },
      ],
    });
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

  it('[APP-10] shows the brand name in the header with a decorative logo outside the nav', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const header = (fixture.nativeElement as HTMLElement).querySelector('header');

    const brand = header?.querySelector('.brand');
    expect(brand?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Findev Test');
    expect(brand?.querySelector('.brand__logo')?.getAttribute('aria-hidden')).toBe('true');
    expect(brand?.closest('nav')).toBeNull();
  });
});

describe('App producer wiring', () => {
  let workers: FakeWorker[];

  beforeEach(() => {
    workers = [];
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        {
          provide: PRODUCER_WORKER_FACTORY,
          useValue: () => {
            const worker = new FakeWorker();
            workers.push(worker);
            return worker;
          },
        },
      ],
    });
  });

  it('[APP-07] starts the producer with the default settings at bootstrap, before any page asks for it', async () => {
    await TestBed.inject(ApplicationInitStatus).donePromise;

    expect(workers.length).toBe(1);
    expect(workers[0].posted).toEqual([{ type: 'apply', runId: 1, settings: DEFAULT_SETTINGS }]);
  });

  it('[APP-08] keeps the single Worker and its run when navigating between pages', async () => {
    const harness = await RouterTestingHarness.create('/');
    await harness.navigateByUrl('/settings');
    await harness.navigateByUrl('/');
    await harness.navigateByUrl('/settings');

    expect(workers.length).toBe(1);
    expect(workers[0].terminated).toBe(false);
    expect(workers[0].posted).toEqual([{ type: 'apply', runId: 1, settings: DEFAULT_SETTINGS }]);
  });
  it('[APP-09] keeps the paused state and the values of the run when navigating between pages', async () => {
    const harness = await RouterTestingHarness.create('/');
    const producer = TestBed.inject(ProducerService);
    const rows = [
      {
        symbol: 'ALFA',
        lastPriceCents: 10200,
        spreadCents: 4,
        volume: 40,
        vwapCents: 10150,
        imbalance: 0.2,
        bidCents: 10198,
        askCents: 10202,
        bidQty: 60,
        askQty: 40,
        lastTradeQty: 10,
      },
    ];
    workers[0].emit({ type: 'snapshot', runId: 1, rows, droppedBatches: 0, lastBatchError: null });
    workers[0].emit({ type: 'status', runId: 1, state: 'paused' });

    await harness.navigateByUrl('/settings');
    await harness.navigateByUrl('/');

    expect(TestBed.inject(ProducerService)).toBe(producer);
    expect(producer.status()).toEqual({ state: 'paused' });
    expect(producer.rows()).toEqual(rows);
    expect(workers[0].posted).toEqual([{ type: 'apply', runId: 1, settings: DEFAULT_SETTINGS }]);
  });
});
