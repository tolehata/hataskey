/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 下の入力バー（VInputBar。モック ui/people.js 32〜118・278〜330 行と、ui/post-form.js の入力バーの「ノート」の外の形・連合なしの確認）。
// 中身は本物の投稿欄（MkPostForm）。ここでは本物の代わりに、受け取った props を控え、posted・esc を出せる偽物を置く
// （本物と同じく、根に data-htk-weather-postform、上の段に連合なしのロケットと送るボタン、本文の textarea、下の段を持つ）。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive, ref } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_WORLD } from '../inject.js';
import VInputBar from './VInputBar.vue';
import type * as Misskey from 'cherrypick-js';
import type { App } from 'vue';
import type { VEmitter, VFrame, VWorldEvents } from '../world-types.js';
import { globalEvents } from '@/events.js';

type Note = Misskey.entities.Note;
type FormProps = { reply: Note | null; renote: Note | null; fixed: boolean; autofocus: boolean; confirmLocalOnly?: () => Promise<unknown>; suppressPostedToast: boolean; restoreDraft: boolean };
/** posted には、本物と同じく作った投稿を載せられる（下書きの保存などでは載らない） */
type FormEntry = {
	props: FormProps;
	setBorder(shadow: string): void;
	/** 打つ以外で本文が変わった（絵文字の差し込みなど） */
	setText(value: string): void;
	emit: (ev: 'posted' | 'esc', note?: Note | null) => void;
	alive: boolean;
	/** 本物と同じ送りの待ち（数え）。外すと本物の onUnmounted が dispose して送りを取り消す */
	delay: { cancel(): void };
	dispose: ReturnType<typeof vi.fn>;
	/** 本物の post() の流れ：数えてから送り、送れたら posted に載せる（送れたら true） */
	send: (note: Note, seconds?: number) => Promise<boolean>;
};

const form = vi.hoisted(() => ({ entries: [] as FormEntry[], submits: 0 }));
vi.mock('@/components/MkPostForm.vue', async () => {
	const { computed: cmp, defineComponent, h: el, onUnmounted, ref: r } = await import('vue');
	const { createPostSendDelayController } = await import('@/utility/post-send-delay.js');
	return {
		default: defineComponent({
			name: 'MkPostForm',
			props: { reply: { default: null }, renote: { default: null }, fixed: Boolean, autofocus: { type: Boolean, default: true }, confirmLocalOnly: { type: Function, default: undefined }, suppressPostedToast: Boolean, restoreDraft: { type: Boolean, default: true } },
			emits: ['posted', 'esc', 'cancel'],
			setup(props, { emit, expose }) {
				const posting = r(false);
				const border = r('');
				const text = r('');
				const counting = r(false);
				const delay = createPostSendDelayController();
				const dispose = vi.fn(() => delay.dispose());
				const emitIt = (ev: 'posted' | 'esc', note?: Note | null) => (note === undefined ? emit(ev) : emit(ev, note));
				const entry: FormEntry = {
					setBorder(shadow) { border.value = shadow; },
					setText(value) { text.value = value; },
					props: props as unknown as FormProps, emit: emitIt, alive: true, delay, dispose,
					async send(note, seconds = 5) {
						counting.value = true;
						const shouldSend = await delay.begin(seconds);
						counting.value = false;
						if (!shouldSend) return false;
						posting.value = true;
						await Promise.resolve();
						// 本物と同じく、posted を出してから posting を下ろす
						emitIt('posted', note);
						posting.value = false;
						return true;
					},
				};
				form.entries.push(entry);
				// 本物の口（defineExpose の busy）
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
					el('header', [
						el('button', { type: 'button', class: 'rocket' }, [el('span', [el('i', { class: 'ti ti-rocket' })])]),
						el('button', { type: 'button', 'data-cy-open-post-form-submit': '', onClick: () => { form.submits++; } }),
					]),
					el('div', { class: 'text-outer' }, [el('textarea', { 'data-cy-post-form-text': '', value: text.value })]),
					el('footer', [el('button', { type: 'button', class: 'tool' })]),
				]);
			},
		}),
	};
});

// 暗い既定のテーマの値は本物のテーマを読む（ここでは本物の設定の読み込みの輪を避けて、値の形だけの偽物にする。値は glass/dark-base.test.ts）
vi.mock('../glass/index.js', () => ({ glassSkinClass: 'v-glass-skin', realContentClass: 'v-real', darkBaseVars: () => ({ '--MI_THEME-fg': '#f4efe8', '--MI_THEME-bg': '#1a1b1e' }) }));

