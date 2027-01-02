// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, h, KeepAlive, nextTick, reactive, ref } from 'vue';
import * as T from 'three';
import Studio from './index.vue';
import { ownPhoto } from './editor.js';
import { rooms } from './rooms.js';
import { prefer } from '@/preferences.js';

const fixture = vi.hoisted(() => ({ scenes: [], pick: vi.fn(), api: vi.fn(), account: { id: 'viewer' } }));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: vi.fn() }));
vi.mock('@/page.js', () => ({ definePage: vi.fn(), provideMetadataReceiver: vi.fn(), provideReactiveMetadata: vi.fn() }));
vi.mock('@/router.js', async () => ({ mainRouter: { currentRoute: (await import('vue')).ref({ path: '/sponge-studio' }), push: vi.fn() } }));
vi.mock('@/instance.js', () => ({ instance: {} }));
vi.mock('@/ui/_common_/common.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkVisitorDashboard.vue', () => ({ __esModule: true, default: { render: () => h('aside') } }));
vi.mock('@/i.js', () => ({
	get $i() {
		return fixture.account;
	},
}));
vi.mock('@/utility/hatagoes-pickers.js', () => ({ useHataGoesPickers: () => ({ selectDriveFiles: fixture.pick }) }));
vi.mock('@/utility/hatagoes-popup.js', () => ({ useHataGoesPopup: () => mountDialog }));
vi.mock('@/os.js', () => ({ claimZIndex: (priority) => priority === 'high' ? 20 : 10, popup: vi.fn() }));
vi.mock('@/preferences.js', async () => ({ prefer: { s: (await import('vue')).reactive({ animation: false, nsfw: 'respect' }) } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixture.api }));
vi.mock('@/utility/device-kind.js', () => ({ deviceKind: 'desktop' }));
// 作者名は本物の Mfm で描く。名前（plain）に出ない葉は、os・router まで読み込むので空にする。
const mfmLeaf = vi.hoisted(() => () => ({ default: { render: () => null } }));
vi.mock('@/components/global/MkUrl.vue', mfmLeaf);
vi.mock('@/components/global/MkTime.vue', mfmLeaf);
vi.mock('@/components/global/MkA.vue', mfmLeaf);
vi.mock('@/components/global/MkEmoji.vue', mfmLeaf);
vi.mock('@/components/MkLink.vue', mfmLeaf);
vi.mock('@/components/MkMention.vue', mfmLeaf);
vi.mock('@/components/MkCode.vue', mfmLeaf);
vi.mock('@/components/MkCodeInline.vue', mfmLeaf);
vi.mock('@/components/MkGoogle.vue', mfmLeaf);
vi.mock('@/components/MkSparkle.vue', mfmLeaf);
vi.mock('@/components/global/MkCustomEmoji.vue', () => ({
	default: { props: ['name', 'host'], render() { return h('img', { class: 'emoji', alt: this.name, 'data-host': this.host }); } },
}));
vi.mock('@/components/MkButton.vue', () => ({ default: { render: () => h('button', { class: 'confirm' }) } }));
vi.mock('@/components/MkInput.vue', () => ({ default: { render: () => h('input') } }));
vi.mock('@/components/MkSelect.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkDrive.vue', () => ({
	default: {
		render() {
			return h('button', { class: 'choose', onClick: () => this.$emit('changeSelectedFiles', [pendingDrive]) });
		},
	},
}));
// GPU 以外は本体のカメラと物理、編集、ゲーム、Vue の各画面を経由する。
vi.mock('./scene.js', async (original) => {
	const { StudioScene } = await original();
	return {
		StudioScene: class extends StudioScene {
			constructor(canvas) {
				if (fixture.unsupported) throw Error('WebGL unavailable');
				const captured = new Set();
				canvas.setPointerCapture = (id) => captured.add(id);
				canvas.hasPointerCapture = (id) => captured.has(id);
				canvas.releasePointerCapture = (id) => captured.delete(id);
				const scene = Object.create(StudioScene.prototype);
				Object.assign(scene, {
					canvas,
					scene: new T.Scene(),
					camera: new T.PerspectiveCamera(24, 1, 0.07, 130),
					ray: new T.Raycaster(),
					material: { setMold() {}, dispose: vi.fn() },
					water: { clear() {}, spray() {}, dispose: vi.fn() },
					lens: { dispose: vi.fn() },
					threads: { dispose: vi.fn() },
					bench: { room: { value: 0 }, floor: {}, surround: {}, dispose: vi.fn() },
					portraits: vi.fn(),
					renderer: { setDrawingBufferSize: vi.fn(), getContext: () => ({ isContextLost: () => false }) },
					render: vi.fn(),
					dispose: vi.fn(),
				});
				scene.resize();
				fixture.scenes.push(scene);
				return scene;
			}
		},
	};
});

const frames = new Map(),
	unmount = [];
let n = 0;

async function flush() {
	await nextTick();
	await nextTick();
}

async function frame() {
	const scheduled = [...frames.values()];
	frames.clear();
	for (const callback of scheduled) callback(n * 30);
	await flush();
}

async function mount({ paint = true } = {}) {
	const host = globalThis.document.createElement('div');
	globalThis.document.body.append(host);
	const show = ref(true);
	const app = createApp({ render: () => h(KeepAlive, null, () => (show.value ? h(Studio) : null)) });
	app.component('PageWithHeader', {
		props: ['actions'],
		render() {
			return h('div', [
				...this.actions?.map(action => h('button', { class: action.icon, onClick: action.handler, 'aria-label': action.text })) ?? [],
				...this.$slots.default(),
			]);
		},
	});
	app.mount(host);
	unmount.push(() => {
		app.unmount();
		host.remove();
	});
	const el = (selector) => host.querySelector(selector);

	async function click(selector) {
		const target = el(selector);
		expect(target, selector).toBeTruthy();
		target.focus();
		target.click();
		await flush();
	}

	await vi.dynamicImportSettled();
	await flush();
	if (paint) await frame();
	return { el, click, show, scene: fixture.scenes.at(-1) };
}

