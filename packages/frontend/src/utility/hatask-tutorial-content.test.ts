/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(2026-11-28): Hatask の案内（使い方／新しいところ）のページ一覧と文言。
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { load } from 'js-yaml';

vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
import { getHataskTutorialPages } from './hatask-tutorial-content.js';
import type { HataskTutorialKind } from './hatask-tutorial-content.js';

const ids = (kind: HataskTutorialKind, phone = false) => getHataskTutorialPages(kind, { phone }).map(page => `${page.id}:${page.scene}`);

describe('Hatask の案内のページ', () => {
	test('使い方は Today から設定までの7ページ', () => {
		expect(ids('initial')).toEqual(['today:today', 'todo:todo', 'calendar:calendar', 'records:records', 'garden:garden', 'apps:apps', 'settings:settings']);
	});

	test('新しいところはデザインから設定までの6ページ', () => {
		expect(ids('update')).toEqual(['design:design', 'home:home', 'nav:nav', 'plans:plans', 'feelings:feelings', 'settings:settings']);
	});

	test('スマホでも並びは同じ', () => {
		for (const kind of ['initial', 'update'] as const) expect(ids(kind, true)).toEqual(ids(kind));
	});

	test('どのページも label・title・description・figure・icon が空でない', () => {
		for (const kind of ['initial', 'update'] as const) for (const phone of [false, true]) {
			for (const page of getHataskTutorialPages(kind, { phone })) {
				for (const key of ['label', 'title', 'description', 'figure', 'icon'] as const) expect([kind, phone, page.id, key, page[key].trim().length > 0]).toEqual([kind, phone, page.id, key, true]);
				expect(page.icon).toMatch(/^ti ti-[a-z0-9-]+$/u);
			}
		}
	});

	test('スマホでは、操作の場所が違う文だけが替わる', () => {
		const diff = (kind: HataskTutorialKind) => {
			const desk = getHataskTutorialPages(kind), phone = getHataskTutorialPages(kind, { phone: true });
			return desk.flatMap((page, index) => (['title', 'description', 'note'] as const).filter(key => page[key] !== phone[index][key]).map(key => `${page.id}.${key}`));
		};
		expect(diff('initial')).toEqual(['apps.description']);
		expect(diff('update')).toEqual(['home.description', 'nav.description']);
		expect(getHataskTutorialPages('initial', { phone: true }).find(page => page.id === 'apps')?.description).toContain('下のナビ');
	});

	test('説明文は「、」「。」で割れても3行までにする（並べる言葉は「・」でつなぐ）', () => {
		// HyTutorial の phrases() と同じ割り方
		const phrases = (value: string) => value.match(/[^、。\n]+[、。]*[」』）】]*|[、。]+/gu) ?? [];
		// 陽性対照：言葉を「、」で並べた前の文は5行に割れる
		expect(phrases('テーマ、ホーム、通知、データの安全を、一つの画面で変えられます')).toHaveLength(5);
		for (const kind of ['initial', 'update'] as const) for (const phone of [false, true]) {
			for (const page of getHataskTutorialPages(kind, { phone })) {
				for (const key of ['description', 'note'] as const) expect([page.id, key, phrases(page[key]).length <= 3]).toEqual([page.id, key, true]);
			}
		}
	});

	test('4言語とも同じ項目がそろっていて、空がない', () => {
		const keys = (value: unknown, path = ''): string[] => typeof value === 'object' && value != null ? Object.entries(value).flatMap(([key, child]) => keys(child, `${path}.${key}`)) : [path + (value === '' ? '（空）' : '')];
		const tutorial = (lang: string) => (load(readFileSync(`${process.cwd()}/../../locales/${lang}.yml`, 'utf8')) as { _hata: { _hatask: { _tutorial: unknown } } })._hata._hatask._tutorial;
		const ja = keys(tutorial('ja-JP'));
		// 陽性対照：空の文字列は印が付く
		expect(keys({ a: '' })).toEqual(['.a（空）']);
		expect(ja.length).toBeGreaterThan(70);
		expect(ja.some(key => key.endsWith('（空）'))).toBe(false);
		for (const lang of ['en-US', 'zh-CN', 'zh-TW']) expect([lang, keys(tutorial(lang))]).toEqual([lang, ja]);
	});
});
