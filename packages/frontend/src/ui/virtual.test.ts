/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventEmitter } from 'eventemitter3';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { createApp, nextTick, reactive, ref } from 'vue';
import locales from '../../../../locales/index.js';
import { DEFAULT_PREFS, loadPrefs } from './virtual/logic/prefs.js';
import { customize, qualityFor } from './virtual/logic/quality.js';
import { announceArrive, announceStart, failText } from './virtual/logic/floors.js';
import { personLook } from './virtual/person-look.js';
import { liveV } from './virtual/data/live.js';
import { vStorage } from './virtual/data/prefs.js';
import { popups } from '@/os.js';
import { registerActions } from './virtual/inject.js';
import { escStack } from './virtual/esc.js';
import { createHatagoesFocusTimer, startHatagoesFocusTimer, writeHatagoesFocusTimer } from '@/utility/hatagoes-focus-timer.js';
import Virtual from './virtual.vue';
import { CLOSE_BELOW_WIDTH, CLOSE_ROOM } from './virtual/chrome/page-room.js';
import type * as Misskey from 'misskey-js';
import type { App, Ref } from 'vue';
import type { PageMetadata } from '@/page.js';
import type { VBootFrame, VEmitter, VFloor, VFrame, VQualityState, VRingEntry, VWorldEvents } from './virtual/world-types.js';
import type { VActions } from './virtual/inject.js';
import MkUISetupStub from '@/components/MkUISetup.vue';
import { mainRouter } from '@/router.js';
import { invalidateMutedUsers } from '@/utility/muted-users.js';
import { shouldSuppressAnnouncementDialogs } from '@/utility/announcement-dialog-suppression.js';
import { updateI18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';

/** 無ければ投げる（テストの中で、要素などが無いことを `!` で黙らせない） */
function must<T>(v: T | null | undefined): T {
	if (v == null) throw new Error('見つからない');
	return v;
}

type FakeWorld = {
	events: VEmitter<VWorldEvents>;
	internals: Record<string, unknown> | null;
	start: ReturnType<typeof vi.fn>;
	resumeAfterLowSpec: ReturnType<typeof vi.fn>;
	dispose: ReturnType<typeof vi.fn>;
	goToPage: ReturnType<typeof vi.fn>;
	setPeople: ReturnType<typeof vi.fn>;
	seatAnchor: ReturnType<typeof vi.fn>;
	setViewing: ReturnType<typeof vi.fn>;
	setReduceMotion: ReturnType<typeof vi.fn>;
	setMascot: ReturnType<typeof vi.fn>;
	wave: ReturnType<typeof vi.fn>;
	emitCapsule: ReturnType<typeof vi.fn>;
	setCapsuleTimeline: ReturnType<typeof vi.fn>;
	setSound: ReturnType<typeof vi.fn>;
	setPrefs: ReturnType<typeof vi.fn>;
	setRing: ReturnType<typeof vi.fn>;
	openTemp: ReturnType<typeof vi.fn>;
	closeTemp: ReturnType<typeof vi.fn>;
	setTempMax: ReturnType<typeof vi.fn>;
	pageHost: ReturnType<typeof vi.fn>;
	setPageRoom: ReturnType<typeof vi.fn>;
	setTapGate: ReturnType<typeof vi.fn>;
	setQuality: ReturnType<typeof vi.fn>;
	goFloor: ReturnType<typeof vi.fn>;
	setUpperAllowed: ReturnType<typeof vi.fn>;
	skipRide: ReturnType<typeof vi.fn>;
	announcementHost: ReturnType<typeof vi.fn<() => HTMLElement>>;
	setAnnouncementPose: ReturnType<typeof vi.fn>;
	dim: ReturnType<typeof vi.fn>;
	shatter: ReturnType<typeof vi.fn<() => Promise<void>>>;
	stoke: ReturnType<typeof vi.fn>;
};

type FakeMe = { id: string; username?: string; name?: string | null; host?: string | null; avatarUrl?: string | null; hideOnlineStatus?: boolean; mutedWords?: Array<string | string[]>; unreadNotificationsCount?: number; unreadAnnouncements?: Array<{ id: string }>; policies: { canUseHatabonfireUpperFloor: boolean } };

const mocks = vi.hoisted(() => ({
	world: null as FakeWorld | null,
	popup: vi.fn((..._args: unknown[]) => ({ dispose: () => {} })),
	reload: vi.fn(),
	injected: null as { world: unknown; actions: unknown } | null,
	receiver: null as ((getter: () => PageMetadata) => void) | null,
	metadata: null as Ref<PageMetadata | null> | null,
	me: null as FakeMe | null,
	stream: null as FakeStream | null,
	useStream: vi.fn(),
	api: vi.fn(),
	loadAvatar: vi.fn(),
	loadMascotArt: vi.fn(),
	updateAccount: vi.fn(),
	postForms: [] as Array<{ props: { reply: unknown; renote: unknown; suppressPostedToast: boolean }; attrs: Record<string, unknown>; emit: (ev: 'posted' | 'esc', note?: unknown) => void }>,
	pageHost: null as { ring: unknown; portrait: unknown; floor: unknown } | null,
	/** VPageHost が外へ出す、輪の項目の書き換え（タイムラインの tl） */
	pageHostRingEntry: null as ((uid: string, patch: Partial<VRingEntry>) => void) | null,
	/** VPageHost が外へ出す、臨時のページの中の移り（route） */
	pageHostRoute: null as ((uid: string, path: string) => void) | null,
	/** VPageHost が外へ出す、板の中で進んだ知らせ（moved） */
	pageHostMoved: null as ((uid: string) => void) | null,
	/** VPageHost が navOf で出す、板の戻るの口（uid → 口） */
	navs: new Map<string, { canGoBack(): boolean; goBack(): void }>(),
	/** VPageHost が createOf で出す、板の作成の口（uid → 口） */
	creates: new Map<string, (app: string, kind: string) => void>(),
	/** os.registerPostFormInterceptor で登録された受け手（登録した順） */
	interceptors: [] as Array<(props: Record<string, unknown>) => boolean>,
}));

/** 送ったものを記録するだけのチャンネル（つながり直しは data/presence.test.ts の偽物で確かめる） */
class FakeChannel extends EventEmitter<Misskey.Channels['hataUiVPresence']['events']> {
	public sent: Array<[string, unknown]> = [];
	public disposed = false;
	constructor(public channel: string) {
		super();
	}
	public send(type: string, body: unknown) {
		this.sent.push([type, body]);
	}
	public dispose() {
		this.disposed = true;
		this.removeAllListeners();
	}
}

class FakeStream extends EventEmitter<Misskey.StreamEvents> {
	public state = 'connected' as const;
	public channels: FakeChannel[] = [];
	public useChannel(channel: string) {
		const c = new FakeChannel(channel);
		this.channels.push(c);
		return c;
	}
}

const ME: FakeMe = { id: 'me', mutedWords: [], policies: { canUseHatabonfireUpperFloor: false } };

// 景色は描き手を立ち上げずに、知らせの入れ物だけを持つ偽物にする
vi.mock('./virtual/world.js', async () => {
	const { createEmitter } = await import('./virtual/world-events.js');
	return {
		createWorld: () => {
			const world: FakeWorld = {
				events: createEmitter<VWorldEvents>(),
				internals: null,
				start: vi.fn(async () => {}),
				resumeAfterLowSpec: vi.fn(),
				dispose: vi.fn(),
				goToPage: vi.fn(() => true),
				setPeople: vi.fn(),
				seatAnchor: vi.fn(() => ({ x: 300, y: 250, visible: true })),
				setViewing: vi.fn(),
				setReduceMotion: vi.fn(),
				setMascot: vi.fn(),
				wave: vi.fn(),
				emitCapsule: vi.fn(),
				setCapsuleTimeline: vi.fn(),
				setSound: vi.fn(),
				setPrefs: vi.fn(),
				setRing: vi.fn(),
				openTemp: vi.fn(() => 'tmp-1'),
				closeTemp: vi.fn(),
				setTempMax: vi.fn(),
				pageHost: vi.fn(() => null),
				setPageRoom: vi.fn(),
				setTapGate: vi.fn(),
				setQuality: vi.fn(),
				goFloor: vi.fn(() => ({ ok: true })),
				setUpperAllowed: vi.fn(),
				skipRide: vi.fn(),
				// お知らせのダイアログの入れ物（本物は CSS3D の板。ここでは外れたままの div）
				announcementHost: vi.fn(() => annHost),
				setAnnouncementPose: vi.fn(),
				dim: vi.fn(),
				shatter: vi.fn(async () => {}),
				stoke: vi.fn(),
			};
			const annHost = window.document.createElement('div');
			mocks.world = world;
			return world;
		},
	};
});
vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
vi.mock('@/stream.js', () => ({ useStream: mocks.useStream }));
vi.mock('./virtual/data/avatar.js', () => ({ loadAvatarImage: mocks.loadAvatar }));
vi.mock('./virtual/data/mascot.js', () => ({ loadMascotArt: mocks.loadMascotArt }));
// 左上の人の所の顔は景色の drawAvatar で描く（描き手がないので何もしない）
vi.mock('./virtual/scene/presence.js', () => ({ drawAvatar: (_p: unknown, _size: number, canvas: HTMLCanvasElement) => canvas }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/os.js', () => ({
	popups: reactive({ value: [] as unknown[] }),
	popup: mocks.popup,
	registerPostFormInterceptor: (fn: (props: Record<string, unknown>) => boolean) => {
		mocks.interceptors.push(fn);
		return () => {
			const at = mocks.interceptors.lastIndexOf(fn);
			if (at >= 0) mocks.interceptors.splice(at, 1);
		};
	},
}));

/** 本物の os.post と同じ順（あとから登録した受け手から）に回し、だれも受けなければ標準の投稿のダイアログ（MkPostFormDialog）を開く */
function post(props: Record<string, unknown>) {
	for (let at = mocks.interceptors.length - 1; at >= 0; at--) {
		if (mocks.interceptors[at](props)) return;
	}
	mocks.popup('MkPostFormDialog', props);
}

vi.mock('./virtual/reload-page.js', () => ({ reloadPage: mocks.reload }));
// お知らせを既読にしたあとのアカウントの書き換え（端末の保存）はしない
vi.mock('@/accounts.js', async importOriginal => ({ ...await importOriginal<typeof import('@/accounts.js')>(), updateCurrentAccount: mocks.updateAccount }));
vi.mock('@/components/MkUISetup.vue', () => ({ default: { name: 'MkUISetupStub', render: () => null } }));
// 下の入力バーの中の本物の投稿欄の代わり（受け取った相手を控え、posted を出せる）
vi.mock('@/components/MkPostForm.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({
		name: 'MkPostForm',
		props: { reply: { default: null }, renote: { default: null }, fixed: Boolean, autofocus: Boolean, confirmLocalOnly: { type: Function, default: undefined }, suppressPostedToast: Boolean },
		emits: ['posted', 'esc', 'cancel'],
		setup(props, { emit, attrs }) {
			mocks.postForms.push({ props, attrs, emit: (ev: 'posted' | 'esc', note?: unknown) => emit(ev, note) });
			return () => h('div', { 'data-htk-weather-postform': '' }, [h('header'), h('div', [h('textarea', { 'data-cy-post-form-text': '' })]), h('footer')]);
		},
	}) };
});
vi.mock('@@/js/config.js', async importOriginal => ({ ...await importOriginal<typeof import('@@/js/config.js')>(), instanceName: 'Test instance' }));
// メインのルーターは小さな道筋の表の本物の Nirax（navHook・same を確かめる）
vi.mock('@/router.js', async () => {
	const { defineComponent } = await import('vue');
	const { Nirax } = await import('@/lib/nirax.js');
	const page = defineComponent({ render: () => null });
	const routes = ['/', '/settings', '/@:acct', '/my/drive'].map(path => ({ path, component: page }));
	return { mainRouter: new Nirax(routes, '/', true, page) };
});
vi.mock('@/page.js', () => ({
	provideMetadataReceiver: (receiver: typeof mocks.receiver) => { mocks.receiver = receiver; },
	provideReactiveMetadata: (metadata: Ref<PageMetadata | null>) => { mocks.metadata = metadata; },
}));
// 板の中身の置き場の代わりに、渡した輪と縦横を覚える（中の本物の画面はここでは描かない。VPageHost.test.ts で確かめる）
vi.mock('./virtual/chrome/VPageHost.vue', async () => {
	const { defineComponent } = await import('vue');
	return { default: defineComponent({
		name: 'VPageHost',
		props: ['ring', 'portrait', 'floor'],
		emits: ['ringEntry', 'route', 'moved'],
		setup(props, { emit, expose }) {
			mocks.pageHost = props;
			mocks.pageHostRingEntry = (uid, patch) => emit('ringEntry', uid, patch);
			mocks.pageHostRoute = (uid, path) => emit('route', uid, path);
			mocks.pageHostMoved = uid => emit('moved', uid);
			expose({ navOf: (uid: string) => mocks.navs.get(uid) ?? null, createOf: (uid: string) => mocks.creates.get(uid) ?? null });
			return () => null;
		},
	}) };
});
// 共通の層の代わりに、配られた窓口を受け取って覚える
vi.mock('./_common_/common.vue', async () => {
	const { defineComponent, inject } = await import('vue');
	const { V_ACTIONS, V_WORLD } = await import('./virtual/inject.js');
	return { default: defineComponent({
		setup() {
			mocks.injected = { world: inject(V_WORLD), actions: inject(V_ACTIONS) };
			return () => null;
		},
	}) };
});

const frame = (o: Partial<VBootFrame>): VBootFrame => ({
	phase: 'lighting', light: 1, fade: 0, fallbackDial: false, numeralLit: false, shown: 0, dial: { x: 512, y: 220, r: 40 }, floor: 1, ...o,
});

/** CSS モジュールの class（テストでは _名前_ハッシュ になる）で探す */
const part = <T extends Element = HTMLElement>(root: ParentNode, name: string) => root.querySelector<T>(`[class*="_${name}_"]`);

let app: App | undefined;
/** この回の偽のストリーム（mocks.stream と同じ物） */
let stream = new FakeStream();
let host = window.document.createElement('div');
let originalTitle: string;

function mount(path = '/') {
	mainRouter.replaceByPath(path);
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp(Virtual);
	app.mount(host);
	return mocks.world!;
}

function unmount() {
	app?.unmount();
	app = undefined;
}

beforeEach(() => {
	originalTitle = window.document.title;
	mocks.world = null;
	mocks.injected = null;
	mocks.receiver = null;
	mocks.metadata = null;
	mocks.popup.mockClear();
	mocks.reload.mockClear();
	mocks.me = ME;
	stream = new FakeStream();
	mocks.stream = stream;
	mocks.useStream.mockReset().mockImplementation(() => mocks.stream);
	mocks.api.mockReset().mockResolvedValue([]);
	mocks.loadAvatar.mockReset().mockResolvedValue(null);
	mocks.loadMascotArt.mockReset().mockResolvedValue(null);
	mocks.updateAccount.mockReset();
	mocks.postForms.length = 0;
	mocks.pageHost = null;
	mocks.pageHostRingEntry = null;
	mocks.pageHostRoute = null;
	mocks.pageHostMoved = null;
	mocks.navs.clear();
	mocks.creates.clear();
	mocks.interceptors.length = 0;
	invalidateMutedUsers();
	window.localStorage.clear();
	// 既存のラウンジ利用者。初回起動はこの保存値を外して試す。
	vStorage.setItem('campfire-mock:prefs', '{"floor":1}');
});
afterEach(() => {
	unmount();
	host.remove();
	updateI18n(locales['ja-JP']);
	window.document.title = originalTitle;
	invalidateMutedUsers();
});

describe('Hataskey UI V の入口', () => {
	test('起動画面が出て、bootFrame.shown で進みの線が伸びる', () => {
		const world = mount();
		const boot = host.querySelector('[role="progressbar"]')!;
		expect(boot).not.toBeNull();
		expect(boot.getAttribute('aria-label')).toBe('Hataskey UI V を読み込んでいます');
		expect(boot.getAttribute('aria-valuemin')).toBe('0');
		expect(boot.getAttribute('aria-valuemax')).toBe('100');
		expect(boot.getAttribute('aria-valuenow')).toBe('0');
		expect(part(boot, 'bn-title')?.textContent).toBe('UI を読み込んでいます');
		expect(part(boot, 'bn-step-text')?.textContent).toBe('描画の準備をしています');
		expect(part(boot, 'boot-dial')?.getAttribute('aria-hidden')).toBe('true');
		expect(window.document.documentElement.classList.contains('booting')).toBe(true);
		const arc = part<SVGPathElement>(boot, 'bd-arc')!;
		expect(arc.getAttribute('pathLength')).toBe('1');
		expect(arc.getAttribute('stroke-dasharray')).toBe('1 1');

		world.events.emit('bootFrame', frame({ shown: 0.25 }));
		expect(arc.getAttribute('stroke-dashoffset')).toBe('0.7500');
		world.events.emit('bootFrame', frame({ shown: 0.6 }));
		expect(arc.getAttribute('stroke-dashoffset')).toBe('0.4000');
		expect(boot.getAttribute('aria-valuenow')).toBe('60');
		// 進みの線は、3D の階数計の外縁（文字盤の半径の 1.17 倍）に掛かる半円
		expect(arc.getAttribute('d')).toBe('M465.2 220.0 A46.8 46.8 0 0 1 558.8 220.0');
		// 灯りが点いている間は、進みの線が灯りと一緒に出る
		expect(arc.style.opacity).toBe('1.000');
		// 描き手が立ち上がったら地は透けて、扉（3D）が見える
		expect(part(boot, 'boot-bg')!.style.opacity).toBe('0');
	});

	test('2F で始めるときは、景色が知らせた書斎を組んでいる字になる（階で字を替えない）', async () => {
		const world = mount();
		world.events.emit('bootFrame', frame({ floor: 2 }));
		world.events.emit('bootStep', { step: 'study' });
		await nextTick();
		expect(part(host, 'bn-title')?.textContent).toBe('UI を読み込んでいます');
		expect(part(host, 'bn-step-text')?.textContent).toBe('書斎を組み立てています');
	});

	test('done のコマで起動画面を外す', async () => {
		const world = mount();
		world.events.emit('bootFrame', frame({ phase: 'opening', shown: 1, numeralLit: true }));
		await nextTick();
		expect(host.querySelector('[role="progressbar"]')).not.toBeNull();
		world.events.emit('bootFrame', frame({ phase: 'done', shown: 1, fade: 1, numeralLit: true }));
		await nextTick();
		expect(host.querySelector('[role="progressbar"]')).toBeNull();
		expect(part(host, 'boot-note')).toBeNull();
		expect(window.document.documentElement.classList.contains('booting')).toBe(false);
	});

	test('rendererFailed で、モックの文と「ほかの UI に切り替える」を出し、押すと UI の選択画面を開く', async () => {
		const world = mount();
		world.events.emit('rendererFailed', { message: 'WebGPU is not available', overDoors: false });
		await nextTick();
		const box = host.querySelector('[role="alertdialog"]')!;
		expect(box).not.toBeNull();
		expect(box.getAttribute('aria-modal')).toBe('true');
		// 景色の側（world/readability.js）が素の class 名で探す
		expect(box.classList.contains('glass')).toBe(true);
		expect(box.textContent).toContain('この端末では表示できませんでした（WebGPU is not available）');
		expect(window.document.getElementById(box.getAttribute('aria-labelledby')!)?.textContent).toBe('この端末では表示できませんでした');
		expect(box.querySelector('i.ti.ti-alert-triangle')?.getAttribute('aria-hidden')).toBe('true');
		const buttons = [...box.querySelectorAll('button')];
		expect(buttons.map(b => b.textContent)).toEqual(['ほかの UI に切り替える']);
		const go = buttons[0];
		expect(go.classList.contains('glass-btn')).toBe(true);
		expect(window.document.activeElement).toBe(go);
		// 起動画面は進みを読み上げるのをやめ、暗い地だけを残す
		expect(host.querySelector('[role="progressbar"]')).toBeNull();
		expect(part(host, 'boot-bg')!.style.opacity).toBe('1');
		// 窓の外（景色の層・起動画面）は押せない
		expect(host.querySelector<HTMLElement>('#v-scene')!.inert).toBe(true);

		go.click();
		expect(mocks.popup).toHaveBeenCalledTimes(1);
		const component = mocks.popup.mock.calls[0][0] as { __asyncLoader: () => Promise<unknown> };
		// 読み込むのは UI の選択画面（偽物のモジュールは default を外さずに返る）
		const loaded = await component.__asyncLoader() as { default?: unknown };
		expect(loaded.default ?? loaded).toBe(MkUISetupStub);
		// Tab は窓の中だけを回り、Esc では閉じない
		go.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
		expect(window.document.activeElement).toBe(go);
		go.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await nextTick();
		expect(host.querySelector('[role="alertdialog"]')).not.toBeNull();
	});

	test('deviceLost で、窓を出し、「読み込み直す」でページを読み込み直し、「ほかの UI に切り替える」で UI の選択画面を開く', async () => {
		const world = mount();
		world.events.emit('deviceLost', { message: 'adapter reset' });
		await nextTick();
		const box = host.querySelector('[role="alertdialog"]')!;
		expect(box).not.toBeNull();
		expect(window.document.getElementById(box.getAttribute('aria-labelledby')!)?.textContent).toBe('描画が止まりました');
		// three の英語の理由は窓に出さない。説明は句点のあとに余計な空白のない 1 文
		expect(box.textContent).not.toContain('adapter reset');
		expect(box.textContent).not.toMatch(/[。] /);
		expect(window.document.getElementById(`${box.getAttribute('aria-labelledby')}-text`)?.textContent).toBe('画面を描く装置が失われたため、表示を続けられません。読み込み直すと戻ることがあります。');
		const buttons = [...box.querySelectorAll('button')];
		// 強いボタンは「読み込み直す」（先に並び、最初にフォーカスが当たり、強い色）
		expect(buttons.map(b => b.textContent)).toEqual(['読み込み直す', 'ほかの UI に切り替える']);
		expect(window.document.activeElement).toBe(buttons[0]);
		expect(buttons[0].classList.contains('ls-switch')).toBe(true);
		expect(buttons[1].classList.contains('ls-stay')).toBe(true);
		buttons.reverse();
		expect(host.querySelector<HTMLElement>('#v-scene')!.inert).toBe(true);

		buttons[1].click();
		expect(mocks.reload).toHaveBeenCalledTimes(1);
		buttons[0].click();
		expect(mocks.popup).toHaveBeenCalledTimes(1);
		// 窓は閉じない（景色は戻らない）
		buttons[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await nextTick();
		expect(host.querySelector('[role="alertdialog"]')).not.toBeNull();
	});

	test('deviceLost と rendererFailed が両方来ても、窓は 1 つ（装置を失った窓）', async () => {
		const world = mount();
		world.events.emit('deviceLost', { message: '' });
		world.events.emit('rendererFailed', { message: 'init failed', overDoors: false });
		await nextTick();
		expect(host.querySelectorAll('[role="alertdialog"]').length).toBe(1);
		expect(host.textContent).toContain('描画が止まりました');
		expect(host.textContent).not.toContain('init failed');
	});

	test('扉を描いたあとの失敗では、閉じた扉の前に窓を出す（地は透けたまま）', async () => {
		const world = mount();
		world.events.emit('bootFrame', frame({ phase: 'building', shown: 0.5 }));
		world.events.emit('rendererFailed', { message: 'scene build failed', overDoors: true });
		await nextTick();
		expect(host.querySelector('[role="alertdialog"]')).not.toBeNull();
		expect(part(host, 'boot-bg')!.style.opacity).toBe('0');
		expect(part<SVGPathElement>(host, 'bd-arc')!.style.opacity).toBe('0');
	});

	test('表示の間は html[data-v-ui] が付き、共通の読み込み表示 #wait を隠す', () => {
		mount();
		expect(window.document.documentElement.hasAttribute('data-v-ui')).toBe(true);
		// UI S（html[data-hk3-ui] #wait）と同じやり方
		const source = readFileSync(resolve(process.cwd(), 'src/ui/virtual.vue'), 'utf8');
		expect(source).toMatch(/html\[data-v-ui\] #wait \{\s*display: none;\s*\}/);
		unmount();
		expect(window.document.documentElement.hasAttribute('data-v-ui')).toBe(false);
	});

	test('UI V の根に、UI V の部品の土台（glass/v-base.scss の .v-root）の印を付ける', () => {
		mount();
		const root = host.firstElementChild!;
		expect(root.classList.contains('v-root')).toBe(true);
		expect(root.querySelector('#v-scene')).not.toBeNull();
		expect(root.querySelector('#v-chrome')).not.toBeNull();
		expect(host.querySelectorAll('.v-root')).toHaveLength(1);
	});

	test('初めて開くと 3F で景色を始め、景色と窓口を配り、外すと片付ける', async () => {
		vStorage.removeItem('campfire-mock:prefs');
		const world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		const o = world.start.mock.calls[0][0];
		const canvas = host.querySelector('canvas#v-scene');
		expect(canvas?.getAttribute('aria-label')).toBe('HATARIAの空中庭園の景色');
		expect(o.canvas).toBe(canvas);
		expect(o.css3d).toBe(host.querySelector('#v-css3d'));
		expect(o.capsuleLayer).toBe(host.querySelector('#v-capsules'));
		expect(host.querySelector('#v-chrome')).not.toBeNull();
		expect(o.prefs).toEqual(DEFAULT_PREFS);
		expect(o.floor).toBe(3);
		expect(presenceChannel().sent[0]).toEqual(['join', { floor: 3, hidden: false }]);
		// 画質・低スペックの覚えも端末に（hataUiV: の頭が付く）
		o.storage.setItem('k', '1');
		expect(window.localStorage.getItem('hataUiV:k')).toBe('1');
		// 前に低スペックの警告を出していない端末なので、見直しはしない
		expect(o.lowSpecRecheck).toBe(false);
		expect(mocks.injected?.world).toBe(world);
		const actions = mocks.injected!.actions as VActions;
		actions.goToPage('fire');
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
		unmount();
		expect(world.dispose).toHaveBeenCalledTimes(1);
	});

	test.each([{ floor: 3 }, { floor: 1, loungeTheme: 'hataria' }])('屋上の保存値 %o は 2F のロールがなくても 3F で始まる', async saved => {
		window.localStorage.setItem('hataUiV:campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, ...saved }));
		const world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		const options = world.start.mock.calls[0][0];
		expect(options.floor).toBe(3);
		expect(options.prefs).not.toHaveProperty('loungeTheme');
		expect(options.labels.pageName({ uid: 'fire', kind: 'fire' })).toBe('空中庭園');
		expect(host.querySelector('#v-scene')!.getAttribute('aria-label')).toBe('HATARIAの空中庭園の景色');
		expect(presenceChannel().sent[0]).toEqual(['join', { floor: 3, hidden: false }]);
	});

	test('端末に覚えた階は、2F に入れるロールがあるときだけ 2F で始める（なければ 1F）', async () => {
		window.localStorage.setItem('hataUiV:campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, floor: 2, sound: false }));
		mocks.me = { ...ME, policies: { canUseHatabonfireUpperFloor: true } };
		let world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		expect(world.start.mock.calls[0][0].floor).toBe(2);
		expect(host.querySelector('#v-scene')?.getAttribute('aria-label')).toBe('2F 書斎');
		expect(host.querySelector('.chat-tour')).toBeNull();
		// 選択も端末から読む
		expect(world.start.mock.calls[0][0].prefs.sound).toBe(false);
		unmount();
		host.remove();

		mocks.me = ME;
		world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		expect(world.start.mock.calls[0][0].floor).toBe(1);
		unmount();
		host.remove();

		// ログインしていない（ロール不明）ときも 1F
		mocks.me = null;
		world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		expect(world.start.mock.calls[0][0].floor).toBe(1);
	});

	test('ページの見出しを受け取り、ホームではサーバーの名前に戻す（UI S と同じ）', async () => {
		mount('/settings');
		mocks.receiver!(() => ({ title: 'Settings' }));
		expect(window.document.title).toBe('Settings | Test instance');
		expect(mocks.metadata?.value?.title).toBe('Settings');
		mainRouter.currentRoute.value = { path: '/' } as typeof mainRouter.currentRoute.value;
		await nextTick();
		expect(window.document.title).toBe('Test instance');
		expect(mocks.metadata?.value).toEqual({ title: 'Test instance', icon: 'ti ti-home' });
	});

	test('板の中身の置き場（VPageHost）に、景色から受けた輪と縦横を渡す', async () => {
		const world = mount();
		expect(mocks.pageHost!.ring).toEqual([]);
		expect(mocks.pageHost!.portrait).toBe(false);
		const ring: VRingEntry[] = [{ uid: 'fire', kind: 'fire' }, { uid: 'cal', kind: 'cal' }];
		world.events.emit('ringChanged', { floor: 1, ring, index: 0 });
		world.events.emit('layoutChanged', { portrait: true });
		await nextTick();
		expect(mocks.pageHost!.ring).toEqual(ring);
		expect(mocks.pageHost!.portrait).toBe(true);
		world.events.emit('layoutChanged', { portrait: false });
		await nextTick();
		expect(mocks.pageHost!.portrait).toBe(false);
	});

	test('VPageHost に今の輪の階を渡す（タイムラインのページが、選んだリストなどを階とページごとに覚える）', async () => {
		const world = mount();
		expect(mocks.pageHost!.floor).toBe(1);
		world.events.emit('ringChanged', { floor: 2, ring: [{ uid: 'study', kind: 'study' }], index: 0 });
		await nextTick();
		expect(mocks.pageHost!.floor).toBe(2);
	});

	test('タイムラインのページが輪の tl を書き換えたら（ringEntry）、景色の setRing へ渡し、その階の輪として端末に覚える', async () => {
		const world = mount();
		const ring: VRingEntry[] = [{ uid: 'fire', kind: 'fire' }, { uid: 'timeline', kind: 'timeline', tl: 'local' }, { uid: 'tmp-1', kind: 'app', temp: true, app: '/my/drive', name: 'ドライブ', from: 'timeline' }];
		world.events.emit('ringChanged', { floor: 1, ring, index: 1 });
		await nextTick();
		mocks.pageHostRingEntry!('timeline', { tl: 'home' });
		const next = [{ uid: 'fire', kind: 'fire' }, { uid: 'timeline', kind: 'timeline', tl: 'home' }, ring[2]];
		expect(world.setRing).toHaveBeenCalledExactlyOnceWith(1, next);
		// 臨時のページは覚えない（world.setRing・モックの applyRing の保存と同じ savedRing）
		expect(loadPrefs(vStorage).pages).toEqual(next.slice(0, 2));
		expect(loadPrefs(vStorage).pagesUpper).toBeNull();
	});

	test('2F の輪なら pagesUpper に覚える。輪の tl に書けない値（リストなど）は書かない', async () => {
		const world = mount();
		const ring: VRingEntry[] = [{ uid: 'study', kind: 'study' }, { uid: 'timeline', kind: 'timeline', tl: 'local' }];
		world.events.emit('ringChanged', { floor: 2, ring, index: 1 });
		await nextTick();
		mocks.pageHostRingEntry!('timeline', { tl: 'list:l1' });
		expect(world.setRing).not.toHaveBeenCalled();
		mocks.pageHostRingEntry!('timeline', { tl: 'trending' });
		expect(world.setRing).toHaveBeenCalledExactlyOnceWith(2, [ring[0], { ...ring[1], tl: 'trending' }]);
		expect(loadPrefs(vStorage).pagesUpper).toEqual([ring[0], { ...ring[1], tl: 'trending' }]);
		expect(loadPrefs(vStorage).pages).toBeNull();
	});

	test('輪が変わったら、輪から外れたタイムラインのページの覚え（選んだリストなど）を捨てる', async () => {
		const world = mount();
		window.localStorage.setItem('hataUiV:timeline-choices', JSON.stringify({
			'1:timeline': { key: 'list:l1', label: '焚き火仲間' },
			'1:timeline-2': { key: 'antenna:a1', label: '夜ふかし' },
			'2:timeline-2': { key: 'channel:c1', label: '夜の焚き火部' },
		}));
		world.events.emit('ringChanged', { floor: 1, ring: [{ uid: 'fire', kind: 'fire' }, { uid: 'timeline', kind: 'timeline', tl: 'local' }], index: 0 });
		await nextTick();
		expect(JSON.parse(window.localStorage.getItem('hataUiV:timeline-choices')!)).toEqual({
			'1:timeline': { key: 'list:l1', label: '焚き火仲間' },
			'2:timeline-2': { key: 'channel:c1', label: '夜の焚き火部' },
		});
	});

	test('?ui=virtual と保存した virtual で ui/virtual.vue を開く', () => {
		const boot = readFileSync(resolve(process.cwd(), 'src/boot/main-boot.ts'), 'utf8');
		expect(boot).toMatch(/case 'virtual':\s*rootComponent = await import\('@\/ui\/virtual\.vue'\)\.then\(x => x\.default\);\s*break;/);
	});
});

function user(id: string, o: Partial<Misskey.entities.UserLite> = {}): Misskey.entities.UserLite {
	return { id, username: id, name: null, host: null, avatarUrl: `https://example.test/${id}.webp`, ...o } as Misskey.entities.UserLite;
}

const muting = (muteeId: string) => ({ id: `m-${muteeId}`, createdAt: '2026-12-01T00:00:00.000Z', expiresAt: null, muteeId, mutee: { id: muteeId, roles: [] } });

/** いちばん新しく開いた居場所のチャンネル */
function presenceChannel(): FakeChannel {
	const list = stream.channels.filter(c => c.channel === 'hataUiVPresence');
	return list[list.length - 1];
}

describe('画面全体を暗いテーマにそろえる（glass/dark-document.ts と virtual.vue のつなぎ）', () => {
	afterEach(() => {
		delete window.document.documentElement.dataset.colorScheme;
		window.document.documentElement.style.cssText = '';
	});

	test('開くと html が dark になり、閉じると利用者の値に戻る', () => {
		const html = window.document.documentElement;
		html.dataset.colorScheme = 'light';
		html.style.setProperty('--MI_THEME-panel', 'rgb(246, 249, 255)');
		mount();
		expect(html.dataset.colorScheme).toBe('dark');
		expect(html.style.getPropertyValue('--MI_THEME-panel')).not.toBe('rgb(246, 249, 255)');
		expect(html.style.getPropertyValue('color-scheme')).toBe('dark');
		unmount();
		expect(html.dataset.colorScheme).toBe('light');
		expect(html.style.getPropertyValue('--MI_THEME-panel')).toBe('rgb(246, 249, 255)');
	});
});

describe('道筋の口と住所（data/route-flow.ts と、メインのルーター・VPageHost のつなぎ）', () => {
	const RING: VRingEntry[] = [{ uid: 'fire', kind: 'fire' }, { uid: 'cal', kind: 'cal' }];
	const tmp = (path: string): VRingEntry => ({ uid: 'tmp-1', kind: 'app', temp: true, app: path, name: 'Loading…', from: 'fire' });
	const flush = () => new Promise<void>(r => window.setTimeout(r, 0));

	afterEach(() => {
		window.history.replaceState(null, '', '/');
		mainRouter.navHook = null;
	});

	test('VActions.openRoute は、写しのない画面を臨時のページで開く（景色の openTemp。回るのは景色）', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		const actions = mocks.injected!.actions as VActions;
		actions.openRoute('/settings');
		expect(world.openTemp).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'app', app: '/settings' }));
		// アプリの板の住所は、輪のページへ回る
		actions.openRoute('/hatask?tab=cal');
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('cal');
		expect(world.openTemp).toHaveBeenCalledTimes(1);
	});

	test('メインのルーターの移り（push）は道筋の口（VActions.openRoute）へ回り、メインのルーターは動かない', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		mainRouter.pushByPath('/@alice');
		expect(world.openTemp).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'app', app: '/@alice' }));
		expect(mainRouter.getCurrentFullPath()).toBe('/');
		// 口の中身を入れ替えたら、そちらへ回る
		const openRoute = vi.fn();
		registerActions(mocks.injected!.actions as VActions, { openRoute });
		mainRouter.pushByPath('/hatagoes?view=%2Fhatady');
		expect(openRoute).toHaveBeenCalledExactlyOnceWith('/hatask?view=%2Fhatady');
	});

	test('外すと、メインのルーターの navHook を前のものに戻す', async () => {
		const prev = vi.fn(() => false);
		mainRouter.navHook = prev;
		mount();
		expect(mainRouter.navHook).not.toBe(prev);
		unmount();
		expect(mainRouter.navHook).toBe(prev);
	});

	test('直接開いた道筋（/@alice）は、景色の最初の輪が届いたあとに一度だけ、臨時のページで開く', async () => {
		const world = mount('/@alice');
		await flush();
		expect(world.openTemp).not.toHaveBeenCalled();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		await flush();
		expect(world.openTemp).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'app', app: '/@alice' }));
		world.events.emit('ringChanged', { floor: 1, ring: [...RING, tmp('/@alice')], index: 2 });
		await flush();
		expect(world.openTemp).toHaveBeenCalledTimes(1);
		// 閉じたあとに同じ人をもう一度開く（メインのルーターは /@alice のまま。same で届く）
		mainRouter.pushByPath('/@alice');
		expect(world.openTemp).toHaveBeenCalledTimes(2);
	});

	test('臨時のページの題（ringEntry の name）は、景色の輪の名前だけ替え、端末には覚えない', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: [...RING, tmp('/settings')], index: 2 });
		await nextTick();
		mocks.pageHostRingEntry!('tmp-1', { name: 'Settings' });
		expect(world.setRing).toHaveBeenCalledExactlyOnceWith(1, [...RING, { ...tmp('/settings'), name: 'Settings' }]);
		expect(loadPrefs(vStorage).pages).toBeNull();
	});

	test('臨時のページで止まっている間は、住所をその道筋にし（中の移りも）、輪のページで止まったら「/」に戻す', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: [...RING, tmp('/@alice')], index: 2 });
		world.events.emit('pageSettled', { uid: 'tmp-1' });
		expect(window.location.pathname).toBe('/@alice');
		mocks.pageHostRoute!('tmp-1', '/@alice/followers');
		expect(window.location.pathname).toBe('/@alice/followers');
		world.events.emit('pageSettled', { uid: 'cal' });
		expect(window.location.pathname).toBe('/');
	});
});

