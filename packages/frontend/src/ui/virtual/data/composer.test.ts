/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 投稿欄のつなぎ（data/composer.ts。モック main.js 954〜970 行の postNote・openPost）。
// openComposer は焚き火のページでは下の入力バーを広げ、ほかのページでは手前に浮かぶ投稿欄を開く（Task 23b）。
// 送ったあとは返信でなく 1F なら自分のカプセルを上げて知らせる。浮かぶ投稿欄を閉じたら、入力バーに本物の下書きを読み直させる。
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ref } from 'vue';
import { createEmitter } from '../world-events.js';
import { createVActions, registerActions } from '../inject.js';
import { useComposer } from './composer.js';
import { createCapsuleNotes } from './capsule-notes.js';
import type * as Misskey from 'cherrypick-js';
import type { VActions } from '../inject.js';
import type { VCapsuleNotes } from './capsule-notes.js';
import type { VEmitter, VFloor, VFrame, VWorldEvents } from '../world-types.js';

type Note = Misskey.entities.Note;
const user = (name: string | null, username = 'alice') => ({ id: 'u1', username, host: null, name, avatarUrl: null }) as unknown as Misskey.entities.UserLite;
const makeNote = (id: string, o: Partial<Note> = {}): Note => ({
	id, createdAt: new Date().toISOString(), userId: 'me', user: user('わたし', 'me'), text: `text of ${id}`, cw: null, visibility: 'public', localOnly: false,
	replyId: null, renoteId: null, reply: null, renote: null, files: [], fileIds: [], reactions: {}, ...o,
}) as unknown as Note;
const frameOf = (onFire: number, dim = 0): VFrame => ({ dt: 16, floor: 1, onFire, dim, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });

let world: { events: VEmitter<VWorldEvents>; emitCapsule: ReturnType<typeof vi.fn> };
let actions: VActions;
const toast = vi.fn();
const openNote = vi.fn();
const reloadDraft = vi.fn();
const openFloating = vi.fn();
const busyOn = vi.fn((_t: { reply?: Note | null; renote?: Note | null }) => false);
const holds = vi.fn((_t: { reply?: Note | null; renote?: Note | null }) => false);
const floor = ref<VFloor>(1);
let bar: { openNote: typeof openNote; reloadDraft: typeof reloadDraft; busyOn: typeof busyOn } | null;
let floating: { open: typeof openFloating; holds: typeof holds } | null;
let composer: ReturnType<typeof useComposer>;
let notes: VCapsuleNotes;

beforeEach(() => {
	world = { events: createEmitter<VWorldEvents>(), emitCapsule: vi.fn() };
	actions = createVActions({ goToPage: () => true });
	toast.mockReset();
	openNote.mockReset();
	reloadDraft.mockReset();
	openFloating.mockReset();
	busyOn.mockReset().mockReturnValue(false);
	holds.mockReset().mockReturnValue(false);
	registerActions(actions, { toast });
	floor.value = 1;
	bar = { openNote, reloadDraft, busyOn };
	floating = { open: openFloating, holds };
	notes = createCapsuleNotes();
	composer = useComposer({ world: world as never, actions, floor, meId: 'me', inputBar: () => bar, floatingForm: () => floating, capsuleNotes: notes });
});

