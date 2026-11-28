/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';

const fixtures = vi.hoisted(() => ({ api: vi.fn(), popup: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixtures.api }));
vi.mock('@/os.js', () => ({ popup: fixtures.popup, claimZIndex: () => 3000000 }));
vi.mock('@/utility/check-permissions.js', () => ({ usersSearchAvailable: true }));
vi.mock('@/components/HatadyProfile.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/HatadyBookDetail.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/HatadyMediaWorkDetail.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/HatadyConversation.vue', () => ({ default: { render: () => null } }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/utility/hatady-prefs.js', async () => ({ hatadyTheme: (await import('vue')).ref('light') }));
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	const i18n = createTestHataskI18n();
	i18n.locale._hata._hatady._search.loading = '検索中';
	i18n.locale._hata._hatady._search.noResults = '該当なし';
	return { i18n };
});
vi.mock('@/components/HyDialog.vue', async () => {
	const { defineComponent, h: render } = await import('vue');
	return { default: defineComponent({
		props: { title: String },
		emits: ['close', 'closed'],
		setup(props, { slots, emit, expose }) {
			expose({ close: () => emit('closed') });
			return () => render('section', { 'aria-label': props.title, 'data-hy-dialog': '' }, slots.default?.());
		},
	}) };
});
vi.mock('@/components/HyBookCover.vue', () => ({ default: { render: () => null } }));
import HatadySearch from './HatadySearch.vue';

const cleanups: Array<() => void> = [];

function response(title?: string) {
	return {
		logs: title ? [{ id: 'log', title, studiedAt: '2026-09-10T12:00:00Z', body: '本文', subject: null }] : [],
		books: [], bookMemos: [], bookmarks: [], mediaWorks: [], mediaSessions: [],
	};
}

function pendingResponse() {
	let resolve: (value: ReturnType<typeof response>) => void = () => { throw new Error('Promise not initialized'); };
	let reject: (error: Error) => void = () => { throw new Error('Promise not initialized'); };
	const promise = new Promise<ReturnType<typeof response>>((done, fail) => { resolve = done; reject = fail; });
	return { promise, resolve, reject };
}

async function settle() {
	await Promise.resolve();
	await nextTick();
	await nextTick();
}

async function mountSearch(goes = false, props: Record<string, unknown> = {}) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(HatadySearch, props) });
	if (goes) app.provide(HATA_GOES_HOST, { active: { value: true }, register: () => () => {}, changed: () => {} } as any);
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await settle();
	const input = target.querySelector('input[type="search"]');
	if (!(input instanceof HTMLInputElement)) throw new Error('Search input not mounted');
	return {
		target,
		input,
		async enter(value: string) {
			input.value = value;
			input.dispatchEvent(new Event('input', { bubbles: true }));
			await nextTick();
		},
	};
}

