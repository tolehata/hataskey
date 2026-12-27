/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 起動の JS に入っている物を途中で import() し直すと、中継のファイルを 1 本ずつ順に待ち、往復の分だけ画面が遅れる

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const source = (path: string) => readFileSync(resolve(process.cwd(), 'src', path), 'utf8');

describe('起動の途中で 1 本ずつ読みに行かない', () => {
	test('共通の起動処理は、途中で部品を await して読まない', () => {
		expect(source('boot/common.ts')).not.toMatch(/await import\(/);
	});

	test('main-boot が待って読むのは、選んだ UI と季節の演出だけ', () => {
		const paths = Array.from(source('boot/main-boot.ts').matchAll(/await import\('([^']+)'\)/g), match => match[1]);
		expect(paths.filter(path => !path.startsWith('@/ui/') && path !== '@/utility/snowfall-effect.js')).toEqual([]);
	});

	test('concrnt の runtime は待たずに始める。どの UI の起動にも accounts.ts から入っているので、量は増えない', () => {
		const boot = source('boot/main-boot.ts');
		expect(boot).toContain('if ($i) void initializeConcrnt();');
		// common() が古い接続先を掃除したあとに始める順番は変えない
		expect(boot.indexOf('startExternalNotificationStream();')).toBeLessThan(boot.indexOf('void initializeConcrnt();'));
		expect(boot).toMatch(/import \{ initializeConcrnt \} from '@\/utility\/concrnt\/runtime\.js';/);
		expect(source('accounts.ts')).toMatch(/^import \{[^}]*\} from '@\/utility\/concrnt\/runtime\.js';/m);
	});

	test('アイコンの CSS は、HTML の link に無いときのために frontend でも読む', () => {
		expect(source('_boot_.ts')).toContain("await import('icons-subsetter/built/tabler-icons-frontend.css');");
	});
});

describe('使うまで要らない部品を起動の JS に入れない', () => {
	test.each([
		['components/MkHataskeyNotificationToasts.vue', '@/components/MkHataskeyNotificationToast.vue'],
		['utility/weather-effect-manager.ts', '@/utility/weather-effect-create.js'],
		['utility/weather-effect-manager.ts', '@/utility/weather-effect.js'],
		['composables/use-uploader.ts', '@misskey-dev/browser-image-resizer'],
		['composables/use-uploader.ts', '@/utility/watermark.js'],
		['utility/concrnt/crosspost.ts', './cfm.js'],
		['utility/concrnt/cfm-text.ts', '@concrnt/cfm'],
	])('%s は %s を分けて読む', (path, target) => {
		const imports = Array.from(source(path).matchAll(/^import (?!type )[^;]*?from '([^']+)';/gm), match => match[1]);
		expect(imports).not.toContain(target);
	});
});

describe('設定の検索の本体を起動の JS に入れない', () => {
	test.each(['components/global/SearchMarker.vue', 'components/settings-redesign/SettingsControlRelated.vue'])('%s は、関連する設定を引く関数だけを読む', path => {
		const text = source(path);
		expect(text).toContain("import { getRelatedSettingsV2 } from '@/utility/settings-search-v2-related.js';");
		expect(text).not.toMatch(/^import (?!type )[^;]*from '@\/utility\/settings-search-v2\.js';/m);
	});

	test('切り出したファイルは型しか読まない', () => {
		expect(source('utility/settings-search-v2-related.ts')).not.toMatch(/^import (?!type )/m);
	});
});
