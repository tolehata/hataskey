/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お知らせのダイアログ（VAnnouncementDialog。モック ui/announcements.js 118〜330 行の openDialog・updateDialog と、
// index.html 444〜465 行の .glass3d・.ann-*）。3D の置き場と欠片は景色（announcementHost・setAnnouncementPose・dim・shatter）。
// 時間の流れは移した logic/announce-phases.js。ここでは偽の景色のコマで送る。本文は本物の Mfm。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_WORLD } from '../inject.js';
import { ANNOUNCE_MS } from '../logic/announce-phases.js';
import VAnnouncementDialog from './VAnnouncementDialog.vue';
import type * as Misskey from 'cherrypick-js';
import type { App } from 'vue';
import type { VAnnouncementPose, VEmitter, VFrame, VWorldEvents } from '../world-types.js';

const mocks = vi.hoisted(() => ({
	// 本物の Mfm が読み込む check-permissions は、読み込んだときに $i.policies を見る
	me: { id: 'me', policies: {} },
}));
vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { nicknameEnabled: false, disableShowingAnimatedImages: false, showingAnimatedImages: 'always' }, r: { nicknameMap: { value: {} } } } }));
// 本物の Mfm の葉のうち、ここで見ない物は中身だけ出す偽物にする（本物は os・router まで読み込む。VNoteCard.test と同じやり方）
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
vi.mock('@/components/global/MkCustomEmoji.vue', mfmLeaf);

type Announcement = Misskey.entities.Announcement;

class FakeResizeObserver {
	public static made: FakeResizeObserver[] = [];
	public targets: Element[] = [];
	constructor(public cb: () => void) { FakeResizeObserver.made.push(this); }
	public observe(el: Element) { this.targets.push(el); }
	public unobserve() {}
	public disconnect() { this.targets = []; }
}

const ann = (o: Partial<Announcement> = {}): Announcement => ({
	id: 'a3', title: '冬の利用規約の更新', text: '12月15日から、**利用規約**の一部が新しくなります。', display: 'dialog',
	createdAt: new Date(2026, 11, 1, 9, 0).toISOString(), imageUrl: null, icon: 'info', needConfirmationToRead: false, ...o,
}) as Announcement;

type FakeWorld = {
	events: VEmitter<VWorldEvents>;
	announcementHost: () => HTMLElement;
	setAnnouncementPose: ReturnType<typeof vi.fn<(p: VAnnouncementPose | null) => void>>;
	dim: ReturnType<typeof vi.fn<(k: number | boolean) => void>>;
	shatter: ReturnType<typeof vi.fn<(el: HTMLElement, origin?: { x: number; y: number }) => Promise<void>>>;
};

const emitted: string[] = [];
let world: FakeWorld;
let annHost: HTMLElement;
let app: App | undefined;
let host: HTMLElement;
let confirm: ReturnType<typeof vi.fn<(a: Announcement) => Promise<boolean>>>;

function mount(a: Announcement, o: { calm?: boolean } = {}) {
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp({
		render: () => h(VAnnouncementDialog, {
			announcement: a, calm: o.calm ?? false, confirm,
			onClosing: () => emitted.push('closing'),
			onDone: () => emitted.push('done'),
		}),
	});
	app.provide(V_WORLD, world as never);
	app.mount(host);
}

const frameOf = (dt: number): VFrame => ({ dt, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
const frames = (ms: number, dt = 50) => { for (let t = 0; t < ms; t += dt) world.events.emit('frame', frameOf(Math.min(dt, ms - t))); };
const openUp = () => frames(ANNOUNCE_MS.descend + ANNOUNCE_MS.pause + ANNOUNCE_MS.expand);
const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const flush = async () => { for (let i = 0; i < 4; i++) await nextTick(); };

const box = () => annHost.querySelector<HTMLElement>(':scope > .ann-dialog')!;
const check = () => box().querySelector<HTMLButtonElement>(':scope > button.ann-check')!;
const lastPose = () => world.setAnnouncementPose.mock.calls.at(-1)![0];
const lastDim = () => world.dim.mock.calls.at(-1)![0] as number;

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', FakeResizeObserver);
	FakeResizeObserver.made = [];
	emitted.length = 0;
	annHost = window.document.createElement('div');
	window.document.body.append(annHost);
	world = {
		events: createEmitter<VWorldEvents>(),
		announcementHost: () => annHost,
		setAnnouncementPose: vi.fn(),
		dim: vi.fn(),
		shatter: vi.fn(async () => {}),
	};
	confirm = vi.fn(async () => true);
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	annHost.remove();
	vi.unstubAllGlobals();
	window.document.body.replaceChildren();
});

