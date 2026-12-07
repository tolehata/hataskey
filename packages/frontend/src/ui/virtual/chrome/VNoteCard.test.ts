/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 投稿のカード（VNoteCard。モック ui/note-card.js の openNoteCard と、その CSS の .note-card・.mk-*）。
// 中身の並びとクラス名はモック（本物の MkNote と同じ並び）のまま。API と本物の選び板・メニュー・通報は data/cards.ts（ここでは偽物）。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { V_ACTIONS, createVActions, registerActions } from '../inject.js';
import VNoteCard from './VNoteCard.vue';
import type * as Misskey from 'cherrypick-js';
import type { App } from 'vue';
import type { CardPoint } from './card-place.js';

const mocks = vi.hoisted(() => ({
	faces: [] as Array<{ id: string; size: number }>,
	setReaction: vi.fn(),
	showReactionPicker: vi.fn(),
	openRenoteMenu: vi.fn(async () => {}),
	reportNote: vi.fn(async () => {}),
	copyNoteLink: vi.fn(async () => {}),
	showError: vi.fn(),
	loadAvatar: vi.fn(async () => null),
	prefer: { s: { nsfw: 'respect', disableShowingAnimatedImages: false, showingAnimatedImages: 'always', nicknameEnabled: false }, r: { nicknameMap: { value: {} } } },
	// 本物の Mfm が読み込む check-permissions は、読み込んだときに $i.policies を見る
	me: { id: 'me', policies: {} } as { id: string; policies?: object } | null,
}));

vi.mock('../scene/presence.js', () => ({
	drawAvatar: (person: { id: string }, size: number, canvas: HTMLCanvasElement) => {
		mocks.faces.push({ id: person.id, size });
		return canvas;
	},
}));
vi.mock('../data/avatar.js', () => ({ loadAvatarImage: mocks.loadAvatar }));
vi.mock('../data/cards.js', () => ({
	setReaction: mocks.setReaction,
	showReactionPicker: mocks.showReactionPicker,
	openRenoteMenu: mocks.openRenoteMenu,
	reportNote: mocks.reportNote,
	copyNoteLink: mocks.copyNoteLink,
	showError: mocks.showError,
	notePath: (id: string) => `/notes/${id}`,
}));
vi.mock('@/preferences.js', () => ({ prefer: mocks.prefer }));
vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
// 本文・名前の Mfm（本物）が描くカスタム絵文字の絵。本物の MkCustomEmoji は絵文字の控え・ミュートなどを読むので、渡された物を img にするだけの偽物にする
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
const user = { id: 'u1', username: 'alice', host: null, name: 'Alice', avatarUrl: 'https://example.test/a.webp' } as Misskey.entities.UserLite;
const makeNote = (o: Partial<Note> = {}): Note => ({
	id: 'n1', createdAt: new Date().toISOString(), userId: 'u1', user, text: 'hello', cw: null, visibility: 'public', localOnly: false,
	reactions: {}, reactionEmojis: {}, myReaction: null, repliesCount: 0, renoteCount: 0, files: [], fileIds: [], ...o,
}) as unknown as Note;

const toast = vi.fn();
const openComposer = vi.fn();
const openRoute = vi.fn();
const state = reactive({ note: makeNote(), closing: false, from: null as CardPoint | null });
const closes: boolean[] = [];
let app: App | undefined;
let host: HTMLElement;

function mount(note: Note) {
	state.note = note;
	host = window.document.createElement('div');
	window.document.body.append(host);
	const actions = createVActions({ goToPage: () => true });
	registerActions(actions, { toast, openComposer, openRoute });
	app = createApp({ render: () => h(VNoteCard, { note: state.note, closing: state.closing, from: state.from, onClose: (restore: boolean) => closes.push(restore) }) });
	app.provide(V_ACTIONS, actions);
	app.mount(host);
}

