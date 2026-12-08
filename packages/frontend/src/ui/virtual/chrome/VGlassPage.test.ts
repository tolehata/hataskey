/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// アプリの板の中身（設計 6.5.1。モック ui/snap-page.js の写しの代わりに、本物の画面を描く）。
// Hatask の種類・Hatady・HataFeed は本物の HatagoesPane、通知は本物の pages/notifications.vue。
// 渡す値と知らせの受け方は、本物の HataGoes の外枠（pages/hatagoes.vue）が HatagoesPane を使う形に合わせる。
// 見た目はいつも夜（Night）と暗い既定のテーマで描き、ガラスの層をかける（Review Focus 2）。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive, shallowRef } from 'vue';
import { V_ACTIONS, createVActions, registerActions } from '../inject.js';
import { escStack } from '../esc.js';
import { darkBaseVars, glassSkinClass } from '../glass/index.js';
import { PAGE_PATHS } from '../pages.js';
import VGlassPage from './VGlassPage.vue';
import type { App } from 'vue';
import type { VBoardNav } from '../use-v-history.js';
import { provideMetadataReceiver } from '@/page.js';
import { i18n } from '@/i18n.js';

type PaneRecord = { props: Record<string, unknown>; emit: (ev: string, ...args: unknown[]) => void; unmounted: boolean; paths: unknown[] };

const mocks = vi.hoisted(() => ({
	panes: [] as PaneRecord[],
	notifications: 0,
	/** 通知の画面が受け取った props（active を見る） */
	notificationProps: null as null | { active?: boolean },
	prefs: null as null | { homeLayout: { value: unknown }; load: ReturnType<typeof import('vitest').vi.fn>; save: ReturnType<typeof import('vitest').vi.fn> },
	me: { id: 'me', isAdmin: false, isModerator: false, policies: { canAccessHataFeed: true } } as object | null,
	/** 作成の面（HatagoesCreateHost）が受け取った props と、close を出す口 */
	createHost: null as null | { props: Record<string, unknown>; close: () => void },
	paneProps: ['app', 'path', 'active', 'monochrome', 'appearance', 'launcherApps', 'wide', 'hatadyHeaderDate', 'hatadyHeaderActions', 'hatadyHeaderOverview', 'newLook', 'lookChosen', 'windowed', 'homeLayout', 'saveHomeLayout', 'homeEditing', 'darkSync', 'feedHeader', 'feedCase', 'feedOverlay', 'hatadyLookActions', 'hatadyLookRow2', 'hatadyLookPop'],
}));

