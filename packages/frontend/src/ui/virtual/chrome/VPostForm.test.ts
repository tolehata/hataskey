/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ほかのページで手前に浮かべる投稿欄（VPostForm。モック ui/post-form.js 215〜249 行の openPostForm と、main.js 962〜983 行の openPost、
// index.html 699〜704 行の .pf-back・.post-form）。中身は本物の投稿欄（MkPostForm）。
// ここでは本物の代わりに、受け取った props（と props でない属性）を控え、posted・esc を出せる偽物を置く
// （本物と同じく、根に data-htk-weather-postform、上の段に連合なしのロケット、本文の textarea を持つ）。
// 書きかけは本物の投稿欄の下書きに任せるので、最後に本物の MkPostForm.vue の下書きの決まりを取り出して、ここが渡す props で動かす。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { computed, createApp, h, nextTick, ref, shallowRef } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_WORLD } from '../inject.js';
import VPostForm from './VPostForm.vue';
import type * as Misskey from 'cherrypick-js';
import type { App, Ref } from 'vue';
import type { VEmitter, VWorldEvents } from '../world-types.js';
import type { PostSendDelayController } from '@/utility/post-send-delay.js';

type Note = Misskey.entities.Note;
type FormProps = { reply: Note | null; renote: Note | null; fixed: boolean; autofocus: boolean; confirmLocalOnly?: () => Promise<unknown>; suppressPostedToast: boolean };
type FormEntry = {
	props: FormProps;
	setBorder(shadow: string): void;
	/** 打つ以外で本文が変わった（絵文字の差し込みなど） */
	setText(value: string): void;
	attrs: Record<string, unknown>;
	emit: (ev: 'posted' | 'esc', note?: Note | null) => void;
	alive: boolean;
	/** 本物と同じ：送信と送れた印の間は立つ（本文の欄を押せなくする） */
	posting: Ref<boolean>;
	/** 本物と同じ送りの待ち（数え）。外すと本物の onUnmounted が dispose して送りを取り消す */
	delay: PostSendDelayController;
	dispose: ReturnType<typeof vi.fn>;
	/** 本物の post() の流れ：数えてから送り、送れたら posted に載せる。取り消されたら送らない（送れたら true） */
	send: (note: Note, seconds?: number) => Promise<boolean>;
};

const form = vi.hoisted(() => ({ entries: [] as FormEntry[] }));
vi.mock('@/components/MkPostForm.vue', async () => {
	const { computed: cmp, defineComponent, h: el, onUnmounted, ref: r } = await import('vue');
	const { createPostSendDelayController } = await import('@/utility/post-send-delay.js');
	return {
		default: defineComponent({
			name: 'MkPostForm',
			props: { reply: { default: null }, renote: { default: null }, fixed: Boolean, autofocus: { type: Boolean, default: true }, confirmLocalOnly: { type: Function, default: undefined }, suppressPostedToast: Boolean },
			emits: ['posted', 'esc', 'cancel'],
			setup(props, { emit, attrs, expose }) {
				const posting = r(false);
				const border = r('');
				const text = r('');
				const counting = r(false);
				const delay = createPostSendDelayController();
				const realDispose = delay.dispose;
				const dispose = vi.fn(() => realDispose());
				const emitIt = (ev: 'posted' | 'esc', note?: Note | null) => (note === undefined ? emit(ev) : emit(ev, note));
				const entry: FormEntry = {
					setBorder(shadow) { border.value = shadow; },
					setText(value) { text.value = value; },
					props: props as unknown as FormProps, attrs, emit: emitIt, alive: true, posting, delay: { ...delay, dispose }, dispose,
					async send(note, seconds = 5) {
						counting.value = true;
						const shouldSend = await delay.begin(seconds);
						counting.value = false;
						if (!shouldSend) return false;
						posting.value = true;
						await Promise.resolve();
						emitIt('posted', note);
						posting.value = false;
						return true;
					},
				};
				form.entries.push(entry);
				// 本物の口（defineExpose の busy）：添付の上げ・送りの待ち・送信・送れた印の間
				expose({
					busy: cmp(() => posting.value || counting.value || delay.active.value),
					text: cmp(() => text.value),
					visibilityBorderStyle: cmp(() => border.value && !delay.active.value ? { boxShadow: border.value } : undefined),
				});
				onUnmounted(() => {
					entry.alive = false;
					dispose();
				});
				return () => el('div', { 'data-htk-weather-postform': '' }, [
					el('header', [el('button', { type: 'button', class: 'rocket' }, [el('span', [el('i', { class: 'ti ti-rocket' })])])]),
					el('div', { class: 'text-outer' }, [el('textarea', { 'data-cy-post-form-text': '', disabled: posting.value, value: text.value })]),
					el('footer'),
				]);
			},
		}),
	};
});

