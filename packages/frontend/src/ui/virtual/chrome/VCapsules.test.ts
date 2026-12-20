/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 火から立ちのぼる投稿のカプセル（VCapsules・VCapsuleFull。モック ui/capsules-ui.js の DOM と見極め、index.html の .cap*）。
// 景色（world.js）は [data-capsule-id] の要素の位置・濃さ・重なり・見え隠れと層の --day を書き、本体の押しを capsuleTap で知らせる。
// ここでは景色を、知らせの入れ物と setCapsuleOpen だけの偽物にする。本物の API（リアクション）は data/cards.ts の偽物。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_ACTIONS, V_WORLD, createVActions, registerActions } from '../inject.js';
import { listenEsc } from '../esc.js';
import { useVHistory } from '../use-v-history.js';
import { createCapsuleNotes } from '../data/capsule-notes.js';
import { personLook } from '../person-look.js';
import VCapsules from './VCapsules.vue';
import type * as Misskey from 'cherrypick-js';
import type { App, Ref } from 'vue';
import type { VCapsuleNotes } from '../data/capsule-notes.js';
import type { VCapsuleTimeline, VCapsuleView, VEmitter, VFrame, VWorld, VWorldEvents } from '../world-types.js';

const mocks = vi.hoisted(() => ({
	faces: [] as Array<{ id: string; hue: number; size: number; image: unknown }>,
	loadAvatar: vi.fn(async (_p: unknown): Promise<HTMLImageElement | null> => null),
	setReaction: vi.fn(),
	showError: vi.fn(),
	prefer: { s: { nsfw: 'respect', disableShowingAnimatedImages: false, showingAnimatedImages: 'always', nicknameEnabled: false }, r: { nicknameMap: { value: {} } } },
	// 本物の Mfm が読み込む check-permissions は、読み込んだときに $i.policies を見る
	me: { id: 'me', policies: {} } as { id: string; policies?: object } | null,
}));

vi.mock('../scene/presence.js', () => ({
	drawAvatar: (person: { id: string; hue: number; image?: unknown }, size: number, canvas: HTMLCanvasElement) => {
		mocks.faces.push({ id: person.id, hue: person.hue, size, image: person.image ?? null });
		return canvas;
	},
}));
vi.mock('../data/avatar.js', () => ({ loadAvatarImage: mocks.loadAvatar }));
vi.mock('../data/cards.js', () => ({ setReaction: mocks.setReaction, showError: mocks.showError }));
vi.mock('@/preferences.js', () => ({ prefer: mocks.prefer }));
vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
// 本物の Mfm の葉のうち、ここで見ない物は中身だけ出す偽物にする（本物は os・router まで読み込む。MkMfm.reuse.test と同じやり方）
const mfmLeaf = vi.hoisted(() => async () => {
	const { defineComponent, h: el } = await import('vue');
	return { default: defineComponent({ setup: (_p, { slots }) => () => el('span', slots.default?.()) }) };
});
vi.mock('@/components/global/MkUrl.vue', mfmLeaf);
vi.mock('@/components/global/MkTime.vue', mfmLeaf);
vi.mock('@/components/MkLink.vue', mfmLeaf);
vi.mock('@/components/MkMention.vue', mfmLeaf);
vi.mock('@/components/global/MkEmoji.vue', mfmLeaf);
vi.mock('@/components/MkCode.vue', mfmLeaf);
vi.mock('@/components/MkCodeInline.vue', mfmLeaf);
vi.mock('@/components/MkGoogle.vue', mfmLeaf);
vi.mock('@/components/MkSparkle.vue', mfmLeaf);
vi.mock('@/components/global/MkA.vue', mfmLeaf);
vi.mock('@/components/global/MkCustomEmoji.vue', async () => {
	const { defineComponent, h: el } = await import('vue');
	return { default: defineComponent({
		props: { name: String, url: String, host: String, normal: Boolean },
		setup: p => () => el('img', { src: p.url ?? `/emoji/${p.name}${p.host ? `@${p.host}` : ''}.webp`, alt: `:${p.name}:` }),
	}) };
});

type Note = Misskey.entities.Note;
const alice = { id: 'u1', username: 'alice', host: null, name: 'Alice', avatarUrl: 'https://example.test/a.webp' } as Misskey.entities.UserLite;
const meUser = { id: 'me', username: 'me', host: null, name: 'わたし', avatarUrl: null } as unknown as Misskey.entities.UserLite;
const makeNote = (id: string, o: Partial<Note> = {}): Note => ({
	id, createdAt: new Date(Date.now() - 30_000).toISOString(), userId: 'u1', user: alice, text: `text of ${id}`, cw: null, visibility: 'public', localOnly: false,
	reactions: {}, reactionEmojis: {}, myReaction: null, repliesCount: 0, renoteCount: 0, files: [], fileIds: [], emojis: {}, ...o,
}) as unknown as Note;
const view = (id: string, o: Partial<VCapsuleView> = {}): VCapsuleView => ({ id, text: `text of ${id}`, mine: false, ...o });
const frameOf = (dt: number): VFrame => ({ dt, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });

let world: { events: VEmitter<VWorldEvents>; setCapsuleOpen: ReturnType<typeof vi.fn> };
let notes: VCapsuleNotes;
const openNote = vi.fn();
const openComposer = vi.fn();
const toast = vi.fn();
let app: App | undefined;
let layer: HTMLElement;
let unlistenEsc: (() => void) | null = null;