// 本物のペインの代わりに、受け取った値と知らせの口を記録する
vi.mock('@/components/hatagoes/HatagoesPane.vue', async () => {
	const { defineComponent, h: el, onBeforeUnmount, watch } = await import('vue');
	return { default: defineComponent({
		name: 'HatagoesPane',
		props: mocks.paneProps,
		emits: ['navigate', 'register', 'unregister', 'appearance', 'mode', 'changed', 'exit', 'leave', 'openLauncherScreen', 'openAllApps', 'shellNavigate', 'create', 'notifications', 'closeCreate', 'settings', 'endHomeEdit'],
		setup(props, { emit }) {
			const rec: PaneRecord = { props, emit: (ev, ...args) => (emit as (e: string, ...a: unknown[]) => void)(ev, ...args), unmounted: false, paths: [] };
			// 本物のペインは path の変わりを見て、自分のルーターをその道筋へ置き換える（同じ時機の watch で、見えた値を控える）
			watch(() => (props as Record<string, unknown>).path, path => { rec.paths.push(path); });
			mocks.panes.push(rec);
			onBeforeUnmount(() => { rec.unmounted = true; });
			return () => el('div', { class: 'pane-stub' });
		},
	}) };
});
// 本物の作成の面（PC は HatagoesDialog → MkModal）の代わりに、開いているかと中身だけを描く
vi.mock('@/components/hatagoes/HatagoesCreateHost.vue', async () => {
	const { defineComponent, h: el } = await import('vue');
	return { default: defineComponent({
		name: 'HatagoesCreateHost',
		props: ['open', 'mobile', 'maxHeight', 'returnFocus', 'anchor', 'look', 'motionStyle'],
		emits: ['close', 'closed'],
		setup(props, { slots, emit }) {
			mocks.createHost = { props, close: () => emit('close') };
			return () => (props.open ? el('div', { class: 'create-host-stub' }, slots.default?.()) : null);
		},
	}) };
});
vi.mock('@/pages/notifications.vue', async () => {
	const { defineComponent, h: el } = await import('vue');
	const { definePage } = await import('@/page.js');
	// defineAsyncComponent が default を取るように、ES モジュールの印を付ける
	return { __esModule: true, default: defineComponent({
		name: 'NotificationsPage',
		// 既定値を undefined にして、渡し忘れが false に化けないようにする
		props: { active: { type: Boolean, default: undefined } },
		setup(props) {
			definePage(() => ({ title: 'notifications' }));
			mocks.notifications++;
			mocks.notificationProps = props;
			return () => el('div', { class: 'notifications-stub' });
		},
	}) };
});
vi.mock('@/utility/hatagoes-preferences.js', async () => {
	const { ref } = await import('vue');
	const { vi: v } = await import('vitest');
	const { defaultHataskHomeLayout } = await import('@/utility/hatask-home-layout.js');
	return {
		useHatagoesPreferences: () => {
			mocks.prefs = { homeLayout: ref({ ...defaultHataskHomeLayout(), darkSync: true }), load: v.fn(async () => {}), save: v.fn(async () => {}) };
			return mocks.prefs;
		},
	};
});
vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
// テーマ（theme.ts）が読む os.js の先は、ここでは使わない（glass/dark-base.test.ts と同じ）
vi.mock('@/os.js', () => ({ alert: vi.fn() }));
// ログインしている扱いなので、読み込んだ部品が端末の設定をサーバーへ読みに行く。返事は返さない
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: () => new Promise(() => {}) }));

const openRoute = vi.fn();
const toast = vi.fn();
/** UI V の根（virtual.vue）が置く、ページの見出しの受け口の代わり */
const receiver = vi.fn();
const state = reactive({ uid: 'cal', kind: 'cal', portrait: false, active: false });
const events: string[] = [];
/** 板の「戻れるか」「戻る」の口（defineExpose） */
const nav = shallowRef<VBoardNav | null>(null);
let app: App | undefined;
let host: HTMLElement;

async function mount(kind: string, o: { portrait?: boolean; active?: boolean } = {}) {
	state.uid = kind;
	state.kind = kind;
	state.portrait = o.portrait ?? false;
	state.active = o.active ?? false;
	host = window.document.createElement('div');
	window.document.body.append(host);
	const actions = createVActions({ goToPage: () => true });
	registerActions(actions, { openRoute, toast });
	app = createApp({
		setup() {
			provideMetadataReceiver(receiver);
			return () => h(VGlassPage, { ref: nav, uid: state.uid, kind: state.kind, portrait: state.portrait, active: state.active, onExit: () => events.push('exit'), onMoved: () => events.push('moved') });
		},
	});
	app.provide(V_ACTIONS, actions);
	app.mount(host);
	await nextTick();
	await nextTick();
}

const pane = () => mocks.panes.at(-1)!;
const frame = () => host.firstElementChild as HTMLElement;
const band = () => host.querySelector<HTMLElement>('.app-band');

beforeEach(() => {
	mocks.panes.length = 0;
	mocks.notifications = 0;
	mocks.notificationProps = null;
	mocks.prefs = null;
	mocks.createHost = null;
	openRoute.mockClear();
	toast.mockClear();
	receiver.mockClear();
	events.length = 0;
	nav.value = null;
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	const root = window.document.documentElement;
	delete root.dataset.colorScheme;
	root.style.removeProperty('--MI_THEME-bg');
	root.style.removeProperty('--MI_THEME-fg');
});

