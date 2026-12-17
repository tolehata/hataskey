/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, KeepAlive, nextTick, reactive } from 'vue';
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
const nav = vi.hoisted(() => ({ router: null as unknown }));
vi.mock('@/router.js', () => ({ useRouter: () => nav.router }));

// 2 つのカードは、受け取った section を映し、openAccount を出せるだけの偽物にする（見出しは本物と同じく h2）。
async function fakeCard(name: string) {
	const vue = await import('vue');
	return { default: vue.defineComponent({
		props: ['section'],
		emits: ['openAccount'],
		setup: (props, { emit }) => () => [
			vue.h('h2', { tabindex: -1 }, name),
			vue.h('button', { 'data-card': name, 'data-section': props.section, onClick: () => emit('openAccount') }),
			vue.h('button', { 'data-reenter': name, onClick: () => emit('openAccount', true) }),
		],
	}) };
}

vi.mock('@/components/external-account/MisskeyConnection.vue', () => fakeCard('misskey'));
vi.mock('@/components/concrnt/ConcrntSettings.vue', () => fakeCard('concrnt'));
// 「ログイン」のタブだけに出るカード。
vi.mock('@/components/external-account/SigninConnection.vue', async () => {
	const vue = await import('vue');
	return { default: vue.defineComponent({ setup: () => {
		// 進めている手順の代わり。作り直されると 0 に戻る。
		const step = vue.ref(0);
		return () => vue.h('div', { 'data-signin': '' }, [vue.h('h2', { tabindex: -1 }, 'signin'), vue.h('button', { 'data-step': step.value, onClick: () => step.value++ })]);
	} }) };
});

const cleanups: Array<() => void> = [];
const copy = i18n.ts._hata._externalAccount;

async function flush() { for (let tick = 0; tick < 4; tick++) { await Promise.resolve(); await nextTick(); } }

// 中身の高さと、ページを見張っている ResizeObserver（タブのカプセルが持つものは数えない）。
let pageHeight = 0;
const watching = new Set<{ callback: () => void }>();

class FakeResizeObserver {
	constructor(public callback: () => void) {}
	observe(element: Element) { if (element.classList.contains('connection-page')) watching.add(this); }
	disconnect() { watching.delete(this); }
}

function resizePage(height: number) {
	pageHeight = height;
	for (const observer of [...watching]) observer.callback();
}