/** 今の（いちばん新しい、生きている）本物の投稿欄 */
const current = () => form.entries.filter(e => e.alive).at(-1)!;

const user = (name: string | null, username = 'alice') => ({ id: 'u1', username, host: null, name, avatarUrl: null }) as unknown as Misskey.entities.UserLite;
const makeNote = (id: string, o: Partial<Note> = {}): Note => ({
	id, createdAt: new Date().toISOString(), userId: 'u1', user: user('Alice'), text: `text of ${id}`, cw: null, visibility: 'public', localOnly: false,
	replyId: null, renoteId: null, files: [], reactions: {}, ...o,
}) as unknown as Note;
const frameOf = (onFire: number, dim = 0): VFrame => ({ dt: 16, floor: 1, onFire, dim, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });

// happy-dom は大きさを測らない。中身の高さは、1 行なら 48px、広げたら 260px、お知らせの段は 58px とする
const HEIGHTS = { pane: { collapsed: 48, expanded: 260 }, ann: 58 };
let offsetSpy: PropertyDescriptor | undefined;

const state = reactive({ annWanted: false, annContent: true });
/** ほかのページの浮かぶ投稿欄が出している下書きの相手（draftHeld の答え） */
const held = new Set<string>();
const keyOf = (t: { reply?: Note | null; renote?: Note | null }) => (t.renote ? `renote:${t.renote.id}` : t.reply ? `reply:${t.reply.id}` : 'note');
const bar = ref<InstanceType<typeof VInputBar> | null>(null);
const posted: Array<{ note: Note | null; reply: Note | null }> = [];
let app: App | undefined;
let root: HTMLElement;
let outside: HTMLElement;
let world: { events: VEmitter<VWorldEvents> };

function mount(o: { ann?: boolean } = {}) {
	// UI V の根（層の親）
	root = window.document.createElement('div');
	window.document.body.append(root);
	// UI V の外（本物の投稿欄が開くポップアップの共通の層の代わり）
	outside = window.document.createElement('div');
	outside.innerHTML = '<button type="button">popup</button>';
	window.document.body.append(outside);
	world = { events: createEmitter<VWorldEvents>() };
	app = createApp({
		render: () => h(VInputBar, { ref: bar, annWanted: state.annWanted, draftHeld: (t: { reply?: Note | null; renote?: Note | null }) => held.has(keyOf(t)), onPosted: (p: { note: Note | null; reply: Note | null }) => posted.push(p) },
			o.ann ? { ann: () => (state.annContent ? h('button', { type: 'button', class: 'la-strip' }, 'お知らせ') : null) } : undefined),
	});
	app.provide(V_WORLD, world as never);
	app.mount(root);
}

const layer = () => root.querySelector<HTMLElement>('#v-people')!;
const chat = () => layer().querySelector<HTMLElement>(':scope > .chat')!;
const box = () => chat().querySelector<HTMLElement>(':scope > .chat-box')!;
const ann = () => box().querySelector<HTMLElement>(':scope > .chat-ann')!;
const pane = () => box().querySelector<HTMLElement>(':scope > .chat-pane')!;
const composer = () => pane().querySelector<HTMLElement>(':scope > .composer')!;
const postForm = () => composer().querySelector<HTMLElement>(':scope > [data-htk-weather-postform]')!;
const textEl = () => postForm().querySelector<HTMLTextAreaElement>('textarea')!;
const rocket = () => postForm().querySelector<HTMLButtonElement>('button.rocket')!;
const lineSend = () => composer().querySelector<HTMLButtonElement>(':scope > .pf-foot > button.send-btn')!;
const hideBtn = () => box().querySelector<HTMLButtonElement>(':scope > button.chat-hide')!;
const showBtn = () => layer().querySelector<HTMLButtonElement>(':scope > button.chat-show')!;
const confirmPanel = () => composer().querySelector<HTMLElement>(':scope > .pf-confirm');
const collapsed = () => chat().classList.contains('collapsed');
const flush = async () => { for (let i = 0; i < 4; i++) await nextTick(); };
/** フォーカスが外れたあとの 1 行に戻す判定（setTimeout 0）まで進める */
const settle = async () => { vi.advanceTimersByTime(0); await flush(); };
const type = (value: string) => {
	textEl().value = value;
	textEl().dispatchEvent(new Event('input', { bubbles: true }));
};

