/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { loadPrefs, savePrefs } from '../logic/prefs.js';
import { createPrefsWriter } from './live.js';
import { vStorage } from './prefs.js';
import type { VPrefs } from '../world-types.js';

const saved = () => loadPrefs(vStorage) as VPrefs;
/** ほかのタブ（や設定の画面）が書いた */
const elsewhere = (patch: Partial<VPrefs>) => savePrefs(vStorage, { ...saved(), ...patch });

afterEach(() => {
	vi.restoreAllMocks();
	window.localStorage.clear();
});

describe('createPrefsWriter', () => {
	test('変えた分だけを、保存されている値に重ねる', () => {
		const write = createPrefsWriter();
		const screen = saved();
		elsewhere({ volume: .3 });
		write(screen, { weather: 'snow' });
		expect(saved()).toMatchObject({ volume: .3, weather: 'snow' });
	});

	test('書けなかった分は次に書き直す。その間にほかで変えた鍵は、ほかの値を残す', () => {
		const write = createPrefsWriter();
		const screen = saved();
		const full = vi.spyOn(vStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
		write(screen, { sound: false, weather: 'snow' });
		full.mockRestore();
		elsewhere({ weather: 'sakura' });
		write({ ...screen, sound: false, weather: 'snow' }, { volume: .3 });
		expect(saved()).toMatchObject({ sound: false, weather: 'sakura', volume: .3 });
		// 書けたあとは、もう重ねない
		elsewhere({ sound: true });
		write({ ...screen, sound: false, weather: 'snow', volume: .3 }, { volume: .5 });
		expect(saved()).toMatchObject({ sound: true, weather: 'sakura', volume: .5 });
	});
});