// 暗い既定のテーマの値は本物のテーマを読む（ここでは本物の設定の読み込みの輪を避けて、値の形だけの偽物にする。値は glass/dark-base.test.ts）
vi.mock('../glass/index.js', () => ({ glassSkinClass: 'v-glass-skin', realContentClass: 'v-real', darkBaseVars: () => ({ '--MI_THEME-fg': '#f4efe8', '--MI_THEME-bg': '#1a1b1e' }) }));

const user = (name: string | null, username = 'alice') => ({ id: 'u1', username, host: null, name, avatarUrl: null }) as unknown as Misskey.entities.UserLite;
const makeNote = (id: string, o: Partial<Note> = {}): Note => ({
	id, createdAt: new Date().toISOString(), userId: 'u1', user: user('Alice'), text: `text of ${id}`, cw: null, visibility: 'public', localOnly: false,
	replyId: null, renoteId: null, files: [], reactions: {}, ...o,
}) as unknown as Note;

type Exposed = { open(o?: { reply?: Note | null; renote?: Note | null }): void; close(): void; isOpen: boolean; holds(t: { reply?: Note | null; renote?: Note | null }): boolean };
const pf = ref<Exposed | null>(null);
const posted: Array<{ note: Note | null; reply: Note | null }> = [];
const closed: Array<{ reply: Note | null; renote: Note | null }> = [];
let app: App | undefined;
let root: HTMLElement;
let world: { events: VEmitter<VWorldEvents> };

/** 入力バーの本物の投稿欄が送っている途中の下書きの相手（draftBusyElsewhere の答え） */
const barBusy = new Set<string>();
const keyOf = (t: { reply?: Note | null; renote?: Note | null }) => (t.renote ? `renote:${t.renote.id}` : t.reply ? `reply:${t.reply.id}` : 'note');

function mount() {
	root = window.document.createElement('div');
	window.document.body.append(root);
	world = { events: createEmitter<VWorldEvents>() };
	app = createApp({
		render: () => h('div', { id: 'v-menus' }, [h(VPostForm, {
			ref: pf,
			draftBusyElsewhere: (t: { reply?: Note | null; renote?: Note | null }) => barBusy.has(keyOf(t)),
			onPosted: (p: { note: Note | null; reply: Note | null }) => posted.push(p),
			onClosed: (t: { reply: Note | null; renote: Note | null }) => closed.push(t),
		})]),
	});
	app.provide(V_WORLD, world as never);
	app.mount(root);
}

const layer = () => root.querySelector<HTMLElement>('#v-menus')!;
const backs = () => [...layer().querySelectorAll<HTMLElement>(':scope > .pf-back')];
const forms = () => [...layer().querySelectorAll<HTMLElement>(':scope > .post-form')];
const live = () => forms().find(f => !f.classList.contains('closing'))!;
const composerOf = (f: HTMLElement) => f.querySelector<HTMLElement>(':scope > .composer')!;
/** 本物の投稿欄と × を入れた箱（× を本物の投稿欄の頭の段に重ねる） */
const mainOf = (f: HTMLElement) => composerOf(f).querySelector<HTMLElement>(':scope > .pf-main')!;
const postFormOf = (f: HTMLElement) => mainOf(f).querySelector<HTMLElement>(':scope > [data-htk-weather-postform]')!;
const closeBtnOf = (f: HTMLElement) => mainOf(f).querySelector<HTMLButtonElement>(':scope > button.pf-close')!;
const textOf = (f: HTMLElement) => postFormOf(f).querySelector<HTMLTextAreaElement>('textarea')!;
const confirmPanel = () => composerOf(live()).querySelector<HTMLElement>(':scope > .pf-confirm');
const plain = (e: Element) => [...e.classList].filter(n => !n.startsWith('_')).join(' ');
/** 今の（いちばん新しい、生きている）本物の投稿欄 */
const current = () => form.entries.filter(e => e.alive).at(-1)!;
const flush = async () => { for (let i = 0; i < 4; i++) await nextTick(); };
const advance = async (ms: number) => { vi.advanceTimersByTime(ms); await flush(); };

beforeEach(() => {
	vi.useFakeTimers();
	form.entries.length = 0;
	posted.length = 0;
	closed.length = 0;
	barBusy.clear();
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	root.remove();
	vi.useRealTimers();
});