beforeEach(() => {
	vi.useFakeTimers();
	offsetSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
	Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
		configurable: true,
		get(this: HTMLElement) {
			if (this.classList.contains('chat-pane')) return this.closest('.chat')?.classList.contains('collapsed') ? HEIGHTS.pane.collapsed : HEIGHTS.pane.expanded;
			if (this.classList.contains('chat-ann')) return HEIGHTS.ann;
			return 0;
		},
	});
	Object.assign(state, { annWanted: false, annContent: true });
	form.entries.length = 0;
	form.submits = 0;
	posted.length = 0;
	held.clear();
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	root.remove();
	outside.remove();
	if (offsetSpy) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetSpy);
	vi.useRealTimers();
});

describe('1 行の「ノート」と、本物の投稿欄への入れ替わり', () => {
	test('公開範囲の色枠は広げてもガラスに沿い、カウント中は消え、取り消すと戻る', async () => {
		mount();
		await flush();
		const frame = () => box().style.getPropertyValue('--v-post-frame');
		expect(frame()).toBe('');
		current().setBorder('inset 0 0 0 3px #3b9eff');
		await flush();
		expect(frame()).toBe('inset 0 0 0 3px #3b9eff');
		expect(postForm().style.boxShadow).toBe('none');
		expect(box().style.height).toBe('48px');
		textEl().focus();
		current().setBorder('inset 0 0 0 5px #41b883');
		await flush();
		expect(frame()).toBe('inset 0 0 0 5px #41b883');
		expect(box().style.height).toBe('260px');
		const sending = current().send(makeNote('delayed'));
		await flush();
		expect(frame()).toBe('');
		current().delay.cancel();
		await sending;
		await flush();
		expect(frame()).toBe('inset 0 0 0 5px #41b883');
	});

	test('人の層（#v-people）に 1 行の入力バーが出る。中身は本物の投稿欄（fixed・自分でフォーカスしない）で、ガラスは 1 行の高さ', async () => {
		mount();
		await flush();
		expect(layer().classList.contains('layer')).toBe(true);
		expect([...layer().children].map(e => [...e.classList].filter(n => !n.startsWith('_')).join(' '))).toEqual(['chat collapsed', 'glass-btn icon-btn chat-show']);
		expect(chat().hasAttribute('data-swipe-ignore')).toBe(true);
		expect([...box().children].map(e => [...e.classList].filter(n => !n.startsWith('_')).join(' '))).toEqual(['chat-ann', 'chat-pane note', 'glass-btn icon-btn chat-hide']);
		expect(box().classList.contains('glass')).toBe(true);
		expect(composer().classList.contains('composer')).toBe(true);
		expect(composer().classList.contains('compact')).toBe(true);
		expect(current().props.fixed).toBe(true);
		expect(current().props.autofocus).toBe(false);
		expect(current().props.reply).toBeNull();
		expect(current().props.renote).toBeNull();
		expect(typeof current().props.confirmLocalOnly).toBe('function');
		// 知らせは UI V が 1 つだけ出すので、本物の投稿欄の標準の知らせは止める
		expect(current().props.suppressPostedToast).toBe(true);
		// 本物の投稿欄は、ガラスの上で読めるよう、暗い既定のテーマとガラスの層で描く
		expect(postForm().classList.contains('v-glass-skin')).toBe(true);
		// 本物の投稿欄はアプリの決まりのまま（本物の部品の入れ物の印 .v-real で、UI V の部品の土台を外す）
		expect(postForm().classList.contains('v-real')).toBe(true);
		expect(postForm().style.getPropertyValue('--MI_THEME-fg')).not.toBe('');
		// ガラスの高さは中身に合わせる（1 行のときは 48px）
		expect(box().style.height).toBe('48px');
		expect(chat().style.getPropertyValue('--ann-h')).toBe('0px');
		// 1 行のときの ↑（空なので押せない）
		expect(lineSend().disabled).toBe(true);
		expect(lineSend().getAttribute('aria-label')).toBe('ノートする');
		expect(lineSend().querySelector('i')!.className).toBe('ti ti-arrow-up');
		expect(hideBtn().getAttribute('aria-label')).toBe('入力バーを隠して景色を見る');
		expect(hideBtn().title).toBe('入力バーを隠して景色を見る');
		expect(hideBtn().querySelector('i')!.className).toBe('ti ti-chevron-down');
		expect(showBtn().getAttribute('aria-label')).toBe('入力バーを出す');
		expect(showBtn().querySelector('i')!.className).toBe('ti ti-chevron-up');
		expect(showBtn().classList.contains('on')).toBe(false);
		expect(bar.value!.expanded).toBe(false);
		expect(bar.value!.barVisible).toBe(true);
	});

	test('本文の欄に触れると collapsed が外れ、ガラスの高さが広げた中身に合う（expanded）', async () => {
		mount();
		await flush();
		textEl().focus();
		await flush();
		expect(collapsed()).toBe(false);
		expect(box().style.height).toBe('260px');
		expect(bar.value!.expanded).toBe(true);
	});

	test('本文の欄は、打っても、打つ以外で変わっても、書いた行の分だけ伸び縮みする。1 行のときは触らない', async () => {
		const lines = vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLTextAreaElement) { return Math.max(140, this.value.split('\n').length * 24); });
		try {
			mount();
			await flush();
			expect(textEl().style.height).toBe('');
			textEl().focus();
			await flush();
			expect(textEl().style.height).toBe('140px');
			type(Array.from({ length: 10 }, () => 'a').join('\n'));
			expect(textEl().style.height).toBe('240px');
			// 書いている間は、ガラスもすぐ合わせる
			expect(box().style.transitionDuration).toBe('0s');
			current().setText('a\n'.repeat(19));
			await flush();
			expect(textEl().style.height).toBe('480px');
			current().setText('');
			await flush();
			expect(textEl().style.height).toBe('140px');
			// 1 行に戻す動きは、なめらかなまま
			textEl().blur();
			await settle();
			expect(collapsed()).toBe(true);
			expect(box().style.transitionDuration).toBe('');
		} finally {
			lines.mockRestore();
		}
	});

	test('1 行のときは欄のどこを押しても書きはじめられる（ボタンの上は除く）', async () => {
		mount();
		await flush();
		pane().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		await settle();
		expect(window.document.activeElement).toBe(textEl());
		expect(collapsed()).toBe(false);
	});

	test('書きかけも返信の相手もなく、フォーカスが外へ出たら 1 行に戻る。書きかけがあれば戻らない', async () => {
		mount();
		await flush();
		textEl().focus();
		await flush();
		textEl().blur();
		await settle();
		expect(collapsed()).toBe(true);
		expect(box().style.height).toBe('48px');

		textEl().focus();
		type('こんばんは');
		textEl().blur();
		await settle();
		expect(collapsed()).toBe(false);
	});

	test('フォーカスが UI V の外（本物の投稿欄が開いたポップアップ）へ移ったときは、書いている途中なので戻らない。UI V の中なら戻る', async () => {
		mount();
		await flush();
		textEl().focus();
		await flush();
		outside.querySelector('button')!.focus();
		await settle();
		expect(collapsed()).toBe(false);

		textEl().focus();
		await flush();
		const inside = window.document.createElement('button');
		root.append(inside);
		inside.focus();
		await settle();
		expect(collapsed()).toBe(true);
	});

	test('Esc（本物の投稿欄の esc）でフォーカスを外し、1 行に戻る', async () => {
		mount();
		await flush();
		textEl().focus();
		await flush();
		current().emit('esc');
		await settle();
		expect(window.document.activeElement).not.toBe(textEl());
		expect(collapsed()).toBe(true);
	});

	test('1 行のまま書きかけ（本物の下書き）があれば ↑ を押せ、押すと広げて本物の送るボタンを押す', async () => {
		mount();
		await flush();
		type('書きかけ');
		await flush();
		expect(collapsed()).toBe(true);
		expect(lineSend().disabled).toBe(false);
		lineSend().click();
		await flush();
		expect(collapsed()).toBe(false);
		expect(form.submits).toBe(1);
	});
});

