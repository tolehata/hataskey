/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { DEFAULT_PREFS } from './virtual/logic/prefs.js';
import Virtual from './virtual.vue';
import type { App, Ref } from 'vue';
import type { PageMetadata } from '@/page.js';
import type { VBootFrame, VEmitter, VWorldEvents } from './virtual/world-types.js';
import type { VActions } from './virtual/inject.js';
import MkUISetupStub from '@/components/MkUISetup.vue';
import { mainRouter } from '@/router.js';

type FakeWorld = {
	events: VEmitter<VWorldEvents>;
	internals: null;
	start: ReturnType<typeof vi.fn>;
	dispose: ReturnType<typeof vi.fn>;
	goToPage: ReturnType<typeof vi.fn>;
};

const mocks = vi.hoisted(() => ({
	world: null as FakeWorld | null,
	popup: vi.fn((..._args: unknown[]) => ({ dispose: () => {} })),
	injected: null as { world: unknown; actions: unknown } | null,
	receiver: null as ((getter: () => PageMetadata) => void) | null,
	metadata: null as Ref<PageMetadata | null> | null,
	me: { policies: { canUseHatabonfireUpperFloor: false } } as { policies: { canUseHatabonfireUpperFloor: boolean } } | null,
}));

// 景色は描き手を立ち上げずに、知らせの入れ物だけを持つ偽物にする
vi.mock('./virtual/world.js', async () => {
	const { createEmitter } = await import('./virtual/world-events.js');
	return {
		createWorld: () => {
			const world: FakeWorld = {
				events: createEmitter<VWorldEvents>(),
				internals: null,
				start: vi.fn(async () => {}),
				dispose: vi.fn(),
				goToPage: vi.fn(() => true),
			};
			mocks.world = world;
			return world;
		},
	};
});
vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
vi.mock('@/os.js', () => ({ popup: mocks.popup }));
vi.mock('@/components/MkUISetup.vue', () => ({ default: { name: 'MkUISetupStub', render: () => null } }));
vi.mock('@@/js/config.js', async importOriginal => ({ ...await importOriginal<typeof import('@@/js/config.js')>(), instanceName: 'Test instance' }));
vi.mock('@/router.js', async () => {
	const { ref } = await import('vue');
	return { mainRouter: { currentRoute: ref({ path: '/' }) } };
});
vi.mock('@/page.js', () => ({
	provideMetadataReceiver: (receiver: typeof mocks.receiver) => { mocks.receiver = receiver; },
	provideReactiveMetadata: (metadata: Ref<PageMetadata | null>) => { mocks.metadata = metadata; },
}));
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
let host = window.document.createElement('div');
let originalTitle: string;

function mount(path = '/') {
	mainRouter.currentRoute.value = { path } as typeof mainRouter.currentRoute.value;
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
	mocks.me = { policies: { canUseHatabonfireUpperFloor: false } };
	window.localStorage.clear();
});
afterEach(() => {
	unmount();
	host.remove();
	window.document.title = originalTitle;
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
		expect(part(boot, 'boot-note')?.textContent).toBe('火を起こしています…');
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

	test('2F で始めるときと、2F を組めずに 1F に替えたときの字', async () => {
		const world = mount();
		world.events.emit('bootFrame', frame({ floor: 2 }));
		await nextTick();
		expect(part(host, 'boot-note')?.textContent).toBe('ランプを灯しています…');
		world.events.emit('bootFrame', frame({ floor: 1 }));
		await nextTick();
		expect(part(host, 'boot-note')?.textContent).toBe('火を起こしています…');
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

	test('既定の選択と 1F で景色を始め、景色と窓口を配り、外すと片付ける', async () => {
		const world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		const o = world.start.mock.calls[0][0];
		const canvas = host.querySelector('canvas#v-scene');
		expect(canvas?.getAttribute('aria-label')).toBe('焚き火のあるバルコニーの景色');
		expect(o.canvas).toBe(canvas);
		expect(o.css3d).toBe(host.querySelector('#v-css3d'));
		expect(o.capsuleLayer).toBe(host.querySelector('#v-capsules'));
		expect(host.querySelector('#v-chrome')).not.toBeNull();
		expect(o.prefs).toEqual(DEFAULT_PREFS);
		expect(o.floor).toBe(1);
		// 画質・低スペックの覚えも端末に（hataUiV: の頭が付く）
		o.storage.setItem('k', '1');
		expect(window.localStorage.getItem('hataUiV:k')).toBe('1');
		// 前に低スペックの警告を出した端末か（Task 31 が埋める。今は出していない）
		expect(o.lowSpecRecheck).toBe(false);
		expect(mocks.injected?.world).toBe(world);
		const actions = mocks.injected!.actions as VActions;
		actions.goToPage('fire');
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
		unmount();
		expect(world.dispose).toHaveBeenCalledTimes(1);
	});

	test('端末に覚えた階は、2F に入れるロールがあるときだけ 2F で始める（なければ 1F）', async () => {
		window.localStorage.setItem('hataUiV:campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, floor: 2, sound: false }));
		mocks.me = { policies: { canUseHatabonfireUpperFloor: true } };
		let world = mount();
		await vi.waitFor(() => expect(world.start).toHaveBeenCalledTimes(1));
		expect(world.start.mock.calls[0][0].floor).toBe(2);
		// 選択も端末から読む
		expect(world.start.mock.calls[0][0].prefs.sound).toBe(false);
		unmount();
		host.remove();

		mocks.me = { policies: { canUseHatabonfireUpperFloor: false } };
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

	test('?ui=virtual と保存した virtual で ui/virtual.vue を開く', () => {
		const boot = readFileSync(resolve(process.cwd(), 'src/boot/main-boot.ts'), 'utf8');
		expect(boot).toMatch(/case 'virtual':\s*rootComponent = await import\('@\/ui\/virtual\.vue'\)\.then\(x => x\.default\);\s*break;/);
	});
});
