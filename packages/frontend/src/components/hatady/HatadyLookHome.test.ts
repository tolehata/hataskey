/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';

const api = vi.hoisted(() => ({ call: vi.fn() }));
const me = vi.hoisted(() => ({ id: 'me' }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));
vi.mock('@/i.js', () => ({ $i: me }));
vi.mock('@/utility/hatady-prefs.js', () => ({ hatadyTzOffset: () => -540 }));
vi.mock('@@/js/locale.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	return { locale: load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) };
});

import HatadyLookHome from '@/components/hatady/HatadyLookHome.vue';
import { forgetHatadyHome, noteHatadyWrite } from '@/utility/hatady-home-cache.js';

const today = new Date();
const daysAgo = (days: number) => { const date = new Date(today); date.setDate(date.getDate() - days); return date.toISOString(); };
/** 5日後の 0:00（期限の日） */
const dueIn5 = (() => { const date = new Date(today); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() + 5); return date.toISOString(); })();
const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;

function respond(values: { stats?: unknown; books?: unknown[]; works?: unknown[]; goals?: unknown[]; activities?: unknown[] }) {
	api.call.mockImplementation(async (endpoint: string) => {
		if (endpoint === 'hata/hatady/stats') return values.stats ?? {};
		if (endpoint === 'hata/hatady/books') return values.books ?? [];
		if (endpoint === 'hata/hatady/media/works/list') return values.works ?? [];
		if (endpoint === 'hata/hatady/goals') return values.goals ?? [];
		if (endpoint === 'hata/hatady/activities') return { items: values.activities ?? [], nextCursor: null, hasMore: false };
		throw new Error(endpoint);
	});
}

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });
beforeEach(() => { api.call.mockReset(); forgetHatadyHome(); me.id = 'me'; });