const card = () => host.querySelector<HTMLElement>(':scope > .note-card')!;
const main = () => card().querySelector<HTMLElement>(':scope > article.mk-note > .mk-main')!;
const fbtns = () => [...main().querySelectorAll<HTMLButtonElement>(':scope > footer.mk-footer > button.mk-fbtn')];
const chips = () => [...main().querySelectorAll<HTMLButtonElement>(':scope > .mk-reactions > button.mk-reaction')];
const chipText = () => chips().map(c => `${c.querySelector('.mk-reaction-icon')!.textContent}${c.querySelector('.mk-reaction-count')!.textContent}${c.classList.contains('reacted') ? '*' : ''}`);
const flush = async () => { for (let i = 0; i < 4; i++) await nextTick(); };

beforeEach(() => {
	mocks.faces.length = 0;
	closes.length = 0;
	state.closing = false;
	state.from = null;
	mocks.me = { id: 'me', policies: {} };
	mocks.prefer.s.nsfw = 'respect';
	for (const m of [toast, openComposer, openRoute, mocks.setReaction, mocks.showReactionPicker, mocks.openRenoteMenu, mocks.reportNote, mocks.copyNoteLink, mocks.showError, mocks.loadAvatar]) m.mockClear();
	mocks.setReaction.mockImplementation(async (_id: string, _from: string | null, to: string | null) => to);
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
});