beforeEach(() => {
	vi.useFakeTimers();
	fixtures.api.mockReset();
	fixtures.popup.mockReset().mockReturnValue({ dispose: vi.fn() });
	vi.stubGlobal('ResizeObserver', class {
		observe() {}
		disconnect() {}
	});
});
afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('Hatady search debounce and stale responses', () => {
	test('the first input shows loading during the debounce, and only a completed empty search shows no results', async () => {
		const request = pendingResponse();
		fixtures.api.mockReturnValueOnce(request.promise);
		const view = await mountSearch();
		expect(view.target.textContent).not.toContain('該当なし');
		await view.enter('新しい記録');
		expect(view.target.textContent).toContain('検索中');
		expect(view.target.textContent).not.toContain('該当なし');
		await vi.advanceTimersByTimeAsync(299);
		expect(fixtures.api).not.toHaveBeenCalled();
		expect(view.target.textContent).toContain('検索中');
		await vi.advanceTimersByTimeAsync(1);
		expect(fixtures.api).toHaveBeenCalledExactlyOnceWith('hata/hatady/search', { query: '新しい記録', types: null, limit: 20 });
		request.resolve(response());
		await settle();
		expect(view.target.textContent).toContain('該当なし');
		expect(view.target.textContent).not.toContain('検索中');
	});

	test.each(['success', 'failure'] as const)('a stale %s during the next debounce cannot replace its loading state or result', async result => {
		const oldRequest = pendingResponse(), newRequest = pendingResponse();
		fixtures.api.mockReturnValueOnce(oldRequest.promise).mockReturnValueOnce(newRequest.promise);
		const view = await mountSearch();
		await view.enter('前の検索');
		await vi.advanceTimersByTimeAsync(300);
		await view.enter('次の検索');
		await vi.advanceTimersByTimeAsync(100);
		if (result === 'success') oldRequest.resolve(response('古い応答'));
		else oldRequest.reject(new Error('Old request failed'));
		await settle();
		expect(fixtures.api).toHaveBeenCalledTimes(1);
		expect(view.input.value).toBe('次の検索');
		expect(view.target.textContent).toContain('検索中');
		expect(view.target.textContent).not.toContain('古い応答');
		expect(view.target.querySelector('[role="alert"]')).toBeNull();
		await vi.advanceTimersByTimeAsync(200);
		expect(fixtures.api).toHaveBeenLastCalledWith('hata/hatady/search', { query: '次の検索', types: null, limit: 20 });
		newRequest.resolve(response('新しい応答'));
		await settle();
		expect(view.target.textContent).toContain('新しい応答');
		expect(view.target.textContent).not.toContain('古い応答');
		expect(view.target.textContent).not.toContain('検索中');
	});

	test.each(['shorten', 'clear'] as const)('%s removes waiting immediately and cancels both a queued search and a late response', async action => {
		const request = pendingResponse();
		fixtures.api.mockReturnValueOnce(request.promise);
		const view = await mountSearch();
		const cancel = async () => {
			if (action === 'shorten') await view.enter('一');
			else {
				const button = view.target.querySelector<HTMLButtonElement>('[aria-label="クリア"]');
				if (!button) throw new Error('Clear button not mounted');
				button.click();
				await nextTick();
			}
		};
		await view.enter('検索待ち');
		await cancel();
		expect(view.target.textContent).not.toContain('検索中');
		expect(view.target.textContent).not.toContain('該当なし');
		await vi.advanceTimersByTimeAsync(500);
		expect(fixtures.api).not.toHaveBeenCalled();
		await view.enter('応答待ち');
		await vi.advanceTimersByTimeAsync(300);
		await cancel();
		request.resolve(response('取り消した応答'));
		await settle();
		expect(view.target.textContent).not.toContain('取り消した応答');
		expect(view.target.textContent).not.toContain('検索中');
		expect(view.target.textContent).not.toContain('該当なし');
		expect(fixtures.api).toHaveBeenCalledTimes(1);
	});
});

describe('Hatady search scope selection', () => {
	test('keeps all seven scope choices outside the query capsule and submits only the selected type', async () => {
		fixtures.api.mockResolvedValue(response());
		const view = await mountSearch();
		const group = view.target.querySelector<HTMLElement>('[role="group"][aria-label="検索対象"]');
		expect(group).not.toBeNull();
		// Scope choices must not compete with the input and its actions for one narrow row.
		expect(view.input.parentElement!.contains(group)).toBe(false);
		const choices = [
			{ label: 'すべて', types: null },
			{ label: 'ログ', types: ['logs'] },
			{ label: '本', types: ['books'] },
			{ label: '内容メモ', types: ['bookMemos'] },
			{ label: 'しおり', types: ['bookmarks'] },
			{ label: '作品・作業', types: ['mediaWorks'] },
			{ label: '映画・ゲームの記録', types: ['mediaSessions'] },
		];
		const buttons = Array.from(group!.querySelectorAll<HTMLButtonElement>(':scope > button'));
		expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual(choices.map(choice => choice.label));
		await view.enter('検索対象');
		for (const [index, choice] of choices.entries()) {
			buttons[index].click();
			await settle();
			expect(fixtures.api).toHaveBeenCalledTimes(index + 1);
			expect(fixtures.api).toHaveBeenLastCalledWith('hata/hatady/search', { query: '検索対象', types: choice.types, limit: 20 });
			expect(group!.querySelectorAll('button[aria-pressed="true"]')).toHaveLength(1);
			expect(buttons[index].getAttribute('aria-pressed')).toBe('true');
			// The hidden measurement copy is not a visible label or interactive choice.
			expect(Array.from(group!.querySelectorAll('button > span'), label => label.textContent)).toEqual([choice.label]);
			for (const button of buttons) {
				expect(button.disabled).toBe(false);
				expect(button.querySelector('i[aria-hidden="true"]')).not.toBeNull();
			}
		}
		await vi.advanceTimersByTimeAsync(500);
		expect(fixtures.api).toHaveBeenCalledTimes(choices.length);
	});
});

