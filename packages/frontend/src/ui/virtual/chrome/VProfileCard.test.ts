/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// プロフィールのカード（VProfileCard。モック ui/note-card.js の openProfileCard と、その CSS の .note-card・.nc-*）。
// フォローリクエストなら許可・拒否、まだフォローしていなければフォロー、いつも「プロフィールを開く」。API は data/cards.ts（ここでは偽物）。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { V_ACTIONS, createVActions, registerActions } from '../inject.js';
import VProfileCard from './VProfileCard.vue';
import type * as Misskey from 'cherrypick-js';
import type { App } from 'vue';

const mocks = vi.hoisted(() => ({
	faces: [] as Array<{ id: string; size: number }>,
	followUser: vi.fn(async () => {}),
	acceptFollowRequest: vi.fn(async () => {}),
	rejectFollowRequest: vi.fn(async () => {}),
	showError: vi.fn(),
	loadAvatar: vi.fn(async () => null),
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
	followUser: mocks.followUser,
	acceptFollowRequest: mocks.acceptFollowRequest,
	rejectFollowRequest: mocks.rejectFollowRequest,
	showError: mocks.showError,
	userPath: (u: { username: string; host: string | null }) => `/@${u.username}${u.host ? `@${u.host}` : ''}`,
}));
vi.mock('@/preferences.js', () => ({ prefer: { s: { nicknameEnabled: false }, r: { nicknameMap: { value: {} } } } }));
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

type User = Misskey.entities.UserDetailed;
const makeUser = (o: Partial<Record<string, unknown>> = {}): User => ({
	id: 'u1', username: 'alice', host: null, name: 'Alice', avatarUrl: null, description: '海と焚き火と、夜の散歩が好きです。',
	isFollowing: false, isFollowed: false, hasPendingFollowRequestFromYou: false, hasPendingFollowRequestToYou: false, isLocked: false, ...o,
}) as unknown as User;

const toast = vi.fn();
const openRoute = vi.fn();
const closes: boolean[] = [];
let app: App | undefined;
let host: HTMLElement;

function mount(user: User) {
	host = window.document.createElement('div');
	window.document.body.append(host);
	const actions = createVActions({ goToPage: () => true });
	registerActions(actions, { toast, openRoute });
	app = createApp({ render: () => h(VProfileCard, { user, closing: false, onClose: (restore: boolean) => closes.push(restore) }) });
	app.provide(V_ACTIONS, actions);
	app.mount(host);
}

const card = () => host.querySelector<HTMLElement>(':scope > .note-card')!;
const acts = () => [...card().querySelectorAll<HTMLButtonElement>(':scope > .nc-acts > button')];
const actLabels = () => acts().map(b => `${b.textContent}${b.classList.contains('send-btn') ? '*' : ''}`);
const flush = async () => { for (let i = 0; i < 4; i++) await nextTick(); };

beforeEach(() => {
	mocks.faces.length = 0;
	closes.length = 0;
	mocks.me = { id: 'me', policies: {} };
	for (const m of [toast, openRoute, mocks.followUser, mocks.acceptFollowRequest, mocks.rejectFollowRequest, mocks.showError, mocks.loadAvatar]) m.mockClear();
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
});

describe('並びとクラス名（モックの openProfileCard）', () => {
	test('ガラスの板に ×・顔と名前・自己紹介・ボタンの並び', async () => {
		mount(makeUser({ isFollowed: true }));
		await flush();
		const c = card();
		expect([...c.classList]).toEqual(expect.arrayContaining(['note-card', 'glass', 'profile']));
		expect(c.getAttribute('role')).toBe('dialog');
		expect(c.getAttribute('aria-label')).toBe('Alice のプロフィール');
		expect(c.tabIndex).toBe(-1);
		expect([...c.children].map(e => `${e.tagName}.${[...e.classList].filter(n => !n.startsWith('_')).join('.')}`)).toEqual([
			'BUTTON.glass-btn.icon-btn.small.nc-close',
			'DIV.nc-head',
			'DIV.nc-text',
			'DIV.nc-acts.text',
		]);
		expect(c.querySelector('.nc-close')!.getAttribute('aria-label')).toBe('閉じる');
		const head = c.querySelector(':scope > .nc-head')!;
		expect(head.children[0].tagName).toBe('CANVAS');
		expect(head.querySelector(':scope > div > .nc-name')!.textContent).toBe('Alice');
		expect(head.querySelector(':scope > div > .nc-handle')!.textContent).toBe('@alice');
		expect(c.querySelector('.nc-text')!.textContent).toBe('海と焚き火と、夜の散歩が好きです。');
		expect(mocks.faces).toContainEqual({ id: 'u1', size: 80 });
		for (const b of acts()) {
			expect(b.type).toBe('button');
			expect(b.classList.contains('glass-btn')).toBe(true);
		}
	});

	test('自己紹介がなければ .nc-text は出さない', () => {
		mount(makeUser({ description: null }));
		expect(card().querySelector('.nc-text')).toBeNull();
	});
});