describe('並びとクラス名（モックの note-card.js。本物の MkNote と同じ並び）', () => {
	test('ガラスの板に × と、左のアイコン・右のヘッダー・本文・リアクション・下のボタンが並ぶ', () => {
		mount(makeNote({ reactions: { '👍': 2 }, repliesCount: 3, renoteCount: 0 }));
		const c = card();
		expect([...c.classList]).toEqual(expect.arrayContaining(['note-card', 'glass', 'mk']));
		expect(c.getAttribute('role')).toBe('dialog');
		expect(c.getAttribute('aria-label')).toBe('Alice のノート');
		expect(c.tabIndex).toBe(-1);
		// 子は × と article だけ（その他のメニューは開いたときだけ）
		expect([...c.children].map(e => e.tagName)).toEqual(['BUTTON', 'ARTICLE']);
		const close = c.querySelector<HTMLButtonElement>(':scope > button')!;
		expect([...close.classList]).toEqual(expect.arrayContaining(['glass-btn', 'icon-btn', 'small', 'nc-close']));
		expect(close.getAttribute('aria-label')).toBe('閉じる');
		expect(close.title).toBe('閉じる');
		expect(close.querySelector('i.ti.ti-x')?.getAttribute('aria-hidden')).toBe('true');

		const article = c.querySelector<HTMLElement>(':scope > article.mk-note')!;
		expect([...article.children].map(e => `${e.tagName}.${[...e.classList].filter(n => !n.startsWith('_')).join('.')}`)).toEqual(['CANVAS.mk-avatar', 'DIV.mk-main']);
		expect([...main().children].map(e => `${e.tagName}.${[...e.classList].filter(n => !n.startsWith('_')).join('.')}`)).toEqual(['HEADER.mk-header', 'DIV.mk-body', 'DIV.mk-reactions', 'FOOTER.mk-footer']);
		const header = main().querySelector(':scope > header')!;
		expect([...header.children].map(e => [...e.classList].filter(n => !n.startsWith('_')).join('.'))).toEqual(['mk-name', 'mk-username', 'mk-info']);
		expect(header.querySelector('.mk-name')!.textContent).toBe('Alice');
		expect(header.querySelector('.mk-username')!.textContent).toBe('@alice');
		const time = header.querySelector<HTMLButtonElement>('.mk-info > button.mk-time')!;
		expect(time.type).toBe('button');
		expect(time.title).toBe('ノートを開く');
		expect(time.textContent).toBe('たった今');
		expect(main().querySelector(':scope > .mk-body > .mk-text')!.textContent).toBe('hello');

		// 下のボタン：返信・リノート・リアクション・その他（数は 1 以上のときだけ）
		expect(fbtns().map(b => [b.getAttribute('aria-label'), b.title, b.querySelector('i.ti')!.className.replace(/\s*_\S+/g, ''), b.querySelector('.mk-fcount')?.textContent ?? null])).toEqual([
			['返信', '返信', 'ti ti-arrow-back-up', '3'],
			['リノート', 'リノート', 'ti ti-repeat', null],
			['リアクション', 'リアクション', 'ti ti-mood-plus', null],
			['その他', 'その他', 'ti ti-dots', null],
		]);
		for (const b of fbtns()) expect(b.type).toBe('button');
		expect(chipText()).toEqual(['👍2']);
		expect(chips()[0].getAttribute('aria-label')).toBe('👍 2');
	});

	test('アイコンは投稿の人の顔（116 で描く）。顔の絵を読む', async () => {
		mount(makeNote());
		await flush();
		expect(mocks.faces).toContainEqual({ id: 'u1', size: 116 });
		expect(mocks.loadAvatar).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1', avatarUrl: 'https://example.test/a.webp' }));
	});

	test('公開範囲の絵（ホーム・フォロワー・ダイレクト）。パブリックは出さない', () => {
		const icons = (v: string) => {
			mount(makeNote({ visibility: v as Note['visibility'] }));
			const r = [...main().querySelectorAll<HTMLElement>('.mk-info > i.ti')].map(i => [i.className.replace(/\s*_\S+/g, ''), i.title]);
			app!.unmount();
			app = undefined;
			host.remove();
			return r;
		};
		expect(icons('home')).toEqual([['ti ti-home', 'ホーム']]);
		expect(icons('followers')).toEqual([['ti ti-lock', 'フォロワー']]);
		expect(icons('specified')).toEqual([['ti ti-mail', 'ダイレクト']]);
		expect(icons('public')).toEqual([]);
		mount(makeNote());
	});

	test('連合なしの投稿に ti-rocket-off（「連合なし」）が出る', () => {
		mount(makeNote({ localOnly: true }));
		const flag = main().querySelector<HTMLElement>('.mk-info > i.ti-rocket-off')!;
		expect(flag).not.toBeNull();
		expect(flag.classList.contains('ti')).toBe(true);
		expect(flag.getAttribute('role')).toBe('img');
		expect(flag.getAttribute('aria-label')).toBe('連合なし');
		expect(flag.title).toBe('連合なし');
		// 時刻の前
		expect(flag.nextElementSibling?.classList.contains('mk-time')).toBe(true);
	});

	test('連合ありの投稿には出ない', () => {
		mount(makeNote({ localOnly: false }));
		expect(main().querySelector('.ti-rocket-off')).toBeNull();
	});

	test('注意書き（CW）は「もっと見る」で本文を開け閉めする', async () => {
		mount(makeNote({ cw: 'ねたばれ', text: '中身' }));
		const body = main().querySelector<HTMLElement>(':scope > .mk-body')!;
		const cw = body.querySelector<HTMLElement>(':scope > p.mk-cw')!;
		expect(cw.querySelector(':scope > span.mk-cw-text')!.textContent).toBe('ねたばれ');
		const btn = cw.querySelector<HTMLButtonElement>(':scope > button.mk-cw-btn')!;
		expect(btn.textContent).toBe('もっと見る');
		const text = body.querySelector<HTMLElement>(':scope > .mk-text')!;
		expect(text.hidden).toBe(true);
		btn.click();
		await nextTick();
		expect(text.hidden).toBe(false);
		expect(btn.textContent).toBe('隠す');
		btn.click();
		await nextTick();
		expect(text.hidden).toBe(true);
		expect(btn.textContent).toBe('もっと見る');
	});

	test('画像は .nc-image.mk-image に出す。センシティブは「センシティブな画像」を押すまで隠す', async () => {
		mount(makeNote({ files: [{ id: 'f1', type: 'image/png', url: 'https://example.test/f.png', thumbnailUrl: 'https://example.test/t.webp', isSensitive: true, comment: null }] as unknown as Note['files'] }));
		const img = main().querySelector<HTMLElement>(':scope > .mk-body > .nc-image.mk-image')!;
		expect(img.classList.contains('sensitive')).toBe(true);
		expect(img.querySelector('img')).toBeNull();
		const lab = img.querySelector<HTMLButtonElement>(':scope > button.mk-sensitive')!;
		expect(lab.type).toBe('button');
		expect([...lab.children].map(e => e.tagName)).toEqual(['I', 'B', 'SPAN']);
		expect(lab.querySelector('i')!.className).toContain('ti-eye-exclamation');
		expect(lab.querySelector('b')!.textContent).toBe('センシティブな画像');
		expect(lab.querySelector('span')!.textContent).toBe('クリックして表示');
		lab.click();
		await nextTick();
		expect(img.classList.contains('sensitive')).toBe(false);
		expect(img.querySelector('.mk-sensitive')).toBeNull();
		expect(img.querySelector('img')?.getAttribute('src')).toBe('https://example.test/t.webp');
	});

	test('センシティブでない画像はそのまま出す', () => {
		mount(makeNote({ files: [{ id: 'f1', type: 'image/png', url: 'https://example.test/f.png', thumbnailUrl: null, isSensitive: false, comment: null }] as unknown as Note['files'] }));
		const img = main().querySelector<HTMLElement>('.nc-image.mk-image')!;
		expect(img.classList.contains('sensitive')).toBe(false);
		expect(img.querySelector('img')?.getAttribute('src')).toBe('https://example.test/f.png');
	});
});