describe('戻るの順（use-v-history.ts と、層・VPageHost・景色のつなぎ）と、Esc で臨時のページを閉じる', () => {
	const tmp: VRingEntry = { uid: 'tmp-1', kind: 'app', temp: true, app: '/@alice', name: '@alice', from: 'fire' };
	const RING: VRingEntry[] = [{ uid: 'fire', kind: 'fire' }, { uid: 'cal', kind: 'cal' }, tmp];
	const flush = async () => {
		for (let i = 0; i < 3; i++) await new Promise<void>(r => window.setTimeout(r, 0));
	};
	/** 階の札（押すと操作盤の層が開き、もう一度押すと閉じる） */
	const floorBtn = () => host.querySelector<HTMLButtonElement>('#v-chrome > .lc-cap .lc-row > button.lc-floor');
	/** 今の履歴の項目の印の深さ（印がなければ null） */
	const mark = () => (window.history.state as Record<string, { d: number } | undefined> | null)?.hataskeyUiV?.d ?? null;
	const toPage = (world: ReturnType<typeof mount>, uid: string, index: number) => {
		world.events.emit('pageChanged', { uid, index, targetUid: uid, targetIndex: index });
		world.events.emit('pageSettled', { uid });
	};
	const pressEsc = () => window.document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
	/** この回だけ見張る履歴の口（終わったら戻す） */
	const spies: Array<{ mockRestore(): void }> = [];
	const spyHistory = <K extends 'go' | 'pushState' | 'replaceState'>(k: K) => {
		const spy = vi.spyOn(window.history, k);
		spies.push(spy);
		return spy;
	};

	afterEach(() => {
		for (const spy of spies.splice(0)) spy.mockRestore();
		window.history.replaceState(null, '', '/');
		mainRouter.navHook = null;
	});

	test('層（階の操作盤）を開くと履歴を 1 つ積み、戻るで閉じる。札で閉じたら 1 つ戻す', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		expect(mark()).toBe(0);
		floorBtn()?.click();
		await flush();
		expect(floorBtn()?.getAttribute('aria-expanded')).toBe('true');
		expect(mark()).toBe(1);
		window.history.back();
		await flush();
		expect(floorBtn()?.getAttribute('aria-expanded')).toBe('false');
		expect(mark()).toBe(0);
		floorBtn()?.click();
		await flush();
		const go = spyHistory('go');
		floorBtn()?.click();
		await flush();
		expect(go).toHaveBeenCalledExactlyOnceWith(-1);
		expect(mark()).toBe(0);
	});

	test('板の中で移ったら（VPageHost の moved）1 つ積み、戻るでその板の口で 1 つ前へ。戻れなくなったら焚き火へ', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		const nav = { steps: 0, canGoBack: () => nav.steps > 0, goBack: vi.fn(() => { nav.steps--; }) };
		mocks.navs.set('tmp-1', nav);
		toPage(world, 'tmp-1', 2);
		await flush();
		expect(mark()).toBe(1);
		expect(window.location.pathname).toBe('/@alice');
		nav.steps = 1;
		mocks.pageHostMoved?.('tmp-1');
		expect(mark()).toBe(2);
		window.history.back();
		await flush();
		expect(nav.goBack).toHaveBeenCalledTimes(1);
		expect(world.goToPage).not.toHaveBeenCalled();
		window.history.back();
		await flush();
		expect(nav.goBack).toHaveBeenCalledTimes(1);
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
		expect(mark()).toBe(0);
	});

	test('焚き火で戻ると、UI V は何もしない（積んでいないので、ブラウザのいつもの動きになる）', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		toPage(world, 'fire', 0);
		await flush();
		const push = spyHistory('pushState');
		window.history.back();
		await flush();
		expect(world.goToPage).not.toHaveBeenCalled();
		expect(push).not.toHaveBeenCalled();
	});

	test('読み直したあと（作ったときの項目に前の読み込みの印がある）は受けの項目を積み、焚き火での戻る 1 回で前の読み込みの項目をまとめて飛ばす', async () => {
		// 前の読み込み：着いた項目と、カレンダーへ回って積んだ項目（そこで読み直した）
		window.history.replaceState({ hataskeyUiV: { s: 'old', d: 0, b: 0 } }, '', '/');
		window.history.pushState({ hataskeyUiV: { s: 'old', d: 1, b: 0 } }, '', '/');
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		toPage(world, 'fire', 0);
		await flush();
		expect(mark()).toBe(1);
		// 使う人の戻るは本物に通し、UI V がまとめて飛ばす戻し（-2）は通さずに見るだけ（前の試しの項目へ行かない）
		const realGo = window.history.go.bind(window.history);
		const go = spyHistory('go').mockImplementation((delta?: number) => {
			if (delta !== -2) realGo(delta);
		});
		window.history.go(-1);
		await flush();
		expect(go).toHaveBeenLastCalledWith(-2);
		expect(world.goToPage).not.toHaveBeenCalled();
	});

	test('外したら popstate を聞かず、今の項目の印を消す', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		floorBtn()?.click();
		await flush();
		expect(mark()).toBe(1);
		unmount();
		expect(mark()).toBeNull();
		const replace = spyHistory('replaceState');
		window.history.back();
		await flush();
		expect(replace).not.toHaveBeenCalled();
		expect(world.goToPage).not.toHaveBeenCalled();
	});

	test('本体の popstate の受け手と同じくメインのルーターを動かしても（replaceByPath）、同じ道筋への移りは same で口へ届く', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		// router.ts の popstate の受け手は、戻った先の住所で mainRouter.replaceByPath を呼ぶ（navHook を通らない）
		mainRouter.replaceByPath('/@alice');
		mainRouter.pushByPath('/@alice');
		expect(world.openTemp).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'app', app: '/@alice' }));
		mainRouter.pushByPath('/');
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
		expect(mainRouter.getCurrentFullPath()).toBe('/@alice');
		mainRouter.replaceByPath('/');
	});

	test('Esc で前の臨時のページを閉じる（景色の closeTemp）。層・カードがあるとき、止まっていないとき、扉の間は閉じない', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 2 });
		world.events.emit('pageSettled', { uid: 'tmp-1' });
		const card = window.document.createElement('div');
		card.className = 'note-card';
		window.document.body.append(card);
		pressEsc();
		card.remove();
		world.events.emit('rideStarted', { to: 2, boot: false });
		pressEsc();
		world.events.emit('rideEnded', {});
		world.events.emit('pageLeave', { uid: 'tmp-1' });
		pressEsc();
		expect(world.closeTemp).not.toHaveBeenCalled();
		world.events.emit('pageSettled', { uid: 'tmp-1' });
		floorBtn()?.click();
		await nextTick();
		pressEsc();
		expect(floorBtn()?.getAttribute('aria-expanded')).toBe('false');
		expect(world.closeTemp).not.toHaveBeenCalled();
		pressEsc();
		expect(world.closeTemp).toHaveBeenCalledExactlyOnceWith('tmp-1');
		// 輪のページでは閉じない
		world.events.emit('pageSettled', { uid: 'cal' });
		pressEsc();
		expect(world.closeTemp).toHaveBeenCalledTimes(1);
	});
});

describe('椅子の顔の絵とマスコット', () => {
	const img = (name: string) => ({ name }) as unknown as HTMLImageElement;

	test('起動のとき、マスコットの立ち絵を読んで setMascot に渡す（読めなければ null）', async () => {
		const art = [img('wave')];
		mocks.loadMascotArt.mockResolvedValue(art);
		const world = mount();
		await vi.waitFor(() => expect(world.setMascot).toHaveBeenCalledExactlyOnceWith(art));
		unmount();
		mocks.loadMascotArt.mockRejectedValue(new Error('x'));
		const world2 = mount();
		await vi.waitFor(() => expect(world2.setMascot).toHaveBeenCalledExactlyOnceWith(null));
	});

	test('届いた人のアバターを読み、絵が届いたら image を付けてもう一度 setPeople する（読めない人は作った顔のまま）', async () => {
		const a = img('a');
		mocks.loadAvatar.mockImplementation(async (p: { avatarUrl: string | null }) => p.avatarUrl?.includes('/a.') ? a : null);
		const world = mount();
		const ch = presenceChannel();
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a'), user('b')] });
		await vi.waitFor(() => expect(world.setPeople).toHaveBeenLastCalledWith(1, [
			expect.objectContaining({ id: 'a', image: a }),
			expect.not.objectContaining({ image: expect.anything() }),
		]));
		expect(world.setPeople.mock.calls[0][1].every((p: { image?: unknown }) => p.image == null)).toBe(true);
	});

	test('同じ人・同じ avatarUrl は読み直さない。帰った人の分は捨て、また来たら読む。avatarUrl が変われば読み直す', async () => {
		mocks.loadAvatar.mockResolvedValue(img('x'));
		mount();
		const ch = presenceChannel();
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a')] });
		await nextTick();
		ch.emit('joined', { user: user('b') });
		await nextTick();
		await vi.waitFor(() => expect(mocks.loadAvatar).toHaveBeenCalledTimes(2));
		ch.emit('left', { userId: 'b' });
		await nextTick();
		ch.emit('joined', { user: user('b') });
		await nextTick();
		await vi.waitFor(() => expect(mocks.loadAvatar).toHaveBeenCalledTimes(3));
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a', { avatarUrl: 'https://example.test/a2.webp' }), user('b')] });
		await nextTick();
		await vi.waitFor(() => expect(mocks.loadAvatar).toHaveBeenCalledTimes(4));
		expect(mocks.loadAvatar.mock.calls[3][0]).toMatchObject({ id: 'a', avatarUrl: 'https://example.test/a2.webp' });
	});
});

describe('一緒に火を囲む人（usePresence と景色のつなぎ）', () => {
	test('起動の階と hideOnlineStatus で入り、届いた人を集まりの階の setPeople で景色に渡す（ミュートの人は薄く）', async () => {
		mocks.me = { ...ME, hideOnlineStatus: true };
		mocks.api.mockImplementation(async (endpoint: string) => endpoint === 'mute/list' ? [muting('b')] : []);
		const world = mount();
		expect(mocks.useStream).toHaveBeenCalled();
		const ch = presenceChannel();
		expect(stream.channels.filter(c => c.channel === 'hataUiVPresence')).toHaveLength(1);
		expect(ch.sent).toEqual([['join', { floor: 1, hidden: true }]]);
		// ミュートの一覧は起動のときに読む
		expect(mocks.api).toHaveBeenCalledWith('mute/list', { limit: 100 });

		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a', { name: 'Ann' }), user('me'), user('b')] });
		await vi.waitFor(() => expect(world.setPeople).toHaveBeenLastCalledWith(1, [
			{ id: 'a', name: 'Ann', handle: '@a', avatarUrl: 'https://example.test/a.webp', muted: false, ...personLook('a') },
			{ id: 'b', name: 'b', handle: '@b', avatarUrl: 'https://example.test/b.webp', muted: true, ...personLook('b') },
		]));

		ch.emit('joined', { user: user('c') });
		await nextTick();
		expect(world.setPeople.mock.lastCall?.[1].map((p: { id: string }) => p.id)).toEqual(['a', 'b', 'c']);

		// ほかの人が手を振ったら、その椅子で振る
		ch.emit('waved', { userId: 'c' });
		expect(world.wave).toHaveBeenCalledExactlyOnceWith('c');

		unmount();
		expect(ch.disposed).toBe(true);
	});

	test('ミュートの一覧を読めなければ、だれも薄くしない', async () => {
		mocks.api.mockRejectedValue(new Error('offline'));
		const world = mount();
		const ch = presenceChannel();
		expect(ch.sent).toEqual([['join', { floor: 1, hidden: false }]]);
		await vi.waitFor(() => expect(mocks.api).toHaveBeenCalledWith('mute/list', { limit: 100 }));
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a')] });
		await nextTick();
		expect(world.setPeople).toHaveBeenLastCalledWith(1, [expect.objectContaining({ id: 'a', muted: false })]);
	});

	test('集まりの階が変わったら、前の階の椅子を空けてから、新しい階に人を渡す', async () => {
		mocks.me = { ...ME, policies: { canUseHatabonfireUpperFloor: true } };
		window.localStorage.setItem('hataUiV:campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, floor: 2 }));
		const world = mount();
		const ch = presenceChannel();
		expect(ch.sent).toEqual([['join', { floor: 2, hidden: false }]]);
		ch.emit('room', { roomId: 'r2', floor: 2, members: [user('a')] });
		await nextTick();
		expect(world.setPeople.mock.calls.map(c => [c[0], c[1].map((p: { id: string }) => p.id)])).toEqual([[2, ['a']]]);

		// 2F の方針が外れて、サーバーが 1F に入れた
		ch.emit('room', { roomId: 'r1', floor: 1, members: [user('b')] });
		await nextTick();
		expect(world.setPeople).toHaveBeenLastCalledWith(2, []);
		world.events.emit('floorArrived', { floor: 1, quiet: false });
		await nextTick();
		expect(world.setPeople.mock.calls.map(c => [c[0], c[1].map((p: { id: string }) => p.id)])).toEqual([[2, ['a']], [2, []], [1, ['b']]]);
	});

	test('屋上の入室待ちに前の階の顔や手振りを出さず、到着後に同じ利用者の画像が届いても階をまたがない', async () => {
		let finish!: (image: HTMLImageElement) => void;
		mocks.loadAvatar.mockReturnValueOnce(new Promise<HTMLImageElement>(resolve => { finish = resolve; }));
		const world = mount();
		const ch = presenceChannel();
		ch.emit('room', { roomId: 'lounge', floor: 1, members: [user('a')] });
		await nextTick();
		expect(world.setPeople).toHaveBeenLastCalledWith(1, [expect.objectContaining({ id: 'a' })]);
		world.events.emit('floorArrived', { floor: 3, quiet: false });
		await nextTick();
		expect(world.setPeople).toHaveBeenLastCalledWith(1, []);
		expect(host.querySelector('.lc-people .faces canvas')).toBeNull();
		world.setPeople.mockClear();
		ch.emit('room', { roomId: 'lounge', floor: 1, members: [user('b')] });
		ch.emit('waved', { userId: 'b' });
		await nextTick();
		expect(world.setPeople).not.toHaveBeenCalled();
		expect(world.wave).not.toHaveBeenCalled();
		ch.emit('room', { roomId: 'roof', floor: 3, members: [user('a')] });
		await nextTick();
		finish(window.document.createElement('img'));
		await nextTick();
		expect(world.setPeople).toHaveBeenCalledExactlyOnceWith(3, [expect.objectContaining({ id: 'a' })]);
		expect(world.setPeople.mock.lastCall?.[1][0].image).toBeUndefined();
		ch.emit('waved', { userId: 'a' });
		expect(world.wave).toHaveBeenCalledExactlyOnceWith('a');
	});

	test('見るだけになった画面は、景色を押すと入り直す（座っている間は送らない・続けて押しても 1 回）', async () => {
		mount();
		const ch = presenceChannel();
		ch.emit('room', { roomId: 'r', floor: 1, members: [user('a'), user('me')] });
		const scene = host.querySelector('#v-scene') as HTMLElement;
		scene.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		expect(ch.sent).toHaveLength(1);
		unmount();
		host.remove();

		mount();
		const again = presenceChannel();
		again.emit('room', { roomId: 'r', floor: 1, members: [user('a'), user('me')] });
		// あとから開いた画面が勝った
		again.emit('left', { userId: 'me' });
		const chrome = host.querySelector('#v-chrome') as HTMLElement;
		chrome.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		chrome.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		expect(again.sent).toEqual([['join', { floor: 1, hidden: false }], ['join', { floor: 1, hidden: false }]]);
	});

	test('ログインしていなければ、ストリームにつながない', () => {
		mocks.me = null;
		mount();
		expect(mocks.useStream).not.toHaveBeenCalled();
		expect(stream.channels).toEqual([]);
		expect(mocks.api).not.toHaveBeenCalledWith('mute/list', expect.anything());
	});
});

describe('火から立ちのぼる投稿（createCapsuleFeed と景色のつなぎ）', () => {
	const timelineChannel = (name = 'localTimeline') => stream.channels.filter(c => c.channel === name).at(-1)!;
	const deliver = (ch: FakeChannel, n: Record<string, unknown>) => (ch as unknown as EventEmitter).emit('note', { cw: null, renoteId: null, replyId: null, ...n });

	test('覚えがなければローカルにつなぎ、出してよい投稿を emitCapsule に渡す（ミュートした人・ミュートの言葉・自分の投稿は渡さない）', async () => {
		mocks.api.mockImplementation(async (ep: string) => ep === 'mute/list' ? [muting('bad')] : []);
		mocks.me = { ...ME, mutedWords: [['わさび']] };
		const world = mount();
		await vi.waitFor(() => expect(mocks.api).toHaveBeenCalledWith('mute/list', expect.anything()));
		await new Promise(r => window.setTimeout(r, 0));
		const ch = timelineChannel();
		expect(ch).toBeDefined();
		deliver(ch, { id: 'a', userId: 'u1', text: 'おはよう' });
		deliver(ch, { id: 'b', userId: 'bad', text: 'ミュートの人' });
		deliver(ch, { id: 'c', userId: 'u2', text: 'わさびの話' });
		deliver(ch, { id: 'd', userId: 'me', text: '自分' });
		expect(world.emitCapsule.mock.calls).toEqual([[{ id: 'a', text: 'おはよう', mine: false, greeting: 'morning' }]]);
	});

	test('渡した投稿はカプセルの控えに入る：景色が出したカプセルは #v-capsules の中の札になり、本体を押すと読み直さずにその投稿のカードを開く', async () => {
		const world = mount();
		const ch = timelineChannel();
		deliver(ch, {
			id: 'a', createdAt: new Date().toISOString(), userId: 'u1', user: user('u1', { name: 'Alice' }), text: 'おはよう', visibility: 'public', localOnly: false,
			reactions: {}, reactionEmojis: {}, myReaction: null, repliesCount: 0, renoteCount: 0, files: [], renote: null,
		});
		expect(world.emitCapsule).toHaveBeenCalledOnce();
		world.events.emit('capsulesChanged', { capsules: [{ id: 'a', text: 'おはよう', mine: false }], openId: null });
		await nextTick();
		const cap = host.querySelector<HTMLElement>('#v-capsules > .cap[data-capsule-id="a"]')!;
		expect(cap).not.toBeNull();
		expect(cap.querySelector('button.cap-main[data-capsule-main]')!.getAttribute('aria-label')).toBe('Alice：おはよう');
		world.events.emit('capsuleTap', { noteId: 'a' });
		await vi.waitFor(() => expect(host.querySelector('#v-cards .note-card.mk')).not.toBeNull());
		expect(host.querySelector('#v-cards .mk-text')!.textContent).toBe('おはよう');
		expect(mocks.api).not.toHaveBeenCalledWith('notes/show', expect.anything());
	});

	test('タイムラインのページを開いている間は、届いた投稿を景色に渡さない（ためない）。離れたら、また渡す', () => {
		const world = mount();
		const ch = timelineChannel();
		const passed = () => world.emitCapsule.mock.calls.map(c => (c[0] as { id: string }).id);
		world.events.emit('ringChanged', { floor: 1, ring: [{ uid: 'fire', kind: 'fire' }, { uid: 'tl', kind: 'timeline', tl: 'local' }], index: 0 });
		world.events.emit('pageChanged', { uid: 'tl', index: 1, targetUid: 'tl', targetIndex: 1 });
		deliver(ch, { id: 'a', userId: 'u1', text: 'x' });
		expect(passed()).toEqual([]);
		world.events.emit('pageChanged', { uid: 'fire', index: 0, targetUid: 'fire', targetIndex: 0 });
		deliver(ch, { id: 'b', userId: 'u1', text: 'y' });
		expect(passed()).toEqual(['b']);
		// 輪が組み直されて、今のページがタイムラインになったときも止める
		world.events.emit('ringChanged', { floor: 1, ring: [{ uid: 'tl', kind: 'timeline', tl: 'local' }, { uid: 'fire', kind: 'fire' }], index: 0 });
		deliver(ch, { id: 'c', userId: 'u1', text: 'z' });
		expect(passed()).toEqual(['b']);
	});

	test('画面を閉じたら、タイムラインのチャンネルを閉じる', () => {
		const world = mount();
		const ch = timelineChannel();
		unmount();
		expect(ch.disposed).toBe(true);
		deliver(ch, { id: 'a', userId: 'u1', text: 'x' });
		expect(world.emitCapsule).not.toHaveBeenCalled();
	});

	test('ログインしていなければ、タイムラインにつながない', () => {
		mocks.me = null;
		mount();
		expect(stream.channels).toEqual([]);
	});
});

describe('ページの点と、なぞりの案内', () => {
	const RING: VRingEntry[] = [
		{ uid: 'fire', kind: 'fire' },
		{ uid: 'favorites-1', kind: 'favorites' },
		{ uid: 'home', kind: 'home' },
	];
	const nav = () => host.querySelector<HTMLElement>('nav[aria-label="ページ"]')!;
	const dots = () => [...nav().querySelectorAll<HTMLButtonElement>('button')];
	const tip = () => host.querySelector<HTMLElement>('section[aria-labelledby="swipe-tip-title"]')!;
	const frameOf = (o: Partial<VFrame>) => ({ dt: 16, floor: 1, onFire: 1, dim: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, ...o }) as VFrame;
	/** 案内を出す 2.5 秒分のコマを、焚き火の正面で流す */
	const wait = (world: FakeWorld, o: Partial<VFrame> = {}, ms = 2600) => { for (let t = 0; t < ms; t += 100) world.events.emit('frame', frameOf({ dt: 100, ...o })); };
	const seenKey = 'campfire-mock:swipe-tip';

	test('輪が届くまでは点がなく、届いたら dotOrder の順に並ぶ（焚き火は絵の点で、今のページが on）', async () => {
		const world = mount();
		expect(nav().hidden).toBe(true);
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		await nextTick();
		expect(nav().hidden).toBe(false);
		expect(nav().closest('#v-chrome')).not.toBeNull();
		expect(dots().map(b => b.getAttribute('aria-label'))).toEqual(['ホーム', '焚き火', 'お気に入り 1']);
		expect(dots()[1].classList.contains('icon')).toBe(true);
		expect(dots()[1].querySelector('.ti-campfire')).not.toBeNull();
		expect(dots().map(b => b.getAttribute('aria-current'))).toEqual(['false', 'page', 'false']);
		world.events.emit('pageChanged', { uid: 'home', index: 2, targetUid: 'home', targetIndex: 2 });
		await nextTick();
		expect(dots().map(b => b.getAttribute('aria-current'))).toEqual(['page', 'false', 'false']);
	});

	test('2F の輪は先頭の点が書斎の絵', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 2, ring: [{ uid: 'study', kind: 'study' }, { uid: 'home', kind: 'home' }], index: 0 });
		await nextTick();
		expect(dots().map(b => b.getAttribute('aria-label'))).toEqual(['ホーム', '書斎']);
		expect(dots()[1].querySelector('.ti-books')).not.toBeNull();
	});

	test('点を押すと、その点のページの uid で goToPage を呼ぶ', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		await nextTick();
		dots()[0].click();
		dots()[2].click();
		expect(world.goToPage.mock.calls).toEqual([['home'], ['favorites-1']]);
	});

	test('点の長押しは、ページへは動かない（並べる画面を開く知らせは Task 29 が受ける）', async () => {
		vi.useFakeTimers();
		try {
			const world = mount();
			world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
			await nextTick();
			dots()[0].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
			vi.advanceTimersByTime(500);
			expect(world.goToPage).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	test('焚き火の正面に 2.5 秒止まったら案内が出て、閉じるともう出ない（この端末に覚える）', async () => {
		const world = mount();
		expect(tip().hidden).toBe(true);
		wait(world, {}, 2400);
		await nextTick();
		expect(tip().hidden).toBe(true);
		wait(world, {}, 200);
		await nextTick();
		expect(tip().hidden).toBe(false);
		expect(vStorage.getItem(seenKey)).toBeNull();
		tip().querySelector<HTMLButtonElement>('button')!.click();
		await nextTick();
		expect(vStorage.getItem(seenKey)).toBe('seen');
		wait(world, {}, 10000);
		await nextTick();
		expect(tip().classList.contains('on')).toBe(false);
	});

	test('覚えがあれば出さない', async () => {
		vStorage.setItem(seenKey, 'seen');
		const world = mount();
		wait(world, {}, 10000);
		await nextTick();
		expect(tip().hidden).toBe(true);
	});

	test('焚き火の正面にいない・景色が暗い・扉が動いている間は数え始めない', async () => {
		const world = mount();
		wait(world, { onFire: 0.5 }, 5000);
		wait(world, { dim: 0.5 }, 5000);
		world.events.emit('rideStarted', { to: 2, boot: false });
		wait(world, {}, 5000);
		await nextTick();
		expect(tip().hidden).toBe(true);
		world.events.emit('rideEnded', {});
		wait(world, {}, 2600);
		await nextTick();
		expect(tip().hidden).toBe(false);
	});

	test('自分でページを送った（pageSwiped）なら、出す前でも出さずに覚える。出している間なら引っ込める', async () => {
		const world = mount();
		world.events.emit('pageSwiped', {});
		wait(world, {}, 5000);
		await nextTick();
		expect(tip().hidden).toBe(true);
		expect(vStorage.getItem(seenKey)).toBe('seen');
		unmount();
		host.remove();
		vStorage.removeItem(seenKey);
		const second = mount();
		wait(second, {}, 2600);
		await nextTick();
		expect(tip().hidden).toBe(false);
		second.events.emit('pageSwiped', {});
		await nextTick();
		expect(vStorage.getItem(seenKey)).toBe('seen');
		expect(tip().classList.contains('on')).toBe(false);
	});

	test('点を押したら案内を済ませる。案内を出している間に焚き火から離れても済ませる', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		wait(world, {}, 2600);
		await nextTick();
		expect(tip().hidden).toBe(false);
		world.events.emit('frame', frameOf({ onFire: 0.5 }));
		await nextTick();
		expect(vStorage.getItem(seenKey)).toBe('seen');
		vStorage.removeItem(seenKey);
		unmount();
		host.remove();
		const second = mount();
		second.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		await nextTick();
		dots()[1].click();
		expect(vStorage.getItem(seenKey)).toBe('seen');
	});
});