describe('VGlassPage：中身', () => {
	test('Hatask の種類は本物のペインを PAGE_PATHS の道筋で描く（外枠と同じ値）', async () => {
		await mount('cal');
		expect(mocks.panes).toHaveLength(1);
		const p = pane().props;
		expect(p.app).toBe('hatask');
		expect(p.path).toBe('/hatask?tab=cal');
		expect(p.active).toBe(false);
		expect(p.wide).toBe(true);
		expect(p.lookChosen).toBe(true);
		expect(Array.isArray(p.launcherApps)).toBe(true);
		expect((p.launcherApps as unknown[]).length).toBeGreaterThan(0);
		// 帯はない（Hatask は外枠の置き場を使わない）
		expect(band()).toBeNull();
		for (const k of ['feedHeader', 'feedCase', 'feedOverlay', 'hatadyLookActions', 'hatadyLookRow2', 'hatadyLookPop']) expect(p[k] ?? null).toBeNull();
	});

	test('active はそのまま paneActive になる', async () => {
		await mount('todo', { active: true });
		expect(pane().props.active).toBe(true);
		state.active = false;
		await nextTick();
		expect(pane().props.active).toBe(false);
		expect(mocks.panes).toHaveLength(1);
	});

	test('ホームは、本物のホームの並び（homeV4）を読んで渡し、並べ替えの保存は本物の保存へ', async () => {
		await mount('home');
		expect(mocks.prefs!.load).toHaveBeenCalledTimes(1);
		const p = pane().props;
		expect(p.app).toBe('hatask');
		expect(p.path).toBe('/hatask');
		expect(p.homeLayout).toEqual(mocks.prefs!.homeLayout.value);
		// ダーク連動は、ホームの並びの darkSync と夜の見た目から（外枠の hataskHomeDarkSync と同じ）
		expect(p.darkSync).toBe(true);
		const layout = { ...(p.homeLayout as object) };
		await (p.saveHomeLayout as (l: unknown) => Promise<void>)(layout);
		expect(mocks.prefs!.save).toHaveBeenCalledWith('homeV4', layout);
	});

	test('ホームの並びを保存できなかったら、外枠と同じ知らせを出して投げ直す', async () => {
		await mount('home');
		mocks.prefs!.save.mockRejectedValueOnce(new Error('x'));
		await expect((pane().props.saveHomeLayout as (l: unknown) => Promise<void>)({})).rejects.toThrow('x');
		expect(toast).toHaveBeenCalledTimes(1);
	});

	test('ホームのほかの種類は、ホームの並びを読まない', async () => {
		await mount('meal');
		expect(mocks.prefs).toBeNull();
		expect(pane().props.homeLayout).toBeUndefined();
	});

	test('通知は本物の pages/notifications.vue を描く（ペインは使わない）', async () => {
		await mount('notifications');
		await vi.dynamicImportSettled();
		await nextTick();
		expect(mocks.panes).toHaveLength(0);
		expect(mocks.notifications).toBe(1);
		const page = host.querySelector('.notifications-stub')!;
		expect(page).not.toBeNull();
		// 本物の画面と同じく、大きさの入れ物（_pageContainer）の中に描く
		expect(page.parentElement!.classList.contains('_pageContainer')).toBe(true);
		expect(band()).toBeNull();
	});

	test('通知の板は止まっている間だけ active を渡す（前もって描いた板・となりの板では、見ていない通知を既読にしない）', async () => {
		await mount('notifications');
		await vi.dynamicImportSettled();
		await nextTick();
		// 止まっていない板：通知の画面は、一覧に active=false を渡して既読にさせない（pages/notifications.vue）
		expect(mocks.notificationProps!.active).toBe(false);
		state.active = true;
		await nextTick();
		expect(mocks.notificationProps!.active).toBe(true);
		state.active = false;
		await nextTick();
		expect(mocks.notificationProps!.active).toBe(false);
		expect(mocks.notifications).toBe(1);
	});
});

describe('VGlassPage：ページの見出し', () => {
	test('板の中の本物の画面の見出し（definePage）は、UI V の見出し（窓の題）へ渡さない', async () => {
		await mount('notifications');
		await vi.dynamicImportSettled();
		await nextTick();
		expect(mocks.notifications).toBe(1);
		expect(receiver).not.toHaveBeenCalled();
	});
});

