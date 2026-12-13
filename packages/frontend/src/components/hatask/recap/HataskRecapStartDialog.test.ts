/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { App } from 'vue';
import HataskRecapStartDialog from './HataskRecapStartDialog.vue';
import type { HataskRecapResult, HataskRecapStatus } from '@/utility/hatask-recap.js';
import { hataskRecapStatus } from '@/utility/hatask-recap-status.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { i18n } from '@/i18n.js';

vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));

// 作るのは差しかえる。状態の置き場（hataskRecapStatus）は、作った後に読み直した状態を試しの側で置く。
// 作っている途中か（hataskRecapCreating）も試しの側で決める
const create = vi.hoisted(() => vi.fn());
const creatingNow = vi.hoisted(() => vi.fn(() => false));
vi.mock('@/utility/hatask-recap-status.js', async (importOriginal) => {
	const { shallowRef } = await import('vue');
	return {
		...await importOriginal<typeof import('@/utility/hatask-recap-status.js')>(),
		createHataskRecap: create,
		hataskRecapCreating: creatingNow,
		hataskRecapStatus: shallowRef(null),
	};
});

// HataNoticeFrame は slot を出すだけの物に差しかえる。幕・×・Esc の代わりに dismiss を出すボタンを持ち、leave() はすぐに closed を出す
const leave = vi.hoisted(() => vi.fn());
vi.mock('@/components/hata-notice/HataNoticeFrame.vue', async () => {
	const { defineComponent, h: hh } = await import('vue');
	return {
		default: defineComponent({
			props: ['layout', 'label', 'theme', 'width', 'closeLabel'],
			emits: ['dismiss', 'closed'],
			setup(props, { slots, emit, expose }) {
				expose({
					leave: () => {
						leave();
						emit('closed');
						return Promise.resolve();
					},
				});
				return () => hh('section', { 'data-frame': '', 'data-layout': props.layout, 'aria-label': props.label }, [
					hh('button', { type: 'button', 'data-test': 'dismiss', onClick: () => emit('dismiss') }),
					slots.default?.(),
				]);
			},
		}),
	};
});

const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const hours = Array.from({ length: 24 }, (_, i) => i + 1);

// Task 1 の試しと同じ形
const result: HataskRecapResult = {
	year: 2026,
	createdAt: '2026-12-15T12:04:00.000Z',
	used: 1,
	personal: {
		version: 1,
		year: 2026,
		until: '2026-12-15T12:04:00.000Z',
		registeredAt: '2025-03-01T00:00:00.000Z',
		registeredThisYear: false,
		notes: { total: 1234, renotes: 20, replies: 30, months, hours, weekend: 400 },
		reactions: { given: 50, top: { reaction: ':heart:', count: 9 }, received: 60 },
		utage: { succeeded: 3, failed: 1, blocked: 2 },
		features: [
			{ key: 'todo', days: 30 }, { key: 'cal', days: 20 }, { key: 'mood', days: 15 },
			{ key: 'meal', days: 10 }, { key: 'hatady', days: 5 }, { key: 'garden', days: 2 },
		],
		todosDone: 40,
		flowers: { harvested: 7, species: 3, drops: 11, dropsFestival: 2 },
		login: { days: 200, longestStreak: 30, countedDays: 300 },
		hatady: { minutes: 600, booksFinished: 4 },
		together: { issues: 5, issuesSolved: 2, emojiRequests: 3, emojiApproved: 1 },
		title: { id: 'night', value: 23 },
	},
	global: {
		version: 1,
		year: 2026,
		computedAt: '2026-12-15T12:00:00.000Z',
		until: '2026-12-15T12:00:00.000Z',
		notes: { total: 99999, months, hours },
		activePeak: { count: 80, at: '2026-08-24T13:00:00.000Z', hours },
		reactions: [{ reaction: ':a:', count: 5 }, { reaction: ':b:', count: 4 }, { reaction: ':c:', count: 3 }],
		utage: { succeeded: 10, failed: 2 },
		flowers: { harvested: 100, drops: 200, festivalsBloomed: 3 },
		newcomers: 12,
	},
};