describe('リアクション（notes/reactions/create・delete）', () => {
	test('リアクションを押すと API を呼び、数が変わる（もう一度押すと外す）', async () => {
		mount(makeNote({ reactions: { '👍': 2, '🎉': 1 } }));
		chips()[0].click();
		await flush();
		expect(mocks.setReaction).toHaveBeenLastCalledWith('n1', null, '👍');
		expect(chipText()).toEqual(['👍3*', '🎉1']);
		const react = fbtns()[2];
		expect(react.classList.contains('reacted')).toBe(true);
		expect(react.querySelector('i')!.className).toContain('ti-mood-edit');
		expect(react.getAttribute('aria-label')).toBe('リアクションを変える');
		expect(toast).toHaveBeenLastCalledWith('👍 を付けました');

		chips()[0].click();
		await flush();
		expect(mocks.setReaction).toHaveBeenLastCalledWith('n1', '👍', null);
		expect(chipText()).toEqual(['👍2', '🎉1']);
		expect(fbtns()[2].classList.contains('reacted')).toBe(false);
		expect(toast).toHaveBeenLastCalledWith('👍 を外しました');
	});

	test('別のリアクションを押すと付け替える（前の数は減り、0 になったものは消える）', async () => {
		mount(makeNote({ reactions: { '👍': 1, '🎉': 1 }, myReaction: '👍' }));
		expect(chipText()).toEqual(['👍1*', '🎉1']);
		chips()[1].click();
		await flush();
		expect(mocks.setReaction).toHaveBeenLastCalledWith('n1', '👍', '🎉');
		expect(chipText()).toEqual(['🎉2*']);
	});

	test('API が断ったら数を変えず、本物と同じく知らせる', async () => {
		mount(makeNote({ reactions: { '👍': 2 } }));
		const err = new Error('nope');
		mocks.setReaction.mockRejectedValueOnce(err);
		chips()[0].click();
		await flush();
		expect(chipText()).toEqual(['👍2']);
		expect(mocks.showError).toHaveBeenCalledWith(err);
		expect(toast).not.toHaveBeenCalled();
	});

	test('リアクションのボタンは本物の選び板を開き、選んだものを付ける', async () => {
		mount(makeNote());
		const react = fbtns()[2];
		react.click();
		expect(mocks.showReactionPicker).toHaveBeenCalledTimes(1);
		const [anchor, target, onChosen] = mocks.showReactionPicker.mock.calls[0] as [HTMLElement, Note, (r: string) => void];
		expect(anchor).toBe(react);
		expect(target.id).toBe('n1');
		onChosen('❤️');
		await flush();
		expect(mocks.setReaction).toHaveBeenLastCalledWith('n1', null, '❤️');
		expect(chipText()).toEqual(['❤️1*']);
	});

	test('カスタム絵文字は絵で出し、知らせは :名前: にする', async () => {
		mount(makeNote({ reactions: { ':blob@.:': 1 }, reactionEmojis: {} }));
		const icon = chips()[0].querySelector('.mk-reaction-icon')!;
		expect(icon.querySelector('img')?.getAttribute('src')).toContain('/emoji/blob.webp');
		mocks.setReaction.mockResolvedValueOnce(':blob@.:');
		chips()[0].click();
		await flush();
		expect(toast).toHaveBeenLastCalledWith(':blob: を付けました');
	});
});