beforeEach(() => {
	fixture.unsupported = false;
	fixture.account = reactive({ id: 'viewer' });
	fixture.api.mockReset();
	prefer.s.nsfw = 'respect';
	vi.stubGlobal('requestAnimationFrame', (cb) => {
		frames.set(++n, cb);
		return n;
	});
	vi.stubGlobal('cancelAnimationFrame', (id) => frames.delete(id));
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new globalThis.Response(null, { status: 404 })),
	);
	vi.stubGlobal(
		'ImageData',
		class {
			constructor(data, width, height) {
				Object.assign(this, { data, width, height });
			}
		},
	);
	vi.spyOn(globalThis.HTMLCanvasElement.prototype, 'getContext').mockImplementation(function () {
		const data = (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) });
		return {
			canvas: this,
			createImageData: data,
			getImageData: (_x, _y, w, h) => data(w, h),
			drawImage: vi.fn(),
			setTransform: vi.fn(),
			fillRect: vi.fn(),
			clearRect: vi.fn(), strokeRect: vi.fn(),
			save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(),
			putImageData: vi.fn(),
			fillText: vi.fn(),
		};
	});
	vi.spyOn(globalThis.HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({
		width: 900,
		height: 700,
		top: 60,
		left: 200,
		right: 1100,
		bottom: 760,
	}));
});
afterEach(() => {
	while (unmount.length) unmount.pop()();
	fixture.scenes.length = 0;
	fixture.pick.mockReset();
	frames.clear();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

test('工房は最初の描画まで読み込みを示し、初回表示の後は再開しても出し直さない', async () => {
	const { el, show, scene } = await mount({ paint: false });
	expect(scene.render).not.toHaveBeenCalled();
	expect(el('.spongeSplash[role=status]')?.textContent).toContain('スポンジ工房');
	expect(el('.studio').getAttribute('aria-busy')).toBe('true');
	expect(el('.studio').hasAttribute('inert')).toBe(true);
	show.value = false;
	await flush();
	await frame();
	expect(scene.render).not.toHaveBeenCalled();
	show.value = true;
	await flush();
	await frame();
	expect(scene.render).toHaveBeenCalled();
	expect(el('.spongeSplash')).toBeNull();
	expect(el('.studio').hasAttribute('inert')).toBe(false);
	expect(el('.studio').getAttribute('aria-busy')).toBe('false');
	show.value = false;
	await flush();
	show.value = true;
	await flush();
	expect(el('.spongeSplash')).toBeNull();
});

test('初回の描画に失敗した工房を片付けて、読み込みをやり直せる', async () => {
	const { el, click, scene } = await mount({ paint: false });
	scene.render.mockImplementationOnce(() => { throw new Error('Failed to render'); });
	await frame();
	expect(scene.dispose).toHaveBeenCalledOnce();
	expect(el('.spongeSplash')).toBeNull();
	expect(el('.spongeLoadError[role=alert]')).toBeTruthy();
	await click('.spongeLoadError button');
	await vi.dynamicImportSettled();
	await flush();
	expect(el('.spongeSplash')).toBeTruthy();
	await frame();
	expect(el('.spongeLoadError')).toBeNull();
	expect(el('.spongeSplash')).toBeNull();
	expect(el('.studio').hasAttribute('inert')).toBe(false);
	expect(fixture.scenes.at(-1).render).toHaveBeenCalled();
});

test('2工房の道具・ヘルプ・入力が独立し、キャンセルと非表示時には投げず、再表示で復帰する', async () => {
	const a = await mount(),
		b = await mount();
	await a.click('button[data-tool=tear]');
	expect(b.el('button[data-tool=hand]').getAttribute('aria-pressed')).toBe('true');
	await a.click('.help');
	expect(a.el('.help').getAttribute('aria-expanded')).toBe('true');
	a.el('.help').dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
	await flush();
	expect(a.el('.help').getAttribute('aria-expanded')).toBe('false');
	const canvas = a.scene.canvas;
	const pointer = (type) =>
		canvas.dispatchEvent(new globalThis.PointerEvent(type, { clientX: 650, clientY: 410, button: 0, pointerId: 1 }));
	pointer('pointerdown');
	expect(a.el('.touchHints .seam').style.transform).toBe('translate(450px,350px)');
	pointer('pointercancel');
	await a.click('button[data-tool=hand]');
	const release = vi.spyOn(a.scene.world, 'release');
	pointer('pointerdown');
	expect(a.scene.world.grips.size).toBe(1);
	a.scene.render.mockClear();
	a.show.value = false;
	await flush();
	await frame();
	expect(a.scene.world.grips.size).toBe(0);
	expect(release).not.toHaveBeenCalled();
	expect(a.scene.render).not.toHaveBeenCalled();
	a.show.value = true;
	await flush();
	await frame();
	expect(a.scene.render).toHaveBeenCalled();
	unmount.pop()();
	expect(b.scene.dispose).toHaveBeenCalledOnce();
});

function point(canvas, type, pointerType, pointerId = 1, clientX = 650) {
	canvas.dispatchEvent(new globalThis.PointerEvent(type, { pointerType, pointerId, button: 0, clientX, clientY: 410 }));
}

test.each(['exception', 'silent'])('追跡を始められない指ではつかまず、水も出さない (%s)', async (mode) => {
	const { scene, click } = await mount();
	const { canvas, world } = scene;
	canvas.setPointerCapture = () => {
		if (mode === 'exception') throw new globalThis.DOMException('Stopped', 'NotFoundError');
	};
	point(canvas, 'pointerdown', 'mouse');
	expect(world.grips.size).toBe(0);
	await click('button[data-tool=wet]');
	const water = world.totals().water;
	point(canvas, 'pointerdown', 'pen');
	await frame();
	expect(world.totals().water).toBe(water);
	expect(canvas.dataset.drag).toBeUndefined();
});

test('追跡の開始通知より先にペンが離れたら投げずに放し、戻ってもつかまない', async () => {
	const { scene } = await mount();
	const { canvas, world } = scene;
	const release = vi.spyOn(world, 'release');
	point(canvas, 'pointerdown', 'pen');
	expect(world.grips.has(1)).toBe(true);
	canvas.releasePointerCapture(1);
	point(canvas, 'pointerleave', 'pen');
	expect(world.grips.size).toBe(0);
	point(canvas, 'pointermove', 'pen', 1, 730);
	expect(world.grips.size).toBe(0);
	expect(release).not.toHaveBeenCalled();
});

test('追跡を失った給水は次の描画から止め、ボタンを放した後の移動でも再開しない', async () => {
	const { scene, click } = await mount();
	const { canvas, world } = scene;
	await click('button[data-tool=wet]');
	point(canvas, 'pointerdown', 'mouse');
	const water = world.totals().water;
	expect(water).toBeGreaterThan(5);
	canvas.releasePointerCapture(1);
	await frame();
	point(canvas, 'pointermove', 'mouse', 1, 670);
	expect(world.totals().water).toBeCloseTo(water);
	expect(canvas.dataset.drag).toBeUndefined();
});

test('2本目の追跡が切れても1本目でつかみ続ける', async () => {
	const { scene } = await mount();
	const { canvas, world } = scene;
	point(canvas, 'pointerdown', 'touch');
	point(canvas, 'pointerdown', 'touch', 2, 690);
	expect(world.grips.size).toBe(2);
	canvas.releasePointerCapture(2);
	point(canvas, 'pointerleave', 'touch', 2);
	point(canvas, 'pointerleave', 'touch');
	expect([...world.grips.keys()]).toEqual([1]);
	point(canvas, 'pointerup', 'touch');
	expect(world.grips.size).toBe(0);
});

test.each(['移動', '追加'])('カメラのピンチで2本目の解除通知が届く前に指を%sする', async (action) => {
	const { scene } = await mount();
	const { canvas } = scene;
	Object.defineProperties(canvas, { clientWidth: { value: 900 }, clientHeight: { value: 700 } });
	point(canvas, 'pointerdown', 'touch', 1, 210);
	point(canvas, 'pointerdown', 'touch', 2, 360);
	expect(canvas.dataset.drag).toBe('camera');
	const zoom = scene.view.zoom;
	canvas.releasePointerCapture(2);
	// 2本目のイベントも次の物理ステップも待たない。
	const x = action === '移動' ? 230 : 210;
	if (action === '移動') point(canvas, 'pointermove', 'touch', 1, x);
	expect(scene.view.zoom).toBe(zoom);
	point(canvas, 'pointerdown', 'touch', 3, x + 100);
	point(canvas, 'pointermove', 'touch', 3, x + 200);
	expect(scene.view.zoom).toBeCloseTo(zoom * 2);
});

test('指でのフォーカスは枠とスクロールを抑える', async () => {
	const { scene } = await mount();
	const { canvas } = scene;
	const focus = vi.spyOn(canvas, 'focus');
	point(canvas, 'pointerdown', 'touch');
	expect(globalThis.document.activeElement).toBe(canvas);
	expect(focus).toHaveBeenCalledWith({ preventScroll: true, focusVisible: false });
});

test('9題から選び、試験を計量して再挑戦し、注文の編集から水運びに移っても元の型と水・視点が戻る', async () => {
	const { el, click, scene } = await mount();
	const original = scene.world;
	original.fill(21);
	scene.view = { yaw: 1, pitch: 0.39, zoom: 1.4 };
	const view = scene.saveView(),
		totals = original.totals();
	await click('.games');
	expect(el('.gameList').querySelectorAll('[data-game]')).toHaveLength(9);
	for (const [topic, prefix] of [
		['しましま浮き輪', 'しましま'],
		['肉球スタンプ', '肉球'],
		['ぴったり10 mL', 'ぴったり'],
	]) {
		const item = [...el('.gameList').querySelectorAll('.gameTopic')].find((node) => node.textContent === topic);
		const range = globalThis.document.createRange();
		range.selectNodeContents(item);
		range.setEndBefore(item.querySelector('wbr'));
		expect(range.toString()).toBe(prefix);
	}
	await click('[data-game=exam][data-level="1"]');
	scene.world.fill(38);
	await click('.gameSubmit');
	await frame();
	expect(el('.gameResult').dataset.pass).toBe('true');
	await click('.gameRetry');
	expect(scene.world.totals().water).toBeCloseTo(49);
	await click('.gameMenu');
	await click('[data-game=order][data-level="1"]');
	expect(el('.editor').dataset.stage).toBe('outline');
	await click('.editNext');
	expect(el('.editor').dataset.stage).toBe('relief');
	await click('.editNext');
	await click('.gameSubmit');
	expect(el('.gameResult').dataset.pass).toBe('false');
	await click('.gameMenu');
	await click('[data-game=water][data-level="0"]');
	scene.world.emit({ type: 'land', p: [0, 1, 0], amount: 10 });
	await click('.gameSubmit');
	await frame();
	expect(el('.gameResult').dataset.pass).toBe('true');
	await click('.gameExit');
	expect(scene.world).toBe(original);
	expect(scene.saveView()).toEqual(view);
	expect(original.totals()).toEqual(totals);
	expect(globalThis.document.activeElement).toBe(el('.games'));
}, 20000);

test('未ログインではドライブを非表示にし、選択中に閉じたら古い選択を読み込まない', async () => {
	fixture.account = null;
	const guest = await mount();
	await guest.click('.photo');
	expect(guest.el('.photoDrive')).toBeNull();
	fixture.account = { id: 'viewer' };
	const { el, click, scene } = await mount();
	const original = scene.world;
	let finish;
	fixture.pick.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	await click('.photo');
	await click('.photoDrive');
	expect(fixture.pick).toHaveBeenCalledWith({ multiple: false, returnFocusTo: el('.photoDrive'), signal: expect.anything() });
	expect(el('.editChooser').getAttribute('aria-busy')).not.toBe('true');
	await click('.editCancel');
	expect(fixture.pick.mock.calls[0][0].signal.aborted).toBe(true);
	finish([{ url: 'https://files.example.test/file.png', type: 'image/png', size: 300 }]);
	await flush();
	expect(scene.world).toBe(original);
	expect(globalThis.fetch.mock.calls.every(([url]) => !String(url).includes('file.png'))).toBe(true);
});

test('選んだドライブ写真だけを成形し、センシティブ設定を再編集にも引き継ぐ', async () => {
	const { click, el, scene } = await mount();
	const file = {
		url: 'https://files.example.test/file.png',
		type: 'image/png',
		size: 300,
		isSensitive: true,
		name: 'secret',
		id: 'secret',
	};
	fixture.pick.mockResolvedValueOnce([file]);
	const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 64, 0, 0, 0, 64]);
	vi.stubGlobal('createImageBitmap', async () => ({ width: 64, height: 64, close: vi.fn() }));
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url) =>
			url === file.url ? new globalThis.Response(png) : new globalThis.Response(null, { status: 500 }),
		),
	);
	await click('.photo');
	await click('.photoDrive');
	await vi.waitFor(() => expect(el('.editor').dataset.stage).toBe('outline'));
	expect(ownPhoto(scene.world.mold)).toBeNull();
	await click('.editNext');
	await click('.editNext');
	const mold = scene.world.mold;
	expect(ownPhoto(mold)).toEqual({ isSensitive: true });
	expect(ownPhoto({ ...mold })).toBeNull();
	expect(mold.title).not.toBe(file.name);
	await click('.renew');
	expect(ownPhoto(scene.world.mold)).toEqual({ isSensitive: true });
	await click('.photo');
	await click('.photoEdit');
	await click('.editNext');
	await click('.editNext');
	expect(ownPhoto(scene.world.mold)).toEqual({ isSensitive: true });
	expect(globalThis.fetch.mock.calls.filter(([url]) => url === file.url)).toHaveLength(1);
});

test('見本の取得中に工房から離れたときは、中断した見本だけを再表示時に読み直す', async () => {
	const { click, show } = await mount();
	const signals = [];
	vi.stubGlobal(
		'fetch',
		vi.fn((url, { signal }) => {
			signals.push(signal);
			return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
		}),
	);
	await click('.photo');
	expect(signals).toHaveLength(1);
	show.value = false;
	await flush();
	expect(signals[0].aborted).toBe(true);
	show.value = true;
	await flush();
	expect(signals).toHaveLength(2);
	expect(signals[1].aborted).toBe(false);
	await click('.editCancel');
	expect(signals[1].aborted).toBe(true);
});

test('別画面へ移った後の遅いファイル選択は、再表示後にも写真を開かない', async () => {
	const { click, show, el } = await mount();
	const read = vi.fn(async () => new ArrayBuffer(0));
	await click('.photo');
	await click('.photoChoose');
	const input = el('.photoFile');
	show.value = false;
	await flush();
	show.value = true;
	await flush();
	Object.defineProperty(input, 'files', { value: [{ size: 10, arrayBuffer: read }] });
	input.dispatchEvent(new globalThis.Event('change'));
	await flush();
	expect(read).not.toHaveBeenCalled();
});

test('実際に2片にした直後の技能検定で合格し、一覧とやり直しに反映する', async () => {
	const { click, scene, el } = await mount();
	await click('.games');
	await click('[data-game=exam][data-level="0"]');
	const w = scene.world;
	const a = w.cols[w.at(0.25, 0.5)],
		b = w.cols[w.at(0.75, 0.5)];
	expect(w.tearBetween(a, b)).toBe(true);
	for (let i = 0; i < 25 && !el('.gameResult'); i++) await frame();
	expect(el('.gameResult').dataset.pass).toBe('true');
	await click('.gameMenu');
	expect(el('[data-game=exam][data-level="0"] .gameSr')).toBeTruthy();
	await click('[data-game=exam][data-level="0"]');
	expect(scene.world.pieces()).toHaveLength(1);
});

test('描画環境がない場合は工房の操作を起動せずに案内を表示する', async () => {
	fixture.unsupported = true;
	const { el } = await mount();
	expect(el('[role=alert]').textContent).toContain('WebGL 2');
	expect(el('.spongeSplash')).toBeNull();
	expect(el('.studio').getAttribute('aria-busy')).toBe('false');
	expect(el('canvas')).toBeNull();
	expect(el('.games')).toBeNull();
	expect(frames.size).toBe(0);
});

const pendingDrive = { url: 'https://files.example.test/delayed.png', type: 'image/png', size: 100 };
const photoBytes = new Uint8Array([
	137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 64, 0, 0, 0, 64,
]);

function slowDrive() {
	let finish, signal;
	const decode = vi.fn(async () => ({ width: 64, height: 64, close: vi.fn() }));
	vi.stubGlobal('createImageBitmap', decode);
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url, options) => {
			if (url !== pendingDrive.url) return new globalThis.Response(null, { status: 404 });
			signal = options.signal;
			return new Promise((resolve) => {
				finish = () => resolve(new globalThis.Response(photoBytes));
			});
		}),
	);
	fixture.pick.mockResolvedValueOnce([pendingDrive]);
	return {
		finish: () => finish(),
		decode,
		get signal() {
			return signal;
		},
	};
}

function grabOther(other) {
	const canvas = other.scene.canvas;
	canvas.dispatchEvent(
		new globalThis.PointerEvent('pointerdown', { clientX: 650, clientY: 410, button: 0, pointerId: 1, bubbles: true }),
	);
	const held = () => {
		expect(globalThis.document.activeElement).toBe(canvas);
		expect(other.scene.world.grips.size).toBe(1);
	};
	held();
	return held;
}

test('写真の読込が完了しても他の工房でつかんでいる指を離さない', async () => {
	const a = await mount(),
		b = await mount();
	const request = slowDrive();
	await a.click('.photo');
	await a.click('.photoDrive');
	const held = grabOther(b);
	request.finish();
	await vi.waitFor(() => expect(a.el('.editor').dataset.stage).toBe('outline'));
	held();
});