/** 景色の capsuleLayer（virtual.vue の #v-capsules）の中に描く。calm は動きを減らす設定（大きさをすぐ変える） */
function mount(o: { calm?: boolean; hataria?: boolean; timeline?: Ref<VCapsuleTimeline> } = {}) {
	layer = window.document.createElement('div');
	layer.id = 'v-capsules';
	window.document.body.append(layer);
	world = { events: createEmitter<VWorldEvents>(), setCapsuleOpen: vi.fn() };
	const actions = createVActions({ goToPage: () => true });
	registerActions(actions, { openNote, openComposer, toast });
	app = createApp({ render: () => h(VCapsules, { notes, calm: o.calm ?? true, hataria: o.hataria, timeline: o.timeline?.value }) });
	app.provide(V_WORLD, world as unknown as VWorld);
	app.provide(V_ACTIONS, actions);
	app.mount(layer);
	unlistenEsc = listenEsc(window);
}

const flush = async () => { for (let i = 0; i < 4; i++) await nextTick(); };
const show = async (capsules: VCapsuleView[], openId: string | null = null) => {
	world.events.emit('capsulesChanged', { capsules, openId });
	await flush();
};
const frame = (dt: number) => world.events.emit('frame', frameOf(dt));
const caps = () => [...layer.querySelectorAll<HTMLElement>(':scope > [data-capsule-id]')];
const capOf = (id: string) => layer.querySelector<HTMLElement>(`:scope > [data-capsule-id="${id}"]`)!;
const mainOf = (id: string) => capOf(id).querySelector<HTMLButtonElement>(':scope > .cap-clip > button.cap-main')!;
const fullOf = (id: string) => capOf(id).querySelector<HTMLElement>(':scope > .cap-clip > .cap-full');
/** モジュールの class（_名前_ハッシュ）を外した、モックの素の class 名 */
const plain = (e: Element) => [...e.classList].filter(n => !n.startsWith('_')).join('.');
const isOpen = (id: string) => capOf(id).classList.contains('open');

/** マウスで動かして乗せる（止まったポインタの下に流れてきただけでは開かない） */
function pointIn(id: string, type = 'mouse') {
	capOf(id).dispatchEvent(new PointerEvent('pointerenter', { pointerType: type }));
	capOf(id).dispatchEvent(new PointerEvent('pointermove', { pointerType: type, movementX: 3, bubbles: true }));
}

function pointOut(id: string, type = 'mouse') {
	capOf(id).dispatchEvent(new PointerEvent('pointerleave', { pointerType: type }));
}

/** 乗せて 140ms 留まり、広げる */
async function hoverOpen(id: string) {
	pointIn(id);
	frame(150);
	await flush();
}

beforeEach(() => {
	mocks.faces.length = 0;
	mocks.me = { id: 'me', policies: {} };
	for (const m of [openNote, openComposer, toast, mocks.setReaction, mocks.showError]) m.mockReset();
	mocks.loadAvatar.mockReset().mockResolvedValue(null);
	mocks.setReaction.mockImplementation(async (_id: string, _from: string | null, to: string | null) => to);
	notes = createCapsuleNotes();
	// たたんだ札は 120×34、広げると 300×220（happy-dom は大きさを測らないので、class で返す）
	vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
		return this.classList.contains('cap') ? (this.classList.contains('open') ? 300 : 120) : 0;
	});
	vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
		if (!this.classList.contains('cap')) return 0;
		if (!this.classList.contains('open')) return 34;
		// 注意書きの本文を開くと高くなる
		const text = this.querySelector<HTMLElement>('.cap-full-text');
		return text && !text.hidden && this.querySelector('.cap-full-cw') ? 260 : 220;
	});
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => {
		return { left: 100, top: 200, width: 120, height: 34, right: 220, bottom: 234, x: 100, y: 200, toJSON: () => ({}) } as DOMRect;
	});
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	unlistenEsc?.();
	unlistenEsc = null;
	layer.remove();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