describe('下のボタンとその他', () => {
	test('返信：カードを閉じて、投稿欄を返信で開く（VActions.openComposer）', () => {
		const n = makeNote();
		mount(n);
		fbtns()[0].click();
		expect(closes).toEqual([false]);
		expect(openComposer).toHaveBeenCalledWith({ reply: expect.objectContaining({ id: 'n1' }) });
	});

	test('リノート：本物のリノートの選び（getRenoteMenu）をそのボタンから出す', () => {
		mount(makeNote());
		fbtns()[1].click();
		expect(mocks.openRenoteMenu).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), fbtns()[1]);
	});

	test('その他：ガラスのメニュー（ノートを開く・リンクをコピー・通報）。もう一度押すと閉じる', async () => {
		mount(makeNote({ userId: 'u1' }));
		fbtns()[3].click();
		await nextTick();
		const menu = card().querySelector<HTMLElement>(':scope > .mk-menu')!;
		expect(menu.classList.contains('glass')).toBe(true);
		expect(menu.getAttribute('role')).toBe('menu');
		const items = [...menu.querySelectorAll<HTMLButtonElement>(':scope > button.mk-menu-item')];
		expect(items.map(b => [b.getAttribute('role'), b.querySelector('i')!.className.replace(/\s*_\S+/g, ''), b.querySelector('span')!.textContent])).toEqual([
			['menuitem', 'ti ti-external-link', 'ノートを開く'],
			['menuitem', 'ti ti-link', 'リンクをコピー'],
			['menuitem', 'ti ti-exclamation-circle', '通報'],
		]);
		fbtns()[3].click();
		await nextTick();
		expect(card().querySelector('.mk-menu')).toBeNull();
	});

	test('その他の項目：ノートを開くは本物の画面、リンクをコピーは知らせ、通報は本物の通報のダイアログ。押すとメニューは閉じる', async () => {
		mount(makeNote());
		const item = async (i: number) => {
			fbtns()[3].click();
			await nextTick();
			card().querySelectorAll<HTMLButtonElement>('.mk-menu-item')[i].click();
			await flush();
			expect(card().querySelector('.mk-menu')).toBeNull();
		};
		await item(0);
		expect(openRoute).toHaveBeenCalledWith('/notes/n1');
		await item(1);
		expect(mocks.copyNoteLink).toHaveBeenCalledWith('n1');
		expect(toast).toHaveBeenLastCalledWith('リンクをコピーしました');
		await item(2);
		expect(mocks.reportNote).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }));
	});

	test('自分の投稿のその他には通報がない', async () => {
		mount(makeNote({ userId: 'me', user: { ...user, id: 'me' } }));
		fbtns()[3].click();
		await nextTick();
		expect([...card().querySelectorAll('.mk-menu-item span')].map(s => s.textContent)).toEqual(['ノートを開く', 'リンクをコピー']);
	});

	test('時刻を押すと、本物の画面でノートを開く', () => {
		mount(makeNote());
		main().querySelector<HTMLButtonElement>('.mk-time')!.click();
		expect(openRoute).toHaveBeenCalledWith('/notes/n1');
	});
});