test('計量結果の表示が他の工房の操作やフォーカスを奪わない', async () => {
	const a = await mount(),
		b = await mount();
	await a.click('.games');
	await a.click('[data-game=exam][data-level="1"]');
	await a.click('.gameSubmit');
	const held = grabOther(b);
	await frame();
	expect(a.el('.gameResult')).toBeTruthy();
	held();
});

test.each(['hidden', 'outside', 'pagehide'])(
	'写真の取得中に非表示になれば中断し、復帰後の古い応答を展開しない (%s)',
	async (kind) => {
		let observe;
		vi.stubGlobal(
			'IntersectionObserver',
			class {
				constructor(callback) {
					observe = callback;
				}
				observe() {}
				disconnect() {}
			},
		);
		const { el, click } = await mount();
		const request = slowDrive();
		await click('.photo');
		await click('.photoDrive');
		expect(request.signal.aborted).toBe(false);
		const doc = globalThis.document;
		// 先に blur が届く環境でも、非表示を別に検出する。
		globalThis.dispatchEvent(new globalThis.Event('blur'));
		expect(request.signal.aborted).toBe(false);
		if (kind === 'hidden') {
			const hidden = vi.spyOn(doc, 'hidden', 'get').mockReturnValue(true);
			doc.dispatchEvent(new globalThis.Event('visibilitychange'));
			hidden.mockReturnValue(false);
			doc.dispatchEvent(new globalThis.Event('visibilitychange'));
		} else if (kind === 'outside') {
			observe([{ isIntersecting: false }]);
			observe([{ isIntersecting: true }]);
		} else {
			globalThis.dispatchEvent(new globalThis.Event('pagehide'));
			globalThis.dispatchEvent(new globalThis.Event('pageshow'));
		}
		globalThis.dispatchEvent(new globalThis.Event('focus'));
		await flush();
		expect(request.signal.aborted).toBe(true);
		request.finish();
		await flush();
		expect(request.decode).not.toHaveBeenCalled();
		expect(el('.editor').dataset.stage).toBe('source');
		expect(el('.editChooser').getAttribute('aria-busy')).not.toBe('true');
	},
);

test('端末ピッカーでの一時的なフォーカス移動後も写真を開け、サイズが不変なら彫刻の倍率を保つ', async () => {
	const { el, click, scene } = await mount();
	vi.stubGlobal('createImageBitmap', async () => ({ width: 64, height: 64, close: vi.fn() }));
	await click('.photo');
	await click('.photoChoose');
	globalThis.dispatchEvent(new globalThis.Event('blur'));
	const input = el('.photoFile');
	Object.defineProperty(input, 'files', { value: [new globalThis.Blob([photoBytes])] });
	input.dispatchEvent(new globalThis.Event('change'));
	globalThis.dispatchEvent(new globalThis.Event('focus'));
	await vi.waitFor(() => expect(el('.editor').dataset.stage).toBe('outline'));
	await click('.editNext');
	await click('.editZoomIn');
	const before = scene.saveView();
	expect(before.view.zoom).toBeGreaterThan(1);
	globalThis.dispatchEvent(new globalThis.Event('blur'));
	globalThis.dispatchEvent(new globalThis.Event('focus'));
	await flush();
	expect(scene.saveView()).toEqual(before);
});

test('表示と非表示の通知が一度に届いても、中断した見本だけを再開して選べる', async () => {
	let observe;
	vi.stubGlobal('IntersectionObserver', class {
		constructor(callback) { observe = callback; }
		observe() {}
		disconnect() {}
	});
	const { el, click } = await mount();
	vi.stubGlobal('createImageBitmap', async () => ({ width: 64, height: 64, close: vi.fn() }));
	const request = vi.fn()
		.mockImplementationOnce((_url, { signal }) => new Promise((resolve, reject) => {
			signal.addEventListener('abort', () => reject(signal.reason));
		}))
		.mockResolvedValueOnce(new globalThis.Response(photoBytes));
	vi.stubGlobal('fetch', request);
	await click('.photo');
	observe([{ isIntersecting: false }, { isIntersecting: true }]);
	await vi.waitFor(() => expect(el('.photoSample').disabled).toBe(false));
	expect(request).toHaveBeenCalledTimes(2);
	expect(request.mock.calls[0][1].signal.aborted).toBe(true);
	await click('.photoSample');
	expect(el('.editor').dataset.stage).toBe('outline');
});

// ピッカーのポップアップは工房外。実際の MkModal、フォーカストラップと閉じる順序を通す。
function mountDialog(component, props, events) {
	const host = globalThis.document.createElement('div');
	host.className = 'pickerHost';
	globalThis.document.body.append(host);
	const app = createApp(component, { ...props, onDone: events.done, onClosed: events.closed });
	for (const name of ['Mfm', 'MkLoading', 'MkSystemIcon']) app.component(name, { render: () => null });
	app.mount(host);
	const dispose = () => {
		if (!host.isConnected) return;
		app.unmount();
		host.remove();
	};
	unmount.push(dispose);
	return { dispose, host };
}

function escape() {
	globalThis.document.activeElement.dispatchEvent(new globalThis.KeyboardEvent('keydown', {
		bubbles: true, cancelable: true, key: 'Escape',
	}));
}

async function cancelFolderDialog(picker) {
	const { default: MkDialog } = await import('@/components/MkDialog.vue');
	const done = vi.fn();
	const dialog = mountDialog(MkDialog, { input: { type: 'text', default: '' } }, {
		done, closed: () => dialog.dispose(),
	});
	await flush();
	expect(picker.inert).toBe(true);
	dialog.host.querySelector('input').focus();
	const cancel = dialog.host.querySelector('[data-testid=modal-dialog-cancel]');
	cancel.focus();
	expect(globalThis.document.activeElement === cancel).toBe(true);
	escape();
	await flush();
	await frame();
	await frame();
	expect(done).toHaveBeenCalledWith({ canceled: true, result: undefined });
	await vi.waitFor(() => expect(dialog.host.isConnected).toBe(false));
	expect(picker.isConnected).toBe(true);
	expect(picker.inert).toBe(false);
	expect(picker.querySelector('.confirm').disabled).toBe(false);
}

async function driveDialog(studio, action) {
	const { useHataGoesPickers } = await vi.importActual('@/utility/hatagoes-pickers.js');
	fixture.pick.mockReset().mockImplementationOnce(useHataGoesPickers().selectDriveFiles);
	await studio.click('.photo');
	await studio.click('.photoDrive');
	const doc = globalThis.document;
	const host = () => doc.querySelector('.pickerHost');
	// 初回のモーダル部品の変換時間と、表示後にフォーカスが移る時間を分ける。
	await vi.dynamicImportSettled();
	await vi.waitFor(() => expect(host()?.contains(doc.activeElement)).toBe(true));
	if (action === 'reactivate') {
		studio.show.value = false;
		await flush();
		studio.show.value = true;
		await flush();
		await vi.waitFor(() => expect(!!host()).toBe(false));
		return;
	}
	if (action === 'escape') {
		escape();
	} else if (action === 'close') {
		host().querySelector('[data-testid=modal-window-close]').click();
	} else {
		host().querySelector('.choose').click();
		await flush();
		if (action === 'nested') await cancelFolderDialog(host());
		const confirm = host().querySelector('.confirm');
		confirm.focus();
		confirm.click();
	}
	// Vue の leave と afterLeave を進める。
	await flush();
	await frame();
	await frame();
	await vi.waitFor(() => expect(!!host()).toBe(false));
}

test('ドライブ確定でモーダルを閉じ、読込が済んだら次へに移って Escape で編集を閉じられる', async () => {
	const studio = await mount();
	const request = slowDrive();
	await driveDialog(studio, 'ok');
	expect.soft(globalThis.document.activeElement === studio.el('.photoDrive')).toBe(true);
	request.finish();
	await vi.waitFor(() => expect(studio.el('.editor').dataset.stage).toBe('outline'));
	expect(globalThis.document.activeElement === studio.el('.editNext')).toBe(true);
	escape();
	await flush();
	expect(studio.el('.editor')).toBeNull();
});

test('フォルダー作成の Escape はドライブの選択を保ち、そのまま確定して輪郭を編集できる', async () => {
	const studio = await mount();
	const request = slowDrive();
	await driveDialog(studio, 'nested');
	request.finish();
	await vi.waitFor(() => expect(studio.el('.editor').dataset.stage).toBe('outline'));
	expect(globalThis.document.activeElement === studio.el('.editNext')).toBe(true);
});

test('復帰先なしで開いた従来のピッカーでは Escape の動作を変えない', async () => {
	const { default: Picker } = await import('@/components/MkDriveFileSelectDialog.vue');
	const done = vi.fn();
	const picker = mountDialog(Picker, {}, { done, closed: () => picker.dispose() });
	await flush();
	picker.host.querySelector('.choose').focus();
	escape();
	await flush();
	expect(done).not.toHaveBeenCalled();
	picker.host.querySelector('[data-testid=modal-window-close]').click();
	expect(done).toHaveBeenCalledOnce();
});

test.each(['close', 'escape', 'error'])('ドライブのキャンセルと読込失敗では元のボタンに戻る (%s)', async (action) => {
	const studio = await mount();
	await driveDialog(studio, action);
	expect(studio.el('.editor').dataset.stage).toBe('source');
	expect(globalThis.document.activeElement === studio.el('.photoDrive')).toBe(true);
	expect(globalThis.fetch.mock.calls.some(([url]) => url === pendingDrive.url)).toBe(action === 'error');
});

test('モーダルを閉じてから写真の読込中に別の工房へ移ってもつかんだ指を離さない', async () => {
	const a = await mount(), b = await mount();
	const request = slowDrive();
	await driveDialog(a, 'ok');
	const held = grabOther(b);
	request.finish();
	await vi.waitFor(() => expect(a.el('.editor').dataset.stage).toBe('outline'));
	held();
});

test('工房を離れてから戻った場合は古いモーダルの写真を取得しない', async () => {
	const studio = await mount();
	await driveDialog(studio, 'reactivate');
	expect(globalThis.fetch.mock.calls.some(([url]) => url === pendingDrive.url)).toBe(false);
	expect(studio.el('.editor').dataset.stage).toBe('source');
});

test('静止後の WebGL 復帰で再描画し、非表示中と破棄後は再描画しない', async () => {
	const { scene, show } = await mount();
	scene.world.sleeping = true;
	await frame();
	expect(frames.size).toBe(0);
	const restore = () => scene.canvas.dispatchEvent(new globalThis.Event('webglcontextrestored'));
	scene.render.mockClear();
	scene.dirty = false;
	restore();
	expect(scene.dirty).toBe(true);
	await frame();
	expect(scene.render).toHaveBeenCalledOnce();
	show.value = false;
	await flush();
	restore();
	await frame();
	expect(scene.render).toHaveBeenCalledOnce();
	show.value = true;
	await flush();
	await frame();
	expect(scene.render).toHaveBeenCalledTimes(2);
	unmount.pop()();
	restore();
	await frame();
	expect(scene.render).toHaveBeenCalledTimes(2);
});

// 「みんなのスポンジ」の境界は実際の認証情報・外部通信を使わず API の戻り値だけを置き換える。
const bytes = data => globalThis.btoa(String.fromCharCode(...data));
const work = {
	id: 'a', createdAt: '2026-12-16T12:34:56.789Z', access: 'view', title: '<img src=x onerror=x>',
	author: { id: 'other', username: 'abc', name: '<b>ABC</b>' }, isSensitive: false,
};
const thumbnail = { width: 4, height: 4, rgba: bytes(new Uint8Array(64).fill(255)) };
const mesh = {
	...thumbnail, vertices: bytes([0, 0, 0, 0, 0, 0, 0, 0, 16, 39, 0, 0, 0, 0, 0, 0, 0, 0, 16, 39, 0, 0, 0, 0]),
	indices: bytes([0, 0, 1, 0, 2, 0]),
};
const moldData = { width: 4, height: 4, data: bytes(new Uint8Array(64).fill(77)) };
const staffRow = { ...work, revision: 51, status: 'public', pendingReports: 1 };
const entry = {
	revision: 51, createdAt: work.createdAt, actor: work.author, pending: true, action: 'report', reason: '<a>secret</a>',
};
const record = { ...staffRow, frame: mesh, events: [entry], nextUntilRevision: null };

