/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import rosepineMoon from '@@/themes/d-rosepinemoon.json5';
import type { Theme } from '@/theme.js';
import { contrast, parseColor, toHsl } from './hata-color.js';
import type { Rgba } from './hata-color.js';

vi.mock('@/os.js', () => ({ alert: vi.fn() }));

const { hataBuiltinTheme } = await import('./hata-builtin-themes.js');
const { hataExtraColors } = await import('./hata-misskey.js');
const { toMovedTheme } = await import('./theme-admit.js');
const { buildEditedTheme, createEditHistory, editedTokens, fixReadability, isEditDirty, isLightColor, paint, readabilityChecks, resetToAuto, startEdit } = await import('./theme-edit.js');

const col = (v: string): Rgba => parseColor(v) ?? [0, 0, 0, 1];
const sakura = hataBuiltinTheme('sakura');

describe('theme edit', () => {
	test('starts from the source colors', () => {
		const e = startEdit(sakura, { own: false, fix: true, customName: 'さくら カスタム' });
		expect(editedTokens(e).tokens).toEqual(sakura.hataLook.tokens);
		expect(editedTokens(e).extra).toEqual(hataExtraColors(sakura));
		expect(e.id).toBeNull();
		expect(e.name).toBe('さくら カスタム');
		expect(e.pattern).toBe(sakura.hataLook.pattern);
	});

	test('own themes keep their id and name', () => {
		const mine = { ...sakura, id: 'u1', name: 'わたしの' };
		const e = startEdit(mine, { own: true, fix: true, customName: 'x' });
		expect(e.id).toBe('u1');
		expect(e.name).toBe('わたしの');
	});

	test('four colors drive the rest', () => {
		const e = paint(startEdit(sakura, { own: false, fix: true, customName: '' }), 'accent', '#7a2bb0');
		const t = editedTokens(e).tokens;
		expect(t.accent).toBe('#7a2bb0');
		expect(Math.round(toHsl(col(t.accentSoft))[0])).toBe(Math.round(toHsl(col('#7a2bb0'))[0]));
		expect(contrast(col(t.onAccent), col(t.accent))).toBeGreaterThanOrEqual(4.5);
	});

	test('flipping the background flips panel and text', () => {
		const e0 = startEdit(sakura, { own: false, fix: true, customName: '' });
		const first = editedTokens(e0).tokens;
		const dark = paint(e0, 'bg', '#191919');
		const td = editedTokens(dark).tokens;
		expect(isLightColor(td.panel)).toBe(false);
		expect(isLightColor(td.text)).toBe(true);
		const back = editedTokens(paint(dark, 'bg', '#f5f5f5')).tokens;
		expect(back.panel).toBe(first.panel);
		expect(back.text).toBe(first.text);
	});

	test('manual colors win and can go back to auto', () => {
		const e0 = startEdit(sakura, { own: false, fix: true, customName: '' });
		const e = paint(e0, 'line', '#ff0000');
		expect(editedTokens(e).tokens.line).toBe('#ff0000');
		expect(editedTokens(resetToAuto(e, 'line')).tokens.line).toBe(editedTokens(e0).tokens.line);
		const h = paint(e0, 'hashtag', '#123456');
		expect(editedTokens(h).extra.hashtag).toBe('#123456');
	});

	test('painting does not change the given edit', () => {
		const e0 = startEdit(sakura, { own: false, fix: true, customName: '' });
		const snap = JSON.stringify(e0);
		paint(e0, 'accent', '#000000');
		paint(e0, 'line', '#000000');
		expect(JSON.stringify(e0)).toBe(snap);
	});

	test('undo and redo', () => {
		const h = createEditHistory();
		let e = startEdit(sakura, { own: false, fix: true, customName: '' });
		const states = [e];
		for (const c of ['#111111', '#222222', '#333333']) {
			h.push(e);
			e = paint(e, 'accent', c);
			states.push(e);
		}
		e = h.undo(e)!;
		e = h.undo(e)!;
		expect(e).toBe(states[1]);
		expect(h.canRedo.value).toBe(true);
		e = h.redo(e)!;
		expect(e).toBe(states[2]);
		h.push(e);
		expect(h.canRedo.value).toBe(false);
	});

	test('a drag is undone at once', () => {
		const h = createEditHistory();
		const e0 = startEdit(sakura, { own: false, fix: true, customName: '' });
		let e = e0;
		h.begin();
		for (const c of ['#111111', '#222222', '#333333']) {
			h.push(e);
			e = paint(e, 'accent', c);
		}
		h.end();
		expect(h.undo(e)).toBe(e0);
		expect(h.canUndo.value).toBe(false);
	});

	test('history keeps the last 60', () => {
		const h = createEditHistory();
		const e0 = startEdit(sakura, { own: false, fix: true, customName: '' });
		let e = e0;
		for (let i = 0; i < 61; i++) {
			h.push(e);
			e = paint(e, 'accent', `#0000${(i + 16).toString(16).padStart(2, '0')}`);
		}
		let n = 0;
		let x: typeof e | null = e;
		while ((x = h.undo(x!)) != null) n++;
		expect(n).toBe(60);
	});

	test('fix makes everything readable', () => {
		let e = startEdit(sakura, { own: false, fix: true, customName: '' });
		e = paint(e, 'bg', '#ffffff');
		e = paint(e, 'panel', '#ffffff');
		e = paint(e, 'text', '#aaaaaa');
		e = paint(e, 'accent', '#ffdd88');
		expect(readabilityChecks(editedTokens(e).tokens).some(c => c.ratio < 4.5)).toBe(true);
		const fixed = fixReadability(e);
		for (const c of readabilityChecks(editedTokens(fixed).tokens)) expect(c.ratio, c.key).toBeGreaterThanOrEqual(4.5);
	});

	test('dirty counts names, descriptions and pending code; going back is clean', () => {
		const e0 = startEdit(sakura, { own: false, fix: true, customName: '' });
		expect(isEditDirty(e0, e0)).toBe(false);
		expect(isEditDirty(e0, { ...e0, name: 'x' })).toBe(true);
		expect(isEditDirty(e0, { ...e0, desc: 'x' })).toBe(true);
		expect(isEditDirty(e0, { ...e0, codeDraft: '{}' })).toBe(true);
		const changed = paint(e0, 'line', '#ff0000');
		expect(isEditDirty(e0, changed)).toBe(true);
		expect(isEditDirty(e0, resetToAuto(changed, 'line'))).toBe(false);
		const accent = sakura.hataLook.tokens.accent;
		expect(isEditDirty(e0, paint(paint(e0, 'accent', '#000000'), 'accent', accent))).toBe(false);
	});

	test('editing a Misskey theme starts from the converted one', () => {
		const moon = rosepineMoon as Theme;
		const e = startEdit(moon, { own: false, fix: true, customName: '' });
		expect(editedTokens(e).tokens).toEqual(toMovedTheme(moon, { fix: true }).hataLook.tokens);
	});

	test('builds a Hataskey theme', () => {
		const e = paint(startEdit({ ...sakura, codeHighlighter: { base: 'one-dark-pro' } } as Theme, { own: false, fix: true, customName: 'n' }), 'accent', '#7a2bb0');
		const t = buildEditedTheme({ ...e, desc: 'd' }, { id: 'new1', author: '@a@h' });
		expect(t).toMatchObject({ id: 'new1', name: 'n', author: '@a@h', desc: 'd', base: 'light', codeHighlighter: { base: 'one-dark-pro' } });
		expect(t.hataLook).toMatchObject({ version: 1, look: null, pattern: e.pattern });
		expect(t.hataLook.tokens.accent).toBe('#7a2bb0');
		expect(t.props.accent).toBe('#7a2bb0');
		expect(buildEditedTheme(paint(e, 'bg', '#191919'), { id: 'x', author: '' }).base).toBe('dark');
	});
});