const status: HataskRecapStatus = { active: true, year: 2026, startsAt: '2026-12-14T15:00:00.000Z', endsAt: '2027-01-15T15:00:00.000Z', limit: 3, used: 1, remaining: 2, createdAt: '2026-12-15T12:04:00.000Z' };
const LIMIT_REACHED = '4bfe16e9-5657-4dac-bedf-b0b84a590f97';
const NOT_ACTIVE = '09ce648f-447c-45a7-8031-d0e93728f298';
/** misskeyApi が投げる失敗（id を持つ） */
const apiError = (id: string) => Object.assign(new Error('API error'), { id });
// 手順は 520ms ごとに 1 つ。4 つが済んでから、少しおいて made
const ALL_STEPS_MS = 4 * 520 + 600;

type DialogProps = { status: HataskRecapStatus; theme?: HataLookTheme; motion?: boolean; layout?: 'dialog' | 'sheet'; mode?: 'auto' | 'make'; serverName?: string };

const mounted: { app: App<Element>; el: HTMLElement }[] = [];

function mountDialogWithEmits(p: DialogProps) {
	const events: Record<string, unknown[][]> = {};
	const on = (name: string) => (...args: unknown[]) => { (events[name] ??= []).push(args); };
	const el = window.document.createElement('div');
	window.document.body.append(el);
	const app = createApp({
		render: () => h(HataskRecapStartDialog, {
			theme: 'day',
			motion: true,
			layout: 'dialog',
			mode: 'auto',
			serverName: 'はたすきー',
			...p,
			onView: on('view'),
			onMade: on('made'),
			onClosed: on('closed'),
		}),
	});
	app.mount(el);
	mounted.push({ app, el });
	return { el, app, emitted: (name: string): unknown[][] | undefined => events[name] };
}

function mountDialog(p: DialogProps): HTMLElement {
	return mountDialogWithEmits(p).el;
}

function act(el: HTMLElement, name: string): HTMLButtonElement {
	const b = el.querySelector<HTMLButtonElement>(`[data-act="${name}"]`);
	if (b == null) throw new Error(`Missing button: ${name}`);
	return b;
}

function stepStates(el: HTMLElement): (string | null)[] {
	return [...el.querySelectorAll('li[data-state]')].map(li => li.getAttribute('data-state'));
}

/** _hata._hatask._recap の下の訳 */
function i18nText(path: string): string {
	return path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], i18n.ts._hata._hatask._recap) as string;
}

function deferred<T>() {
	let resolve!: (v: T) => void;
	let reject!: (e: unknown) => void;
	const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
	return { promise, resolve, reject };
}

beforeEach(() => {
	create.mockReset();
	creatingNow.mockReset();
	creatingNow.mockReturnValue(false);
	leave.mockReset();
	hataskRecapStatus.value = null;
});

afterEach(() => {
	for (const { app, el } of mounted.splice(0)) {
		app.unmount();
		el.remove();
	}
	vi.useRealTimers();
});