describe('VAnnouncementDialog', () => {
	test('景色の入れ物（announcementHost）の中に、モックと同じ DOM で開く（本文は本物の Mfm）', async () => {
		mount(ann({ imageUrl: 'https://example.test/winter.webp', needConfirmationToRead: true }));
		await flush();
		const b = box();
		expect(b.classList.contains('ann-dialog')).toBe(true);
		// 読みやすさの調整（world/readability.js）が素の class 名で探す
		expect(b.classList.contains('glass3d')).toBe(true);
		expect(b.getAttribute('role')).toBe('dialog');
		expect(b.getAttribute('aria-modal')).toBe('true');
		expect(b.getAttribute('aria-label')).toBe('冬の利用規約の更新');
		const head = b.querySelector(':scope > .ann-head')!;
		expect(head.querySelector(':scope > i.ti.ti-speakerphone')!.getAttribute('aria-hidden')).toBe('true');
		const when = head.querySelector<HTMLTimeElement>(':scope > .ann-head-text > time.ann-when')!;
		expect(when.textContent).toBe('2026/12/01 09:00');
		expect(when.dateTime).toBe(new Date(2026, 11, 1, 9, 0).toISOString());
		expect(head.querySelector(':scope > .ann-head-text > h3.ann-title')!.textContent).toBe('冬の利用規約の更新');
		const bodyIn = b.querySelector(':scope > .ann-body > .ann-body-in')!;
		expect(bodyIn.querySelector<HTMLImageElement>(':scope > .ann-image > img')!.getAttribute('src')).toBe('https://example.test/winter.webp');
		const text = bodyIn.querySelector<HTMLElement>(':scope > p.ann-text')!;
		expect(text.textContent).toBe('12月15日から、利用規約の一部が新しくなります。');
		expect(text.querySelector('b')!.textContent).toBe('利用規約');
		const c = check();
		expect(c.type).toBe('button');
		// 既読の確認が要るものは「読みました」
		expect(c.getAttribute('aria-label')).toBe('読みました');
		expect(c.title).toBe('読みました');
		expect(c.querySelector(':scope > i.ti.ti-check')!.getAttribute('aria-hidden')).toBe('true');
	});

	test('既読の確認が要らないものは「わかった」。絵がなければ .ann-image はない', async () => {
		mount(ann());
		await flush();
		expect(check().getAttribute('aria-label')).toBe('わかった');
		expect(box().querySelector('.ann-image')).toBeNull();
	});

	test('降りる 1.4 秒 → 待つ 0.3 秒 → 伸びる 0.7 秒。降りる度合いを景色の形（setAnnouncementPose）と薄暗さ（dim）に渡す', async () => {
		mount(ann());
		await flush();
		frames(700);
		expect(lastPose()!.arrive).toBeCloseTo(easeOut(0.5), 5);
		expect(lastPose()!.body).toBe(0);
		expect(lastDim()).toBeCloseTo(easeOut(0.5), 5);
		frames(700);
		expect(lastPose()!.arrive).toBe(1);
		expect(lastDim()).toBe(1);
		frames(ANNOUNCE_MS.pause);
		expect(lastPose()!.body).toBe(0);
		frames(ANNOUNCE_MS.expand / 2);
		expect(lastPose()!.body).toBeGreaterThan(0.5);
		expect(lastPose()!.body).toBeLessThan(1);
		frames(ANNOUNCE_MS.expand / 2);
		expect(lastPose()!.body).toBe(1);
	});

	test('板の大きさを測れたら、景色に渡し（fullH は本文を伸ばしきった高さ）、本文の高さを開き具合で書く', async () => {
		mount(ann());
		await flush();
		const b = box();
		const head = b.querySelector<HTMLElement>('.ann-head')!;
		const bodyIn = b.querySelector<HTMLElement>('.ann-body-in')!;
		Object.defineProperty(b, 'offsetWidth', { value: 1000 });
		Object.defineProperty(head, 'offsetHeight', { value: 92 });
		Object.defineProperty(bodyIn, 'offsetHeight', { value: 400 });
		Object.defineProperty(check(), 'offsetHeight', { value: 92 });
		const ro = FakeResizeObserver.made.find(o => o.targets.includes(head) && o.targets.includes(bodyIn) && o.targets.includes(check()))!;
		expect(ro).toBeDefined();
		ro.cb();
		frames(ANNOUNCE_MS.descend + ANNOUNCE_MS.pause);
		expect(lastPose()!.size).toEqual({ boxW: 1000, fullH: 492, bodyH: 400 });
		// 書いた値の数を読む（happy-dom は 0.00px を 0px のように書き直す）
		const num = (v: string) => parseFloat(v.replace(/^[a-zA-Z]+\(/, ''));
		const bodyStyle = () => b.querySelector<HTMLElement>('.ann-body')!.style;
		expect(bodyStyle().height).toMatch(/px$/);
		expect(num(bodyStyle().height)).toBe(0);
		frames(ANNOUNCE_MS.expand);
		expect(num(bodyStyle().height)).toBe(400);
		// チェックは本文の右下へ（題の右端から下りてくる）
		expect(check().style.transform).toMatch(/^translateY\(.*px\)$/);
		expect(num(check().style.transform)).toBe(400);
		expect(num(check().style.opacity)).toBe(1);
	});

	test('伸びきったらチェックにフォーカスを移す。文字を打っている人のフォーカスは奪わない', async () => {
		mount(ann());
		await flush();
		openUp();
		expect(window.document.activeElement).toBe(check());
		app!.unmount();
		app = undefined;
		const ta = window.document.createElement('textarea');
		window.document.body.append(ta);
		ta.focus();
		mount(ann());
		await flush();
		openUp();
		expect(window.document.activeElement).toBe(ta);
	});

	test('チェック：confirm（既読にする）が通ったら満ちて、閉じ始め（closing）、本文をしまってから欠片にする（shatter）。消え終わったら done', async () => {
		const back = window.document.createElement('button');
		window.document.body.append(back);
		back.focus();
		const a = ann();
		mount(a);
		await flush();
		openUp();
		check().click();
		await flush();
		expect(confirm).toHaveBeenCalledExactlyOnceWith(a);
		expect(check().classList.contains('filled')).toBe(true);
		expect(check().tabIndex).toBe(-1);
		// 消えていく板は、もう押せず、読み上げにも乗らない。フォーカスは開く前の所へ戻す
		expect(box().inert).toBe(true);
		expect(window.document.activeElement).toBe(back);
		expect(emitted).toEqual(['closing']);
		// 満ちる 0.25 秒・しまう 0.5 秒・置く 0.2 秒のあと、欠片に
		frames(ANNOUNCE_MS.fill + ANNOUNCE_MS.collapse + ANNOUNCE_MS.rest - 50);
		expect(world.shatter).not.toHaveBeenCalled();
		expect(lastPose()!.body).toBe(0);
		frames(100);
		expect(world.shatter).toHaveBeenCalledTimes(1);
		const [el, origin] = world.shatter.mock.calls[0];
		expect(el).toBe(box());
		expect(origin).toEqual({ x: expect.any(Number), y: expect.any(Number) });
		// 散る間は、景色の薄暗さが戻っていく
		frames(1000);
		expect(lastDim()).toBeCloseTo(0.5, 1);
		expect(world.shatter).toHaveBeenCalledTimes(1);
		frames(1000);
		expect(emitted).toEqual(['closing', 'done']);
		expect(lastPose()).toBeNull();
		expect(lastDim()).toBe(0);
	});

	test('confirm が通らなければ（既読にできなかった）閉じない。もう一度押せる。待っている間は二度呼ばない', async () => {
		let answer!: (ok: boolean) => void;
		confirm.mockImplementation(() => new Promise<boolean>(r => { answer = r; }));
		mount(ann());
		await flush();
		openUp();
		check().click();
		check().click();
		expect(confirm).toHaveBeenCalledTimes(1);
		answer(false);
		await flush();
		expect(check().classList.contains('filled')).toBe(false);
		expect(box().inert).toBe(false);
		expect(emitted).toEqual([]);
		frames(3000);
		expect(emitted).toEqual([]);
		expect(lastPose()!.body).toBe(1);
		confirm.mockResolvedValue(true);
		check().click();
		await flush();
		expect(confirm).toHaveBeenCalledTimes(2);
		expect(emitted).toEqual(['closing']);
	});

	test('動きを減らす設定：本文は最初から見え、チェックのあとは 0.3 秒で薄れて消える（欠片にしない）', async () => {
		mount(ann(), { calm: true });
		await flush();
		frames(ANNOUNCE_MS.descend);
		expect(lastPose()!.body).toBe(1);
		check().click();
		await flush();
		frames(150);
		expect(Number(box().style.opacity)).toBeCloseTo(0.5, 1);
		frames(200);
		expect(world.shatter).not.toHaveBeenCalled();
		expect(emitted).toEqual(['closing', 'done']);
		expect(lastPose()).toBeNull();
	});

	test('途中で外れたら（ほかのお知らせに替わった）、景色の形と薄暗さを戻し、コマを聞かない', async () => {
		mount(ann());
		await flush();
		frames(500);
		app!.unmount();
		app = undefined;
		expect(lastPose()).toBeNull();
		expect(lastDim()).toBe(0);
		const calls = world.setAnnouncementPose.mock.calls.length;
		frames(500);
		expect(world.setAnnouncementPose.mock.calls.length).toBe(calls);
		expect(annHost.querySelector('.ann-dialog')).toBeNull();
	});
});