describe('ガラスの板を置いてよい上と下の端（world.setPageRoom。モック main.js の measurePageRoom）', () => {
	const RING: VRingEntry[] = [
		{ uid: 'fire', kind: 'fire' },
		{ uid: 'favorites-1', kind: 'favorites' },
		{ uid: 'home', kind: 'home' },
	];

	/**
	 * #v-chrome の直下の左上のカプセルとページの点に、並べたあとの値を置く（happy-dom は並べないので）。
	 * 点の offsetHeight は、hidden（点が 1 つ以下）なら 0（本物は display: none）
	 */
	function layOut(capTop: string, dotsTop: number) {
		const root = must(host.querySelector<HTMLElement>('#v-chrome'));
		must(root.querySelector<HTMLElement>(':scope > .lc-cap')).style.top = capTop;
		const dots = must(root.querySelector<HTMLElement>(':scope > .page-dots'));
		Object.defineProperty(dots, 'offsetTop', { configurable: true, get: () => dotsTop });
		Object.defineProperty(dots, 'offsetHeight', { configurable: true, get: () => (dots.hidden ? 0 : 26) });
	}

	test('部品が並んだあと（輪が届いて点を描いたあと）に、左上のカプセルの top＋52＋12 と、ページの点の offsetTop−8 を渡す', async () => {
		const world = mount();
		layOut('11px', 864);
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		await nextTick();
		expect(world.setPageRoom).toHaveBeenLastCalledWith({ top: 75, bottom: 856 });
	});

	test('窓の大きさが変わったら測り直す（縦長 390×844 でも同じ式）。閉じたあとは測らない', async () => {
		const world = mount();
		layOut('11px', 864);
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		await nextTick();
		layOut('42px', 784);
		window.dispatchEvent(new Event('resize'));
		expect(world.setPageRoom).toHaveBeenLastCalledWith({ top: 106, bottom: 776 });
		const calls = world.setPageRoom.mock.calls.length;
		unmount();
		window.dispatchEvent(new Event('resize'));
		expect(world.setPageRoom).toHaveBeenCalledTimes(calls);
	});

	test('2F の輪が届いたら測り直す。点が 1 つ以下で隠れていれば、下は窓の高さ', async () => {
		const world = mount();
		layOut('11px', 864);
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		await nextTick();
		world.events.emit('ringChanged', { floor: 2, ring: [{ uid: 'study', kind: 'study' }], index: 0 });
		await nextTick();
		expect(world.setPageRoom).toHaveBeenLastCalledWith({ top: 75, bottom: window.innerHeight });
		world.events.emit('ringChanged', { floor: 2, ring: [{ uid: 'study', kind: 'study' }, { uid: 'timeline', kind: 'timeline', tl: 'local' }], index: 0 });
		await nextTick();
		expect(world.setPageRoom).toHaveBeenLastCalledWith({ top: 75, bottom: 856 });
	});
});

describe('臨時のページの × の場所（setPageRoom。利用者の頼み）', () => {
	const RING: VRingEntry[] = [
		{ uid: 'fire', kind: 'fire' },
		{ uid: 'drive-1', kind: 'app', temp: true },
		{ uid: 'home', kind: 'home' },
	];

	function layOut(capTop: string, dotsTop: number) {
		const root = must(host.querySelector<HTMLElement>('#v-chrome'));
		must(root.querySelector<HTMLElement>(':scope > .lc-cap')).style.top = capTop;
		const dots = must(root.querySelector<HTMLElement>(':scope > .page-dots'));
		Object.defineProperty(dots, 'offsetTop', { configurable: true, get: () => dotsTop });
		Object.defineProperty(dots, 'offsetHeight', { configurable: true, get: () => (dots.hidden ? 0 : 26) });
	}

	test('今のページが臨時のページになったら × の分だけ置き場を狭め、ほかのページに移ったら元へ戻す', async () => {
		const world = mount();
		layOut('11px', 864);
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		await nextTick();
		expect(world.setPageRoom).toHaveBeenLastCalledWith({ top: 75, bottom: 856 });
		world.events.emit('pageChanged', { uid: 'fire', index: 0, targetUid: 'drive-1', targetIndex: 1 });
		await nextTick();
		const wide = window.innerWidth >= CLOSE_BELOW_WIDTH;
		expect(world.setPageRoom).toHaveBeenLastCalledWith(wide ? { top: 75 + CLOSE_ROOM, bottom: 856 } : { top: 75, bottom: 856 - CLOSE_ROOM });
		world.events.emit('pageChanged', { uid: 'drive-1', index: 1, targetUid: 'home', targetIndex: 2 });
		await nextTick();
		expect(world.setPageRoom).toHaveBeenLastCalledWith({ top: 75, bottom: 856 });
	});

	test('[拡大｜×] のカプセル（上のナビの段。2026-12-09）：拡大は景色の setTempMax、× は closeTemp。景色が大きくしたと知らせたら「戻す」になる', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 1 });
		await nextTick();
		const ctrl = must(host.querySelector<HTMLElement>('#v-chrome > .temp-ctrl'));
		const [maxBtn, closeBtn] = [...ctrl.querySelectorAll<HTMLButtonElement>('button')];
		expect(maxBtn.getAttribute('aria-label')).toBe('大きくする');
		expect(maxBtn.querySelector('.ti')?.classList.contains('ti-arrows-maximize')).toBe(true);
		maxBtn.click();
		expect(world.setTempMax).toHaveBeenLastCalledWith('drive-1', true);
		world.events.emit('tempMaxChanged', { uid: 'drive-1', maxed: true });
		await nextTick();
		expect(maxBtn.getAttribute('aria-label')).toBe('元の大きさに戻す');
		expect(maxBtn.getAttribute('aria-pressed')).toBe('true');
		expect(maxBtn.querySelector('.ti')?.classList.contains('ti-arrows-minimize')).toBe(true);
		maxBtn.click();
		expect(world.setTempMax).toHaveBeenLastCalledWith('drive-1', false);
		closeBtn.click();
		expect(world.closeTemp).toHaveBeenCalledExactlyOnceWith('drive-1');
		// 臨時でないページへ移ったら出さず、押しても何もしない
		world.events.emit('pageChanged', { uid: 'drive-1', index: 1, targetUid: 'home', targetIndex: 2 });
		await nextTick();
		expect(ctrl.style.display).toBe('none');
	});

	test('上のナビの段に入らない（測れない）間は、板の外のカプセルを隠さない（#v-css3d に data-temp-ctrl-up を付けない）', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 1 });
		await nextTick();
		expect(must(host.querySelector<HTMLElement>('#v-css3d')).hasAttribute('data-temp-ctrl-up')).toBe(false);
	});
});