describe('たたんだ札（モック spawn の DOM）', () => {
	test('capsulesChanged の数だけ、#v-capsules の直下に [data-capsule-id] のカプセルが並ぶ。中に本体のボタン', async () => {
		notes.put(makeNote('a'));
		notes.put(makeNote('b', { userId: 'me', user: meUser }));
		mount();
		await show([view('a'), view('b', { mine: true })]);
		expect(caps().map(e => e.dataset.capsuleId)).toEqual(['a', 'b']);
		const a = capOf('a');
		expect(a.tagName).toBe('DIV');
		expect(plain(a)).toBe('cap');
		expect(plain(capOf('b'))).toBe('cap.own');
		expect(a.getAttribute('role')).toBe('group');
		expect([...a.children].map(plain)).toEqual(['cap-clip', 'cap-tail']);
		expect(a.querySelector(':scope > .cap-tail')!.tagName).toBe('SPAN');
		const main = mainOf('a');
		expect(main.type).toBe('button');
		expect(main.hasAttribute('data-capsule-main')).toBe(true);
		expect([...main.children].map(e => `${e.tagName}.${plain(e)}`)).toEqual(['CANVAS.cap-av', 'SPAN.cap-text']);
		expect(main.querySelector('.cap-text')!.textContent).toBe('text of a');
		expect(main.getAttribute('aria-expanded')).toBe('false');

		await show([view('b', { mine: true })]);
		expect(caps().map(e => e.dataset.capsuleId)).toEqual(['b']);
	});

	test('名前と字を読み上げる（自分は「あなた」）。顔は本物のアバター（56 で描き、読めたら描き直す）', async () => {
		const img = new Image();
		let loaded!: (v: HTMLImageElement | null) => void;
		mocks.loadAvatar.mockImplementation(p => ((p as { avatarUrl: string | null }).avatarUrl ? new Promise(r => { loaded = r; }) : Promise.resolve(null)));
		notes.put(makeNote('a', { text: 'こんにちは' }));
		notes.put(makeNote('b', { userId: 'me', user: meUser }));
		mount();
		await show([view('a', { text: 'こんにちは' }), view('b', { mine: true, text: 'やあ' })]);
		expect(capOf('a').getAttribute('aria-label')).toBe('Alice：こんにちは');
		expect(mainOf('a').getAttribute('aria-label')).toBe('Alice：こんにちは');
		expect(mainOf('b').getAttribute('aria-label')).toBe('あなた：やあ');
		expect(mocks.faces).toContainEqual({ id: 'u1', hue: personLook('u1').hue, size: 56, image: null });
		expect(mocks.loadAvatar).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1', avatarUrl: 'https://example.test/a.webp' }));
		loaded(img);
		await flush();
		expect(mocks.faces).toContainEqual({ id: 'u1', hue: personLook('u1').hue, size: 56, image: img });
	});

	test('注意書き（控えの投稿の cw）があれば .cap-cw と ti-eye-off。読み上げは「注意書き：…」', async () => {
		notes.put(makeNote('a', { cw: 'ねたばれ', text: '犯人は' }));
		mount();
		await show([view('a', { text: 'ねたばれ' })]);
		const text = mainOf('a').querySelector<HTMLElement>(':scope > .cap-text')!;
		expect(plain(text)).toBe('cap-text.cap-cw');
		const icon = text.querySelector('i')!;
		expect(icon.className.replace(/\s*_\S+/g, '')).toBe('ti ti-eye-off');
		expect(icon.getAttribute('aria-hidden')).toBe('true');
		expect(text.textContent).toBe('ねたばれ');
		expect(mainOf('a').getAttribute('aria-label')).toBe('Alice：注意書き：ねたばれ');
	});

	test('控えに投稿がない id は、字だけの札（作った顔・名前なし・広げない）', async () => {
		mount();
		await show([view('x', { text: 'だれか' })]);
		expect(plain(mainOf('x').querySelector('.cap-text')!)).toBe('cap-text');
		expect(mainOf('x').getAttribute('aria-label')).toBe('だれか');
		expect(mainOf('x').hasAttribute('aria-expanded')).toBe(false);
		expect(mocks.faces).toContainEqual({ id: 'x', hue: personLook('x').hue, size: 56, image: null });
		expect(mocks.loadAvatar).not.toHaveBeenCalled();
		await hoverOpen('x');
		expect(isOpen('x')).toBe(false);
		expect(world.setCapsuleOpen).not.toHaveBeenCalled();
	});

	test('出ていたカプセルが一覧から消えたら、控えからも投稿を消す', async () => {
		notes.put(makeNote('a'));
		notes.put(makeNote('b'));
		mount();
		await show([view('a')]);
		await show([]);
		expect(notes.get('a')).toBeNull();
		expect(notes.get('b')).not.toBeNull();
	});
});

describe('HATARIA の投影', () => {
	test('新着の粒子は採用済みの投稿だけ。切り替えでは旧カプセルへの操作をすぐ止め、600msで片付ける', async () => {
		vi.useFakeTimers();
		const timeline = ref<VCapsuleTimeline>('home');
		mount({ hataria: true, calm: false, timeline });
		notes.put(makeNote('old'));
		await show([view('old')]);
		const old = capOf('old');
		expect(old.querySelector('[data-pixels]')?.textContent).toBe('');
		expect(old.dataset.projection).toBe('arrival');
		timeline.value = 'local';
		await show([]);
		expect(caps()).toHaveLength(0);
		expect(old.hasAttribute('inert')).toBe(true);
		expect(old.dataset.projection).toBe('split');
		expect(notes.get('old')).toBeNull();
		vi.advanceTimersByTime(150);
		await show([view('new')]);
		expect(capOf('new').dataset.projection).toBe('form');
		expect(capOf('new').hasAttribute('inert')).toBe(true);
		vi.advanceTimersByTime(250);
		expect(capOf('new').hasAttribute('inert')).toBe(false);
		expect(layer.contains(old)).toBe(true);
		vi.advanceTimersByTime(200);
		expect(layer.contains(old)).toBe(false);
		expect(caps().map(c => c.dataset.capsuleId)).toEqual(['new']);
	});

	test('連打では前の消滅演出を残さず、遅れて届いた投稿は通常の新着にする', async () => {
		vi.useFakeTimers();
		const timeline = ref<VCapsuleTimeline>('home');
		mount({ hataria: true, calm: false, timeline });
		await show([view('a')]);
		const first = capOf('a');
		timeline.value = 'local';
		await show([]);
		vi.advanceTimersByTime(120);
		timeline.value = 'social';
		await show([]);
		expect(layer.contains(first)).toBe(false);
		vi.advanceTimersByTime(610);
		await show([view('b', { arrival: 'quiet' })]);
		expect(capOf('b').dataset.projection).toBe('arrival');
		expect(capOf('b').querySelectorAll('[data-pixels] > *')).toHaveLength(1);
	});

	test('動きを減らしたときは粒子を作らず、キーボードで広げてカードを開ける', async () => {
		notes.put(makeNote('a'));
		mount({ hataria: true, calm: true });
		await show([view('a')]);
		expect(capOf('a').hasAttribute('data-hataria')).toBe(true);
		expect(capOf('a').querySelector('[data-pixels]')).toBeNull();
		mainOf('a').focus();
		await flush();
		expect(isOpen('a')).toBe(true);
		world.events.emit('capsuleTap', { noteId: 'a' });
		expect(openNote).toHaveBeenCalledOnce();
	});
});

