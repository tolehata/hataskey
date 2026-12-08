/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ＋の追加メニューのつなぎ（モック main.js 1350〜1375 行の pickAdd・createAddSheet、ui/add-sheet.js の開け閉め、1297〜1310 行の closePopups）。
// 項目は logic/add-menu.js の並び（今いるページの項目が先頭）で、字は locales。ノートは浮かぶ投稿欄、ほかはそのページへ回って
// （今いるならそのまま）、着いたら本物の作成（外枠の create(app, kind) と同じ値）を板の口へ渡す。
// 開いている間は Esc の積み重ね（esc.ts）に入り、どの道で閉じても抜ける。ページを離れた・扉が閉まり始めた・階が変わったら閉じる。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { nextTick } from 'vue';
import locales from '../../../../../../locales/index.js';
import { createEmitter } from '../world-events.js';
import { escStack } from '../esc.js';
import { PAGE_PATHS } from '../pages.js';
import { ADD_CREATE, ADD_ESC_ID, addItems, useAddFlow } from './add-flow.js';
import type { VRingEntry, VWorldEvents } from '../world-types.js';
import { updateI18n } from '@/i18n.js';

const JAPANESE = /[぀-ヿ㐀-鿿]/;

const fire: VRingEntry = { uid: 'fire', kind: 'fire' };
const cal: VRingEntry = { uid: 'cal', kind: 'cal' };
const todo: VRingEntry = { uid: 'todo', kind: 'todo' };
const meal: VRingEntry = { uid: 'meal', kind: 'meal' };

/** 何度か待つ（作成は描けた次の時機に渡す） */
async function flush() {
	for (let i = 0; i < 4; i++) await nextTick();
}

beforeEach(() => {
	updateI18n(locales['ja-JP']);
});

describe('addItems（項目と字）', () => {
	test('今いるページの項目が先頭、残りは本物の順のまま（ノートは最後）。字と絵はモックと同じ', () => {
		const items = addItems('meal');
		expect(items.map(item => item.id)).toEqual(['meal', 'cooking', 'event', 'todo', 'mood', 'flower', 'note']);
		expect(items[0]).toEqual({ id: 'meal', icon: 'soup', kind: 'meal', label: 'ごはんを記録', desc: '朝・昼・夜' });
		expect(addItems('home').map(item => [item.label, item.desc, item.icon])).toEqual([
			['予定を追加', 'カレンダーに 1 件', 'calendar-plus'],
			['ToDo を書く', '今日のタスク', 'checkbox'],
			['きもちを記録', 'いまの気分', 'mood-smile'],
			['ごはんを記録', '朝・昼・夜', 'soup'],
			['料理を記録', '作ったレシピから', 'tools-kitchen-2'],
			['おはなの様子を見る', '育成の記録', 'flower'],
			['ノートを書く', 'タイムラインに投稿', 'pencil'],
		]);
	});

	test('英語の設定では、名前も説明も日本語にならない（移した .js の日本語は出さない）', () => {
		updateI18n(locales['en-US']);
		const items = addItems('cal');
		expect(items[0]).toMatchObject({ id: 'event', label: 'Add event', desc: 'One calendar event' });
		for (const item of items) {
			expect(item.label).not.toMatch(JAPANESE);
			expect(item.desc).not.toMatch(JAPANESE);
		}
	});

	test('本物の作成へ渡す値は、外枠の create(app, kind) と同じ（おはなは garden、料理は cooking）。ノートは作成ではない', () => {
		expect(ADD_CREATE).toEqual({
			event: { app: 'hatask', kind: 'event' },
			todo: { app: 'hatask', kind: 'todo' },
			mood: { app: 'hatask', kind: 'mood' },
			meal: { app: 'hatask', kind: 'meal' },
			cooking: { app: 'hatask', kind: 'cooking' },
			flower: { app: 'hatask', kind: 'garden' },
		});
	});
});