describe('右上のカプセルと島・左上のカプセルの殻（VChrome）', () => {
	const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
	const cluster = () => chrome().querySelector<HTMLElement>(':scope > .top-right')!;
	const btn = (cls: string) => chrome().querySelector<HTMLButtonElement>(`button.${cls}`)!;

	test('#v-chrome に右上の島・並びと左上のカプセルがあり、ページの点と案内も同じ層', () => {
		mount();
		expect(chrome().querySelector(':scope > .notify-island')).not.toBeNull();
		expect(cluster()).not.toBeNull();
		expect(chrome().querySelector(':scope > .top-left.lc-cap > .lc-row')).not.toBeNull();
		expect(chrome().querySelector(':scope > nav.page-dots')).not.toBeNull();
		expect(chrome().querySelector(':scope > .swipe-tip')).not.toBeNull();
	});

	test('口の外の部品（共通の層）が V_ACTIONS の toast を呼ぶと、右上の島に出る', () => {
		mount();
		// 島を測る（窓の大きさが変わった）
		window.dispatchEvent(new Event('resize'));
		(mocks.injected!.actions as VActions).toast('名前をコピーしました');
		const say = chrome().querySelector<HTMLElement>('.ni-say')!;
		expect(say.textContent).toBe('名前をコピーしました');
		expect(say.classList.contains('on')).toBe(true);
	});

	test('焚き火へ戻るは、焚き火以外へ向かうと伸び、押すとその階の先頭のページへ回る', async () => {
		const world = mount();
		expect(cluster().classList.contains('away')).toBe(false);
		world.events.emit('pageChanged', { uid: 'fire', index: 0, targetUid: 'home', targetIndex: 2 });
		await nextTick();
		expect(cluster().classList.contains('away')).toBe(true);
		btn('cap-home').click();
		expect(world.goToPage).toHaveBeenLastCalledWith('fire');
		world.events.emit('floorArrived', { floor: 2, quiet: false });
		await nextTick();
		btn('cap-home').click();
		expect(world.goToPage).toHaveBeenLastCalledWith('study');
		expect(btn('cap-home').getAttribute('aria-label')).toBe('書斎へ戻る');
		world.events.emit('pageChanged', { uid: 'study', index: 0, targetUid: 'study', targetIndex: 0 });
		await nextTick();
		expect(cluster().classList.contains('away')).toBe(false);
	});

	test('音を押すと、端末の覚え（vStorage）と景色の音を切り替える', async () => {
		const world = mount();
		expect(btn('sound-btn').getAttribute('aria-pressed')).toBe('true');
		btn('sound-btn').click();
		await nextTick();
		expect(world.setSound).toHaveBeenLastCalledWith(false, DEFAULT_PREFS.volume);
		expect(loadPrefs(vStorage).sound).toBe(false);
		expect(btn('sound-btn').getAttribute('aria-pressed')).toBe('false');
		btn('sound-btn').click();
		await nextTick();
		expect(world.setSound).toHaveBeenLastCalledWith(true, DEFAULT_PREFS.volume);
		expect(loadPrefs(vStorage).sound).toBe(true);
	});

	test('鐘の数は本物の未読の数', () => {
		mocks.me = { ...ME, unreadNotificationsCount: 4 };
		mount();
		const badge = btn('bell').querySelector<HTMLElement>('.bell-badge')!;
		expect(badge.hidden).toBe(false);
		expect(badge.textContent).toBe('4');
	});

	test('お知らせを全部読んでいれば右上にお知らせが出て、未読があれば出ない', () => {
		mount();
		expect(cluster().classList.contains('ann')).toBe(true);
		unmount();
		host.remove();
		mocks.me = { ...ME, unreadAnnouncements: [{ id: 'a1' }] };
		mount();
		expect(cluster().classList.contains('ann')).toBe(false);
	});

	test('左上の札は起動の階から始まり、着いた階に替わる', async () => {
		vi.useFakeTimers();
		try {
			const world = mount();
			expect(chrome().querySelector('.lc-floor-no')!.textContent).toBe('1F');
			world.events.emit('floorArrived', { floor: 2, quiet: false });
			await nextTick();
			vi.advanceTimersByTime(160);
			expect(chrome().querySelector('.lc-floor-no')!.textContent).toBe('2F');
			expect(chrome().querySelector('.lc-floor-word')!.textContent).toBe('書斎');
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('左上の島と人の所・知らせの層', () => {
	const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
	const cap = () => chrome().querySelector<HTMLElement>(':scope > .lc-cap')!;
	const peopleBtn = () => cap().querySelector<HTMLButtonElement>('.lc-row > button.lc-people')!;
	const roster = () => cap().querySelector<HTMLElement>('.li-body > #lc-roster')!;
	const onlineUser = (id: string, place: string, o: Partial<Misskey.entities.UserLite> = {}) => ({ user: user(id, o), place });

	/** 数と一覧の API（ほかは空） */
	function apiWith(o: { count?: () => number; users?: () => unknown[] } = {}) {
		mocks.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'get-online-users-count') return { count: o.count?.() ?? 0 };
			if (endpoint === 'hata/ui-v/online-users') return { users: o.users?.() ?? [] };
			return [];
		});
	}

	const onlineCalls = () => mocks.api.mock.calls.filter(c => c[0] === 'hata/ui-v/online-users').length;
	const toastLayer = () => host.querySelector<HTMLElement>('#v-toast')!;
	/** 右上の島に出た知らせ（島を測ってから） */
	const said = () => chrome().querySelector<HTMLElement>('.ni-say')!.textContent;

	async function openRoster() {
		peopleBtn().click();
		await nextTick();
	}

	beforeEach(() => {
		mocks.me = { ...ME, username: 'me', name: 'わたし' };
	});

	test('左上の島のガラスと胴がカプセルの 1 行目より前にあり、人の所は札のあと（[ ≡ | ⇅ 1F ラウンジ | 👥 数 ]）', () => {
		mount();
		const kids = [...cap().children].map(e => ['li-glass', 'li-edge', 'li-body', 'lc-row'].find(c => e.classList.contains(c)));
		expect(kids).toEqual(['li-glass', 'li-edge', 'li-body', 'lc-row']);
		const row = [...cap().querySelector('.lc-row')!.children].map(e => ['lc-side', 'lc-floor-sep', 'lc-floor', 'lc-sep', 'lc-people'].find(c => e.classList.contains(c)));
		expect(row).toEqual(['lc-side', 'lc-floor-sep', 'lc-floor', 'lc-sep', 'lc-people']);
		expect(peopleBtn().querySelector('.online-n')!.textContent).toBe('–');
	});

	test('自分の名前を変えたら、一覧の自分の行も新しい名前になる（$i が変われば作り直す。B-M1）', async () => {
		const me = reactive<FakeMe>({ ...ME, username: 'me', name: 'わたし' });
		mocks.me = me;
		apiWith();
		mount();
		presenceChannel().emit('room', { roomId: 'r', floor: 1, members: [user('me')] });
		await openRoster();
		const names = () => [...roster().querySelectorAll('.lc-person .lc-name-text')].map(e => e.textContent);
		expect(names()).toContain('わたし');
		me.name = 'あかり';
		await nextTick();
		await nextTick();
		expect(names()).toContain('あかり');
		expect(names()).not.toContain('わたし');
	});

	test('数は get-online-users-count、顔と「この火」の数は集まりの人（自分を足す）', async () => {
		apiWith({ count: () => 7 });
		mount();
		await vi.waitFor(() => expect(peopleBtn().querySelector('.online-n')!.textContent).toBe('7'));
		presenceChannel().emit('room', { roomId: 'r', floor: 1, members: [user('a'), user('me'), user('b')] });
		await nextTick();
		expect(peopleBtn().querySelectorAll('.faces > canvas')).toHaveLength(2);
		expect(peopleBtn().getAttribute('aria-label')).toBe('一緒にいる人（オンライン 7人・この火 3人）');
	});

	test('一覧を開くと hata/ui-v/online-users を読み、開いている間に数か火の人が変わると読み直す（閉じている間は読まない）', async () => {
		let count = 3;
		apiWith({ count: () => count, users: () => [onlineUser('u', 'upper', { name: 'うみ' })] });
		vi.useFakeTimers();
		try {
			mount();
			await vi.advanceTimersByTimeAsync(0);
			expect(onlineCalls()).toBe(0);
			await openRoster();
			await vi.advanceTimersByTimeAsync(0);
			expect(onlineCalls()).toBe(1);
			const rows = () => [...roster().querySelectorAll('section.lc-sec')[1].querySelectorAll('.lc-person')];
			expect(rows().map(r => r.querySelector('.lc-name')!.textContent)).toEqual(['うみ']);
			expect(rows()[0].querySelector('.lc-place span')!.textContent).toBe('2F 書斎');

			// 15 秒ごとの数が変わった
			count = 4;
			await vi.advanceTimersByTimeAsync(15000);
			expect(onlineCalls()).toBe(2);
			// 火の人が変わった
			presenceChannel().emit('room', { roomId: 'r', floor: 1, members: [user('a')] });
			await vi.advanceTimersByTimeAsync(0);
			expect(onlineCalls()).toBe(3);

			// 閉じている間は読まない
			peopleBtn().click();
			await vi.advanceTimersByTimeAsync(0);
			count = 5;
			await vi.advanceTimersByTimeAsync(15000);
			presenceChannel().emit('joined', { user: user('b') });
			await vi.advanceTimersByTimeAsync(0);
			expect(onlineCalls()).toBe(3);
		} finally {
			vi.useRealTimers();
		}
	});

	test('2F の集まりでは「この閲覧室」で、手を振るはない', async () => {
		apiWith();
		const world = mount();
		world.events.emit('floorArrived', { floor: 2, quiet: false });
		presenceChannel().emit('room', { roomId: 'r2', floor: 2, members: [user('a')] });
		await nextTick();
		expect(peopleBtn().getAttribute('aria-label')).toContain('この閲覧室 2人');
		await openRoster();
		expect(roster().querySelector('h3')!.textContent).toBe('この閲覧室にいる人');
		expect(roster().querySelector('.lc-wave')).toBeNull();
	});

	test('手を振る：wave を送り、自分の椅子に world.wave(me.id)、「手を振りました」。4 秒の内は「少し待ってから…」', async () => {
		apiWith();
		const world = mount();
		window.dispatchEvent(new Event('resize'));
		const ch = presenceChannel();
		await openRoster();
		const wave = roster().querySelector<HTMLButtonElement>('.lc-wave')!;
		expect(wave.querySelector('.ti-hand-stop')).not.toBeNull();
		wave.click();
		expect(ch.sent.filter(([t]) => t === 'wave')).toHaveLength(1);
		expect(world.wave).toHaveBeenCalledExactlyOnceWith('me');
		expect(said()).toBe('手を振りました');
		wave.click();
		expect(ch.sent.filter(([t]) => t === 'wave')).toHaveLength(1);
		expect(world.wave).toHaveBeenCalledTimes(1);
		expect(said()).toBe('少し待ってから、もう一度手を振れます');
	});

	test('姿を見せずに過ごしている間は、手を振ると「姿を見せずに…」と出し、送らない', async () => {
		apiWith();
		mocks.me = { ...ME, username: 'me', hideOnlineStatus: true };
		const world = mount();
		window.dispatchEvent(new Event('resize'));
		const ch = presenceChannel();
		await openRoster();
		roster().querySelector<HTMLButtonElement>('.lc-wave')!.click();
		expect(ch.sent.filter(([t]) => t === 'wave')).toHaveLength(0);
		expect(world.wave).not.toHaveBeenCalled();
		expect(said()).toBe('姿を見せずに過ごしている間は、手を振れません');
	});

	test('島を測る前の操作の知らせ（V_ACTIONS の toast）は、画面の上の真ん中の知らせの層に出る', async () => {
		mount();
		expect(toastLayer().getAttribute('aria-live')).toBe('polite');
		(mocks.injected!.actions as VActions).toast('音を出します');
		await nextTick();
		const t = toastLayer().querySelector<HTMLElement>('.toast')!;
		expect(t.textContent).toBe('音を出します');
		expect(t.classList.contains('glass')).toBe(true);
		expect(chrome().querySelector('.ni-say')!.textContent).toBe('');
	});

	test('起動中は知らせの層も隠す（html[data-v-ui].booting の規則に #v-toast）', () => {
		const source = readFileSync(resolve(process.cwd(), 'src/ui/virtual.vue'), 'utf8');
		const rule = source.match(/html\[data-v-ui\]\.booting :is\(([^)]*)\) \{\s*opacity: 0 !important;\s*pointer-events: none !important;\s*\}/);
		expect(rule).not.toBeNull();
		expect(rule![1].split(',').map(x => x.trim())).toContain('#v-toast');
	});

	test('ログインしていなければ人の所を出さない（左上の島は出す）', () => {
		mocks.me = null;
		mount();
		expect(cap().querySelector('.li-glass')).not.toBeNull();
		expect(cap().querySelector('.lc-people')).toBeNull();
		expect(mocks.api).not.toHaveBeenCalledWith('get-online-users-count', expect.anything());
	});
});

describe('階を移る操作盤と左メニュー（左上の ≡ と階の札）', () => {
	const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
	const cap = () => chrome().querySelector<HTMLElement>(':scope > .lc-cap')!;
	const sideBtn = () => cap().querySelector<HTMLButtonElement>('.lc-row > button.lc-side')!;
	const floorBtn = () => cap().querySelector<HTMLButtonElement>('.lc-row > button.lc-floor')!;
	const peopleBtn = () => cap().querySelector<HTMLButtonElement>('.lc-row > button.lc-people')!;
	const sideMenu = () => cap().querySelector<HTMLElement>('.li-body > #side-menu')!;
	const panel = () => cap().querySelector<HTMLElement>('.li-body > #elevator-panel')!;
	const evBtn = (n: number) => panel().querySelector<HTMLButtonElement>(`button.ev-btn[data-floor="${n}"]`)!;
	const evMsg = () => panel().querySelector<HTMLElement>('p.ev-locked')!;
	const scrim = () => chrome().querySelector<HTMLElement>(':scope > .sm-scrim')!;
	const expanded = (b: HTMLElement) => b.getAttribute('aria-expanded');
	/** 右上の島に出た知らせ（島を測ってから） */
	const said = () => chrome().querySelector<HTMLElement>('.ni-say')!.textContent;
	/** 居場所に送った join の階 */
	const joins = () => presenceChannel().sent.filter(([t]) => t === 'join').map(([, b]) => (b as { floor: number }).floor);
	const openRoute = vi.fn();
	const upper = (allowed: boolean): FakeMe => ({ ...ME, username: 'me', name: 'わたし', policies: { canUseHatabonfireUpperFloor: allowed } });

	test.each([
		{ reduceMotion: false, fail: false }, { reduceMotion: true, fail: false },
		{ reduceMotion: false, fail: true }, { reduceMotion: true, fail: true },
	])('書斎から屋上への移動中に権限が外れても、到着した階だけに参加する（動き軽減 $reduceMotion / 読み込み失敗 $fail）', async ({ reduceMotion, fail }) => {
		vi.useFakeTimers();
		onTestFinished(() => { vi.useRealTimers(); });
		const { createElevator } = await import('./virtual/logic/elevator.js');
		vStorage.setItem('campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, floor: 2 }));
		mocks.me = upper(true);
		const world = mount();
		window.dispatchEvent(new Event('resize'));
		const lift = createElevator({ floor: 2, reduceMotion });
		world.goFloor.mockImplementation(n => lift.request(n));
		world.setUpperAllowed.mockImplementation(allowed => { if (!allowed) lift.roleLost(); });

		function advance(ms: number) {
			for (const event of lift.update(ms)) {
				if (event.type === 'start') world.events.emit('rideStarted', { to: event.to as VFloor, boot: false });
				if (event.type === 'arrived') world.events.emit('floorArrived', { floor: event.floor as VFloor, quiet: false });
				if (event.type === 'failed') world.events.emit('floorFailed', { floor: event.to as VFloor, from: event.from as VFloor });
				if (event.type === 'opened') world.events.emit('rideEnded', {});
			}
		}

		expect(lift.request(3).ok).toBe(true);
		advance(16);
		presenceChannel().emit('floorRevoked');
		await vi.advanceTimersByTimeAsync(40);
		expect(world.setUpperAllowed).toHaveBeenLastCalledWith(false);
		expect(world.goFloor).not.toHaveBeenCalled();
		expect(joins()).toEqual([2]);
		expect(said()).not.toContain('1F');
		const live = must(host.querySelector('#floor-live'));
		expect(live.textContent).toContain('3F');
		expect(live.textContent).not.toContain('1F');
		if (fail) {
			lift.failed();
			advance(5000);
			await nextTick();
			expect(lift.state.to).toBe(1);
			expect(said()).toContain('1F');
		}
		lift.loaded();
		advance(5000);
		await nextTick();
		const arrived = fail ? 1 : 3;
		expect(lift.state.floor).toBe(arrived);
		expect(joins()).toEqual([2, arrived]);
		expect(loadPrefs(vStorage).floor).toBe(arrived);
		expect(lift.request(2)).toEqual({ ok: false, reason: 'locked' });
	});

	/** 本物の画面を開く口（中身は Task 28）に、押した道筋を控える物を入れて開く */
	function mountWithRoute() {
		const world = mount();
		registerActions(mocks.injected!.actions as VActions, { openRoute });
		return world;
	}

	/** HataSideStudio の保存（UI S の hataSideStudioUiS）に「拡大」の並びを書く */
	function saveStudio(nodes: unknown[]) {
		window.localStorage.setItem('hataSideStudioUiS', JSON.stringify({
			version: 9,
			activeProfileId: 'p',
			profiles: [{ id: 'p', name: 'p', expanded: { columns: 1, nodes }, collapsed: { buttons: [] } }],
		}));
	}

	const studioBtn = (menuId: string, icon: string, label: string) => ({ type: 'button', id: `b-${menuId}`, menuId, icon, label });

	beforeEach(() => {
		mocks.me = upper(false);
		openRoute.mockReset();
		mocks.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'get-online-users-count') return { count: 0 };
			if (endpoint === 'hata/ui-v/online-users') return { users: [] };
			return [];
		});
	});

	test('起動時に setUpperAllowed で 2F に入れるかを渡す（false も渡す）。方針が変わったら（$i の差し替え）渡し直す', async () => {
		const me = reactive(upper(false));
		mocks.me = me;
		const world = mount();
		expect(world.setUpperAllowed).toHaveBeenCalledExactlyOnceWith(false);
		// 景色を始める前に渡す
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		expect(world.setUpperAllowed.mock.invocationCallOrder[0]).toBeLessThan(world.start.mock.invocationCallOrder[0]);
		expect(evBtn(2).classList.contains('locked')).toBe(true);

		me.policies = { canUseHatabonfireUpperFloor: true };
		await nextTick();
		expect(world.setUpperAllowed).toHaveBeenCalledTimes(2);
		expect(world.setUpperAllowed).toHaveBeenLastCalledWith(true);
		expect(evBtn(2).classList.contains('locked')).toBe(false);
		// 同じ値なら渡し直さない
		me.policies = { canUseHatabonfireUpperFloor: true };
		await nextTick();
		expect(world.setUpperAllowed).toHaveBeenCalledTimes(2);

		unmount();
		host.remove();
		mocks.me = upper(true);
		expect(mount().setUpperAllowed).toHaveBeenCalledExactlyOnceWith(true);
	});

	test('書斎のロールがなくても 1F から屋上へ移れる。到着後に階を覚え、扉が開くと庭園の席を出す', async () => {
		vi.useFakeTimers();
		try {
			const world = mount();
			world.events.emit('bootFrame', frame({ phase: 'done', shown: 1, fade: 1, numeralLit: true }));
			floorBtn().click();
			await nextTick();
			expect(evBtn(2).classList.contains('locked')).toBe(true);
			expect(evBtn(3).classList.contains('locked')).toBe(false);
			evBtn(3).click();
			vi.advanceTimersByTime(320);
			expect(world.goFloor).toHaveBeenCalledExactlyOnceWith(3);
			expect(joins()).toEqual([1]);
			expect(loadPrefs(vStorage).floor).toBe(1);
			world.events.emit('rideStarted', { to: 3, boot: false });
			world.events.emit('ringChanged', { floor: 3, ring: [{ uid: 'fire', kind: 'fire' }], index: 0 });
			world.events.emit('floorArrived', { floor: 3, quiet: false });
			await nextTick();
			expect(loadPrefs(vStorage).floor).toBe(3);
			expect(joins()).toEqual([1, 3]);
			expect(host.querySelector('#v-hataria-seats')).toBeNull();
			world.events.emit('rideEnded', {});
			await nextTick();
			expect(host.querySelector('#v-hataria-seats')).not.toBeNull();
			expect(evBtn(3).getAttribute('aria-current')).toBe('true');
			expect(floorBtn().getAttribute('aria-label')).toContain('3F 屋上 HATARIA');
			expect(window.document.documentElement.classList.contains('floor-2')).toBe(false);
			presenceChannel().emit('floorRevoked');
			await nextTick();
			expect(world.goFloor).toHaveBeenCalledTimes(1);
			expect(joins()).toEqual([1, 3]);
			world.events.emit('floorArrived', { floor: 1, quiet: false });
			await nextTick();
			expect(host.querySelector('#v-hataria-seats')).toBeNull();
			expect(joins()).toEqual([1, 3, 1]);
		} finally {
			vi.useRealTimers();
		}
	});

	test('居場所の階は、着いた階に合わせて入り直す', async () => {
		mocks.me = upper(true);
		const world = mount();
		expect(joins()).toEqual([1]);
		world.events.emit('floorArrived', { floor: 2, quiet: false });
		await nextTick();
		expect(joins()).toEqual([1, 2]);
		world.events.emit('floorArrived', { floor: 3, quiet: false });
		await nextTick();
		expect(window.document.documentElement.classList.contains('floor-2')).toBe(false);
		world.events.emit('floorArrived', { floor: 1, quiet: false });
		await nextTick();
		expect(joins()).toEqual([1, 2, 3, 1]);
	});

	test('floorRevoked を受けると「ロールが外れたため、1F ラウンジに戻ります」を出し、2F に入れないことにして goFloor(1)。居場所は 1F で入り直す', async () => {
		window.localStorage.setItem('hataUiV:campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, floor: 2 }));
		mocks.me = upper(true);
		const world = mount();
		window.dispatchEvent(new Event('resize'));
		expect(joins()).toEqual([2]);
		presenceChannel().emit('floorRevoked');
		await nextTick();
		expect(said()).toBe('ロールが外れたため、1F ラウンジに戻ります');
		expect(world.setUpperAllowed).toHaveBeenLastCalledWith(false);
		expect(world.goFloor).toHaveBeenCalledExactlyOnceWith(1);
		expect(joins()).toEqual([2, 1]);
		expect(evBtn(2).classList.contains('locked')).toBe(true);
	});

	test('札を押すと操作盤が開き、行き先を押すと 320ms で閉じてから goFloor', async () => {
		vi.useFakeTimers();
		try {
			mocks.me = upper(true);
			const world = mount();
			floorBtn().click();
			await nextTick();
			expect(expanded(floorBtn())).toBe('true');
			expect(evBtn(1).classList.contains('here')).toBe(true);
			evBtn(2).click();
			vi.advanceTimersByTime(319);
			expect(world.goFloor).not.toHaveBeenCalled();
			vi.advanceTimersByTime(1);
			await nextTick();
			expect(world.goFloor).toHaveBeenCalledExactlyOnceWith(2);
			expect(expanded(floorBtn())).toBe('false');
		} finally {
			vi.useRealTimers();
		}
	});

	test('着いた階が操作盤の灯りと針に映る', async () => {
		mocks.me = upper(true);
		const world = mount();
		world.events.emit('floorArrived', { floor: 2, quiet: false });
		await nextTick();
		expect(evBtn(2).classList.contains('here')).toBe(true);
		expect(panel().querySelector<SVGLineElement>('.ev-needle')!.style.transform).toBe('rotate(0deg)');
	});

	test.each([true, false])('3F の起動失敗で 1F に入室しても保存値は残し、起動後にだけ再試行を案内する（扉 %s）', async doors => {
		const key = 'hataUiV:campfire-mock:prefs';
		window.localStorage.setItem(key, JSON.stringify({ ...DEFAULT_PREFS, floor: 3 }));
		const world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		world.events.emit('floorArrived', { floor: 1, quiet: true, failedBootFloor: 3 });
		await nextTick();
		expect(joins()).toEqual([3, 1]);
		expect(expanded(floorBtn())).toBe('false');
		expect(host.querySelector('#v-scene')?.getAttribute('aria-label')).toBe('焚き火のあるバルコニーの景色');
		if (doors) world.events.emit('rideStarted', { to: 1, boot: true });
		world.events.emit('bootFrame', frame({ phase: 'done', shown: 1, floor: 1 }));
		await nextTick();
		if (doors) {
			expect(expanded(floorBtn())).toBe('false');
			world.events.emit('rideEnded', {});
		}
		await nextTick();
		expect(expanded(floorBtn())).toBe('true');
		expect(evMsg().textContent).toContain('HATARIAを読み込めませんでした');
		expect(JSON.parse(window.localStorage.getItem(key)!).floor).toBe(3);
		evBtn(3).click();
		await vi.waitFor(() => expect(world.goFloor).toHaveBeenCalledExactlyOnceWith(3));
	});

	test('読み込めずに戻ったら（floorFailed）、扉が開き切ってから操作盤を開いて知らせる（次の移動では出さない）', async () => {
		const world = mount();
		world.events.emit('rideStarted', { to: 2, boot: false });
		world.events.emit('floorFailed', { floor: 2, from: 1 });
		await nextTick();
		expect(expanded(floorBtn())).toBe('false');
		world.events.emit('rideEnded', {});
		await nextTick();
		expect(expanded(floorBtn())).toBe('true');
		expect(evMsg().hidden).toBe(false);
		expect(evMsg().querySelector('i')!.className).toBe('ti ti-alert-circle');
		expect(evMsg().querySelector('span')!.textContent).toBe('2F に上がれませんでした。もう一度お試しください');

		floorBtn().click();
		await nextTick();
		world.events.emit('rideStarted', { to: 1, boot: false });
		world.events.emit('rideEnded', {});
		await nextTick();
		expect(expanded(floorBtn())).toBe('false');
	});

	test('扉が閉まり始めたら、左メニューと操作盤を静かに閉じる。扉が動いている間は札を押しても開かない', async () => {
		const world = mount();
		sideBtn().click();
		await nextTick();
		expect(expanded(sideBtn())).toBe('true');
		world.events.emit('rideStarted', { to: 2, boot: false });
		await nextTick();
		expect(expanded(sideBtn())).toBe('false');
		expect(scrim().classList.contains('on')).toBe(false);
		floorBtn().click();
		await nextTick();
		expect(expanded(floorBtn())).toBe('false');
		world.events.emit('rideEnded', {});
		await nextTick();
		floorBtn().click();
		await nextTick();
		expect(expanded(floorBtn())).toBe('true');
		world.events.emit('rideStarted', { to: 2, boot: false });
		await nextTick();
		expect(expanded(floorBtn())).toBe('false');
	});

	test('動きを減らす設定では、扉の代わりに操作盤に「移動しています…」を出し（押せない）、扉が開き切ったら閉じる。起動の扉では出さない', async () => {
		const mm = vi.spyOn(window, 'matchMedia').mockImplementation(q => ({
			matches: q.includes('prefers-reduced-motion'), media: q, onchange: null,
			addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
		}) as MediaQueryList);
		try {
			const world = mount();
			world.events.emit('rideStarted', { to: 1, boot: true });
			await nextTick();
			expect(expanded(floorBtn())).toBe('false');
			world.events.emit('rideEnded', {});
			await nextTick();

			world.events.emit('rideStarted', { to: 2, boot: false });
			await nextTick();
			expect(expanded(floorBtn())).toBe('true');
			expect(panel().classList.contains('busy')).toBe(true);
			expect(evBtn(1).getAttribute('aria-disabled')).toBe('true');
			expect(evMsg().querySelector('i')!.className).toBe('ti ti-elevator');
			expect(evMsg().querySelector('span')!.textContent).toBe('移動しています…');
			world.events.emit('rideEnded', {});
			await nextTick();
			expect(expanded(floorBtn())).toBe('false');
			expect(panel().classList.contains('busy')).toBe(false);
		} finally {
			mm.mockRestore();
		}
	});

	test('≡ を押すと左メニューが開き、≡ が × になる。人の一覧・左メニュー・操作盤は同時に 1 つだけ', async () => {
		mount();
		peopleBtn().click();
		await nextTick();
		expect(expanded(peopleBtn())).toBe('true');
		sideBtn().click();
		await nextTick();
		expect(expanded(sideBtn())).toBe('true');
		expect(sideBtn().getAttribute('aria-label')).toBe('サイドメニューを閉じる');
		expect(sideBtn().querySelector(':scope > .ti-x')).not.toBeNull();
		expect(scrim().classList.contains('on')).toBe(true);
		expect(expanded(peopleBtn())).toBe('false');
		floorBtn().click();
		await nextTick();
		expect(expanded(floorBtn())).toBe('true');
		expect(expanded(sideBtn())).toBe('false');
		expect(scrim().classList.contains('on')).toBe(false);
		peopleBtn().click();
		await nextTick();
		expect(expanded(peopleBtn())).toBe('true');
		expect(expanded(floorBtn())).toBe('false');
	});

	test('左メニューの並びは drawerNav と同じ（サーバーの名前・HataSideStudio の並び・もっと！・設定・リアルタイム・ノート・アカウント）。項目を押すと本物の画面を openRoute で開く', async () => {
		saveStudio([
			{ type: 'group', id: 'g', name: '基本機能', children: [studioBtn('drive', 'ti ti-cloud', 'ドライブ'), studioBtn('notifications', 'ti ti-bell', '通知')] },
			studioBtn('explore', 'ti ti-hash', 'みつける'),
		]);
		mountWithRoute();
		sideBtn().click();
		await nextTick();
		const names = [...sideMenu().querySelectorAll('button')].map(b => b.getAttribute('aria-label') ?? (b.querySelector('.sm-label') ?? b.querySelector('.sm-logo-text') ?? b.querySelector('span'))!.textContent);
		expect(names).toEqual(['Test instance', 'ドライブ', '通知', 'みつける', 'もっと！', '設定', 'リアルタイム', 'ノート', 'アカウント（@me）']);
		sideMenu().querySelector<HTMLButtonElement>('[data-menu-id="drive"]')!.click();
		await nextTick();
		expect(openRoute).toHaveBeenCalledExactlyOnceWith('/my/drive');
		expect(expanded(sideBtn())).toBe('false');
	});

	test('左メニューの「通知」は、本物の画面ではなく鐘の一覧の板を開く（モック main.js の notifyUI.openBell）', async () => {
		saveStudio([studioBtn('notifications', 'ti ti-bell', '通知')]);
		mountWithRoute();
		sideBtn().click();
		await nextTick();
		sideMenu().querySelector<HTMLButtonElement>('[data-menu-id="notifications"]')!.click();
		await vi.waitFor(() => expect(chrome().querySelector('.ni-sheet .ns-rows > .nl')).not.toBeNull());
		expect(openRoute).not.toHaveBeenCalled();
		expect(expanded(sideBtn())).toBe('false');
		expect(expanded(chrome().querySelector<HTMLButtonElement>('button.bell')!)).toBe('true');
		expect(chrome().querySelector('.ni-sheet')!.getAttribute('aria-label')).toBe('通知');
	});

	test('左メニューの「お知らせ」は、本物の画面ではなくお知らせの一覧の板を開く', async () => {
		const a = { id: 'a1', title: '題 a1', text: '本文', display: 'normal', createdAt: '2026-12-01T00:00:00.000Z', imageUrl: null, icon: 'info', needConfirmationToRead: false, isRead: true };
		mocks.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'announcements') return [a];
			if (endpoint === 'get-online-users-count') return { count: 0 };
			if (endpoint === 'hata/ui-v/online-users') return { users: [] };
			return [];
		});
		saveStudio([studioBtn('announcements', 'ti ti-speakerphone', 'お知らせ')]);
		mountWithRoute();
		sideBtn().click();
		await nextTick();
		sideMenu().querySelector<HTMLButtonElement>('[data-menu-id="announcements"]')!.click();
		await vi.waitFor(() => expect(chrome().querySelector('.ni-sheet .ns-rows > .ann-sheet > button.as-row')).not.toBeNull());
		expect(openRoute).not.toHaveBeenCalled();
		expect(expanded(sideBtn())).toBe('false');
		expect(chrome().querySelector('.ni-sheet')!.getAttribute('aria-label')).toBe('お知らせ');
		expect(expanded(chrome().querySelector<HTMLButtonElement>('button.cap-ann')!)).toBe('true');
	});

	test('タイムライン・お気に入りは、輪にあればそのページへ回る（なければ本物の画面）', async () => {
		saveStudio([studioBtn('timeline', 'ti ti-home', 'タイムライン'), studioBtn('favorites', 'ti ti-star', 'お気に入り')]);
		const world = mountWithRoute();
		world.events.emit('ringChanged', { floor: 1, ring: [{ uid: 'fire', kind: 'fire' }, { uid: 'tl-1', kind: 'timeline' }], index: 0 });
		sideBtn().click();
		await nextTick();
		sideMenu().querySelector<HTMLButtonElement>('[data-menu-id="timeline"]')!.click();
		expect(world.goToPage).toHaveBeenLastCalledWith('tl-1');
		expect(openRoute).not.toHaveBeenCalled();
		sideBtn().click();
		await nextTick();
		sideMenu().querySelector<HTMLButtonElement>('[data-menu-id="favorites"]')!.click();
		expect(openRoute).toHaveBeenCalledExactlyOnceWith('/my/favorites');
	});

	test('UI の切り替えは UI の選択画面を開く', async () => {
		saveStudio([studioBtn('uiSetup', 'ti ti-wand', 'UI切り替え')]);
		mountWithRoute();
		sideBtn().click();
		await nextTick();
		sideMenu().querySelector<HTMLButtonElement>('[data-menu-id="uiSetup"]')!.click();
		expect(mocks.popup).toHaveBeenCalledTimes(1);
		expect(openRoute).not.toHaveBeenCalled();
	});

	test('通知の数とお知らせの点は本物の未読', async () => {
		mocks.me = { ...upper(false), unreadNotificationsCount: 4, unreadAnnouncements: [{ id: 'a1' }] };
		saveStudio([studioBtn('notifications', 'ti ti-bell', '通知'), studioBtn('announcements', 'ti ti-speakerphone', 'お知らせ')]);
		mount();
		sideBtn().click();
		await nextTick();
		expect(sideMenu().querySelector('[data-menu-id="notifications"] > .sm-badge')!.textContent).toBe('4');
		expect(sideMenu().querySelector('[data-menu-id="announcements"] > .sm-dot')).not.toBeNull();
	});
});

describe('扉の間の画面（幕・inert・焦点・読み上げ・階の保存）', () => {
	const html = () => window.document.documentElement;
	const live = () => host.querySelector<HTMLElement>('#floor-live')!;
	// モック main.js の setLayersInert の ['css3d', 'capsules', 'people', 'cards', 'chrome']。手前の板の層（#v-menus。浮かぶ投稿欄）も扉の間は押せなくする（Task 23b）
	const layerIds = ['v-css3d', 'v-capsules', 'v-people', 'v-chrome', 'v-cards', 'v-menus'];
	const inert = (id: string) => window.document.getElementById(id)!.hasAttribute('inert');
	const floorBtn = () => host.querySelector<HTMLButtonElement>('#v-chrome button.lc-floor')!;
	const sideBtn = () => host.querySelector<HTMLButtonElement>('#v-chrome button.lc-side')!;
	const savedFloor = () => loadPrefs(vStorage).floor;
	const flush = async (ms = 0) => {
		await vi.advanceTimersByTimeAsync(ms);
		await nextTick();
	};
	const rideFrame = (world: FakeWorld, ride: Partial<VFrame['ride']>) => world.events.emit('frame', { dt: 16, floor: 1, onFire: 1, dim: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0, ...ride } } as VFrame);

	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
		html().classList.remove('in-elevator', 'floor-2');
	});

	test('rideStarted で html に in-elevator が付いて各層が inert になり、rideEnded で外れる（起動の扉でも同じ）', async () => {
		const world = mount();
		expect(html().classList.contains('in-elevator')).toBe(false);
		for (const boot of [false, true]) {
			world.events.emit('rideStarted', { to: 2, boot });
			await nextTick();
			expect(html().classList.contains('in-elevator')).toBe(true);
			for (const id of layerIds) expect(inert(id)).toBe(true);
			expect(host.querySelector('#elevator-shield')).not.toBeNull();
			world.events.emit('rideEnded', {});
			await nextTick();
			expect(html().classList.contains('in-elevator')).toBe(false);
			for (const id of layerIds) expect(inert(id)).toBe(false);
		}
	});

	test('扉の前に焦点のあったボタンへ、扉が開き切ったら焦点を戻す（焦点が外れていなければ触らない）', async () => {
		const world = mount();
		sideBtn().focus();
		world.events.emit('rideStarted', { to: 2, boot: false });
		await nextTick();
		// inert になると焦点は外れる
		sideBtn().blur();
		world.events.emit('rideEnded', {});
		await nextTick();
		expect(window.document.activeElement).toBe(sideBtn());

		// 扉の間に別の所へ焦点を移していれば、そのまま
		const other = window.document.createElement('button');
		window.document.body.append(other);
		sideBtn().focus();
		world.events.emit('rideStarted', { to: 1, boot: false });
		sideBtn().blur();
		other.focus();
		world.events.emit('rideEnded', {});
		expect(window.document.activeElement).toBe(other);
		other.remove();
	});

	test('焦点が body にあったときと、戻し先のボタンが消えていたときは、階の札へ戻す', async () => {
		const world = mount();
		(window.document.activeElement as HTMLElement | null)?.blur();
		world.events.emit('rideStarted', { to: 2, boot: false });
		world.events.emit('rideEnded', {});
		await nextTick();
		expect(window.document.activeElement).toBe(floorBtn());

		const gone = window.document.createElement('button');
		window.document.getElementById('v-chrome')!.append(gone);
		gone.focus();
		world.events.emit('rideStarted', { to: 1, boot: false });
		gone.remove();
		(window.document.activeElement as HTMLElement | null)?.blur();
		world.events.emit('rideEnded', {});
		await nextTick();
		expect(window.document.activeElement).toBe(floorBtn());
	});

	test('起動の扉（boot）では焦点を控えず、扉が開き切っても階の札へ移さない（in-elevator と inert は付いて外れる）', async () => {
		const world = mount();
		(window.document.activeElement as HTMLElement | null)?.blur();
		world.events.emit('rideStarted', { to: 1, boot: true });
		await nextTick();
		expect(html().classList.contains('in-elevator')).toBe(true);
		for (const id of layerIds) expect(inert(id)).toBe(true);
		world.events.emit('rideEnded', {});
		await nextTick();
		expect(html().classList.contains('in-elevator')).toBe(false);
		for (const id of layerIds) expect(inert(id)).toBe(false);
		expect(window.document.activeElement).toBe(window.document.body);
		expect(window.document.activeElement).not.toBe(floorBtn());
	});

	test('幕を押すと world.skipRide が呼ばれる。Esc の「動きを飛ばす」は景色の側（world.js の elevatorKeys）がするので、ここでは呼ばない', async () => {
		const world = mount();
		world.events.emit('rideStarted', { to: 2, boot: false });
		// 時計を止めていると Vue は「付けたあとに起きた」押しと見なさないので、少し進める
		await flush(5);
		const e = new Event('pointerdown', { bubbles: true, cancelable: true });
		host.querySelector('#elevator-shield')!.dispatchEvent(e);
		expect(world.skipRide).toHaveBeenCalledTimes(1);
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		expect(world.skipRide).toHaveBeenCalledTimes(1);
	});

	test('読み上げ：扉の始まり（announceStart）。続けて来た読み込めなかった知らせは 1 つにつなげる。起動の扉では読まない', async () => {
		const world = mount();
		world.events.emit('rideStarted', { to: 1, boot: true });
		await flush(100);
		expect(live().textContent).toBe('');
		world.events.emit('rideEnded', {});

		world.events.emit('rideStarted', { to: 2, boot: false });
		await flush(40);
		expect(live().textContent).toBe(announceStart(2));
		world.events.emit('floorFailed', { floor: 2, from: 1 });
		await flush(40);
		expect(live().textContent).toBe(failText(1, 2));

		world.events.emit('rideStarted', { to: 2, boot: false });
		world.events.emit('floorFailed', { floor: 2, from: 1 });
		await flush(40);
		expect(live().textContent).toBe(`${announceStart(2)} ${failText(1, 2)}`);
	});

	test('読み上げ：着いた（announceArrive）。起動のとき（quiet）は読まない', async () => {
		const world = mount();
		world.events.emit('floorArrived', { floor: 2, quiet: true });
		await flush(100);
		expect(live().textContent).toBe('');
		world.events.emit('floorArrived', { floor: 2, quiet: false });
		await flush(40);
		expect(live().textContent).toBe(announceArrive(2));
	});

	test('3F への移動と到着は屋上の名前を読み上げる', async () => {
		const world = mount();
		world.events.emit('rideStarted', { to: 3, boot: false });
		await flush(40);
		expect(live().textContent).toBe('3F 屋上 HATARIAへ移動しています');
		world.events.emit('floorArrived', { floor: 3, quiet: false });
		await flush(40);
		expect(live().textContent).toBe('3F 屋上 HATARIAに着きました');
	});

	test('景色へ渡す字（labels）：日本語の設定では、景色の板の名前と臨時のページの × の名前が今のまま', async () => {
		const world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		const { labels } = world.start.mock.calls[0][0];
		expect(labels.closePage).toBe('このページを閉じる');
		expect(labels.pageName({ uid: 'timeline', kind: 'timeline', tl: 'local' })).toBe('タイムライン（ローカル）');
	});

	test('景色へ渡す字（labels）：英語の設定では、景色の板の名前と臨時のページの × の名前が英語になる', async () => {
		updateI18n(locales['en-US']);
		const world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		const { labels } = world.start.mock.calls[0][0];
		expect(labels.closePage).toBe('Close this page');
		expect(labels.pageName({ uid: 'timeline', kind: 'timeline', tl: 'local' })).toBe('Timeline (Local)');
		expect(labels.pageName({ uid: 'fire', kind: 'fire' })).toBe('Campfire');
	});

	test('英語の設定では、階の読み上げと知らせ・ロールが外れた知らせが英語になる', async () => {
		updateI18n(locales['en-US']);
		mocks.me = { ...ME, policies: { canUseHatabonfireUpperFloor: true } };
		const world = mount();
		world.events.emit('rideStarted', { to: 2, boot: false });
		await flush(40);
		expect(live().textContent).toBe('Moving to 2F Study');
		world.events.emit('floorFailed', { floor: 2, from: 1 });
		await flush(40);
		expect(live().textContent).toBe('Couldn\'t go up to 2F. Please try again');
		world.events.emit('rideEnded', {});
		world.events.emit('floorArrived', { floor: 1, quiet: false });
		await flush(40);
		expect(live().textContent).toBe('Arrived at 1F Lounge');
		const ch = stream.channels.find(c => c.channel === 'hataUiVPresence');
		ch?.emit('floorRevoked');
		await flush(40);
		expect(live().textContent).toBe('Your role was removed, so you\'re going back to the 1F Lounge');
	});

	test('ロールが外れたら、知らせと同じ文を読み上げる（続く扉の始まりとつなげる）', async () => {
		mocks.me = { ...ME, policies: { canUseHatabonfireUpperFloor: true } };
		mount();
		const ch = stream.channels.find(c => c.channel === 'hataUiVPresence')!;
		ch.emit('floorRevoked');
		await flush(40);
		expect(live().textContent).toBe('ロールが外れたため、1F ラウンジに戻ります');
	});

	test('ride.slowNote で「読み込んでいます…」の札が出て、--lintel-y が lintelY の px になる', async () => {
		const world = mount();
		const note = host.querySelector<HTMLElement>('#elevator-note')!;
		expect(note.classList.contains('on')).toBe(false);
		rideFrame(world, { busy: true, slowNote: true, lintelY: 96.4 });
		await nextTick();
		expect(note.classList.contains('on')).toBe(true);
		expect(note.style.getPropertyValue('--lintel-y')).toBe('96px');
		await flush(40);
		expect(live().textContent).toBe('読み込んでいます…');
		rideFrame(world, { busy: false, slowNote: false });
		await nextTick();
		expect(note.classList.contains('on')).toBe(false);
	});

	test('動きを減らす設定の幕は ride.veil の濃さで出る（0 で隠す）', async () => {
		const world = mount();
		const veil = host.querySelector<HTMLElement>('#floor-veil')!;
		expect(veil.hidden).toBe(true);
		rideFrame(world, { veil: 0.4 });
		await nextTick();
		expect(veil.hidden).toBe(false);
		expect(veil.style.opacity).toBe('0.34');
		rideFrame(world, { veil: 0 });
		await nextTick();
		expect(veil.hidden).toBe(true);
	});

	test('着いたら html.floor-2 を付け外しし、prefs.floor が違うときだけ保存する（最後にいた階）', async () => {
		const world = mount();
		const set = vi.spyOn(vStorage, 'setItem');
		const writes = () => set.mock.calls.filter(([k]) => k === 'campfire-mock:prefs').length;
		try {
			expect(html().classList.contains('floor-2')).toBe(false);
			world.events.emit('floorArrived', { floor: 2, quiet: false });
			await nextTick();
			expect(html().classList.contains('floor-2')).toBe(true);
			expect(savedFloor()).toBe(2);
			const n = writes();
			expect(n).toBe(1);
			world.events.emit('floorArrived', { floor: 2, quiet: false });
			expect(writes()).toBe(n);
			world.events.emit('floorArrived', { floor: 1, quiet: false });
			await nextTick();
			expect(html().classList.contains('floor-2')).toBe(false);
			expect(savedFloor()).toBe(1);
			expect(writes()).toBe(n + 1);
		} finally {
			set.mockRestore();
		}
	});

	test('2F で始める起動の知らせ（quiet）でも html.floor-2 が付く。読み上げず、同じ階なので保存し直さない', async () => {
		mocks.me = { ...ME, policies: { canUseHatabonfireUpperFloor: true } };
		window.localStorage.setItem('hataUiV:campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, floor: 2 }));
		const world = mount();
		const set = vi.spyOn(vStorage, 'setItem');
		try {
			world.events.emit('floorArrived', { floor: 2, quiet: true });
			await flush(100);
			expect(html().classList.contains('floor-2')).toBe(true);
			expect(live().textContent).toBe('');
			expect(set.mock.calls.filter(([k]) => k === 'campfire-mock:prefs')).toHaveLength(0);
		} finally {
			set.mockRestore();
		}
	});

	test('外れたら、html の in-elevator・floor-2 と inert を片付ける', async () => {
		const world = mount();
		world.events.emit('floorArrived', { floor: 2, quiet: false });
		world.events.emit('rideStarted', { to: 1, boot: false });
		await nextTick();
		const chrome = window.document.getElementById('v-chrome')!;
		unmount();
		expect(html().classList.contains('in-elevator')).toBe(false);
		expect(html().classList.contains('floor-2')).toBe(false);
		expect(chrome.hasAttribute('inert')).toBe(false);
	});

	test('起動中は、扉の札と薄い幕も隠す（html[data-v-ui].booting の規則）', () => {
		const source = readFileSync(resolve(process.cwd(), 'src/ui/virtual.vue'), 'utf8');
		const rule = source.match(/html\[data-v-ui\]\.booting :is\(([^)]*)\) \{\s*opacity: 0 !important;\s*pointer-events: none !important;\s*\}/);
		expect(rule).not.toBeNull();
		const ids = rule![1].split(',').map(x => x.trim());
		expect(ids).toContain('#elevator-note');
		expect(ids).toContain('#floor-veil');
	});

	test('扉の間のモックの規則：景色に貼り付いた層は扉の奥に隠れ、2F では投稿のカプセルを立てない', () => {
		const source = readFileSync(resolve(process.cwd(), 'src/ui/virtual.vue'), 'utf8');
		expect(source).toContain('html.in-elevator :is(#v-css3d, #v-capsules, #v-people, #v-cards)');
		expect(source).toContain('html.in-elevator #v-chrome > :is(.page-dots, .post-btn, .swipe-tip, .temp-ctrl)');
		expect(source).toContain('html.floor-2 #v-capsules { display: none; }');
	});
});