describe('HataGoes user search', () => {
	test('adds user scope only in host, keeps legacy results in all, and opens a contextual profile', async () => {
		fixtures.api.mockImplementation((endpoint: string) => endpoint === 'users/search'
			? Promise.resolve([{ id: 'u1', username: 'nagi', name: 'なぎ', host: null, avatarUrl: null }])
			: Promise.resolve(response('残す記録')));
		const view = await mountSearch(true);
		const scope = view.target.querySelector('[role="group"][aria-label="検索対象"]')!;
		expect(scope.querySelector('[aria-label="ユーザー"]')).not.toBeNull();
		await view.enter('なぎ');
		await vi.advanceTimersByTimeAsync(300);
		await settle();
		expect(fixtures.api).toHaveBeenCalledWith('users/search', { query: 'なぎ', offset: 0, limit: 20, origin: 'combined', detail: false });
		expect(view.target.textContent).toContain('残す記録');
		expect(view.target.textContent).toContain('@nagi');
		view.target.querySelector<HTMLButtonElement>('section[aria-label="ユーザー"] button')!.click();
		await vi.dynamicImportSettled();
		expect(fixtures.popup).toHaveBeenCalledWith(expect.anything(), { userId: 'u1' }, expect.any(Object));
		scope.querySelector<HTMLButtonElement>('[aria-label="ユーザー"]')!.click();
		await settle();
		expect(fixtures.api.mock.calls.at(-1)?.[0]).toBe('users/search');
		expect(view.target.textContent).not.toContain('残す記録');
	});

	test('user failure keeps existing records and retry/paging use raw offset, while an old reply cannot return', async () => {
		const old = pendingResponse();
		const first = Array.from({ length: 20 }, (_, i) => ({ id: `u${i}`, username: `user${i}`, name: `User ${i}`, host: null }));
		fixtures.api.mockImplementation((endpoint: string, params: { query: string; offset?: number }) => {
			if (endpoint === 'hata/hatady/search') return Promise.resolve(response('残る記録'));
			if (params.query === '古い検索') return old.promise;
			if (params.offset === 0) return Promise.reject(new Error('Denied'));
			return Promise.resolve([]);
		});
		const view = await mountSearch(true);
		await view.enter('古い検索');
		await vi.advanceTimersByTimeAsync(300);
		await view.enter('次の検索');
		await vi.advanceTimersByTimeAsync(300);
		await settle();
		expect(view.target.textContent).toContain('残る記録');
		expect(view.target.querySelector('section[aria-label="ユーザー"] [role="alert"]')).not.toBeNull();
		fixtures.api.mockImplementation((endpoint: string, params: { offset?: number }) => endpoint === 'users/search'
			? Promise.resolve(params.offset === 0 ? first : [{ ...first[0] }, { id: 'new', username: 'new', name: 'New', host: null }])
			: Promise.resolve(response('残る記録')));
		view.target.querySelector<HTMLButtonElement>('section[aria-label="ユーザー"] [role="alert"] button')!.click();
		await settle();
		// 「もっと見る」はまとまりの直下の最後のボタン（2026-11-27 から行は入れ物 [data-rows] の中）
		view.target.querySelector<HTMLButtonElement>('section[aria-label="ユーザー"] > button:last-child')!.click();
		await settle();
		expect(fixtures.api).toHaveBeenCalledWith('users/search', { query: '次の検索', offset: 20, limit: 20, origin: 'combined', detail: false });
		expect(view.target.querySelectorAll('section[aria-label="ユーザー"] button')).toHaveLength(21);
		old.resolve(response('古い応答'));
		await settle();
		expect(view.target.textContent).not.toContain('古い応答');
	});
});