describe('Recap のはじめの窓', () => {
	test('作る形：残りの回数と使える期間（終わりは前の日）を出し、残り 0 なら作れない', () => {
		const el = mountDialog({ status: { ...status, createdAt: null, remaining: 3 } });
		expect(el.textContent).toContain('あと 3 回');
		expect(el.textContent).toContain('12月15日〜1月15日');
		const none = mountDialog({ status: { ...status, createdAt: null, remaining: 0 } });
		expect((none.querySelector('[data-act="make"]') as HTMLButtonElement).disabled).toBe(true);
	});

	test('作る形の見出しは status の年、文にはサーバー名が入る', () => {
		const el = mountDialog({ status: { ...status, year: 2031, createdAt: null } });
		expect(el.querySelector('h2')?.textContent).toBe('2031 年の Recap をつくる');
		expect(el.textContent).toContain('はたすきーの');
		expect(el.querySelector('[data-act="later"]')).not.toBeNull();
		expect(el.querySelector('[data-act="view"]')).toBeNull();
	});

	test('作った後の形：作った日を Asia/Tokyo で出し、作り直すは作る形に移る', async () => {
		const el = mountDialog({ status: { ...status, createdAt: '2026-12-15T12:04:00.000Z', remaining: 2 } });
		expect(el.textContent).toContain('12月15日 21:04');
		(el.querySelector('[data-act="remake"]') as HTMLButtonElement).click(); await nextTick();
		expect(el.querySelector('[data-act="make"]')).not.toBeNull();
	});

	test('作った後の形：作り直すはすぐには作らない。残り 0 なら作り直せないが、見ることはできる', async () => {
		const el = mountDialog({ status: { ...status, remaining: 2 } });
		expect(el.querySelector('h2')?.textContent).toBe('2026 年の Recap');
		expect(el.textContent).toContain('あと 2 回');
		act(el, 'remake').click(); await nextTick();
		expect(create).not.toHaveBeenCalled();
		expect(el.querySelector('h2')?.textContent).toBe('2026 年の Recap をつくる');
		const none = mountDialog({ status: { ...status, remaining: 0 } });
		expect(act(none, 'remake').disabled).toBe(true);
		expect(act(none, 'view').disabled).toBe(false);
	});

	test('残りが 0 なら、作るの形で開いても作った後の形になる（見るで戻れる）', () => {
		const el = mountDialog({ status: { ...status, remaining: 0 }, mode: 'make' });
		expect(el.querySelector('[data-act="make"]')).toBeNull();
		expect(act(el, 'remake').disabled).toBe(true);
		expect(act(el, 'view').disabled).toBe(false);
		// 作った Recap が無いなら、残り 0 でも今までどおり作る形（作れない）
		const none = mountDialog({ status: { ...status, remaining: 0, createdAt: null }, mode: 'make' });
		expect(none.querySelector('[data-act="make"]')).not.toBeNull();
	});

	test('作る間と作った後の形に、あとでのボタンがあり、押すと閉じる', async () => {
		const made = mountDialogWithEmits({ status });
		expect(act(made.el, 'later')).not.toBeNull();
		expect(act(made.el, 'later').textContent).toBe(i18nText('_start.later'));
		act(made.el, 'later').click(); await nextTick();
		expect(leave).toHaveBeenCalledTimes(1);

		leave.mockClear();
		creatingNow.mockReturnValue(true);
		create.mockReturnValue(deferred<HataskRecapResult>().promise);
		const making = mountDialogWithEmits({ status });
		expect(making.el.querySelector('li[data-state]')).not.toBeNull();
		act(making.el, 'later').click(); await nextTick();
		expect(leave).toHaveBeenCalledTimes(1);
	});

	test('mode が make なら、作ったことがあっても作る形で開く', () => {
		const el = mountDialog({ status, mode: 'make' });
		expect(el.querySelector('[data-act="make"]')).not.toBeNull();
		expect(el.querySelector('[data-act="view"]')).toBeNull();
	});

	test('見るは view を出してから窓を閉じる。あとでは何も出さずに閉じる', async () => {
		const viewing = mountDialogWithEmits({ status });
		act(viewing.el, 'view').click(); await nextTick();
		expect(viewing.emitted('view')).toHaveLength(1);
		expect(viewing.emitted('closed')).toHaveLength(1);
		const later = mountDialogWithEmits({ status: { ...status, createdAt: null } });
		act(later.el, 'later').click(); await nextTick();
		expect(later.emitted('closed')).toHaveLength(1);
		expect(later.emitted('view')).toBeUndefined();
		expect(later.emitted('made')).toBeUndefined();
		expect(create).not.toHaveBeenCalled();
	});

	test('作る間：手順が済んでから made を出す。上限のエラーは字を出して戻る', async () => {
		vi.useFakeTimers();
		create.mockResolvedValue(result);
		const { el, emitted } = mountDialogWithEmits({ status: { ...status, createdAt: null } });
		(el.querySelector('[data-act="make"]') as HTMLButtonElement).click();
		await vi.advanceTimersByTimeAsync(4 * 520 + 600);
		expect(emitted('made')?.[0]).toEqual([result]);
		create.mockRejectedValue({ id: '4bfe16e9-5657-4dac-bedf-b0b84a590f97' });
		const second = mountDialogWithEmits({ status: { ...status, createdAt: null } });
		(second.el.querySelector('[data-act="make"]') as HTMLButtonElement).click();
		await vi.advanceTimersByTimeAsync(4 * 520 + 600);
		expect(second.el.textContent).toContain(i18nText('_start.limitReached'));
		expect(second.emitted('made')).toBeUndefined();
	});

	test('作る間：手順は 520ms ごとに「している」、480ms 後に「済んだ」。made の後に窓を閉じる', async () => {
		vi.useFakeTimers();
		create.mockResolvedValue(result);
		const { el, emitted } = mountDialogWithEmits({ status: { ...status, createdAt: null } });
		act(el, 'make').click();
		await vi.advanceTimersByTimeAsync(0);
		expect(el.querySelector('h2')?.textContent).toBe(i18nText('_start.makingTitle'));
		expect(el.textContent).toContain('はたすきーのノートと絵文字');
		expect(stepStates(el)).toEqual(['doing', 'wait', 'wait', 'wait']);
		await vi.advanceTimersByTimeAsync(480);
		expect(stepStates(el)).toEqual(['done', 'wait', 'wait', 'wait']);
		expect(el.querySelector('li[data-state="done"] i')?.className).toBe('ti ti-check');
		await vi.advanceTimersByTimeAsync(40);
		expect(stepStates(el)).toEqual(['done', 'doing', 'wait', 'wait']);
		expect(el.querySelector('li[data-state="doing"] i')?.className).toContain('ti ti-loader-2');
		await vi.advanceTimersByTimeAsync(3 * 520 + 480 - 520);
		expect(stepStates(el)).toEqual(['done', 'done', 'done', 'done']);
		expect(emitted('made')).toBeUndefined();
		await vi.advanceTimersByTimeAsync(ALL_STEPS_MS);
		expect(emitted('made')).toHaveLength(1);
		expect(emitted('closed')).toHaveLength(1);
		expect(create).toHaveBeenCalledTimes(1);
	});

	test('作るのに時間がかかるときは、終わるまで最後の手順を「している」のままにする', async () => {
		vi.useFakeTimers();
		const pending = deferred<HataskRecapResult>();
		create.mockReturnValue(pending.promise);
		const { el, emitted } = mountDialogWithEmits({ status: { ...status, createdAt: null } });
		act(el, 'make').click();
		await vi.advanceTimersByTimeAsync(ALL_STEPS_MS * 3);
		expect(stepStates(el)).toEqual(['done', 'done', 'done', 'doing']);
		expect(emitted('made')).toBeUndefined();
		// 作るのが決まる前に状態が読み直されても、作る間の形のまま
		hataskRecapStatus.value = { ...status, used: 2, remaining: 1 };
		await vi.advanceTimersByTimeAsync(0);
		expect(el.querySelector('h2')?.textContent).toBe(i18nText('_start.makingTitle'));
		pending.resolve(result);
		await vi.advanceTimersByTimeAsync(0);
		expect(stepStates(el)).toEqual(['done', 'done', 'done', 'done']);
		expect(emitted('made')).toBeUndefined();
		await vi.advanceTimersByTimeAsync(600);
		expect(emitted('made')?.[0]).toEqual([result]);
	});

	test('作っている途中なら（作る間に閉じて開き直したとき）、初めから作る間の形で開き、その作るに乗る', async () => {
		vi.useFakeTimers();
		const pending = deferred<HataskRecapResult>();
		creatingNow.mockReturnValue(true);
		create.mockReturnValue(pending.promise);
		// 開いたときの状態は、作り終わる前のもの
		const { el, emitted } = mountDialogWithEmits({ status: { ...status, createdAt: null, remaining: 3 } });
		expect(el.querySelector('h2')?.textContent).toBe(i18nText('_start.makingTitle'));
		expect(el.querySelector('[data-act="make"]')).toBeNull();
		// 新しく作るのではなく、作っている途中の Promise を受け取る（createHataskRecap は途中なら同じ Promise を返す）
		expect(create).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(0);
		expect(stepStates(el)).toEqual(['doing', 'wait', 'wait', 'wait']);
		pending.resolve(result);
		await vi.advanceTimersByTimeAsync(ALL_STEPS_MS);
		expect(emitted('made')?.[0]).toEqual([result]);
		expect(create).toHaveBeenCalledTimes(1);
	});

	test('作る形の窓を開いたまま状態が読み直されると、回数と形が新しい値になる', async () => {
		const el = mountDialog({ status: { ...status, createdAt: null, remaining: 3 } });
		expect(el.textContent).toContain('あと 3 回');
		// 前の窓で作っていたものができた
		hataskRecapStatus.value = { ...status, createdAt: '2026-12-15T12:04:00.000Z', used: 2, remaining: 1 };
		await nextTick();
		expect(el.querySelector('h2')?.textContent).toBe('2026 年の Recap');
		expect(el.textContent).toContain('あと 1 回');
		expect(el.textContent).toContain('12月15日 21:04');
		expect(el.querySelector('[data-act="view"]')).not.toBeNull();
		expect(el.querySelector('[data-act="make"]')).toBeNull();
		// 作った日が変わらなければ、形は変えずに回数だけ新しくする
		hataskRecapStatus.value = { ...status, createdAt: '2026-12-15T12:04:00.000Z', used: 3, remaining: 0 };
		await nextTick();
		expect(el.textContent).toContain('あと 0 回');
		expect(act(el, 'remake').disabled).toBe(true);
	});

	test('mode が make の窓は、状態が読み直されても作る形のまま、回数だけ新しくする', async () => {
		const el = mountDialog({ status, mode: 'make' });
		expect(el.textContent).toContain('あと 2 回');
		hataskRecapStatus.value = { ...status, createdAt: '2026-12-16T01:00:00.000Z', used: 3, remaining: 0 };
		await nextTick();
		expect(el.querySelector('h2')?.textContent).toBe('2026 年の Recap をつくる');
		expect(el.textContent).toContain('あと 0 回');
		expect(act(el, 'make').disabled).toBe(true);
	});

	test('上限：読み直した状態で「作った後」に戻り、回数は読み直した数を出す（自分で減らさない）', async () => {
		vi.useFakeTimers();
		// 作る前は 2 回残っていたが、サーバーではもう使い切っていた
		create.mockImplementation(async () => {
			hataskRecapStatus.value = { ...status, used: 3, remaining: 0 };
			throw apiError(LIMIT_REACHED);
		});
		const { el, emitted } = mountDialogWithEmits({ status, mode: 'make' });
		act(el, 'make').click();
		await vi.advanceTimersByTimeAsync(ALL_STEPS_MS);
		expect(el.querySelector('[role="alert"]')?.textContent).toBe(i18nText('_start.limitReached'));
		expect(el.querySelector('h2')?.textContent).toBe('2026 年の Recap');
		expect(el.textContent).toContain('あと 0 回');
		expect(act(el, 'remake').disabled).toBe(true);
		expect(act(el, 'view').disabled).toBe(false);
		expect(emitted('made')).toBeUndefined();
		expect(emitted('closed')).toBeUndefined();
	});

	test('期間の外：その字を出し、読み直した状態の形に戻る', async () => {
		vi.useFakeTimers();
		create.mockImplementation(async () => {
			hataskRecapStatus.value = { ...status, active: false, remaining: 0, createdAt: null };
			throw apiError(NOT_ACTIVE);
		});
		const { el } = mountDialogWithEmits({ status: { ...status, createdAt: null } });
		act(el, 'make').click();
		await vi.advanceTimersByTimeAsync(ALL_STEPS_MS);
		expect(el.querySelector('[role="alert"]')?.textContent).toBe(i18nText('_start.notActive'));
		expect(el.textContent).toContain('あと 0 回');
		expect(act(el, 'make').disabled).toBe(true);
	});

	test('通信の失敗：作れなかったと出し、回数は減らさずに作る形に戻る。もう一度押せば作り直せる', async () => {
		vi.useFakeTimers();
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		// 読み直しも失敗したので、置き場は前の値（窓を開いたときの状態）のまま
		hataskRecapStatus.value = { ...status, createdAt: null };
		create.mockRejectedValue(new TypeError('Failed to fetch'));
		const { el } = mountDialogWithEmits({ status: { ...status, createdAt: null } });
		act(el, 'make').click();
		await vi.advanceTimersByTimeAsync(ALL_STEPS_MS);
		expect(el.querySelector('[role="alert"]')?.textContent).toBe(i18nText('_start.failed'));
		expect(el.textContent).toContain('あと 2 回');
		expect(logged).toHaveBeenCalledTimes(1);
		logged.mockRestore();
		create.mockResolvedValue(result);
		act(el, 'make').click();
		await nextTick();
		expect(el.querySelector('[role="alert"]')).toBeNull();
		expect(create).toHaveBeenCalledTimes(2);
	});

	test('作る間に窓を閉じても、作るのは止めない。閉じた後に made は出さない', async () => {
		vi.useFakeTimers();
		const pending = deferred<HataskRecapResult>();
		create.mockReturnValue(pending.promise);
		const { el, app, emitted } = mountDialogWithEmits({ status: { ...status, createdAt: null } });
		act(el, 'make').click();
		// 手順の時刻は済み、作り終わるのを待っている所で閉じる
		await vi.advanceTimersByTimeAsync(ALL_STEPS_MS);
		expect(stepStates(el)).toEqual(['done', 'done', 'done', 'doing']);
		(el.querySelector('[data-test="dismiss"]') as HTMLButtonElement).click();
		await nextTick();
		expect(leave).toHaveBeenCalledTimes(1);
		expect(emitted('closed')).toHaveLength(1);
		pending.resolve(result);
		await vi.advanceTimersByTimeAsync(ALL_STEPS_MS);
		expect(emitted('made')).toBeUndefined();
		// 外した後に作り終わっても、何も出さず、落ちない
		app.unmount();
		mounted.splice(mounted.findIndex(m => m.app === app), 1);
		await vi.advanceTimersByTimeAsync(ALL_STEPS_MS);
		expect(emitted('made')).toBeUndefined();
		expect(vi.getTimerCount()).toBe(0);
	});

	test('作る間に外されたら、手順の時計を止め、作り終わっても何も出さない', async () => {
		vi.useFakeTimers();
		const pending = deferred<HataskRecapResult>();
		create.mockReturnValue(pending.promise);
		const unmount = (app: App<Element>) => {
			app.unmount();
			mounted.splice(mounted.findIndex(m => m.app === app), 1);
		};
		// 手順の途中で外す
		const early = mountDialogWithEmits({ status: { ...status, createdAt: null } });
		act(early.el, 'make').click();
		await vi.advanceTimersByTimeAsync(600);
		unmount(early.app);
		expect(vi.getTimerCount()).toBe(0);
		// 手順の時刻は済み、作り終わるのを待っている所で外す
		const late = mountDialogWithEmits({ status: { ...status, createdAt: null } });
		act(late.el, 'make').click();
		await vi.advanceTimersByTimeAsync(ALL_STEPS_MS);
		unmount(late.app);
		pending.resolve(result);
		// 外した後は、作り終わっても時計を足さない
		await vi.advanceTimersByTimeAsync(0);
		expect(vi.getTimerCount()).toBe(0);
		await vi.advanceTimersByTimeAsync(ALL_STEPS_MS);
		for (const d of [early, late]) {
			expect(d.emitted('made')).toBeUndefined();
			expect(d.emitted('closed')).toBeUndefined();
		}
		expect(vi.getTimerCount()).toBe(0);
	});

	test('作る間に外されたら、失敗しても何も出さない', async () => {
		vi.useFakeTimers();
		const pending = deferred<HataskRecapResult>();
		create.mockReturnValue(pending.promise);
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { el, app, emitted } = mountDialogWithEmits({ status: { ...status, createdAt: null } });
		act(el, 'make').click();
		await vi.advanceTimersByTimeAsync(600);
		app.unmount();
		mounted.splice(mounted.findIndex(m => m.app === app), 1);
		pending.reject(new TypeError('Failed to fetch'));
		await vi.advanceTimersByTimeAsync(ALL_STEPS_MS);
		expect(emitted('made')).toBeUndefined();
		expect(logged).not.toHaveBeenCalled();
		logged.mockRestore();
	});

	test('動きを切った人には、回る絵を回さない（印を付ける）', () => {
		const still = mountDialog({ status, motion: false });
		expect(still.querySelector('[data-reduced]')).not.toBeNull();
		const moving = mountDialog({ status, motion: true });
		expect(moving.querySelector('[data-reduced]')).toBeNull();
	});
});