describe('下の入力バー（VInputBar と投稿欄のつなぎ）', () => {
	const people = () => host.querySelector<HTMLElement>('#v-people');
	const postForm = () => mocks.postForms.at(-1)!;
	const fireFrame = (world: FakeWorld, onFire: number) => world.events.emit('frame', { dt: 16, floor: 1, onFire, dim: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 } } as VFrame);
	const note = (id: string, o: Record<string, unknown> = {}) => ({ id, userId: 'me', user: user('me'), text: `text of ${id}`, cw: null, replyId: null, renoteId: null, ...o }) as unknown as Misskey.entities.Note;

	test('人の層（#v-people）は投稿のカプセルの層と右上・左上の層のあいだにあり、中に 1 行の入力バーと本物の投稿欄がある', () => {
		mount();
		const ids = [...host.firstElementChild!.children].map(e => e.id).filter(id => ['v-capsules', 'v-people', 'v-chrome'].includes(id));
		expect(ids).toEqual(['v-capsules', 'v-people', 'v-chrome']);
		expect(people()!.querySelector('.chat.collapsed [data-htk-weather-postform]')).not.toBeNull();
		expect(mocks.postForms).toHaveLength(1);
	});

	test('起動中は人の層も隠す（html[data-v-ui].booting の規則に #v-people）', () => {
		const source = readFileSync(resolve(process.cwd(), 'src/ui/virtual.vue'), 'utf8');
		const rule = source.match(/html\[data-v-ui\]\.booting :is\(([^)]*)\) \{\s*opacity: 0 !important;\s*pointer-events: none !important;\s*\}/);
		expect(rule).not.toBeNull();
		expect(rule![1].split(',').map(x => x.trim())).toContain('#v-people');
	});

	test('焚き火のページで openComposer({ reply }) を呼ぶと、入力バーを返信で広げる。ほかのページでは入力バーは広げない（浮かぶ投稿欄）', async () => {
		const world = mount();
		const actions = mocks.injected!.actions as VActions;
		const bar = mocks.postForms[0];
		fireFrame(world, 0.2);
		actions.openComposer({ reply: note('r0') });
		await nextTick();
		expect(bar.props.reply).toBeNull();
		expect(people()!.querySelector('.chat')!.classList.contains('collapsed')).toBe(true);
		host.querySelector<HTMLElement>('#v-menus .pf-back')!.click();

		fireFrame(world, 1);
		const r = note('r1');
		actions.openComposer({ reply: r });
		await nextTick();
		await nextTick();
		expect(postForm().props.reply).toBe(r);
		expect(people()!.querySelector('.chat')!.classList.contains('collapsed')).toBe(false);
	});

	test('送ったら、返信でない 1F の自分の投稿は自分のカプセル（mine）にして上げ、「ノートしました」と知らせる', async () => {
		const world = mount();
		postForm().emit('posted', note('n1', { text: 'こんばんは' }));
		await nextTick();
		expect(world.emitCapsule).toHaveBeenCalledExactlyOnceWith({ id: 'n1', text: 'こんばんは', mine: true, greeting: null });
		await nextTick();
		expect(host.querySelector('#v-toast .toast')!.textContent).toBe('ノートしました');
	});

	test('送った自分の投稿もカプセルの控えに入る：景色が出した自分のカプセルは .own の札で、名前は「あなた」', async () => {
		const world = mount();
		postForm().emit('posted', note('n1', { text: 'こんばんは' }));
		await nextTick();
		world.events.emit('capsulesChanged', { capsules: [{ id: 'n1', text: 'こんばんは', mine: true }], openId: null });
		await nextTick();
		const cap = host.querySelector<HTMLElement>('#v-capsules > .cap.own[data-capsule-id="n1"]')!;
		expect(cap).not.toBeNull();
		expect(cap.getAttribute('aria-label')).toBe('あなた：こんばんは');
		// 控えに本物の投稿があるので、マウスで乗せれば広げられる札になる
		expect(cap.querySelector('.cap-main')!.getAttribute('aria-expanded')).toBe('false');
	});

	test('返信を送ると、知らせは UI V の「{name} さんに返信しました」の 1 つだけ（本物の投稿欄の標準の知らせは止める）。カプセルは上げない', async () => {
		const world = mount();
		const actions = mocks.injected!.actions as VActions;
		fireFrame(world, 1);
		const r = note('r1', { user: user('alice', { name: 'Alice' }) });
		actions.openComposer({ reply: r });
		await nextTick();
		await nextTick();
		expect(postForm().props.reply).toBe(r);
		expect(postForm().props.suppressPostedToast).toBe(true);
		postForm().emit('posted', note('n1', { replyId: 'r1' }));
		await nextTick();
		await nextTick();
		const toasts = [...host.querySelectorAll<HTMLElement>('#v-toast .toast')];
		expect(toasts.map(t => t.textContent)).toEqual(['Alice さんに返信しました']);
		expect(world.emitCapsule).not.toHaveBeenCalled();
	});

	test('別のアカウントで送った投稿（userId が自分と違う）は自分のカプセルにしない', async () => {
		const world = mount();
		postForm().emit('posted', note('n1', { userId: 'other', user: user('other') }));
		await nextTick();
		await nextTick();
		expect(world.emitCapsule).not.toHaveBeenCalled();
		expect(host.querySelector('#v-toast .toast')!.textContent).toBe('ノートしました');
	});

	test('ログインしていなければ入力バーを出さない', () => {
		mocks.me = null;
		mount();
		expect(people()).toBeNull();
		expect(mocks.postForms).toHaveLength(0);
	});
});

describe('ほかのページの浮かぶ投稿欄と右下の ＋（VPostForm・VChrome の ＋ と投稿欄のつなぎ）', () => {
	const menus = () => host.querySelector<HTMLElement>('#v-menus');
	const plusBtn = () => host.querySelector<HTMLButtonElement>('#v-chrome > button.post-btn');
	const floating = () => menus()!.querySelector<HTMLElement>(':scope > .post-form:not(.closing)');
	const postForm = () => mocks.postForms.at(-1)!;
	const fireFrame = (world: FakeWorld, onFire: number) => world.events.emit('frame', { dt: 16, floor: 1, onFire, dim: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 } } as VFrame);
	const note = (id: string, o: Record<string, unknown> = {}) => ({ id, userId: 'me', user: user('me'), text: `text of ${id}`, cw: null, replyId: null, renoteId: null, ...o }) as unknown as Misskey.entities.Note;
	const source = () => readFileSync(resolve(process.cwd(), 'src/ui/virtual.vue'), 'utf8');

	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	test('手前の板の層（#v-menus）はカードの層と知らせの層のあいだ（モックの #cards・#menus・#toast）。起動中は隠す', () => {
		mount();
		const ids = [...host.firstElementChild!.children].map(e => e.id).filter(id => ['v-cards', 'v-menus', 'v-toast'].includes(id));
		expect(ids).toEqual(['v-cards', 'v-menus', 'v-toast']);
		const booting = source().match(/html\[data-v-ui\]\.booting :is\(([^)]*)\) \{\s*opacity: 0 !important;\s*pointer-events: none !important;\s*\}/);
		expect(booting![1].split(',').map(x => x.trim())).toContain('#v-menus');
	});

	test('右下の ＋（記録する）は #v-chrome の直下。焚き火のページでは on-fire で隠し、ほかのページで押すと追加メニュー、「ノートを書く」で浮かぶ投稿欄が出る', async () => {
		const world = mount();
		await nextTick();
		const plus = plusBtn()!;
		expect(plus.getAttribute('aria-label')).toBe('記録する');
		fireFrame(world, 1);
		expect(plus.classList.contains('on-fire')).toBe(true);
		fireFrame(world, 0.2);
		expect(plus.classList.contains('on-fire')).toBe(false);
		expect(floating()).toBeNull();
		plus.click();
		await nextTick();
		expect(floating()).toBeNull();
		expect(plus.getAttribute('aria-expanded')).toBe('true');
		host.querySelector<HTMLButtonElement>('#v-chrome > .add-sheet button.add-row[data-add="note"]')!.click();
		await nextTick();
		expect(plus.getAttribute('aria-expanded')).toBe('false');
		expect(floating()).not.toBeNull();
		expect(floating()!.getAttribute('aria-label')).toBe('ノートを書く');
		// 入力バーの本物の投稿欄と、浮かぶ投稿欄の本物の投稿欄（同じ下書きの相手なので、入力バーの本物の投稿欄は作り直す）
		expect(mocks.postForms).toHaveLength(3);
		expect(postForm().props.reply).toBeNull();
		expect(postForm().props.suppressPostedToast).toBe(true);
		// 入力バーは広げない
		expect(host.querySelector('#v-people .chat')!.classList.contains('collapsed')).toBe(true);
	});

	test('ほかのページで openComposer({ reply }) を呼ぶと、「返信を書く」の浮かぶ投稿欄に返信の相手を渡す', async () => {
		const world = mount();
		const actions = mocks.injected!.actions as VActions;
		fireFrame(world, 0);
		const r = note('r1', { user: user('alice', { name: 'Alice' }) });
		actions.openComposer({ reply: r });
		await nextTick();
		expect(floating()!.getAttribute('aria-label')).toBe('返信を書く');
		expect(postForm().props.reply).toStrictEqual(r);
	});

	test('UI V を出している間は、本物の os.post の返信・引用をガラスの投稿欄で開き、標準のダイアログは作らない。受けられない頼みは標準へ流し、外したら登録を消す（C-I2）', async () => {
		const world = mount();
		expect(mocks.interceptors).toHaveLength(1);
		const dialogs = () => mocks.popup.mock.calls.filter(c => c[0] === 'MkPostFormDialog');
		fireFrame(world, 0);
		const r = note('r1', { user: user('alice', { name: 'Alice' }) });
		// 本物の MkNote の返信（channel は、チャンネルの投稿でなければ undefined）
		post({ reply: r, channel: undefined });
		await nextTick();
		expect(floating()!.getAttribute('aria-label')).toBe('返信を書く');
		expect(postForm().props.reply).toStrictEqual(r);
		expect(dialogs()).toHaveLength(0);
		// 焚き火のページの引用は、入力バーに
		host.querySelector<HTMLElement>('#v-menus .pf-back')?.click();
		await vi.advanceTimersByTimeAsync(1000);
		fireFrame(world, 1);
		const q = note('q1');
		post({ renote: q });
		await nextTick();
		await nextTick();
		expect(postForm().props.renote).toBe(q);
		expect(host.querySelector('#v-people .chat')!.classList.contains('collapsed')).toBe(false);
		expect(dialogs()).toHaveLength(0);
		// ガラスの投稿欄で受けられない頼みは、標準のダイアログへ
		const channel = { id: 'c1', name: 'ch', color: '#fff', isSensitive: false, allowRenoteToExternal: true, userId: null };
		post({ reply: r, channel });
		post({ initialNote: r, updateMode: true });
		post({ renote: q, initialText: 'x' });
		post({ initialVisibility: 'home' });
		post({});
		expect(dialogs()).toHaveLength(5);
		unmount();
		expect(mocks.interceptors).toHaveLength(0);
	});

	test('ログインしていないときは、返信の頼みも標準へ流す（C-I2）', () => {
		mocks.me = null;
		mount();
		post({ reply: note('r1') });
		expect(mocks.popup.mock.calls.filter(c => c[0] === 'MkPostFormDialog')).toHaveLength(1);
	});

	test('浮かぶ投稿欄から送ると、入力バーと同じ糸：1F の自分の投稿は mine のカプセルにして「ノートしました」。返信は「{name} さんに返信しました」だけ', async () => {
		const world = mount();
		const actions = mocks.injected!.actions as VActions;
		fireFrame(world, 0);
		actions.openComposer();
		await nextTick();
		postForm().emit('posted', note('n1', { text: 'こんばんは' }));
		await nextTick();
		expect(world.emitCapsule).toHaveBeenCalledExactlyOnceWith({ id: 'n1', text: 'こんばんは', mine: true, greeting: null });
		await nextTick();
		expect(host.querySelector('#v-toast .toast')!.textContent).toBe('ノートしました');
		expect(menus()!.querySelector(':scope > .post-form')!.classList.contains('closing')).toBe(true);

		const r = note('r1', { user: user('alice', { name: 'Alice' }) });
		actions.openComposer({ reply: r });
		await nextTick();
		postForm().emit('posted', note('n2', { replyId: 'r1' }));
		await nextTick();
		await nextTick();
		expect(world.emitCapsule).toHaveBeenCalledOnce();
		expect([...host.querySelectorAll<HTMLElement>('#v-toast .toast')].map(t => t.textContent)).toContain('Alice さんに返信しました');
	});

	test('ページを移ると閉じ、外れたら入力バーの本物の投稿欄が同じ下書きを読み直す（作り直す）', async () => {
		const world = mount();
		const actions = mocks.injected!.actions as VActions;
		fireFrame(world, 0);
		actions.openComposer();
		await nextTick();
		expect(mocks.postForms).toHaveLength(3);
		world.events.emit('pageLeave', { uid: 'p1' });
		await nextTick();
		expect(floating()).toBeNull();
		await vi.advanceTimersByTimeAsync(260);
		await nextTick();
		expect(menus()!.querySelector('.post-form')).toBeNull();
		// 入力バーの本物の投稿欄が作り直された（下書きを読み直す）
		expect(mocks.postForms).toHaveLength(4);
		expect(mocks.postForms[3].attrs.restoreDraft).toBe(true);
		expect(host.querySelector('#v-people [data-htk-weather-postform]')).not.toBeNull();
	});

	test('浮かぶ投稿欄を出している間、入力バーの本物の投稿欄は下書きを戻さずに作り直す（送っている途中の字を入力バーから 2 回送れないように）。浮かぶ投稿欄は下書きを戻す', async () => {
		const world = mount();
		const actions = mocks.injected!.actions as VActions;
		fireFrame(world, 0);
		expect(mocks.postForms).toHaveLength(1);
		expect(mocks.postForms[0].attrs.restoreDraft).toBe(true);
		actions.openComposer();
		await nextTick();
		const made = mocks.postForms.slice(1);
		expect(made).toHaveLength(2);
		const barForm = made.find(f => f.attrs.restoreDraft === false);
		const floatingForm = made.find(f => f.attrs.restoreDraft === true);
		expect(barForm).toBeDefined();
		expect(floatingForm).toBeDefined();
		// 返信の浮かぶ投稿欄なら、入力バー（ふつうのノート）は作り直さない
		world.events.emit('pageLeave', { uid: 'p1' });
		await vi.advanceTimersByTimeAsync(260);
		await nextTick();
		const count = mocks.postForms.length;
		actions.openComposer({ reply: note('r1') });
		await nextTick();
		expect(mocks.postForms).toHaveLength(count + 1);
		expect(postForm().props.reply).not.toBeNull();
	});

	test('ログインしていなければ、＋ も浮かぶ投稿欄も出さない', async () => {
		mocks.me = null;
		const world = mount();
		await nextTick();
		expect(plusBtn()).toBeNull();
		fireFrame(world, 0);
		(must(mocks.injected).actions as VActions).openComposer();
		await nextTick();
		expect(menus()!.children).toHaveLength(0);
		expect(mocks.postForms).toHaveLength(0);
	});
});

describe('⋯ の設定の板（VMenu と、保存・景色・人の集まりのつなぎ）', () => {
	/** logic/quality.js の qualityFor（JS なので型が緩い）を、画質の今の形として扱う */
	const qf = (saved: Parameters<typeof qualityFor>[0], recommended: string) => qualityFor(saved, recommended) as VQualityState;
	const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
	const menuBtn = () => chrome().querySelector<HTMLButtonElement>('button.menu-btn')!;
	const body = () => chrome().querySelector<HTMLElement>('.ns-rows > .mn-body')!;
	const band = (label: string) => body().querySelector<HTMLElement>(`.mn-band[aria-label="${label}"]`)!;
	const pick = (label: string, text: string) => [...band(label).querySelectorAll('button')].find(b => b.textContent === text)!.click();
	const keyed = (key: string) => body().querySelector<HTMLInputElement>(`[data-key="${key}"]`)!;
	const flip = (key: string, on: boolean) => {
		const input = keyed(key);
		input.checked = on;
		input.dispatchEvent(new Event('change', { bubbles: true }));
	};
	const saved = () => window.localStorage.getItem('hataUiV:campfire-mock:prefs');
	const said = () => chrome().querySelector<HTMLElement>('.ni-say')!.textContent;
	const joins = () => presenceChannel().sent.filter(([t]) => t === 'join').map(([, b]) => b as { floor: number; hidden: boolean });

	async function openMenu() {
		menuBtn().click();
		await nextTick();
		await nextTick();
	}

	test('⋯ を押すと設定の板が開き、もう一度押すと閉じる（板の中身は VMenu）', async () => {
		mount();
		await openMenu();
		expect(chrome().querySelector('.ni-sheet')!.getAttribute('aria-label')).toBe('メニュー');
		expect(body()).not.toBeNull();
		expect(menuBtn().getAttribute('aria-expanded')).toBe('true');
		// 景色が画質を知らせるまでは、画質の節は出さない
		expect([...body().querySelectorAll('h3')].map(h => h.textContent)).toEqual(['ページ', '時間', '天気', '過ごし方', '音']);
		menuBtn().click();
		await nextTick();
		await nextTick();
		expect(menuBtn().getAttribute('aria-expanded')).toBe('false');
	});

	test('屋上の読み込みに失敗しても、元の階と投稿設定が残り、次の移動で屋上にも引き継ぐ', async () => {
		const world = mount();
		await openMenu();
		pick('焚き火から湧く投稿', 'ソーシャル');
		await nextTick();
		menuBtn().click();
		await nextTick();
		world.events.emit('rideStarted', { to: 3, boot: false });
		world.events.emit('floorFailed', { floor: 3, from: 1 });
		world.events.emit('rideEnded', {});
		await nextTick();
		expect(loadPrefs(vStorage)).toMatchObject({ floor: 1, capsuleTimeline: 'social' });
		expect(host.querySelector('#elevator-panel .ev-locked span')?.textContent).toBe(failText(1, 3));
		world.events.emit('rideStarted', { to: 3, boot: false });
		world.events.emit('floorArrived', { floor: 3, quiet: false });
		world.events.emit('rideEnded', {});
		await nextTick();
		await openMenu();
		expect(band('水面から浮かぶ投稿').querySelector('[aria-pressed="true"]')?.textContent).toBe('ソーシャル');
		expect(loadPrefs(vStorage)).toMatchObject({ floor: 3, capsuleTimeline: 'social' });
	});

	test('時間と天気を選ぶと、端末に覚えて、景色に setPrefs で渡す（時間の字は景色の timeMoving）', async () => {
		const world = mount();
		await openMenu();
		pick('時間', '止める');
		await nextTick();
		expect(world.setPrefs).toHaveBeenLastCalledWith(expect.objectContaining({ time: { mode: 'fixed', hour: 21 } }));
		expect(loadPrefs(vStorage).time).toEqual({ mode: 'fixed', hour: 21 });
		const slider = keyed('止める時刻');
		slider.value = '6.5';
		slider.dispatchEvent(new Event('input', { bubbles: true }));
		expect(world.setPrefs).toHaveBeenLastCalledWith(expect.objectContaining({ time: { mode: 'fixed', hour: 6.5 } }));
		expect(loadPrefs(vStorage).time).toEqual({ mode: 'fixed', hour: 6.5 });
		pick('天気', '雪');
		expect(world.setPrefs).toHaveBeenLastCalledWith(expect.objectContaining({ weather: 'snow' }));
		expect(loadPrefs(vStorage).weather).toBe('snow');
		// 空が移っている間
		const frameOf = (timeMoving: boolean): VFrame => ({ dt: 16, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
		world.events.emit('frame', frameOf(true));
		await nextTick();
		expect(body().querySelector('p.mn-note.moving')!.textContent).toBe('時刻の移動中');
		world.events.emit('frame', frameOf(false));
		await nextTick();
		expect(body().querySelector('p.mn-note.moving')).toBeNull();
	});

	test('ハタキュを切ると景色の setPrefs（hatakyu: false）と保存。マスコットの椅子（setMascot）は触らない', async () => {
		const world = mount();
		await vi.waitFor(() => expect(world.setMascot).toHaveBeenCalled());
		world.setMascot.mockClear();
		await openMenu();
		expect(keyed('ハタキュを火のそばに置く').checked).toBe(true);
		flip('ハタキュを火のそばに置く', false);
		await nextTick();
		expect(world.setPrefs).toHaveBeenLastCalledWith(expect.objectContaining({ hatakyu: false }));
		expect(loadPrefs(vStorage).hatakyu).toBe(false);
		expect(keyed('ハタキュを火のそばに置く').checked).toBe(false);
		flip('ハタキュを火のそばに置く', true);
		expect(world.setPrefs).toHaveBeenLastCalledWith(expect.objectContaining({ hatakyu: true }));
		expect(loadPrefs(vStorage).hatakyu).toBe(true);
		expect(world.setMascot).not.toHaveBeenCalled();
	});

	test('木の飾りは setPrefs と保存。通知を空間に浮かべるは保存だけ（浮かべる中身は Task 20）', async () => {
		const world = mount();
		await openMenu();
		pick('木の飾り', '飾らない');
		expect(world.setPrefs).toHaveBeenLastCalledWith(expect.objectContaining({ olive: 'off' }));
		expect(loadPrefs(vStorage).olive).toBe('off');
		world.setPrefs.mockClear();
		flip('通知を空間に浮かべる', false);
		expect(loadPrefs(vStorage).floating).toBe(false);
		expect(world.setPrefs).not.toHaveBeenCalled();
	});

	test('姿を見せずに過ごすは hideOnlineStatus から始まり、変えると入り直す（保存しない）。知らせも出す', async () => {
		mocks.me = { ...ME, hideOnlineStatus: true };
		mount();
		window.dispatchEvent(new Event('resize'));
		await openMenu();
		expect(keyed('姿を見せずに過ごす').checked).toBe(true);
		const before = saved();
		flip('姿を見せずに過ごす', false);
		await nextTick();
		expect(joins().at(-1)).toEqual({ floor: 1, hidden: false });
		expect(said()).toBe('姿を見せて過ごします');
		flip('姿を見せずに過ごす', true);
		await nextTick();
		expect(joins().at(-1)).toEqual({ floor: 1, hidden: true });
		expect(said()).toBe('姿を見せずに過ごします（手を振るは使えません）');
		// 端末の覚えは変えない
		expect(saved()).toBe(before);
		expect(JSON.stringify(loadPrefs(vStorage))).not.toContain('hidden');
	});

	test('焚き火から湧く投稿を選ぶと、景色の setCapsuleTimeline と保存', async () => {
		const world = mount();
		await openMenu();
		expect([...band('焚き火から湧く投稿').querySelectorAll('button[aria-pressed="true"]')].map(b => b.textContent)).toEqual(['ローカル']);
		pick('焚き火から湧く投稿', 'ソーシャル');
		await nextTick();
		expect(world.setCapsuleTimeline).toHaveBeenLastCalledWith('social');
		expect(loadPrefs(vStorage).capsuleTimeline).toBe('social');
		expect([...band('焚き火から湧く投稿').querySelectorAll('button[aria-pressed="true"]')].map(b => b.textContent)).toEqual(['ソーシャル']);
		// 同じものを選び直しても、景色の切り替えはやり直さない
		world.setCapsuleTimeline.mockClear();
		pick('焚き火から湧く投稿', 'ソーシャル');
		await nextTick();
		expect(world.setCapsuleTimeline).not.toHaveBeenCalled();
	});

	test('音を出す・音量は、右上の音のボタンと同じ口（onSound）。音量は覚えて景色の音へ', async () => {
		const world = mount();
		await openMenu();
		const soundBtn = () => chrome().querySelector<HTMLButtonElement>('button.sound-btn')!;
		flip('音を出す', false);
		await nextTick();
		expect(world.setSound).toHaveBeenLastCalledWith(false, DEFAULT_PREFS.volume);
		expect(loadPrefs(vStorage).sound).toBe(false);
		expect(soundBtn().getAttribute('aria-pressed')).toBe('false');
		const vol = keyed('音量');
		vol.value = '0.25';
		vol.dispatchEvent(new Event('input', { bubbles: true }));
		expect(world.setSound).toHaveBeenLastCalledWith(false, 0.25);
		expect(loadPrefs(vStorage).volume).toBe(0.25);
		// 右上の音のボタンで入れると、板の中の入り切りも合う
		soundBtn().click();
		await nextTick();
		expect(keyed('音を出す').checked).toBe(true);
	});

	test('画質は、景色が知らせた今の画質を出し、選ぶと setQuality（推奨は null・細かい項目は customize）', async () => {
		const world = mount();
		const medium = qf(null, 'medium');
		world.events.emit('qualityChanged', { state: medium });
		await openMenu();
		expect([...band('画質の段階').querySelectorAll('button[aria-pressed="true"]')].map(b => b.textContent)).toEqual(['推奨']);
		pick('画質の段階', '低');
		expect(world.setQuality).toHaveBeenLastCalledWith({ tier: 'low', custom: null });
		pick('画質の段階', '推奨');
		expect(world.setQuality).toHaveBeenLastCalledWith(null);
		body().querySelector<HTMLButtonElement>('[data-key="details"]')!.click();
		await nextTick();
		flip('光のにじみ', !medium.q.bloom);
		expect(world.setQuality).toHaveBeenLastCalledWith(customize(medium, 'bloom', !medium.q.bloom));
		// 景色が替えた画質（低スペックの自動など）に追いつく
		const high = qf({ tier: 'high', custom: null }, 'medium');
		world.events.emit('qualityChanged', { state: high });
		await nextTick();
		expect([...band('画質の段階').querySelectorAll('button[aria-pressed="true"]')].map(b => b.textContent)).toEqual(['高']);
		body().querySelector<HTMLButtonElement>('[data-key="reset"]')!.click();
		expect(world.setQuality).toHaveBeenLastCalledWith(null);
	});

	test('ガラスのぼかしを切った画質（低など）では html に no-blur を付け、戻すと外す。閉じたら残さない（2026-12-10）', async () => {
		const world = mount();
		const html = window.document.documentElement;
		world.events.emit('qualityChanged', { state: qf(null, 'low') });
		await nextTick();
		expect(html.classList.contains('no-blur')).toBe(true);
		world.events.emit('qualityChanged', { state: qf(null, 'medium') });
		await nextTick();
		expect(html.classList.contains('no-blur')).toBe(false);
		// 中でも、細かい項目でぼかしだけ切ったら付ける
		const medium = qf(null, 'medium');
		world.events.emit('qualityChanged', { state: { ...medium, q: { ...medium.q, glassBlur: false } } });
		expect(html.classList.contains('no-blur')).toBe(true);
		unmount();
		expect(html.classList.contains('no-blur')).toBe(false);
	});

	test('ページを並べるは、メニューを閉じる', async () => {
		mount();
		await openMenu();
		body().querySelector<HTMLButtonElement>('[data-key="arrange"]')!.click();
		await nextTick();
		await nextTick();
		expect(menuBtn().getAttribute('aria-expanded')).toBe('false');
	});
});

describe('ページを並べる画面（VRingEditor と data/ring-edit.ts のつなぎ）', () => {
	const RING: VRingEntry[] = [{ uid: 'fire', kind: 'fire' }, { uid: 'cal', kind: 'cal' }, { uid: 'timeline', kind: 'timeline', tl: 'local' }];
	/** カレンダーのページから開いた臨時のページ */
	const tmp: VRingEntry = { uid: 'tmp-1', kind: 'app', temp: true, app: '/@alice', name: '@alice', from: 'cal' };
	const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
	const menuBtn = () => chrome().querySelector<HTMLButtonElement>('button.menu-btn')!;
	const dots = () => [...host.querySelectorAll<HTMLButtonElement>('nav[aria-label="ページ"] > button')];
	/** 開いている並べる画面（消えている途中は数えない） */
	const editor = () => host.querySelector<HTMLElement>('#v-menus > .ring-ed:not(.closing)');
	const slotBtn = (uid: string, sel: string) => editor()!.querySelector<HTMLButtonElement>(`.re-rows > [data-uid="${uid}"] ${sel}`)!;
	const headBtn = (cls: string) => editor()!.querySelector<HTMLButtonElement>(`.re-head .${cls}`)!;
	const pressEsc = () => window.document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
	const flush = async () => { for (let i = 0; i < 3; i++) await nextTick(); };

	/** ⋯ のメニューの「ページを並べる」 */
	async function arrange() {
		menuBtn().click();
		await flush();
		chrome().querySelector<HTMLButtonElement>('.ns-rows > .mn-body [data-key="arrange"]')!.click();
		await flush();
	}

	afterEach(() => {
		vi.useRealTimers();
		window.history.replaceState(null, '', '/');
	});

	test('点の長押しで #v-menus の中に開き（開いていたメニューは閉じる）、Esc の積み重ねに入る。開いている間の頼みは開き直さない。× で閉じると長押しした点へフォーカスを返す', async () => {
		vi.useFakeTimers();
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		await flush();
		// Vue は取り付けた時刻より前のイベントを捨てるので、偽の時計を進めておく
		vi.advanceTimersByTime(50);
		menuBtn().click();
		await flush();
		expect(menuBtn().getAttribute('aria-expanded')).toBe('true');
		dots()[0].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
		vi.advanceTimersByTime(500);
		await flush();
		const panel = editor()!;
		expect(panel).not.toBeNull();
		expect(host.querySelector('#v-menus > .ring-ed-scrim')).not.toBeNull();
		expect(menuBtn().getAttribute('aria-expanded')).toBe('false');
		expect(escStack.size).toBe(1);
		// 臨時のページを除いた輪
		expect([...panel.querySelectorAll<HTMLElement>('.re-rows > [data-uid]')].map(slot => slot.dataset.uid)).toEqual(['fire', 'cal', 'timeline']);
		dots()[2].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
		vi.advanceTimersByTime(500);
		await flush();
		expect(editor()).toBe(panel);
		expect(escStack.size).toBe(1);
		vi.advanceTimersByTime(50);
		headBtn('re-cancel').click();
		await flush();
		expect(editor()).toBeNull();
		expect(escStack.size).toBe(0);
		expect(window.document.activeElement).toBe(dots()[0]);
		vi.advanceTimersByTime(220);
		await flush();
		expect(host.querySelector('#v-menus > .ring-ed')).toBeNull();
		expect(world.setRing).not.toHaveBeenCalled();
	});

	test('メニューの「ページを並べる」で開き、✓ で閉じると ⋯ へフォーカスを返す。変えていなければ書かない', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		await arrange();
		expect(editor()).not.toBeNull();
		expect(menuBtn().getAttribute('aria-expanded')).toBe('false');
		headBtn('re-ok').click();
		await flush();
		expect(editor()).toBeNull();
		expect(escStack.size).toBe(0);
		expect(window.document.activeElement).toBe(menuBtn());
		expect(world.setRing).not.toHaveBeenCalled();
		expect(loadPrefs(vStorage).pages).toBeNull();
	});

	test('✓ で景色の setRing と、その階の輪の保存。今のページを隠したら焚き火へ回り、臨時のページは戻す（開いた元がなければ最後へ）', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: [RING[0], RING[1], tmp, RING[2]], index: 1 });
		await arrange();
		slotBtn('cal', '[data-remove]').click();
		await flush();
		headBtn('re-ok').click();
		await flush();
		expect(world.setRing).toHaveBeenCalledExactlyOnceWith(1, [RING[0], RING[2], tmp]);
		expect(loadPrefs(vStorage).pages).toEqual([RING[0], RING[2]]);
		expect(loadPrefs(vStorage).pagesUpper).toBeNull();
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
		expect(editor()).toBeNull();
	});

	test('2F の輪は pagesUpper に覚える。今のページが残れば回らない', async () => {
		const world = mount();
		const upper: VRingEntry[] = [{ uid: 'study', kind: 'study' }, { uid: 'todo', kind: 'todo' }];
		world.events.emit('ringChanged', { floor: 2, ring: upper, index: 1 });
		await arrange();
		editor()!.querySelector<HTMLButtonElement>('.re-tray [data-add="hatady"]')!.click();
		await flush();
		headBtn('re-ok').click();
		await flush();
		const next = [...upper, { uid: 'hatady', kind: 'hatady' }];
		expect(world.setRing).toHaveBeenCalledExactlyOnceWith(2, next);
		expect(loadPrefs(vStorage).pagesUpper).toEqual(next);
		expect(loadPrefs(vStorage).pages).toBeNull();
		expect(world.goToPage).not.toHaveBeenCalled();
	});

	test('開いたまま扉が閉まり始めたら、決めずに閉じる（積み重ねから抜ける）。階に着いたときも同じ', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 0 });
		await arrange();
		slotBtn('cal', '[data-remove]').click();
		await flush();
		world.events.emit('rideStarted', { to: 2, boot: false });
		await flush();
		expect(editor()).toBeNull();
		expect(host.querySelector('#v-menus > .ring-ed.closing')).not.toBeNull();
		expect(escStack.size).toBe(0);
		world.events.emit('rideEnded', {});
		await arrange();
		expect(escStack.size).toBe(1);
		world.events.emit('floorArrived', { floor: 1, quiet: false });
		await flush();
		expect(editor()).toBeNull();
		expect(escStack.size).toBe(0);
		expect(world.setRing).not.toHaveBeenCalled();
	});

	test('Esc とブラウザの戻るは、決めずに閉じる（前の臨時のページは閉じない）', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: [...RING, tmp], index: 3 });
		world.events.emit('pageSettled', { uid: 'tmp-1' });
		await arrange();
		slotBtn('cal', '[data-remove]').click();
		await flush();
		pressEsc();
		await flush();
		expect(editor()).toBeNull();
		expect(escStack.size).toBe(0);
		expect(world.closeTemp).not.toHaveBeenCalled();
		await arrange();
		expect(editor()).not.toBeNull();
		window.history.back();
		await vi.waitFor(() => expect(editor()).toBeNull());
		expect(escStack.size).toBe(0);
		expect(world.setRing).not.toHaveBeenCalled();
		expect(world.closeTemp).not.toHaveBeenCalled();
	});

	test('閉じている途中の臨時のページ（Esc で閉じた・板の右上の × を押した）は、✓ で戻さない', async () => {
		const world = mount();
		const tmp2: VRingEntry = { uid: 'tmp-2', kind: 'app', temp: true, app: '/settings', name: 'Settings', from: 'fire' };
		world.events.emit('ringChanged', { floor: 1, ring: [RING[0], tmp2, RING[1], tmp, RING[2]], index: 3 });
		world.events.emit('pageSettled', { uid: 'tmp-1' });
		// Esc で前の臨時のページを閉じる（景色は消える動きのあとに輪から抜くので、輪にはまだある）
		pressEsc();
		expect(world.closeTemp).toHaveBeenCalledExactlyOnceWith('tmp-1');
		// tmp-2 の板の右上の ×（景色の板 .gpage の中に、中身の入れ物と × がある）
		const box = window.document.createElement('div');
		box.className = 'gpage';
		const content = window.document.createElement('div');
		const cross = window.document.createElement('button');
		cross.className = 'gp-close';
		box.append(content, cross);
		host.querySelector('#v-css3d')!.append(box);
		world.pageHost.mockImplementation((uid: string) => (uid === 'tmp-2' ? content : null));
		cross.click();
		await arrange();
		slotBtn('timeline', '[data-move="up"]').click();
		await flush();
		headBtn('re-ok').click();
		await flush();
		expect(world.setRing).toHaveBeenCalledExactlyOnceWith(1, [RING[0], RING[2], RING[1]]);
		// 今のページ（閉じている途中の tmp-1）は輪から外れるので、焚き火へ回る
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
	});
});