describe('ボタン', () => {
	test('プロフィールのカードのフォローリクエストに、許可と拒否が出る', () => {
		mount(makeUser({ hasPendingFollowRequestToYou: true }));
		expect(actLabels()).toEqual(['許可*', '拒否', 'プロフィールを開く']);
	});

	test('許可：following/requests/accept を呼んで閉じ、「… さんのフォローを許可しました」', async () => {
		mount(makeUser({ hasPendingFollowRequestToYou: true }));
		acts()[0].click();
		expect(closes).toEqual([false]);
		await flush();
		expect(mocks.acceptFollowRequest).toHaveBeenCalledWith('u1');
		expect(toast).toHaveBeenLastCalledWith('Alice さんのフォローを許可しました');
	});

	test('拒否：following/requests/reject を呼んで閉じ、「… さんのフォローを拒否しました」', async () => {
		mount(makeUser({ hasPendingFollowRequestToYou: true }));
		acts()[1].click();
		await flush();
		expect(mocks.rejectFollowRequest).toHaveBeenCalledWith('u1');
		expect(toast).toHaveBeenLastCalledWith('Alice さんのフォローを拒否しました');
		expect(closes).toEqual([false]);
	});

	test('フォローされていて、まだフォローしていない：「フォローし返す」', async () => {
		mount(makeUser({ isFollowed: true }));
		expect(actLabels()).toEqual(['フォローし返す*', 'プロフィールを開く']);
		acts()[0].click();
		await flush();
		expect(mocks.followUser).toHaveBeenCalledWith('u1');
		expect(toast).toHaveBeenLastCalledWith('Alice さんをフォローしました');
	});

	test('どちらもフォローしていない：「フォローする」。鍵のかかった人にはリクエストを送った知らせ', async () => {
		mount(makeUser({ isLocked: true }));
		expect(actLabels()).toEqual(['フォローする*', 'プロフィールを開く']);
		acts()[0].click();
		await flush();
		expect(toast).toHaveBeenLastCalledWith('Alice さんにフォローリクエストを送りました');
	});

	test('もうフォローしている・リクエストを送ってある・自分なら、プロフィールを開くだけ', () => {
		for (const u of [makeUser({ isFollowing: true }), makeUser({ hasPendingFollowRequestFromYou: true }), makeUser({ id: 'me' })]) {
			mount(u);
			expect(actLabels()).toEqual(['プロフィールを開く']);
			app!.unmount();
			app = undefined;
			host.remove();
		}
		mount(makeUser());
	});

	test('プロフィールを開く：本物の画面（/@ユーザー名）を開いて閉じる', () => {
		mount(makeUser({ host: 'remote.example' }));
		acts().at(-1)!.click();
		expect(openRoute).toHaveBeenCalledWith('/@alice@remote.example');
		expect(closes).toEqual([false]);
	});

	test('API が断ったら知らせず、本物と同じく出す', async () => {
		mount(makeUser({ hasPendingFollowRequestToYou: true }));
		const err = new Error('nope');
		mocks.acceptFollowRequest.mockRejectedValueOnce(err);
		acts()[0].click();
		await flush();
		expect(mocks.showError).toHaveBeenCalledWith(err);
		expect(toast).not.toHaveBeenCalled();
	});

	test('× と Esc は、フォーカスを戻す閉じ方を知らせる', () => {
		mount(makeUser());
		card().querySelector<HTMLButtonElement>('.nc-close')!.click();
		card().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		expect(closes).toEqual([true, true]);
	});
});

describe('自己紹介と名前は本物の MFM（Mfm）で描く', () => {
	test('自己紹介の **太字** とカスタム絵文字、名前の絵文字', () => {
		mount(makeUser({ host: 'remote.example', name: 'Alice :wave:', emojis: { wave: 'https://remote.example/wave.png' }, description: '**海** と :wave:' }));
		const text = card().querySelector<HTMLElement>(':scope > .nc-text')!;
		expect(text.textContent).not.toContain('**');
		expect(text.textContent).not.toContain(':wave:');
		expect(text.querySelector('b')!.textContent).toBe('海');
		expect(text.querySelector('img')!.getAttribute('src')).toBe('https://remote.example/wave.png');
		const name = card().querySelector<HTMLElement>('.nc-head .nc-name')!;
		expect(name.textContent!.trim()).toBe('Alice');
		expect(name.querySelector('img')!.getAttribute('src')).toBe('https://remote.example/wave.png');
		// 読み上げの名前は字のまま
		expect(card().getAttribute('aria-label')).toBe('Alice :wave: のプロフィール');
	});
});