describe('本体を押す（景色の capsuleTap）', () => {
	test('控えの投稿で、カプセルの矩形の中心からカードを開く（VActions.openNote）', async () => {
		const a = makeNote('a');
		notes.put(a);
		mount();
		await show([view('a')]);
		world.events.emit('capsuleTap', { noteId: 'a' });
		expect(openNote).toHaveBeenCalledExactlyOnceWith(a, { from: { x: 160, y: 217 } });
	});

	test('控えにない id は id で開く（カードの層が notes/show で読む）', async () => {
		mount();
		await show([view('x')]);
		world.events.emit('capsuleTap', { noteId: 'x' });
		expect(openNote).toHaveBeenCalledExactlyOnceWith('x', { from: { x: 160, y: 217 } });
	});

	test('広げていたものは、景色が閉じた知らせ（openId: null）で閉じる', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		expect(isOpen('a')).toBe(true);
		world.setCapsuleOpen.mockClear();
		// 景色は本体の押しで閉じてから知らせる（world.js の click）
		await show([view('a')], null);
		world.events.emit('capsuleTap', { noteId: 'a' });
		await flush();
		expect(isOpen('a')).toBe(false);
		expect(world.setCapsuleOpen).not.toHaveBeenCalled();
		expect(openNote).toHaveBeenCalledOnce();
	});
});

describe('広げる・閉じる（createHoverIntent とキーボード）', () => {
	test('マウスで動かして乗せ、140ms 留まると広がる。広げきった大きさで setCapsuleOpen(id, size)', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		pointIn('a');
		frame(100);
		await flush();
		expect(isOpen('a')).toBe(false);
		frame(50);
		await flush();
		expect(isOpen('a')).toBe(true);
		expect(mainOf('a').getAttribute('aria-expanded')).toBe('true');
		expect(fullOf('a')).not.toBeNull();
		expect(world.setCapsuleOpen).toHaveBeenLastCalledWith('a', { w: 300, h: 220 });
	});

	test('離れると 260ms 待って閉じ、setCapsuleOpen(null)。その間に戻れば開いたまま', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		pointOut('a');
		frame(200);
		pointIn('a');
		frame(200);
		await flush();
		expect(isOpen('a')).toBe(true);
		pointOut('a');
		frame(270);
		await flush();
		expect(isOpen('a')).toBe(false);
		expect(mainOf('a').getAttribute('aria-expanded')).toBe('false');
		expect(world.setCapsuleOpen).toHaveBeenLastCalledWith(null);
		// 広げたカードの中身は残す（次に広げるときに作り直さない）
		expect(fullOf('a')).not.toBeNull();
	});

	test('時計は景色のコマ（frame の dt）で進む。コマが来なければ広がらない', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		pointIn('a');
		await new Promise(r => window.setTimeout(r, 200));
		await flush();
		expect(isOpen('a')).toBe(false);
		frame(16);
		for (let i = 0; i < 8; i++) frame(16);
		await flush();
		expect(isOpen('a')).toBe(true);
	});

	test('指（touch）では広げない。止まったポインタの下に流れてきただけ（動きのない move）でも広げない', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		pointIn('a', 'touch');
		frame(500);
		capOf('a').dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
		capOf('a').dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', bubbles: true }));
		frame(500);
		await flush();
		expect(isOpen('a')).toBe(false);
		expect(world.setCapsuleOpen).not.toHaveBeenCalled();
	});

	test('1 つ広げたら、前のものは閉じる', async () => {
		notes.put(makeNote('a'));
		notes.put(makeNote('b'));
		mount();
		await show([view('a'), view('b')]);
		await hoverOpen('a');
		pointOut('a');
		await hoverOpen('b');
		expect(isOpen('a')).toBe(false);
		expect(isOpen('b')).toBe(true);
		// はじめて広げるときは、中身を描く前に流れを止め（size なし）、描いてから測った大きさを渡す
		expect(world.setCapsuleOpen.mock.calls).toEqual([['a', null], ['a', { w: 300, h: 220 }], [null], ['b', null], ['b', { w: 300, h: 220 }]]);
	});

	test('景色が閉じた（openId: null。ページを移った・止めた）ら閉じる。景色には知らせ返さない', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		world.setCapsuleOpen.mockClear();
		await show([view('a')], null);
		expect(isOpen('a')).toBe(false);
		expect(world.setCapsuleOpen).not.toHaveBeenCalled();
		// 乗せたままでも、また動かすまでは開き直さない
		frame(500);
		await flush();
		expect(isOpen('a')).toBe(false);
	});

	test('景色が広げたままの知らせ（openId が同じ）では閉じない', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		await show([view('a'), view('b')], 'a');
		expect(isOpen('a')).toBe(true);
	});

	test('キーボードで本体を選ぶ（:focus-visible）と広がり、カプセルの外へ移ると閉じる', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		const outside = window.document.createElement('button');
		window.document.body.append(outside);
		mainOf('a').focus();
		await flush();
		expect(isOpen('a')).toBe(true);
		expect(world.setCapsuleOpen).toHaveBeenLastCalledWith('a', { w: 300, h: 220 });
		// 広げたカードの中へ移っても閉じない
		fullOf('a')!.querySelector<HTMLButtonElement>('.cap-full-emoji')!.focus();
		await flush();
		expect(isOpen('a')).toBe(true);
		outside.focus();
		await flush();
		expect(isOpen('a')).toBe(false);
		outside.remove();
	});

	test('マウスで押して焦点が来ただけ（:focus-visible でない）では広げない', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		const matches = Element.prototype.matches;
		vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, s: string) {
			return s === ':focus-visible' ? false : matches.call(this, s);
		});
		mainOf('a').focus();
		await flush();
		expect(isOpen('a')).toBe(false);
	});

	test('Esc で閉じ、フォーカスを本体へ返す（開き直さない）', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		mainOf('a').focus();
		await flush();
		const emoji = fullOf('a')!.querySelector<HTMLButtonElement>('.cap-full-emoji')!;
		emoji.focus();
		emoji.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await flush();
		expect(isOpen('a')).toBe(false);
		expect(window.document.activeElement).toBe(mainOf('a'));
		expect(world.setCapsuleOpen).toHaveBeenLastCalledWith(null);
		// 閉じたあとの Esc は、ほかの板のもの（ここでは何もしない）
		world.setCapsuleOpen.mockClear();
		mainOf('a').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(world.setCapsuleOpen).not.toHaveBeenCalled();
	});

	test('乗せて広げ、離れて閉じても、ブラウザの履歴は積まない（B-I1）。乗せて広げた間の Esc は閉じ、キーボードで広げたときは今までどおり積む', async () => {
		notes.put(makeNote('a'));
		notes.put(makeNote('b'));
		mount();
		await show([view('a'), view('b')]);
		const hist = { state: null as unknown, pushState: vi.fn(), replaceState: vi.fn((s: unknown) => { hist.state = s; }), go: vi.fn() };
		const h = useVHistory({ world: { events: world.events, goToPage: vi.fn(() => true) }, board: () => null, historyApi: hist, target: new EventTarget() as unknown as Window });
		try {
			await hoverOpen('a');
			expect(isOpen('a')).toBe(true);
			pointOut('a');
			frame(270);
			await flush();
			expect(isOpen('a')).toBe(false);
			expect(hist.pushState).not.toHaveBeenCalled();
			expect(hist.go).not.toHaveBeenCalled();

			// 乗せて広げている間の Esc は、今までどおり積み重ねで閉じる（履歴には触らない）
			await hoverOpen('a');
			const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
			window.document.body.dispatchEvent(ev);
			await flush();
			expect(ev.defaultPrevented).toBe(true);
			expect(isOpen('a')).toBe(false);
			expect(hist.pushState).not.toHaveBeenCalled();
			expect(hist.go).not.toHaveBeenCalled();
			pointOut('a');
			frame(270);
			await flush();

			// キーボードで広げたときは、戻るで閉じられるように 1 つ積む
			const outside = window.document.createElement('button');
			window.document.body.append(outside);
			mainOf('b').focus();
			await flush();
			expect(isOpen('b')).toBe(true);
			expect(hist.pushState).toHaveBeenCalledTimes(1);
			outside.focus();
			await flush();
			expect(hist.go).toHaveBeenCalledExactlyOnceWith(-1);
			outside.remove();
		} finally {
			h.dispose();
		}
	});

	test('広げているカプセルが景色から消えたら、Esc の積み重ねからも外す', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		await show([], null);
		expect(caps()).toEqual([]);
		const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
		window.document.body.dispatchEvent(ev);
		expect(ev.defaultPrevented).toBe(false);
	});

	test('大きさは幅と高さを補ってなめらかに変え（.sizing）、340ms のあとで外す', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		notes.put(makeNote('a'));
		mount({ calm: false });
		await show([view('a')]);
		await hoverOpen('a');
		const el = capOf('a');
		expect(el.classList.contains('sizing')).toBe(true);
		expect([el.style.width, el.style.height]).toEqual(['300px', '220px']);
		vi.advanceTimersByTime(380);
		expect(el.classList.contains('sizing')).toBe(false);
		expect([el.style.width, el.style.height]).toEqual(['', '']);
		// 閉じるときは .closing のまますぼみ、終わったら外す
		pointOut('a');
		frame(270);
		await flush();
		expect(el.classList.contains('closing')).toBe(true);
		expect([el.style.width, el.style.height]).toEqual(['120px', '34px']);
		vi.advanceTimersByTime(380);
		expect(el.classList.contains('closing')).toBe(false);
		expect(el.classList.contains('sizing')).toBe(false);
	});

	test('外したら景色のコマを聞くのをやめる', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		pointIn('a');
		app!.unmount();
		app = undefined;
		frame(500);
		expect(world.setCapsuleOpen).not.toHaveBeenCalled();
	});
});

