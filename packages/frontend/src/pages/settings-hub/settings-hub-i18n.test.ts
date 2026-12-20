/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 新しい設定画面の訳（_hata._settingsHub）が、このフォークで書く 4 つの言語でそろっているか。
// 以前の画面の SettingsRedesignI18n.test.ts は、以前の画面と一緒に消える

import fs from 'node:fs';
import path from 'node:path';
import { load as loadYaml } from 'js-yaml';
import { describe, expect, test } from 'vitest';

type Tree = { [key: string]: string | Tree };

const LOCALES = ['ja-JP', 'en-US', 'zh-CN', 'zh-TW'] as const;

function flatten(tree: Tree, prefix = ''): Map<string, string> {
	const out = new Map<string, string>();
	for (const [key, value] of Object.entries(tree)) {
		const at = prefix === '' ? key : `${prefix}.${key}`;
		if (typeof value === 'string') out.set(at, value);
		else for (const [k, v] of flatten(value, at)) out.set(k, v);
	}
	return out;
}

function hub(locale: string): Map<string, string> {
	const root = loadYaml(fs.readFileSync(path.resolve(process.cwd(), `../../locales/${locale}.yml`), 'utf8')) as { _hata?: { _settingsHub?: Tree } };
	const tree = root._hata?._settingsHub;
	if (tree == null) throw new Error(`missing _hata._settingsHub in ${locale}`);
	return flatten(tree);
}

const placeholders = (value: string) => [...value.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/gu)].map(m => m[1]).sort();

const base = hub('ja-JP');

describe('新しい設定画面の訳', () => {
	test('日本語の鍵がある', () => {
		expect(base.size).toBeGreaterThan(100);
	});

	test.each(LOCALES.filter(locale => locale !== 'ja-JP'))('%s は日本語と同じ鍵と差し込み口を持ち、空の訳が無い', locale => {
		const other = hub(locale);
		expect([...other.keys()].filter(key => !base.has(key)), 'extra').toEqual([]);
		expect([...base.keys()].filter(key => !other.has(key)), 'missing').toEqual([]);
		for (const [key, value] of base) {
			expect(placeholders(other.get(key)!), key).toEqual(placeholders(value));
			expect(other.get(key)!.trim(), key).not.toBe('');
		}
	});
});