describe('openComposer（焚き火のページとほかのページの振り分け）', () => {
	test('焚き火のページ（いる度合いが半分より上）では、下の入力バーを広げる。返信・引用の相手も渡す', () => {
		const r = makeNote('r1');
		actions.openComposer({ reply: r });
		expect(openNote).toHaveBeenLastCalledWith({ reply: r, renote: null });
		const q = makeNote('q1');
		actions.openComposer({ renote: q });
		expect(openNote).toHaveBeenLastCalledWith({ reply: null, renote: q });
		actions.openComposer();
		expect(openNote).toHaveBeenLastCalledWith({ reply: null, renote: null });
		expect(openNote).toHaveBeenCalledTimes(3);
		expect(openFloating).not.toHaveBeenCalled();
	});

	test('ほかのページ（0.5 以下）では手前に浮かぶ投稿欄を開く。返信・引用の相手も渡す。景色のコマの onFire で決める', () => {
		world.events.emit('frame', frameOf(0.5));
		const r = makeNote('r1');
		actions.openComposer({ reply: r });
		expect(openFloating).toHaveBeenLastCalledWith({ reply: r, renote: null });
		const q = makeNote('q1');
		actions.openComposer({ renote: q });
		expect(openFloating).toHaveBeenLastCalledWith({ reply: null, renote: q });
		actions.openComposer();
		expect(openFloating).toHaveBeenLastCalledWith({ reply: null, renote: null });
		expect(openNote).not.toHaveBeenCalled();
		world.events.emit('frame', frameOf(0.51));
		actions.openComposer();
		expect(openNote).toHaveBeenCalledOnce();
		expect(openFloating).toHaveBeenCalledTimes(3);
		// 薄暗さ（お知らせのダイアログ）は見ない（モックの onFireNow と同じ）
		world.events.emit('frame', frameOf(1, 0.9));
		actions.openComposer();
		expect(openNote).toHaveBeenCalledTimes(2);
		expect(openFloating).toHaveBeenCalledTimes(3);
	});

	test('入力バー・浮かぶ投稿欄がない（ログインしていない・まだ描いていない）ときは何もしない。dispose で中身を外す', () => {
		bar = null;
		floating = null;
		expect(() => actions.openComposer()).not.toThrow();
		world.events.emit('frame', frameOf(0));
		expect(() => actions.openComposer()).not.toThrow();
		bar = { openNote, reloadDraft, busyOn };
		floating = { open: openFloating, holds };
		composer.dispose();
		actions.openComposer();
		world.events.emit('frame', frameOf(1));
		actions.openComposer();
		expect(openNote).not.toHaveBeenCalled();
		expect(openFloating).not.toHaveBeenCalled();
	});
});

describe('同じ下書きを 2 つの本物の投稿欄で持つときの守り（送っている途中の字を、もう一方が戻して 2 回送れないように）', () => {
	test('ほかのページで浮かぶ投稿欄を開いたら、入力バーにも同じ相手を渡して作り直させる（浮かぶ投稿欄が出ている間、入力バーは下書きの古い写しを持たない）', () => {
		world.events.emit('frame', frameOf(0));
		const r = makeNote('r1');
		actions.openComposer({ reply: r });
		expect(openFloating).toHaveBeenCalledExactlyOnceWith({ reply: r, renote: null });
		expect(reloadDraft).toHaveBeenCalledExactlyOnceWith({ reply: r, renote: null });
		// 浮かぶ投稿欄を出してから（holds が true になってから）入力バーに知らせる
		expect(openFloating.mock.invocationCallOrder[0]).toBeLessThan(reloadDraft.mock.invocationCallOrder[0]);
		// 焚き火のページで入力バーを広げるときは知らせない
		world.events.emit('frame', frameOf(1));
		actions.openComposer();
		expect(reloadDraft).toHaveBeenCalledOnce();
	});

	test('floatingHolds は浮かぶ投稿欄の holds、barBusyOn は入力バーの busyOn をそのまま聞く。ないときは false', () => {
		const r = makeNote('r1');
		holds.mockReturnValue(true);
		busyOn.mockReturnValue(true);
		expect(composer.floatingHolds({ reply: r })).toBe(true);
		expect(holds).toHaveBeenLastCalledWith({ reply: r });
		expect(composer.barBusyOn({})).toBe(true);
		expect(busyOn).toHaveBeenLastCalledWith({});
		bar = null;
		floating = null;
		expect(composer.floatingHolds({})).toBe(false);
		expect(composer.barBusyOn({})).toBe(false);
	});
});

describe('浮かぶ投稿欄を閉じたあと（本物の下書きの読み直し）', () => {
	test('閉じた投稿欄の相手を渡して、入力バーに本物の下書きを読み直させる（同じ下書きを 2 つの本物の投稿欄が持つため）', () => {
		const r = makeNote('r1');
		composer.onFloatingClosed({ reply: r, renote: null });
		expect(reloadDraft).toHaveBeenCalledExactlyOnceWith({ reply: r, renote: null });
		bar = null;
		expect(() => composer.onFloatingClosed({ reply: null, renote: null })).not.toThrow();
	});
});

