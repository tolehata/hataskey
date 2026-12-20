/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import JSON5 from 'json5';
import type { Theme } from '@/theme.js';

vi.mock('@/os.js', () => ({ alert: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: { id: 'u1', username: 'alice' } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: () => new Promise(() => undefined) }));

const { hataBuiltinTheme } = await import('./hata-builtin-themes.js');
const { editedTokens, paint, startEdit } = await import('./theme-edit.js');
const { applyCode, editCode, readThemeCodeAt, themeAuthor } = await import('./theme-edit-code.js');

const sakura = hataBuiltinTheme('sakura');
const meta = { id: 'new1', author: '@alice@example.com' };

describe('theme code', () => {
	test('round trip', () => {
		const e = paint(paint(startEdit(sakura, { own: false, fix: true, customName: 'n' }), 'accent', '#7a2bb0'), 'hashtag', '#123456');
		const code = editCode(e, meta);
		const read = readThemeCodeAt(code);
		expect(read.ok).toBe(true);
		const r = applyCode(startEdit(sakura, { own: false, fix: true, customName: 'other' }), code);
		if (!r.ok) throw new Error('not ok');
		expect(editedTokens(r.edit)).toEqual(editedTokens(e));
		expect(r.edit.name).toBe('n');
		expect(r.edit.codeDraft).toBeNull();
	});

	test('keeps unknown keys and codeHighlighter', () => {
		const src = { ...sakura, props: { x1: '#123456' }, codeHighlighter: { base: 'one-dark-pro' } } as Theme;
		const code = editCode(startEdit(src, { own: false, fix: true, customName: 'n' }), meta);
		const parsed = JSON5.parse(code);
		expect(parsed.props.x1).toBe('#123456');
		expect(parsed.codeHighlighter).toEqual({ base: 'one-dark-pro' });
		const r = applyCode(startEdit(sakura, { own: false, fix: true, customName: '' }), code);
		if (!r.ok) throw new Error('not ok');
		const again = JSON5.parse(editCode(r.edit, meta));
		expect(again.props.x1).toBe('#123456');
		expect(again.codeHighlighter).toEqual({ base: 'one-dark-pro' });
	});

	test('reports the line of a broken code', () => {
		expect(readThemeCodeAt('{ id: 1,\n name: }')).toEqual({ ok: false, reason: 'syntax', line: 2 });
	});

	test('rejects a broken hataLook', () => {
		const t = JSON5.parse(editCode(startEdit(sakura, { own: false, fix: true, customName: 'n' }), meta));
		t.hataLook.tokens.bg = 'nope';
		expect(readThemeCodeAt(JSON5.stringify(t))).toEqual({ ok: false, reason: 'format' });
		expect(readThemeCodeAt('{ id: "a" }')).toEqual({ ok: false, reason: 'format' });
	});

	test('rejects a huge file', () => {
		expect(readThemeCodeAt(' '.repeat(200_001))).toEqual({ ok: false, reason: 'tooLarge' });
	});

	test('broken code does not change the edit', () => {
		const e = startEdit(sakura, { own: false, fix: true, customName: 'n' });
		const r = applyCode(e, '{');
		expect(r.ok).toBe(false);
	});

	test('the author is the account at this server', () => {
		expect(themeAuthor()).toMatch(/^@alice@/);
	});
});
