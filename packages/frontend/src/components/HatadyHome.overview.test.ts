/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick, ref } from 'vue';
import type { Slots } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import HatadyHome from './HatadyHome.vue';
import { prefer } from '@/preferences.js';
import { HATA_GOES_HOST, HATA_GOES_SESSION } from '@/utility/hatagoes-context.js';

const dialog = vi.hoisted(() => ({ close: vi.fn(), finish: null as null | (() => void) }));
const api = vi.hoisted(() => ({ books: [] as Array<{ id: string; title: string }> }));

vi.mock('@@/js/locale.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	return { locale: load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) };
});
vi.mock('@/account.js', () => ({ $i: null }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async (path: string) => path === 'hata/hatady/activities' ? { items: [], nextCursor: null, hasMore: false } : path === 'hata/hatady/books' ? api.books : []) }));
vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { r: { animation: ref(false) }, s: {}, commit: vi.fn() } };
});
vi.mock('@/components/HyDialog.vue', async () => {
	const { h } = await import('vue');
	return { default: {
		setup(_props: unknown, { emit, expose, slots }: { emit: (event: string) => void; expose: (value: object) => void; slots: Slots }) {
			expose({ close: () => { dialog.close(); dialog.finish = () => emit('closed'); } });
			return () => h('div', { 'data-overview-dialog': '' }, [
				h('button', { class: 'dialog-close', onClick: () => emit('close') }, 'close'),
				...(slots.default?.() ?? []),
			]);
		},
	} };
});

let app: ReturnType<typeof createApp> | null = null;
let host: HTMLElement | null = null;
let header: HTMLElement | null = null;
const headerDate = ref<HTMLElement | null>(null);
const headerActions = ref<HTMLElement | null>(null);
const paneActive = ref(true);
const active = ref(true);
const sessionActive = ref(true);
const wide = ref(true);
const records = vi.fn();
const work = vi.fn();
const hatadyLogo = '[data-hata-app-logo][data-app="hatady"]';

async function flush() { await nextTick(); await Promise.resolve(); await nextTick(); }

async function mountHome(withHeader = false) {
	host = window.document.createElement('div');
	window.document.body.append(host);
	if (withHeader) {
		header = window.document.createElement('nav');
		headerDate.value = window.document.createElement('div');
		headerActions.value = window.document.createElement('div');
		header.append(headerDate.value, headerActions.value);
		window.document.body.append(header);
	}
	app = createApp({ render: () => h(HatadyHome, { revision: 0, onRecords: records, onWork: work, active: paneActive.value, headerDateTarget: headerDate.value, headerActionsTarget: headerActions.value }) });
	app.provide(HATA_GOES_HOST, { active, wide, register: () => () => {}, changed: () => {} });
	app.provide(HATA_GOES_SESSION, { active: sessionActive, track: () => () => {}, preserveDraft: () => () => {} });
	app.component('MkUserName', { render: () => h('span') });
	app.component('MkTime', { render: () => h('time') });
	app.component('MkAvatar', { render: () => h('span') });
	app.component('Mfm', { render: () => h('span') });
	app.mount(host);
	await flush();
}

async function openOverview(withHeader = false) {
	await mountHome(withHeader);
	(withHeader ? header : host)!.querySelector<HTMLButtonElement>('button.hy-secondary')!.click();
	await flush();
	return window.document.querySelector<HTMLElement>('[data-overview-dialog]')!;
}

