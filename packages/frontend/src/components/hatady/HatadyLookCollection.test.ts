/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';

vi.mock('@@/js/locale.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	return { locale: load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) };
});
vi.mock('@/components/HyBookCover.vue', async () => { const { h } = await import('vue'); return { default: { props: ['title'], setup: (p: { title: string }) => () => h('span', { 'data-cover': 'book' }, p.title) } }; });
vi.mock('@/components/HyMediaCover.vue', async () => { const { h } = await import('vue'); return { default: { props: ['title'], setup: (p: { title: string }) => () => h('span', { 'data-cover': 'media' }, p.title) } }; });

import HatadyLookCollection from '@/components/hatady/HatadyLookCollection.vue';
import HatadyLookCollectionNav from '@/components/hatady/HatadyLookCollectionNav.vue';
import HatadyLookCollectionMobileBar from '@/components/hatady/HatadyLookCollectionMobileBar.vue';
import type { HatadyHomeWork } from '@/utility/hatady-home.js';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

async function settle() { for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); } }

const listen = (names: string[], events: [string, unknown[]][]) => Object.fromEntries(names.map(name => [`on${name[0].toUpperCase()}${name.slice(1)}`, (...args: unknown[]) => events.push([name, args])]));

const work = (value: Partial<HatadyHomeWork>): HatadyHomeWork => ({ id: 'x', kind: 'book', title: '', creator: '', genre: '', description: '', mine: true, recommended: false, status: 'reading', raw: {}, ...value });