describe('閉じる', () => {
	test('× と Esc は、フォーカスを戻す閉じ方を知らせる（Esc は窓まで届けない）', () => {
		mount(makeNote());
		card().querySelector<HTMLButtonElement>('.nc-close')!.click();
		const seen = vi.fn();
		window.addEventListener('keydown', seen);
		card().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		window.removeEventListener('keydown', seen);
		expect(closes).toEqual([true, true]);
		expect(seen).not.toHaveBeenCalled();
	});

	test('閉じている間は .closing（消える動き）', async () => {
		mount(makeNote());
		state.closing = true;
		await nextTick();
		expect(card().classList.contains('closing')).toBe(true);
	});

	test('from を渡すと、その点から広がって開く（モックの place の from。カプセルから）', () => {
		state.from = { x: 100, y: 700 };
		mount(makeNote());
		const c = card();
		expect(c.style.getPropertyValue('--from-x')).toBe(`${Math.round(100 - (parseFloat(c.style.left) + c.offsetWidth / 2))}px`);
		expect(c.style.getPropertyValue('--from-y')).toBe(`${Math.round(700 - (parseFloat(c.style.top) + c.offsetHeight / 2))}px`);
		expect(c.style.getPropertyValue('--from-x')).not.toBe('0px');
	});

	test('開いたら、カードの真ん中より少し上に置き、下から広がる（--from-y: 24px）', () => {
		mount(makeNote());
		expect(card().style.left).toMatch(/^\d+px$/);
		expect(card().style.top).toMatch(/^\d+px$/);
		expect(card().style.getPropertyValue('--from-x')).toBe('0px');
		expect(card().style.getPropertyValue('--from-y')).toBe('24px');
	});
});

describe('本文・注意書き・名前は本物の MFM（Mfm）で描く', () => {
	const remote = { ...user, host: 'remote.example', name: 'Alice :wave:', emojis: { wave: 'https://remote.example/wave.png' } } as unknown as Misskey.entities.UserLite;

	test('本文のカスタム絵文字は絵にし、**太字** は記号を出さずに太字にする', () => {
		mount(makeNote({ user: remote, text: 'こんばんは **焚き火** :blobcat:', emojis: { blobcat: 'https://remote.example/blobcat.png' } }));
		const text = main().querySelector<HTMLElement>(':scope > .mk-body > .mk-text')!;
		expect(text.textContent).not.toContain('**');
		expect(text.textContent).not.toContain(':blobcat:');
		expect(text.querySelector('b')!.textContent).toBe('焚き火');
		expect(text.querySelector('img')!.getAttribute('src')).toBe('https://remote.example/blobcat.png');
	});

	test('注意書きも MFM（絵文字は絵）', () => {
		mount(makeNote({ user: remote, cw: ':blobcat: ねたばれ', text: '中身', emojis: { blobcat: 'https://remote.example/blobcat.png' } }));
		const cw = main().querySelector<HTMLElement>('.mk-cw > .mk-cw-text')!;
		expect(cw.textContent!.trim()).toBe('ねたばれ');
		expect(cw.querySelector('img')!.getAttribute('src')).toBe('https://remote.example/blobcat.png');
	});

	test('名前の絵文字は絵にする（本物の MkUserName と同じく plain の Mfm と、その人の emojis）', () => {
		mount(makeNote({ user: remote }));
		const name = main().querySelector<HTMLElement>(':scope > .mk-header > .mk-name')!;
		expect(name.textContent!.trim()).toBe('Alice');
		expect(name.querySelector('img')!.getAttribute('src')).toBe('https://remote.example/wave.png');
	});
});