describe('景色との約束（要素の 4 つの性質は景色が書く）', () => {
	test('[data-capsule-id] の transform・opacity・z-index・visibility を描き直しで上書きしない', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		const el = capOf('a');
		el.style.transform = 'translate3d(10px, 20px, 0) translate(-50%, -50%) scale(0.800)';
		el.style.opacity = '0.500';
		el.style.zIndex = '960';
		el.style.visibility = 'hidden';
		const before = [el.style.transform, el.style.opacity, el.style.zIndex, el.style.visibility];
		await show([view('a'), view('b')]);
		await hoverOpen('a');
		pointOut('a');
		frame(270);
		await show([view('a')], null);
		expect(capOf('a')).toBe(el);
		expect([el.style.transform, el.style.opacity, el.style.zIndex, el.style.visibility]).toEqual(before);
	});

	test('部品のテンプレートは style を縛らない', () => {
		for (const f of ['VCapsules.vue', 'VCapsuleFull.vue']) {
			const src = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome', f), 'utf8');
			const template = src.slice(src.indexOf('<template>'), src.lastIndexOf('</template>'));
			expect(template).not.toMatch(/(?::|v-bind:)style\b/);
		}
	});
});

describe('広げたカード（モック buildFull）', () => {
	test('頭は顔（72 で描く）・名前（本物の Mfm）・@ユーザー名・「〜秒前」。本文は Mfm。押すとカードで開く', async () => {
		const a = makeNote('a', { text: 'こんにちは' });
		notes.put(a);
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		const full = fullOf('a')!;
		expect([...full.children].map(plain)).toEqual(['cap-full-head', 'cap-full-body', 'cap-full-reacts', 'cap-full-bar']);
		const head = full.querySelector(':scope > .cap-full-head')!;
		expect([...head.children].map(e => `${e.tagName}.${plain(e)}`)).toEqual(['CANVAS.cap-full-av', 'DIV.cap-full-who', 'SPAN.cap-full-time']);
		expect(mocks.faces).toContainEqual(expect.objectContaining({ id: 'u1', size: 72 }));
		const who = head.querySelector(':scope > .cap-full-who')!;
		expect([...who.children].map(plain)).toEqual(['cap-full-name', 'cap-full-handle']);
		expect(who.querySelector('.cap-full-name')!.textContent).toBe('Alice');
		expect(who.querySelector('.cap-full-handle')!.textContent).toBe('@alice');
		expect(head.querySelector('.cap-full-time')!.textContent).toBe('30秒前');
		const body = full.querySelector<HTMLElement>(':scope > .cap-full-body')!;
		expect(body.title).toBe('カードで開く');
		expect([...body.children].map(e => `${e.tagName}.${plain(e)}`)).toEqual(['P.cap-full-text']);
		expect(body.textContent).toBe('こんにちは');
		body.click();
		await flush();
		expect(openNote).toHaveBeenCalledExactlyOnceWith(a, { from: { x: 160, y: 217 } });
		expect(isOpen('a')).toBe(false);
		expect(world.setCapsuleOpen).toHaveBeenLastCalledWith(null);
	});

	test('相対時刻はモックの ago の区切り（分・時間）。自分の投稿の名前は「あなた」', async () => {
		notes.put(makeNote('a', { createdAt: new Date(Date.now() - 125_000).toISOString() }));
		notes.put(makeNote('b', { userId: 'me', user: meUser, createdAt: new Date(Date.now() - 7_300_000).toISOString() }));
		mount();
		await show([view('a'), view('b', { mine: true })]);
		await hoverOpen('a');
		expect(fullOf('a')!.querySelector('.cap-full-time')!.textContent).toBe('2分前');
		pointOut('a');
		await hoverOpen('b');
		expect(fullOf('b')!.querySelector('.cap-full-name')!.textContent).toBe('あなた');
		expect(fullOf('b')!.querySelector('.cap-full-handle')!.textContent).toBe('@me');
		expect(fullOf('b')!.querySelector('.cap-full-time')!.textContent).toBe('2時間前');
	});

	test('注意書きは「本文を見る」「隠す」で開け閉めし、aria-expanded を付け、大きさを測り直す', async () => {
		notes.put(makeNote('a', { cw: 'ねたばれ', text: '犯人は' }));
		mount();
		await show([view('a', { text: 'ねたばれ' })]);
		await hoverOpen('a');
		const body = fullOf('a')!.querySelector<HTMLElement>('.cap-full-body')!;
		expect([...body.children].map(e => `${e.tagName}.${plain(e)}`)).toEqual(['P.cap-full-cw', 'BUTTON.cap-full-cwbtn', 'P.cap-full-text']);
		const cw = body.querySelector('.cap-full-cw')!;
		expect(cw.querySelector('i')!.className.replace(/\s*_\S+/g, '')).toBe('ti ti-eye-off');
		expect(cw.textContent).toBe('ねたばれ');
		const btn = body.querySelector<HTMLButtonElement>('.cap-full-cwbtn')!;
		const text = body.querySelector<HTMLElement>('.cap-full-text')!;
		expect(btn.type).toBe('button');
		expect([btn.textContent, btn.getAttribute('aria-expanded'), text.hidden]).toEqual(['本文を見る', 'false', true]);
		btn.click();
		await flush();
		expect([btn.textContent, btn.getAttribute('aria-expanded'), text.hidden]).toEqual(['隠す', 'true', false]);
		expect(text.textContent).toBe('犯人は');
		expect(world.setCapsuleOpen).toHaveBeenLastCalledWith('a', { w: 300, h: 260 });
		// 本文の開け閉めではカードで開かない
		expect(openNote).not.toHaveBeenCalled();
		btn.click();
		await flush();
		expect([btn.textContent, btn.getAttribute('aria-expanded'), text.hidden]).toEqual(['本文を見る', 'false', true]);
		expect(world.setCapsuleOpen).toHaveBeenLastCalledWith('a', { w: 300, h: 220 });
	});

	test('画像があれば .cap-full-img（「画像」と ti-photo）。閲覧注意なら .sensitive と「閲覧注意の画像」と ti-eye-off', async () => {
		const file = (isSensitive: boolean) => ({ id: 'f', type: 'image/png', url: 'https://example.test/f.png', thumbnailUrl: null, isSensitive, comment: null });
		notes.put(makeNote('a', { files: [file(false)] as unknown as Note['files'] }));
		notes.put(makeNote('b', { files: [file(false), file(true)] as unknown as Note['files'] }));
		mount();
		await show([view('a'), view('b')]);
		await hoverOpen('a');
		const img = fullOf('a')!.querySelector<HTMLElement>('.cap-full-body > .cap-full-img')!;
		expect(plain(img)).toBe('cap-full-img');
		expect([...img.children].map(e => e.tagName)).toEqual(['I', 'SPAN']);
		expect(img.querySelector('i')!.className.replace(/\s*_\S+/g, '')).toBe('ti ti-photo');
		expect(img.querySelector('span')!.textContent).toBe('画像');
		pointOut('a');
		await hoverOpen('b');
		const s = fullOf('b')!.querySelector<HTMLElement>('.cap-full-img')!;
		expect(plain(s)).toBe('cap-full-img.sensitive');
		expect(s.querySelector('i')!.className.replace(/\s*_\S+/g, '')).toBe('ti ti-eye-off');
		expect(s.querySelector('span')!.textContent).toBe('閲覧注意の画像');
	});

	test('リアクションの札は本物の reactions。自分のものに .reacted。下の段にすぐ押せる 6 つと返信・カードで開く', async () => {
		notes.put(makeNote('a', { reactions: { '👍': 2, ':blob@.:': 1 }, myReaction: '👍' }));
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		const full = fullOf('a')!;
		const chips = [...full.querySelectorAll<HTMLButtonElement>(':scope > .cap-full-reacts > button.cap-full-react')];
		expect(chips.map(plain)).toEqual(['cap-full-react.reacted', 'cap-full-react']);
		expect(chips[0].textContent).toBe('👍2');
		expect(chips[0].querySelector(':scope > .cap-full-count')!.textContent).toBe('2');
		expect(chips[0].getAttribute('aria-label')).toBe('👍 2（付けています）');
		expect(chips[0].getAttribute('aria-pressed')).toBe('true');
		expect(chips[1].querySelector('img')!.getAttribute('src')).toContain('/emoji/blob.webp');
		expect(chips[1].getAttribute('aria-label')).toBe(':blob: 1');
		expect(chips[1].getAttribute('aria-pressed')).toBe('false');

		const bar = full.querySelector(':scope > .cap-full-bar')!;
		expect([...bar.children].map(plain)).toEqual(['cap-full-quick', 'cap-full-act', 'cap-full-act']);
		const quick = bar.querySelector(':scope > .cap-full-quick')!;
		expect(quick.getAttribute('role')).toBe('group');
		expect(quick.getAttribute('aria-label')).toBe('リアクション');
		const emojis = [...quick.querySelectorAll<HTMLButtonElement>(':scope > button.cap-full-emoji')];
		expect(emojis.map(b => b.textContent)).toEqual(['👍', '❤️', '😆', '🎉', '🔥', '🙏']);
		expect(emojis[1].getAttribute('aria-label')).toBe('❤️ でリアクション');
		expect(emojis.map(b => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false']);
		const acts = [...bar.querySelectorAll<HTMLButtonElement>(':scope > button.cap-full-act')];
		expect(acts.map(b => [b.type, b.getAttribute('aria-label'), b.title, b.querySelector('i')!.className.replace(/\s*_\S+/g, '')])).toEqual([
			['button', '返信', '返信', 'ti ti-arrow-back-up'],
			['button', 'カードで開く', 'カードで開く', 'ti ti-arrows-maximize'],
		]);
	});
});

describe('リアクションの付け外し（本物の API。楽観）', () => {
	const quickOf = (id: string, emoji: string) => [...fullOf(id)!.querySelectorAll<HTMLButtonElement>('.cap-full-emoji')].find(b => b.textContent === emoji)!;
	const chipText = (id: string) => [...fullOf(id)!.querySelectorAll('.cap-full-react')].map(c => `${c.textContent}${c.classList.contains('reacted') ? '*' : ''}`);

	test('押したら先に数を動かし、API（notes/reactions/delete → create）を呼び、済んだら「{emoji} を付けました」', async () => {
		notes.put(makeNote('a', { reactions: { '👍': 1 } }));
		mount({ calm: false });
		await show([view('a')]);
		await hoverOpen('a');
		let finish!: (r: string) => void;
		mocks.setReaction.mockImplementationOnce(() => new Promise(r => { finish = r; }));
		quickOf('a', '👍').click();
		await flush();
		expect(chipText('a')).toEqual(['👍2*']);
		expect(quickOf('a', '👍').getAttribute('aria-pressed')).toBe('true');
		expect(quickOf('a', '👍').classList.contains('pop')).toBe(true);
		expect(mocks.setReaction).toHaveBeenCalledExactlyOnceWith('a', null, '👍');
		expect(toast).not.toHaveBeenCalled();
		finish('👍');
		await flush();
		expect(toast).toHaveBeenCalledExactlyOnceWith('👍 を付けました');
		// もう一度押すと外す
		quickOf('a', '👍').click();
		await flush();
		expect(mocks.setReaction).toHaveBeenLastCalledWith('a', '👍', null);
		expect(chipText('a')).toEqual(['👍1']);
		expect(toast).toHaveBeenLastCalledWith('👍 を外しました');
	});

	test('別のものを押すと付け替える（1 つの投稿に自分のリアクションは 1 つ。0 になった札は消える）', async () => {
		notes.put(makeNote('a', { reactions: { '👍': 1 }, myReaction: '👍' }));
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		quickOf('a', '🎉').click();
		await flush();
		expect(mocks.setReaction).toHaveBeenLastCalledWith('a', '👍', '🎉');
		expect(chipText('a')).toEqual(['🎉1*']);
		expect(toast).toHaveBeenLastCalledWith('🎉 を付けました');
		// 札を押しても同じ（自分のものを押すと外す）
		fullOf('a')!.querySelector<HTMLButtonElement>('.cap-full-react')!.click();
		await flush();
		expect(mocks.setReaction).toHaveBeenLastCalledWith('a', '🎉', null);
		expect(chipText('a')).toEqual([]);
		expect(toast).toHaveBeenLastCalledWith('🎉 を外しました');
	});

	test('サーバーが整えた字で付いたら、その字で数え直す', async () => {
		notes.put(makeNote('a', { reactionAcceptance: 'likeOnly' } as Partial<Note>));
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		mocks.setReaction.mockResolvedValueOnce('❤');
		quickOf('a', '👍').click();
		await flush();
		expect(chipText('a')).toEqual(['❤1*']);
		expect(toast).toHaveBeenLastCalledWith('❤ を付けました');
	});

	test('API が断ったら元に戻し、本物と同じく知らせる（付けた知らせは出さない）', async () => {
		notes.put(makeNote('a', { reactions: { '👍': 2 } }));
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		const err = new Error('nope');
		mocks.setReaction.mockRejectedValueOnce(err);
		quickOf('a', '👍').click();
		await flush();
		expect(chipText('a')).toEqual(['👍2']);
		expect(quickOf('a', '👍').getAttribute('aria-pressed')).toBe('false');
		expect(mocks.showError).toHaveBeenCalledWith(err);
		expect(toast).not.toHaveBeenCalled();
		expect(notes.get('a')!.myReaction).toBeNull();
	});

	test('付けたリアクションは控えにも残り、本体を押して開くカードも同じ数になる', async () => {
		notes.put(makeNote('a', { reactions: {} }));
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		quickOf('a', '🔥').click();
		await flush();
		await show([view('a')], null);
		world.events.emit('capsuleTap', { noteId: 'a' });
		expect(openNote).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'a', myReaction: '🔥', reactions: { '🔥': 1 } }), expect.anything());
	});

	test('送っている間にカプセルが景色から消えたら、あとから届いた結果で控えに入れ直さない', async () => {
		notes.put(makeNote('a', { reactions: { '👍': 1 } }));
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		let reject!: (e: unknown) => void;
		mocks.setReaction.mockImplementationOnce(() => new Promise((_r, j) => { reject = j; }));
		quickOf('a', '👍').click();
		await flush();
		await show([]);
		expect(notes.get('a')).toBeNull();
		reject(new Error('nope'));
		await flush();
		expect(notes.get('a')).toBeNull();
		expect(notes.size).toBe(0);
	});

	test('リアクションの札が増えたら、大きさを測り直して景色に渡す', async () => {
		notes.put(makeNote('a'));
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		world.setCapsuleOpen.mockClear();
		quickOf('a', '🙏').click();
		await flush();
		expect(world.setCapsuleOpen).toHaveBeenCalledWith('a', { w: 300, h: 220 });
	});
});