describe('本文の欄の高さ', () => {
	test('開いたとき・打ったとき・打つ以外で変わったときに、書いた行の分だけ伸び縮みする', async () => {
		const lines = vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLTextAreaElement) { return Math.max(140, this.value.split('\n').length * 24); });
		try {
			mount();
			pf.value!.open();
			await flush();
			expect(textOf(live()).style.height).toBe('140px');
			textOf(live()).value = 'a\n'.repeat(9);
			textOf(live()).dispatchEvent(new Event('input', { bubbles: true }));
			expect(textOf(live()).style.height).toBe('240px');
			current().setText('a\n'.repeat(19));
			await flush();
			expect(textOf(live()).style.height).toBe('480px');
			current().setText('');
			await flush();
			expect(textOf(live()).style.height).toBe('140px');
		} finally {
			lines.mockRestore();
		}
	});
});

describe('浮かぶ投稿欄の形（post-form.js の openPostForm）', () => {
	test('公開範囲の枠は各ガラスに一つ。閉じかけの投稿欄の枠色を次の欄に引き継がない', async () => {
		mount();
		await flush();
		pf.value!.open();
		await flush();
		const first = live();
		current().setBorder('inset 0 0 0 4px #e6a23c');
		await flush();
		expect(postFormOf(first).style.boxShadow).toBe('none');
		pf.value!.open();
		await flush();
		expect(live().style.getPropertyValue('--v-post-frame')).toBe('');
		current().setBorder('inset 0 0 0 3px #f56c6c');
		await flush();
		expect(first.style.getPropertyValue('--v-post-frame')).toBe('inset 0 0 0 4px #e6a23c');
		expect(live().style.getPropertyValue('--v-post-frame')).toBe('inset 0 0 0 3px #f56c6c');
		current().setBorder('');
		await flush();
		expect(live().style.getPropertyValue('--v-post-frame')).toBe('');
	});

	test('open() で、#v-menus に幕（.pf-back）と真ん中のガラスの投稿欄（role=dialog・「ノートを書く」）が出る。中身は本物の投稿欄で、× は「閉じる」', async () => {
		mount();
		await flush();
		expect(forms()).toHaveLength(0);
		expect(pf.value!.isOpen).toBe(false);
		pf.value!.open();
		await flush();
		expect([...layer().children].map(plain)).toEqual(['pf-back', 'post-form glass']);
		const f = live();
		expect(f.getAttribute('role')).toBe('dialog');
		expect(f.getAttribute('aria-label')).toBe('ノートを書く');
		expect(f.hasAttribute('data-swipe-ignore')).toBe(true);
		expect(plain(composerOf(f))).toBe('composer');
		expect([...composerOf(f).children].map(plain)).toEqual(['pf-main']);
		expect([...mainOf(f).children].map(e => e.matches('[data-htk-weather-postform]') ? 'form' : plain(e))).toEqual(['form', 'glass-btn icon-btn small pf-close']);
		expect(pf.value!.isOpen).toBe(true);
		// 本物の投稿欄：自分の × は出さず（fixed）、開いて 50ms でこちらからフォーカスする。知らせは UI V が 1 つだけ出す
		expect(current().props.fixed).toBe(true);
		expect(current().props.autofocus).toBe(false);
		expect(current().props.reply).toBeNull();
		expect(current().props.renote).toBeNull();
		expect(typeof current().props.confirmLocalOnly).toBe('function');
		expect(current().props.suppressPostedToast).toBe(true);
		// ガラスの上で読めるよう、暗い既定のテーマとガラスの層で描く
		expect(postFormOf(f).classList.contains('v-glass-skin')).toBe(true);
		// 本物の投稿欄はアプリの決まりのまま（本物の部品の入れ物の印 .v-real で、UI V の部品の土台を外す）
		expect(postFormOf(f).classList.contains('v-real')).toBe(true);
		expect(postFormOf(f).style.getPropertyValue('--MI_THEME-fg')).not.toBe('');
		const x = closeBtnOf(f);
		expect(x.getAttribute('aria-label')).toBe('閉じる');
		expect(x.title).toBe('閉じる');
		expect(x.querySelector('i')!.className).toBe('ti ti-x');
		expect(x.querySelector('i')!.getAttribute('aria-hidden')).toBe('true');
	});

	test('返信なら「返信を書く」で、本物の投稿欄に返信の相手を渡す。引用は相手を渡し、「ノートを書く」', async () => {
		mount();
		const r = makeNote('r1');
		pf.value!.open({ reply: r });
		await flush();
		expect(live().getAttribute('aria-label')).toBe('返信を書く');
		expect(current().props.reply).toStrictEqual(r);
		expect(current().props.renote).toBeNull();
		const q = makeNote('q1');
		pf.value!.open({ renote: q });
		await flush();
		expect(live().getAttribute('aria-label')).toBe('ノートを書く');
		expect(current().props.renote).toStrictEqual(q);
		expect(current().props.reply).toBeNull();
	});

	test('開いて 50ms たったら本文にフォーカスする（モックの setTimeout(focus, 50)）', async () => {
		mount();
		pf.value!.open();
		await advance(49);
		expect(window.document.activeElement).not.toBe(textOf(live()));
		await advance(1);
		expect(window.document.activeElement).toBe(textOf(live()));
	});
});

