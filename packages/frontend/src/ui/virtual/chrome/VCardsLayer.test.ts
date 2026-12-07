/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// カードの層（VCardsLayer。モック index.html の #cards の層と、ui/note-card.js の closeCurrent・show・closeNoteCard）。
// VActions.openNote・openProfile の中身を入れ、投稿のカードとプロフィールのカードを 1 枚ずつ出す。
// ×・外を押す・Esc で閉じ、× と Esc は開く前の所へフォーカスを戻す（仕様 7.11）。
// 人の小さなカード（ui/people.js の openCard・closeCard）も、この層に 1 枚だけ出す（openPerson。景色の椅子と左上の一覧の行から）。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_ACTIONS, V_WORLD, createVActions, registerActions } from '../inject.js';
import { escStack, listenEsc } from '../esc.js';
import { personLook } from '../person-look.js';
import VCardsLayer from './VCardsLayer.vue';
import type * as Misskey from 'cherrypick-js';
import type { App } from 'vue';
import type { VActions } from '../inject.js';
import type { VEmitter, VPerson, VWorldEvents } from '../world-types.js';

const mocks = vi.hoisted(() => ({
	fetchNote: vi.fn(),
	fetchUser: vi.fn(),
	setMuted: vi.fn(async () => {}),
	reportUser: vi.fn(async () => {}),
	showError: vi.fn(),
	muted: new Set<string>(),
	// 本物の Mfm が読み込む check-permissions は、読み込んだときに $i.policies を見る
	me: { id: 'me', policies: {} } as { id: string; policies?: object } | null,
}));

vi.mock('../scene/presence.js', () => ({ drawAvatar: (_p: unknown, _size: number, canvas: HTMLCanvasElement) => canvas }));
vi.mock('../data/avatar.js', () => ({ loadAvatarImage: async () => null }));
vi.mock('../data/cards.js', () => ({
	fetchNote: mocks.fetchNote,
	fetchUser: mocks.fetchUser,
	setReaction: vi.fn(),
	showReactionPicker: vi.fn(),
	openRenoteMenu: vi.fn(),
	reportNote: vi.fn(),
	copyNoteLink: vi.fn(),
	followUser: vi.fn(),
	acceptFollowRequest: vi.fn(),
	rejectFollowRequest: vi.fn(),
	setMuted: mocks.setMuted,
	reportUser: mocks.reportUser,
	showError: mocks.showError,
	notePath: (id: string) => `/notes/${id}`,
	userPath: (u: { username: string }) => `/@${u.username}`,
}));
vi.mock('@/preferences.js', () => ({ prefer: { s: { nsfw: 'respect', nicknameEnabled: false }, r: { nicknameMap: { value: {} } } } }));
vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
vi.mock('@/utility/muted-users.js', () => ({ isMutedUser: (id: string) => mocks.muted.has(id) }));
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
vi.mock('@/components/global/MkCustomEmoji.vue', mfmLeaf);

type Note = Misskey.entities.Note;
const userOf = (id: string, name: string) => ({ id, username: id, host: null, name, avatarUrl: null }) as unknown as Misskey.entities.UserLite;
const makeNote = (id: string, o: Partial<Note> = {}): Note => ({
	id, createdAt: new Date().toISOString(), userId: 'u1', user: userOf('u1', 'Alice'), text: `text of ${id}`, cw: null, visibility: 'public', localOnly: false,
	reactions: {}, reactionEmojis: {}, myReaction: null, repliesCount: 0, renoteCount: 0, files: [], fileIds: [], renote: null, poll: null, ...o,
}) as unknown as Note;
const makeUser = (id: string, name: string) => ({ ...userOf(id, name), description: null, isFollowing: false, isFollowed: false, hasPendingFollowRequestFromYou: false, hasPendingFollowRequestToYou: false, isLocked: false }) as unknown as Misskey.entities.UserDetailed;

/** 返事を手で返せる約束 */
function deferred<T>() {
	let resolve!: (v: T) => void;
	let reject!: (err: unknown) => void;
	const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
	return { promise, resolve, reject };
}