function galleryApi(post = work, admin = record) {
	fixture.api.mockImplementation(async (path) => {
		switch (path) {
			case 'hata/sponge/list': return [{ ...post, thumbnail }];
			case 'hata/sponge/show': return { ...post, frame: mesh };
			case 'hata/sponge/play': return { ...post, mold: moldData };
			case 'hata/sponge/admin/list': return [staffRow];
			case 'hata/sponge/admin/show': return admin;
			default: return undefined;
		}
	});
}

async function fill(el, text) {
	el.value = text;
	el.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
	await flush();
}

function delayed() {
	let finish;
	fixture.api.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
	return value => finish(value);
}

test('作品一覧をゲストも読める。未信頼の名前・題名を文字として表示し、鑑賞のみでは静的な立体に視点操作だけ許可', async () => {
	fixture.account = null;
	galleryApi();
	const { click, el, scene } = await mount();
	const original = scene.world;
	await click('.gallery');
	expect(el('.exhibitPublish, .exhibitReview')).toBeNull();
	expect(el('.exhibitCard img')).toBeNull();
	expect(el('.exhibitCard').textContent).toContain('<b>ABC</b>');
	expect(el('.exhibitCard').textContent).toContain('@abc');
	await click('.exhibitCard');
	expect(scene.world.staticSurface).toBeTruthy();
	const start = scene.saveView();
	scene.canvas.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
	expect(scene.saveView()).not.toEqual(start);
	await click('.exhibitFocus');
	expect(scene.saveView()).toEqual(start);
	expect(el('.exhibitReport, .exhibitWithdraw, .exhibitManage, .exhibitPlay')).toBeNull();
	expect(el('.tools').hidden).toBe(true);
	await click('.exhibitBack');
	await click('.exhibitBack');
	expect(scene.world).toBe(original);
	expect(fixture.api.mock.calls.map(c => c[0])).not.toContain('hata/sponge/play');
});

test('作者名のカスタム絵文字を、一覧でも作品でも絵にする', async () => {
	fixture.account = null;
	galleryApi({ ...work, author: { ...work.author, name: 'はた:hata:ちゃ' } });
	const { click, el } = await mount();
	await click('.gallery');
	expect(el('.exhibitCard .exhibitCredit').textContent).toBe('はたちゃ @abc');
	expect(el('.exhibitCard .exhibitCredit .emoji').alt).toBe('hata');
	await click('.exhibitCard');
	expect(el('.exhibitTitle .exhibitCredit').textContent).toContain('はたちゃ @abc');
	expect(el('.exhibitTitle .exhibitCredit .emoji').alt).toBe('hata');
});

test('センシティブな作品は閲覧を選ぶまで描かない。ゲストの試遊コピーだけを濡らし、工房の視点・水・道具を復元', async () => {
	fixture.account = null;
	galleryApi({ ...work, access: 'play', isSensitive: true });
	const { click, el, scene } = await mount();
	const original = scene.world;
	original.fill(22);
	scene.view = { yaw: 1, pitch: 0.4, zoom: 1.35 };
	const saved = scene.saveView(), water = original.totals();
	await click('button[data-tool=wet]');
	await click('.gallery');
	expect(el('.exhibitCard canvas')).toBeNull();
	await click('.exhibitCard');
	expect(scene.world.staticSurface).toBeFalsy();
	expect(el('.exhibitPlay')).toBeNull();
	await click('.exhibitReveal');
	expect(scene.world.staticSurface).toBeTruthy();
	await click('.exhibitPlay');
	expect(scene.world.floor).toBeTruthy();
	expect(scene.world).not.toBe(original);
	expect(ownPhoto(scene.world.mold)).toBeNull();
	expect(el('.exhibitPublish')).toBeNull();
	scene.world.fill(9);
	await click('.renew');
	expect(scene.world.totals().water).toBeCloseTo(0);
	expect(el('.studio').dataset.mode).toBe('try');
	await click('.exhibitBack');
	expect(el('.studio').dataset.mode).toBe('studio');
	expect(scene.world).toBe(original);
	expect(scene.saveView()).toEqual(saved);
	expect(original.totals()).toEqual(water);
	expect(el('button[data-tool=wet]').getAttribute('aria-pressed')).toBe('true');
});

test('設定の変更で開いた作品と試遊の表示を止め、再取得前に背面にも残さない', async () => {
	prefer.s.nsfw = 'ignore';
	galleryApi({ ...work, access: 'play', isSensitive: true });
	const { click, el, scene } = await mount();
	await click('.gallery');
	expect(el('.exhibitCard canvas')).toBeTruthy();
	await click('.exhibitCard');
	expect(scene.world.staticSurface).toBeTruthy();
	prefer.s.nsfw = 'respect';
	await flush();
	expect(scene.world.staticSurface).toBeFalsy();
	expect(el('.exhibitPlay')).toBeNull();
	await click('.exhibitReveal');
	await click('.exhibitPlay');
	const trial = scene.world;
	prefer.s.nsfw = 'force';
	await flush();
	expect(scene.world).not.toBe(trial);
	expect(el('.studio').dataset.mode).not.toBe('try');
});

async function preparedGallery(pattern) {
	galleryApi();
	const studio = await mount();
	const { click, el } = studio;
	await click('.gallery');
	expect(el('.exhibitPublish')).toBeNull();
	await click('.exhibitBack');
	const file = { url: 'https://files.example.test/private.png', type: 'image/png', size: 300, isSensitive: true, name: 'secret' };
	fixture.pick.mockResolvedValueOnce([file]);
	const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 64, 0, 0, 0, 64]);
	vi.stubGlobal('createImageBitmap', async () => ({ width: 64, height: 64, close: vi.fn() }));
	vi.stubGlobal('fetch', vi.fn(async url => new globalThis.Response(url === file.url ? png : null, { status: url === file.url ? 200 : 500 })));
	await click('.photo');
	await click('.photoDrive');
	await vi.waitFor(() => expect(el('.editor').dataset.stage).toBe('outline'));
	await click('.editNext');
	await click('.editNext');
	if (pattern) Object.assign(studio.scene.world.mold, pattern);
	await click('.gallery');
	return studio;
}

test('作者が確定した型だけを公開。ドライブの指定を引き継ぎ、既定で鑑賞のみ、題名の自動設定や二重送信なし', async () => {
	const { click, el } = await preparedGallery();
	await click('.exhibitPublish');
	expect(el('input.exhibitName').value).toBe('');
	expect(el('.exhibitSensitive').checked).toBe(true);
	expect(el('input[value=view]').checked).toBe(true);
	expect(el('.exhibitConfirm').disabled).toBe(true);
	await click('input[value=play]');
	await click('.exhibitCancel');
	await click('.exhibitPublish');
	expect(el('input[value=view]').checked).toBe(true);
	await fill(el('input.exhibitName'), ' 水滴 ');
	await click('input[value=play]');
	const done = delayed();
	await click('.exhibitConfirm');
	await click('.exhibitConfirm');
	const calls = fixture.api.mock.calls.filter(c => c[0] === 'hata/sponge/publish');
	expect(calls).toHaveLength(1);
	expect(calls[0][1]).toEqual({ width: 64, height: 64, data: expect.any(String), title: '水滴', access: 'play', isSensitive: true });
	done({ ...work, thumbnail });
	await flush();
	expect(el('.exhibit').dataset.page).toBe('list');
});

test.each(['timeout', 'offline'])('公開の成否が不明なら開いていた見本から再送させず、案内と最新の一覧を表示する（%s）', async mode => {
	const { click, el, scene } = await preparedGallery();
	await click('.exhibitPublish');
	await fill(el('input.exhibitName'), '水滴');
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	try {
		// サーバーの一覧には載ったが、公開の応答だけが届かなかった状態。
		const post = { ...work, id: 'new', title: '水滴', thumbnail, author: { ...work.author, id: fixture.account.id } };
		const finish = mode === 'timeout' ? delayed() : null;
		if (!finish) fixture.api.mockRejectedValueOnce(new TypeError('offline'));
		fixture.api.mockResolvedValueOnce([post]);
		await click('.exhibitConfirm');
		if (finish) {
			expect(el('.exhibitConfirm').disabled).toBe(true);
			await vi.advanceTimersByTimeAsync(30001);
		}
		await flush();
		el('.exhibitConfirm')?.click();
		finish?.(post);
		await flush();
		expect(fixture.api.mock.calls.filter(c => c[0].endsWith('publish'))).toHaveLength(1);
		expect(el('.exhibit').dataset.page).toBe('list');
		expect(el('.exhibitConfirm')).toBeNull();
		expect(el('.exhibitError').textContent).toContain('送信結果');
		expect(el('.exhibitRefresh').disabled).toBe(false);
		expect(el('.exhibitCard[data-post="new"]').textContent).toContain('水滴');
		await click('.exhibitBack');
		expect(ownPhoto(scene.world.mold)).toEqual({ isSensitive: true });
	} finally {
		vi.useRealTimers();
	}
});

test.each(['SPONGE_INVALID', 'INVALID_PARAM', 'SPONGE_INVALID_MOLD', 'SPONGE_TOO_MANY_WORKS', 'RATE_LIMIT_EXCEEDED'])('公開の明確な拒否では入力と見本を保持する（%s）', async code => {
	const { click, el } = await preparedGallery();
	await click('.exhibitPublish');
	await fill(el('input.exhibitName'), '水滴');
	await click('input[value=play]');
	const photo = el('canvas.exhibitPhoto');
	fixture.api.mockRejectedValueOnce({ code });
	await click('.exhibitConfirm');
	expect(el('.exhibit').dataset.page).toBe('preview');
	expect(el('canvas.exhibitPhoto')).toBe(photo);
	expect(el('input.exhibitName').value).toBe('水滴');
	expect(el('input[value=play]').checked).toBe(true);
	expect(el('.exhibitError').textContent).not.toContain('送信結果');
	expect(el('.exhibitConfirm').disabled).toBe(false);
});

test.each(['report', 'withdraw'])('本人だけ取り下げ、他人は通報。確認の取消と送信を分離する %s', async action => {
	const mine = action === 'withdraw';
	galleryApi(mine ? { ...work, author: { ...work.author, id: 'viewer' } } : work);
	const { click, el } = await mount();
	await click('.gallery');
	await click('.exhibitCard');
	const button = mine ? '.exhibitWithdraw' : '.exhibitReport';
	expect(el(mine ? '.exhibitReport' : '.exhibitWithdraw')).toBeNull();
	await click(button);
	await click('.exhibitCancel');
	expect(fixture.api.mock.calls.some(c => c[0].endsWith(action))).toBe(false);
	await click(button);
	if (mine) expect(el('.exhibitWarning')).toBeTruthy();
	else {
		await fill(el('.exhibitReason'), '  ');
		expect(el('.exhibitConfirm').disabled).toBe(true);
		await fill(el('.exhibitReason'), '  reason  ');
	}
	await click('.exhibitConfirm');
	const calls = fixture.api.mock.calls.filter(c => c[0].endsWith(action));
	expect(calls.map(c => c[1])).toEqual([mine ? { id: work.id } : { id: work.id, reason: 'reason' }]);
	expect(el('.exhibit').dataset.page).toBe(mine ? 'list' : 'detail');
});