describe('閉じる（×・幕・Esc・ページを移る・扉）', () => {
	async function closesBy(act: (f: HTMLElement) => void) {
		mount();
		const r = makeNote('r1');
		pf.value!.open({ reply: r });
		await flush();
		const f = live();
		act(f);
		await flush();
		// 消える動き（closing）のあいだは残し、押せなくする。260ms で外す
		expect(f.classList.contains('closing')).toBe(true);
		expect(backs()[0].classList.contains('closing')).toBe(true);
		expect(f.inert).toBe(true);
		expect(pf.value!.isOpen).toBe(false);
		await advance(259);
		expect(forms()).toHaveLength(1);
		expect(backs()).toHaveLength(1);
		expect(closed).toHaveLength(0);
		await advance(1);
		expect(forms()).toHaveLength(0);
		expect(backs()).toHaveLength(0);
		expect(form.entries.every(e => !e.alive)).toBe(true);
		// 外したら、閉じた投稿欄の相手を知らせる（書きかけは本物の投稿欄の下書きに残っている）
		expect(closed).toEqual([{ reply: r, renote: null }]);
		expect(posted).toHaveLength(0);
	}

	test('× で閉じる', async () => {
		await closesBy(f => closeBtnOf(f).click());
	});

	test('幕を押すと閉じる', async () => {
		await closesBy(() => backs()[0].click());
	});

	test('本物の投稿欄の Esc（本文・注意書きで打った Esc）で閉じる', async () => {
		await closesBy(() => current().emit('esc'));
	});

	test('ページを移ったら（pageLeave）閉じる', async () => {
		await closesBy(() => world.events.emit('pageLeave', { uid: 'p1' }));
	});

	test('扉が閉まり始めたら（rideStarted）閉じる', async () => {
		await closesBy(() => world.events.emit('rideStarted', { to: 2, boot: false }));
	});

	test('閉じたあとにもう一度閉じても、知らせは 1 回だけ', async () => {
		mount();
		pf.value!.open();
		await flush();
		const f = live();
		closeBtnOf(f).click();
		backs()[0].click();
		pf.value!.close();
		await advance(260);
		expect(closed).toHaveLength(1);
	});

	test('押している指の下の幕は、指が離れるまで外さない（remove-later.js。iOS の Safari でなぞりの続きが止まらないように）', async () => {
		mount();
		pf.value!.open();
		await flush();
		const back = backs()[0];
		back.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		world.events.emit('pageLeave', { uid: 'p1' });
		await advance(260);
		// 投稿欄は外れ、幕だけ残る
		expect(forms()).toHaveLength(0);
		expect(backs()).toEqual([back]);
		window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
		await flush();
		expect(backs()).toHaveLength(0);
	});

	test('開いている間にもう一度開くと、前の投稿欄は閉じ、新しい本物の投稿欄を作る（書きかけは本物の投稿欄が下書きから戻す）', async () => {
		mount();
		pf.value!.open();
		await flush();
		const first = live();
		pf.value!.open({ reply: makeNote('r1') });
		await flush();
		expect(first.classList.contains('closing')).toBe(true);
		expect(forms()).toHaveLength(2);
		expect(live()).not.toBe(first);
		expect(form.entries).toHaveLength(2);
		expect(current().props.reply!.id).toBe('r1');
		await advance(260);
		expect(forms()).toEqual([live()]);
		expect(closed).toEqual([{ reply: null, renote: null }]);
		expect(pf.value!.isOpen).toBe(true);
	});
});