beforeEach(() => {
	headerDate.value = null;
	headerActions.value = null;
	paneActive.value = true;
	active.value = true;
	sessionActive.value = true;
	wide.value = true;
	prefer.r.animation.value = false;
	dialog.close.mockClear();
	dialog.finish = null;
	records.mockClear();
	work.mockClear();
	api.books = [];
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
	vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => {
	app?.unmount();
	host?.remove();
	header?.remove();
	header = null;
	app = null;
	host = null;
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

test('overview renders at body level and closes after the dialog transition', async () => {
	const overlay = await openOverview();
	expect(overlay.parentElement).toBe(window.document.body);
	expect(host!.contains(overlay)).toBe(false);
	overlay.querySelector<HTMLButtonElement>('.dialog-close')!.click();
	await flush();
	expect(dialog.close).toHaveBeenCalledOnce();
	expect(window.document.body.contains(overlay)).toBe(true);
	dialog.finish?.();
	await flush();
	expect(window.document.body.contains(overlay)).toBe(false);
});

test('selecting a ranked kind emits records after closure', async () => {
	const overlay = await openOverview();
	overlay.querySelector<HTMLButtonElement>('button:not(.dialog-close)')!.click();
	await flush();
	expect(dialog.close).toHaveBeenCalledOnce();
	expect(records).not.toHaveBeenCalled();
	dialog.finish?.();
	await flush();
	expect(records).toHaveBeenCalledWith('study');
});

test('hosted date and overview control retain their interaction and independent fallback', async () => {
	const overlay = await openOverview(true);
	expect(header!.querySelector('time')?.getAttribute('datetime')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
	expect(header!.querySelector('time')?.getAttribute('aria-label')).toContain('月');
	expect(host!.querySelector('time')).toBeNull();
	expect(host!.querySelector('header button.hy-secondary')).toBeNull();
	expect(overlay.parentElement).toBe(window.document.body);
	overlay.querySelector<HTMLButtonElement>('button:not(.dialog-close)')!.click();
	await flush();
	dialog.finish?.();
	await flush();
	expect(records).toHaveBeenCalledWith('study');

	paneActive.value = false;
	await flush();
	expect(header!.querySelector('time, button')).toBeNull();
	paneActive.value = true;
	await flush();
	expect(header!.querySelectorAll('time')).toHaveLength(1);
	expect(header!.querySelectorAll('button')).toHaveLength(1);
	active.value = false;
	await flush();
	expect(header!.querySelector('time, button')).toBeNull();
	active.value = true;
	sessionActive.value = false;
	await flush();
	expect(header!.querySelector('time, button')).toBeNull();
	sessionActive.value = true;
	const actions = headerActions.value;
	headerActions.value = null;
	await flush();
	expect(header?.querySelector('button')).toBeNull();
	expect(header!.querySelector('time')).not.toBeNull();
	expect(host!.querySelector('time')).toBeNull();
	expect(host!.querySelector('header button.hy-secondary')).not.toBeNull();
	headerActions.value = actions;
	await flush();
	app!.unmount();
	app = null;
	expect(header!.querySelector('time, button')).toBeNull();
});

test('the date and overview move between header targets while the open overview stays mounted', async () => {
	const overlay = await openOverview(true);
	if (!header || !host) throw new Error('Missing home and header');
	const desktopDate = headerDate.value;
	const desktopActions = headerActions.value;
	const date = header.querySelector('time');
	const overview = header.querySelector('button');
	const mobileDate = window.document.createElement('div');
	const mobileActions = window.document.createElement('div');
	header.append(mobileDate, mobileActions);
	headerDate.value = mobileDate;
	headerActions.value = mobileActions;
	await flush();
	expect(mobileDate.querySelector('time')).toBe(date);
	expect(mobileDate.querySelector('time small')?.textContent).toMatch(/^[日月火水木金土]$/u);
	expect(host.querySelector('header time')).toBeNull();
	expect(desktopDate?.querySelector('time')).toBeNull();
	expect(mobileActions.querySelector('button')).toBe(overview);
	expect(desktopActions?.querySelector('button')).toBeNull();
	expect(host.querySelector('header button.hy-secondary')).toBeNull();
	expect(window.document.querySelector('[data-overview-dialog]')).toBe(overlay);
	headerDate.value = desktopDate;
	headerActions.value = desktopActions;
	await flush();
	expect(desktopDate?.querySelector('time')).toBe(date);
	expect(desktopActions?.querySelector('button')).toBe(overview);
	expect(mobileDate.querySelector('time')).toBeNull();
	expect(mobileActions.querySelector('button')).toBeNull();
});

test('mobile home animates the outgoing date and incoming wordmark together', async () => {
	vi.useFakeTimers();
	vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
	prefer.r.animation.value = true;
	wide.value = false;
	await mountHome(true);
	const title = headerDate.value;
	if (!title) throw new Error('Missing hosted date');
	await vi.advanceTimersByTimeAsync(4000);
	const date = title.querySelector('time');
	const brand = title.querySelector(hatadyLogo)?.parentElement;
	expect(date?.className).toContain('titleTransition');
	expect(brand?.className).toContain('titleTransition');
	expect(brand?.textContent).toBe('Hatady');
});

test.each([
	{ animation: false, reducedMotion: false },
	{ animation: true, reducedMotion: true },
])('mobile home switches once from the date to the brand without motion ($animation, $reducedMotion)', async ({ animation, reducedMotion }) => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date(2026, 10, 6, 12));
	vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
	prefer.r.animation.value = animation;
	wide.value = false;
	await mountHome(true);
	const title = headerDate.value;
	if (!title) throw new Error('Missing hosted date');
	const date = title.querySelector('time');
	expect(date?.getAttribute('datetime')).toBe('2026-11-06');
	await vi.advanceTimersByTimeAsync(3999);
	expect(title.querySelector('time')).toBe(date);
	expect(title.querySelector(hatadyLogo)).toBeNull();
	await vi.advanceTimersByTimeAsync(1);
	expect(title.querySelector('time')).toBeNull();
	const logo = title.querySelector(hatadyLogo);
	expect(logo).not.toBeNull();
	expect(title.textContent.trim()).toBe('Hatady');
	await vi.advanceTimersByTimeAsync(10000);
	expect(title.querySelector(hatadyLogo)).toBe(logo);
});

test('leaving the mobile home restarts its date delay, and desktop and inline dates persist', async () => {
	vi.useFakeTimers();
	wide.value = false;
	await mountHome(true);
	const title = headerDate.value;
	if (!title || !host) throw new Error('Missing home or hosted date');
	await vi.advanceTimersByTimeAsync(2500);
	paneActive.value = false;
	await flush();
	await vi.advanceTimersByTimeAsync(5000);
	expect(title.querySelector(`time, ${hatadyLogo}`)).toBeNull();
	paneActive.value = true;
	await flush();
	await vi.advanceTimersByTimeAsync(3999);
	expect(title.querySelector('time')).not.toBeNull();
	await vi.advanceTimersByTimeAsync(1);
	expect(title.querySelector(hatadyLogo)).not.toBeNull();
	wide.value = true;
	await flush();
	await vi.advanceTimersByTimeAsync(5000);
	expect(title.querySelector('time')).not.toBeNull();
	expect(title.querySelector(hatadyLogo)).toBeNull();
	headerDate.value = null;
	wide.value = false;
	await flush();
	await vi.advanceTimersByTimeAsync(5000);
	expect(host.querySelector('header time')).not.toBeNull();
	expect(host.querySelector('header')?.querySelector(hatadyLogo)).toBeNull();
});

test('inactive pane, session, and owner unmount remove the portal', async () => {
	await openOverview();
	active.value = false;
	await flush();
	expect(window.document.querySelector('[data-overview-dialog]')).toBeNull();
	active.value = true;
	host!.querySelector<HTMLButtonElement>('header button.hy-secondary')!.click();
	await flush();
	expect(window.document.querySelector('[data-overview-dialog]')).not.toBeNull();
	sessionActive.value = false;
	await flush();
	expect(window.document.querySelector('[data-overview-dialog]')).toBeNull();
	sessionActive.value = true;
	host!.querySelector<HTMLButtonElement>('header button.hy-secondary')!.click();
	await flush();
	expect(window.document.querySelector('[data-overview-dialog]')).not.toBeNull();
	app!.unmount();
	app = null;
	expect(window.document.querySelector('[data-overview-dialog]')).toBeNull();
});

test('hosted and inline homes keep shelf copies in sync through resizing and preserve their action', async () => {
	api.books = [{ id: 'shelf-book', title: '棚の本' }];
	await mountHome(true);
	await vi.waitFor(() => expect(host!.querySelector('[data-hatady-shelf-copy]')).not.toBeNull());
	const shelf = host!.querySelector('[data-hatady-shelf-copy]')!.parentElement!;
	const original = shelf.querySelector<HTMLButtonElement>('button')!;

	function checkShelf(width: number) {
		const copies = shelf.querySelectorAll('[data-hatady-shelf-copy]');
		expect(copies).toHaveLength(1);
		expect(shelf.querySelectorAll('button')).toHaveLength(1);
		expect(original.querySelector<HTMLElement>('[data-kind="book"]')!.style.width).toBe(`${width}px`);
		expect(copies[0].querySelector<HTMLElement>('[data-kind="book"]')!.style.width).toBe(`${width}px`);
		original.click();
		expect(work).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'shelf-book' }));

		return copies[0];
	}

	for (const isWide of [true, false, true]) {
		wide.value = isWide;
		await flush();
		checkShelf(48);
	}
	const dateTarget = headerDate.value;
	let previousCopy = shelf.querySelector('[data-hatady-shelf-copy]');
	for (const [target, width] of [[null, 66], [dateTarget, 48]] as const) {
		headerDate.value = target;
		await flush();
		const copy = checkShelf(width);
		expect(copy).not.toBe(previousCopy);
		previousCopy = copy;
	}
	expect(work).toHaveBeenCalledTimes(5);
});