describe('Hatady search deletion propagation', () => {
	test('removes deleted books and their notes, works, and sessions independently when refresh fails', async () => {
		fixtures.api.mockResolvedValueOnce({
			...response('残す学習記録'),
			books: [{ id: 'book', title: '削除する本' }, { id: 'other-book', title: '残す本' }],
			bookMemos: [{ id: 'memo', bookId: 'book', text: '削除する内容メモ' }],
			bookmarks: [{ id: 'mark', bookId: 'book', name: '削除するしおり' }],
			mediaWorks: [{ id: 'work', title: '削除する作品', kind: 'movie' }],
			mediaSessions: [
				{ id: 'session', workId: 'work', workSnapshot: { title: '残す作品の記録' } },
				{ id: 'other-session', workId: 'other-work', workSnapshot: { title: '別の記録' } },
			],
		}).mockRejectedValue(new Error('Refresh failed'));
		const view = await mountSearch();
		await view.enter('検索');
		await vi.advanceTimersByTimeAsync(300);
		const openResult = async (title: string) => {
			const row = Array.from(view.target.querySelectorAll('button')).find(button => button.textContent.includes(title));
			if (!row) throw new Error(`Missing search result: ${title}`);
			row.click();
			await vi.dynamicImportSettled();
			await settle();
			return fixtures.popup.mock.calls.at(-1)![2];
		};
		expect(view.target.textContent).toContain('削除する内容メモ');
		expect(view.target.textContent).toContain('削除するしおり');
		const book = await openResult('削除する本');
		book.deleted();
		book.changed();
		await settle();
		for (const title of ['削除する本', '削除する内容メモ', '削除するしおり']) {
			expect(view.target.textContent).not.toContain(title);
		}
		expect(view.target.textContent).toContain('検索できませんでした');
		expect(view.target.textContent).toContain('残す本');
		expect(view.target.textContent).toContain('残す学習記録');
		const work = await openResult('削除する作品');
		work.deleted();
		work.changed();
		await settle();
		expect(view.target.textContent).not.toContain('削除する作品');
		expect(view.target.textContent).toContain('残す作品の記録');
		const session = await openResult('残す作品の記録');
		session.deleted({ media: { session: { id: 'session' } } });
		session.changed();
		await settle();
		expect(view.target.textContent).not.toContain('残す作品の記録');
		expect(view.target.textContent).toContain('別の記録');
		expect(view.target.textContent).toContain('残す本');
		expect(view.target.textContent).toContain('残す学習記録');
		expect(fixtures.api).toHaveBeenCalledTimes(4);
		expect(fixtures.api).toHaveBeenLastCalledWith('hata/hatady/search', { query: '検索', types: null, limit: 20 });
	});
});