describe('useAddFlow（開け閉め・選ぶ・着いたら作る）', () => {
	let events: ReturnType<typeof createEmitter<VWorldEvents>>;
	let state: { ring: VRingEntry[]; current: string | null };
	let openComposer: ReturnType<typeof vi.fn<() => void>>;
	let openRoute: ReturnType<typeof vi.fn<(path: string) => void>>;
	let create: ReturnType<typeof vi.fn<(uid: string, app: string, kind: string) => boolean>>;
	let flow: ReturnType<typeof useAddFlow>;

	beforeEach(() => {
		events = createEmitter<VWorldEvents>();
		state = { ring: [fire, cal, todo, meal], current: 'fire' };
		openComposer = vi.fn();
		openRoute = vi.fn();
		create = vi.fn(() => true);
		flow = useAddFlow({
			world: { events },
			ring: () => state.ring,
			current: () => state.current,
			openComposer,
			openRoute,
			create,
		});
	});
	afterEach(() => {
		flow.dispose();
	});

	/** 景色がそのページで止まった */
	function settle(uid: string) {
		state.current = uid;
		events.emit('pageSettled', { uid });
	}

	test('開くと今いるページの項目で並べ、Esc の積み重ねに入る。もう一度（toggle）で閉じて抜ける', () => {
		settle('meal');
		const before = escStack.size;
		flow.toggle();
		expect(flow.open.value).toBe(true);
		expect(flow.items.value.map(item => item.id).slice(0, 2)).toEqual(['meal', 'cooking']);
		expect(escStack.size).toBe(before + 1);
		flow.toggle();
		expect(flow.open.value).toBe(false);
		expect(flow.focusBack.value).toBe(true);
		expect(escStack.size).toBe(before);
	});

	test('Esc（積み重ねの closer）で閉じたら、＋へフォーカスを返す印を立てる', () => {
		flow.show();
		expect(escStack.handle()).toBe(true);
		expect(flow.open.value).toBe(false);
		expect(flow.focusBack.value).toBe(true);
	});

	test('ページを離れた・扉が閉まり始めた・階が変わったら、フォーカスを動かさずに閉じ、積み重ねから抜ける', () => {
		const before = escStack.size;
		for (const leave of [
			() => events.emit('pageLeave', { uid: 'fire' }),
			() => events.emit('rideStarted', { to: 2, boot: false }),
			() => events.emit('floorArrived', { floor: 1, quiet: false }),
		]) {
			flow.show();
			expect(escStack.size).toBe(before + 1);
			leave();
			expect(flow.open.value).toBe(false);
			expect(flow.focusBack.value).toBe(false);
			expect(escStack.size).toBe(before);
		}
	});

	test('「ノートを書く」は閉じてから浮かぶ投稿欄を開く（ページは移らない）', () => {
		flow.show();
		flow.pick('note');
		expect(flow.open.value).toBe(false);
		expect(flow.focusBack.value).toBe(false);
		expect(openComposer).toHaveBeenCalledTimes(1);
		expect(openRoute).not.toHaveBeenCalled();
		expect(create).not.toHaveBeenCalled();
	});

	test('ほかの項目は、そのページへ回り（openRoute に PAGE_PATHS）、着いたら（pageSettled）その板の口へ本物の作成を渡す', async () => {
		settle('fire');
		flow.show();
		flow.pick('event');
		expect(flow.open.value).toBe(false);
		expect(openRoute).toHaveBeenCalledWith(PAGE_PATHS.cal);
		await flush();
		expect(create).not.toHaveBeenCalled();
		settle('cal');
		await flush();
		expect(create).toHaveBeenCalledWith('cal', 'hatask', 'event');
		// 1 度だけ（そのあとまた止まっても作り直さない）
		settle('cal');
		await flush();
		expect(create).toHaveBeenCalledTimes(1);
	});

	test('輪にない種類は、route-flow が開く臨時のページに着いたら作る', async () => {
		settle('fire');
		flow.pick('flower');
		expect(openRoute).toHaveBeenCalledWith(PAGE_PATHS.flowers);
		state.ring = [fire, { uid: 'tmp-1', kind: 'flowers', temp: true, app: null, name: null, from: 'fire' }, cal];
		settle('tmp-1');
		await flush();
		expect(create).toHaveBeenCalledWith('tmp-1', 'hatask', 'garden');
	});

	test('今いるページの項目なら、回らずにその場で作る', async () => {
		settle('meal');
		flow.show();
		flow.pick('cooking');
		await flush();
		expect(openRoute).not.toHaveBeenCalled();
		expect(create).toHaveBeenCalledWith('meal', 'hatask', 'cooking');
	});

	test('着く前に別のページで止まった・扉が閉まり始めたら、作るのをやめる', async () => {
		settle('fire');
		flow.pick('todo');
		settle('meal');
		settle('todo');
		await flush();
		expect(create).not.toHaveBeenCalled();
		flow.pick('mood');
		events.emit('rideStarted', { to: 2, boot: false });
		state.ring = [fire, { uid: 'mood', kind: 'mood' }];
		settle('mood');
		await flush();
		expect(create).not.toHaveBeenCalled();
	});

	test('板がまだ描けていない（口がない）ときは、描けるまで少し待って渡す', async () => {
		let ready = false;
		create.mockImplementation(() => ready);
		settle('fire');
		flow.pick('todo');
		settle('todo');
		await nextTick();
		ready = true;
		await flush();
		expect(create).toHaveBeenLastCalledWith('todo', 'hatask', 'todo');
		expect(create.mock.results.at(-1)!.value).toBe(true);
	});

	test('createOn（集中タイマーの「記録する」）：その種類のページへ回って、着いたらその作成を渡す', async () => {
		settle('cal');
		flow.createOn('hatady', 'hatady', 'activity');
		expect(openRoute).toHaveBeenCalledWith(PAGE_PATHS.hatady);
		state.ring = [fire, cal, { uid: 'hatady', kind: 'hatady' }];
		settle('hatady');
		await flush();
		expect(create).toHaveBeenCalledWith('hatady', 'hatady', 'activity');
	});

	test('dispose で聞き手を外し、開いていれば積み重ねから抜ける。待っていた作成もやめる', async () => {
		const before = escStack.size;
		settle('fire');
		flow.pick('todo');
		flow.show();
		flow.dispose();
		expect(escStack.size).toBe(before);
		expect(flow.open.value).toBe(false);
		settle('todo');
		await flush();
		expect(create).not.toHaveBeenCalled();
	});

	test('開いている間に開き直しても、積み重ねに 2 回入らない', () => {
		const before = escStack.size;
		flow.show();
		flow.show();
		expect(escStack.size).toBe(before + 1);
		expect(ADD_ESC_ID).toBe('add-sheet');
	});
});