test.each(['isAdmin', 'isModerator'])('運営の %s にだけ履歴を表示。版競合で再取得、権限を失うと遅い応答も履歴も破棄', async role => {
	fixture.account[role] = true;
	galleryApi();
	const { click, el } = await mount();
	await click('.gallery');
	await click('.exhibitReview');
	await click('.exhibitPendingOnly');
	expect(fixture.api.mock.calls.at(-1)[1].pendingOnly).toBe(true);
	await click('.exhibitRow');
	expect(el('.exhibitEntry').textContent).toContain(entry.reason);
	expect(el('.exhibitEntry a')).toBeNull();
	await click('button[data-action=hide]');
	await fill(el('.exhibitReason'), ' reason');
	fixture.api.mockRejectedValueOnce({ code: 'SPONGE_CONFLICT' });
	const updated = { ...record, revision: 52, status: 'hidden', pendingReports: 0, events: [] };
	fixture.api.mockResolvedValueOnce(updated);
	await click('.exhibitConfirm');
	await flush();
	expect(fixture.api.mock.calls.find(c => c[0].endsWith('moderate'))[1]).toEqual({
		id: work.id, action: 'hide', reason: 'reason', expectedRevision: 51,
	});
	expect(el('button[data-action=hide], button[data-action=dismiss], .exhibitReason')).toBeNull();
	expect(el('button[data-action=restore]')).toBeTruthy();
	const done = delayed();
	await click('.exhibitRefresh');
	fixture.account[role] = false;
	await flush();
	done(record);
	await flush();
	expect(el('.exhibit').dataset.page).toBe('list');
	expect(el('.exhibitReview, .exhibitLog, .exhibitManage, .exhibitReason')).toBeNull();
	expect(el('.studio').textContent).not.toContain(entry.reason);
});

test('運営だけが50件を超える履歴をたどれる。削除後は画像と処理ボタンを消し、匿名化した操作履歴を読める', async () => {
	fixture.account.isModerator = true;
	galleryApi(work, { ...record, nextUntilRevision: 2, events: Array.from({ length: 50 }, (_, i) => ({ ...entry, revision: 51 - i })) });
	const { click, el } = await mount();
	await click('.gallery');
	await click('.exhibitCard');
	await click('.exhibitManage');
	fixture.api.mockResolvedValueOnce({ ...record, events: [{ ...entry, revision: 1, actor: null }] });
	await click('.exhibitMore');
	expect(fixture.api.mock.calls.at(-1)[1]).toEqual({ id: work.id, untilRevision: 2 });
	expect(el('.exhibitLog').querySelectorAll('.exhibitEntry')).toHaveLength(51);
	await click('button[data-action=delete]');
	expect(el('.exhibitWarning')).toBeTruthy();
	await fill(el('.exhibitReason'), 'delete');
	galleryApi(work, { ...record, status: 'deleted', pendingReports: 0, frame: null, events: [{ ...entry, actor: null, action: 'delete' }] });
	await click('.exhibitConfirm');
	await flush();
	expect(el('.exhibitLog')).toBeTruthy();
	expect(el('.exhibit canvas, .exhibitDecisions button')).toBeNull();
	fixture.api.mockRejectedValueOnce({ code: 'ACCESS_DENIED' });
	await click('.exhibitRefresh');
	await flush();
	expect(el('.exhibitLog')).toBeNull();
	expect(el('.studio').textContent).not.toContain(entry.reason);
});

test('古い試遊応答・離脱中の応答を破棄。再表示で公開一覧を更新し、削除された作品を再度開かない', async () => {
	galleryApi({ ...work, access: 'play' });
	const { click, el, scene, show } = await mount();
	const original = scene.world;
	await click('.gallery');
	await click('.exhibitCard');
	const done = delayed();
	await click('.exhibitPlay');
	const signal = fixture.api.mock.calls.at(-1)[3];
	await click('.exhibitBack');
	expect(signal.aborted).toBe(true);
	done({ ...work, access: 'play', mold: moldData });
	await flush();
	expect(el('.studio').dataset.mode).not.toBe('try');
	if (!el('.exhibitCard')) await click('.gallery');
	const done2 = delayed();
	await click('.exhibitCard');
	show.value = false;
	await flush();
	done2({ ...work, frame: mesh });
	fixture.api.mockResolvedValueOnce([]);
	show.value = true;
	await flush();
	await flush();
	expect(scene.world.staticSurface).toBeFalsy();
	expect(el('.exhibitEmpty')).toBeTruthy();
	await click('.exhibitBack');
	expect(scene.world).toBe(original);
});

test.each([false, true])('公開/運営一覧の続きを読む。読み込みエラーに再試行できる（運営 %s）', async admin => {
	fixture.account.isAdmin = admin;
	galleryApi();
	const { click, el } = await mount();
	if (admin) await click('.gallery');
	const path = admin ? 'hata/sponge/admin/list' : 'hata/sponge/list';
	const rows = Array.from({ length: 12 }, (_, i) => ({ ...(admin ? staffRow : { ...work, thumbnail }), id: String(20 - i) }));
	fixture.api.mockRejectedValueOnce(Error('private'));
	await click(admin ? '.exhibitReview' : '.gallery');
	expect(el('.exhibit').textContent).not.toContain('private');
	fixture.api.mockResolvedValueOnce(rows);
	await click('.exhibitRefresh');
	await click('.exhibitMore');
	const last = fixture.api.mock.calls.at(-1);
	expect(last[0]).toBe(path);
	expect(last[1].untilId).toBe('9');
	expect(el('.exhibit').querySelectorAll(admin ? '.exhibitRow' : '.exhibitCard')).toHaveLength(13);
	expect(el('.exhibitMore')).toBeNull();
});

test('管理画面にフォーカスが戻ったら軽い権限確認を行い、権限なしのときは古いリンクと通報を消す', async () => {
	fixture.account.isModerator = true;
	galleryApi();
	const { click, el } = await mount();
	await click('.gallery');
	await click('.exhibitReview');
	await click('.exhibitRow');
	expect(el('.exhibitLog')).toBeTruthy();
	globalThis.dispatchEvent(new globalThis.Event('blur'));
	fixture.api.mockRejectedValueOnce({ code: 'ROLE_PERMISSION_DENIED' });
	globalThis.dispatchEvent(new globalThis.Event('focus'));
	await flush();
	await flush();
	expect(fixture.api.mock.calls.at(-2).slice(0, 2)).toEqual(['hata/sponge/admin/list', { limit: 1 }]);
	expect(el('.exhibitLog, .exhibitReview')).toBeNull();
	expect(el('.studio').textContent).not.toContain(entry.reason);
});

test('履歴の続きの取得中に届いた新着通報を見落とさず、古い版からの処理を無効にする', async () => {
	fixture.account.isAdmin = true;
	galleryApi(work, { ...record, nextUntilRevision: 2 });
	const { click, el } = await mount();
	await click('.gallery');
	await click('.exhibitReview');
	await click('.exhibitRow');
	const done = delayed();
	await click('.exhibitMore');
	expect(el('button[data-action=hide]').disabled).toBe(true);
	const latest = { ...record, revision: 52, pendingReports: 2 };
	const first = { ...latest, events: [{ ...entry, revision: 52, reason: 'new report' }, entry] };
	fixture.api.mockResolvedValueOnce(first);
	done({ ...latest, events: [{ ...entry, revision: 1, reason: 'old page' }] });
	await flush();
	await flush();
	expect(el('.exhibitLog').textContent).toContain('new report');
	expect(el('.exhibitLog').textContent).not.toContain('old page');
	await click('button[data-action=dismiss]');
	expect(el('.exhibitNote')).toBeTruthy();
	await fill(el('.exhibitReason'), 'resolved');
	await click('.exhibitConfirm');
	expect(fixture.api.mock.calls.find(c => c[0].endsWith('moderate'))[1]).toEqual({
		id: work.id, action: 'dismiss', reason: 'resolved', expectedRevision: 52,
	});
});

test('作品の取得後に非公開になった場合、コピーも古い詳細も背面に残さない', async () => {
	galleryApi({ ...work, access: 'play' });
	const { click, el, scene } = await mount();
	await click('.gallery');
	await click('.exhibitCard');
	expect(scene.world.staticSurface).toBeTruthy();
	fixture.api.mockRejectedValueOnce({ code: 'SPONGE_NOT_FOUND' });
	fixture.api.mockResolvedValueOnce([]);
	await click('.exhibitPlay');
	await flush();
	expect(el('.exhibit').dataset.page).toBe('list');
	expect(el('.exhibitCard, .exhibitPlay, .exhibitWithdraw')).toBeNull();
	expect(el('.exhibitError')).toBeTruthy();
	expect(scene.world.staticSurface).toBeFalsy();
});

test('立体が壊れていた場合は再取得まで試遊も取り下げも表示しない', async () => {
	galleryApi();
	const { click, el } = await mount();
	await click('.gallery');
	fixture.api.mockResolvedValueOnce({ ...work, access: 'play', frame: { ...mesh, indices: '' } });
	await click('.exhibitCard');
	expect(el('.exhibitError')).toBeTruthy();
	expect(el('.exhibitPlay, .exhibitReport')).toBeNull();
	await click('.exhibitRefresh');
	expect(el('.exhibitFocus')).toBeTruthy();
});

test('新しい工房の作業やフォーカスを、古い工房の鑑賞開始で奪わない', async () => {
	galleryApi();
	const a = await mount(), b = await mount();
	await a.click('.gallery');
	const done = delayed();
	await a.click('.exhibitCard');
	await b.click('button[data-tool=tear]');
	done({ ...work, frame: mesh });
	await flush();
	await flush();
	expect(a.scene.world.staticSurface).toBeTruthy();
	expect(globalThis.document.activeElement).toBe(b.el('button[data-tool=tear]'));
	expect(b.el('button[data-tool=tear]').getAttribute('aria-pressed')).toBe('true');
});

test.each([['view', false], ['try', false], ['view', true], ['try', true]])('横向き568×320の初期視点と視点リセットで作品が道具に隠れない（%s、別ウィンドウへの移動 %s）', async (mode, blur) => {
	const rect = (top, bottom) => ({ width: 568, height: bottom - top, top, bottom, left: 0, right: 568 });
	vi.mocked(globalThis.HTMLElement.prototype.getBoundingClientRect).mockImplementation(function () {
		if (this.matches('.exhibitBar, .hud')) return rect(60, 104);
		if (this.matches('.exhibitControls, .tools')) return rect(261, 311);
		return rect(52, 320);
	});
	const post = { ...work, access: mode === 'try' ? 'play' : 'view' };
	galleryApi(post);
	const { click, scene } = await mount();
	await click('.gallery');
	const points = new Uint8Array(24);
	const data = new DataView(points.buffer);
	for (const [i, value] of [16000, -15500, 0, 0, 16000, 15500, 8700, 0, -16000, -15500, 0].entries()) {
		data.setInt16(i * 2, value, true);
	}
	const detail = { ...post, frame: { ...mesh, vertices: bytes(points) } };
	if (blur) {
		if (mode === 'try') await click('.exhibitCard');
		const finish = delayed();
		await click(mode === 'try' ? '.exhibitPlay' : '.exhibitCard');
		globalThis.dispatchEvent(new globalThis.Event('blur'));
		finish(mode === 'try' ? { ...post, mold: moldData } : detail);
		await flush();
		globalThis.dispatchEvent(new globalThis.Event('focus'));
	} else {
		fixture.api.mockResolvedValueOnce(detail);
		await click('.exhibitCard');
		if (mode === 'try') await click('.exhibitPlay');
	}
	await flush();
	const edges = () => {
		const p = scene.surface.position;
		let top = Infinity, bottom = -Infinity;
		for (let i = 0; i < p.length; i += 3) {
			const { y } = scene.project(p.subarray(i, i + 3));
			top = Math.min(top, y);
			bottom = Math.max(bottom, y);
		}
		expect(top).toBeGreaterThan(104);
		expect(bottom).toBeLessThan(261);
		expect(bottom - top).toBeGreaterThan(80);
	};
	edges();
	scene.view = { zoom: 1.8, yaw: 1.4 };
	globalThis.dispatchEvent(new globalThis.Event('blur'));
	globalThis.dispatchEvent(new globalThis.Event('focus'));
	await flush();
	await frame();
	expect(scene.view.zoom).toBe(1.8);
	await click(mode === 'try' ? '.center' : '.exhibitFocus');
	edges();
	if (mode === 'try') {
		await click('.renew');
		edges();
	}
});