describe('送ったあと', () => {
	test('本物の投稿欄が送ったら、作った投稿と返信の相手を posted で知らせて閉じる', async () => {
		mount();
		const r = makeNote('r1');
		pf.value!.open({ reply: r });
		await flush();
		const n = makeNote('n1', { replyId: 'r1' });
		current().emit('posted', n);
		await flush();
		expect(posted).toEqual([{ note: n, reply: r }]);
		expect(forms()[0].classList.contains('closing')).toBe(true);
		await advance(260);
		expect(forms()).toHaveLength(0);
	});

	test('投稿が載らない送り（下書きの保存・予約・外のアカウント）は note が null', async () => {
		mount();
		pf.value!.open();
		await flush();
		current().emit('posted');
		await flush();
		expect(posted).toEqual([{ note: null, reply: null }]);
	});

	test('送っている途中に閉じても、送り終わるまで本物の投稿欄を外さない。送れたら posted を出す（外すと送ったあとの知らせが届かない）', async () => {
		mount();
		pf.value!.open();
		await flush();
		const f = live();
		const entry = current();
		// 本物の投稿欄が送っている（busy）
		entry.posting.value = true;
		await flush();
		world.events.emit('pageLeave', { uid: 'p1' });
		await advance(260 * 3);
		expect(forms()).toEqual([f]);
		expect(entry.alive).toBe(true);
		expect(closed).toHaveLength(0);
		const n = makeNote('n1');
		entry.emit('posted', n);
		entry.posting.value = false;
		await flush();
		expect(posted).toEqual([{ note: n, reply: null }]);
		await advance(260);
		expect(forms()).toHaveLength(0);
		expect(closed).toHaveLength(1);
	});
});

describe('送りの待ち（数え）の間に閉じる', () => {
	test('数えの間に × で閉じても、投稿は取り消されない。投稿欄は消える動きのあと見えないまま残り、数え終わって送れたら posted を出して外れる', async () => {
		mount();
		pf.value!.open();
		await advance(50);
		const f = live();
		const entry = current();
		const n = makeNote('n1');
		const sent = entry.send(n, 5);
		await flush();
		// 数えの間は、まだ送っていない（本物の本文の欄も押せる）
		expect(textOf(f).disabled).toBe(false);
		closeBtnOf(f).click();
		await flush();
		expect(f.classList.contains('closing')).toBe(true);
		expect(f.inert).toBe(true);
		expect(pf.value!.isOpen).toBe(false);
		await advance(260 * 4);
		// 幕は外れる（景色を触れる）。投稿欄は外さない（外すと本物の onUnmounted が送りの待ちを取り消す）
		expect(backs()).toHaveLength(0);
		expect(forms()).toEqual([f]);
		expect(entry.alive).toBe(true);
		expect(entry.dispose).not.toHaveBeenCalled();
		expect(closed).toHaveLength(0);
		expect(posted).toHaveLength(0);
		// 数え終わって送る
		await advance(5000);
		await expect(sent).resolves.toBe(true);
		expect(posted).toEqual([{ note: n, reply: null }]);
		await advance(260);
		expect(forms()).toHaveLength(0);
		expect(closed).toEqual([{ reply: null, renote: null }]);
	});

	test('幕・Esc・ページを移る・扉でも同じ（数えの間は外さない）', async () => {
		for (const how of ['back', 'esc', 'pageLeave', 'rideStarted'] as const) {
			mount();
			pf.value!.open({ reply: makeNote('r1') });
			await advance(50);
			const entry = current();
			const n = makeNote(`n-${how}`, { replyId: 'r1' });
			const sent = entry.send(n, 3);
			await flush();
			if (how === 'back') backs()[0].click();
			else if (how === 'esc') entry.emit('esc');
			else if (how === 'pageLeave') world.events.emit('pageLeave', { uid: 'p1' });
			else world.events.emit('rideStarted', { to: 2, boot: false });
			await advance(260 * 4);
			expect(entry.alive).toBe(true);
			expect(entry.dispose).not.toHaveBeenCalled();
			await advance(3000);
			await expect(sent).resolves.toBe(true);
			expect(posted.at(-1)!.note).toBe(n);
			await advance(260);
			expect(entry.alive).toBe(false);
			app?.unmount();
			app = undefined;
			root.remove();
		}
	});

	test('数えを本物の取り消しで止めたら（送らない）、そこで外れる。知らせは出ない', async () => {
		mount();
		pf.value!.open();
		await advance(50);
		const entry = current();
		const sent = entry.send(makeNote('n1'), 10);
		await flush();
		world.events.emit('pageLeave', { uid: 'p1' });
		await advance(260 * 2);
		expect(entry.alive).toBe(true);
		entry.delay.cancel();
		await expect(sent).resolves.toBe(false);
		await advance(260);
		expect(entry.alive).toBe(false);
		expect(posted).toHaveLength(0);
		expect(closed).toHaveLength(1);
	});
});

