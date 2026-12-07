/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 投稿のカード・プロフィールのカード・人のカードが話す本物の API と本物の画面（設計 6.6 の 2 行目・3 行目）を、偽の API と偽の os で確かめる。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h } from 'vue';
import {
	acceptFollowRequest,
	copyNoteLink,
	fetchNote,
	fetchUser,
	followUser,
	glassPopup,
	notePath,
	openRenoteMenu,
	rejectFollowRequest,
	reportNote,
	reportUser,
	setMuted,
	setReaction,
	showReactionPicker,
	userPath,
} from './cards.js';
import type * as Misskey from 'cherrypick-js';
import { misskeyApi } from '@/utility/misskey-api.js';

const mocks = vi.hoisted(() => ({
	popup: vi.fn((..._args: unknown[]) => ({ dispose: vi.fn() })),
	popupMenu: vi.fn(async (..._args: unknown[]) => {}),
	popupAsyncWithDialog: vi.fn(async (..._args: unknown[]) => ({ dispose: vi.fn() })),
	alert: vi.fn(),
	picker: vi.fn(),
	renoteMenu: vi.fn(async (..._args: unknown[]) => ({ menu: [{ text: 'renote' }] })),
	updateMuted: vi.fn(),
	prefer: { s: { defaultFollowWithReplies: true } },
}));

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/os.js', () => ({ popup: mocks.popup, popupMenu: mocks.popupMenu, popupAsyncWithDialog: mocks.popupAsyncWithDialog, alert: mocks.alert }));
vi.mock('@/utility/reaction-picker.js', () => ({ reactionPicker: { show: mocks.picker } }));
vi.mock('@/utility/get-note-menu.js', () => ({ getRenoteMenu: mocks.renoteMenu }));
vi.mock('@/utility/muted-users.js', () => ({ updateMutedUserState: mocks.updateMuted }));
vi.mock('@/preferences.js', () => ({ prefer: mocks.prefer }));
vi.mock('@/components/MkAbuseReportWindow.vue', () => ({ default: { name: 'MkAbuseReportWindowStub', render: () => null } }));
vi.mock('@@/js/config.js', async importOriginal => ({ ...await importOriginal<typeof import('@@/js/config.js')>(), url: 'https://hata.example' }));

const api = vi.mocked(misskeyApi);

const userLite = (o: Partial<Misskey.entities.UserLite> = {}) => ({ id: 'u1', username: 'alice', host: null, name: 'Alice', avatarUrl: null, ...o }) as Misskey.entities.UserLite;
const note = (o: Partial<Misskey.entities.Note> = {}) => ({ id: 'n1', user: userLite(), userId: 'u1', text: 'hello', uri: null, url: null, ...o }) as Misskey.entities.Note;

beforeEach(() => {
	api.mockReset().mockResolvedValue({} as never);
	for (const m of [mocks.popup, mocks.popupMenu, mocks.popupAsyncWithDialog, mocks.alert, mocks.picker, mocks.renoteMenu, mocks.updateMuted]) m.mockClear();
});
afterEach(() => {
	window.document.body.innerHTML = '';
});

describe('読む', () => {
	test('投稿は notes/show、人は users/show', async () => {
		api.mockResolvedValueOnce(note() as never);
		await expect(fetchNote('n1')).resolves.toMatchObject({ id: 'n1' });
		expect(api).toHaveBeenLastCalledWith('notes/show', { noteId: 'n1' });
		api.mockResolvedValueOnce({ id: 'u1' } as never);
		await expect(fetchUser('u1')).resolves.toMatchObject({ id: 'u1' });
		expect(api).toHaveBeenLastCalledWith('users/show', { userId: 'u1' });
	});

	test('道筋：投稿は /notes/id、人は /@ユーザー名（ほかのサーバーは @ホスト付き）', () => {
		expect(notePath('n1')).toBe('/notes/n1');
		expect(userPath(userLite())).toBe('/@alice');
		expect(userPath(userLite({ host: 'remote.example' }))).toBe('/@alice@remote.example');
	});
});

describe('リアクション（notes/reactions/create・delete）', () => {
	test('付ける：create だけ。サーバーが返した字を返す', async () => {
		api.mockResolvedValueOnce({ reaction: ':blob@.:' } as never);
		await expect(setReaction('n1', null, ':blob:')).resolves.toBe(':blob@.:');
		expect(api.mock.calls).toEqual([['notes/reactions/create', { noteId: 'n1', reaction: ':blob:' }]]);
	});

	test('外す：delete だけ。null を返す', async () => {
		await expect(setReaction('n1', '👍', null)).resolves.toBeNull();
		expect(api.mock.calls).toEqual([['notes/reactions/delete', { noteId: 'n1' }]]);
	});

	test('付け替える：delete してから create', async () => {
		api.mockResolvedValueOnce({} as never).mockResolvedValueOnce({ reaction: '❤️' } as never);
		await expect(setReaction('n1', '👍', '❤️')).resolves.toBe('❤️');
		expect(api.mock.calls.map(c => c[0])).toEqual(['notes/reactions/delete', 'notes/reactions/create']);
	});
});