const toast = vi.fn();
let actions: VActions;
let world: { events: VEmitter<VWorldEvents> };
let app: App | undefined;
let host: HTMLElement;
let outside: HTMLElement;
let opener: HTMLButtonElement;
let unlistenEsc: () => void;
const layerRef = ref<InstanceType<typeof VCardsLayer> | null>(null);

function mount() {
	// UI V の根（層の親。モックの body の代わり）
	host = window.document.createElement('div');
	window.document.body.append(host);
	// UI V の外（本物の画面のポップアップの層の代わり）
	outside = window.document.createElement('div');
	window.document.body.append(outside);
	world = { events: createEmitter<VWorldEvents>() };
	actions = createVActions({ goToPage: () => true });
	registerActions(actions, { toast });
	app = createApp({ render: () => h(VCardsLayer, { ref: layerRef }) });
	app.provide(V_ACTIONS, actions);
	app.provide(V_WORLD, world as never);
	app.mount(host);
	// 開く前にフォーカスのある所（UI V の中のボタン。層の前に置く）
	opener = window.document.createElement('button');
	host.prepend(opener);
}

const layer = () => host.querySelector<HTMLElement>('#v-cards')!;
const cards = () => [...layer().querySelectorAll<HTMLElement>(':scope > .note-card')];
const openCard = () => layer().querySelector<HTMLElement>(':scope > .note-card:not(.closing)');
const flush = async () => { for (let i = 0; i < 6; i++) await nextTick(); };
const pointerDown = (target: Element) => target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));

beforeEach(() => {
	vi.useFakeTimers();
	mocks.me = { id: 'me', policies: {} };
	mocks.fetchNote.mockReset();
	mocks.fetchUser.mockReset();
	mocks.setMuted.mockReset().mockResolvedValue(undefined);
	mocks.reportUser.mockReset().mockResolvedValue(undefined);
	mocks.showError.mockReset();
	mocks.muted.clear();
	toast.mockClear();
	unlistenEsc = listenEsc(window);
	mount();
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	outside.remove();
	unlistenEsc();
	vi.useRealTimers();
});

describe('#v-cards の層', () => {
	test('景色の上の層（モックの #cards。押せるのは中のカードだけ）', () => {
		expect(layer()).not.toBeNull();
		expect(layer().classList.contains('layer')).toBe(true);
		expect(cards()).toEqual([]);
	});

	test('重なりは z 22（モック 208 行の #cards。まわりの #v-chrome の 20 より手前、知らせの 30 より奥）', () => {
		const source = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VCardsLayer.vue'), 'utf8');
		expect(source).toMatch(/\.layer \{ position: fixed; inset: 0; pointer-events: none; z-index: 22; \}/);
	});
});

