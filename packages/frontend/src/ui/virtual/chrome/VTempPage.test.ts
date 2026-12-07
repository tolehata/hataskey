/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 臨時のページの中身（写しのない画面。設計 4.9・6.5.1）。本物の components/MkPageWindow.vue と同じく、自分のルーター（createRouter）で
// 輪の app の道筋を RouterView に描く。中のリンクはこのルーターで移り、メインのルーターと住所には触らない（住所は外の data/route-flow.ts）。
// 閉じる口（DI.pageWindowClose）は景色の closeTemp、中の画面の題（definePage）は板の名前（ringEntry の name）になる。
// 外枠は暗いガラス（VDarkGlass。暗い既定のテーマの変数とガラスの層）。ルーターは小さな道筋の表の本物の Nirax にする。
// 中に描く HataGoes の外枠（pages/hatagoes.vue）には、暗いガラスに合わせた見た目（night・選び済み）を hataLookOverrideKey で差し込む。
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import { V_WORLD } from '../inject.js';
import { darkBaseVars, glassSkinClass } from '../glass/index.js';
import VTempPage from './VTempPage.vue';
import type { App } from 'vue';
import type { VRingEntry, VWorld } from '../world-types.js';
import { provideMetadataReceiver } from '@/page.js';
import { mainRouter } from '@/router.js';

const mocks = vi.hoisted(() => ({ created: [] as string[] }));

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
			return new Nirax(routes, path, true, notFound);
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
const routes: string[] = [];
const ringEntries: Array<Partial<VRingEntry>> = [];
/** VTempPage の外（UI V の根）の題の受け手。臨時のページの中の題は届かない */
const outerTitles: string[] = [];

function mount(path: string) {
	host = window.document.createElement('div');
	window.document.body.append(host);
	const Outer = defineComponent({
		setup() {
			provideMetadataReceiver(getter => { outerTitles.push(getter().title); });
			return () => h(VTempPage, {
				uid: 'tmp-1',
				path,
				portrait: false,
				onRoute: (p: string) => routes.push(p),
				onRingEntry: (patch: Partial<VRingEntry>) => ringEntries.push(patch),
			});
		},
	});
	app = createApp(Outer);
	app.component('MkLoading', defineComponent({ render: () => h('div', { class: 'loading-stub' }) }));
	app.provide(V_WORLD, { closeTemp } as unknown as VWorld);
	app.mount(host);
}

const testPage = () => host.querySelector<HTMLElement>('.test-page');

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
	closeTemp.mockClear();
	routes.length = 0;
	ringEntries.length = 0;
	outerTitles.length = 0;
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
	test('外枠は暗いガラス（ガラスの層の class と、暗い既定のテーマの変数）。板の大きさはホームの板と同じ', () => {
		mount('/settings');
		const frame = host.firstElementChild as HTMLElement;
		expect(frame.classList.contains('snap-scale')).toBe(true);
		expect(frame.classList.contains(glassSkinClass)).toBe(true);
		for (const [k, v] of Object.entries(darkBaseVars())) expect(frame.style.getPropertyValue(k)).toBe(v);
		expect([frame.style.width, frame.style.height]).toEqual(['1000px', '820px']);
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

	test('中から HataGoes のアプリへ移っても、ルーターの中の道筋で移り、外へは住所の形で出す', async () => {
		mount('/@alice');
		testPage()!.querySelector<HTMLButtonElement>('.go')!.click();
		await nextTick();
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
		mount('/@alice');
		expect(ringEntries).toEqual([{ name: '@alice' }]);
		testPage()!.querySelector<HTMLButtonElement>('.go')!.click();
		await nextTick();
		expect(ringEntries).toEqual([{ name: '@alice' }, { name: 'HataGoes' }]);
		expect(outerTitles).toEqual([]);
	});
});