describe('隠す・出す', () => {
	test('隠すボタンで隠れ、出すボタンが残る。フォーカスが入れ替わる', async () => {
		mount();
		await flush();
		hideBtn().focus();
		hideBtn().click();
		await flush();
		expect(chat().classList.contains('bar-hidden')).toBe(true);
		expect(chat().inert).toBe(true);
		expect(showBtn().classList.contains('on')).toBe(true);
		expect(window.document.activeElement).toBe(showBtn());
		expect(bar.value!.barVisible).toBe(false);

		showBtn().click();
		await flush();
		expect(chat().classList.contains('bar-hidden')).toBe(false);
		expect(chat().inert).toBe(false);
		expect(showBtn().classList.contains('on')).toBe(false);
		expect(window.document.activeElement).toBe(hideBtn());
		expect(bar.value!.barVisible).toBe(true);
	});
});

describe('焚き火のページにいる度合い', () => {
	test('入力バーの濃さは度合い。0.6 以下なら inactive・inert、0.5 未満で層に off-fire（薄暗さの分も引く）', async () => {
		mount();
		await flush();
		world.events.emit('frame', frameOf(0.61));
		await flush();
		expect(chat().style.opacity).toBe('0.61');
		expect(chat().classList.contains('inactive')).toBe(false);
		expect(chat().inert).toBe(false);

		world.events.emit('frame', frameOf(0.6));
		await flush();
		expect(chat().classList.contains('inactive')).toBe(true);
		expect(chat().inert).toBe(true);
		expect(layer().classList.contains('off-fire')).toBe(false);

		world.events.emit('frame', frameOf(0.49));
		await flush();
		expect(layer().classList.contains('off-fire')).toBe(true);

		// お知らせのダイアログを開いている間は、景色の薄暗さの分だけ焚き火から離れたことにする（モック main.js の setOnFire(onFire * (1 - dim))）
		world.events.emit('frame', frameOf(1, 0.5));
		await flush();
		expect(chat().style.opacity).toBe('0.5');
		expect(chat().classList.contains('inactive')).toBe(true);
		expect(layer().classList.contains('off-fire')).toBe(false);

		world.events.emit('frame', frameOf(1));
		await flush();
		expect(chat().style.opacity).toBe('1');
		expect(chat().classList.contains('inactive')).toBe(false);
		expect(chat().inert).toBe(false);
	});
});