describe('連合なしの確認（投稿欄の中の小さなガラスの板）', () => {
	async function openConfirm() {
		mount();
		pf.value!.open();
		await advance(50);
		const answer = current().props.confirmLocalOnly!() as Promise<{ canceled: boolean; result?: string }>;
		await flush();
		return { answer };
	}

	test('本物の投稿欄の口から聞かれると、投稿欄の中の先頭に板が出て、ほかの所（本物の投稿欄と ×）は押せなくなる', async () => {
		await openConfirm();
		const panel = confirmPanel()!;
		expect(panel).not.toBeNull();
		expect(composerOf(live()).firstElementChild).toBe(panel);
		expect(composerOf(live()).classList.contains('confirming')).toBe(true);
		expect(mainOf(live()).inert).toBe(true);
		expect(mainOf(live()).contains(closeBtnOf(live()))).toBe(true);
		expect(window.document.activeElement).toBe(panel.querySelector('.pf-confirm-ok'));
	});

	test('選ぶと答えて板を閉じ、ロケットへフォーカスを戻す', async () => {
		const { answer } = await openConfirm();
		confirmPanel()!.querySelector<HTMLButtonElement>('.pf-confirm-ok')!.click();
		await expect(answer).resolves.toEqual({ canceled: false, result: 'ok' });
		await flush();
		expect(confirmPanel()).toBeNull();
		expect(mainOf(live()).inert).toBe(false);
		expect(window.document.activeElement).toBe(postFormOf(live()).querySelector('button.rocket'));
	});

	test('投稿欄を閉じると、開いていた確認はやめたことになる', async () => {
		const { answer } = await openConfirm();
		world.events.emit('pageLeave', { uid: 'p1' });
		await expect(answer).resolves.toEqual({ canceled: true, result: undefined });
	});
});

