/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import ExternalAccountPage from './external-account.vue';
import { i18n } from '@/i18n.js';
import { Nirax } from '@/lib/nirax.js';
import { prefer } from '@/preferences.js';
import { ROUTE_DEF } from '@/router.definition.js';

const scrolled = vi.hoisted(() => ({ calls: [] as Array<{ service: string | null; options: ScrollIntoViewOptions; sections: Array<string | undefined> }> }));

vi.mock('@/i.js', () => ({ $i: null, iAmAdmin: false, iAmModerator: false }));
vi.mock('@/pages/timeline.vue', () => ({ default: { render: () => null } }));
vi.mock('@/pages/_loading_.vue', () => ({ default: { render: () => null } }));
vi.mock('@/pages/_error_.vue', () => ({ default: { render: () => null } }));
vi.mock('@/preferences.js', async () => {
	const vue = await import('vue');
	return { prefer: { s: vue.reactive({ animation: true }) } };
});
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});
vi.mock('@/instance.js', () => ({ instance: { name: '検証サーバー' } }));
vi.mock('@@/js/config.js', () => ({ instanceName: 'fallback.example', lang: 'ja-JP' }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));

// 2 つのカードは、受け取った section を映し、openAccount を出せるだけの偽物にする。
async function fakeCard(name: string) {
	const vue = await import('vue');
	return { default: vue.defineComponent({
		props: ['section'],
		emits: ['openAccount'],
		setup: (props, { emit }) => () => vue.h('button', { 'data-card': name, 'data-section': props.section, onClick: () => emit('openAccount') }),
	}) };
}

vi.mock('@/components/external-account/MisskeyConnection.vue', () => fakeCard('misskey'));
vi.mock('@/components/concrnt/ConcrntSettings.vue', () => fakeCard('concrnt'));

const cleanups: Array<() => void> = [];
const copy = i18n.ts._hata._externalAccount;

async function flush() { for (let tick = 0; tick < 4; tick++) { await Promise.resolve(); await nextTick(); } }

async function mountPage(initial: { tab?: string; service?: string } = {}) {
	const target = window.document.createElement('main');
	window.document.body.append(target);
	const props = reactive<{ tab?: string; service?: string }>({ ...initial });
	const app = createApp({ render: () => h(ExternalAccountPage, { ...props }) });
	app.component('SearchMarker', { setup: (_, { slots }) => () => h('div', slots.default?.()) });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await flush();
	return { target, props };
}

const cards = (target: HTMLElement) => Array.from(target.querySelectorAll<HTMLElement>('[data-card]'));
const sections = (target: HTMLElement) => cards(target).map(card => card.dataset.section);

function pressTab(target: HTMLElement, label: string) {
	const tab = Array.from(target.querySelectorAll<HTMLButtonElement>('nav button')).find(item => item.getAttribute('aria-label') === label);
	expect(tab, `tab: ${label}`).toBeDefined();
	tab!.click();
}

beforeEach(() => {
	scrolled.calls = [];
	prefer.s.animation = true;
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
	vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
	vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: HTMLElement, options) {
		scrolled.calls.push({
			service: this.getAttribute('data-connection-service'),
			options: options as ScrollIntoViewOptions,
			sections: Array.from(this.querySelectorAll<HTMLElement>('[data-card]')).map(card => card.dataset.section),
		});
	});
});

afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	window.history.replaceState({}, '', '/');
});

