/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test } from 'vitest';
import { hataHk3Style } from './hata-hk3-bridge.js';
import { HATA_LOOK_THEMES, HATA_LOOK_TOKENS } from './hata-look.js';

describe('UI S colours inside the new home', () => {
	test('every theme hands its accent, card colour and text colour to UI S', () => {
		for (const theme of HATA_LOOK_THEMES) {
			const style = hataHk3Style(theme);
			expect(style['--hk3-accent']).toBe(HATA_LOOK_TOKENS[theme].accent);
			expect(style['--hk3-bg']).toBe(HATA_LOOK_TOKENS[theme].panel);
			expect(style['--hk3-text']).toBe(HATA_LOOK_TOKENS[theme].text);
			expect(style['--hk3-ui-scale']).toBe('1');
		}
	});

	test('light themes use the light UI S palette, dark themes the dark one', () => {
		expect(hataHk3Style('day')['color-scheme']).toBe('light');
		expect(hataHk3Style('hinata')['color-scheme']).toBe('light');
		expect(hataHk3Style('night')['color-scheme']).toBe('dark');
		expect(hataHk3Style('noel')['color-scheme']).toBe('dark');
	});

	test('existing Misskey parts shown inside also follow the theme', () => {
		const style = hataHk3Style('sakura');
		expect(style['--MI_THEME-accent']).toBe(HATA_LOOK_TOKENS.sakura.accent);
		expect(style['--MI_THEME-fg']).toBe(HATA_LOOK_TOKENS.sakura.text);
	});
});