describe('投稿のカード（VActions.openNote）', () => {
	test('id なら notes/show で読んでから開き、カードにフォーカスを移す', async () => {
		mocks.fetchNote.mockResolvedValueOnce(makeNote('n1'));
		actions.openNote('n1');
		expect(mocks.fetchNote).toHaveBeenCalledWith('n1');
		await flush();
		expect(cards()).toHaveLength(1);
		expect(openCard()!.classList.contains('mk')).toBe(true);
		expect(openCard()!.querySelector('.mk-text')!.textContent).toBe('text of n1');
		expect(window.document.activeElement).toBe(openCard());
	});

	test('openNote(id, { from }) は、カードをその点から広げる（カプセルから）。渡さなければ下から', async () => {
		mocks.fetchNote.mockResolvedValueOnce(makeNote('n1'));
		actions.openNote('n1', { from: { x: 100, y: 700 } });
		await flush();
		const c = openCard()!;
		expect(c.style.getPropertyValue('--from-x')).toBe(`${Math.round(100 - (parseFloat(c.style.left) + c.offsetWidth / 2))}px`);
		expect(c.style.getPropertyValue('--from-y')).toBe(`${Math.round(700 - (parseFloat(c.style.top) + c.offsetHeight / 2))}px`);
		actions.openNote(makeNote('n2'), { from: { x: 30, y: 40 } });
		await flush();
		expect(openCard()!.style.getPropertyValue('--from-x')).toBe(`${Math.round(30 - (parseFloat(openCard()!.style.left) + openCard()!.offsetWidth / 2))}px`);
		actions.openNote(makeNote('n3'));
		await flush();
		expect(openCard()!.style.getPropertyValue('--from-x')).toBe('0px');
		expect(openCard()!.style.getPropertyValue('--from-y')).toBe('24px');
	});

	test('投稿そのものなら読まずに開く。リノートだけの投稿は、リノートした投稿を出す', async () => {
		actions.openNote(makeNote('r1', { text: null, renoteId: 'orig', renote: makeNote('orig') }));
		await flush();
		expect(mocks.fetchNote).not.toHaveBeenCalled();
		expect(openCard()!.querySelector('.mk-text')!.textContent).toBe('text of orig');
	});

	test('× で閉じると消える動き（.closing）に入って 260ms で外れ、開く前の所へフォーカスが戻る', async () => {
		opener.focus();
		actions.openNote(makeNote('n1'));
		await flush();
		expect(window.document.activeElement).toBe(openCard());
		openCard()!.querySelector<HTMLButtonElement>('.nc-close')!.click();
		await flush();
		expect(cards()).toHaveLength(1);
		expect(cards()[0].classList.contains('closing')).toBe(true);
		expect(window.document.activeElement).toBe(opener);
		vi.advanceTimersByTime(259);
		await flush();
		expect(cards()).toHaveLength(1);
		vi.advanceTimersByTime(1);
		await flush();
		expect(cards()).toHaveLength(0);
	});

	test('外を押すと閉じる（フォーカスは押した先に任せる）。カードの中を押しても閉じない', async () => {
		opener.focus();
		actions.openNote(makeNote('n1'));
		await flush();
		pointerDown(openCard()!.querySelector('.mk-text')!);
		await flush();
		expect(openCard()).not.toBeNull();
		pointerDown(opener);
		await flush();
		expect(openCard()).toBeNull();
		expect(window.document.activeElement).not.toBe(opener);
	});

	test('本物の画面のポップアップ（UI V の外。リアクションの選び板・リノートのメニュー・通報）を押しても閉じない', async () => {
		actions.openNote(makeNote('n1'));
		await flush();
		pointerDown(outside);
		await flush();
		expect(openCard()).not.toBeNull();
	});

	test('Esc：カードの中なら閉じて開く前の所へ戻す', async () => {
		opener.focus();
		actions.openNote(makeNote('n1'));
		await flush();
		openCard()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await flush();
		expect(openCard()).toBeNull();
		expect(window.document.activeElement).toBe(opener);
		expect(escStack.size).toBe(0);
	});

	test('Esc：フォーカスがカードの外（本文など）にあっても、窓の Esc で閉じる', async () => {
		opener.focus();
		actions.openNote(makeNote('n1'));
		await flush();
		(window.document.activeElement as HTMLElement).blur();
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await flush();
		expect(openCard()).toBeNull();
		expect(window.document.activeElement).toBe(opener);
	});

	test('別の投稿を開くと、前のカードは消える動きに入り、新しいカードが開く（開く前の所は最初のまま）', async () => {
		opener.focus();
		actions.openNote(makeNote('n1'));
		await flush();
		actions.openNote(makeNote('n2'));
		await flush();
		expect(cards()).toHaveLength(2);
		expect(cards()[0].classList.contains('closing')).toBe(true);
		expect(openCard()!.querySelector('.mk-text')!.textContent).toBe('text of n2');
		openCard()!.querySelector<HTMLButtonElement>('.nc-close')!.click();
		await flush();
		expect(window.document.activeElement).toBe(opener);
	});

	test('ページを移った・扉が閉まり始めたら閉じる（モックの closePopups）', async () => {
		actions.openNote(makeNote('n1'));
		await flush();
		world.events.emit('pageLeave', { uid: 'p' });
		await flush();
		expect(openCard()).toBeNull();
		actions.openNote(makeNote('n2'));
		await flush();
		world.events.emit('rideStarted', { to: 2, boot: false });
		await flush();
		expect(openCard()).toBeNull();
	});

	test('読んでいる間に別の投稿を開いたら、遅れて届いた前の投稿は出さない。閉じたあとに届いたものも出さない', async () => {
		const a = deferred<Note>();
		mocks.fetchNote.mockReturnValueOnce(a.promise).mockResolvedValueOnce(makeNote('b'));
		actions.openNote('a');
		actions.openNote('b');
		await flush();
		a.resolve(makeNote('a'));
		await flush();
		expect(cards()).toHaveLength(1);
		expect(openCard()!.querySelector('.mk-text')!.textContent).toBe('text of b');

		const c = deferred<Note>();
		mocks.fetchNote.mockReturnValueOnce(c.promise);
		actions.openNote('c');
		world.events.emit('pageLeave', { uid: 'p' });
		c.resolve(makeNote('c'));
		await flush();
		expect(openCard()).toBeNull();
	});

	test('読めなければ「投稿を読み込めませんでした」', async () => {
		mocks.fetchNote.mockRejectedValueOnce(new Error('gone'));
		actions.openNote('n1');
		await flush();
		expect(cards()).toHaveLength(0);
		expect(toast).toHaveBeenCalledWith('投稿を読み込めませんでした');
	});
});