test('鑑賞中の WebGL 喪失では GPU リソースだけを解放し、工房を閉じた時に描画器も破棄する', async () => {
	galleryApi();
	const { scene, click } = await mount();
	await click('.gallery');
	await click('.exhibitCard');
	scene.lens = {};
	scene.threads = {};
	const lost = () => scene.canvas.dispatchEvent(new globalThis.Event('webglcontextlost'));
	const resources = [scene.lens, scene.water, scene.threads, scene.material, scene.mesh.geometry, scene.bench];
	for (const item of resources) item.dispose = vi.fn();
	scene.renderer.dispose = vi.fn();
	scene.dispose = Object.getPrototypeOf(scene).dispose;
	const world = scene.world;
	lost();
	for (const item of resources) expect(item.dispose).toHaveBeenCalledOnce();
	expect(scene.renderer.dispose).not.toHaveBeenCalled();
	expect(scene.world).toBe(world);
	scene.dirty = false;
	scene.canvas.dispatchEvent(new globalThis.Event('webglcontextrestored'));
	expect(scene.dirty).toBe(true);
	await frame();
	expect(scene.world).toBe(world);
	unmount.pop()();
	lost();
	for (const item of resources) expect(item.dispose).toHaveBeenCalledTimes(2);
	expect(scene.renderer.dispose).toHaveBeenCalledOnce();
});

test('非表示の作品を管理者が確認して復元する。取り下げ済みのときは運営が見ても画像や再公開操作はない', async () => {
	fixture.account.isAdmin = true;
	galleryApi(work, { ...record, status: 'hidden', isSensitive: true, pendingReports: 0 });
	const { click, el } = await mount();
	await click('.gallery');
	await click('.exhibitReview');
	await click('.exhibitRow');
	expect(el('.exhibitRecord canvas, button[data-action=hide], button[data-action=dismiss]')).toBeNull();
	await click('.exhibitReveal');
	expect(el('.exhibitRecord canvas')).toBeTruthy();
	await click('button[data-action=restore]');
	await fill(el('.exhibitReason'), 'allowed');
	await click('.exhibitConfirm');
	await flush();
	expect(fixture.api.mock.calls.find(c => c[0].endsWith('moderate'))[1]).toEqual({
		id: work.id, action: 'restore', reason: 'allowed', expectedRevision: record.revision,
	});
	const ended = {
		...record, revision: 53, status: 'withdrawn', pendingReports: 0, frame: null,
		events: [{ ...entry, action: 'withdraw', reason: null, pending: false }],
	};
	fixture.api.mockResolvedValueOnce(ended);
	await click('.exhibitRefresh');
	expect(el('.exhibitRecord canvas, .exhibitReveal, .exhibitDecisions, .exhibitPublish')).toBeNull();
	expect(el('.exhibitEntry')).toBeTruthy();
});

test('通信失敗時に通報を自動再送しない。取消時には理由を破棄する', async () => {
	galleryApi();
	const { click, el } = await mount();
	await click('.gallery');
	await click('.exhibitCard');
	await click('.exhibitReport');
	await fill(el('.exhibitReason'), 'private text');
	fixture.api.mockRejectedValueOnce(new Error('private network error'));
	await click('.exhibitConfirm');
	await flush();
	expect(el('.exhibitError').textContent).not.toContain('private');
	expect(el('.exhibitReason').value).toBe('private text');
	await click('.exhibitCancel');
	await click('.exhibitReport');
	expect(el('.exhibitReason').value).toBe('');
	expect(fixture.api.mock.calls.filter(c => c[0] === 'hata/sponge/report')).toHaveLength(1);
});

test.each(['before', 'after'])('管理権限の再確認をまたぐ古い詳細は応答が復帰の前後どちらでも表示しない（%s）', async timing => {
	fixture.account.isModerator = true;
	galleryApi();
	const { click, el } = await mount();
	await click('.gallery');
	await click('.exhibitReview');
	const finish = delayed();
	await click('.exhibitRow');
	const signal = fixture.api.mock.calls.at(-1)[3];
	globalThis.dispatchEvent(new globalThis.Event('blur'));
	if (timing === 'before') finish(record);
	await flush();
	expect(el('.exhibitRecord')).toBeNull();
	fixture.api.mockRejectedValueOnce({ code: 'ROLE_PERMISSION_DENIED' });
	globalThis.dispatchEvent(new globalThis.Event('focus'));
	await flush();
	if (timing === 'after') finish(record);
	await flush();
	expect(signal.aborted).toBe(true);
	expect(el('.exhibit').dataset.page).toBe('list');
	expect(el('.exhibitReview, .exhibitLog, .exhibitReason')).toBeNull();
	expect(el('.studio').textContent).not.toContain(entry.reason);
});

test.each(['manage', 'confirm'])('権限の再確認中は記録と入力中の対応理由を隠し、復帰後の許可で再開する（%s）', async page => {
	fixture.account.isModerator = true;
	galleryApi();
	const { click, el } = await mount();
	await click('.gallery');
	await click('.exhibitReview');
	await click('.exhibitRow');
	if (page === 'confirm') {
		await click('button[data-action=hide]');
		await fill(el('.exhibitReason'), 'private reason');
	}
	globalThis.dispatchEvent(new globalThis.Event('blur'));
	const finish = delayed();
	globalThis.dispatchEvent(new globalThis.Event('focus'));
	await flush();
	expect(el('.exhibitRecord, .exhibitReason, .exhibitConfirm')).toBeNull();
	expect(el('.studio').textContent).not.toContain(entry.reason);
	finish([staffRow]);
	await flush();
	if (page === 'confirm') expect(el('.exhibitReason').value).toBe('private reason');
	else expect(el('.exhibitLog').textContent).toContain(entry.reason);
});

test('再認証時に通信できなければ確認済みの管理記録も入力した理由も残さない', async () => {
	fixture.account.isAdmin = true;
	galleryApi();
	const { click, el } = await mount();
	await click('.gallery');
	await click('.exhibitReview');
	await click('.exhibitRow');
	await click('button[data-action=hide]');
	await fill(el('.exhibitReason'), 'private reason');
	globalThis.dispatchEvent(new globalThis.Event('blur'));
	fixture.api.mockRejectedValueOnce(Error('private'));
	globalThis.dispatchEvent(new globalThis.Event('focus'));
	await flush();
	await flush();
	expect(el('.exhibit').dataset.page).toBe('list');
	expect(el('.exhibitRecord, .exhibitReason')).toBeNull();
	expect(el('.studio').textContent).not.toContain('private');
	expect(el('.exhibitError')).toBeTruthy();
});

test('公開の送信中に非表示になり、一覧の再取得まで失敗しても成否不明の案内が残る', async () => {
	const { click, el, show } = await preparedGallery();
	await click('.exhibitPublish');
	await fill(el('input.exhibitName'), '見本');
	let fail;
	fixture.api.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
	await click('.exhibitConfirm');
	show.value = false;
	await flush();
	fail(new Error('offline'));
	await flush();
	fixture.api.mockRejectedValueOnce(Error('offline'));
	show.value = true;
	await flush();
	await flush();
	expect(el('.exhibit').dataset.page).toBe('list');
	expect(el('.exhibitError').textContent).toContain('送信結果');
	expect(fixture.api.mock.calls.filter(c => c[0].endsWith('publish'))).toHaveLength(1);
	await click('.exhibitBack');
	expect(el('.studio').dataset.mode).toBe('studio');
});

async function withdrawing() {
	galleryApi({ ...work, author: { ...work.author, id: fixture.account.id } });
	const studio = await mount();
	const { click, show } = studio;
	await click('.gallery');
	await click('.exhibitCard');
	await click('.exhibitWithdraw');
	let finish, fail;
	fixture.api.mockImplementationOnce(() => new Promise((resolve, reject) => {
		finish = resolve;
		fail = reject;
	}));
	await click('.exhibitConfirm');
	const signal = fixture.api.mock.calls.at(-1)[3];
	show.value = false;
	await flush();
	return { ...studio, finish, fail, signal };
}

test.each([true, false])('離脱した取り下げの遅い成功は本人の一覧だけを送信後に一度更新（復帰前 %s）', async before => {
	const { show, el, finish } = await withdrawing();
	if (!before) {
		show.value = true;
		await flush();
		expect(el('.exhibitBack').disabled).toBe(false);
		expect(el('.exhibitLoading')).toBeTruthy();
		expect(el('.exhibitEmpty')).toBeNull();
	}
	fixture.api.mockResolvedValueOnce([]);
	finish();
	await flush();
	if (before) show.value = true;
	await flush();
	await flush();
	expect(el('.exhibit').dataset.page).toBe('list');
	expect(el('.exhibitEmpty')).toBeTruthy();
	expect(el('.notice')).toBeTruthy();
	expect(fixture.api.mock.calls.map(c => c[0])).toEqual(['hata/sponge/list', 'hata/sponge/show', 'hata/sponge/withdraw', 'hata/sponge/list']);
});

test.each([true, false])('離脱した取り下げの通信エラーを黙って無視せず、自動で再送しない（復帰前 %s）', async before => {
	const { show, el, fail } = await withdrawing();
	if (!before) show.value = true;
	await flush();
	fail(new Error('private'));
	await flush();
	if (before) show.value = true;
	await flush();
	await flush();
	expect(el('.exhibitError').textContent).not.toContain('private');
	expect(el('.exhibitBack').disabled).toBe(false);
	expect(fixture.api.mock.calls.filter(c => c[0].endsWith('withdraw'))).toHaveLength(1);
});

test.each(['close', 'switch'])('離脱した取り下げ結果を待たずに閉じたりアカウントを変えても、古い送信で画面を更新しない（%s）', async action => {
	const { show, el, finish } = await withdrawing();
	show.value = true;
	await flush();
	if (action === 'close') {
		el('.exhibitBack').dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await flush();
		expect(el('.studio').dataset.mode).toBe('studio');
	} else {
		fixture.account.id = 'second';
		await flush();
		expect(el('.exhibitBack').disabled).toBe(false);
	}
	const calls = fixture.api.mock.calls.length;
	const content = el('.studio').textContent;
	finish();
	await flush();
	await flush();
	expect(el('.studio').textContent).toBe(content);
	expect(fixture.api.mock.calls).toHaveLength(calls);
});

test('離脱した取り下げの応答待ちに上限があり、期限後は不明の案内を出し、遅い成功で画面を変えない', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	try {
		const { show, el, finish, signal } = await withdrawing();
		show.value = true;
		await flush();
		await vi.advanceTimersByTimeAsync(30001);
		expect(el('.exhibitLoading')).toBeNull();
		expect(signal.aborted).toBe(true);
		expect(el('.exhibitError').textContent).toContain('送信結果');
		const calls = fixture.api.mock.calls.length;
		finish();
		await flush();
		expect(el('.exhibitError').textContent).toContain('送信結果');
		expect(fixture.api.mock.calls).toHaveLength(calls);
	} finally {
		vi.useRealTimers();
	}
});

test('WebGL 喪失中に開いた公開見本は復帰まで送信できず、入力や選択を維持して描き直す', async () => {
	const { click, el, scene } = await preparedGallery();
	const gpu = name => scene.canvas.dispatchEvent(new globalThis.Event(name));
	gpu('webglcontextlost');
	await click('.exhibitPublish');
	await fill(el('input.exhibitName'), '見本');
	await click('input[value=play]');
	expect(el('.exhibitConfirm').disabled).toBe(true);
	await click('.exhibitConfirm');
	expect(fixture.api.mock.calls.some(c => c[0].endsWith('publish'))).toBe(false);
	gpu('webglcontextrestored');
	await flush();
	const photo = el('canvas.exhibitPhoto');
	expect(photo.width).toBe(600);
	expect(el('input.exhibitName').value).toBe('見本');
	expect(el('input[value=play]').checked).toBe(true);
	expect(el('.exhibitConfirm').disabled).toBe(false);
	gpu('webglcontextlost');
	await flush();
	expect(el('canvas.exhibitPhoto')).toBe(photo);
	expect(el('.exhibitConfirm').disabled).toBe(false);
	await click('.exhibitCancel');
	await click('.exhibitPublish');
	await click('.exhibitCancel');
	scene.renderer.setDrawingBufferSize.mockClear();
	gpu('webglcontextrestored');
	await flush();
	expect(scene.renderer.setDrawingBufferSize).not.toHaveBeenCalled();
	expect(el('.exhibitPhoto')).toBeNull();
});