describe('上の段の口（Task 21 のお知らせの帯）', () => {
	test('出したいときで、書いていない間だけ with-ann と --ann-h が付き、ガラスが段の分だけ伸びる。中身が空なら付けない', async () => {
		mount({ ann: true });
		await flush();
		expect(ann().querySelector('.la-strip')).not.toBeNull();
		expect(chat().classList.contains('with-ann')).toBe(false);
		expect(ann().inert).toBe(true);

		state.annWanted = true;
		await flush();
		expect(chat().classList.contains('with-ann')).toBe(true);
		expect(ann().inert).toBe(false);
		expect(chat().style.getPropertyValue('--ann-h')).toBe('58px');
		expect(box().style.height).toBe('106px');
		expect(bar.value!.annHeight).toBe(58);

		// 書いている間はしまう
		textEl().focus();
		await flush();
		expect(chat().classList.contains('with-ann')).toBe(false);
		expect(chat().style.getPropertyValue('--ann-h')).toBe('0px');
		expect(box().style.height).toBe('260px');
		textEl().blur();
		await settle();
		expect(chat().classList.contains('with-ann')).toBe(true);

		// 帯の中身がなくなったら外す
		state.annContent = false;
		await flush();
		expect(chat().classList.contains('with-ann')).toBe(false);
		expect(chat().style.getPropertyValue('--ann-h')).toBe('0px');
		expect(bar.value!.annHeight).toBe(0);
	});

	test('口を使っていなければ、出したいと言われても付けない', async () => {
		state.annWanted = true;
		mount();
		await flush();
		expect(chat().classList.contains('with-ann')).toBe(false);
		expect(box().style.height).toBe('48px');
	});
});

