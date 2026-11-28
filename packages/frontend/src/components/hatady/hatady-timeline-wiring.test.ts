/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

// ⚠️new URL(..., import.meta.url) は Vite が書き換えるので使わない（CLAUDE.md）。process.cwd() 基準
const read = (path: string) => readFileSync(resolve(process.cwd(), 'src', path), 'utf8');
const tag = (source: string, name: string) => [...source.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))].map(match => match[0]);

// 旗鯖fork(2026-11-26 キャンバス HatadyTimelineUIS* / UI*・版 192): 絞り込みを上のナビの2段目へ（組み込み先の確認）
describe('Hatady タイムラインの2段目の組み込み', () => {
	test('Hataskey UI S：PC はタイムラインの見出しの帯（更新つき）、スマホはタブの帯の下。一覧は同じ絞り込みを見る', () => {
		const source = read('components/hataskey3/Hk3Timeline.vue');
		const bars = tag(source, 'HatadyTimelineFilterBar');
		expect(bars).toHaveLength(2);
		const band = bars.find(bar => bar.includes('layout="band"'))!;
		expect(band).toContain('v-if="!compact && isHatadyTab"');
		expect(band).toContain('refresh');
		expect(band).toContain('@refresh="hatadyTimelineRef?.reloadTimeline()"');
		const row = bars.find(bar => bar.includes('layout="row"'))!;
		expect(row).toContain('v-if="compact && isHatadyTab"');
		expect(row).toContain('labels="short"');
		for (const bar of bars) expect(bar).toContain(':filter="hatadyFilter"');
		expect(tag(source, 'MkHatadyTimeline')[0]).toContain(':filter="hatadyFilter"');
		// スマホの2段目はタブの帯（mobileNavbar）のすぐ後ろ
		expect(source.indexOf(row)).toBeGreaterThan(source.indexOf('data-mobile-navbar'));
	});

	test('Hataskey UI：タブのピルの下（同じ縦の並び）に入れ、Hatady のタブのときはタイムラインを2段目のぶん下げる', () => {
		const source = read('ui/simple.vue');
		const bar = tag(source, 'HatadyTimelineFilterBar');
		expect(bar).toHaveLength(1);
		expect(bar[0]).toContain('v-if="hatadyBarShown"');
		expect(bar[0]).toContain(':filter="hatadyFilter"');
		expect(bar[0]).toContain("variant=\"ui\"");
		expect(tag(source, 'MkHatadyTimeline')[0]).toContain(':filter="hatadyFilter"');
		// タブのピルの入れ物（topPillFrame）の後ろ、リストの選択（timelinePicker）の前
		const at = source.indexOf(bar[0]);
		expect(at).toBeGreaterThan(source.indexOf('$style.topPillFrame'));
		expect(at).toBeLessThan(source.indexOf(':class="$style.timelinePicker"'));
		expect(source).toContain(':data-hatady-bar="hatadyBarShown ? \'on\' : undefined"');
		expect(source).toContain(".timelineContainer[data-hatady-bar='on'] { padding-top:calc(124px + env(safe-area-inset-top,0px)); }");
		expect(source).toMatch(/const hatadyBarShown = computed\(\(\) => isHatadyTab\.value && !isPageView\.value && !deckActive\.value && !mobileNotificationOnly\.value\);/);
	});
});