describe('送ったあと（自分のカプセルと知らせ）', () => {
	test('返信でなく 1F なら、自分の投稿を mine のカプセルにして上げ、「ノートしました」', () => {
		composer.onPosted({ note: makeNote('n1', { text: '  こんばんは  ' }), reply: null });
		expect(world.emitCapsule).toHaveBeenCalledExactlyOnceWith({ id: 'n1', text: 'こんばんは', mine: true, greeting: null });
		expect(toast).toHaveBeenCalledExactlyOnceWith('ノートしました');
	});

	test('カプセルの字は、ほかの人のカプセルと同じく注意書きがあれば注意書きだけ。挨拶も見る', () => {
		composer.onPosted({ note: makeNote('n1', { cw: 'ネタバレ', text: '犯人は' }), reply: null });
		expect(world.emitCapsule).toHaveBeenLastCalledWith({ id: 'n1', text: 'ネタバレ', mine: true, greeting: null });
		composer.onPosted({ note: makeNote('n2', { text: 'みんなおやすみ' }), reply: null });
		expect(world.emitCapsule).toHaveBeenLastCalledWith({ id: 'n2', text: 'みんなおやすみ', mine: true, greeting: 'night' });
	});

	test('見せる字がない投稿（ファイルだけ）はカプセルにしない。知らせは出す', () => {
		composer.onPosted({ note: makeNote('n1', { text: null, cw: null }), reply: null });
		expect(world.emitCapsule).not.toHaveBeenCalled();
		expect(toast).toHaveBeenCalledExactlyOnceWith('ノートしました');
	});

	test('返信はカプセルにせず、「{name} さんに返信しました」（名前がなければユーザー名）', () => {
		const reply = makeNote('r1', { user: user('Alice') });
		composer.onPosted({ note: makeNote('n1', { replyId: 'r1' }), reply });
		expect(world.emitCapsule).not.toHaveBeenCalled();
		expect(toast).toHaveBeenLastCalledWith('Alice さんに返信しました');
		composer.onPosted({ note: makeNote('n2', { replyId: 'r2' }), reply: makeNote('r2', { user: user(null, 'bob') }) });
		expect(toast).toHaveBeenLastCalledWith('bob さんに返信しました');
	});

	test('別のアカウントで送った投稿（userId が自分と違う）は自分のカプセルにしない（知らせは出す）', () => {
		composer.onPosted({ note: makeNote('n1', { userId: 'other', user: user('べつ', 'other') }), reply: null });
		expect(world.emitCapsule).not.toHaveBeenCalled();
		expect(toast).toHaveBeenCalledExactlyOnceWith('ノートしました');
	});

	test('2F の書斎ではカプセルを上げない（知らせは出す）', () => {
		floor.value = 2;
		composer.onPosted({ note: makeNote('n1'), reply: null });
		expect(world.emitCapsule).not.toHaveBeenCalled();
		expect(toast).toHaveBeenCalledExactlyOnceWith('ノートしました');
	});

	test('自分のカプセルを上げるときは、送った投稿を先にカプセルの控えに入れる（広げたカードとカードで開くが使う）', () => {
		const n = makeNote('n1');
		world.emitCapsule.mockImplementation(() => {
			expect(notes.get('n1')).toBe(n);
		});
		composer.onPosted({ note: n, reply: null });
		expect(world.emitCapsule).toHaveBeenCalledOnce();
		expect(notes.get('n1')).toBe(n);
	});

	test('カプセルにしない送り（返信・2F・別のアカウント・見せる字がない）は控えに入れない', () => {
		composer.onPosted({ note: makeNote('r', { replyId: 'x' }), reply: makeNote('x') });
		composer.onPosted({ note: makeNote('o', { userId: 'other', user: user('べつ', 'other') }), reply: null });
		composer.onPosted({ note: makeNote('e', { text: null, cw: null }), reply: null });
		floor.value = 2;
		composer.onPosted({ note: makeNote('f'), reply: null });
		expect(notes.size).toBe(0);
	});

	test('投稿がない送り（下書き・予約・外のアカウント）は本物の投稿欄が自分で知らせるので、何もしない', () => {
		composer.onPosted({ note: null, reply: null });
		composer.onPosted({ note: null, reply: makeNote('r1') });
		expect(world.emitCapsule).not.toHaveBeenCalled();
		expect(toast).not.toHaveBeenCalled();
	});
});