describe('連合なしの確認（投稿欄の中の小さなガラスの板）', () => {
	/** 投稿欄を広げて、本物の投稿欄の口から聞く（答えの Promise は包んで返す。そのまま返すと await が答えまで待ってしまう） */
	async function openConfirm() {
		mount();
		await flush();
		textEl().focus();
		await flush();
		const answer = current().props.confirmLocalOnly!() as Promise<{ canceled: boolean; result?: string }>;
		await flush();
		return { answer };
	}

	test('本物の投稿欄の口から聞かれると、投稿欄の中の先頭に板が出る。見出し・文・2 つの選ぶもの・やめる（×）', async () => {
		await openConfirm();
		const panel = confirmPanel()!;
		expect(panel).not.toBeNull();
		expect(composer().firstElementChild).toBe(panel);
		expect(panel.classList.contains('glass')).toBe(true);
		expect(panel.getAttribute('role')).toBe('alertdialog');
		const title = panel.querySelector<HTMLElement>(':scope > .pf-confirm-head > .pf-confirm-title')!;
		expect(title.textContent).toBe('連合なしにしますか？');
		expect(title.querySelector('i')!.className).toBe('ti ti-rocket-off');
		expect(panel.getAttribute('aria-labelledby')).toBe(title.id);
		const x = panel.querySelector<HTMLButtonElement>(':scope > .pf-confirm-head > button')!;
		expect([...x.classList].filter(n => !n.startsWith('_'))).toEqual(['glass-btn', 'icon-btn', 'small']);
		expect(x.getAttribute('aria-label')).toBe('やめる');
		expect(x.querySelector('i')!.className).toBe('ti ti-x');
		// 文は文の区切りで改行する（1 文目が行の途中で折り返されないように）
		const msg = panel.querySelector<HTMLElement>(':scope > p.pf-confirm-text')!;
		expect(msg.textContent).toBe('連合なしにしても投稿は非公開になりません。ほとんどの場合、連合なしにする必要はありません。');
		expect(msg.querySelectorAll('br')).toHaveLength(1);
		expect(panel.getAttribute('aria-describedby')).toBe(msg.id);
		const acts = [...panel.querySelectorAll<HTMLButtonElement>(':scope > .pf-confirm-acts > button')];
		expect(acts.map(b => [b.textContent, [...b.classList].filter(n => !n.startsWith('_')).join(' ')])).toEqual([
			['連合なしにする', 'glass-btn pf-confirm-ok'],
			['連合なしにする（今後表示しない）', 'glass-btn pf-confirm-never'],
		]);
		// ほかの所は押せなくして薄くする。最初のフォーカスは「連合なしにする」
		expect(composer().classList.contains('confirming')).toBe(true);
		expect(postForm().inert).toBe(true);
		expect(window.document.activeElement).toBe(acts[0]);
	});

	test('「連合なしにする」で ok、「今後表示しない」で neverShow を返し、板を閉じてロケットへフォーカスを戻す', async () => {
		const { answer: ok } = await openConfirm();
		confirmPanel()!.querySelector<HTMLButtonElement>('.pf-confirm-ok')!.click();
		await expect(ok).resolves.toEqual({ canceled: false, result: 'ok' });
		await flush();
		expect(confirmPanel()).toBeNull();
		expect(composer().classList.contains('confirming')).toBe(false);
		expect(postForm().inert).toBe(false);
		expect(window.document.activeElement).toBe(rocket());

		const never = current().props.confirmLocalOnly!() as Promise<unknown>;
		await flush();
		confirmPanel()!.querySelector<HTMLButtonElement>('.pf-confirm-never')!.click();
		await expect(never).resolves.toEqual({ canceled: false, result: 'neverShow' });
	});

	test('× と Esc でやめる（canceled）。Esc は板の外（ページのキー）に伝えない', async () => {
		const { answer: byX } = await openConfirm();
		confirmPanel()!.querySelector<HTMLButtonElement>('.pf-confirm-head > button')!.click();
		await expect(byX).resolves.toEqual({ canceled: true, result: undefined });
		await flush();
		expect(confirmPanel()).toBeNull();

		const onWindowKey = vi.fn();
		window.addEventListener('keydown', onWindowKey);
		try {
			const byEsc = current().props.confirmLocalOnly!() as Promise<unknown>;
			await flush();
			const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
			confirmPanel()!.querySelector('.pf-confirm-ok')!.dispatchEvent(key);
			await expect(byEsc).resolves.toEqual({ canceled: true, result: undefined });
			expect(key.defaultPrevented).toBe(true);
			expect(onWindowKey).not.toHaveBeenCalled();
		} finally {
			window.removeEventListener('keydown', onWindowKey);
		}
	});

	test('1 行に戻るときは、開いている確認をやめる', async () => {
		const { answer } = await openConfirm();
		window.document.body.focus();
		(window.document.activeElement as HTMLElement | null)?.blur();
		pane().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
		await settle();
		expect(collapsed()).toBe(true);
		await expect(answer).resolves.toEqual({ canceled: true, result: undefined });
		await flush();
		expect(confirmPanel()).toBeNull();
	});
});