async function mountPage(initial: { tab?: string; service?: string } = {}) {
	const target = window.document.createElement('main');
	window.document.body.append(target);
	const props = reactive<{ tab?: string; service?: string }>({ ...initial });
	const query = new URLSearchParams(Object.entries(initial)).toString();
	const router = new Nirax(ROUTE_DEF, `/settings/external-account${query && `?${query}`}`, true, { render: () => null });
	router.init();
	nav.router = router;
	const view = reactive({ shown: true });
	const app = createApp({ render: () => h(KeepAlive, null, { default: () => view.shown ? h(ExternalAccountPage, { ...props }) : h('p') }) });
	app.component('SearchMarker', { setup: (_, { slots }) => () => h('div', slots.default?.()) });
	app.mount(target);
	let mounted = true;
	const unmount = () => { if (mounted) { mounted = false; app.unmount(); target.remove(); } };
	cleanups.push(unmount);
	await flush();
	return { target, props, view, router, unmount };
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
	pageHeight = 400;
	watching.clear();
	vi.stubGlobal('ResizeObserver', FakeResizeObserver);
	vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => pageHeight);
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
	vi.useRealTimers();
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

	test('keeps the page heading, the server name and the five tabs', async () => {
		const { target } = await mountPage();
		expect(target.querySelectorAll('h1')).toHaveLength(1);
		expect(target.querySelector('h1')?.textContent).toBe(copy.title);
		expect(target.querySelector('header')?.textContent).toContain('検証サーバー');
		expect(Array.from(target.querySelectorAll('nav button')).map(item => item.getAttribute('aria-label')))
			.toEqual([copy.tabAccount, i18n.ts._hata._concrnt._signin.tabLogin, copy.tabDisplay, copy.tabNotifications, copy.tabData]);
	});

	test.each([undefined, '', 'unknown'])('opens the account tab for an unknown or missing tab (%s)', async tab => {
		const { target } = await mountPage({ tab });
		expect(sections(target)).toEqual(['account', 'account']);
	});

	test('?tab=login opens the sign-in tab, and only that tab has the sign-in card', async () => {
		const { target } = await mountPage({ tab: 'login' });
		expect(sections(target)).toEqual(['login', 'login']);
		expect(target.querySelector('nav button[data-active="true"]')?.getAttribute('aria-label')).toBe(i18n.ts._hata._concrnt._signin.tabLogin);
		expect(target.querySelectorAll('[data-signin]')).toHaveLength(1);
		pressTab(target, copy.tabData);
		await flush();
		expect(target.querySelector('[data-signin]')).toBeNull();
		pressTab(target, i18n.ts._hata._concrnt._signin.tabLogin);
		await flush();
		expect(target.querySelectorAll('[data-signin]')).toHaveLength(1);
	});

	// ログインに使うのはコンカレントのアカウントなので、?service=concrnt はこのカードを見せる。見出しは、その中の最初の h2。
	test('?tab=login&service=concrnt shows the sign-in card', async () => {
		const { target } = await mountPage({ tab: 'login', service: 'concrnt' });
		expect(scrolled.calls).toHaveLength(1);
		expect(scrolled.calls[0].service).toBe('concrnt');
		expect(target.querySelectorAll('[data-connection-service="concrnt"]')).toHaveLength(1);
		const wrapper = target.querySelector('[data-connection-service="concrnt"]')!;
		expect(wrapper.querySelector('h2')?.textContent).toBe('signin');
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

	describe('keeping the requested card in place while the page is still growing', () => {
		const instantly = (service: string, section = 'account') => ({ service, options: { block: 'start', behavior: 'instant' }, sections: [section] });

		test('lines the card up again each time the content grows', async () => {
			await mountPage({ service: 'concrnt' });
			scrolled.calls = [];
			// 見張り始めの 1 回目は高さが同じなので、なめらかな移動を止めない。
			resizePage(400);
			expect(scrolled.calls).toEqual([]);
			resizePage(700);
			resizePage(900);
			expect(scrolled.calls).toEqual([instantly('concrnt'), instantly('concrnt')]);
		});

		test.each(['wheel', 'touchstart', 'pointerdown', 'keydown'])('stops once the user acts (%s)', async type => {
			const { target } = await mountPage({ service: 'concrnt' });
			scrolled.calls = [];
			expect(watching.size).toBe(1);
			target.querySelector('h1')!.dispatchEvent(new Event(type, { bubbles: true }));
			expect(watching.size).toBe(0);
			resizePage(900);
			expect(scrolled.calls).toEqual([]);
		});

		test('stops when the tab changes', async () => {
			const { target } = await mountPage({ service: 'concrnt' });
			scrolled.calls = [];
			expect(watching.size).toBe(1);
			pressTab(target, copy.tabData);
			await flush();
			expect(watching.size).toBe(0);
			resizePage(900);
			expect(scrolled.calls).toEqual([]);
		});

		test('stops after a few seconds', async () => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
			await mountPage({ service: 'concrnt' });
			vi.advanceTimersByTime(2000);
			expect(watching.size).toBe(1);
			vi.advanceTimersByTime(8000);
			expect(watching.size).toBe(0);
		});

		// 裏のタブなど、一度も描かれないあいだは ResizeObserver の知らせが届かない。
		test('lines the card up once at the timeout when the observer never reported the growth', async () => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
			await mountPage({ service: 'concrnt' });
			scrolled.calls = [];
			pageHeight = 900;
			vi.advanceTimersByTime(4999);
			expect(scrolled.calls).toEqual([]);
			vi.advanceTimersByTime(1);
			expect(scrolled.calls).toEqual([instantly('concrnt')]);
			expect(watching.size).toBe(0);
			vi.advanceTimersByTime(10000);
			expect(scrolled.calls).toEqual([instantly('concrnt')]);
		});

		test('does not move at the timeout when the height has not changed', async () => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
			await mountPage({ service: 'concrnt' });
			scrolled.calls = [];
			vi.advanceTimersByTime(5000);
			expect(scrolled.calls).toEqual([]);
			expect(watching.size).toBe(0);
		});

		test('does not move at the timeout once the user has acted', async () => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
			const { target } = await mountPage({ service: 'concrnt' });
			scrolled.calls = [];
			pageHeight = 900;
			target.querySelector('h1')!.dispatchEvent(new Event('wheel', { bubbles: true }));
			vi.advanceTimersByTime(10000);
			expect(scrolled.calls).toEqual([]);
		});

		test('does not watch without a requested service', async () => {
			await mountPage({ tab: 'data' });
			expect(watching.size).toBe(0);
		});

		test.each(['unmount', 'deactivate'])('leaves no observer, listener or timer behind on %s', async how => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
			const added = vi.spyOn(window, 'addEventListener');
			const removed = vi.spyOn(window, 'removeEventListener');
			const { view, unmount } = await mountPage({ service: 'concrnt' });
			const ours = added.mock.calls.filter(([type]) => ['wheel', 'touchstart', 'pointerdown', 'keydown'].includes(type));
			expect(ours.map(([type]) => type).sort()).toEqual(['keydown', 'pointerdown', 'touchstart', 'wheel']);
			expect(watching.size).toBe(1);
			expect(vi.getTimerCount()).toBe(1);
			if (how === 'unmount') unmount();
			else { view.shown = false; await flush(); }
			expect(watching.size).toBe(0);
			expect(vi.getTimerCount()).toBe(0);
			for (const [type, listener] of ours) {
				expect(removed.mock.calls.some(call => call[0] === type && call[1] === listener && (call[2] as AddEventListenerOptions).capture === true), type).toBe(true);
			}
		});
	});

	// 今と同じ URL への移動では、ページは作り直されず、ルーターは same だけを知らせる。
	describe('a link to the URL that is already open', () => {
		test('opens the tab of the URL again after another tab was pressed', async () => {
			const { target, router } = await mountPage({ tab: 'login' });
			pressTab(target, copy.tabData);
			await flush();
			expect(target.querySelector('[data-signin]')).toBeNull();
			router.pushByPath('/settings/external-account?tab=login');
			await flush();
			expect(target.querySelector('[data-signin]')).not.toBeNull();
		});

		test('shows the requested service again', async () => {
			const { target, router } = await mountPage({ tab: 'data', service: 'concrnt' });
			pressTab(target, copy.tabDisplay);
			await flush();
			scrolled.calls = [];
			router.pushByPath(router.getCurrentFullPath());
			await flush();
			expect(sections(target)).toEqual(['data', 'data']);
			expect(scrolled.calls.map(call => call.service)).toEqual(['concrnt']);
		});

		test('keeps the running step when the sign-in tab is already open', async () => {
			const { target, router } = await mountPage({ tab: 'login' });
			const step = target.querySelector<HTMLButtonElement>('[data-step]')!;
			step.click();
			await flush();
			router.pushByPath('/settings/external-account?tab=login');
			await flush();
			expect(target.querySelector('[data-step]')).toBe(step);
			expect(step.dataset.step).toBe('1');
		});

		test('keeps the pressed tab when the URL asks for nothing', async () => {
			const { target, router } = await mountPage();
			pressTab(target, copy.tabNotifications);
			await flush();
			router.pushByPath('/settings/external-account');
			await flush();
			expect(sections(target)).toEqual(['notifications', 'notifications']);
		});

		test('ignores it while the page is kept alive in the background', async () => {
			const { target, view, router } = await mountPage({ service: 'concrnt' });
			pressTab(target, copy.tabDisplay);
			await flush();
			view.shown = false;
			await flush();
			scrolled.calls = [];
			router.pushByPath(router.getCurrentFullPath());
			await flush();
			expect(scrolled.calls).toEqual([]);
			expect(watching.size).toBe(0);
		});

		test('ignores the same URL of another page, and stops listening when it is destroyed', async () => {
			const { target, router, unmount } = await mountPage({ tab: 'login' });
			pressTab(target, copy.tabData);
			await flush();
			router.replaceByPath('/settings/security');
			router.pushByPath('/settings/security');
			await flush();
			expect(sections(target)).toEqual(['data', 'data']);
			expect(router.listenerCount('same')).toBe(1);
			unmount();
			expect(router.listenerCount('same')).toBe(0);
		});
	});

	describe('coming back to a page kept alive', () => {
		async function leaveAndReturn(view: { shown: boolean }) {
			view.shown = false;
			await flush();
			scrolled.calls = [];
			view.shown = true;
			await flush();
		}

		test('applies the requested tab and service again', async () => {
			const { target, view } = await mountPage({ tab: 'data', service: 'concrnt' });
			expect(scrolled.calls).toHaveLength(1);
			pressTab(target, copy.tabDisplay);
			await flush();
			await leaveAndReturn(view);
			expect(sections(target)).toEqual(['data', 'data']);
			expect(scrolled.calls).toEqual([{ service: 'concrnt', options: { block: 'start', behavior: 'instant' }, sections: ['data'] }]);
			expect(watching.size).toBe(1);
		});

		test('a service without a tab opens its account settings again', async () => {
			const { target, view } = await mountPage({ service: 'concrnt' });
			pressTab(target, copy.tabDisplay);
			await flush();
			await leaveAndReturn(view);
			expect(sections(target)).toEqual(['account', 'account']);
			expect(scrolled.calls).toHaveLength(1);
		});

		test('keeps the last tab when the URL asks for nothing', async () => {
			const { target, view } = await mountPage();
			pressTab(target, copy.tabNotifications);
			await flush();
			await leaveAndReturn(view);
			expect(sections(target)).toEqual(['notifications', 'notifications']);
			expect(scrolled.calls).toEqual([]);
		});
	});

	describe('focus', () => {
		test.each(['misskey', 'concrnt'])('going to the account tab lands on the heading of the same card (%s)', async service => {
			const { target } = await mountPage({ tab: 'data' });
			cards(target).find(card => card.dataset.card === service)!.click();
			await flush();
			expect(sections(target)).toEqual(['account', 'account']);
			expect(window.document.activeElement).toBe(target.querySelector(`[data-connection-service="${service}"] h2`));
			expect(scrolled.calls).toEqual([{ service, options: { block: 'start', behavior: 'instant' }, sections: ['account'] }]);
		});

		test('leaves the focus to a card that starts its own steps', async () => {
			const { target } = await mountPage({ tab: 'data' });
			target.querySelector<HTMLButtonElement>('[data-reenter="concrnt"]')!.click();
			await flush();
			expect(sections(target)).toEqual(['account', 'account']);
			expect(target.querySelector('h2:focus')).toBeNull();
			expect(scrolled.calls.map(call => call.service)).toEqual(['concrnt']);
		});

		test('opening the page or pressing a tab does not move the focus', async () => {
			const { target } = await mountPage({ service: 'concrnt' });
			expect(window.document.activeElement).toBe(window.document.body);
			const tab = target.querySelector<HTMLButtonElement>('nav button')!;
			tab.focus();
			pressTab(target, copy.tabData);
			await flush();
			expect(window.document.activeElement).toBe(tab);
		});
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
