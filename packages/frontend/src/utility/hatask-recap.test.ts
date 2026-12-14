/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import fs from 'node:fs';
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import * as mfm from 'mfm-js';
import {
	HATASK_RECAP_SCENE_DURATIONS,
	HATASK_RECAP_SCENE_IDS,
	HATASK_RECAP_TITLE_ICONS,
	hataskRecapDisplayName,
	hataskRecapHashtag,
	hataskRecapNameGap,
	hataskRecapPeakIndex,
	hataskRecapPeriod,
	hataskRecapScenes,
	hataskRecapServerName,
	hataskRecapShowsMyUtage,
	hataskRecapShowsOriginNote,
	hataskRecapTextTokens,
	hataskRecapTileVisible,
	hataskRecapTitle,
	hataskRecapZoned,
} from './hatask-recap.js';
import type { HataskRecapPersonal, HataskRecapResult } from './hatask-recap.js';

const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const hours = Array.from({ length: 24 }, (_, i) => i + 1);

const full: HataskRecapResult = {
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

const zero: HataskRecapResult = {
	...full,
	personal: {
		...full.personal,
		notes: { total: 0, renotes: 0, replies: 0, months: months.map(() => 0), hours: hours.map(() => 0), weekend: 0 },
		reactions: { given: 0, top: null, received: 0 },
		utage: { succeeded: 0, failed: 0, blocked: 0 },
		features: [],
		todosDone: 0,
		flowers: { harvested: 0, species: 0, drops: 0, dropsFestival: 0 },
		login: { days: 0, longestStreak: 0, countedDays: 0 },
		hatady: { minutes: 0, booksFinished: 0 },
		together: { issues: 0, issuesSolved: 0, emojiRequests: 0, emojiApproved: 0 },
	},
};

function withPersonal(recap: HataskRecapResult, patch: Partial<HataskRecapPersonal>): HataskRecapResult {
	return { ...recap, personal: { ...recap.personal, ...patch } };
}

const status = { active: true, year: 2026, startsAt: '2026-12-14T15:00:00.000Z', endsAt: '2027-01-15T15:00:00.000Z', limit: 3, used: 0, remaining: 3, createdAt: null };

describe('hatask-recap', () => {
	test('場面は 20 あり、どれにも長さがある', () => {
		expect(HATASK_RECAP_SCENE_IDS).toHaveLength(20);
		for (const id of HATASK_RECAP_SCENE_IDS) expect(typeof HATASK_RECAP_SCENE_DURATIONS[id]).toBe('number');
		expect(HATASK_RECAP_SCENE_DURATIONS.summary).toBe(0);
		expect(HATASK_RECAP_SCENE_DURATIONS.title).toBe(7000);
	});

	test('すべての数字があれば 20 の場面を並びどおりに出す', () => {
		expect(hataskRecapScenes(full)).toEqual([...HATASK_RECAP_SCENE_IDS]);
	});

	test('本人の数字が 0 なら、全体の場面と表紙・ここから・称号・まとめだけ', () => {
		expect(hataskRecapScenes(zero)).toEqual(['cover', 'server-notes', 'server-hours', 'server-online', 'server-emoji', 'server-utage', 'server-flowers', 'newcomers', 'me', 'title', 'summary']);
	});

	test('片方だけの数字でも場面を出す', () => {
		expect(hataskRecapScenes(withPersonal(zero, { reactions: { given: 0, top: null, received: 5 } }))).toContain('my-emoji');
		expect(hataskRecapScenes(withPersonal(zero, { flowers: { harvested: 0, species: 0, drops: 3, dropsFestival: 0 } }))).toContain('my-flowers');
		expect(hataskRecapScenes(withPersonal(zero, { together: { issues: 0, issuesSolved: 0, emojiRequests: 2, emojiApproved: 0 } }))).toContain('together');
		expect(hataskRecapScenes(withPersonal(zero, { hatady: { minutes: 0, booksFinished: 1 } }))).toContain('hatady');
	});

	test('使った機能が 1 つでもあれば features と favorite を出す', () => {
		const s = hataskRecapScenes(withPersonal(zero, { features: [{ key: 'todo', days: 1 }] }));
		expect(s).toContain('features');
		expect(s).toContain('favorite');
		const none = hataskRecapScenes(withPersonal(zero, { features: [{ key: 'todo', days: 0 }] }));
		expect(none).not.toContain('features');
	});

	test('欄が無い・新しい版でも落ちず、読めない場面だけを抜く', () => {
		const v2 = { ...full, personal: { ...full.personal, version: 2, newThing: 1 }, global: { ...full.global, version: 2 } };
		expect(hataskRecapScenes(v2 as never)).toEqual([...HATASK_RECAP_SCENE_IDS]);
		const { hatady: _h, ...noHatady } = full.personal;
		expect(hataskRecapScenes({ ...full, personal: noHatady } as never)).not.toContain('hatady');
		const { activePeak: _a, ...noPeak } = full.global;
		expect(hataskRecapScenes({ ...full, global: noPeak } as never)).not.toContain('server-online');
		expect(() => hataskRecapScenes({ ...full, personal: null, global: undefined } as never)).not.toThrow();
	});

	test('宴の本人の行は、どれかが 0 でないときだけ', () => {
		expect(hataskRecapShowsMyUtage({ ...zero.personal, utage: { succeeded: 0, failed: 0, blocked: 0 } })).toBe(false);
		expect(hataskRecapShowsMyUtage({ ...zero.personal, utage: { succeeded: 0, failed: 0, blocked: 1 } })).toBe(true);
	});

	test('記録が途中からの注記は、記録が始まった年まで', () => {
		expect(hataskRecapShowsOriginNote('utage', 2026)).toBe(true);
		expect(hataskRecapShowsOriginNote('utage', 2027)).toBe(false);
		expect(hataskRecapShowsOriginNote('features', 2026)).toBe(true);
		expect(hataskRecapShowsOriginNote('todo', 2025)).toBe(true);
	});

	test('タイルは期間中で、作れるか作ったことがあるときだけ', () => {
		expect(hataskRecapTileVisible(status)).toBe(true);
		expect(hataskRecapTileVisible({ ...status, active: false })).toBe(false);
		expect(hataskRecapTileVisible({ ...status, limit: 0, remaining: 0 })).toBe(false);
		expect(hataskRecapTileVisible({ ...status, limit: 0, remaining: 0, createdAt: '2026-12-15T12:04:00.000Z' })).toBe(true);
	});

	test('期間の終わりは含まないので、前の日を出す（Asia/Tokyo）', () => {
		const p = hataskRecapPeriod(status)!;
		expect([p.start.month, p.start.day, p.end.month, p.end.day]).toEqual([12, 15, 1, 15]);
		expect(hataskRecapZoned('2026-08-24T13:00:00.000Z')).toMatchObject({ month: 8, day: 24, hour: 22 });
		expect(hataskRecapPeriod({ ...status, startsAt: null, endsAt: null })).toBeNull();
	});

	test('いちばん大きい所（同じなら先）、0 だけなら -1', () => {
		expect(hataskRecapPeakIndex([1, 3, 3])).toBe(1);
		expect(hataskRecapPeakIndex([0, 0])).toBe(-1);
		expect(hataskRecapPeakIndex([])).toBe(-1);
	});

	test('名前', () => {
		expect(hataskRecapServerName('  はたすきー ', 'h.example')).toBe('はたすきー');
		expect(hataskRecapServerName(null, 'h.example')).toBe('h.example');
		expect(hataskRecapDisplayName({ name: ' ', username: 'test' })).toBe('test');
		expect(hataskRecapNameGap('Hataskey')).toBe(' ');
		expect(hataskRecapNameGap('はたすきー')).toBe('');
	});

	test('名前のカスタム絵文字（:name: と :name@host:）は抜く', () => {
		expect(hataskRecapDisplayName({ name: 'とれはた:hatakyu_wave:', username: 'test' })).toBe('とれはた');
		expect(hataskRecapDisplayName({ name: ':a-b+c: とれはた  :x@remote.example:  さん', username: 'test' })).toBe('とれはた さん');
		expect(hataskRecapDisplayName({ name: ' Tole :smile:', username: 'test' })).toBe('Tole');
	});

	test('絵文字だけの名前は username に戻す', () => {
		expect(hataskRecapDisplayName({ name: ':hatakyu_wave:', username: 'test' })).toBe('test');
		expect(hataskRecapDisplayName({ name: ' :a: :b@h.example: ', username: 'test' })).toBe('test');
	});

	test('絵文字の形でないコロンは残す', () => {
		expect(hataskRecapDisplayName({ name: '時刻 12:30', username: 'test' })).toBe('時刻 12:30');
		expect(hataskRecapDisplayName({ name: 'a:b', username: 'test' })).toBe('a:b');
		expect(hataskRecapDisplayName({ name: ':ひらがな:', username: 'test' })).toBe(':ひらがな:');
	});

	test('ハッシュタグは mfm-js で 1 つのハッシュタグとして読まれる', () => {
		for (const [server, tag] of [['はたすきー', '#はたすきーRecap'], ['Hata skey!', '#HataskeyRecap'], ['「旗」・鯖', '#旗鯖Recap'], ['!!!', '#Recap']]) {
			expect(hataskRecapHashtag(server)).toBe(tag);
			expect(mfm.parse(tag)).toEqual([{ type: 'hashtag', props: { hashtag: tag.slice(1) } }]);
		}
	});

	test('文節の箱', () => {
		expect(hataskRecapTextTokens('いちばん/書いたのは /{n} 時台', { n: '23' })).toEqual([
			{ kind: 'box', text: 'いちばん' }, { kind: 'box', text: '書いたのは' }, { kind: 'text', text: ' ' }, { kind: 'box', text: '23 時台' },
		]);
		expect(hataskRecapTextTokens('今年、/{server}に\n来てくれた人', { server: 'Hataskey' })).toEqual([
			{ kind: 'box', text: '今年、' }, { kind: 'name', text: 'Hataskey' }, { kind: 'text', text: ' に' }, { kind: 'br' }, { kind: 'box', text: '来てくれた人' },
		]);
		expect(hataskRecapTextTokens('今年、/{server}に', { server: 'はたすきー' })).toEqual([
			{ kind: 'box', text: '今年、' }, { kind: 'name', text: 'はたすきー' }, { kind: 'text', text: 'に' },
		]);
		expect(hataskRecapTextTokens('{name}さんの/称号は…', { name: '<b>x</b>' })).toEqual([
			{ kind: 'name', text: '<b>x</b>' }, { kind: 'text', text: 'さんの' }, { kind: 'box', text: '称号は…' },
		]);
		expect(hataskRecapTextTokens('Notes written on {server}', { server: 'Hataskey' })).toEqual([
			{ kind: 'text', text: 'Notes written on ' }, { kind: 'name', text: 'Hataskey' },
		]);
	});

	test('名前の後ろの空白は、言語に関わらず「英数字の名前＋ASCII でない字」のときだけ', () => {
		expect(hataskRecapTextTokens('{server}的一年', { server: 'Hataskey' })).toEqual([
			{ kind: 'name', text: 'Hataskey' }, { kind: 'text', text: ' 的一年' },
		]);
		expect(hataskRecapTextTokens("{name}'s year", { name: 'Tole' })).toEqual([
			{ kind: 'name', text: 'Tole' }, { kind: 'text', text: "'s year" },
		]);
		expect(hataskRecapTextTokens('今年、/{server}に', { server: 'Hataskey' })).toEqual([
			{ kind: 'box', text: '今年、' }, { kind: 'name', text: 'Hataskey' }, { kind: 'text', text: ' に' },
		]);
		expect(hataskRecapTextTokens('{server}\nx', { server: 'Hataskey' })).toEqual([
			{ kind: 'name', text: 'Hataskey' }, { kind: 'br' }, { kind: 'text', text: 'x' },
		]);
	});

	test('称号のアイコンは 20 の称号すべてにある', () => {
		expect(Object.keys(HATASK_RECAP_TITLE_ICONS)).toHaveLength(20);
		expect(HATASK_RECAP_TITLE_ICONS.night).toBe('ti ti-moon');
	});

	test('知らない称号（新しい版のサーバーが足した称号）は、値を使わない mypace に寄せる', () => {
		expect(hataskRecapTitle({ id: 'night', value: 23 })).toEqual({ id: 'night', value: 23 });
		expect(hataskRecapTitle({ id: 'newcomer', value: null })).toEqual({ id: 'newcomer', value: null });
		expect(hataskRecapTitle({ id: 'stargazer', value: 9 })).toEqual({ id: 'mypace', value: null });
		// 継承した名前（toString など）は称号の id ではない
		expect(hataskRecapTitle({ id: 'toString', value: 1 })).toEqual({ id: 'mypace', value: null });
		// 称号の欄が無い・値が数でない形でも落ちない
		expect(hataskRecapTitle(undefined)).toEqual({ id: 'mypace', value: null });
		expect(hataskRecapTitle({ id: 'todo', value: Number.NaN })).toEqual({ id: 'todo', value: null });
	});

	test('Recap の部品と道具に書いた ti- の名前は、どれも Tabler 3.35.0 にある', () => {
		const css = fs.readFileSync(createRequire(import.meta.url).resolve('@tabler/icons-webfont/dist/tabler-icons.css'), 'utf8');
		const files = ['src/utility/hatask-recap.ts', ...globSync('src/components/hatask/recap/**/*.{vue,ts}'), 'src/utility/hatask-recap-card.ts'].filter(f => fs.existsSync(f));
		const names = new Set(files.flatMap(f => fs.readFileSync(f, 'utf8').match(/ti-[a-z0-9-]+/g) ?? []));
		for (const n of names) expect(css, n).toContain(`.${n}:before`);
	});
});