describe('VGlassPage：夜の見た目', () => {
	test('forces night look and dark base regardless of user theme', async () => {
		// 使う人は明るいテーマ（Day の見た目・明るい土台）を選んでいる
		const root = window.document.documentElement;
		root.dataset.colorScheme = 'light';
		root.style.setProperty('--MI_THEME-bg', '#ffffff');
		root.style.setProperty('--MI_THEME-fg', '#111111');
		await mount('hatady');
		expect(pane().props.newLook).toBe('night');
		// 夜の見た目は暗い地なので、ロゴは単色（外枠の brandOnDark と同じ）
		expect(pane().props.monochrome).toBe(true);
		expect(frame().classList.contains(glassSkinClass)).toBe(true);
		const vars = darkBaseVars();
		for (const [k, v] of Object.entries(vars)) expect(frame().style.getPropertyValue(k)).toBe(v);
		expect(frame().style.getPropertyValue('--MI_THEME-bg')).not.toBe('#ffffff');
		// Hatady・HataFeed のダーク連動もいつも入れる（暗い表示にそろえる）
		expect(pane().props.darkSync).toBe(true);
	});
});

describe('VGlassPage：Hatady・HataFeed の帯', () => {
	test('Hatady の板だけ上の端に帯があり、帯の中の要素がペインの置き場に渡る', async () => {
		await mount('hatady');
		const p = pane().props;
		expect(p.app).toBe('hatady');
		expect(p.path).toBe('/hatady');
		expect(band()).not.toBeNull();
		// 帯が板の上の端（外枠の最初の子）、その下に中身
		expect(frame().firstElementChild).toBe(band());
		for (const k of ['hatadyLookActions', 'hatadyLookRow2', 'hatadyLookPop']) {
			expect(p[k]).toBeInstanceOf(HTMLElement);
			expect(band()!.contains(p[k] as HTMLElement)).toBe(true);
		}
		expect(p.feedHeader ?? null).toBeNull();
		expect(p.feedCase ?? null).toBeNull();
		// 重ねる層は板いっぱい（外枠の中、帯の外）
		expect(p.feedOverlay).toBeInstanceOf(HTMLElement);
		expect(frame().contains(p.feedOverlay as HTMLElement)).toBe(true);
		expect(band()!.contains(p.feedOverlay as HTMLElement)).toBe(false);
	});

	test('縦長の HataFeed の板は、帯の中の「!」の置き場と入れ物が渡る', async () => {
		await mount('hatafeed', { portrait: true });
		const p = pane().props;
		expect(p.app).toBe('hatafeed');
		expect(p.path).toBe('/hatafeed');
		expect(p.wide).toBe(false);
		expect(band()!.contains(p.feedHeader as HTMLElement)).toBe(true);
		expect(band()!.contains(p.feedCase as HTMLElement)).toBe(true);
		expect(p.feedOverlay).toBeInstanceOf(HTMLElement);
		expect(p.hatadyLookActions ?? null).toBeNull();
	});

	test('帯と中身を合わせた大きさは、板の箱（panelSize）と同じ', async () => {
		await mount('hatady');
		// 外枠が板の箱（倍率で割った大きさ）で、帯と中身はその中に縦に並ぶ（中身が残りを埋める）
		expect([frame().style.width, frame().style.height, frame().style.transform]).toEqual(['1000px', '820px', 'scale(1)']);
		const body = frame().querySelector<HTMLElement>(':scope > .pane-body')!;
		expect(band()!.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(body.querySelector('.pane-stub')).not.toBeNull();
		const dark = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VDarkGlass.vue'), 'utf8');
		expect(dark).toMatch(/display: flex;\s*flex-direction: column;/);
		const page = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VGlassPage.vue'), 'utf8');
		expect(page).toMatch(/\.pane-body \{\s*flex: 1 1 0;\s*min-height: 0;/);
	});

	test('switches layout when orientation flips', async () => {
		await mount('hatady');
		expect(pane().props.wide).toBe(true);
		const wide = { row2: pane().props.hatadyLookRow2, pop: pane().props.hatadyLookPop, actions: pane().props.hatadyLookActions };
		expect([frame().style.width, frame().style.height, frame().style.transform]).toEqual(['1000px', '820px', 'scale(1)']);
		state.portrait = true;
		await nextTick();
		await nextTick();
		expect(pane().props.wide).toBe(false);
		expect([frame().style.width, frame().style.height, frame().style.transform]).toEqual(['380px', '690px', 'scale(2)']);
		// 帯の置き場の要素も付け替わる
		expect(pane().props.hatadyLookRow2).toBeInstanceOf(HTMLElement);
		expect(pane().props.hatadyLookRow2).not.toBe(wide.row2);
		expect(band()!.contains(pane().props.hatadyLookRow2 as HTMLElement)).toBe(true);
		expect(pane().props.hatadyLookPop ?? null).toBeNull();
		expect(pane().props.hatadyLookActions).toBe(wide.actions);
		// ペインは作り直さない
		expect(mocks.panes).toHaveLength(1);
		state.portrait = false;
		await nextTick();
		await nextTick();
		expect(pane().props.wide).toBe(true);
		expect(pane().props.hatadyLookPop).toBeInstanceOf(HTMLElement);
	});
});

describe('VGlassPage：板の外へ出る道', () => {
	test('別のアプリへ移る（navigate）と、VActions.openRoute にアドレスバーの住所を渡す', async () => {
		await mount('cal');
		pane().emit('navigate', '/hatady');
		expect(openRoute).toHaveBeenCalledWith(PAGE_PATHS.hatady);
		pane().emit('navigate', '/@alice');
		expect(openRoute).toHaveBeenLastCalledWith('/@alice');
	});

	test('同じペインの中で移るだけ（その種類の中の 1 件など）なら、板の中に残る（道筋だけ控える）', async () => {
		await mount('cal');
		pane().emit('navigate', '/hatask?tab=cal&hgKind=event&hgId=e1');
		await nextTick();
		expect(openRoute).not.toHaveBeenCalled();
		expect(pane().props.path).toBe('/hatask?tab=cal&hgKind=event&hgId=e1');
		expect(mocks.panes).toHaveLength(1);
	});

	test('ホームの板の /hatask?tab=home は、自分の種類の住所なので板の中に残る', async () => {
		await mount('home');
		pane().emit('navigate', '/hatask?tab=home');
		await nextTick();
		expect(openRoute).not.toHaveBeenCalled();
		expect(pane().props.path).toBe('/hatask?tab=home');
	});

	test('同じペインの中でも、別の種類の板の住所へ移ったら、その板を開き（openRoute）、この板はもとの道筋に戻す', async () => {
		await mount('cal');
		pane().emit('navigate', '/hatask?tab=todo');
		expect(openRoute).toHaveBeenCalledExactlyOnceWith(PAGE_PATHS.todo);
		await nextTick();
		await nextTick();
		expect(pane().props.path).toBe('/hatask?tab=cal');
		// ペインには、移った先といったん渡してから、もとの道筋を渡し直す（本物のペインは、ここで自分のルーターをもとの道筋へ置き換える）
		expect(pane().paths).toEqual(['/hatask?tab=todo', '/hatask?tab=cal']);
		expect(mocks.panes).toHaveLength(1);
	});

	test('置き換え（navigate の replace）は、別の種類の住所でも板の中に残る（画面が自分で直した道筋で、ほかの板へ回さない）', async () => {
		await mount('cal');
		pane().emit('navigate', '/hatask?tab=todo', true);
		await nextTick();
		expect(openRoute).not.toHaveBeenCalled();
		expect(pane().props.path).toBe('/hatask?tab=todo');
	});

	test('leave は道筋のまま、shellNavigate はアドレスバーの住所で openRoute へ', async () => {
		await mount('home');
		pane().emit('leave', '/hata-igo');
		expect(openRoute).toHaveBeenLastCalledWith('/hata-igo');
		pane().emit('shellNavigate', '/hatask?tab=mood');
		expect(openRoute).toHaveBeenLastCalledWith(PAGE_PATHS.mood);
		pane().emit('shellNavigate', '/hatafeed');
		expect(openRoute).toHaveBeenLastCalledWith(PAGE_PATHS.hatafeed);
	});

	test('すべてのアプリ・通知・よく使う画面', async () => {
		await mount('home');
		pane().emit('openAllApps', 'hataskey');
		expect(openRoute).toHaveBeenLastCalledWith('/hatask?view=apps');
		pane().emit('notifications');
		expect(openRoute).toHaveBeenLastCalledWith(PAGE_PATHS.notifications);
		pane().emit('openLauncherScreen', 'hatask.todo');
		expect(openRoute).toHaveBeenLastCalledWith(PAGE_PATHS.todo);
		openRoute.mockClear();
		pane().emit('openLauncherScreen', 'no-such-screen');
		expect(openRoute).not.toHaveBeenCalled();
	});

	test('exit は親へ知らせる（焚き火へ戻るのは VPageHost）', async () => {
		await mount('hatafeed');
		pane().emit('exit');
		expect(events).toEqual(['exit']);
	});
});

describe('VGlassPage：戻るの口（use-v-history の VBoardNav。ペインの中で移った道筋の履歴）', () => {
	test('同じペインの中で進む（navigate）たびに moved を出し、戻れるようになる。戻ると 1 つ前の道筋をペインに渡す（最初の道筋まで）', async () => {
		await mount('cal');
		expect(nav.value?.canGoBack()).toBe(false);
		pane().emit('navigate', '/hatask?tab=cal&hgKind=event&hgId=e1');
		pane().emit('navigate', '/hatask?tab=cal&hgKind=event&hgId=e2');
		await nextTick();
		expect(events).toEqual(['moved', 'moved']);
		expect(nav.value?.canGoBack()).toBe(true);
		nav.value?.goBack();
		await nextTick();
		expect(pane().props.path).toBe('/hatask?tab=cal&hgKind=event&hgId=e1');
		nav.value?.goBack();
		await nextTick();
		expect(pane().props.path).toBe('/hatask?tab=cal');
		expect(nav.value?.canGoBack()).toBe(false);
		// 戻るは積まない
		expect(events).toEqual(['moved', 'moved']);
		expect(openRoute).not.toHaveBeenCalled();
	});

	test('置き換え（replace）は積まず、今の所を差し替える', async () => {
		await mount('cal');
		pane().emit('navigate', '/hatask?tab=cal&hgKind=event&hgId=e1');
		pane().emit('navigate', '/hatask?tab=cal&hgKind=event&hgId=e2', true);
		await nextTick();
		expect(events).toEqual(['moved']);
		nav.value?.goBack();
		await nextTick();
		expect(pane().props.path).toBe('/hatask?tab=cal');
		expect(nav.value?.canGoBack()).toBe(false);
	});

	test('別の種類の板へ回した（movedPath をいったん入れて戻した）ときと、板の外へ出たときは積まない', async () => {
		await mount('cal');
		pane().emit('navigate', '/hatask?tab=todo');
		pane().emit('navigate', '/hatady');
		await nextTick();
		await nextTick();
		expect(events).toEqual([]);
		expect(nav.value?.canGoBack()).toBe(false);
	});

	test('通知の板（ペインなし）は戻れない', async () => {
		await mount('notifications');
		expect(nav.value?.canGoBack()).toBe(false);
		nav.value?.goBack();
	});
});

describe('VGlassPage：外枠の受け持ち', () => {
	test('register・unregister で受け取ったアプリの口で、そのアプリの設定を開く。Hatask の設定は外枠の設定の画面', async () => {
		await mount('hatady');
		const bridge = { openSettings: vi.fn(), create: vi.fn() };
		pane().emit('register', 'hatady', bridge);
		pane().emit('settings', 'hatady', 'display');
		expect(bridge.openSettings).toHaveBeenCalledWith('display');
		pane().emit('unregister', 'hatady', bridge);
		pane().emit('settings', 'hatady');
		expect(bridge.openSettings).toHaveBeenCalledTimes(1);
		pane().emit('settings', 'hatask');
		expect(openRoute).toHaveBeenLastCalledWith('/hatask?view=settings');
	});

	test('アプリの口がまだないアプリの設定（ホームの板の Hatady・HataFeed の設定）は、そのアプリの板を開く', async () => {
		await mount('home');
		pane().emit('settings', 'hatady');
		expect(openRoute).toHaveBeenLastCalledWith(PAGE_PATHS.hatady);
		pane().emit('openLauncherScreen', 'hatafeed.display-settings');
		await nextTick();
		expect(openRoute).toHaveBeenLastCalledWith(PAGE_PATHS.hatafeed);
		expect(toast).not.toHaveBeenCalled();
	});

	test('アプリの口が設定を開けなかったら、外枠と同じ知らせを出す', async () => {
		await mount('hatady');
		pane().emit('register', 'hatady', { openSettings: vi.fn(() => Promise.reject(new Error('x'))), create: vi.fn() });
		pane().emit('settings', 'hatady');
		await nextTick();
		await nextTick();
		expect(toast).toHaveBeenCalledTimes(1);
		expect(openRoute).not.toHaveBeenCalled();
	});

	test('別の口を外す知らせでは、今の口を外さない（外枠の unregisterBridge と同じ）', async () => {
		await mount('hatady');
		const a = { openSettings: vi.fn(), create: vi.fn() };
		const b = { openSettings: vi.fn(), create: vi.fn() };
		pane().emit('register', 'hatady', a);
		pane().emit('register', 'hatady', b);
		pane().emit('unregister', 'hatady', a);
		pane().emit('settings', 'hatady');
		expect(b.openSettings).toHaveBeenCalledTimes(1);
		expect(a.openSettings).not.toHaveBeenCalled();
	});

	test('appearance で受け取った見た目を、そのペインに渡し返す', async () => {
		await mount('cal');
		const look = { theme: 'night', cssVars: { '--x': '1' } };
		pane().emit('appearance', look);
		await nextTick();
		expect(pane().props.appearance).toEqual(look);
	});
});

describe('VGlassPage：作成の口（外枠 pages/hatagoes.vue の create と同じ分け方。＋ の追加メニューが VPageHost の createOf で引く）', () => {
	type Board = VBoardNav & { create(app: string, kind: string): void };
	const board = () => nav.value as unknown as Board;
	const flush = async () => {
		for (let i = 0; i < 4; i++) await nextTick();
	};
	const stub = () => host.ownerDocument.querySelector('.create-host-stub');
	const surface = () => host.ownerDocument.querySelector<HTMLElement>('.create-host-stub section[role="dialog"][data-hatagoes-create-menu] > .htk-root.htk-goes-inline');
	const bridgeOf = (create: (...a: unknown[]) => Promise<void> = async () => {}) => ({ openSettings: vi.fn(), create: vi.fn(create) });

	test('きもち・ごはんは、その種類の板の道筋へ（作成の面は開かない）。ホームの板からなら、その種類の板を開く', async () => {
		await mount('home');
		board().create('hatask', 'mood');
		expect(openRoute).toHaveBeenCalledExactlyOnceWith(PAGE_PATHS.mood);
		expect(mocks.createHost?.props.open ?? false).toBe(false);
		app?.unmount();
		host.remove();
		openRoute.mockClear();
		await mount('meal');
		board().create('hatask', 'meal');
		await nextTick();
		expect(openRoute).not.toHaveBeenCalled();
		expect(pane().props.path).toBe('/hatask?tab=meal');
		expect(events).toEqual([]);
	});

	test('料理（cooking）はレシピのタブへ、おはな（garden）はおはなのタブへ（外枠と同じ。板の中で移れば戻れる）', async () => {
		await mount('meal');
		board().create('hatask', 'cooking');
		await nextTick();
		expect(openRoute).not.toHaveBeenCalled();
		expect(pane().props.path).toBe('/hatask?tab=recipe');
		expect(events).toEqual(['moved']);
		expect(board().canGoBack()).toBe(true);
		app?.unmount();
		host.remove();
		events.length = 0;
		await mount('flowers');
		board().create('hatask', 'garden');
		await nextTick();
		expect(pane().props.path).toBe('/hatask?tab=garden');
		expect(events).toEqual([]);
	});

	test('予定・ToDo は作成の面を開き、Hatask の口の create に kind・中断の合図・作成の面を渡す。閉じる（closeCreate）で中断して閉じる', async () => {
		await mount('cal', { active: true });
		const bridge = bridgeOf();
		pane().emit('register', 'hatask', bridge);
		const before = escStack.size;
		board().create('hatask', 'event');
		await flush();
		expect(stub()).not.toBeNull();
		expect(mocks.createHost!.props.mobile).toBe(false);
		expect(mocks.createHost!.props.look).toBe(true);
		expect(escStack.size).toBe(before + 1);
		const [kind, signal, place] = bridge.create.mock.calls[0] as [string, AbortSignal, HTMLElement];
		expect(kind).toBe('event');
		expect(signal.aborted).toBe(false);
		expect(place).toBe(surface());
		expect(place.dataset.embedded).toBe('true');
		pane().emit('closeCreate');
		await flush();
		expect(stub()).toBeNull();
		expect(signal.aborted).toBe(true);
		expect(escStack.size).toBe(before);
	});

	test('ペインの create（Hatask のホームの ＋ など）も同じ道を通る。口がまだなければ、登録されるまで待つ', async () => {
		await mount('todo', { active: true });
		pane().emit('create', 'hatask', 'todo');
		await flush();
		const bridge = bridgeOf();
		pane().emit('register', 'hatask', bridge);
		await flush();
		expect(bridge.create).toHaveBeenCalledTimes(1);
		expect(bridge.create.mock.calls[0][0]).toBe('todo');
		expect(bridge.create.mock.calls[0][2]).toBe(surface());
	});

	test('作成の面の見た目は夜。Hatask の見た目（appearance）とモード（mode）を作成の面へ渡す（外枠と同じ）', async () => {
		await mount('cal', { active: true });
		pane().emit('register', 'hatask', bridgeOf());
		pane().emit('appearance', { theme: 'night', cssVars: { '--x': '1' } });
		pane().emit('mode', 'dark');
		board().create('hatask', 'event');
		await flush();
		const s = surface()!;
		expect(s.dataset.theme).toBe('night');
		expect(s.dataset.mode).toBe('dark');
		expect(s.style.getPropertyValue('--x')).toBe('1');
		const section = s.parentElement!;
		expect(section.dataset.look).toBe('true');
		expect(section.getAttribute('aria-label')).toBe(i18n.ts._hata._hatask._shell.create);
		expect(section.style.getPropertyValue('--hl-panel')).not.toBe('');
	});

	test('作成画面を開けなかったら、外枠と同じ知らせ（couldNotOpenEditor）を出して閉じる', async () => {
		await mount('cal', { active: true });
		pane().emit('register', 'hatask', bridgeOf(() => Promise.reject(new Error('x'))));
		board().create('hatask', 'todo');
		await flush();
		expect(toast).toHaveBeenCalledExactlyOnceWith(i18n.ts._hata._hatask._shell.couldNotOpenEditor);
		expect(stub()).toBeNull();
	});

	test('作成の面の外を押した・Esc の積み重ね（戻る）で閉じる', async () => {
		await mount('cal', { active: true });
		const bridge = bridgeOf();
		pane().emit('register', 'hatask', bridge);
		board().create('hatask', 'event');
		await flush();
		mocks.createHost!.close();
		await flush();
		expect(stub()).toBeNull();
		board().create('hatask', 'event');
		await flush();
		expect(stub()).not.toBeNull();
		expect(escStack.handle()).toBe(true);
		await flush();
		expect(stub()).toBeNull();
	});

	test('板を離れたら（active が false）、作成の面を閉じる', async () => {
		await mount('cal', { active: true });
		const bridge = bridgeOf();
		pane().emit('register', 'hatask', bridge);
		board().create('hatask', 'event');
		await flush();
		state.active = false;
		await flush();
		expect(stub()).toBeNull();
		expect((bridge.create.mock.calls[0][1] as AbortSignal).aborted).toBe(true);
	});

	test('Hatady の板では、Hatady の口の create に kind だけを渡す（作成の面は開かない。集中のあとの記録と同じ道）', async () => {
		await mount('hatady', { active: true });
		const bridge = bridgeOf();
		pane().emit('register', 'hatady', bridge);
		board().create('hatady', 'activity');
		await flush();
		expect(bridge.create).toHaveBeenCalledTimes(1);
		expect(bridge.create.mock.calls[0][0]).toBe('activity');
		expect(bridge.create.mock.calls[0][2]).toBeUndefined();
		expect(stub()).toBeNull();
	});

	test('口のないほかのアプリ（ホームの板の Hatady など）は、外枠のように裏でアプリを組めないので、そのアプリの板を開く', async () => {
		await mount('home', { active: true });
		board().create('hatady', 'activity');
		await flush();
		expect(openRoute).toHaveBeenCalledExactlyOnceWith(PAGE_PATHS.hatady);
		expect(stub()).toBeNull();
	});
});
