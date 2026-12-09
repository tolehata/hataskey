/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 臨時のページの中身（写しのない画面。設計 4.9・6.5.1）。本物の components/MkPageWindow.vue と同じく、自分のルーター（createRouter）で
// 輪の app の道筋を RouterView に描く。中のリンクはこのルーターで移り、メインのルーターと住所には触らない（住所は外の data/route-flow.ts）。
// 閉じる口（DI.pageWindowClose）は景色の closeTemp、中の画面の題（definePage）は板の名前（ringEntry の name）になる。
// 外枠は暗いガラス（VDarkGlass。暗い既定のテーマの変数とガラスの層）。ルーターは小さな道筋の表の本物の Nirax にする。
// 中のリンクの行き先がアプリの板の住所（PAGE_PATHS）なら、中では移らず VActions.openRoute でその板を開く（VAppPane と同じ。置き換えは回さない）。
// 中に描く HataGoes の外枠（pages/hatagoes.vue）には、暗いガラスに合わせた見た目（night・選び済み）を hataLookOverrideKey で差し込む。
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, shallowRef } from 'vue';
import { V_ACTIONS, V_WORLD, createVActions, registerActions } from '../inject.js';
import { darkBaseVars, glassSkinClass } from '../glass/index.js';
import VTempPage from './VTempPage.vue';
import type { App } from 'vue';
import type { VRingEntry, VWorld } from '../world-types.js';
import type { VBoardNav } from '../use-v-history.js';
import { provideMetadataReceiver } from '@/page.js';
import { mainRouter } from '@/router.js';
import { hatagoesInternalPath } from '@/utility/hatagoes-navigation.js';

type TestRouter = { pushByPath(path: string): void; replaceByPath(path: string): void; getCurrentFullPath(): string };
const mocks = vi.hoisted(() => ({ created: [] as string[], routers: [] as TestRouter[] }));

// 道筋の画面の代わり：題を definePage で出し、.go を押すと次の道筋へ（中のリンク）、.close を押すと閉じる口を呼ぶ
vi.mock('@/router.js', async () => {
	const vue = await import('vue');
	const { Nirax } = await import('@/lib/nirax.js');
	const { DI } = await import('@/di.js');
	const { definePage } = await import('@/page.js');
	const { hataLookOverrideKey } = await import('@/utility/hata-look.js');
	const page = (title: (props: { acct?: string }) => string, next?: string) => vue.defineComponent({
		props: ['acct'],
		setup(props) {
			const router = vue.inject(DI.router)!;
			const closePage = vue.inject(DI.pageWindowClose, null);
			// 中に描かれる HataGoes の外枠が受け取る見た目の差し込み
			const look = vue.inject(hataLookOverrideKey, null);
			definePage(() => ({ title: title(props) }));
			return () => vue.h('div', { class: 'test-page', 'data-path': router.getCurrentFullPath(), 'data-look-theme': look?.theme, 'data-look-chosen': look ? String(look.chosen) : undefined }, [
				next ? vue.h('button', { class: 'go', onClick: () => router.pushByPath(next) }) : null,
				vue.h('button', { class: 'close', onClick: () => closePage?.() }),
			]);
		},
	});
	const routes = [
		{ path: '/', component: page(() => 'Home') },
		{ path: '/settings', component: page(() => 'Settings', '/settings/profile') },
		{ path: '/settings/profile', component: page(() => 'Profile') },
		{ path: '/@:acct', component: page(p => `@${p.acct}`, '/hatady') },
		{ path: '/hatagoes', component: page(() => 'HataGoes') },
	];
	const notFound = vue.defineComponent({ render: () => vue.h('div', { class: 'not-found' }) });
	const main = new Nirax(routes, '/', true, notFound);
	return {
		mainRouter: main,
		createRouter: (path: string) => {
			mocks.created.push(path);
			const router = new Nirax(routes, path, true, notFound);
			mocks.routers.push(router);
			return router;
		},
		useRouter: () => vue.inject(DI.router, null) ?? main,
	};
});
vi.mock('@/preferences.js', () => ({ prefer: { s: { numberOfPageCache: 3, animation: false, smoothTransitionAnimations: false } } }));
// テーマ（theme.ts）が読む os.js の先は、ここでは使わない（glass/dark-base.test.ts と同じ）
vi.mock('@/os.js', () => ({ alert: vi.fn() }));

let app: App | undefined;
let host: HTMLElement;
const closeTemp = vi.fn();
const openRoute = vi.fn();
const routes: string[] = [];
const ringEntries: Array<Partial<VRingEntry>> = [];
/** VTempPage の外（UI V の根）の題の受け手。臨時のページの中の題は届かない */
const outerTitles: string[] = [];
/** 中で進んだ知らせ（moved）と道筋（route）の出た順 */
const order: string[] = [];
/** 臨時のページの「戻れるか」「戻る」の口（defineExpose） */
const nav = shallowRef<VBoardNav | null>(null);