test('WebGL の喪失通知より先に透明な見本が届いても公開できず、復旧後に描き直す', async () => {
	const { click, el, scene } = await preparedGallery();
	vi.mocked(globalThis.HTMLCanvasElement.prototype.getContext).mockReturnValueOnce({
		drawImage: vi.fn(),
		getImageData: () => ({ data: new Uint8ClampedArray(4) }),
	});
	await click('.exhibitPublish');
	await fill(el('input.exhibitName'), '復帰前');
	expect(el('.exhibitConfirm').disabled).toBe(true);
	scene.canvas.dispatchEvent(new globalThis.Event('webglcontextlost'));
	await flush();
	scene.canvas.dispatchEvent(new globalThis.Event('webglcontextrestored'));
	await flush();
	expect(el('input.exhibitName').value).toBe('復帰前');
	expect(el('.exhibitConfirm').disabled).toBe(false);
});

test.each(['current', 'close', 'revoke', 'cover'])('WebGL 復帰時の運営画像は表示を許可された現在のものだけ描く（%s）', async action => {
	fixture.account.isAdmin = true;
	galleryApi();
	const { click, el, scene } = await mount();
	await click('.gallery');
	await click('.exhibitReview');
	scene.canvas.dispatchEvent(new globalThis.Event('webglcontextlost'));
	await click('.exhibitRow');
	scene.renderer.setDrawingBufferSize.mockClear();
	if (action === 'close') await click('.exhibitBack');
	if (action === 'revoke') fixture.account.isAdmin = false;
	if (action === 'cover') prefer.s.nsfw = 'force';
	await flush();
	scene.canvas.dispatchEvent(new globalThis.Event('webglcontextrestored'));
	await flush();
	if (action === 'current') {
		expect(scene.renderer.setDrawingBufferSize).toHaveBeenCalledWith(600, 400, 1);
		expect(el('.exhibitRecord canvas').width).toBe(600);
	} else {
		expect(el('.exhibitRecord canvas')).toBeNull();
		expect(scene.renderer.setDrawingBufferSize).not.toHaveBeenCalled();
	}
});

test('ゲストの工房ではホームを見出しに移し、Games と工房だけは幅を縮めてもサイドが残らない', async () => {
	const { default: Visitor } = await import('@/ui/visitor.vue');
	const { mainRouter } = await import('@/router.js');
	const route = mainRouter.currentRoute;
	const resize = async width => {
		vi.stubGlobal('innerWidth', width);
		globalThis.dispatchEvent(new globalThis.Event('resize'));
		await flush();
	};
	await resize(1366);
	fixture.account = null;
	const host = globalThis.document.createElement('div');
	const visitor = createApp(Visitor);
	visitor.component('RouterView', { render: () => null });
	visitor.mount(host);
	unmount.push(() => visitor.unmount());
	const side = () => !!host.querySelector('aside');
	await vi.waitFor(() => expect(side()).toBe(true));
	expect.soft(!!host.querySelector('.ti-home')).toBe(false);
	const guest = await mount();
	expect.soft(guest.el('.ti-home')?.getAttribute('aria-label')).toBeTruthy();
	await resize(390);
	expect(side()).toBe(false);
	await guest.click('.ti-home');
	expect(mainRouter.push).toHaveBeenCalledWith('/');
	route.value = { path: '/games' };
	await flush();
	expect(host.querySelector('.ti-home')).toBeTruthy();
	expect(side()).toBe(false);
	route.value = { path: '/gallery' };
	await flush();
	expect(side()).toBe(true);
	route.value = { path: '/sponge-studio' };
	await resize(1366);
	expect(side()).toBe(true);
	fixture.account = { id: 'viewer' };
	expect((await mount()).el('.ti-home')).toBeNull();
});

function sendFile(input, file) {
	Object.defineProperty(input, 'files', { value: [file], configurable: true });
	input.dispatchEvent(new globalThis.Event('change'));
}

test.each(['hidden', 'back', 'cancel'])('端末選択中だけ文書の非表示をまたげる。非表示中は復号しない（%s）', async timing => {
	const { el, click } = await mount();
	const decode = vi.fn(async () => ({ width: 64, height: 64, close: vi.fn() }));
	vi.stubGlobal('createImageBitmap', decode);
	await click('.photo');
	await click('.photoChoose');
	const input = el('.photoFile');
	const file = new globalThis.Blob([photoBytes]);
	const read = vi.spyOn(file, 'arrayBuffer');
	const doc = globalThis.document;
	const hidden = vi.spyOn(doc, 'hidden', 'get').mockReturnValue(true);
	doc.dispatchEvent(new globalThis.Event('visibilitychange'));
	await flush();
	if (timing === 'hidden') sendFile(input, file);
	if (timing === 'cancel') input.dispatchEvent(new globalThis.Event('cancel'));
	await flush();
	expect(read).not.toHaveBeenCalled();
	expect(decode).not.toHaveBeenCalled();
	hidden.mockReturnValue(false);
	doc.dispatchEvent(new globalThis.Event('visibilitychange'));
	await flush();
	if (timing === 'cancel') {
		sendFile(input, file);
		await flush();
		expect(read).not.toHaveBeenCalled();
		await click('.photoChoose');
		sendFile(el('.photoFile'), file);
	}
	if (timing === 'back') sendFile(input, file);
	await vi.waitFor(() => expect(el('.editor').dataset.stage).toBe('outline'));
	expect(decode).toHaveBeenCalledOnce();
	expect(fixture.api).not.toHaveBeenCalled();
});

test.each(['outside', 'pagehide', 'deactivate', 'implicit'])('非表示中に工房を離れたら保留中の写真を破棄する（%s）', async how => {
	let observe;
	vi.stubGlobal('IntersectionObserver', class {
		constructor(callback) { observe = callback; }
		observe() {}
		disconnect() {}
	});
	const { el, click, show } = await mount();
	await click('.photo');
	if (how !== 'implicit') await click('.photoChoose');
	const input = el('.photoFile');
	const file = new globalThis.Blob([photoBytes]);
	const read = vi.spyOn(file, 'arrayBuffer');
	const doc = globalThis.document;
	const hidden = vi.spyOn(doc, 'hidden', 'get').mockReturnValue(true);
	doc.dispatchEvent(new globalThis.Event('visibilitychange'));
	await flush();
	sendFile(input, file);
	if (how === 'outside') observe([{ isIntersecting: false }, { isIntersecting: true }]);
	if (how === 'pagehide') {
		globalThis.dispatchEvent(new globalThis.Event('pagehide'));
		globalThis.dispatchEvent(new globalThis.Event('pageshow'));
	}
	if (how === 'deactivate') {
		show.value = false;
		await flush();
		show.value = true;
		await flush();
	}
	hidden.mockReturnValue(false);
	doc.dispatchEvent(new globalThis.Event('visibilitychange'));
	await flush();
	sendFile(input, file);
	await flush();
	expect(read).not.toHaveBeenCalled();
	expect(el('.editor').dataset.stage).toBe('source');
});

test('ドライブの表示を待つ間に別の素材を選んだら、古い選択を中断する', async () => {
	const { click, el } = await mount();
	fixture.pick.mockImplementation(() => new Promise(() => {}));
	await click('.photo');
	await click('.photoDrive');
	await click('.photoDrive');
	const [first, second] = fixture.pick.mock.calls.map(([options]) => options.signal);
	expect(first?.aborted).toBe(true);
	expect(second.aborted).toBe(false);
	await click('.photoChoose');
	expect(second.aborted).toBe(true);
	expect(el('.editor').dataset.stage).toBe('source');
});

test.each(['view', 'play'])('送信前の平面見本は縦横の細い縞も全画素を表示し、消した部分は透明（%s）', async access => {
	const vertical = access === 'play';
	const [width, height] = vertical ? [24, 288] : [288, 24];
	const pixels = new Uint8Array(4 * width * height);
	const mask = new Uint8Array(width * height);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = y * width + x;
			const blue = (vertical ? y : x) < 144;
			mask[i] = blue || (vertical ? x : y) % 2 === 0 ? 255 : 0;
			pixels.set(blue ? [0, 0, 255, 255] : mask[i] ? [255, 0, 0, 255] : [0, 255, 0, 255], 4 * i);
		}
	}
	const { click, el } = await preparedGallery({ width, height, pixels, mask, relief: new Float32Array(width * height).fill(1) });
	const writes = new Map();
	const get = globalThis.HTMLCanvasElement.prototype.getContext;
	const original = get.getMockImplementation();
	get.mockImplementation(function () {
		const ctx = original.call(this);
		ctx.putImageData = image => writes.set(this, image.data);
		return ctx;
	});
	await click('.exhibitPublish');
	await fill(el('.exhibitName'), access);
	await click('input[value=' + access + ']');
	expect(el('.exhibitConfirm').disabled).toBe(false);
	const print = el('canvas.exhibitPrint');
	expect(print).toBeTruthy();
	expect([print.width, print.height]).toEqual([width, height]);
	const data = writes.get(print);
	expect(data.filter((n, i) => i % 4 === 0 && n === 255)).toHaveLength(1728);
	expect(data.filter((n, i) => i % 4 === 2 && n === 255)).toHaveLength(3456);
	await click('.exhibitConfirm');
	const payload = fixture.api.mock.calls.find(([api]) => api.endsWith('/publish'))[1];
	const sent = Uint8ClampedArray.from(globalThis.atob(payload.data), c => c.charCodeAt(0));
	for (let i = 3; i < sent.length; i += 4) if (sent[i]) sent[i] = 255;
	expect(data).toEqual(sent);
	expect(print.width).toBe(0);
});

test('平面見本の描画に失敗したら立体だけでは公開できない', async () => {
	const { click, el } = await preparedGallery();
	const get = globalThis.HTMLCanvasElement.prototype.getContext;
	const original = get.getMockImplementation();
	get.mockImplementation(function () {
		return this.matches('.exhibitPrint') ? null : original.call(this);
	});
	await click('.exhibitPublish');
	if (el('.exhibitName')) await fill(el('.exhibitName'), '確認');
	expect(el('button.exhibitConfirm:enabled')).toBeNull();
	expect(el('.exhibitError')).toBeTruthy();
});

test('引っ越し後は公開だけを禁止し、自分の作品は取り下げられる', async () => {
	const { click, el } = await preparedGallery();
	await click('.exhibitPublish');
	await fill(el('.exhibitName'), '公開前');
	fixture.account.movedTo = 'other';
	await flush();
	expect(el('.exhibitConfirm').disabled).toBe(true);
	galleryApi({ ...work, author: { ...work.author, id: 'viewer' } });
	await click('.exhibitCancel');
	expect(el('.exhibitPublish')).toBeNull();
	await click('.exhibitCard');
	await click('.exhibitWithdraw');
	await click('.exhibitConfirm');
	expect(fixture.api.mock.calls.filter(([api]) => api.endsWith('/withdraw'))).toHaveLength(1);
});

test('公開直前の引っ越しは権限エラーとして扱う', async () => {
	const { click, el } = await preparedGallery();
	await click('.exhibitPublish');
	await fill(el('.exhibitName'), '公開前');
	fixture.api.mockRejectedValueOnce({ code: 'YOUR_ACCOUNT_MOVED' });
	await click('.exhibitConfirm');
	expect(el('.exhibitError').textContent).toContain('権限');
});