describe('プロフィールのカード（VActions.openProfile）', () => {
	test('users/show で読んでから開く。投稿のカードと同じ 1 枚の場所（開くと投稿のカードは閉じる）', async () => {
		actions.openNote(makeNote('n1'));
		await flush();
		mocks.fetchUser.mockResolvedValueOnce(makeUser('u2', 'Bob'));
		actions.openProfile('u2');
		await flush();
		expect(mocks.fetchUser).toHaveBeenCalledWith('u2');
		expect(openCard()!.classList.contains('profile')).toBe(true);
		expect(openCard()!.getAttribute('aria-label')).toBe('Bob のプロフィール');
		expect(cards().filter(c => !c.classList.contains('closing'))).toHaveLength(1);
	});

	test('読めなければ「プロフィールを読み込めませんでした」', async () => {
		mocks.fetchUser.mockRejectedValueOnce(new Error('gone'));
		actions.openProfile('u2');
		await flush();
		expect(cards()).toHaveLength(0);
		expect(toast).toHaveBeenCalledWith('プロフィールを読み込めませんでした');
	});

	test('外したら、openNote・openProfile の中身も外す', async () => {
		app!.unmount();
		app = undefined;
		actions.openNote('n9');
		actions.openProfile('u9');
		expect(mocks.fetchNote).not.toHaveBeenCalled();
		expect(mocks.fetchUser).not.toHaveBeenCalled();
	});
});