describe('external account settings page', () => {
	test('passes one tab to both services, Misskey first', async () => {
		const { target } = await mountPage({ tab: 'data' });
		expect(Array.from(target.querySelectorAll('[data-connection-service]')).map(item => item.getAttribute('data-connection-service'))).toEqual(['misskey', 'concrnt']);
		expect(cards(target).map(card => card.dataset.card)).toEqual(['misskey', 'concrnt']);
		expect(sections(target)).toEqual(['data', 'data']);
	});

	test('keeps the page heading, the server name and the four tabs', async () => {
		const { target } = await mountPage();
		expect(target.querySelectorAll('h1')).toHaveLength(1);
		expect(target.querySelector('h1')?.textContent).toBe(copy.title);
		expect(target.querySelector('header')?.textContent).toContain('検証サーバー');
		expect(Array.from(target.querySelectorAll('nav button')).map(item => item.getAttribute('aria-label')))
			.toEqual([copy.tabAccount, copy.tabDisplay, copy.tabNotifications, copy.tabData]);
	});

	test.each([undefined, '', 'unknown', 'login'])('opens the account tab for an unknown or missing tab (%s)', async tab => {
		const { target } = await mountPage({ tab });
		expect(sections(target)).toEqual(['account', 'account']);
	});

	test('pressing a tab switches both cards without rewriting the URL', async () => {
		window.history.replaceState({}, '', '/settings/external-account?service=concrnt');
		const { target } = await mountPage();
		pressTab(target, copy.tabNotifications);
		await flush();
		expect(sections(target)).toEqual(['notifications', 'notifications']);
		expect(window.location.pathname + window.location.search).toBe('/settings/external-account?service=concrnt');
	});

	test('a link to another tab of the same page switches the tab', async () => {
		const { target, props } = await mountPage({ tab: 'display' });
		props.tab = 'data';
		await flush();
		expect(sections(target)).toEqual(['data', 'data']);
		props.tab = undefined;
		await flush();
		expect(sections(target)).toEqual(['account', 'account']);
	});

	test.each(['misskey', 'concrnt'])('either card can send the user to the account tab (%s)', async service => {
		const { target } = await mountPage({ tab: 'display' });
		cards(target).find(card => card.dataset.card === service)!.click();
		await flush();
		expect(sections(target)).toEqual(['account', 'account']);
	});

	test('scrolls to the requested service', async () => {
		await mountPage({ service: 'concrnt' });
		expect(scrolled.calls).toEqual([{ service: 'concrnt', options: { block: 'start', behavior: 'smooth' }, sections: ['account'] }]);
	});

	test.each([undefined, 'unknown', '"]'])('does not scroll without a known service (%s)', async service => {
		await mountPage({ service });
		expect(scrolled.calls).toEqual([]);
	});

	test('scrolls again after the linked tab has been drawn', async () => {
		const { props } = await mountPage();
		Object.assign(props, { tab: 'data', service: 'concrnt' });
		await flush();
		expect(scrolled.calls).toEqual([{ service: 'concrnt', options: { block: 'start', behavior: 'smooth' }, sections: ['data'] }]);
	});

	test('does not scroll when the user presses a tab', async () => {
		const { target } = await mountPage({ service: 'concrnt' });
		scrolled.calls = [];
		pressTab(target, copy.tabData);
		await flush();
		expect(scrolled.calls).toEqual([]);
	});

	test.each(['setting', 'system'])('jumps at once when motion is reduced by the %s', async by => {
		if (by === 'setting') prefer.s.animation = false;
		else vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), addEventListener: vi.fn(), removeEventListener: vi.fn() }));
		await mountPage({ service: 'misskey' });
		expect(scrolled.calls).toEqual([{ service: 'misskey', options: { block: 'start', behavior: 'instant' }, sections: ['account'] }]);
	});

	test('the page frame does not nest the style scope of the cards', async () => {
		const { target } = await mountPage();
		// 2 つのカードの部品が自分の根に持つ。ページの枠にも付けると、余白と容器が二重にかかる。
		expect(target.querySelector('.concrnt-ui, [data-connection-settings]')).toBeNull();
		// タブ（HyCapsule）は --hy-* の色を使うので、枠にも配色の指定は要る。
		expect(target.querySelector('nav')?.closest('.hatady-scope')?.getAttribute('data-hatady-theme')).toBe('hataskey');
	});
});

describe('external account settings route', () => {
	const notFound = { render: () => null };
	const open = (fullPath: string) => {
		const router = new Nirax(ROUTE_DEF, fullPath, true, notFound);
		router.init();
		return router;
	};
	const leaf = (router: ReturnType<typeof open>) => {
		let current = router.current;
		while (current.child != null) current = current.child;
		return current;
	};

	test.each(['/settings/concrnt', '/settings/concrnt?from=x', '/settings/concrnt#top'])('the retired Concrnt settings URL lands on its card (%s)', fullPath => {
		const router = open(fullPath);
		expect(router.getCurrentFullPath()).toBe('/settings/external-account?service=concrnt');
		const page = leaf(router);
		expect(page.route.name).toBe('external-account');
		expect(Object.fromEntries(page.props)).toEqual({ service: 'concrnt' });
	});

	test('the tab and the service can be chosen by URL', () => {
		const page = leaf(open('/settings/external-account?tab=data&service=misskey'));
		expect(Object.fromEntries(page.props)).toEqual({ tab: 'data', service: 'misskey' });
	});

	test('the Misskey callback URL opens the page as it is', () => {
		const router = open('/settings/external-account?miauth=test-session');
		expect(router.getCurrentFullPath()).toBe('/settings/external-account?miauth=test-session');
		expect(leaf(router).route.name).toBe('external-account');
	});

	test('no in-app link points at the retired page', () => {
		const root = path.resolve(process.cwd(), 'src');
		// 旧い場所を持つのは、転送の定義と、検索の旧い場所の対応だけ。
		const allowed = new Set(['router.definition.ts', 'utility/settings-search-v2.ts']);
		const files = (fs.readdirSync(root, { recursive: true }) as string[])
			.filter(file => /\.(?:vue|ts)$/u.test(file) && !/\.test\.ts$/u.test(file) && !allowed.has(file));
		expect(files.length).toBeGreaterThan(1000);
		expect(files.filter(file => fs.readFileSync(path.join(root, file), 'utf8').includes('/settings/concrnt'))).toEqual([]);
		expect(fs.existsSync(path.join(root, 'pages/settings/concrnt.vue'))).toBe(false);
	});
});
