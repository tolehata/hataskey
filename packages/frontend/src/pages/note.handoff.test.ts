/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import type { entities } from 'cherrypick-js';
import NotePage from './note.vue';
import { incomingThreadKey } from '@/ui/chat/keys.js';
import { handOffNote } from '@/utility/note-handoff.js';

const mocks = vi.hoisted(() => ({
	api: vi.fn(), refreshed: vi.fn(), login: vi.fn(), created: [] as string[], plugins: [] as unknown[], autoLoadMoreReplies: false,
}));
vi.mock('@@/js/config.js', () => ({ host: 'example.test' }));
vi.mock('@/filters/date.js', () => ({ dateString: () => '' }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {}, tsx: { noteOf: () => '' } } }));
vi.mock('@/i.js', () => ({ $i: { id: 'me' } }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/plugin.js', () => ({ getPluginHandlers: () => mocks.plugins }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false, showGapBetweenNotesInTimeline: false, get autoLoadMoreReplies() { return mocks.autoLoadMoreReplies; } } } }));
vi.mock('@/server-context.js', () => ({ serverContext: null, assertServerContext: () => false }));
vi.mock('@/timelines.js', () => ({ isAvailableBasicTimeline: () => false }));
vi.mock('@/composables/use-note-capture.js', () => ({ emitRefreshedNotes: mocks.refreshed }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/utility/muted-users.js', async () => ({ mutedUsersRevision: (await import('vue')).ref(0) }));
vi.mock('@/utility/paginator.js', () => ({ Paginator: class {} }));
vi.mock('@/utility/please-login.js', () => ({ pleaseLogin: mocks.login }));
vi.mock('@/components/MkNotesTimeline.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkRemoteCaution.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkClipPreview.vue', () => ({ default: { render: () => null } }));
// 本物と同じく、作られたときの投稿だけを映す（あとの差し替えは emitRefreshedNotes で届く）
vi.mock('@/components/MkNoteDetailed.vue', () => ({ default: {
	props: ['note'],
	setup(props: { note: { id: string; text: string } }) {
		mocks.created.push(`${props.note.id}:${props.note.text}`);
		return { shown: `${props.note.id}:${props.note.text}` };
	},
	template: '<article>{{ shown }}</article>',
} }));

const note = (id: string, text: string, extra: Partial<entities.Note> = {}) => ({
	id, text, userId: 'u', user: { id: 'u', username: 'u', host: null }, visibility: 'public', createdAt: '2026-12-25T00:00:00.000Z', reactions: {}, ...extra,
}) as unknown as entities.Note;

const cleanups: (() => void)[] = [];
/** 答えを待っている notes/show。noteId ごと */
let waiting: Map<string, { resolve: (value: entities.Note) => void; reject: (error: unknown) => void }>;

beforeEach(() => {
	mocks.created.length = 0;
	mocks.plugins = [];
	mocks.autoLoadMoreReplies = false;
	mocks.refreshed.mockReset();
	mocks.login.mockReset();
	waiting = new Map();
	mocks.api.mockReset().mockImplementation((endpoint: string, params: { noteId: string }) => endpoint === 'notes/show'
		? new Promise((resolve, reject) => { waiting.set(params.noteId, { resolve, reject }); })
		: Promise.resolve([]));
});
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

function mount(noteId: string, incoming?: (value: entities.Note) => void) {
	const props = reactive({ noteId });
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(NotePage, { noteId: props.noteId }) });
	app.component('PageWithHeader', { template: '<main><slot/></main>' });
	app.component('MkLoading', { template: '<p data-loading></p>' });
	app.component('MkError', { template: '<p data-error></p>' });
	if (incoming) app.provide(incomingThreadKey as symbol, { note: incoming });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	return { target, props, text: () => target.querySelector('article')?.textContent ?? null };
}

describe('投稿の詳細に渡された控え', () => {
	test('控えを先に出し、返事が同じ公開範囲なら作り直さずに合わせる', async () => {
		handOffNote(note('a', '控え'));
		const page = mount('a');
		expect(page.text()).toBe('a:控え');
		expect(page.target.querySelector('[data-loading]')).toBeNull();
		expect(mocks.api).toHaveBeenCalledExactlyOnceWith('notes/show', { noteId: 'a' });

		const fresh = note('a', '編集した');
		waiting.get('a')!.resolve(fresh);
		await vi.waitFor(() => expect(mocks.refreshed).toHaveBeenCalledOnce());
		expect(mocks.refreshed.mock.calls[0]).toEqual([[fresh], expect.any(Number)]);
		await nextTick();
		expect(mocks.created).toEqual(['a:控え']);
	});

	test('公開範囲などが変わっていたら、返事の内容で作り直す', async () => {
		handOffNote(note('a', '控え'));
		const page = mount('a');
		waiting.get('a')!.resolve(note('a', '', { isHidden: true }));
		await vi.waitFor(() => expect(page.text()).toBe('a:'));
		expect(mocks.created).toEqual(['a:控え', 'a:']);
		expect(mocks.refreshed).not.toHaveBeenCalled();
	});

	test('返信を自動で多く読む設定では、控えの返信数が古くて足りなかったら作り直す', async () => {
		mocks.autoLoadMoreReplies = true;
		handOffNote(note('a', '控え', { repliesCount: 0 }));
		mount('a');
		waiting.get('a')!.resolve(note('a', '返事', { repliesCount: 10 }));
		await vi.waitFor(() => expect(mocks.created).toEqual(['a:控え', 'a:返事']));
	});

	test('読めなくなった投稿の控えは、見せ続けずにエラーを出す', async () => {
		handOffNote(note('a', '控え'));
		const page = mount('a');
		waiting.get('a')!.reject({ id: 'no-such-note' });
		await vi.waitFor(() => expect(page.target.querySelector('[data-error]')).not.toBeNull());
		await vi.waitFor(() => expect(page.text()).toBeNull());
	});

	test('控えが無ければ、今までどおり返事を待って出す', async () => {
		handOffNote(note('b', '別の投稿'));
		const page = mount('a');
		expect(page.text()).toBeNull();
		expect(page.target.querySelector('[data-loading]')).not.toBeNull();
		waiting.get('a')!.resolve(note('a', '返事'));
		await vi.waitFor(() => expect(page.text()).toBe('a:返事'));
		expect(mocks.refreshed).not.toHaveBeenCalled();
	});

	test('表示を書き換えるプラグインがあるときは、控えを使わない', () => {
		mocks.plugins = [{}];
		handOffNote(note('a', '控え'));
		expect(mount('a').text()).toBeNull();
	});

	test('待つ間に別の投稿へ移ったら、前の投稿の返事も失敗も捨てる', async () => {
		handOffNote(note('a', '控え'));
		const page = mount('a');
		const first = waiting.get('a')!;
		page.props.noteId = 'b';
		await nextTick();
		waiting.get('b')!.resolve(note('b', '次'));
		await vi.waitFor(() => expect(page.text()).toBe('b:次'));
		first.resolve(note('a', '遅れた返事'));
		await new Promise(resolve => { window.setTimeout(resolve, 0); });
		expect(page.text()).toBe('b:次');
		expect(mocks.refreshed).not.toHaveBeenCalled();
	});

	test('UI C の会話の板へは、返事で確かめた投稿だけを渡す', async () => {
		const incoming = vi.fn();
		handOffNote(note('a', '控え'));
		mount('a', incoming);
		await nextTick();
		expect(incoming).not.toHaveBeenCalled();
		waiting.get('a')!.resolve(note('a', '返事'));
		await vi.waitFor(() => expect(incoming).toHaveBeenCalledOnce());
		expect(incoming.mock.calls[0][0]).toMatchObject({ text: '返事' });
	});
});