describe('書きかけは本物の投稿欄の下書きに残る（本物の MkPostForm.vue の下書きの決まりを、ここが渡す props で動かす）', () => {
	// 本物の投稿欄は重いので組み立てず、下書きの所（draftKey・saveDraft・deleteDraft・作ったときに戻す所）だけを取り出す
	const source = readFileSync(resolve(process.cwd(), 'src/components/MkPostForm.vue'), 'utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/)![1];
	const ast = ts.createSourceFile('MkPostForm.ts', source, ts.ScriptTarget.Latest, true);
	const pick = (match: (node: ts.Node) => boolean) => {
		let found = '';
		const visit = (node: ts.Node) => {
			if (!found && match(node)) found = node.getText(ast);
			ts.forEachChild(node, visit);
		};
		visit(ast);
		expect(found).not.toBe('');
		return found;
	};
	const draftKeyCode = pick(n => ts.isVariableStatement(n) && n.declarationList.declarations.some(d => d.name.getText(ast) === 'draftKey'));
	// この投稿欄が書いた・戻した下書きの印（送れたあと、ほかの投稿欄があとから書いた下書きは消さない）
	const stampCode = pick(n => ts.isVariableStatement(n) && n.declarationList.declarations.some(d => d.name.getText(ast) === 'draftStamp'));
	const saveCode = pick(n => ts.isFunctionDeclaration(n) && n.name?.text === 'saveDraft');
	const deleteCode = pick(n => ts.isFunctionDeclaration(n) && n.name?.text === 'deleteDraft');
	const restoreCode = pick(n => ts.isIfStatement(n) && n.expression.getText(ast).startsWith('props.restoreDraft !== false'));
	const compiled = ts.transpileModule(`${draftKeyCode}\n${stampCode}\n${saveCode}\n${deleteCode}\noutput = { saveDraft, deleteDraft, restore() {\n${restoreCode}\n} };`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
	const FIELDS = ['text', 'useCw', 'cw', 'disableRightClick', 'aiUsage', 'effectiveAiUsage', 'saveToDraft', 'visibility', 'localOnly', 'files', 'poll', 'event', 'quoteId', 'reactionAcceptance', 'scheduledAt', 'autoRenote', 'scheduledNoteDelete', 'deliveryTargets'];
	/** 本物の投稿欄の既定の props（withDefaults のうち下書きに関わる分） */
	const DEFAULTS = { restoreDraft: true, mock: false };
	const storage = new Map<string, string>();

	/** 本物の投稿欄 1 つ分の下書きの所。props は既定に、ここが渡した props と属性を重ねたもの */
	function realDraft(entry: FormEntry) {
		const props = { ...DEFAULTS, ...entry.attrs, reply: entry.props.reply, renote: entry.props.renote };
		const refs = Object.fromEntries(FIELDS.map(k => [k, ref<unknown>(null)])) as Record<string, Ref<unknown>>;
		refs.text.value = '';
		const context: Record<string, unknown> = {
			props, computed, $i: { id: 'me' }, posting: entry.posting,
			targetChannel: shallowRef(null), replyTargetNote: shallowRef(props.reply), renoteTargetNote: shallowRef(props.renote),
			miLocalStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => { storage.set(k, v); } },
			visibleRecipients: { userIds: ref([]), load: () => {} },
			parseAutoRenoteOptions: (v: unknown) => v ?? null,
			normalizeDeliveryTargets: (v: unknown) => v ?? null,
			...refs,
			output: undefined,
		};
		runInNewContext(compiled, context);
		const fns = context.output as { saveDraft(): void; deleteDraft(): void; restore(): void };
		// 作ったときに戻す（本物は onMounted の nextTick）
		fns.restore();
		return { text: refs.text, ...fns };
	}

	beforeEach(() => storage.clear());

	test('閉じて同じ相手で開き直すと書きかけが戻り、ほかの相手では戻らない。送ったら消える', async () => {
		mount();
		const r = makeNote('r1');
		// 返信を書きかけて閉じる（本物は打つたびに saveDraft）
		pf.value!.open({ reply: r });
		await flush();
		const first = realDraft(current());
		expect(first.text.value).toBe('');
		first.text.value = 'へんじの書きかけ';
		first.saveDraft();
		backs()[0].click();
		await advance(260);

		// 同じ相手で開き直すと戻る
		pf.value!.open({ reply: r });
		await flush();
		const again = realDraft(current());
		expect(again.text.value).toBe('へんじの書きかけ');

		// ほかの相手・ふつうのノートでは戻らない（同じ相手の書きかけは残ったまま）
		pf.value!.open({ reply: makeNote('r2') });
		await flush();
		expect(realDraft(current()).text.value).toBe('');
		pf.value!.open();
		await flush();
		expect(realDraft(current()).text.value).toBe('');

		// 送ったら消える（本物は送れたあとに deleteDraft）
		pf.value!.open({ reply: r });
		await flush();
		const sending = realDraft(current());
		expect(sending.text.value).toBe('へんじの書きかけ');
		sending.deleteDraft();
		current().emit('posted', makeNote('n1', { replyId: 'r1' }));
		await advance(260);
		pf.value!.open({ reply: r });
		await flush();
		expect(realDraft(current()).text.value).toBe('');
	});

	test('ふだんは本物の投稿欄の下書きを止める props（restoreDraft: false・instant・mention・specified・mock・initialText）を渡さない', async () => {
		mount();
		pf.value!.open({ reply: makeNote('r1') });
		await flush();
		expect(current().attrs.restoreDraft).toBe(true);
		for (const key of ['instant', 'mention', 'specified', 'mock', 'initialText', 'channel']) expect(current().attrs).not.toHaveProperty(key);
	});

	describe('送りの待ちで残る投稿欄があるときに開き直す（同じ下書きの相手の、送っている途中の字を戻さない）', () => {
		/** 本物の投稿欄で書いて送り（数え）、× で閉じる。送っている投稿欄は見えないまま残る */
		async function sendAndClose(o: { reply?: Note | null } = {}) {
			pf.value!.open(o);
			await advance(50);
			const entry = current();
			const draft = realDraft(entry);
			draft.text.value = '送っている字';
			draft.saveDraft();
			const n = makeNote('n1', o.reply ? { replyId: o.reply.id } : {});
			const sent = entry.send(n, 5);
			await flush();
			closeBtnOf(live()).click();
			await advance(260 * 2);
			expect(entry.alive).toBe(true);
			return { entry, draft, sent };
		}

		test('同じ相手で開き直すと、新しい本物の投稿欄は下書きを戻さない（2 回送れない）。新しく書いた字は、前の投稿欄が送れたあとも消えない', async () => {
			mount();
			const old = await sendAndClose();
			expect(pf.value!.holds({})).toBe(true);
			pf.value!.open();
			await advance(50);
			const entry = current();
			expect(entry).not.toBe(old.entry);
			expect(entry.attrs.restoreDraft).toBe(false);
			const next = realDraft(entry);
			expect(next.text.value).toBe('');
			next.text.value = '次に書いている字';
			next.saveDraft();
			// 前の投稿欄の数えが終わって送れる（本物は送れたら deleteDraft してから posted）
			await advance(5000);
			await expect(old.sent).resolves.toBe(true);
			old.draft.deleteDraft();
			await advance(260);
			expect(old.entry.alive).toBe(false);
			expect(closed).toEqual([{ reply: null, renote: null }]);
			// 新しい投稿欄で書いた字は下書きに残る（閉じて開き直すと戻る）
			closeBtnOf(live()).click();
			await advance(260);
			pf.value!.open();
			await advance(50);
			expect(current().attrs.restoreDraft).toBe(true);
			expect(realDraft(current()).text.value).toBe('次に書いている字');
		});

		test('ほかの相手で開くなら、今までどおり下書きを戻す', async () => {
			mount();
			const r = makeNote('r1');
			await sendAndClose();
			pf.value!.open({ reply: r });
			await advance(50);
			expect(current().attrs.restoreDraft).toBe(true);
			expect(pf.value!.holds({ reply: r })).toBe(true);
			expect(pf.value!.holds({ reply: makeNote('r2') })).toBe(false);
		});

		test('閉じている途中でも送っていない投稿欄なら、同じ相手で開き直すと今までどおり戻す', async () => {
			mount();
			pf.value!.open();
			await advance(50);
			const draft = realDraft(current());
			draft.text.value = '書きかけ';
			draft.saveDraft();
			closeBtnOf(live()).click();
			await flush();
			pf.value!.open();
			await advance(50);
			expect(current().attrs.restoreDraft).toBe(true);
			expect(realDraft(current()).text.value).toBe('書きかけ');
		});

		test('入力バーの本物の投稿欄が同じ相手で送っている途中（draftBusyElsewhere）なら、戻さない。ほかの相手なら戻す', async () => {
			mount();
			barBusy.add('note');
			pf.value!.open();
			await advance(50);
			expect(current().attrs.restoreDraft).toBe(false);
			pf.value!.open({ reply: makeNote('r1') });
			await advance(50);
			expect(current().attrs.restoreDraft).toBe(true);
		});

		test('holds は、投稿欄（送っている途中で見えないものも）を出している間だけ。外れたら false', async () => {
			mount();
			expect(pf.value!.holds({})).toBe(false);
			const old = await sendAndClose();
			expect(pf.value!.holds({})).toBe(true);
			await advance(5000);
			await old.sent;
			await advance(260);
			expect(pf.value!.holds({})).toBe(false);
		});
	});
});

describe('CSS（モック index.html 699〜704 行）', () => {
	const src = readFileSync(resolve(__dirname, 'VPostForm.vue'), 'utf8');

	test('幕と投稿欄の値・時間・イージングはモックのまま', () => {
		expect(src).toContain('.pf-back { position: absolute; inset: 0; background: rgba(4,6,12,.25); animation: fade-in .3s ease; }');
		expect(src).toContain('.pf-back.closing { animation: fade-out .26s ease forwards; }');
		expect(src).toContain('@keyframes fade-in { from { opacity: 0; } }');
		expect(src).toContain('@keyframes fade-out { to { opacity: 0; } }');
		expect(src).toContain('.post-form { position: absolute; left: 50%; top: 50%; width: min(520px, calc(100vw - 24px)); transform: translate(-50%, -50%); border-radius: 26px; padding: 16px; display: grid; gap: 10px; animation: pf-in .5s cubic-bezier(.2,.8,.2,1); }');
		expect(src).toContain('.post-form.closing { animation: pf-out .26s ease forwards; }');
		expect(src).toContain('@keyframes pf-in { from { opacity: 0; transform: translate(-50%, -40%) scale(.92); filter: blur(8px); } }');
		expect(src).toContain('@keyframes pf-out { to { opacity: 0; transform: translate(-50%, -48%) scale(.97); filter: blur(4px); } }');
		expect(src).toContain('.glass { @include g.glass($post-form: true); }');
		expect(src).toContain('.composer { display: grid; gap: 10px; }');
		expect(src).toContain('.composer.confirming > :not(:global(.pf-confirm)) { opacity: .3; filter: saturate(.5); }');
		// 人が書く欄はアプリの字でなく人の字で、選べるようにする（モック 48・712 行）
		expect(src).toContain('.form :is(input, textarea) { font-family: var(--font-content); -webkit-user-select: text; user-select: text; }');
	});
});