describe('浮かぶ通知（VNotifyIsland と useNotifyFeed・VActions のつなぎ）', () => {
	const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
	const cards = () => [...chrome().querySelectorAll<HTMLButtonElement>('.notify-float > button.nf-card')].filter(c => !c.classList.contains('leave'));
	const sender = { id: 'u1', username: 'akari', name: 'あかり', host: null, avatarUrl: null };
	let seq = 0;
	const notif = (o: Record<string, unknown>) => ({ id: `nf-${++seq}`, createdAt: '2026-12-07T00:00:00.000Z', ...o }) as unknown as Misskey.entities.Notification;
	const mention = () => notif({ type: 'mention', user: sender, userId: 'u1', note: { id: 'note-1', text: '今夜の焚き火、何時から？', user: sender, userId: 'u1', visibility: 'public' } });

	/** main チャンネルに通知が届く（本物のストリームと同じく、main を開いたどのつなぎにも届く） */
	async function arrive(n: Misskey.entities.Notification) {
		for (const main of stream.channels.filter(c => c.channel === 'main')) (main as unknown as EventEmitter).emit('notification', n);
		await nextTick();
		return n;
	}

	test('main チャンネルに届いた通知が右上の島に浮かぶ（題と本文は本物の通知の字）', async () => {
		mount();
		await arrive(mention());
		const [card] = cards();
		expect(card.querySelector('.nf-title')!.textContent).toBe('あかりからのメンション');
		expect(card.querySelector('.nf-body')!.textContent).toBe('今夜の焚き火、何時から？');
	});

	test('2F では浮かべない。鐘の数は本物の未読の数のまま', async () => {
		mocks.me = { ...ME, unreadNotificationsCount: 2 };
		const world = mount();
		world.events.emit('floorArrived', { floor: 2, quiet: true });
		await nextTick();
		await arrive(mention());
		expect(cards()).toHaveLength(0);
		expect(chrome().querySelector<HTMLElement>('button.bell .bell-badge')!.textContent).toBe('2');
		world.events.emit('floorArrived', { floor: 1, quiet: true });
		await nextTick();
		await arrive(mention());
		expect(cards()).toHaveLength(1);
	});

	test('⋯ の「通知を空間に浮かべる」を切っている間は浮かべない', async () => {
		mount();
		chrome().querySelector<HTMLButtonElement>('button.menu-btn')!.click();
		await nextTick();
		await nextTick();
		// 板（メニュー）が開いている間も浮かべない
		await arrive(mention());
		expect(cards()).toHaveLength(0);
		const toggle = chrome().querySelector<HTMLInputElement>('.ns-rows [data-key="通知を空間に浮かべる"]')!;
		toggle.checked = false;
		toggle.dispatchEvent(new Event('change', { bubbles: true }));
		chrome().querySelector<HTMLButtonElement>('button.menu-btn')!.click();
		await nextTick();
		await nextTick();
		await arrive(mention());
		expect(cards()).toHaveLength(0);
		chrome().querySelector<HTMLButtonElement>('button.menu-btn')!.click();
		await nextTick();
		await nextTick();
		const again = chrome().querySelector<HTMLInputElement>('.ns-rows [data-key="通知を空間に浮かべる"]')!;
		again.checked = true;
		again.dispatchEvent(new Event('change', { bubbles: true }));
		chrome().querySelector<HTMLButtonElement>('button.menu-btn')!.click();
		await nextTick();
		await nextTick();
		await arrive(mention());
		expect(cards()).toHaveLength(1);
	});

	test('札を押すと、その通知の target に応じた VActions を呼び、札が消える', async () => {
		const world = mount();
		const openNote = vi.fn();
		const openProfile = vi.fn();
		const openRoute = vi.fn();
		registerActions(mocks.injected!.actions as VActions, { openNote, openProfile, openRoute });
		world.events.emit('ringChanged', { floor: 1, ring: [{ uid: 'fire', kind: 'fire' }, { uid: 'todo', kind: 'todo' }], index: 0 });
		const press = async (n: Misskey.entities.Notification) => {
			await arrive(n);
			const card = cards().at(-1)!;
			card.click();
			await nextTick();
			expect(card.classList.contains('leave')).toBe(true);
		};
		// 投稿の通知 → 投稿のカード
		await press(mention());
		expect(openNote).toHaveBeenLastCalledWith('note-1');
		// フォロー → 人のカード
		await press(notif({ type: 'follow', user: sender, userId: 'u1' }));
		expect(openProfile).toHaveBeenLastCalledWith('u1');
		// Hatask（輪にある）→ 輪のそのページへ回る
		await press(notif({ type: 'app', header: 'Hatask', body: '期限です', icon: null, link: '/hatask?notice=todo' }));
		expect(world.goToPage).toHaveBeenLastCalledWith('todo');
		// Hatask（輪にない）→ 本物の Hatask の画面
		await press(notif({ type: 'app', header: 'Hatask', body: '予定です', icon: null, link: '/hatask?notice=calendar' }));
		expect(openRoute).toHaveBeenLastCalledWith('/hatask?notice=calendar');
		// ほか → 本物の画面の道筋
		await press(notif({ type: 'achievementEarned', achievement: 'notes1' }));
		expect(openRoute).toHaveBeenLastCalledWith('/my/achievements');
		expect(cards()).toHaveLength(0);
	});
});

describe('鐘の通知の一覧（VNotifySheet と useNotifyFeed・VActions のつなぎ）', () => {
	const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
	const bell = () => chrome().querySelector<HTMLButtonElement>('button.bell')!;
	const sheet = () => chrome().querySelector<HTMLElement>('.ni-sheet')!;
	const rows = () => [...sheet().querySelectorAll<HTMLButtonElement>('.ns-rows > .nl .nl-list > button.nl-row')];
	const cards = () => [...chrome().querySelectorAll<HTMLButtonElement>('.notify-float > button.nf-card')].filter(c => !c.classList.contains('leave'));
	const sender = { id: 'u1', username: 'akari', name: 'あかり', host: null, avatarUrl: null };
	let seq = 0;
	const notif = (o: Record<string, unknown>) => ({ id: `bl-${++seq}`, createdAt: '2026-12-07T00:00:00.000Z', ...o }) as unknown as Misskey.entities.Notification;
	const mention = () => notif({ type: 'mention', user: sender, userId: 'u1', note: { id: `note-${seq + 1}`, text: '今夜の焚き火、何時から？', user: sender, userId: 'u1', visibility: 'public' } });
	const frameOf = (dt: number) => ({ dt, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null }) as VFrame;
	/** i/notifications が返すもの */
	let served: Misskey.entities.Notification[] = [];

	async function arrive(n: Misskey.entities.Notification) {
		for (const main of stream.channels.filter(c => c.channel === 'main')) (main as unknown as EventEmitter).emit('notification', n);
		await nextTick();
		return n;
	}

	const calls = (endpoint: string) => mocks.api.mock.calls.filter(([e]) => e === endpoint);

	beforeEach(() => {
		served = [];
		mocks.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'i/notifications') return [...served];
			if (endpoint === 'notifications/unread-count') return { unreadNotificationsCount: 0, revision: '1' };
			return [];
		});
	});

	test('鐘を押すと一覧の板が開き、本物の i/notifications（既読にしない）を読む。もう一度押す・Esc で閉じる', async () => {
		served = [mention()];
		mount();
		bell().click();
		await vi.waitFor(() => expect(rows()).toHaveLength(1));
		expect(sheet().getAttribute('aria-label')).toBe('通知');
		expect(bell().getAttribute('aria-expanded')).toBe('true');
		expect(calls('i/notifications').at(-1)![1]).toMatchObject({ markAsRead: false, brand: 'all' });
		expect(rows()[0].querySelector('.nf-title')!.textContent).toBe('あかりからのメンション');
		bell().click();
		await nextTick();
		expect(bell().getAttribute('aria-expanded')).toBe('false');
		// 島が縮み終わってから、もう一度開ける
		mocks.world!.events.emit('frame', frameOf(16));
		bell().click();
		await nextTick();
		await nextTick();
		expect(bell().getAttribute('aria-expanded')).toBe('true');
		window.document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await nextTick();
		expect(bell().getAttribute('aria-expanded')).toBe('false');
	});

	test('未読があれば、開くと本物の通知をすべて既読にする（本物の通知の一覧と同じ）', async () => {
		mocks.me = { ...ME, unreadNotificationsCount: 3 };
		mount();
		bell().click();
		await vi.waitFor(() => expect(calls('notifications/mark-all-as-read')).toHaveLength(1));
	});

	test('点はサーバーの既読で付ける：新しい Hatady は読んだ・Hatask は未読・古い標準は未読なら、Hatady の行には付けない。既読にするのは読んだあと', async () => {
		mocks.me = { ...ME, unreadNotificationsCount: 2 };
		const readHatady = notif({ type: 'hatady', subtype: 'follow', user: sender, userId: 'u1' });
		const unreadHatask = notif({ type: 'hataskFlowerReady' });
		const oldStandard = notif({ type: 'follow', user: sender, userId: 'u1' });
		served = [readHatady, unreadHatask, oldStandard];
		mocks.api.mockImplementation(async (endpoint: string) => {
			if (endpoint === 'i/notifications') return [...served];
			if (endpoint === 'notifications/unread-count') return { unreadNotificationsCount: 2, revision: '1' };
			if (endpoint === 'hata/hatagoes/notifications/unread-count') return { count: 1, hatask: 1, hatady: 0, hataFeed: 0 };
			if (endpoint === 'hata/hatagoes/notifications/list') return [{ notification: readHatady, isRead: true }, { notification: unreadHatask, isRead: false }];
			return [];
		});
		mount();
		bell().click();
		await vi.waitFor(() => expect(rows().map(r => r.querySelector('.nl-dot') != null)).toEqual([false, true, true]));
		await vi.waitFor(() => expect(calls('notifications/mark-all-as-read')).toHaveLength(1));
		expect(calls('hata/hatagoes/notifications/list')[0][1]).toEqual({ brand: 'all', limit: 100 });
		const order = mocks.api.mock.calls.map(([e]) => e);
		expect(order.indexOf('notifications/mark-all-as-read')).toBeGreaterThan(order.indexOf('hata/hatagoes/notifications/list'));
		expect(order.indexOf('notifications/mark-all-as-read')).toBeGreaterThan(order.indexOf('hata/hatagoes/notifications/unread-count'));
	});

	test('浮かぶ通知の「ほか N 件」を押しても、一覧の板が開く', async () => {
		mount();
		for (let i = 0; i < 4; i++) await arrive(mention());
		const more = chrome().querySelector<HTMLButtonElement>('.notify-float > button.nf-more')!;
		expect(more.hidden).toBe(false);
		more.click();
		await nextTick();
		await nextTick();
		expect(bell().getAttribute('aria-expanded')).toBe('true');
		expect(sheet().querySelector('.ns-rows > .nl')).not.toBeNull();
	});

	test('行を押すと板を閉じ、浮かぶ札と同じ行き先（target → VActions）へ', async () => {
		const n = mention();
		served = [n, notif({ type: 'follow', user: sender, userId: 'u1' })];
		mount();
		const openNote = vi.fn();
		const openProfile = vi.fn();
		registerActions(mocks.injected!.actions as VActions, { openNote, openProfile });
		bell().click();
		await vi.waitFor(() => expect(rows()).toHaveLength(2));
		rows()[0].click();
		await nextTick();
		expect(openNote).toHaveBeenCalledExactlyOnceWith(`note-${seq - 1}`);
		expect(bell().getAttribute('aria-expanded')).toBe('false');
		mocks.world!.events.emit('frame', frameOf(16));
		bell().click();
		await vi.waitFor(() => expect(rows()).toHaveLength(2));
		rows()[1].click();
		expect(openProfile).toHaveBeenCalledExactlyOnceWith('u1');
	});

	test('開いている間に届いた通知は浮かべず（20a）、一覧に映る', async () => {
		mount();
		bell().click();
		await vi.waitFor(() => expect(sheet().querySelector('.nl-empty')).not.toBeNull());
		const n = mention();
		served = [n];
		await arrive(n);
		await vi.waitFor(() => expect(rows()).toHaveLength(1));
		expect(cards()).toHaveLength(0);
		expect(rows()[0].querySelector('.nl-dot')).not.toBeNull();
	});
});

describe('カードの層（VCardsLayer。投稿のカード・プロフィールのカード・人の小さなカード）', () => {
	const cardsLayer = () => host.querySelector<HTMLElement>('#v-cards')!;
	const source = () => readFileSync(resolve(process.cwd(), 'src/ui/virtual.vue'), 'utf8');

	test('#v-cards は #v-chrome と同じ並び（モックの #cards）。起動中は隠し（booting）、扉の間も扉の奥に隠す（in-elevator）', () => {
		mount();
		expect(cardsLayer()).not.toBeNull();
		expect(cardsLayer().parentElement).toBe(host.querySelector('#v-chrome')!.parentElement);
		const booting = source().match(/html\[data-v-ui\]\.booting :is\(([^)]*)\) \{\s*opacity: 0 !important;\s*pointer-events: none !important;\s*\}/);
		expect(booting![1].split(',').map(x => x.trim())).toContain('#v-cards');
		const ride = source().match(/html\.in-elevator :is\(([^)]*)\),/);
		expect(ride![1].split(',').map(x => x.trim())).toContain('#v-cards');
	});

	test('通知などからの openNote(id) は、notes/show で読んで投稿のカードを開く（VActions の中身はカードの層）', async () => {
		const sender = { id: 'u1', username: 'alice', host: null, name: 'Alice', avatarUrl: null };
		mocks.api.mockImplementation(async (endpoint: string) => (endpoint === 'notes/show'
			? { id: 'n1', createdAt: new Date().toISOString(), userId: 'u1', user: sender, text: 'こんばんは', cw: null, visibility: 'public', localOnly: false, reactions: {}, reactionEmojis: {}, myReaction: null, repliesCount: 0, renoteCount: 0, files: [], renote: null }
			: []));
		mount();
		(mocks.injected!.actions as VActions).openNote('n1');
		await vi.waitFor(() => expect(cardsLayer().querySelector('.note-card.mk')).not.toBeNull());
		expect(mocks.api).toHaveBeenCalledWith('notes/show', { noteId: 'n1' });
		expect(cardsLayer().querySelector('.mk-text')!.textContent).toBe('こんばんは');
	});

	test('景色の椅子を押すと（seatTap）、その人の小さなカードを点の上に開く（プロフィールではなく人のカード）。いない人は開かない', async () => {
		const world = mount();
		presenceChannel().emit('room', { roomId: 'r', floor: 1, members: [user('a', { name: 'Ann' })] });
		await nextTick();
		world.events.emit('seatTap', { userId: 'zz', floor: 1, x: 300, y: 500 });
		await nextTick();
		expect(cardsLayer().querySelector('.person-card')).toBeNull();
		world.events.emit('seatTap', { userId: 'a', floor: 1, x: 300, y: 500 });
		await nextTick();
		const pc = cardsLayer().querySelector<HTMLElement>(':scope > .person-card')!;
		expect(pc.getAttribute('aria-label')).toBe('Ann のカード');
		expect(pc.style.left).toBe(`${Math.min(window.innerWidth - 246, Math.max(16, 300 - 115))}px`);
		expect(pc.style.top).toBe(`${Math.min(window.innerHeight - 260, Math.max(16, 500 - 250))}px`);
		expect(cardsLayer().querySelector('.note-card')).toBeNull();
		expect(mocks.api).not.toHaveBeenCalledWith('users/show', expect.anything());
	});

	test('左上の一覧の行を押すと、行の下に人の小さなカードを開く（自分の行はプロフィールだけ）', async () => {
		mocks.me = { ...ME, username: 'me', name: 'わたし' };
		// 一覧を開くと読む数とオンラインの一覧（ここでは空）
		mocks.api.mockImplementation(async (endpoint: string) => (endpoint === 'get-online-users-count' ? { count: 0 } : endpoint === 'hata/ui-v/online-users' ? { users: [] } : []));
		mount();
		presenceChannel().emit('room', { roomId: 'r', floor: 1, members: [user('a', { name: 'Ann' })] });
		await nextTick();
		const cap = () => host.querySelector<HTMLElement>('#v-chrome > .lc-cap')!;
		cap().querySelector<HTMLButtonElement>('.lc-row > button.lc-people')!.click();
		await nextTick();
		const roster = () => cap().querySelector<HTMLElement>('.li-body > #lc-roster')!;
		roster().querySelector<HTMLButtonElement>('button[data-key="p-a"]')!.click();
		await nextTick();
		const pc = () => cardsLayer().querySelector<HTMLElement>(':scope > .person-card')!;
		expect(pc().getAttribute('aria-label')).toBe('Ann のカード');
		expect(pc().style.top).toBe(`${Math.min(window.innerHeight - 260, Math.max(16, 0 + 8))}px`);
		roster().querySelector<HTMLButtonElement>('button[data-key="p-me"]')!.click();
		await nextTick();
		expect(pc().getAttribute('aria-label')).toBe('わたし のカード');
		expect([...pc().querySelectorAll('.acts > button')].map(b => b.getAttribute('aria-label'))).toEqual(['プロフィール']);
	});

	test('UI V を開いても Hataskey UI 2 のグラス表示（html.hataGlassUi）は外さない（起動のときに付いていれば付いたまま。板の中の本物の画面がグラス表示の見た目で出る）', async () => {
		const html = window.document.documentElement;
		html.classList.add('hataGlassUi');
		try {
			mount();
			expect(html.classList.contains('hataGlassUi')).toBe(true);
			await new Promise<void>(r => window.setTimeout(r, 0));
			expect(html.classList.contains('hataGlassUi')).toBe(true);
			// 見張りはないので、外されたままのものを付け直したりもしない
			html.classList.remove('hataGlassUi');
			await new Promise<void>(r => window.setTimeout(r, 0));
			expect(html.classList.contains('hataGlassUi')).toBe(false);
			unmount();
			expect(html.classList.contains('hataGlassUi')).toBe(false);
		} finally {
			html.classList.remove('hataGlassUi');
		}
	});
});