describe('Hatady の PC のコレクション（キャンバス HatadyPC）', () => {
	test('本文：絞り込みの札と「範囲 ・ 種類 ・ N件」、本は表紙・しおり・読んだページの帯、映画は★、作業は横長のカード', async () => {
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const events: [string, unknown[]][] = [];
		const props = reactive({ works: [
			work({ id: 'b1', title: 'やさしい統計入門', creator: '山田', genre: '数学', raw: { currentPage: 120, totalPages: 300, isFavorite: true, bookmarks: [{ color: 'red' }, { color: 'blue' }] } }),
			work({ id: 'm1', kind: 'movie', title: '夜の駅', status: 'completed', recommended: true, raw: { recommendationRating: 9 } }),
			work({ id: 'w1', kind: 'work', title: '発表資料づくり', status: 'in_progress', description: 'スライドを作る', raw: { visibility: 'private', activity: { count: 4, seconds: 7200, tags: ['progress', 'review'], latest: { body: 'グラフを作り直した' } } } }),
		], loading: false, error: '', scope: 'mine', scopeLabel: '自分の記録', kind: 'all', status: '', favorites: true, recommended: false, filtered: false });
		const app = createApp({ render: () => h(HatadyLookCollection, { ...props, ...listen(['open', 'clear', 'reload'], events) }) });
		app.component('MkAvatar', { render: () => h('img') });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		expect(target.querySelector('[role="status"]')?.textContent).toBe('自分の記録 ・ すべて ・ 3件');
		expect(target.querySelector('[class*=active]')?.textContent).toBe('お気に入り');
		const items = [...target.querySelectorAll('article')];
		expect(items.map(item => item.querySelector('h3')?.textContent)).toEqual(['やさしい統計入門', '夜の駅', '発表資料づくり']);
		// 利用者の裁定（2026-11-26）：形＋種類の札。左上に種類の札、表紙は種類ごとの形
		expect(items.slice(0, 2).map(item => [item.querySelector('[class*=kindChip]')?.textContent, item.querySelector('[class*=kindChip]')?.getAttribute('data-kind'), item.querySelector('[class*=cover][data-kind]')?.getAttribute('data-kind')])).toEqual([['本', 'book', 'book'], ['映画', 'movie', 'movie']]);
		expect(items[0].querySelector('[role="img"][aria-label="読み進めた割合 40%"]')).not.toBeNull();
		expect(items[0].textContent).toContain('120/300p');
		expect(items[0].querySelectorAll('[class*=mark]')).toHaveLength(2);
		expect(items[0].querySelector('[aria-label="お気に入り"]')).not.toBeNull();
		expect(items[1].textContent).toContain('★ 4.5');
		expect(items[1].textContent).toContain('おすすめ');
		expect(items[2].getAttribute('data-span')).toBe('true');
		expect(items[2].textContent).toContain('あなた');
		expect(items[2].querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('自分のみ');
		expect(items[2].textContent).toContain('グラフを作り直した');
		expect(items[2].textContent).toContain('4件の記録 · ');
		expect(Array.from(items[2].querySelectorAll('[class*=chips] > span'), item => item.textContent)).toEqual(['進捗', '見てほしい']);
		items[1].querySelector<HTMLButtonElement>('h3 button')!.click();
		target.querySelector<HTMLButtonElement>('button[aria-label="お気に入りの絞り込みを解除"]')!.click();
		expect(events.map(([name, args]) => [name, (args[0] as { id?: string })?.id ?? args[0]])).toEqual([['open', 'm1'], ['clear', 'favorites']]);
		// 空のとき：絞り込み中は「条件に合う作品がありません」、そうでなければ種類ごとの文言（陽性対照）
		props.works = [];
		await settle();
		expect(target.querySelector('[role="status"]:not(p)')?.textContent).toContain('条件に合う作品がありません');
		props.favorites = false;
		props.kind = 'book';
		await settle();
		expect(target.querySelector('[role="status"]:not(p)')?.textContent).toContain('まだ本がありません。本を追加しましょう。');
	});

	test('ナビの2段目：範囲のメニュー・種類・状態（すべてのときは種類ごと）・絞り込みと並び順（映画は詳細な絞り込み）', async () => {
		const target = window.document.createElement('div');
		const pop = window.document.createElement('div');
		window.document.body.append(target, pop);
		const events: [string, unknown[]][] = [];
		const props = reactive({ scope: 'mine', scopeOptions: [{ value: 'mine', label: '自分の記録' }, { value: 'recent', label: 'みんな' }], kind: 'all', status: '', favorites: false, recommended: false, sort: 'updatedAt', asc: false, query: '', filters: { origin: '' }, sessionKinds: [], popTarget: pop });
		const app = createApp({ render: () => h(HatadyLookCollectionNav as never, { ...props, ...listen(['update:scope', 'update:kind', 'pickStatus', 'update:favorites', 'update:recommended', 'update:sort', 'update:asc', 'update:query', 'update:filters', 'applyFilters', 'resetFilters'], events) }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); pop.remove(); };
		await settle();
		expect(Array.from(target.querySelectorAll('button'), item => item.getAttribute('aria-label'))).toEqual(['コレクションの範囲：自分の記録', 'すべて', '本', '映画', 'ゲーム', '作業', '状態：すべて', '絞り込みと並び順']);
		target.querySelector<HTMLButtonElement>('button[title="状態"]')!.click();
		await settle();
		const status = pop.querySelector('[role="dialog"][aria-label="状態"]')!;
		expect(Array.from(status.querySelectorAll('[role="radiogroup"]'), group => group.getAttribute('aria-label'))).toEqual(['本の状態', '映画の状態', 'ゲームの状態', '作業の状態']);
		[...status.querySelectorAll<HTMLButtonElement>('[aria-label="ゲームの状態"] button')].find(item => item.textContent === '完全達成')!.click();
		await settle();
		expect(pop.querySelector('[role="dialog"]')).toBeNull();
		target.querySelector<HTMLButtonElement>('button[title="絞り込みと並び順"]')!.click();
		await settle();
		const filter = pop.querySelector('[role="dialog"][aria-label="絞り込みと並び順"]')!;
		expect(Array.from(filter.querySelectorAll('[aria-label="並び順"] button'), item => item.textContent)).toEqual(['最近更新', 'タイトル', '状態']);
		expect(filter.textContent).not.toContain('詳細な絞り込み');
		filter.querySelector<HTMLButtonElement>('[role="switch"]')!.click();
		[...filter.querySelectorAll<HTMLButtonElement>('[aria-label="並びの向き"] button')].find(item => item.textContent === '昇順')!.click();
		// 映画のときは詳細な絞り込み（陽性対照）と、映画だけの並び順
		props.kind = 'movie';
		await settle();
		expect(Array.from(pop.querySelectorAll('[aria-label="並び順"] button'), item => item.textContent)).toEqual(['最近更新', 'タイトル', '公開・発売日', 'おすすめ度', '状態']);
		expect(pop.textContent).toContain('詳細な絞り込み');
		const origin = pop.querySelector<HTMLSelectElement>('select')!;
		origin.value = 'domestic';
		origin.dispatchEvent(new Event('change'));
		[...pop.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent === '条件を適用')!.click();
		expect(events.map(([name, args]) => [name, ...args])).toEqual([['pickStatus', 'game', 'mastered'], ['update:favorites', true], ['update:asc', true], ['update:filters', { origin: 'domestic' }], ['applyFilters']]);
		// 絞り込み中はボタンの右上に点
		props.status = 'reading';
		props.recommended = true;
		await settle();
		expect(target.querySelectorAll('[class*=dot]')).toHaveLength(2);
	});
});

// 旗鯖fork(2026-11-27 段階8g): スマホのコレクション（キャンバス HatadyMobile の isCollection）。種類と＋、種類を選ぶと状態（件数つき）、件数の文、表紙の3列
describe('Hatady のスマホのコレクション', () => {
	const CONTROLS = { scope: 'mine', scopeOptions: [{ value: 'mine', label: '自分の記録' }, { value: 'recent', label: 'みんな' }, { value: 'following', label: 'フォロー中' }], favorites: false, recommended: false, sort: 'updatedAt', asc: false, query: '', filters: { origin: '' } as Record<string, unknown>, sessionKinds: [] };
	const KINDS = [{ value: 'all', label: 'すべて' }, { value: 'book', label: '本' }, { value: 'movie', label: '映画' }, { value: 'game', label: 'ゲーム' }, { value: 'work', label: '作業' }];

	test('上の段：種類（5つ）と＋。種類を選ぶと状態のチップ（すべて＋状態、件数つき）。押すと知らせる', async () => {
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const events: [string, unknown[]][] = [];
		const props = reactive({ kinds: KINDS, kind: 'all', status: '', statuses: [] as { value: string; label: string; n: number }[], allCount: 0, addLabel: '作品を登録', ...CONTROLS });
		const app = createApp({ render: () => h(HatadyLookCollectionMobileBar as never, { ...props, ...listen(['update:kind', 'pickStatus', 'add'], events) }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		const kinds = target.querySelector('[role="radiogroup"][aria-label="作品の種類"]')!;
		expect(Array.from(kinds.querySelectorAll('[role="radio"]'), item => [item.textContent?.trim(), item.getAttribute('aria-checked')])).toEqual([['すべて', 'true'], ['本', 'false'], ['映画', 'false'], ['ゲーム', 'false'], ['作業', 'false']]);
		// すべてのときは状態を出さない
		expect(target.querySelector('[aria-label="本の状態"], [data-status-chips]')).toBeNull();
		const add = target.querySelector<HTMLButtonElement>('button[aria-label="作品を登録"]')!;
		add.click();
		expect(events.at(-1)?.[0]).toBe('add');
		expect(events.at(-1)?.[1][0]).toBeInstanceOf(MouseEvent);
		kinds.querySelector<HTMLButtonElement>('[role="radio"]:nth-child(2)')!.click();
		expect(events.at(-1)).toEqual(['update:kind', ['book']]);
		props.kind = 'book';
		props.statuses = [{ value: 'reading', label: '読書中', n: 2 }, { value: 'finished', label: '読了', n: 9 }];
		props.allCount = 11;
		props.status = 'reading';
		await settle();
		const chips = target.querySelector('[data-status-chips]')!;
		expect(chips.getAttribute('aria-label')).toBe('本の状態');
		expect(Array.from(chips.querySelectorAll('[role="radio"]'), item => [item.getAttribute('aria-label'), item.textContent?.trim(), item.getAttribute('aria-checked')])).toEqual([['すべて（11件）', 'すべて11', 'false'], ['読書中（2件）', '読書中2', 'true'], ['読了（9件）', '読了9', 'false']]);
		chips.querySelector<HTMLButtonElement>('[role="radio"]')!.click();
		expect(events.at(-1)).toEqual(['pickStatus', ['book', '']]);
		chips.querySelector<HTMLButtonElement>('[role="radio"]:last-child')!.click();
		expect(events.at(-1)).toEqual(['pickStatus', ['book', 'finished']]);
	});

	test('スマホの状態のチップ：件数が分からない間は数字を出さない', async () => {
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ render: () => h(HatadyLookCollectionMobileBar as never, { kinds: KINDS, kind: 'book', status: '', statuses: [{ value: 'reading', label: '読書中', n: null }], allCount: null, addLabel: '本を追加', ...CONTROLS }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		const chips = [...target.querySelectorAll('[role="radio"]')].filter(item => ['すべて', '読書中'].includes(item.getAttribute('aria-label') ?? '')).slice(-2);
		expect(chips.map(item => item.textContent)).toEqual(['すべて', '読書中']);
	});

	test('範囲・状態・検索と絞り込み・並び順を、スマホでも操作できる', async () => {
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const events: [string, unknown[]][] = [];
		const props = reactive({ kinds: KINDS, kind: 'all', status: '', statuses: [], allCount: 0, addLabel: '作品を登録', ...CONTROLS });
		const app = createApp({ render: () => h(HatadyLookCollectionMobileBar as never, { ...props, ...listen(['update:kind', 'pickStatus', 'update:scope', 'update:favorites', 'update:recommended', 'update:sort', 'update:asc', 'update:query', 'update:filters', 'applyFilters', 'resetFilters'], events) }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		const button = (label: string) => target.querySelector<HTMLButtonElement>(`[data-cl-row] button[aria-label="${label}"]`)!;
		const press = (text: string) => [...target.querySelectorAll<HTMLButtonElement>('section button')].find(item => item.textContent === text)!.click();
		expect(Array.from(target.querySelectorAll('[data-cl-row] button'), item => item.getAttribute('aria-label'))).toEqual(['自分の記録', 'みんな', 'フォロー中', '状態', '絞り込みと並び順']);
		expect(button('自分の記録').getAttribute('aria-checked')).toBe('true');
		button('フォロー中').click();
		// すべてのときの状態は、種類ごとに並ぶ。選ぶと種類と状態を知らせて閉じる
		button('状態').click();
		await settle();
		expect(button('状態').getAttribute('aria-expanded')).toBe('true');
		expect(Array.from(target.querySelectorAll('section [role="radiogroup"]'), group => group.getAttribute('aria-label'))).toEqual(['本の状態', '映画の状態', 'ゲームの状態', '作業の状態']);
		press('完全達成');
		await settle();
		expect(target.querySelector('section')).toBeNull();
		// 検索・お気に入り・並び順・向き
		button('絞り込みと並び順').click();
		await settle();
		const search = target.querySelector<HTMLInputElement>('section input[type="search"]')!;
		search.value = '統計';
		search.dispatchEvent(new Event('input'));
		target.querySelector<HTMLButtonElement>('section [role="switch"]')!.click();
		press('タイトル');
		press('昇順');
		expect(events).toEqual([['update:scope', ['following']], ['pickStatus', ['game', 'mastered']], ['update:query', ['統計']], ['update:favorites', [true]], ['update:sort', ['title']], ['update:asc', [true]]]);
		// 映画は詳細な絞り込みも出る。適用で閉じる。状態は下のチップで選べるので、ボタンは出さない
		props.kind = 'movie';
		await settle();
		expect(button('状態')).toBeNull();
		press('条件を適用');
		await settle();
		expect(events.at(-1)).toEqual(['applyFilters', []]);
		expect(target.querySelector('section')).toBeNull();
		// 検索・絞り込み中は、閉じていても色で分かる
		expect(button('絞り込みと並び順').getAttribute('data-on')).toBe('false');
		props.query = '統計';
		await settle();
		expect(button('絞り込みと並び順').getAttribute('data-on')).toBe('true');
	});

	test('本文（layout="mobile"）：表紙の3列。種類を選んでいるときは種類の札を出さない。作者とジャンルは出さず、状態だけ', async () => {
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const props = reactive({ works: [
			work({ id: 'b1', title: 'やさしい統計入門', creator: '山田', genre: '数学' }),
			work({ id: 'w1', kind: 'work', title: '発表資料づくり', status: 'in_progress', raw: { activity: { count: 1 } } }),
		], loading: false, error: '', scope: 'mine', scopeLabel: '自分の記録', kind: 'all', status: '', favorites: false, recommended: false, filtered: false, layout: 'mobile' as const });
		const app = createApp({ render: () => h(HatadyLookCollection, props) });
		app.component('MkAvatar', { render: () => h('img') });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		expect(target.querySelector('section')?.getAttribute('data-layout')).toBe('mobile');
		expect(target.querySelector('[role="status"]')?.textContent).toBe('自分の記録 ・ すべて ・ 2件');
		const book = target.querySelector('article')!;
		expect(book.textContent).not.toContain('山田');
		expect(book.textContent).not.toContain('数学');
		expect(book.textContent).toContain('本');
		props.kind = 'book';
		props.works = [props.works[0]];
		await settle();
		expect(target.querySelector('article')?.textContent).not.toMatch(/^本/u);
		expect(target.querySelector('article [data-kind-chip]')).toBeNull();
	});
});

describe('100 件ずつ読む範囲', () => {
	test.each(['desktop', 'mobile'] as const)('%s：件数はサーバーの総数だけを出し、「さらに読み込む」で続きを頼む', async layout => {
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const events: [string, unknown[]][] = [];
		const props = reactive({ works: [work({ id: 'b1', title: '統計' })], loading: false, error: '', scope: 'recent', scopeLabel: 'みんな', kind: 'all', status: '', favorites: false, recommended: false, filtered: false, layout,
			total: null as number | null, hasMore: true, loadingMore: false, moreError: '', switching: false });
		const app = createApp({ render: () => h(HatadyLookCollection, { ...props, ...listen(['loadMore'], events) }) });
		app.component('MkAvatar', { render: () => h('img') });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		const heading = () => target.querySelector('[role="status"]')?.textContent;
		const more = () => [...target.querySelectorAll('button')].find(item => item.textContent === 'さらに読み込む');
		expect(heading()).toBe('みんな ・ すべて ・ …件');
		props.total = 250;
		await settle();
		expect(heading()).toBe('みんな ・ すべて ・ 250件');
		more()!.click();
		expect(events).toEqual([['loadMore', []]]);
		props.loadingMore = true;
		await settle();
		expect(more()!.disabled).toBe(true);
		// 続きだけの失敗では、読めた一覧を残して知らせる
		props.loadingMore = false;
		props.moreError = '読み込めませんでした';
		await settle();
		expect(target.querySelector('[role="alert"]')?.textContent).toBe('読み込めませんでした');
		expect(target.querySelectorAll('article')).toHaveLength(1);
		expect(more()!.disabled).toBe(false);
		props.switching = true;
		await settle();
		expect(target.querySelector('[data-switching]')?.getAttribute('aria-busy')).toBe('true');
		expect(more()!.disabled).toBe(true);
		Object.assign(props, { hasMore: false, switching: false, moreError: '' });
		await settle();
		expect(more()).toBeUndefined();
	});
});