function mount(path: string) {
	host = window.document.createElement('div');
	window.document.body.append(host);
	const Outer = defineComponent({
		setup() {
			provideMetadataReceiver(getter => { outerTitles.push(getter().title); });
			return () => h(VTempPage, {
				ref: nav,
				uid: 'tmp-1',
				path,
				portrait: false,
				onRoute: (p: string) => {
					routes.push(p);
					order.push(`route ${p}`);
				},
				onMoved: () => order.push('moved'),
				onRingEntry: (patch: Partial<VRingEntry>) => ringEntries.push(patch),
			});
		},
	});
	app = createApp(Outer);
	app.component('MkLoading', defineComponent({ render: () => h('div', { class: 'loading-stub' }) }));
	app.provide(V_WORLD, { closeTemp } as unknown as VWorld);
	const actions = createVActions({ goToPage: vi.fn() });
	registerActions(actions, { openRoute });
	app.provide(V_ACTIONS, actions);
	app.mount(host);
}

const testPage = () => host.querySelector<HTMLElement>('.test-page');
/** 臨時のページが作った自分のルーター（push・replace は VTempPage が包んだもの） */
const tempRouter = () => mocks.routers[0];

beforeAll(() => {
	// RouterView の Suspense が一度だけ出す「試しの機能です」の知らせは、ここでは出さない
	const info = console.info.bind(console);
	vi.spyOn(console, 'info').mockImplementation((...args: unknown[]) => {
		if (typeof args[0] === 'string' && args[0].startsWith('<Suspense> is an experimental feature')) return;
		info(...args);
	});
});
beforeEach(() => {
	mocks.created.length = 0;
	mocks.routers.length = 0;
	closeTemp.mockClear();
	openRoute.mockClear();
	routes.length = 0;
	ringEntries.length = 0;
	outerTitles.length = 0;
	order.length = 0;
	nav.value = null;
	vi.spyOn(mainRouter, 'pushByPath');
	vi.spyOn(mainRouter, 'replaceByPath');
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	vi.mocked(mainRouter.pushByPath).mockRestore();
	vi.mocked(mainRouter.replaceByPath).mockRestore();
});