describe('お知らせの帯とダイアログ', () => {
	const annOf = (id: string, display: 'banner' | 'dialog', createdAt: string, o: Partial<Misskey.entities.Announcement> = {}) =>
		({ id, title: `題 ${id}`, text: `本文 ${id}`, display, createdAt, imageUrl: null, icon: 'info', needConfirmationToRead: false, isRead: false, ...o }) as Misskey.entities.Announcement;
	const frameOf = (o: Partial<VFrame>) => ({ dt: 100, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null, ...o }) as VFrame;
	const frames = (world: FakeWorld, ms: number, o: Partial<VFrame> = {}) => { for (let t = 0; t < ms; t += 100) world.events.emit('frame', frameOf(o)); };
	const settle = async () => {
		for (let i = 0; i < 3; i++) await new Promise<void>(r => window.setTimeout(r, 0));
		await nextTick();
	};
	const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
	const cluster = () => chrome().querySelector<HTMLElement>(':scope > .top-right')!;
	const chat = () => host.querySelector<HTMLElement>('#v-people .chat')!;
	const strip = () => host.querySelector<HTMLButtonElement>('#v-people .chat-ann > button.la-strip');
	const dialog = (world: FakeWorld) => world.announcementHost().querySelector<HTMLElement>(':scope > .ann-dialog');
	const tip = () => host.querySelector<HTMLElement>('section[aria-labelledby="swipe-tip-title"]')!;
	const mainChannels = () => stream.channels.filter(c => c.channel === 'main') as unknown as Array<{ emit(ev: string, ...args: unknown[]): void }>;

	test('UI V を開いている間は、共通のお知らせダイアログを止める札を持つ（閉じたら返す）', () => {
		expect(shouldSuppressAnnouncementDialogs()).toBe(false);
		mount();
		expect(shouldSuppressAnnouncementDialogs()).toBe(true);
		unmount();
		expect(shouldSuppressAnnouncementDialogs()).toBe(false);
	});

	test('未読のバナーは入力バーの上の段の帯に出し（焚き火のページにいる間だけ）、押すとそのダイアログを開く', async () => {
		mocks.me = { ...ME, unreadAnnouncements: [annOf('b0', 'banner', '2026-12-01T09:00:00.000Z'), annOf('b1', 'banner', '2026-12-03T09:00:00.000Z')] };
		const world = mount();
		await nextTick();
		// 新しい順の先頭から
		expect(strip()!.querySelector('.la-ttl')!.textContent).toBe('題 b1');
		expect(chat().classList.contains('with-ann')).toBe(false);
		frames(world, 100);
		await nextTick();
		expect(chat().classList.contains('with-ann')).toBe(true);
		frames(world, 100, { onFire: 0.2 });
		await nextTick();
		expect(chat().classList.contains('with-ann')).toBe(false);
		frames(world, 100);
		await nextTick();
		strip()!.click();
		await nextTick();
		expect(dialog(world)!.getAttribute('aria-label')).toBe('題 b1');
		expect(dialog(world)!.querySelector('.ann-check')!.getAttribute('aria-label')).toBe('わかった');
		// 未読が残っている間は、右上にお知らせを出さない
		expect(cluster().classList.contains('ann')).toBe(false);
	});

	test('表示が「通常」の未読だけでも帯に出す（右上のお知らせは出さない）', async () => {
		const normal = { ...annOf('n1', 'banner', '2026-12-03T09:00:00.000Z'), display: 'normal' } as Misskey.entities.Announcement;
		mocks.me = { ...ME, unreadAnnouncements: [normal] };
		const world = mount();
		frames(world, 100);
		await nextTick();
		expect(strip()!.querySelector('.la-ttl')!.textContent).toBe('題 n1');
		expect(chat().classList.contains('with-ann')).toBe(true);
		expect(cluster().classList.contains('ann')).toBe(false);
	});

	test('未読のダイアログは 4.5 秒数えてから開き、その間と開いている間は、なぞりの案内を出さない。チェックで既読にし、消え終わったら案内の門が開く', async () => {
		mocks.me = { ...ME, unreadAnnouncements: [annOf('d1', 'dialog', '2026-12-01T00:00:00.000Z', { needConfirmationToRead: true })] };
		const world = mount();
		frames(world, 4400);
		await nextTick();
		expect(dialog(world)).toBeNull();
		// ふだんなら 2.5 秒で出る案内を出さない
		expect(tip().hidden).toBe(true);
		frames(world, 100);
		await nextTick();
		expect(dialog(world)).not.toBeNull();
		frames(world, 5000);
		await nextTick();
		expect(tip().hidden).toBe(true);
		const check = dialog(world)!.querySelector<HTMLButtonElement>(':scope > button.ann-check')!;
		expect(check.getAttribute('aria-label')).toBe('読みました');
		vi.useFakeTimers();
		try {
			check.click();
			await vi.advanceTimersByTimeAsync(10);
			frames(world, 3500);
			await nextTick();
			// 「読みました」の知らせと、閉じているお知らせの上には案内を重ねない。
			expect(tip().hidden).toBe(true);
			await vi.advanceTimersByTimeAsync(3000);
		} finally {
			vi.useRealTimers();
		}
		expect(mocks.api).toHaveBeenCalledWith('i/read-announcement', { announcementId: 'd1' });
		// 全部読んだので、右上にお知らせを出す
		expect(cluster().classList.contains('ann')).toBe(true);
		frames(world, 2600);
		await nextTick();
		expect(world.shatter).toHaveBeenCalledTimes(1);
		expect(dialog(world)).toBeNull();
		expect(world.setAnnouncementPose).toHaveBeenLastCalledWith(null);
		expect(world.dim).toHaveBeenLastCalledWith(0);
		expect(tip().hidden).toBe(false);
	});

	test('既読にできなかったら、ダイアログは閉じず、未読のまま（右上にお知らせを出さない）', async () => {
		mocks.me = { ...ME, unreadAnnouncements: [annOf('d1', 'dialog', '2026-12-01T00:00:00.000Z')] };
		mocks.api.mockImplementation(async (ep: string) => {
			if (ep === 'i/read-announcement') throw new Error('x');
			return [];
		});
		const world = mount();
		frames(world, 4500 + 2400);
		await nextTick();
		dialog(world)!.querySelector<HTMLButtonElement>(':scope > button.ann-check')!.click();
		await settle();
		frames(world, 3500);
		await nextTick();
		expect(dialog(world)).not.toBeNull();
		expect(world.shatter).not.toHaveBeenCalled();
		expect(cluster().classList.contains('ann')).toBe(false);
	});

	test('開いている間に届いたダイアログ（announcementCreated）は、待たずに次のコマで開く', async () => {
		const world = mount();
		frames(world, 1000);
		await nextTick();
		expect(dialog(world)).toBeNull();
		stream.emit('announcementCreated', { announcement: annOf('d9', 'dialog', '2026-12-07T00:00:00.000Z') });
		frames(world, 100);
		await nextTick();
		expect(dialog(world)!.getAttribute('aria-label')).toBe('題 d9');
	});

	test('右上のお知らせを押すと、有効なお知らせの一覧を開き、行を押すと板を閉じてそのダイアログを開く（既読のものは既読の API を呼ばない）', async () => {
		const old = annOf('n1', 'banner', '2026-11-20T00:00:00.000Z', { isRead: true });
		mocks.api.mockImplementation(async (ep: string) => (ep === 'announcements' ? [old] : []));
		const world = mount();
		const annBtn = chrome().querySelector<HTMLButtonElement>('button.cap-ann')!;
		annBtn.click();
		await settle();
		expect(mocks.api).toHaveBeenCalledWith('announcements', { limit: 100, isActive: true });
		expect(annBtn.getAttribute('aria-expanded')).toBe('true');
		const rows = [...chrome().querySelectorAll<HTMLButtonElement>('.ni-sheet .ns-rows > .ann-sheet > button.as-row')];
		expect(rows.map(r => r.dataset.ann)).toEqual(['n1']);
		rows[0].click();
		await nextTick();
		expect(annBtn.getAttribute('aria-expanded')).toBe('false');
		expect(dialog(world)!.getAttribute('aria-label')).toBe('題 n1');
		dialog(world)!.querySelector<HTMLButtonElement>(':scope > button.ann-check')!.click();
		await settle();
		expect(mocks.api.mock.calls.some(c => c[0] === 'i/read-announcement')).toBe(false);
		frames(world, 3500);
		await nextTick();
		expect(dialog(world)).toBeNull();
	});

	test('ほかの所で全部既読にしたら（readAllAnnouncements）、帯をしまい、右上にお知らせを出す', async () => {
		mocks.me = { ...ME, unreadAnnouncements: [annOf('b1', 'banner', '2026-12-03T09:00:00.000Z')] };
		const world = mount();
		frames(world, 100);
		await nextTick();
		expect(chat().classList.contains('with-ann')).toBe(true);
		expect(cluster().classList.contains('ann')).toBe(false);
		for (const c of mainChannels()) c.emit('readAllAnnouncements');
		frames(world, 100);
		await nextTick();
		expect(chat().classList.contains('with-ann')).toBe(false);
		expect(cluster().classList.contains('ann')).toBe(true);
	});
});

describe('焚き火の選び板とはじめての案内（VFirePicker と data/fire-flow.ts のつなぎ）', () => {
	const frameOf = (o: Partial<VFrame>) => ({ dt: 100, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null, ...o }) as VFrame;
	const frames = (world: FakeWorld, ms: number, o: Partial<VFrame> = {}) => { for (let t = 0; t < ms; t += 100) world.events.emit('frame', frameOf(o)); };
	const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
	const box = () => chrome().querySelector<HTMLElement>(':scope > .fire-picker')!;
	const tipEl = () => chrome().querySelector<HTMLElement>(':scope > .fire-tip')!;
	const nudgeEl = () => chrome().querySelector<HTMLElement>(':scope > .fire-nudge')!;
	const chip = (label: string) => [...box().querySelectorAll<HTMLButtonElement>('button.fpk-chip')].find(b => b.textContent === label)!;
	const pressed = () => [...box().querySelectorAll<HTMLButtonElement>('button.fpk-chip')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent);
	const isOn = (el: HTMLElement) => el.classList.contains('on');
	const flush = async () => {
		await nextTick();
		await nextTick();
	};
	const tapFire = async (world: FakeWorld) => {
		world.events.emit('fireTap', {});
		await flush();
	};
	const pressOn = (target: EventTarget) => target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
	const startWith = (capsuleTimeline: string) => window.localStorage.setItem('hataUiV:campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, floor: 1, capsuleTimeline }));

	test('選び板・吹き出し・案内・輪は #v-chrome の直下（なぞりの案内のあと）', () => {
		mount();
		const kids = [...chrome().children];
		const at = (cls: string) => kids.findIndex(e => e.classList.contains(cls));
		expect(at('fire-ring')).toBeGreaterThan(at('swipe-tip'));
		expect([at('fire-ring'), at('fire-picker'), at('fire-nudge'), at('fire-tip')]).toEqual([at('fire-ring'), at('fire-ring') + 1, at('fire-ring') + 2, at('fire-ring') + 3]);
	});

	test('焚き火を押すたびに ホーム → ローカル → ソーシャル → グローバル の順で次へ進み、景色と覚えを切り替え、選び板が出て今の札が押されている', async () => {
		startWith('home');
		const world = mount();
		expect(isOn(box())).toBe(false);
		expect(pressed()).toEqual(['ホーム']);
		for (const [id, label] of [['local', 'ローカル'], ['social', 'ソーシャル'], ['global', 'グローバル'], ['home', 'ホーム']]) {
			await tapFire(world);
			expect(world.setCapsuleTimeline).toHaveBeenLastCalledWith(id);
			expect(loadPrefs(vStorage).capsuleTimeline).toBe(id);
			expect(isOn(box())).toBe(true);
			expect(pressed()).toEqual([label]);
		}
	});

	test('札を押すとそのタイムラインになる。⋯ のメニューから替えると、選び板の札もそろい、次はその次へ進む', async () => {
		const world = mount();
		await tapFire(world);
		chip('グローバル').click();
		await flush();
		expect(world.setCapsuleTimeline).toHaveBeenLastCalledWith('global');
		expect(loadPrefs(vStorage).capsuleTimeline).toBe('global');
		expect(pressed()).toEqual(['グローバル']);

		chrome().querySelector<HTMLButtonElement>('button.menu-btn')!.click();
		await flush();
		const band = chrome().querySelector<HTMLElement>('.ns-rows > .mn-body .mn-band[aria-label="焚き火から湧く投稿"]')!;
		[...band.querySelectorAll('button')].find(b => b.textContent === 'ホーム')!.click();
		await flush();
		expect(world.setCapsuleTimeline).toHaveBeenLastCalledWith('home');
		expect(pressed()).toEqual(['ホーム']);
		await tapFire(world);
		expect(world.setCapsuleTimeline).toHaveBeenLastCalledWith('local');
	});

	test('吹き出しは、板を出すたびにはじめの 3 回まで。出ている間にもう一度押したら、もう出ない（この端末に覚える）', async () => {
		const world = mount();
		await tapFire(world);
		expect(isOn(nudgeEl())).toBe(true);
		expect(JSON.parse(vStorage.getItem('campfire-mock:fire-hint')!)).toEqual({ shown: 1, learned: false });
		await tapFire(world);
		expect(isOn(nudgeEl())).toBe(false);
		expect(JSON.parse(vStorage.getItem('campfire-mock:fire-hint')!)).toEqual({ shown: 1, learned: true });
		world.events.emit('pageLeave', { uid: 'fire' });
		await tapFire(world);
		expect(isOn(box())).toBe(true);
		expect(isOn(nudgeEl())).toBe(false);
	});

	test('選び板の外を押すと閉じる。焚き火（景色の canvas）と板の中の押しでは閉じない', async () => {
		const world = mount();
		await tapFire(world);
		pressOn(host.querySelector('#v-scene')!);
		pressOn(chip('ホーム'));
		await flush();
		expect(isOn(box())).toBe(true);
		pressOn(window.document.body);
		await flush();
		expect(isOn(box())).toBe(false);
	});

	test('焚き火のページを離れた（onFire < 0.6）・ページを離れた・階に着いた・景色の空いた所を押した・触れずに 4.5 秒で閉じる', async () => {
		const world = mount();
		const closesBy = async (act: () => void) => {
			await tapFire(world);
			expect(isOn(box())).toBe(true);
			act();
			await flush();
			expect(isOn(box())).toBe(false);
		};
		await closesBy(() => frames(world, 100, { onFire: 0.5 }));
		await closesBy(() => world.events.emit('pageLeave', { uid: 'fire' }));
		await closesBy(() => world.events.emit('floorArrived', { floor: 1, quiet: false }));
		await closesBy(() => world.events.emit('sceneTap', { light: false }));
		await tapFire(world);
		frames(world, 4400);
		await flush();
		expect(isOn(box())).toBe(true);
		frames(world, 200);
		await flush();
		expect(isOn(box())).toBe(false);
	});

	test('乗せている間は閉じない。お知らせのダイアログが開いたら閉じる', async () => {
		mocks.me = { ...ME, unreadAnnouncements: [{ id: 'd1', title: '題', text: '本文', display: 'dialog', createdAt: '2026-12-01T00:00:00.000Z', imageUrl: null, icon: 'info', needConfirmationToRead: false, isRead: false } as unknown as Misskey.entities.Announcement] };
		const world = mount();
		await tapFire(world);
		box().dispatchEvent(new PointerEvent('pointerenter'));
		frames(world, 4400);
		await flush();
		expect(isOn(box())).toBe(true);
		frames(world, 100);
		await flush();
		expect(world.announcementHost().querySelector('.ann-dialog')).not.toBeNull();
		expect(isOn(box())).toBe(false);
	});

	test('選び板は景色のコマの炎の先へ置く（出ている間だけ）', async () => {
		const world = mount();
		const fire = { tip: { x: 300, y: 400 }, rim: { x: 300, y: 600, w: 120, h: 30 } };
		frames(world, 100, { fire });
		await flush();
		expect(box().style.translate).toBe('');
		await tapFire(world);
		frames(world, 100, { fire });
		await flush();
		// happy-dom は大きさを測らないので、板の大きさは 0×0（上は尾 16＋8 まで）
		expect(box().style.translate).toBe('300px 400px');
	});

	test('案内は、スワイプの案内が済んで焚き火に 5 秒いたら一度だけ出て、× で閉じると見た印が残る', async () => {
		vStorage.setItem('campfire-mock:swipe-tip', 'seen');
		const world = mount();
		frames(world, 4900);
		await flush();
		expect(isOn(tipEl())).toBe(false);
		frames(world, 100);
		await flush();
		expect(isOn(tipEl())).toBe(true);
		tipEl().querySelector<HTMLButtonElement>('button')!.click();
		await flush();
		expect(isOn(tipEl())).toBe(false);
		expect(vStorage.getItem('campfire-mock:fire-tip')).toBe('seen');
	});

	test('案内は 9 秒たつか火を離れたら閉じる。スワイプの案内が済む前と 2F では出ない', async () => {
		const world = mount();
		// スワイプの案内が先に出る（2.5 秒）。済むまでは焚き火の案内を数えない
		frames(world, 6000);
		await flush();
		expect(host.querySelector<HTMLElement>('section.swipe-tip')!.hidden).toBe(false);
		expect(isOn(tipEl())).toBe(false);
		host.querySelector<HTMLButtonElement>('section.swipe-tip button')!.click();
		frames(world, 6000, { floor: 2 });
		await flush();
		expect(isOn(tipEl())).toBe(false);
		frames(world, 5000);
		await flush();
		expect(isOn(tipEl())).toBe(true);
		// 出したコマから数える
		frames(world, 8900);
		await flush();
		expect(isOn(tipEl())).toBe(true);
		frames(world, 100);
		await flush();
		expect(isOn(tipEl())).toBe(false);
		expect(vStorage.getItem('campfire-mock:fire-tip')).toBe('seen');
	});
});

describe('＋ の追加メニュー（VAddSheet・data/add-flow.ts のつなぎ。モック main.js 1350〜1375 行）', () => {
	const RING: VRingEntry[] = [{ uid: 'fire', kind: 'fire' }, { uid: 'cal', kind: 'cal' }, { uid: 'meal', kind: 'meal' }];
	const root = window.document.documentElement;
	const chromeEl = () => host.querySelector<HTMLElement>('#v-chrome')!;
	const plusBtn = () => host.querySelector<HTMLButtonElement>('#v-chrome > button.post-btn')!;
	const scrim = () => host.querySelector<HTMLButtonElement>('#v-chrome > button.add-scrim')!;
	const sheet = () => host.querySelector<HTMLElement>('#v-chrome > .add-sheet')!;
	const row = (id: string) => sheet().querySelector<HTMLButtonElement>(`button.add-row[data-add="${id}"]`)!;
	const isOpen = () => chromeEl().classList.contains('add-open');
	const flush = async () => {
		for (let i = 0; i < 4; i++) await nextTick();
	};
	const toPage = (world: FakeWorld, uid: string, index: number) => {
		world.events.emit('pageChanged', { uid, index, targetUid: uid, targetIndex: index });
		world.events.emit('pageSettled', { uid });
	};
	const pressEsc = () => window.document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

	afterEach(() => {
		window.history.replaceState(null, '', '/');
		mainRouter.navHook = null;
	});

	test('幕と板は ＋ のすぐ前。＋ を押すと開き（add-open・aria-expanded・名前）、Esc の積み重ねに入る。もう一度押すと閉じる', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 2 });
		toPage(world, 'meal', 2);
		await flush();
		const kids = [...chromeEl().children];
		expect(kids.indexOf(scrim()) + 1).toBe(kids.indexOf(sheet()));
		expect(kids.indexOf(sheet()) + 1).toBe(kids.indexOf(plusBtn()));
		const before = escStack.size;
		plusBtn().click();
		await flush();
		expect(isOpen()).toBe(true);
		expect(plusBtn().getAttribute('aria-expanded')).toBe('true');
		expect(plusBtn().getAttribute('aria-label')).toBe('記録メニューを閉じる');
		expect(escStack.size).toBe(before + 1);
		// 今いるページ（ごはん）の項目が先頭
		expect([...sheet().querySelectorAll<HTMLElement>('button.add-row')].map(b => b.dataset.add).slice(0, 2)).toEqual(['meal', 'cooking']);
		expect(window.document.activeElement).toBe(row('meal'));
		plusBtn().click();
		await flush();
		expect(isOpen()).toBe(false);
		expect(plusBtn().getAttribute('aria-label')).toBe('記録する');
		expect(escStack.size).toBe(before);
	});

	test('幕を押す・Esc で閉じて ＋ へフォーカスを返す。Esc は前の臨時のページを閉じない', async () => {
		const world = mount();
		const temp: VRingEntry = { uid: 'tmp-1', kind: 'app', temp: true, app: '/@alice', name: 'alice', from: 'fire' };
		world.events.emit('ringChanged', { floor: 1, ring: [...RING, temp], index: 3 });
		toPage(world, 'tmp-1', 3);
		await flush();
		plusBtn().click();
		await flush();
		scrim().click();
		await flush();
		expect(isOpen()).toBe(false);
		expect(window.document.activeElement).toBe(plusBtn());
		plusBtn().click();
		await flush();
		pressEsc();
		await flush();
		expect(isOpen()).toBe(false);
		expect(window.document.activeElement).toBe(plusBtn());
		expect(world.closeTemp).not.toHaveBeenCalled();
	});

	test('ほかの項目は、そのページへ回り（openRoute）、着いたら板の作成の口（VPageHost の createOf）へ本物の作成（外枠の create と同じ値）を渡す', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 2 });
		toPage(world, 'meal', 2);
		await flush();
		const created: string[][] = [];
		mocks.creates.set('cal', (appId, kind) => created.push(['cal', appId, kind]));
		mocks.creates.set('meal', (appId, kind) => created.push(['meal', appId, kind]));
		plusBtn().click();
		await flush();
		row('event').click();
		await flush();
		expect(isOpen()).toBe(false);
		expect(world.goToPage).toHaveBeenLastCalledWith('cal');
		expect(created).toEqual([]);
		world.events.emit('pageLeave', { uid: 'meal' });
		toPage(world, 'cal', 1);
		await flush();
		expect(created).toEqual([['cal', 'hatask', 'event']]);
		// 今いるページの項目（料理はごはんのページ）なら、回らずにその場で
		toPage(world, 'meal', 2);
		plusBtn().click();
		await flush();
		row('cooking').click();
		await flush();
		expect(created.at(-1)).toEqual(['meal', 'hatask', 'cooking']);
	});

	test('開いている間の景色の押しは、閉じるだけで、まわりは隠さない', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 1 });
		toPage(world, 'cal', 1);
		await flush();
		plusBtn().click();
		await flush();
		// 幕が景色を覆っているので、景色への押しは幕に当たる（押した瞬間はまだ開いている）
		scrim().dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
		scrim().click();
		world.events.emit('sceneTap', { light: true });
		await flush();
		expect(isOpen()).toBe(false);
		expect(root.classList.contains('chrome-hidden')).toBe(false);
	});

	test('ページを離れた・扉が閉まり始めた・階が変わったら閉じ、積み重ねから抜ける', async () => {
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 1 });
		toPage(world, 'cal', 1);
		await flush();
		const before = escStack.size;
		for (const leave of [
			() => world.events.emit('pageLeave', { uid: 'cal' }),
			() => world.events.emit('rideStarted', { to: 2, boot: false }),
			() => world.events.emit('floorArrived', { floor: 1, quiet: true }),
		]) {
			plusBtn().click();
			await flush();
			expect(isOpen()).toBe(true);
			leave();
			await flush();
			expect(isOpen()).toBe(false);
			expect(escStack.size).toBe(before);
		}
	});
});

describe('右上の砂時計（VFocusTimer のつなぎ。モック main.js 518〜530 行）', () => {
	const RING: VRingEntry[] = [{ uid: 'fire', kind: 'fire' }, { uid: 'cal', kind: 'cal' }, { uid: 'hatady', kind: 'hatady' }];
	const T0 = new Date(2026, 11, 8, 9, 0, 0).getTime();
	const focusBtn = () => host.querySelector<HTMLButtonElement>('#v-chrome > .top-right > button.focus-btn');
	const flush = async () => {
		for (let i = 0; i < 4; i++) await nextTick();
	};

	beforeEach(() => {
		vi.useFakeTimers({ now: T0 });
		window.localStorage.clear();
	});
	afterEach(() => {
		vi.useRealTimers();
		window.localStorage.clear();
		window.history.replaceState(null, '', '/');
		mainRouter.navHook = null;
	});

	test('集中が終わると焚き火がはぜ（world.stoke）、「記録する」で Hatady の板へ回り、着いたら Hatady の活動の記録（本物の Hatask と同じ create）を開く', async () => {
		writeHatagoesFocusTimer('me', startHatagoesFocusTimer(createHatagoesFocusTimer(), T0), T0);
		const world = mount();
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 1 });
		world.events.emit('pageChanged', { uid: 'cal', index: 1, targetUid: 'cal', targetIndex: 1 });
		world.events.emit('pageSettled', { uid: 'cal' });
		await flush();
		expect(focusBtn()!.classList.contains('live')).toBe(true);
		const created: string[][] = [];
		mocks.creates.set('hatady', (appId, kind) => created.push([appId, kind]));
		vi.advanceTimersByTime(25 * 60_000 + 300);
		await flush();
		expect(world.stoke).toHaveBeenCalledTimes(1);
		host.querySelector<HTMLButtonElement>('#v-chrome .fp-done .fp-primary')!.click();
		await flush();
		expect(world.goToPage).toHaveBeenLastCalledWith('hatady');
		world.events.emit('pageLeave', { uid: 'cal' });
		world.events.emit('pageChanged', { uid: 'hatady', index: 2, targetUid: 'hatady', targetIndex: 2 });
		world.events.emit('pageSettled', { uid: 'hatady' });
		await flush();
		expect(created).toEqual([['hatady', 'activity']]);
	});

	test('ログインしていなければ砂時計を出さない（記録の持ち主がいない）', async () => {
		mocks.me = null;
		mount();
		await flush();
		expect(focusBtn()).toBeNull();
		expect(host.querySelector('#v-chrome .focus-btn')).toBeNull();
	});
});