test.each(['title', 'reason'])('絵文字の変換中は切らずに、貼り付けも API と同じ文字数にする（%s）', async kind => {
	const { click, el } = await preparedGallery();
	if (kind === 'title') await click('.exhibitPublish');
	else {
		await click('.exhibitCard');
		await click('.exhibitReport');
	}
	const input = el(kind === 'title' ? '.exhibitName' : '.exhibitReason');
	const text = '🧽'.repeat(kind === 'title' ? 60 : 400);
	expect(input.maxLength === -1 || input.maxLength >= text.length).toBe(true);
	input.dispatchEvent(new globalThis.Event('compositionstart'));
	await fill(input, text + 'あ');
	expect(input.value).toBe(text + 'あ');
	input.dispatchEvent(new globalThis.Event('compositionend'));
	await flush();
	expect(input.value).toBe(text);
	// 中ほどに貼り付けても元の末尾を捨てない。
	input.value = '泡' + text + '水';
	input.setSelectionRange(1 + text.length, 1 + text.length);
	input.dispatchEvent(new globalThis.InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
	await flush();
	expect(input.value).toBe('泡' + text.slice(4) + '水');
	await fill(input, text + '📷');
	expect(input.value).toBe(text);
	expect(el('.exhibitConfirm').disabled).toBe(false);
	await click('.exhibitConfirm');
	const call = fixture.api.mock.calls.find(([name]) => name.endsWith(kind === 'title' ? '/publish' : '/report'));
	expect(call[1][kind]).toBe(text);
});

test('追加読込した一覧では画面外の画像だけ解放し、再表示でも再取得しない', async () => {
	const observers = new Map();
	vi.stubGlobal('IntersectionObserver', class {
		constructor(callback) { this.callback = callback; }
		observe(target) { observers.set(target, this.callback); }
		unobserve(target) { observers.delete(target); }
		disconnect() { for (const [target, cb] of observers) if (cb === this.callback) observers.delete(target); }
	});
	const { click, el } = await mount();
	let id = 0;
	fixture.api.mockImplementation(async () => Array.from({ length: 12 }, () => ({ ...work, thumbnail, id: String(++id) })));
	await click('.gallery');
	const first = el('.exhibitCard canvas');
	const show = (canvas, isIntersecting) => observers.get(canvas)([{ target: canvas, isIntersecting }]);
	expect(first.width).toBe(0);
	show(first, true);
	expect(first.width).toBe(480);
	await click('.exhibitMore');
	const last = el('.exhibitCard:last-child canvas');
	expect(last.width).toBe(0);
	show(first, false);
	show(last, true);
	expect(first.width).toBe(0);
	expect(last.width).toBe(480);
	show(first, true);
	expect(first.width).toBe(480);
	const late = observers.get(first);
	prefer.s.nsfw = 'force';
	await flush();
	expect(el('.exhibitCard canvas')).toBeNull();
	expect(observers.has(first)).toBe(false);
	late([{ target: first, isIntersecting: true }]);
	expect(first.width).toBe(0);
	expect(fixture.api).toHaveBeenCalledTimes(2);
	expect(el('.exhibitCard')).toBeTruthy();
});

test.each(['pointerup', 'pointercancel', 'webglcontextlost'])('高速で放した場合だけ切れ端に投げる速度を与える（%s）', async end => {
	const { scene } = await mount();
	const { canvas, world } = scene;
	Object.defineProperties(canvas, { clientWidth: { value: 900 }, clientHeight: { value: 700 } });
	const send = (type, x, t) => {
		const event = new globalThis.PointerEvent(type, { pointerType: 'mouse', pointerId: 1, button: 0, clientX: x, clientY: 410 });
		Object.defineProperty(event, 'timeStamp', { value: t });
		canvas.dispatchEvent(event);
	};
	send('pointerdown', 650, 10);
	send('pointermove', 690, 30);
	send('pointermove', 775, 54);
	expect(world.grips.size).toBe(1);
	if (end === 'webglcontextlost') canvas.dispatchEvent(new globalThis.Event(end));
	else send(end, 775, 59);
	expect(world.grips.size).toBe(0);
	const speed = Math.max(...world.nodes.map(v => Math.hypot(v.x - v.px, v.y - v.py, v.z - v.pz)));
	if (end === 'pointerup') expect(speed).toBeGreaterThan(0.05);
	else expect(speed).toBe(0);
});

test('WebGL 喪失中は給水・視点・物理を止め、復旧時に時間を飛ばさない', async () => {
	const { click, scene } = await mount();
	const { world, canvas } = scene;
	await click('button[data-tool=wet]');
	await frame();
	point(canvas, 'pointerdown', 'touch');
	const start = world.time, water = world.totals().water;
	expect(water).toBeGreaterThan(5);
	canvas.dispatchEvent(new globalThis.Event('webglcontextlost'));
	const view = scene.saveView();
	point(canvas, 'pointermove', 'touch', 1, 750);
	point(canvas, 'pointerdown', 'mouse', 2, 690);
	canvas.dispatchEvent(new globalThis.WheelEvent('wheel', { deltaY: 80 }));
	canvas.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: '+' }));
	expect(canvas.hasPointerCapture(1) || canvas.hasPointerCapture(2)).toBe(false);
	n += 100;
	await frame();
	expect(world.time).toBe(start);
	expect(world.totals().water).toBe(water);
	expect(scene.saveView()).toEqual(view);
	expect(frames.size).toBe(0);
	await click('.settings');
	expect(scene.canvas.inert).toBe(true);
	await click('.settings');
	canvas.dispatchEvent(new globalThis.Event('webglcontextrestored'));
	await frame();
	expect(world.time - start).toBeGreaterThan(0);
	expect(world.time - start).toBeLessThan(0.03);
	expect(world.totals().water).toBeCloseTo(water);
});

test('WebGL 喪失中は検定の採点を進めず、復旧後に再開する', async () => {
	const { click, el, scene } = await mount();
	await click('.games');
	await click('[data-game=exam][data-level="0"]');
	const w = scene.world;
	w.tearBetween(w.cols[w.at(0.25, 0.5)], w.cols[w.at(0.75, 0.5)]);
	scene.canvas.dispatchEvent(new globalThis.Event('webglcontextlost'));
	for (let i = 0; i < 25; i++) await frame();
	expect(el('.gameResult')).toBeNull();
	scene.canvas.dispatchEvent(new globalThis.Event('webglcontextrestored'));
	for (let i = 0; i < 25 && !el('.gameResult'); i++) await frame();
	expect(el('.gameResult').dataset.pass).toBe('true');
});

test('WebGL 喪失中も平面の輪郭を編集でき、立体の彫刻だけ操作を止める', async () => {
	const { el, click, scene } = await mount();
	vi.stubGlobal('createImageBitmap', async () => ({ width: 64, height: 64, close: vi.fn() }));
	await click('.photo');
	await click('.photoChoose');
	sendFile(el('.photoFile'), new globalThis.Blob([photoBytes]));
	await vi.waitFor(() => expect(el('.editor').dataset.stage).toBe('outline'));
	scene.canvas.dispatchEvent(new globalThis.Event('webglcontextlost'));
	await flush();
	await click('.editZoomIn');
	expect(!!el('.editSurface').inert).toBe(false);
	const get = globalThis.HTMLCanvasElement.prototype.getContext;
	const surface = get.mock.results.find(({ value }) => value?.canvas === el('.editSurface')).value;
	expect(surface.drawImage).not.toHaveBeenCalled();
	await frame();
	expect(surface.drawImage).toHaveBeenCalled();
	expect(el('.editNext').disabled).toBe(true);
	scene.canvas.dispatchEvent(new globalThis.Event('webglcontextrestored'));
	await flush();
	expect(el('.editNext').disabled).toBe(false);
	await click('.editNext');
	expect(el('.editor').dataset.stage).toBe('relief');
	scene.canvas.dispatchEvent(new globalThis.Event('webglcontextlost'));
	await flush();
	expect(el('.editSurface').inert).toBe(true);
	expect(el('.editNext').disabled).toBe(true);
	await click('.editBack');
	expect(el('.editor').dataset.stage).toBe('outline');
	expect(el('.editSurface').inert).toBe(false);
});

test('工房を離れてドライブを破棄しても手前のダイアログは閉じない', async () => {
	const { default: MkDialog } = await import('@/components/MkDialog.vue');
	const { useHataGoesPickers } = await vi.importActual('@/utility/hatagoes-pickers.js');
	fixture.pick.mockImplementationOnce(useHataGoesPickers().selectDriveFiles);
	const { click, show } = await mount();
	await click('.photo');
	await click('.photoDrive');
	const doc = globalThis.document;
	const picker = () => doc.querySelector('.pickerHost .choose');
	await vi.dynamicImportSettled();
	await vi.waitFor(() => expect(!!picker()).toBe(true));
	const dialog = mountDialog(MkDialog, { input: { type: 'text', default: '' } }, {
		done: vi.fn(), closed: () => dialog.dispose(),
	});
	await flush();
	const cancel = dialog.host.querySelector('[data-testid=modal-dialog-cancel]');
	cancel.focus();
	show.value = false;
	await flush();
	expect(!!picker()).toBe(false);
	expect(doc.activeElement === cancel).toBe(true);
	escape();
	await flush();
	await frame();
	await frame();
	await vi.waitFor(() => expect(dialog.host.isConnected).toBe(false));
});

test('背景は板の絵から選び、その視点へ移り、次に開いたときも同じ背景になる', async () => {
	globalThis.localStorage.removeItem('hataSpongeRoom');
	const { click, el, scene } = await mount();
	await frame();
	expect(el('.studio').dataset.room).toBe('bench');
	await click('.utilities .rooms');
	expect(el('.utilities .rooms i').classList.contains('ti-x')).toBe(true);
	expect(scene.portraits).toHaveBeenCalledOnce();
	expect(scene.portraits.mock.calls[0][0]).toHaveLength(rooms.length);
	expect(el('.flyout.rooms input:checked').value).toBe('bench');
	await click('.flyout.rooms input[value=night]');
	expect(el('.studio').dataset.room).toBe('night');
	expect(scene.bench.room.value).toBe(4);
	expect(scene.view.pitch).toBeCloseTo(rooms[0].pitch);
	for (let i = 0; i < 30; i++) await frame();
	expect(scene.view.pitch).toBeCloseTo(rooms[4].pitch);
	const again = await mount();
	expect(again.scene.bench.room.value).toBe(4);
	expect(again.scene.view.pitch).toBeCloseTo(rooms[4].pitch);
	globalThis.localStorage.removeItem('hataSpongeRoom');
});

test('写真の加工とミニゲームは作業台の光で行い、戻ると選んだ背景と視点に戻る', async () => {
	const { click, el, scene } = await mount();
	await click('.utilities .rooms');
	await click('.flyout.rooms input[value=bath]');
	for (let i = 0; i < 30; i++) await frame();
	await click('.utilities .rooms');
	const view = scene.saveView();
	await click('.photo');
	expect(scene.bench.room.value).toBe(0);
	await click('.editCancel');
	expect(el('.studio').dataset.mode).toBe('studio');
	expect(scene.bench.room.value).toBe(2);
	expect(scene.saveView()).toEqual(view);
	await click('.games');
	expect(scene.bench.room.value).toBe(0);
	globalThis.localStorage.removeItem('hataSpongeRoom');
});

test('背景を替える移動は、作業面に触れた所で止まる', async () => {
	const { click, scene } = await mount();
	await click('.utilities .rooms');
	await click('.flyout.rooms input[value=porch]');
	await frame();
	scene.canvas.dispatchEvent(new globalThis.WheelEvent('wheel', { deltaY: 80 }));
	const { pitch } = scene.view;
	for (let i = 0; i < 10; i++) await frame();
	expect(scene.view.pitch).toBe(pitch);
	expect(pitch).toBeGreaterThan(rooms[3].pitch);
	globalThis.localStorage.removeItem('hataSpongeRoom');
});