// 旗鯖fork(2026-11-27 段階8g-5): スマホの Hatady の横断検索（キャンバス HatadyMobile の find.open）。検索の動きは今のまま、見た目だけボードの形
describe('Hatady search look (phone)', () => {
	test('opens as a full-screen dialog with back, the query box and the hint (not the dialog frame)', async () => {
		fixtures.api.mockResolvedValue(response());
		const closed = vi.fn();
		const view = await mountSearch(false, { look: true, onClosed: closed });
		const root = view.target.querySelector<HTMLElement>('section[role="dialog"][aria-modal="true"][aria-label="横断検索"]')!;
		expect(root).not.toBeNull();
		expect(root.hasAttribute('data-hy-search-look')).toBe(true);
		// 窓の枠（HyDialog）は使わない
		expect(view.target.querySelector('[data-hy-dialog]')).toBeNull();
		const head = root.querySelector<HTMLElement>('[data-search-head]')!;
		expect(head.querySelector('button[aria-label="戻る"]')).not.toBeNull();
		expect(head.contains(view.input)).toBe(true);
		expect(head.querySelector('button[aria-label="クリア"]')).toBeNull();
		expect(root.querySelector('[role="status"]')?.textContent).toContain('2文字以上で一致する記録を横断的に探せます。');
		await view.enter('統計');
		expect(head.querySelector('button[aria-label="クリア"]')).not.toBeNull();
		expect(root.textContent).not.toContain('2文字以上で一致する記録を横断的に探せます。');
		head.querySelector<HTMLButtonElement>('button[aria-label="戻る"]')!.click();
		expect(closed).toHaveBeenCalledTimes(1);
		root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(closed).toHaveBeenCalledTimes(2);
	});

	test('search scope is a row of chips (radios) that submits only the selected type', async () => {
		fixtures.api.mockResolvedValue(response());
		const view = await mountSearch(false, { look: true });
		const chips = view.target.querySelector<HTMLElement>('[role="radiogroup"][aria-label="検索対象"]')!;
		const radios = Array.from(chips.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
		expect(radios.map(radio => radio.textContent?.trim())).toEqual(['すべて', 'ログ', '本', '内容メモ', 'しおり', '作品・作業', '映画・ゲームの記録']);
		expect(radios.map(radio => radio.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false', 'false']);
		await view.enter('統計');
		radios[2].click();
		await settle();
		expect(fixtures.api).toHaveBeenLastCalledWith('hata/hatady/search', { query: '統計', types: ['books'], limit: 20 });
		expect(radios[2].getAttribute('aria-checked')).toBe('true');
		expect(radios[0].getAttribute('aria-checked')).toBe('false');
	});

	test('results are grouped by kind: heading with the count, rows in one panel with the match marked; a log jumps and closes', async () => {
		fixtures.api.mockResolvedValue(response('統計の小テスト'));
		const closed = vi.fn(), jump = vi.fn();
		const view = await mountSearch(false, { look: true, onClosed: closed, onJumpLog: jump });
		await view.enter('統計');
		await vi.advanceTimersByTimeAsync(300);
		await settle();
		const group = view.target.querySelector<HTMLElement>('section[aria-label="ログ"]')!;
		expect(group).not.toBeNull();
		expect(group.querySelector('h3')?.textContent?.replace(/\s+/g, '')).toBe('ログ1');
		const rows = group.querySelector<HTMLElement>('[data-rows]')!;
		expect(rows.querySelectorAll('button')).toHaveLength(1);
		expect(rows.querySelector('mark')?.textContent).toBe('統計');
		rows.querySelector<HTMLButtonElement>('button')!.click();
		expect(jump).toHaveBeenCalledWith('2026-09-10T12:00:00Z');
		expect(closed).toHaveBeenCalledTimes(1);
	});

	test('the dialog (PC and outside the shell) keeps its frame and the capsule of scopes', async () => {
		fixtures.api.mockResolvedValue(response());
		const view = await mountSearch();
		expect(view.target.querySelector('[data-hy-search-look]')).toBeNull();
		expect(view.target.querySelector('[data-hy-dialog]')).not.toBeNull();
		expect(view.target.querySelector('[role="group"][aria-label="検索対象"]')).not.toBeNull();
		expect(view.target.querySelector('[role="radiogroup"][aria-label="検索対象"]')).toBeNull();
	});
});

// 旗鯖fork(2026-11-27 利用者の指摘「入力欄のハイライトが枠に沿っていない」): Hatady 全体の CSS（hatady-ui.css）の、入力欄のフォーカスの
// 四角い輪（3px・3px 外。詳細度 0,2,1）が、検索窓の入力欄の outline: none（0,1,0）に勝ち、丸い検索窓の輪と二重に出ていた
describe('スマホの横断検索の検索窓のフォーカス', () => {
	test('入力欄には四角い輪を出さず、丸い検索窓の輪だけ（入力欄の指定を Hatady 全体の CSS より強くする）', () => {
		const source = readFileSync(resolve(process.cwd(), 'src/components/HatadySearch.vue'), 'utf8');
		expect(source).toContain('.lookBox > .lookInput:focus-visible { outline: none; }');
		expect(source).toMatch(/\.lookBox:focus-within \{\s*box-shadow: 0 0 0 2px var\(--hl-accent\);/u);
	});
});
