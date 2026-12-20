/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-19): boot.js が起動の最初に書く Hataskey の配色（--hl-*）。控え（localStorage の hataLookVars）は
// frontend の applyTheme が { userId, vars } の形で書く。いまの端末のアカウント（localStorage の account）と同じ人の控えだけを書く
// （アカウントを切り替えた直後に、前の人の配色で描かないため）。前の形（vars だけ）の控えは書かずに消す。

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';

const bootSource = readFileSync(resolve(process.cwd(), 'src/server/web/boot.js'), 'utf8');

function runBoot(items: Record<string, string>) {
	const store = new Map(Object.entries(items));
	const props = new Map<string, string>();
	const sandbox = {
		window: { location: { search: '' }, addEventListener: () => undefined },
		document: {
			readyState: 'loading',
			documentElement: { dataset: {}, style: { setProperty: (k: string, v: string) => void props.set(k, v) }, classList: { add: () => undefined } },
			head: { children: [], appendChild: () => undefined },
		},
		localStorage: {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => void store.set(k, v),
			removeItem: (k: string) => void store.delete(k),
		},
		navigator: { language: 'ja-JP' },
		LANGS: ['ja-JP'],
		CLIENT_ENTRY: 'scripts/boot.js',
		URLSearchParams,
		console,
	};
	runInNewContext(bootSource, sandbox);
	return { props, store };
}

const ACCOUNT = JSON.stringify({ id: 'me', token: 't' });
const VARS = { '--hl-bg': '#0E1117', 'color': 'red' };

describe('boot.js の Hataskey の配色', () => {
	test('今のアカウントの控えだけを書く', () => {
		const { props } = runBoot({ account: ACCOUNT, hataLookVars: JSON.stringify({ userId: 'me', vars: VARS }) });
		expect(props.get('--hl-bg')).toBe('#0E1117');
		expect(props.has('color')).toBe(false);
	});

	test('アカウントごとの控えから、今のアカウントの分だけを書く', () => {
		const users = { other: { '--hl-bg': '#FFFFFF' }, me: VARS };
		const { props, store } = runBoot({ account: ACCOUNT, hataLookVars: JSON.stringify({ users }) });
		expect(props.get('--hl-bg')).toBe('#0E1117');
		expect(props.has('color')).toBe(false);
		expect(store.has('hataLookVars')).toBe(true);
		const none = runBoot({ account: JSON.stringify({ id: 'third', token: 't' }), hataLookVars: JSON.stringify({ users }) });
		expect(none.props.has('--hl-bg')).toBe(false);
		expect(none.store.has('hataLookVars')).toBe(true);
	});

	test('ほかのアカウントの控えは書かない', () => {
		const { props, store } = runBoot({ account: ACCOUNT, hataLookVars: JSON.stringify({ userId: 'other', vars: VARS }) });
		expect(props.has('--hl-bg')).toBe(false);
		expect(store.has('hataLookVars')).toBe(true);
	});

	test('ログインしていなければ書かない', () => {
		const { props } = runBoot({ hataLookVars: JSON.stringify({ userId: 'me', vars: VARS }) });
		expect(props.has('--hl-bg')).toBe(false);
	});

	test('前の形の控えは書かずに消す', () => {
		const { props, store } = runBoot({ account: ACCOUNT, hataLookVars: JSON.stringify(VARS) });
		expect(props.has('--hl-bg')).toBe(false);
		expect(store.has('hataLookVars')).toBe(false);
	});

	test('壊れた控えは消す', () => {
		const { store } = runBoot({ account: ACCOUNT, hataLookVars: '{' });
		expect(store.has('hataLookVars')).toBe(false);
	});
});