async function settle() { for (let i = 0; i < 8; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(layout?: 'desktop' | 'mobile') {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const events: [string, unknown[]][] = [];
	const listeners = Object.fromEntries(['record', 'recordBook', 'recordWork', 'recordMedia', 'addCollection', 'addTask', 'addGoal', 'stats', 'search', 'activity', 'openMine'].map(name => [`on${name[0].toUpperCase()}${name.slice(1)}`, (...args: unknown[]) => events.push([name, args])]));
	const app = createApp({ render: () => h(HatadyLookHome, { active: true, revision: 0, ...(layout ? { layout } : {}), ...listeners }, { timeline: () => h('section', { 'data-test': 'timeline' }) }) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await settle();
	return { target, events };
}

const section = (target: HTMLElement, title: string) => [...target.querySelectorAll('section')].find(item => item.querySelector('h2')?.textContent?.startsWith(title))!;

describe('Hatady の PC のホーム（キャンバス HatadyPC）', () => {
	test('記録状況・やれること・軌跡（目標つき）・やったこと と、右の列の置き場', async () => {
		respond({
			stats: { streakDays: 12, recordedToday: false, totalSeconds: 7200, totalLogs: 9, daily: [{ date: `${month}-01`, count: 1 }], activityKinds: [{ kind: 'study', count: 3 }, { kind: 'exercise', count: 1 }] },
			books: [{ id: 'b1', title: 'やさしい統計入門', status: 'reading', currentPage: 120, totalPages: 300 }, { id: 'b2', title: '積んだ本', status: 'tsundoku' }],
			works: [{ id: 'w1', createdAt: '', updatedAt: '', userId: 'me', kind: 'work', title: '発表資料づくり', status: 'in_progress', visibility: 'public', activity: { tags: ['blocked'], latest: { studiedAt: daysAgo(4) } } }],
			goals: [
				{ id: 'g1', title: '統計を10時間', termType: 'short', targetDate: dueIn5, metricType: 'minutes', done: false, progress: { current: 390, target: 600, percent: 65 } },
				{ id: 'g2', title: '英語の本を1冊読み切る', termType: 'long', targetDate: null, metricType: null, done: true, progress: { current: 0, target: null, percent: null } },
			],
			activities: [{ id: 'a1', type: 'study', occurredAt: daysAgo(0), visibility: 'public', isMine: true, study: { id: 'l1', kind: 'study', title: '回帰分析の例題', durationSeconds: 2700, commentsCount: 1, reactions: [{ reaction: '👍', count: 3 }] } }],
		});
		const { target, events } = await mount();
		// 記録状況：件数は輪郭の丸、1段に2枚、入りきらないときは「あと◯件」
		const todo = section(target, '記録状況');
		expect(todo.querySelector('h2')?.textContent).toBe('記録状況3');
		expect(Array.from(todo.querySelectorAll('[data-hidden]'), item => [item.querySelector('b')?.textContent, item.getAttribute('data-hidden')])).toEqual([
			['今日の記録はまだです', 'false'], ['『やさしい統計入門』を読書中', 'false'], ['「発表資料づくり」', 'true'],
		]);
		const more = todo.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
		expect(more.textContent).toBe('あと1件');
		more.click();
		await settle();
		expect(more.textContent).toBe('閉じる');
		expect(todo.querySelectorAll('[data-hidden="true"]')).toHaveLength(0);
		const action = (label: string) => [...todo.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent?.includes(label))!;
		action('続きを記録').click();
		action('進みを記録').click();
		action('記録する').click();
		// やれること：6つ（ボードの並び）
		const can = section(target, 'やれること');
		const tiles = [...can.querySelectorAll<HTMLButtonElement>('button')];
		expect(tiles.map(item => item.querySelector('b')?.textContent)).toEqual(['活動を記録', '本・作品を追加', '作業を登録', '目標を立てる', '統計を見る', '記録をさがす']);
		for (const tile of tiles) tile.click();
		// 軌跡：記録（今月の記録日・連続・合計）と本、目標（短期／長期・帯・あと◯日・達成）
		const trail = section(target, '軌跡');
		expect(Array.from(trail.querySelectorAll('dd b'), item => item.textContent)).toEqual(['1', '12', '2', '1', '0', '1']);
		expect(trail.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('記録の内訳：学習 75%・運動 25%');
		const goals = [...trail.querySelectorAll('[data-term]')].map(item => item.parentElement!.textContent);
		// 「あと◯日」は今の目標の画面（HatadyGoals）と同じ数え方で、期限の日も数える
		expect(goals).toEqual(['短期統計を10時間あと6日', '長期英語の本を1冊読み切る達成']);
		trail.querySelector<HTMLButtonElement>('button')!.click();
		// やったこと：種類・題・時間と相対時刻・返信・リアクション
		const done = section(target, 'やったこと');
		const row = done.querySelector<HTMLButtonElement>('button:not([aria-label])')!;
		expect(row.textContent).toContain('学習');
		expect(row.textContent).toContain('回帰分析の例題');
		expect(row.querySelector('[aria-label="返信"]')?.parentElement?.textContent).toBe('1');
		expect(row.querySelector('[aria-label="リアクション"]')?.parentElement?.textContent).toBe('3');
		row.click();
		done.querySelector<HTMLButtonElement>('button[aria-label="自分の記録をすべて見る"]')!.click();
		expect(events.map(([name]) => name)).toEqual(['recordBook', 'recordWork', 'record', 'record', 'addCollection', 'addTask', 'addGoal', 'stats', 'search', 'addGoal', 'activity', 'openMine']);
		expect(events[0][1]).toEqual(['b1']);
		// 右の列はページが差し込む（記録と同じ状態）
		expect(target.querySelector('[data-test="timeline"]')).not.toBeNull();
		expect(api.call).toHaveBeenCalledWith('hata/hatady/stats', { tzOffset: -540 });
		expect(api.call).toHaveBeenCalledWith('hata/hatady/activities', { scope: 'mine', limit: 8 });
		// 1ページに収まるときはページ送りを出さない
		expect(done.querySelector('button[aria-label="次のページ"]')).toBeNull();
	});

	// 旗鯖fork(2026-11-28 利用者の指示): 軌跡の空きに「記録の草」（stats の heatmap。最後がその人の今日）
	test('軌跡の目標の下に記録の草：濃さは記録の数、マスに日付と件数、まとめを読み上げる', async () => {
		const key = (days: number) => { const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
		respond({ stats: { streakDays: 2, recordedToday: true, totalSeconds: 0, totalLogs: 7, heatmap: [{ date: key(2), count: 0 }, { date: key(1), count: 5 }, { date: key(0), count: 2 }] } });
		const { target } = await mount();
		const trail = section(target, '軌跡');
		const grass = trail.querySelector('[data-grass]')!;
		// 目標の段より後ろ
		expect(grass.previousElementSibling?.textContent).toContain('目標');
		expect(grass.querySelector('h3')?.textContent).toBe('記録の草');
		const svg = grass.querySelector('svg[role="img"]')!;
		expect(svg.getAttribute('aria-label')).toBe('直近20週で記録した日 2日');
		// 測る前は20週（列）・日〜今日のマス
		expect(svg.querySelectorAll('g')).toHaveLength(20);
		const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
		const rects = [...svg.querySelectorAll('rect')];
		expect(rects.at(-1)?.getAttribute('data-level')).toBe('2');
		expect(rects.at(-2)?.getAttribute('data-level')).toBe('4');
		expect(rects.at(-2)?.querySelector('title')?.textContent).toBe(`${yesterday.getMonth() + 1}月${yesterday.getDate()}日 記録5件`);
		expect(rects.filter(rect => rect.getAttribute('data-level') !== '0')).toHaveLength(2);
	});

	test('はじめて使う人：最初の記録・本や作品の追加、Nothing here yet、まだ目標がありません', async () => {
		respond({ stats: { streakDays: 0, recordedToday: false, totalSeconds: 0, totalLogs: 0 } });
		const { target } = await mount();
		const todo = section(target, '記録状況');
		expect(Array.from(todo.querySelectorAll('[data-hidden] b'), item => item.textContent)).toEqual(['最初の記録をつけてみよう', '読んでいる本や作品を追加']);
		expect(todo.querySelector('button[aria-expanded]')).toBeNull();
		expect(section(target, 'やったこと').querySelector('[role="status"]')?.textContent).toContain('Nothing here yet');
		expect(section(target, '軌跡').textContent).toContain('まだ目標がありません');
		// 利用者の指示（2026-11-26）：たとえばの文言は出さない
		expect(section(target, '軌跡').textContent).not.toContain('たとえば');
	});
// 実機（2026-11-26）：リビルド直後に本の一覧だけ接続が切れ、0 のまま「記録が無い人」のように出た。失敗は知らせて、押すと読み直す
	test('読み込みに失敗したら 0 のまま出さず、知らせて再読み込みを出す', async () => {
		let failBooks = true;
		respond({ stats: { streakDays: 3, recordedToday: false, totalSeconds: 0, totalLogs: 4 }, books: [{ id: 'b1', title: 'やさしい統計入門', status: 'reading' }] });
		const ok = api.call.getMockImplementation()!;
		api.call.mockImplementation(async (endpoint: string, params: unknown) => {
			if (endpoint === 'hata/hatady/books' && failBooks) throw new Error('ERR_CONNECTION_RESET');
			return ok(endpoint, params);
		});
		const { target } = await mount();
		const alert = target.querySelector('[role="alert"]')!;
		expect(alert.textContent).toContain('読み込めませんでした');
		// はじめて使う人の案内も、Nothing here yet も出さない
		expect(section(target, '記録状況').querySelectorAll('[data-hidden]')).toHaveLength(0);
		expect(section(target, 'やったこと').querySelector('[role="status"]')).toBeNull();
		failBooks = false;
		alert.querySelector<HTMLButtonElement>('button')!.click();
		await settle();
		expect(target.querySelector('[role="alert"]')).toBeNull();
		expect(Array.from(section(target, '記録状況').querySelectorAll('[data-hidden] b'), item => item.textContent)).toEqual(['今日の記録はまだです', '『やさしい統計入門』を読書中']);
	});

	// 利用者の指示（2026-11-26）：やったことは HataFeed のイシューと同じ ◁ 番号 ▷ のページ送り（1ページ8件・記録の続きの印でたどる）
	test('やったことは ◁▷ でページを送る', async () => {
		const item = (id: string, title: string) => ({ id, type: 'study', occurredAt: daysAgo(1), visibility: 'public', isMine: true, study: { id: `l${id}`, kind: 'study', title } });
		respond({ stats: { totalLogs: 9 } });
		const ok = api.call.getMockImplementation()!;
		api.call.mockImplementation(async (endpoint: string, params: { cursor?: string }) => {
			if (endpoint !== 'hata/hatady/activities') return ok(endpoint, params);
			return params.cursor === 'c1' ? { items: [item('b', '2ページ目の記録')], nextCursor: null, hasMore: false } : { items: [item('a', '1ページ目の記録')], nextCursor: 'c1', hasMore: true };
		});
		const { target } = await mount();
		const done = section(target, 'やったこと');
		const titles = () => Array.from(done.querySelectorAll('button:not([aria-label]) [class*=doneText] > span:first-child'), el => el.textContent);
		const prev = () => done.querySelector<HTMLButtonElement>('button[aria-label="前のページ"]')!;
		const next = () => done.querySelector<HTMLButtonElement>('button[aria-label="次のページ"]')!;
		expect(titles()).toEqual(['1ページ目の記録']);
		expect([prev().disabled, next().disabled]).toEqual([true, false]);
		expect(done.querySelector('[aria-live="polite"]')?.textContent).toBe('1');
		next().click();
		await settle();
		expect(api.call).toHaveBeenCalledWith('hata/hatady/activities', { scope: 'mine', limit: 8, cursor: 'c1' });
		expect(titles()).toEqual(['2ページ目の記録']);
		expect([prev().disabled, next().disabled]).toEqual([false, true]);
		expect(done.querySelector('[aria-live="polite"]')?.textContent).toBe('2');
		prev().click();
		await settle();
		expect(titles()).toEqual(['1ページ目の記録']);
	});
});

// 旗鯖fork(2026-11-27 段階8g): スマホの「記録」タブ（キャンバス HatadyMobile の isRecord）。並びは 記録状況 → やれること → やったこと → 軌跡（目標つき）
describe('Hatady のスマホの記録タブ', () => {
	test('やれることは上の4つ・記録状況のボタンは短い名前（読み上げは元の名前）・やったことは「すべて見る」', async () => {
		respond({
			stats: { streakDays: 3, recordedToday: false, totalSeconds: 600, totalLogs: 2, daily: [], activityKinds: [] },
			books: [{ id: 'b1', title: 'やさしい統計入門', status: 'reading', currentPage: 120, totalPages: 300 }],
		});
		const { target, events } = await mount('mobile');
		expect(target.querySelector('[data-layout]')?.getAttribute('data-layout')).toBe('mobile');
		expect(Array.from(target.querySelectorAll('[data-part]'), item => item.getAttribute('data-part')).sort()).toEqual(['can', 'done', 'todo', 'trail']);
		const can = section(target, 'やれること');
		expect(Array.from(can.querySelectorAll('button b'), item => item.textContent)).toEqual(['活動を記録', '本・作品を追加', '作業を登録', '目標を立てる']);
		const actions = Array.from(section(target, '記録状況').querySelectorAll<HTMLButtonElement>('[data-hidden] button'));
		expect(actions.map(item => item.textContent?.trim())).toEqual(['記録', '続き']);
		expect(actions.map(item => item.getAttribute('aria-label'))).toEqual(['今日の記録はまだです：記録する', '『やさしい統計入門』を読書中：続きを記録']);
		actions[1].click();
		expect(events.at(-1)).toEqual(['recordBook', ['b1']]);
		const all = section(target, 'やったこと').querySelector<HTMLButtonElement>('button[aria-label=自分の記録をすべて見る]')!;
		expect(all.textContent?.trim()).toBe('すべて見る');
		// 利用者の指示（2026-11-28）：スマホの軌跡にも記録の草
		expect(section(target, '軌跡').querySelector('[data-grass] svg[role="img"]')?.getAttribute('aria-label')).toBe('直近20週で記録した日 0日');
	});

	test('PC（layout を渡さない）は今までどおり：やれることは6つ、ボタンは元の名前で aria-label は付けない', async () => {
		respond({ stats: { streakDays: 3, recordedToday: false, totalSeconds: 600, totalLogs: 2, daily: [], activityKinds: [] } });
		const { target } = await mount();
		expect(target.querySelector('[data-layout]')?.getAttribute('data-layout')).toBe('desktop');
		expect(section(target, 'やれること').querySelectorAll('button b')).toHaveLength(6);
		const action = section(target, '記録状況').querySelector<HTMLButtonElement>('[data-hidden] button')!;
		expect(action.textContent?.trim()).toBe('記録する');
		expect(action.hasAttribute('aria-label')).toBe(false);
	});
});

// 旗鯖fork(2026-11-28): ログイン画面のアプリ紹介の見本は preview を渡す。API は読まない
describe('Hatady のホームの見本（preview）', () => {
	test('preview を渡すと API を読まずにそれを出し、やったことは1ページだけ', async () => {
		const { welcomeHatady } = await import('@/pages/welcome-peek/welcome-look-samples.js');
		const sample = welcomeHatady(today);
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ render: () => h(HatadyLookHome, { active: false, revision: 0, preview: sample.home }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		expect(api.call).not.toHaveBeenCalled();
		expect(section(target, '記録状況').textContent).toContain('『日々を編む』を読書中');
		expect(section(target, '軌跡').textContent).toContain('英単語を毎日');
		const done = section(target, 'やったこと');
		expect(done.querySelectorAll('button.hfl-row')).toHaveLength(sample.home.activities.length);
		expect(done.textContent).toContain('川沿いを散歩');
		expect(done.querySelector('[aria-label="次のページ"]')).toBeNull();
	});
});

describe('ホームに戻ったときの読み直し', () => {
	beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 8, 10, 12, 0, 0) }); });
	afterEach(() => { vi.useRealTimers(); });

	function open(props: { active: boolean; revision: number }) {
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ render: () => h(HatadyLookHome, { ...props }) });
		app.mount(target);
		const close = () => { app.unmount(); target.remove(); };
		cleanup = close;

		return { target, close };
	}

	const reading = (title: string) => respond({ stats: { totalLogs: 4, recordedToday: true }, books: [{ id: 'b1', title, status: 'reading' }] });

	test('1 分以内に戻ったときは読み直さず、過ぎていれば読み直す', async () => {
		reading('前の本');
		const props = reactive({ active: true, revision: 0 });
		open(props);
		await settle();
		expect(api.call).toHaveBeenCalledTimes(5);
		const back = async () => { api.call.mockClear(); props.active = false; await settle(); props.active = true; await settle(); };
		vi.advanceTimersByTime(59_000);
		await back();
		expect(api.call).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1000);
		await back();
		expect(api.call).toHaveBeenCalledTimes(5);
	});

	test('部品を作り直しても、覚えた内容をすぐ出す。古いときは出してから読み直す', async () => {
		reading('前の本');
		const first = open({ active: true, revision: 0 });
		await settle();
		first.close();
		api.call.mockClear();
		reading('新しい本');
		const second = open({ active: true, revision: 0 });
		await nextTick();
		expect(section(second.target, '記録状況').textContent).toContain('前の本');
		await settle();
		expect(api.call).not.toHaveBeenCalled();
		second.close();
		vi.advanceTimersByTime(60_000);
		const third = open({ active: true, revision: 0 });
		await nextTick();
		expect(section(third.target, '記録状況').textContent).toContain('前の本');
		await settle();
		expect(section(third.target, '記録状況').textContent).toContain('新しい本');
	});

	test('別の画面で書き込んで読み直した内容を、戻ったときに API を呼ばずに出す。同じ内容ならページ送りを戻さない', async () => {
		const activity = (id: string) => ({ id, type: 'study', occurredAt: daysAgo(1), visibility: 'public', isMine: true, study: { id: `l${id}`, kind: 'study', title: `記録 ${id}` } });
		const read = (title: string) => {
			reading(title);
			const ok = api.call.getMockImplementation()!;
			api.call.mockImplementation(async (endpoint: string, params: { cursor?: string }) => endpoint !== 'hata/hatady/activities' ? ok(endpoint, params)
				: params.cursor ? { items: [activity('b')], nextCursor: null, hasMore: false } : { items: [activity('a')], nextCursor: 'c1', hasMore: true });
		};
		read('前の本');
		const a = reactive({ active: true, revision: 0 });
		const first = open(a);
		await settle();
		const closeFirst = first.close;
		a.active = false;
		await settle();
		noteHatadyWrite('hata/hatady/books/update');
		read('新しい本');
		const second = open({ active: true, revision: 0 });
		cleanup = () => { second.close(); closeFirst(); };
		await settle();
		expect(section(second.target, '記録状況').textContent).toContain('新しい本');
		api.call.mockClear();
		a.active = true;
		await settle();
		expect(section(first.target, '記録状況').textContent).toContain('新しい本');
		expect(api.call).not.toHaveBeenCalled();
		const done = section(first.target, 'やったこと');
		done.querySelector<HTMLButtonElement>('button[aria-label="次のページ"]')!.click();
		await settle();
		a.active = false;
		await settle();
		a.active = true;
		await settle();
		expect(done.textContent).toContain('記録 b');
	});

	test('記録の編集・追加・削除のあとは、1 分以内でも前の内容を出さずに読み直す', async () => {
		for (const endpoint of ['hata/hatady/books/update', 'hata/hatady/logs/create', 'hata/hatady/media/works/delete', 'hatask/recipes/cooked/create']) {
			forgetHatadyHome();
			reading('前の本');
			const first = open({ active: true, revision: 0 });
			await settle();
			first.close();
			noteHatadyWrite(endpoint);
			reading('新しい本');
			const second = open({ active: true, revision: 0 });
			await nextTick();
			expect(second.target.textContent).not.toContain('前の本');
			await settle();
			expect(section(second.target, '記録状況').textContent).toContain('新しい本');
			second.close();
		}
	});

	test('読むだけの API とほかの機能の API では、覚えた内容を捨てない', async () => {
		reading('前の本');
		const first = open({ active: true, revision: 0 });
		await settle();
		first.close();
		for (const endpoint of ['hata/hatady/stats', 'hata/hatady/media/works/list', 'hata/hatady/collection', 'notes/create']) noteHatadyWrite(endpoint);
		api.call.mockClear();
		open({ active: true, revision: 0 });
		await settle();
		expect(api.call).not.toHaveBeenCalled();
	});

	test('revision が変わったときと、読んでいる間に書き込みがあったときは、必ず読み直す', async () => {
		reading('前の本');
		const props = reactive({ active: true, revision: 0 });
		const first = open(props);
		await settle();
		api.call.mockClear();
		props.revision++;
		await nextTick();
		noteHatadyWrite('hata/hatady/logs/update');
		await settle();
		expect(api.call).toHaveBeenCalledTimes(5);
		first.close();
		api.call.mockClear();
		open({ active: true, revision: 1 });
		await settle();
		expect(api.call).toHaveBeenCalledTimes(5);
	});

	test('日付が変わったとき・ほかの人のとき・失敗したときは、覚えた内容を使わない', async () => {
		reading('前の本');
		const run = async () => { api.call.mockClear(); const page = open({ active: true, revision: 0 }); await settle(); page.close(); return api.call.mock.calls.length; };
		vi.setSystemTime(new Date(2026, 8, 10, 23, 59, 50));
		expect([await run(), await run()]).toEqual([5, 0]);
		vi.setSystemTime(new Date(2026, 8, 11, 0, 0, 5));
		expect([await run(), await run()]).toEqual([5, 0]);
		me.id = 'other';
		expect(await run()).toBe(5);
		forgetHatadyHome();
		api.call.mockRejectedValue(new Error('offline'));
		expect([await run() > 0, await run() > 0]).toEqual([true, true]);
	});
});
