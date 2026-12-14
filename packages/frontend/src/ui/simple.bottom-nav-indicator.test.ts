/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, it } from 'vitest';
import source from './simple.vue?raw';

const row = (() => {
	const start = source.indexOf('<div :class="$style.bottomNavRow">');
	return source.slice(start, source.indexOf('</div>', source.indexOf('</template>', start)));
})();

describe('Hataskey UI の下のナビバーで選んだボタンの丸', () => {
	it('選ばれうるボタンに、navActive と同じ判定の鍵を付ける', () => {
		const pairs: [string, string][] = [
			['search', 'navbarSearchOpen || isSearchPage'],
			['home', 'isHomeTL'],
			['notifications', 'isNotifPage'],
			['hatagoes', 'isHataGoesPage && !isHataFeedPage'],
			['hatafeed', 'isHataFeedPage'],
		];
		for (const [id, condition] of pairs) {
			expect(row).toMatch(new RegExp(`\\[\\$style\\.navActive\\]: ${condition.replace(/[|&!]/g, '\\$&')} \\}\\]" data-bottom-nav="${id}"`));
		}
		// 判定の順は、はたフィードをはたごーより先に見る（はたフィードの間は、はたごーを選ばない）
		const script = source.slice(source.indexOf('const activeBottomNav'), source.indexOf('useHataNavIndicator({\n\tindicator: bottomNavIndicatorEl'));
		expect(script.indexOf("'hatafeed'")).toBeLessThan(script.indexOf("'hatagoes'"));
	});

	it('丸はボタンの列の中に 1 つだけ置き、ボタンごとの背景は塗らない', () => {
		expect(row.match(/ref="bottomNavIndicatorEl"/g)).toHaveLength(1);
		expect(source).not.toMatch(/\.bottomBar(?:Dark|Light) \.navActive \{ background/);
		expect(source).toMatch(/\.bottomNavRow \{ position:relative; isolation:isolate; \}/);
		expect(source).toMatch(/\.bottomNavIndicator \{[^}]*z-index:-1/);
	});
});