describe('送ったあと', () => {
	test('本物の投稿欄が送ったら、posted に載った投稿と返信の相手を posted で知らせ、1 行に戻る', async () => {
		mount();
		await flush();
		textEl().focus();
		await flush();
		const note = makeNote('n1');
		current().emit('posted', note);
		await flush();
		expect(posted).toEqual([{ note, reply: null }]);
		expect(collapsed()).toBe(true);
		expect(pane().contains(window.document.activeElement)).toBe(false);
	});

	test('投稿が載らない送り（下書き・予約・外のアカウント）は note が null。ほかの投稿欄の notePosted は拾わない', async () => {
		mount();
		await flush();
		current().emit('posted');
		current().emit('posted', null);
		// 送った投稿は posted だけで受け取る（notePosted → posted の並びには頼らない）
		globalEvents.emit('notePosted', makeNote('other'));
		current().emit('posted');
		await flush();
		expect(posted).toEqual([{ note: null, reply: null }, { note: null, reply: null }, { note: null, reply: null }]);
	});
});

describe('openNote（openComposer の焚き火のページの分）', () => {
	test('返信の相手で広げる。隠していたら出し、本物の投稿欄を返信にして、少し待って本文へフォーカス。送ったら返信の相手を外す', async () => {
		mount();
		await flush();
		hideBtn().click();
		await flush();
		const r = makeNote('r1');
		bar.value!.openNote({ reply: r });
		await flush();
		expect(chat().classList.contains('bar-hidden')).toBe(false);
		expect(collapsed()).toBe(false);
		expect(current().props.reply).toBe(r);
		vi.advanceTimersByTime(60);
		await flush();
		expect(window.document.activeElement).toBe(textEl());

		// 返信の相手があれば、フォーカスが外へ出ても 1 行に戻らない
		textEl().blur();
		await settle();
		expect(collapsed()).toBe(false);

		const note = makeNote('n1', { replyId: 'r1' });
		current().emit('posted', note);
		await flush();
		expect(posted).toEqual([{ note, reply: r }]);
		expect(current().props.reply).toBeNull();
		expect(collapsed()).toBe(true);
	});

	test('送っている途中（送りの待ち）にほかの相手で開いても、送り終わるまで本物の投稿欄を作り直さない（作り直すと送りが取り消される）。送れたら新しい相手で作り直す', async () => {
		mount();
		await settle();
		textEl().focus();
		await flush();
		const sending = current();
		const n = makeNote('n1');
		const sent = sending.send(n, 5);
		await flush();
		const r = makeNote('r1');
		bar.value!.openNote({ reply: r });
		await flush();
		vi.advanceTimersByTime(1000);
		await flush();
		// 送っている投稿欄はそのまま（相手も変えない）
		expect(sending.alive).toBe(true);
		expect(sending.dispose).not.toHaveBeenCalled();
		expect(current()).toBe(sending);
		expect(sending.props.reply).toBeNull();
		vi.advanceTimersByTime(4000);
		await flush();
		await expect(sent).resolves.toBe(true);
		// 送ったのはふつうのノート（返信の相手は、送った投稿欄の相手）
		expect(posted).toEqual([{ note: n, reply: null }]);
		vi.advanceTimersByTime(200);
		await flush();
		expect(sending.alive).toBe(false);
		// 選んでいた返信の相手で書きはじめる（送れたことで相手を外したり、1 行に戻したりしない）
		expect(current().props.reply).toBe(r);
		expect(collapsed()).toBe(false);
	});

	test('送りの待ちを本物の取り消しで止めたら、選んでいた相手で作り直す（送らない）', async () => {
		mount();
		await settle();
		const sending = current();
		const sent = sending.send(makeNote('n1'), 10);
		await flush();
		const q = makeNote('q1');
		bar.value!.openNote({ renote: q });
		await flush();
		vi.advanceTimersByTime(500);
		await flush();
		expect(sending.alive).toBe(true);
		sending.delay.cancel();
		await expect(sent).resolves.toBe(false);
		vi.advanceTimersByTime(200);
		await flush();
		expect(sending.alive).toBe(false);
		expect(current().props.renote).toBe(q);
		expect(posted).toHaveLength(0);
	});

	test('引用の相手も渡せる。相手なしで呼ぶと、ふつうのノートで広げる', async () => {
		mount();
		await flush();
		const q = makeNote('q1');
		bar.value!.openNote({ renote: q });
		await flush();
		expect(current().props.renote).toBe(q);
		expect(current().props.reply).toBeNull();
		bar.value!.openNote();
		await flush();
		expect(current().props.renote).toBeNull();
		expect(collapsed()).toBe(false);
	});
});