describe('VTempPage', () => {
	test('外枠は暗いガラス（ガラスの層の class と、暗い既定のテーマの変数）。中は板いっぱい（板を大きくしたときも広がる）', () => {
		mount('/settings');
		const frame = host.firstElementChild as HTMLElement;
		expect(frame.classList.contains('snap-scale')).toBe(true);
		expect(frame.classList.contains(glassSkinClass)).toBe(true);
		for (const [k, v] of Object.entries(darkBaseVars())) expect(frame.style.getPropertyValue(k)).toBe(v);
		expect([frame.style.width, frame.style.height, frame.style.transform]).toEqual(['100%', '100%', 'scale(1)']);
	});

	test('自分のルーターで輪の app の道筋を描く（RouterView）', () => {
		mount('/settings');
		expect(mocks.created).toEqual(['/settings']);
		expect(testPage()?.dataset.path).toBe('/settings');
		expect(host.querySelector('._pageContainer')).not.toBeNull();
	});

	test('住所の形（/hatask?view=…）の道筋は、ルーターの中の道筋で作る', () => {
		mount('/hatask?view=apps');
		expect(mocks.created).toEqual(['/hatagoes?view=apps']);
		expect(testPage()?.dataset.path).toBe('/hatagoes?view=apps');
	});

	test('中のリンクは臨時のページの中で移り、メインのルーターには触らない。移った道筋は住所の形で外へ（route）', async () => {
		mount('/settings');
		expect(routes).toEqual(['/settings']);
		testPage()!.querySelector<HTMLButtonElement>('.go')!.click();
		await nextTick();
		expect(testPage()?.dataset.path).toBe('/settings/profile');
		expect(routes).toEqual(['/settings', '/settings/profile']);
		expect(mainRouter.pushByPath).not.toHaveBeenCalled();
		expect(mainRouter.replaceByPath).not.toHaveBeenCalled();
		expect(mainRouter.getCurrentFullPath()).toBe('/');
	});

	test('中のリンクの行き先がアプリの板の住所（/hatady）なら、中では移らず openRoute でその板を開く。中の道筋も外への route もそのまま', async () => {
		mount('/@alice');
		testPage()!.querySelector<HTMLButtonElement>('.go')!.click();
		await nextTick();
		expect(openRoute).toHaveBeenCalledExactlyOnceWith('/hatask?view=%2Fhatady');
		expect(testPage()?.dataset.path).toBe('/@alice');
		expect(tempRouter().getCurrentFullPath()).toBe('/@alice');
		expect(routes).toEqual(['/@alice']);
		expect(mainRouter.pushByPath).not.toHaveBeenCalled();
	});

	test.each([
		['/hatask', '/hatask'],
		['/hatask?tab=cal', '/hatask?tab=cal'],
		['/hatagoes?view=%2Fhatafeed', '/hatask?view=%2Fhatafeed'],
		['/my/notifications', '/my/notifications'],
	])('板の住所の書き方のどれでも（%s）、住所の形（%s）で openRoute に回す', async (path, address) => {
		mount('/settings');
		tempRouter().pushByPath(path);
		await nextTick();
		expect(openRoute).toHaveBeenCalledExactlyOnceWith(address);
		expect(testPage()?.dataset.path).toBe('/settings');
		expect(routes).toEqual(['/settings']);
	});

	test.each(['/@alice', '/hatask?tab=cal&hgKind=event&hgId=e1'])('板の住所でない道筋（%s。人・中の 1 件への深いリンク）は、今までどおり中で移る', async path => {
		mount('/settings');
		tempRouter().pushByPath(path);
		await nextTick();
		expect(openRoute).not.toHaveBeenCalled();
		expect(tempRouter().getCurrentFullPath()).toBe(hatagoesInternalPath(path) ?? path);
		expect(routes).toEqual(['/settings', path]);
	});

	test('置き換え（replace）は、板の住所へでも回さず中で置き換える（VAppPane と同じ）', async () => {
		mount('/@alice');
		tempRouter().replaceByPath('/hatady');
		await nextTick();
		expect(openRoute).not.toHaveBeenCalled();
		expect(testPage()?.dataset.path).toBe('/hatagoes?view=%2Fhatady');
		expect(routes.at(-1)).toBe('/hatask?view=%2Fhatady');
	});

	test('中に描く HataGoes の外枠へ、暗いガラスに合わせた見た目（night・選び済み）を差し込む', () => {
		mount('/hatask?view=settings');
		expect(testPage()?.dataset.lookTheme).toBe('night');
		expect(testPage()?.dataset.lookChosen).toBe('true');
	});

	test('閉じる口（DI.pageWindowClose）は、景色の closeTemp でこのページを閉じる', () => {
		mount('/settings');
		testPage()!.querySelector<HTMLButtonElement>('.close')!.click();
		expect(closeTemp).toHaveBeenCalledExactlyOnceWith('tmp-1');
	});

	test('中の画面の題（definePage）は板の名前（ringEntry の name）にし、外の題の受け手には渡さない。同じ題は 1 度だけ', async () => {
		mount('/settings');
		expect(ringEntries).toEqual([{ name: 'Settings' }]);
		testPage()!.querySelector<HTMLButtonElement>('.go')!.click();
		await nextTick();
		expect(ringEntries).toEqual([{ name: 'Settings' }, { name: 'Profile' }]);
		expect(outerTitles).toEqual([]);
	});

	describe('戻るの口（use-v-history の VBoardNav。MkPageWindow の _history_ と同じ形）', () => {
		test('中で進む（push）たびに moved を出し（route より先）、戻れるようになる。戻ると 1 つ前の道筋へ置き換え、住所の形で route を出す', async () => {
			mount('/settings');
			expect(nav.value?.canGoBack()).toBe(false);
			tempRouter().pushByPath('/settings/profile');
			tempRouter().pushByPath('/@alice');
			await nextTick();
			expect(order).toEqual(['route /settings', 'moved', 'route /settings/profile', 'moved', 'route /@alice']);
			expect(nav.value?.canGoBack()).toBe(true);
			order.length = 0;
			nav.value?.goBack();
			await nextTick();
			expect(tempRouter().getCurrentFullPath()).toBe('/settings/profile');
			expect(testPage()?.dataset.path).toBe('/settings/profile');
			nav.value?.goBack();
			await nextTick();
			expect(tempRouter().getCurrentFullPath()).toBe('/settings');
			// 戻るは積まない（moved を出さない）。住所は戻った先
			expect(order).toEqual(['route /settings/profile', 'route /settings']);
			expect(nav.value?.canGoBack()).toBe(false);
			nav.value?.goBack();
			expect(tempRouter().getCurrentFullPath()).toBe('/settings');
		});

		test('置き換え（replace）は積まず、今の所を差し替える（戻ると、置き換えた道筋の前へ）', async () => {
			mount('/settings');
			tempRouter().pushByPath('/@alice');
			tempRouter().replaceByPath('/@bob');
			await nextTick();
			expect(order.filter(x => x === 'moved')).toHaveLength(1);
			nav.value?.goBack();
			expect(tempRouter().getCurrentFullPath()).toBe('/settings');
			expect(nav.value?.canGoBack()).toBe(false);
		});

		test('板の住所へのリンク（openRoute に回したもの）は、中で移らないので積まない', async () => {
			mount('/@alice');
			testPage()?.querySelector<HTMLButtonElement>('.go')?.click();
			await nextTick();
			expect(openRoute).toHaveBeenCalledTimes(1);
			expect(order).toEqual(['route /@alice']);
			expect(nav.value?.canGoBack()).toBe(false);
		});
	});
});