describe('本物の選び板とメニュー', () => {
	test('リアクションの選び板は本物の reactionPicker を、ガラスの層をかける popup で開く', () => {
		const anchor = window.document.createElement('button');
		const chosen = vi.fn();
		const closed = vi.fn();
		const n = note();
		showReactionPicker(anchor, n, chosen, closed);
		expect(mocks.picker).toHaveBeenCalledTimes(1);
		const [a, target, onChosen, onClosed, launcher] = mocks.picker.mock.calls[0];
		expect(a).toBe(anchor);
		expect(target).toBe(n);
		expect(launcher).toBe(glassPopup);
		onChosen('👍');
		onClosed();
		expect(chosen).toHaveBeenCalledWith('👍');
		expect(closed).toHaveBeenCalled();
	});

	test('ガラスの層の popup：中身を v-glass-skin と暗い既定のテーマの値（--MI_THEME-*）の display: contents の入れ物で包み、props と events を渡す', async () => {
		const Inner = defineComponent({ props: { label: String }, emits: ['done'], setup(props, { emit }) { return () => h('button', { class: 'inner', onClick: () => emit('done', 'x') }, props.label); } });
		const done = vi.fn();
		glassPopup(Inner, { label: 'hi' } as never, { done } as never);
		expect(mocks.popup).toHaveBeenCalledTimes(1);
		const [wrapped, props, events] = mocks.popup.mock.calls[0] as [Parameters<typeof h>[0], Record<string, unknown>, Record<string, unknown>];
		expect(props).toEqual({ label: 'hi' });
		const host = window.document.createElement('div');
		window.document.body.append(host);
		const app = createApp({ render: () => h(wrapped as never, { ...props, onDone: events.done }) });
		app.mount(host);
		const box = host.firstElementChild as HTMLElement;
		expect(box.classList.contains('v-glass-skin')).toBe(true);
		expect(box.style.display).toBe('contents');
		expect(box.style.getPropertyValue('--MI_THEME-accent')).not.toBe('');
		const inner = box.querySelector<HTMLButtonElement>('button.inner')!;
		expect(inner.textContent).toBe('hi');
		inner.click();
		expect(done).toHaveBeenCalledWith('x');
		app.unmount();
	});

	test('リノートは本物の getRenoteMenu を、そのボタンから popupMenu で出す', async () => {
		const anchor = window.document.createElement('button');
		const n = note();
		await openRenoteMenu(n, anchor);
		expect(mocks.renoteMenu).toHaveBeenCalledTimes(1);
		const arg = mocks.renoteMenu.mock.calls[0][0] as { note: unknown; renoteButton: { value: unknown } };
		expect(arg.note).toBe(n);
		expect(arg.renoteButton.value).toBe(anchor);
		expect(mocks.popupMenu).toHaveBeenCalledWith([{ text: 'renote' }], anchor);
	});
});

describe('通報（本物の通報のダイアログ）', () => {
	test('投稿：投稿の人に、本物の getAbuseNoteMenu と同じ書き出しを添えて開く', async () => {
		await reportNote(note({ user: userLite({ host: 'remote.example' }), url: 'https://remote.example/n/9' }));
		expect(mocks.popupAsyncWithDialog).toHaveBeenCalledTimes(1);
		const [, props] = mocks.popupAsyncWithDialog.mock.calls[0] as [unknown, { user: { id: string }; initialComment: string }];
		expect(props.user.id).toBe('u1');
		expect(props.initialComment).toBe('Note: https://remote.example/n/9\nLocal Note: https://hata.example/notes/n1\nUser: @alice@remote.example\n-----\n');
	});

	test('人：users/show で読んでから、その人で開く', async () => {
		api.mockResolvedValueOnce(userLite({ id: 'u7' }) as never);
		await reportUser('u7');
		expect(api).toHaveBeenCalledWith('users/show', { userId: 'u7' });
		const [, props] = mocks.popupAsyncWithDialog.mock.calls[0] as [unknown, { user: { id: string } }];
		expect(props.user.id).toBe('u7');
	});
});

describe('フォロー・許可・拒否・ミュート', () => {
	test('フォローは following/create（返信も見るかは本物の既定）', async () => {
		await followUser('u1');
		expect(api).toHaveBeenCalledWith('following/create', { userId: 'u1', withReplies: true });
	});

	test('フォローリクエストの許可・拒否は following/requests/accept・reject', async () => {
		await acceptFollowRequest('u1');
		expect(api).toHaveBeenLastCalledWith('following/requests/accept', { userId: 'u1' });
		await rejectFollowRequest('u1');
		expect(api).toHaveBeenLastCalledWith('following/requests/reject', { userId: 'u1' });
	});

	test('ミュートは mute/create（期限なし）・mute/delete。済んだら共有のミュートの控えを直す', async () => {
		await setMuted('u1', true);
		expect(api).toHaveBeenLastCalledWith('mute/create', { userId: 'u1', expiresAt: null });
		expect(mocks.updateMuted).toHaveBeenLastCalledWith('u1', true);
		await setMuted('u1', false);
		expect(api).toHaveBeenLastCalledWith('mute/delete', { userId: 'u1' });
		expect(mocks.updateMuted).toHaveBeenLastCalledWith('u1', false);
	});

	test('ミュートに失敗したら控えは直さず、投げ直す（サーバー管理者は本物と同じ文）', async () => {
		api.mockRejectedValueOnce({ code: 'CANNOT_MUTE_ADMINISTRATOR', message: 'x' });
		await expect(setMuted('u1', true)).rejects.toThrow('サーバー管理者');
		expect(mocks.updateMuted).not.toHaveBeenCalled();
	});
});

test('リンクをコピー：本物の投稿の住所をクリップボードに書く', async () => {
	const writeText = vi.fn(async () => {});
	vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
	await copyNoteLink('n1');
	expect(writeText).toHaveBeenCalledWith('https://hata.example/notes/n1');
	vi.unstubAllGlobals();
});
