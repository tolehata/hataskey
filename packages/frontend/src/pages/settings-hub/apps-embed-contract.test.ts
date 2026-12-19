/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

// 「Hataskeyアプリ」の板と、板の中にそのまま描くアプリの部品。設定画面の右の枠・窓・デッキの列の中に収まり、
// 設定画面のテーマの色で描く（以前の埋め込みの窓は、窓の中で固定・独自のスクロール・色の上書きをして崩れていた）
const files = [
	'src/pages/settings-hub/panels/HataskDataPanel.vue',
	'src/pages/settings-hub/panels/HatagoesHomePanel.vue',
	'src/pages/settings-hub/panels/HatagoesPinsPanel.vue',
	'src/pages/settings-hub/panels/HatagoesNavPanel.vue',
	'src/pages/settings-hub/panels/HataFeedProjectPanel.vue',
	'src/pages/settings-hub/panels/AppTutorialsPanel.vue',
	'src/pages/settings-hub/panels/HataskTutorialsPanel.vue',
	'src/pages/settings-hub/panels/HatadyTutorialsPanel.vue',
	'src/pages/settings-hub/panels/HataFeedTutorialsPanel.vue',
	'src/components/HataFeedProjectSettings.vue',
];

const banned: Record<string, RegExp> = {
	'枠の端に固定しない': /position:\s*fixed/,
	'自分でスクロールしない': /overflow(-[xy])?:\s*(auto|scroll)/,
	'テーマの色を定義しない': /--(hl|MI_THEME)-[\w-]+\s*:/,
};

const styles = (file: string) => [...readFileSync(resolve(file), 'utf8').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n');

describe('アプリの設定の板の描き方の決まり', () => {
	test('調べる対象がある', () => {
		for (const file of files) expect(() => readFileSync(resolve(file)), file).not.toThrow();
	});

	test.each(Object.entries(banned))('%s', (_, pattern) => {
		expect(files.filter(file => pattern.test(styles(file)))).toEqual([]);
	});
});