describe('返信とカードで開く', () => {
	test('返信：閉じてから、返信の相手で投稿欄を開く（VActions.openComposer）', async () => {
		const a = makeNote('a');
		notes.put(a);
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		openComposer.mockImplementation(() => {
			expect(isOpen('a')).toBe(false);
		});
		fullOf('a')!.querySelector<HTMLButtonElement>('.cap-full-act[aria-label="返信"]')!.click();
		expect(openComposer).toHaveBeenCalledExactlyOnceWith({ reply: a });
		expect(world.setCapsuleOpen).toHaveBeenLastCalledWith(null);
	});

	test('カードで開く：閉じて、カプセルの矩形の中心からカードを開く', async () => {
		const a = makeNote('a');
		notes.put(a);
		mount();
		await show([view('a')]);
		await hoverOpen('a');
		fullOf('a')!.querySelector<HTMLButtonElement>('.cap-full-act[aria-label="カードで開く"]')!.click();
		await flush();
		expect(openNote).toHaveBeenCalledExactlyOnceWith(a, { from: { x: 160, y: 217 } });
		expect(isOpen('a')).toBe(false);
	});
});

describe('CSS（モック index.html 373〜436 行の値）', () => {
	const capsSrc = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VCapsules.vue'), 'utf8');
	const fullSrc = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VCapsuleFull.vue'), 'utf8');

	test('札と大きさの変化の値・時間・イージングはモックのまま', () => {
		for (const line of [
			'.cap { position: absolute; left: 0; top: 0; max-width: 260px; border-radius: 17px; font: 500 12.5px/1.35 var(--font); letter-spacing: .02em; color: #fff4e6; opacity: 0; transform-origin: 50% 50%; will-change: transform, opacity; isolation: isolate;',
			'.cap.sizing { transition: width .34s cubic-bezier(.2, .9, .25, 1), height .34s cubic-bezier(.2, .9, .25, 1), border-radius .34s cubic-bezier(.2, .9, .25, 1); }',
			'.cap.open { max-width: none; border-radius: 20px; will-change: transform; }',
			'.cap:is(.sizing, .open, .closing) > .cap-clip { overflow: hidden; }',
			':global(html.no-blur) .cap.open::after { -webkit-backdrop-filter: none; backdrop-filter: none; background: linear-gradient(180deg, rgba(26, 32, 46, .95), rgba(13, 18, 30, .96)); }',
		]) expect(capsSrc).toContain(line);
	});

	test('広げたカードの値・時間・イージングはモックのまま', () => {
		for (const line of [
			':global(.cap.open) .cap-full { position: relative; visibility: visible; opacity: 1; pointer-events: auto; transition: opacity .22s .12s, visibility 0s; }',
			'.cap-full-emoji.pop { animation: cap-pop .42s cubic-bezier(.3, 1.6, .5, 1); }',
			'@keyframes cap-pop { 40% { transform: scale(1.45); } }',
			'.cap-full-react.reacted { color: var(--warm); background: rgba(255, 190, 120, .16); box-shadow: 0 0 0 3px rgba(255, 190, 120, .12), inset 0 0 0 1px rgba(255, 200, 140, .5); }',
		]) expect(fullSrc).toContain(line);
	});
});