describe('景色の軽い押しでまわりを隠す（chrome/chrome-hide.ts のつなぎ）', () => {
	const root = window.document.documentElement;
	const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
	const scene = () => host.querySelector<HTMLCanvasElement>('#v-scene')!;
	const hidden = () => root.classList.contains('chrome-hidden');
	const flush = async () => {
		await nextTick();
		await nextTick();
	};
	/** 景色の canvas を押して、景色が空いた所の押し（sceneTap）を知らせる */
	const tapScene = (world: FakeWorld, light = true) => {
		scene().dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
		world.events.emit('sceneTap', { light });
	};

	async function mountGarden() {
		window.localStorage.setItem('hataUiV:campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, floor: 3 }));
		const world = mount();
		presenceChannel().emit('room', { roomId: 'r', floor: 3, members: [user('me'), user('a', { name: 'Ann' })] });
		world.events.emit('bootFrame', frame({ floor: 3, phase: 'done', shown: 1, fade: 1, numeralLit: true }));
		await flush();
		return world;
	}

	const tourButton = () => host.querySelector<HTMLButtonElement>('#v-people .chat-tour');
	const tourTip = () => host.querySelector('#v-tour-tip');

	test.each([true, false])('カプセルを開いている間は自動周回せず、最後の層を閉じて15秒待つ（履歴 %s）', async history => {
		vi.useFakeTimers();
		try {
			const world = await mountGarden();
			vi.advanceTimersByTime(14_900);
			escStack.open('capsule', () => escStack.close('capsule'), { history });
			await flush();
			vi.advanceTimersByTime(18_000);
			expect(world.setViewing).not.toHaveBeenCalled();
			escStack.open('card', () => escStack.close('card'));
			escStack.close('capsule');
			await flush();
			vi.advanceTimersByTime(16_000);
			expect(world.setViewing).not.toHaveBeenCalled();
			escStack.close('card');
			await flush();
			vi.advanceTimersByTime(14_999);
			expect(world.setViewing).not.toHaveBeenCalled();
			vi.advanceTimersByTime(1);
			expect(world.setViewing).toHaveBeenCalledExactlyOnceWith(true);
		} finally {
			escStack.close('card');
			escStack.close('capsule');
			vi.useRealTimers();
		}
	});

	test('キーでボタンに移ったら読み終えるまで周回せず、フォーカスが外れてから待つ', async () => {
		vi.useFakeTimers();
		try {
			const world = await mountGarden();
			const button = must(chrome().querySelector<HTMLButtonElement>('button.menu-btn'));
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
			button.focus();
			await flush();
			vi.advanceTimersByTime(32_000);
			expect(world.setViewing).not.toHaveBeenCalled();
			expect(window.document.activeElement).toBe(button);
			button.blur();
			vi.advanceTimersByTime(14_999);
			expect(world.setViewing).not.toHaveBeenCalled();
			vi.advanceTimersByTime(1);
			expect(world.setViewing).toHaveBeenCalledExactlyOnceWith(true);
		} finally {
			vi.useRealTimers();
		}
	});

	test('動き軽減の解除前にキーでメニューに移っていたら、解除後もフォーカスを奪わない', async () => {
		vi.useFakeTimers();
		const saved = Object.getOwnPropertyDescriptor(prefer.r, 'animation');
		const animation = ref(false);
		prefer.r.animation = animation;
		try {
			const world = await mountGarden();
			const button = must(chrome().querySelector<HTMLButtonElement>('button.menu-btn'));
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
			button.focus();
			animation.value = true;
			await flush();
			vi.advanceTimersByTime(15_001);
			expect(world.setViewing).not.toHaveBeenCalled();
			expect(window.document.activeElement).toBe(button);
			button.blur();
			vi.advanceTimersByTime(15_001);
			expect(world.setViewing).toHaveBeenCalledExactlyOnceWith(true);
		} finally {
			if (saved) Object.defineProperty(prefer.r, 'animation', saved);
			else Reflect.deleteProperty(prefer.r, 'animation');
			vi.useRealTimers();
		}
	});

	test.each(['戻す', '無効', '別の操作中'])('自動周回からEscで戻るときのフォーカス（%s）', async state => {
		vi.useFakeTimers();
		try {
			const world = await mountGarden();
			const button = must(chrome().querySelector<HTMLButtonElement>('button.menu-btn'));
			button.focus();
			vi.advanceTimersByTime(15_001);
			expect(world.setViewing).toHaveBeenCalledExactlyOnceWith(true);
			world.events.emit('viewingChanged', { active: true });
			await flush();
			const shield = must(part<HTMLButtonElement>(host, 'viewShield'));
			expect(window.document.activeElement).toBe(shield);
			shield.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			expect(world.setViewing).toHaveBeenLastCalledWith(false);
			if (state === '無効') button.setAttribute('inert', '');
			if (state === '別の操作中') must(tourButton()).focus();
			world.events.emit('viewingChanged', { active: false });
			await flush();
			expect(window.document.activeElement).toBe(state === '戻す' ? button : state === '無効' ? window.document.body : tourButton());
		} finally {
			vi.useRealTimers();
		}
	});

	test('アプリの動き軽減を起動時と変更時に景色へ渡す。双眼鏡は使え、自動周回は解除から15秒待つ', async () => {
		vi.useFakeTimers();
		const saved = Object.getOwnPropertyDescriptor(prefer.r, 'animation');
		const animation = ref(false);
		prefer.r.animation = animation;
		try {
			const world = await mountGarden();
			expect(world.start.mock.calls[0][0].reduceMotion).toBe(true);
			vi.advanceTimersByTime(30_100);
			expect(world.setViewing).not.toHaveBeenCalled();
			must(tourButton()).click();
			expect(world.setViewing).toHaveBeenCalledExactlyOnceWith(true);
			world.events.emit('viewingChanged', { active: true });
			await flush();
			world.events.emit('viewingChanged', { active: false, capture: true });
			await flush();
			expect(window.document.activeElement).toBe(tourButton());
			world.setViewing.mockClear();
			animation.value = true;
			await flush();
			expect(world.setReduceMotion).toHaveBeenLastCalledWith(false);
			vi.advanceTimersByTime(14_999);
			expect(world.setViewing).not.toHaveBeenCalled();
			vi.advanceTimersByTime(1);
			expect(world.setViewing).toHaveBeenCalledExactlyOnceWith(true);
			world.events.emit('viewingChanged', { active: true });
			await flush();
			animation.value = false;
			await flush();
			expect(world.setReduceMotion).toHaveBeenLastCalledWith(true);
			expect(world.setViewing).toHaveBeenLastCalledWith(false);
			world.events.emit('viewingChanged', { active: false });
			await flush();
			vi.advanceTimersByTime(30_000);
			expect(world.setViewing).toHaveBeenCalledTimes(2);
		} finally {
			if (saved) Object.defineProperty(prefer.r, 'animation', saved);
			else Reflect.deleteProperty(prefer.r, 'animation');
			vi.useRealTimers();
		}
	});

	test('OSとアプリのいずれかで動きを減らす間は自動周回を止める。破棄時は変更の監視を外す', async () => {
		vi.useFakeTimers();
		const saved = Object.getOwnPropertyDescriptor(prefer.r, 'animation');
		const animation = ref(true);
		prefer.r.animation = animation;
		const original = window.matchMedia.bind(window);
		const motion = '(prefers-reduced-motion: reduce)';
		const query = original(motion);
		const media = vi.spyOn(window, 'matchMedia').mockImplementation(q => q === motion ? query : original(q));
		try {
			const world = await mountGarden();
			expect(world.start.mock.calls[0][0].reduceMotion).toBe(false);
			const change = (matches: boolean) => {
				Object.defineProperty(query, 'matches', { configurable: true, value: matches });
				query.dispatchEvent(new Event('change'));
			};
			vi.advanceTimersByTime(14_000);
			change(true);
			await flush();
			expect(world.setReduceMotion).toHaveBeenLastCalledWith(true);
			vi.advanceTimersByTime(30_000);
			animation.value = false;
			change(false);
			await flush();
			vi.advanceTimersByTime(30_000);
			expect(world.setViewing).not.toHaveBeenCalled();
			animation.value = true;
			await flush();
			vi.advanceTimersByTime(15_000);
			expect(world.setViewing).toHaveBeenCalledExactlyOnceWith(true);
			expect(world.setReduceMotion.mock.calls).toEqual([[true], [false]]);
			unmount();
			change(true);
			await flush();
			expect(world.setReduceMotion).toHaveBeenCalledTimes(2);
		} finally {
			media.mockRestore();
			if (saved) Object.defineProperty(prefer.r, 'animation', saved);
			else Reflect.deleteProperty(prefer.r, 'animation');
			vi.useRealTimers();
		}
	});

	const gardenTime = (world: FakeWorld, ms: number, onFire = 1) => {
		for (let t = 0; t < ms; t += 100) {
			world.events.emit('frame', { dt: 100, floor: 3, onFire, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
		}
	};

	test('初回は共通のポップアップと扉を待ち、双眼鏡を見せてからスワイプを案内する。次回は繰り返さない', async () => {
		const world = await mountGarden();
		const swipe = () => must(host.querySelector<HTMLElement>('.swipe-tip'));
		expect(tourButton()?.getAttribute('aria-label')).toBe('街を眺める');
		expect(tourButton()?.querySelector('.ti-binoculars')).not.toBeNull();
		popups.value.push({ id: 1, component: {}, props: {}, events: {} });
		try {
			gardenTime(world, 9000);
			await flush();
			expect(tourTip()).toBeNull();
			expect(swipe().hidden).toBe(true);
		} finally {
			popups.value.splice(0);
		}
		gardenTime(world, 2000);
		world.events.emit('rideStarted', { to: 3, boot: true });
		gardenTime(world, 9000);
		world.events.emit('rideEnded', {});
		gardenTime(world, 2100);
		await flush();
		expect(tourTip()).toBeNull();
		gardenTime(world, 100);
		await flush();
		expect(tourTip()?.textContent).toContain('双眼鏡をタップすると');
		expect(tourButton()?.getAttribute('aria-describedby')).toBe('v-tour-tip');
		gardenTime(world, 6000);
		await flush();
		expect(swipe().hidden).toBe(true);
		must(host.querySelector<HTMLButtonElement>('.tour-tip button')).click();
		await flush();
		expect(tourTip()).toBeNull();
		expect(window.document.activeElement).toBe(tourButton());
		gardenTime(world, 2600);
		await flush();
		expect(swipe().hidden).toBe(false);
		expect(swipe().querySelector('.ti-plant-2')).not.toBeNull();
		expect(swipe().querySelector('.ti-campfire')).toBeNull();
		unmount();
		host.remove();
		const again = await mountGarden();
		gardenTime(again, 3000);
		await flush();
		expect(tourTip()).toBeNull();
		expect(swipe().hidden).toBe(false);
	});

	test('手動でも投稿欄の双眼鏡で周回し、閉じると同じボタンへ戻る。投稿も案内も出さない', async () => {
		vStorage.setItem('campfire-mock:prefs', '{"floor":3,"roofTour":"manual"}');
		const world = mount();
		world.events.emit('bootFrame', frame({ floor: 3, phase: 'done', shown: 1, fade: 1, numeralLit: true }));
		await flush();
		const button = must(tourButton());
		button.focus();
		button.click();
		await flush();
		expect(world.setViewing).toHaveBeenCalledExactlyOnceWith(true);
		expect(host.querySelector('.chat.collapsed')).not.toBeNull();
		expect(vStorage.getItem('campfire-mock:tour-tip')).toBe('seen');
		world.events.emit('viewingChanged', { active: true });
		await flush();
		must(host.querySelector<HTMLButtonElement>('button[aria-label="空中庭園へ戻る"]')).click();
		expect(world.setViewing).toHaveBeenLastCalledWith(false);
		world.events.emit('viewingChanged', { active: false });
		await flush();
		expect(window.document.activeElement).toBe(button);
		gardenTime(world, 2300);
		await flush();
		expect(tourTip()).toBeNull();
		expect(loadPrefs(vStorage).roofTour).toBe('manual');
		world.events.emit('floorArrived', { floor: 1, quiet: false });
		await flush();
		expect(tourButton()).toBeNull();
		expect(scene().getAttribute('aria-label')).toBe('焚き火のあるバルコニーの景色');
	});

	test('双眼鏡を隠したり別ページを開いたりしている間は既読にしない。表示中は自動周回も待つ', async () => {
		vi.useFakeTimers();
		try {
			vStorage.setItem('campfire-mock:swipe-tip', 'seen');
			const world = await mountGarden();
			must(host.querySelector<HTMLButtonElement>('.chat-hide')).click();
			await flush();
			gardenTime(world, 7000);
			expect(vStorage.getItem('campfire-mock:tour-tip')).toBeNull();
			must(host.querySelector<HTMLButtonElement>('.chat-show')).click();
			await flush();
			gardenTime(world, 3000, 0);
			gardenTime(world, 2300);
			await flush();
			expect(tourTip()).not.toBeNull();
			vi.advanceTimersByTime(16000);
			expect(world.setViewing).not.toHaveBeenCalled();
			gardenTime(world, 8500);
			await flush();
			expect(tourTip()).toBeNull();
			vi.advanceTimersByTime(15000);
			expect(world.setViewing).toHaveBeenCalledExactlyOnceWith(true);
		} finally {
			vi.useRealTimers();
		}
	});

	test('HATARIA の席は顔や名前を押しても開かず、ⓘ からその人のカードを開く', async () => {
		const world = await mountGarden();
		expect(scene().getAttribute('aria-label')).toBe('HATARIAの空中庭園の景色');
		world.events.emit('frame', { dt: 16, floor: 3, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
		expect(world.seatAnchor).toHaveBeenCalledWith('a');
		const seats = must(host.querySelector('#v-hataria-seats'));
		const card = () => host.querySelector('#v-cards .person-card');
		must(seats.querySelector('canvas')).click();
		must(seats.querySelector('span')).click();
		await flush();
		expect(card()).toBeNull();
		expect(world.setViewing).not.toHaveBeenCalled();
		must(seats.querySelector('button')).click();
		await flush();
		expect(card()?.getAttribute('aria-label')).toBe('Ann のカード');
	});

	test('初回のスワイプ案内を放置しても、案内が出てから15秒待って周回する。案内を操作中は待つ', async () => {
		vi.useFakeTimers();
		try {
			vStorage.setItem('campfire-mock:tour-tip', 'seen');
			const world = await mountGarden();
			vi.advanceTimersByTime(12000);
			gardenTime(world, 2600);
			await flush();
			const close = must(host.querySelector<HTMLButtonElement>('.swipe-tip-close'));
			expect(must(host.querySelector<HTMLElement>('.swipe-tip')).hidden).toBe(false);
			vi.advanceTimersByTime(14999);
			expect(world.setViewing).not.toHaveBeenCalled();
			close.focus();
			vi.advanceTimersByTime(15000);
			expect(world.setViewing).not.toHaveBeenCalled();
			expect(vStorage.getItem('campfire-mock:swipe-tip')).toBeNull();
			tourButton()?.focus();
			vi.advanceTimersByTime(14999);
			expect(world.setViewing).not.toHaveBeenCalled();
			vi.advanceTimersByTime(1);
			expect(world.setViewing).toHaveBeenCalledExactlyOnceWith(true);
			expect(vStorage.getItem('campfire-mock:swipe-tip')).toBe('seen');
		} finally {
			vi.useRealTimers();
		}
	});

	test('屋上は操作が15秒途切れると周回し、鑑賞中は二重に開始しない', async () => {
		vi.useFakeTimers();
		try {
			const world = await mountGarden();
			vi.advanceTimersByTime(12_000);
			window.dispatchEvent(new Event('pointermove'));
			vi.advanceTimersByTime(14_999);
			expect(world.setViewing).not.toHaveBeenCalled();
			vi.advanceTimersByTime(1);
			expect(world.setViewing).toHaveBeenCalledExactlyOnceWith(true);
			world.events.emit('viewingChanged', { active: true });
			await flush();
			vi.advanceTimersByTime(30_000);
			expect(world.setViewing).toHaveBeenCalledTimes(1);
		} finally {
			vi.useRealTimers();
		}
	});

	test('屋上のメニューと手動設定は自動周回を止め、背景を押す操作は残す', async () => {
		vi.useFakeTimers();
		try {
			const world = await mountGarden();
			const menu = must(chrome().querySelector<HTMLButtonElement>('button.menu-btn'));
			menu.click();
			await flush();
			vi.advanceTimersByTime(16_000);
			expect(world.setViewing).not.toHaveBeenCalled();
			must(chrome().querySelector<HTMLButtonElement>('.mn-band[aria-label="屋上の周回"] button:last-child')).click();
			menu.click();
			await flush();
			expect(loadPrefs(vStorage).roofTour).toBe('manual');
			vi.advanceTimersByTime(32_000);
			expect(world.setViewing).not.toHaveBeenCalled();
			chrome().classList.remove('idle');
			tapScene(world);
			expect(world.setViewing).toHaveBeenCalledExactlyOnceWith(true);
		} finally {
			vi.useRealTimers();
		}
	});

	test('HATARIA の背景を軽く押すと鑑賞に入り、帰還の 500ms は連打しても元の席へ戻れる', async () => {
		vi.useFakeTimers();
		try {
			const world = await mountGarden();
			tapScene(world, false);
			chrome().classList.add('idle');
			tapScene(world);
			chrome().classList.remove('idle');
			expect(world.setViewing).not.toHaveBeenCalled();
			tapScene(world);
			expect(world.setViewing).toHaveBeenCalledExactlyOnceWith(true);
			expect(hidden()).toBe(false);
			world.events.emit('viewingChanged', { active: true });
			await flush();
			const shield = must(part<HTMLButtonElement>(host, 'viewShield'));
			expect(window.document.activeElement).toBe(shield);
			expect(host.querySelector('#v-hataria-seats')).toBeNull();
			const drawImage = vi.fn();
			Object.defineProperty(must(shield.querySelector('canvas')), 'getContext', { value: () => ({ drawImage }) });
			shield.click();
			expect(world.setViewing).toHaveBeenLastCalledWith(false);
			world.events.emit('viewingChanged', { active: false, capture: true });
			expect(drawImage).toHaveBeenCalledExactlyOnceWith(scene(), 0, 0);
			await vi.advanceTimersByTimeAsync(499);
			expect(part(host, 'viewShield')).toBe(shield);
			shield.click();
			shield.click();
			expect(world.setViewing.mock.calls.filter(([on]) => on)).toHaveLength(1);
			await vi.advanceTimersByTimeAsync(1);
			expect(part(host, 'viewShield')).toBeNull();
			expect(host.querySelector('#v-hataria-seats button')?.getAttribute('aria-label')).toBe('Ann のカード');
			expect(presenceChannel().sent.filter(([type]) => type === 'join')).toHaveLength(1);
		} finally {
			vi.useRealTimers();
		}
	});

	test('軽い押しの sceneTap で html に chrome-hidden が付き、どこかを押すかキーで外れる。軽くない押しでは隠さない', async () => {
		const world = mount();
		tapScene(world, false);
		expect(hidden()).toBe(false);
		tapScene(world);
		expect(hidden()).toBe(true);
		window.document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
		expect(hidden()).toBe(false);
		tapScene(world);
		expect(hidden()).toBe(true);
		window.document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }));
		expect(hidden()).toBe(false);
	});

	test('2F でも同じ（書斎の空いた所の軽い押し）', async () => {
		const world = mount();
		world.events.emit('floorArrived', { floor: 2, quiet: true });
		await flush();
		tapScene(world);
		expect(hidden()).toBe(true);
	});

	test('選び板が開いているときの押しは、閉じるだけで、まわりは隠さない', async () => {
		const world = mount();
		world.events.emit('fireTap', {});
		await flush();
		tapScene(world);
		await flush();
		expect(chrome().querySelector(':scope > .fire-picker')!.classList.contains('on')).toBe(false);
		expect(hidden()).toBe(false);
	});

	test('人の一覧・設定の板（右上の島）・投稿のカード・入力バーを広げている・薄れている間の押しでは隠さない', async () => {
		mocks.me = { ...ME, username: 'me', name: 'わたし' };
		const sender = { id: 'u1', username: 'alice', host: null, name: 'Alice', avatarUrl: null };
		mocks.api.mockImplementation(async (endpoint: string) => (endpoint === 'notes/show'
			? { id: 'n1', createdAt: new Date().toISOString(), userId: 'u1', user: sender, text: 'こんばんは', cw: null, visibility: 'public', localOnly: false, reactions: {}, reactionEmojis: {}, myReaction: null, repliesCount: 0, renoteCount: 0, files: [], renote: null }
			: endpoint === 'get-online-users-count' ? { count: 0 }
			: endpoint === 'hata/ui-v/online-users' ? { users: [] }
			: []));
		const world = mount();
		const actions = mocks.injected!.actions as VActions;
		const stays = async (label: string, open: () => void | Promise<void>, shut: () => void | Promise<void>) => {
			await open();
			await flush();
			tapScene(world);
			expect(hidden(), label).toBe(false);
			await flush();
			await shut();
			await flush();
			tapScene(world);
			expect(hidden(), `${label}（閉じたあと）`).toBe(true);
			window.document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'a' }));
		};
		// 景色を押すと、その押しで閉じるものもある（閉じていなければ閉じる）
		const shutBy = (btn: () => HTMLButtonElement) => () => { if (btn().getAttribute('aria-expanded') === 'true') btn().click(); };
		const peopleBtn = () => chrome().querySelector<HTMLButtonElement>('.lc-row > button.lc-people')!;
		await stays('人の一覧', () => peopleBtn().click(), shutBy(peopleBtn));
		const menuBtn = () => chrome().querySelector<HTMLButtonElement>('button.menu-btn')!;
		await stays('設定の板', () => menuBtn().click(), shutBy(menuBtn));
		await stays('投稿のカード', async () => {
			actions.openNote('n1');
			await vi.waitFor(() => expect(host.querySelector('#v-cards .note-card')).not.toBeNull());
		}, async () => {
			window.document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
			await vi.waitFor(() => expect(host.querySelector('#v-cards .note-card')).toBeNull());
		});
		await stays('入力バー', () => {
			world.events.emit('frame', { dt: 16, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
			actions.openComposer();
		}, () => {
			// 本物の投稿欄の Esc：書きかけも返信の相手もなければ 1 行に戻る
			(window.document.activeElement as HTMLElement | null)?.blur();
			mocks.postForms.at(-1)!.emit('esc');
		});
		await stays('薄れている間', () => { chrome().classList.add('idle'); }, () => { chrome().classList.remove('idle'); });
	});

	test('景色の物の押しを止める窓口が world に渡り、押した瞬間に投稿欄・入力・カードが開いていれば true。火の選び板だけなら false', async () => {
		mocks.me = { ...ME, username: 'me', name: 'わたし' };
		const world = mount();
		expect(world.setTapGate).toHaveBeenCalledTimes(1);
		const gate = world.setTapGate.mock.calls[0][0] as () => boolean;
		const press = () => scene().dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
		press();
		expect(gate()).toBe(false);
		// 火の選び板だけ
		world.events.emit('fireTap', {});
		await flush();
		press();
		expect(gate()).toBe(false);
		// 投稿欄（入力バーを広げる）
		world.events.emit('frame', { dt: 16, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
		(must(mocks.injected).actions as VActions).openComposer();
		await flush();
		press();
		expect(gate()).toBe(true);
	});

	test('外したら html の chrome-hidden・chrome-quick が残らない', async () => {
		const world = mount();
		tapScene(world);
		expect(root.classList.contains('chrome-quick')).toBe(true);
		unmount();
		expect(hidden()).toBe(false);
		expect(root.classList.contains('chrome-quick')).toBe(false);
	});
});

describe('低スペックの警告（data/low-spec-flow.ts と VLowSpecDialog のつなぎ）', () => {
	const KEY = 'hataUiV:hatabonfire-low-spec';
	/** 出ている（消え始めていない）低スペックの警告の幕 */
	const lowSpec = () => [...host.querySelectorAll<HTMLElement>('.ls-veil')].find(v => !v.classList.contains('leaving') && v.textContent!.includes('この UI はお使いの端末では非推奨です')) ?? null;
	const button = (label: string) => [...lowSpec()!.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === label)!;
	const gone = () => vi.waitFor(() => expect(host.querySelector('.ls-veil')).toBeNull());

	test('前に警告を出した端末でも、起動の前には窓を出さずに景色を始め、猶予のあとで見直す回にする。まだ遅ければ使っている間と同じく窓を出す', async () => {
		window.localStorage.setItem(KEY, '1');
		const world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		expect(world.start.mock.calls[0][0].lowSpecRecheck).toBe(true);
		expect(lowSpec()).toBeNull();
		expect(host.querySelector<HTMLElement>('#v-scene')!.inert).toBe(false);
		// 見直しても遅かったら（景色の lowSpec）、使っている間と同じ窓を出す
		world.events.emit('lowSpec', {});
		await vi.waitFor(() => expect(lowSpec()).not.toBeNull());
		button('このまま使う').click();
		await gone();
		expect(world.resumeAfterLowSpec).toHaveBeenCalledTimes(1);
	});

	test('使っている間：景色の lowSpec で窓を出し、端末に覚える。選ぶまで動かし直さず、選ぶと resumeAfterLowSpec。その回で 2 度目は出さない', async () => {
		const world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		world.events.emit('lowSpec', {});
		await nextTick();
		expect(lowSpec()).not.toBeNull();
		expect(window.localStorage.getItem(KEY)).toBe('1');
		expect(world.resumeAfterLowSpec).not.toHaveBeenCalled();
		// Esc の積み重ねに入れない（Esc では閉じない。選ぶまで残る）
		expect(escStack.size).toBe(0);
		window.document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
		await nextTick();
		expect(lowSpec()).not.toBeNull();
		button('このまま使う').click();
		expect(world.resumeAfterLowSpec).toHaveBeenCalledTimes(1);
		expect(mocks.popup).not.toHaveBeenCalled();
		await gone();
		world.events.emit('lowSpec', {});
		await nextTick();
		expect(host.querySelector('.ls-veil')).toBeNull();
		// 景色は止まっているので、すぐ動かし直す
		expect(world.resumeAfterLowSpec).toHaveBeenCalledTimes(2);
	});

	test('使っている間の「ほかの UI に切り替える」は、景色を動かし直して UI の選択画面を開く', async () => {
		const world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		world.events.emit('lowSpec', {});
		await nextTick();
		button('ほかの UI に切り替える').click();
		expect(world.resumeAfterLowSpec).toHaveBeenCalledTimes(1);
		expect(mocks.popup).toHaveBeenCalledTimes(1);
	});

	test('窓が出ている間は（消えていく間も）、景色の軽い押しでまわりを隠さない', async () => {
		const world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		world.events.emit('lowSpec', {});
		await nextTick();
		button('このまま使う').click();
		await nextTick();
		// 消えていく幕は押しを通す
		host.querySelector('#v-scene')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
		world.events.emit('sceneTap', { light: true });
		expect(window.document.documentElement.classList.contains('chrome-hidden')).toBe(false);
	});
});

describe('調べる板（VDebug。開発のとき＝_DEV_ だけ、?debug=1 で出す）', () => {
	const panel = () => host.querySelector<HTMLElement>('#v-debug');
	const debugButton = (start: string) => [...panel()!.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent!.startsWith(start))!;
	const settle = async () => {
		for (let i = 0; i < 6; i++) await nextTick();
		await new Promise(r => window.setTimeout(r, 30));
	};

	afterEach(() => {
		vi.unstubAllGlobals();
		window.history.replaceState(null, '', '/');
	});

	test('開発のときに ?debug=1 で開くと出る。?debug=1 がなければ出さない', async () => {
		window.history.replaceState(null, '', '/?debug=1');
		mount();
		await vi.waitFor(() => expect(panel()).not.toBeNull());
		unmount();
		host.remove();
		window.history.replaceState(null, '', '/');
		mount();
		await settle();
		expect(panel()).toBeNull();
	});

	test('本番（_DEV_ が偽）では、?debug=1 でも出さない', async () => {
		vi.stubGlobal('_DEV_', false);
		window.history.replaceState(null, '', '/?debug=1');
		mount();
		await settle();
		expect(panel()).toBeNull();
	});

	test('2F に入れるロールの切り替えは、画面の見え方だけを変える（操作盤の鍵と景色の setUpperAllowed。サーバーには何も送らない）', async () => {
		mocks.me = { ...ME, username: 'me', name: 'わたし', policies: { canUseHatabonfireUpperFloor: true } };
		window.history.replaceState(null, '', '/?debug=1');
		const world = mount();
		await vi.waitFor(() => expect(panel()).not.toBeNull());
		const ev2 = () => host.querySelector<HTMLButtonElement>('#elevator-panel button.ev-btn[data-floor="2"]')!;
		expect(debugButton('2F に入れるロール').textContent).toBe('2F に入れるロール：あり');
		expect(ev2().classList.contains('locked')).toBe(false);
		const sent = presenceChannel().sent.length;
		const calls = mocks.api.mock.calls.length;
		debugButton('2F に入れるロール').click();
		await nextTick();
		expect(debugButton('2F に入れるロール').textContent).toBe('2F に入れるロール：なし');
		expect(world.setUpperAllowed).toHaveBeenLastCalledWith(false);
		expect(ev2().classList.contains('locked')).toBe(true);
		debugButton('2F に入れるロール').click();
		await nextTick();
		expect(debugButton('2F に入れるロール').textContent).toBe('2F に入れるロール：あり');
		expect(world.setUpperAllowed).toHaveBeenLastCalledWith(true);
		expect(presenceChannel().sent.length).toBe(sent);
		expect(mocks.api.mock.calls.length).toBe(calls);
	});

	test('「低スペックの警告」は景色の showLowSpec({ remember: false }) を呼び、覚えずに窓を出す', async () => {
		window.history.replaceState(null, '', '/?debug=1');
		const world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		await vi.waitFor(() => expect(panel()).not.toBeNull());
		const showLowSpec = vi.fn((_o: { remember: boolean }) => world.events.emit('lowSpec', {}));
		world.internals = { showLowSpec };
		debugButton('低スペックの警告').click();
		await nextTick();
		expect(showLowSpec).toHaveBeenCalledExactlyOnceWith({ remember: false });
		expect(host.querySelector('.ls-veil')).not.toBeNull();
		expect(window.localStorage.getItem('hataUiV:hatabonfire-low-spec')).toBeNull();
		// 窓の外（調べる板も）は押せない
		expect(panel()!.inert).toBe(true);
	});
});

describe('設定の画面との口（data/live.ts の liveV）', () => {
	const KEY = 'hataUiV:campfire-mock:prefs';
	const store = (value: unknown) => window.localStorage.setItem(KEY, JSON.stringify(value));
	const liveNow = () => must(liveV.value);
	const RING: VRingEntry[] = [{ uid: 'fire', kind: 'fire' }, { uid: 'home', kind: 'home' }, { uid: 'todo', kind: 'todo' }];

	test('開いている間だけ置く。外れたら null に戻す', () => {
		expect(liveV.value).toBeNull();
		mount();
		expect(liveV.value).not.toBeNull();
		unmount();
		expect(liveV.value).toBeNull();
	});

	test('先に外れる古い画面は、あとから開いた画面の口を消さない', () => {
		mount();
		const old = must(app);
		const oldHost = host;
		mount();
		const current = liveV.value;
		old.unmount();
		oldHost.remove();
		expect(liveV.value).toBe(current);
	});

	test('ほかのタブで変えた値を、天気だけの変更で消さない。止めていない間の時刻も、保存されている物を残す', async () => {
		const world = mount();
		store({ ...DEFAULT_PREFS, volume: 0.3, time: { mode: 'fixed', hour: 6 } });
		liveNow().apply({ weather: 'rainLight' });
		expect(loadPrefs(vStorage)).toEqual({ ...DEFAULT_PREFS, volume: 0.3, time: { mode: 'fixed', hour: 6 }, weather: 'rainLight' });
		expect(world.setPrefs).toHaveBeenCalledTimes(1);
		liveNow().apply({ time: { mode: 'cycle', hour: 21 } });
		expect(loadPrefs(vStorage).time).toEqual({ mode: 'cycle', hour: 6 });
		liveNow().apply({ time: { mode: 'fixed', hour: 21 } });
		expect(loadPrefs(vStorage).time).toEqual({ mode: 'fixed', hour: 21 });
	});

	test.each([
		['何も無い', null],
		['前の版のお気に入りだけ', { favorites: ['a', 'b'], sound: false }],
		['壊れた値が混じる', { volume: 9, weather: 'fog', time: { mode: 'x', hour: 99 }, pages: 'x', extra: 1, floor: 2 }],
	])('1 つ変えたあとの保存は、画面の値を丸ごと書いていたときと同じ（%s）', (_, value) => {
		if (value != null) store(value);
		else window.localStorage.removeItem(KEY);
		const before = loadPrefs(vStorage);
		mount();
		// 起動だけでは書かない
		expect(window.localStorage.getItem(KEY)).toBe(value == null ? null : JSON.stringify(value));
		liveNow().apply({ olive: 'off' });
		expect(JSON.parse(window.localStorage.getItem(KEY)!)).toEqual({ ...before, olive: 'off' });
	});

	test('保存できなくても投げず、画面では使い続ける。保存できるようになったら、その分も書く', () => {
		const world = mount();
		const set = vi.spyOn(vStorage, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
		try {
			expect(() => liveNow().apply({ hatakyu: false })).not.toThrow();
		} finally {
			set.mockRestore();
		}
		expect(liveNow().prefs.hatakyu).toBe(false);
		expect(world.setPrefs).toHaveBeenLastCalledWith(expect.objectContaining({ hatakyu: false }));
		expect(loadPrefs(vStorage).hatakyu).toBe(true);
		liveNow().apply({ olive: 'off' });
		expect(loadPrefs(vStorage)).toMatchObject({ hatakyu: false, olive: 'off' });
	});

	test('音・音量・タイムライン・画質・姿は、メニューと同じ口へ渡る', async () => {
		const world = mount();
		liveNow().apply({ volume: 0.3 });
		expect(world.setSound).toHaveBeenLastCalledWith(true, 0.3);
		liveNow().apply({ sound: false });
		expect(world.setSound).toHaveBeenLastCalledWith(false, 0.3);
		expect(loadPrefs(vStorage)).toMatchObject({ sound: false, volume: 0.3 });
		liveNow().apply({ capsuleTimeline: 'social' });
		await nextTick();
		expect(world.setCapsuleTimeline).toHaveBeenLastCalledWith('social');
		expect(loadPrefs(vStorage).capsuleTimeline).toBe('social');
		expect(world.setPrefs).not.toHaveBeenCalled();
		liveNow().setQuality({ tier: 'low', custom: null });
		expect(world.setQuality).toHaveBeenLastCalledWith({ tier: 'low', custom: null });
		expect(liveNow().quality.value).toBeNull();
		const state = qualityFor(null, 'medium') as VQualityState;
		world.events.emit('qualityChanged', { state });
		expect(liveNow().quality.value).toEqual(state);
		liveNow().hidden.value = true;
		await vi.waitFor(() => expect(presenceChannel().sent.filter(([type]) => type === 'join').at(-1)?.[1]).toMatchObject({ hidden: true }));
	});

	test('今の階の輪を替えると、臨時のページを残し、見ていたページが消えたら焚き火へ回る', () => {
		const world = mount();
		const temp: VRingEntry = { uid: 'tmp-1', kind: 'app', app: 'x', temp: true, from: 'home' };
		world.events.emit('ringChanged', { floor: 1, ring: [RING[0], RING[1], temp, RING[2]], index: 3 });
		liveNow().apply({ pages: [RING[0], RING[1]] });
		expect(world.setRing).toHaveBeenLastCalledWith(1, [RING[0], RING[1], temp]);
		expect(loadPrefs(vStorage).pages).toEqual([RING[0], RING[1]]);
		expect(world.goToPage).toHaveBeenLastCalledWith('fire');
		world.goToPage.mockClear();
		// ほかの階の輪は、今のページに触らない
		const upper = [{ uid: 'study', kind: 'study' }, { uid: 'cal', kind: 'cal' }];
		liveNow().apply({ pagesUpper: upper });
		expect(world.setRing).toHaveBeenLastCalledWith(2, upper);
		expect(loadPrefs(vStorage)).toMatchObject({ pages: [RING[0], RING[1]], pagesUpper: upper });
		expect(world.goToPage).not.toHaveBeenCalled();
	});
});
