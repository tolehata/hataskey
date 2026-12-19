/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';

vi.mock('@/os.js', () => ({ alert: vi.fn() }));

const { hataBuiltinTheme } = await import('@/theme/hata-builtin-themes.js');
const { hataExtraColors } = await import('@/theme/hata-misskey.js');
const { tokenAt } = await import('./token-at.js');

const sakura = hataBuiltinTheme('sakura');
const t = sakura.hataLook.tokens;
const extra = hataExtraColors(sakura);
const none = 'rgba(0, 0, 0, 0)';

describe('tokenAt', () => {
	test('picks background, panel, text and accent', () => {
		expect(tokenAt({ color: none, backgroundColor: t.bg, borderColor: none }, t, extra, 'fill')).toBe('bg');
		expect(tokenAt({ color: none, backgroundColor: t.panel, borderColor: none }, t, extra, 'fill')).toBe('panel');
		expect(tokenAt({ color: none, backgroundColor: t.accent, borderColor: none }, t, extra, 'fill')).toBe('accent');
		expect(tokenAt({ color: t.text, backgroundColor: none, borderColor: none }, t, extra, 'text')).toBe('text');
		expect(tokenAt({ color: t.muted, backgroundColor: none, borderColor: none }, t, extra, 'text')).toBe('muted');
		expect(tokenAt({ color: t.onAccent, backgroundColor: t.accent, borderColor: none }, t, extra, 'text')).toBe('onAccent');
	});

	test('reads rgb() and a soft accent over the panel', () => {
		const soft = t.accentSoft;
		expect(tokenAt({ color: none, backgroundColor: soft, borderColor: none }, t, extra, 'fill')).toBe('accentSoft');
		const hex = t.bg.replace('#', '');
		const rgb = `rgb(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(hex.slice(4, 6), 16)})`;
		expect(tokenAt({ color: none, backgroundColor: rgb, borderColor: none }, t, extra, 'fill')).toBe('bg');
	});

	test('nothing close gives null', () => {
		expect(tokenAt({ color: '#00ff00', backgroundColor: none, borderColor: none }, t, extra, 'text')).toBeNull();
		expect(tokenAt({ color: none, backgroundColor: '#00ff00', borderColor: none }, t, extra, 'fill')).toBeNull();
	});
});