describe('本物の下書きの読み直し（ほかのページの浮かぶ投稿欄が、同じ下書きを書き換えたあと）', () => {
	test('同じ相手の下書きなら本物の投稿欄を作り直して読み直させ、戻った書きかけで ↑ を押せるようにする。ほかの相手なら何もしない', async () => {
		mount();
		await settle();
		const first = current();
		bar.value!.reloadDraft({ reply: makeNote('r1') });
		await flush();
		expect(current()).toBe(first);
		expect(first.alive).toBe(true);
		bar.value!.reloadDraft({});
		await flush();
		expect(first.alive).toBe(false);
		expect(current()).not.toBe(first);
		// 本物の投稿欄は作ったときに下書きを戻す（ここでは手で入れる）
		textEl().value = 'ほかのページで書いた字';
		expect(lineSend().disabled).toBe(true);
		await settle();
		expect(lineSend().disabled).toBe(false);
	});

	test('返信の相手で広げているときは、同じ相手の下書きのときだけ読み直す（相手はそのまま）', async () => {
		mount();
		await settle();
		bar.value!.openNote({ reply: makeNote('r1') });
		await flush();
		const replying = current();
		bar.value!.reloadDraft({});
		bar.value!.reloadDraft({ renote: makeNote('r1') });
		await flush();
		expect(replying.alive).toBe(true);
		bar.value!.reloadDraft({ reply: makeNote('r1') });
		await flush();
		expect(replying.alive).toBe(false);
		expect(current().props.reply!.id).toBe('r1');
	});

	test('送っている途中（送りの待ち）は作り直さない。送り終わってから読み直す', async () => {
		mount();
		await settle();
		const sending = current();
		const n = makeNote('n1');
		const sent = sending.send(n, 5);
		await flush();
		bar.value!.reloadDraft({});
		await flush();
		await settle();
		vi.advanceTimersByTime(1000);
		await flush();
		expect(sending.alive).toBe(true);
		expect(sending.dispose).not.toHaveBeenCalled();
		vi.advanceTimersByTime(4000);
		await flush();
		await expect(sent).resolves.toBe(true);
		expect(posted).toEqual([{ note: n, reply: null }]);
		vi.advanceTimersByTime(200);
		await flush();
		expect(sending.alive).toBe(false);
		expect(current()).not.toBe(sending);
	});

	test('浮かぶ投稿欄が同じ相手の下書きを出している間（draftHeld）は、作り直しても下書きを戻さない。外れて読み直すときは戻す', async () => {
		mount();
		await settle();
		expect(current().props.restoreDraft).toBe(true);
		// 浮かぶ投稿欄が開いた（または送っている途中で見えないまま残っている）：入力バーの古い写しを捨てる
		held.add('note');
		bar.value!.reloadDraft({});
		await flush();
		expect(current().props.restoreDraft).toBe(false);
		// 浮かぶ投稿欄が外れた（送り終えた・閉じた）：本物の下書きを読み直す
		held.delete('note');
		bar.value!.reloadDraft({});
		await flush();
		expect(current().props.restoreDraft).toBe(true);
	});

	test('浮かぶ投稿欄が送っている途中の相手に戻るとき（返信を送って、ふつうのノートに戻る）も、その下書きを戻さない', async () => {
		mount();
		await settle();
		held.add('note');
		const r = makeNote('r1');
		bar.value!.openNote({ reply: r });
		await flush();
		expect(current().props.reply).toBe(r);
		expect(current().props.restoreDraft).toBe(true);
		current().emit('posted', makeNote('n1', { replyId: 'r1' }));
		await flush();
		expect(current().props.reply).toBeNull();
		expect(current().props.restoreDraft).toBe(false);
	});

	test('busyOn は、入力バーの本物の投稿欄がその相手で送っている途中のときだけ true', async () => {
		mount();
		await settle();
		expect(bar.value!.busyOn({})).toBe(false);
		const sent = current().send(makeNote('n1'), 3);
		await flush();
		expect(bar.value!.busyOn({})).toBe(true);
		expect(bar.value!.busyOn({ reply: makeNote('r1') })).toBe(false);
		vi.advanceTimersByTime(3000);
		await flush();
		await sent;
		expect(bar.value!.busyOn({})).toBe(false);
	});

	test('読み直すときは、開いていた連合なしの確認をやめたことにする', async () => {
		mount();
		await flush();
		textEl().focus();
		await flush();
		const answer = current().props.confirmLocalOnly!() as Promise<unknown>;
		await flush();
		expect(confirmPanel()).not.toBeNull();
		bar.value!.reloadDraft({});
		await expect(answer).resolves.toEqual({ canceled: true, result: undefined });
		await flush();
		expect(confirmPanel()).toBeNull();
	});
});