describe('人の小さなカード（openPerson。景色の椅子・左上の一覧の行から）', () => {
	const bob: VPerson = { id: 'u2', name: 'Bob', handle: '@bob', avatarUrl: null, muted: false, ...personLook('u2') };
	const personCard = () => layer().querySelector<HTMLElement>(':scope > .person-card');
	const act = (label: string) => personCard()!.querySelector<HTMLButtonElement>(`.acts > button[aria-label="${label}"]`)!;

	test('点の上に開いてはじめの操作にフォーカスを移し、カードの中の Esc で閉じて開く前の所へ戻す', async () => {
		opener.focus();
		layerRef.value!.openPerson(bob, 300, 500);
		await flush();
		expect(personCard()).not.toBeNull();
		expect(personCard()!.getAttribute('aria-label')).toBe('Bob のカード');
		expect(personCard()!.style.top).toBe(`${Math.min(window.innerHeight - 260, Math.max(16, 250))}px`);
		expect(window.document.activeElement).toBe(act('プロフィール'));
		window.document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await flush();
		expect(personCard()).toBeNull();
		expect(window.document.activeElement).toBe(opener);
		expect(escStack.size).toBe(0);
	});

	test('フォーカスがカードの外にあっても、窓の Esc で閉じる', async () => {
		opener.focus();
		layerRef.value!.openPerson(bob, 300, 500);
		await flush();
		(window.document.activeElement as HTMLElement).blur();
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await flush();
		expect(personCard()).toBeNull();
		expect(window.document.activeElement).toBe(opener);
	});

	test('外を押すと閉じる（カードの中・UI V の外は閉じない）。ページを移っても閉じる', async () => {
		layerRef.value!.openPerson(bob, 300, 500);
		await flush();
		pointerDown(personCard()!.querySelector('.name')!);
		pointerDown(outside);
		await flush();
		expect(personCard()).not.toBeNull();
		pointerDown(opener);
		await flush();
		expect(personCard()).toBeNull();
		layerRef.value!.openPerson(bob, 300, 500);
		await flush();
		world.events.emit('pageLeave', { uid: 'p' });
		await flush();
		expect(personCard()).toBeNull();
	});

	test('別の人を開くと入れ替わる（1 枚だけ）', async () => {
		layerRef.value!.openPerson(bob, 300, 500);
		await flush();
		layerRef.value!.openPerson({ ...bob, id: 'u3', name: 'Cat' }, 100, 200, { below: true });
		await flush();
		expect(layer().querySelectorAll(':scope > .person-card')).toHaveLength(1);
		expect(personCard()!.getAttribute('aria-label')).toBe('Cat のカード');
		expect(personCard()!.style.top).toBe('208px');
	});

	test('プロフィール：人のカードを閉じ、users/show で読んでプロフィールのカードを開く。× で閉じると人のカードを開く前の所へ戻る', async () => {
		mocks.fetchUser.mockResolvedValueOnce(makeUser('u2', 'Bob'));
		opener.focus();
		layerRef.value!.openPerson(bob, 300, 500);
		await flush();
		act('プロフィール').click();
		await flush();
		expect(personCard()).toBeNull();
		expect(mocks.fetchUser).toHaveBeenCalledWith('u2');
		expect(openCard()!.getAttribute('aria-label')).toBe('Bob のプロフィール');
		openCard()!.querySelector<HTMLButtonElement>('.nc-close')!.click();
		await flush();
		expect(window.document.activeElement).toBe(opener);
	});

	test('ミュート：mute/create（setMuted）を呼んで閉じ、「… さんをミュートしました」。ミュートしている人は解除', async () => {
		layerRef.value!.openPerson(bob, 300, 500);
		await flush();
		act('ミュート').click();
		await flush();
		expect(personCard()).toBeNull();
		expect(mocks.setMuted).toHaveBeenCalledWith('u2', true);
		expect(toast).toHaveBeenLastCalledWith('Bob さんをミュートしました');

		mocks.muted.add('u2');
		layerRef.value!.openPerson(bob, 300, 500);
		await flush();
		act('ミュートを解除').click();
		await flush();
		expect(mocks.setMuted).toHaveBeenLastCalledWith('u2', false);
		expect(toast).toHaveBeenLastCalledWith('Bob さんのミュートを解除しました');
	});

	test('ミュートが断られたら知らせず、本物と同じくダイアログで出す', async () => {
		const err = new Error('nope');
		mocks.setMuted.mockRejectedValueOnce(err);
		layerRef.value!.openPerson(bob, 300, 500);
		await flush();
		act('ミュート').click();
		await flush();
		expect(mocks.showError).toHaveBeenCalledWith(err);
		expect(toast).not.toHaveBeenCalled();
	});

	test('通報：閉じて本物の通報のダイアログ（reportUser）', async () => {
		layerRef.value!.openPerson(bob, 300, 500);
		await flush();
		act('通報').click();
		await flush();
		expect(personCard()).toBeNull();
		expect(mocks.reportUser).toHaveBeenCalledWith('u2');
	});

	test('自分のカードはプロフィールだけ', async () => {
		layerRef.value!.openPerson(bob, 300, 500, { isMe: true });
		await flush();
		expect([...personCard()!.querySelectorAll('.acts > button')].map(b => b.getAttribute('aria-label'))).toEqual(['プロフィール']);
	});
});
