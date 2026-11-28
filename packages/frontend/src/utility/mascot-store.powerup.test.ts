/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(マスコットのパワーアップ): ストアが新しい項目を運び、無ければ今と同じ動きになること。

import { afterEach, expect, test, vi } from 'vitest';
import { activeBubbleStyle, activePostFormDeco, announceMessage, currentExpression, currentPhrase, defaultDisplaySettings, mascotData } from './mascot-store.js';
import { DEFAULT_BUBBLE_STYLE } from './mascot-options.js';
import type { MascotCharacter } from './mascot-store.js';

vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(), set: vi.fn(), del: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _hata: { _mascotSettings: {} } }, tsx: { _hata: { _mascotSettings: {} } } } }));

afterEach(() => {
	mascotData.value = null;
	announceMessage.value = null;
	currentPhrase.value = null;
});

function use(character: MascotCharacter) {
	mascotData.value = { characters: [character], activeCharacterId: character.id, showName: false, updatedAt: 1 };
	currentPhrase.value = character.phrases[0] ?? null;
}

const legacy: MascotCharacter = {
	id: 'cat', name: 'cat',
	expressions: [{ id: 'normal', label: '', url: '/normal.png', driveFileId: null }],
	phrases: [{ id: 'hello', text: 'こんにちは', expressionId: 'normal' }],
	notifyExpression: { url: '/notify.png' },
};

test('the display settings add the new options with values that change nothing', () => {
	expect(defaultDisplaySettings).toMatchObject({
		floatingOutlineWidth: 0, floatingOutlineColor: '#ffffff',
		eyeFollowDesktop: true, eyeFollowMobile: true, eyeReturnSec: 3,
		postFormDecoDesktop: true, postFormDecoMobile: false,
	});
	// 既存の既定値は変えない
	expect(defaultDisplaySettings).toMatchObject({
		floatingBackdropOpacity: 0.25, floatingBackdropColor: '#000000', floatingFlip: false, floatingOpacity: 1,
		floatingEnabledDesktop: true, floatingEnabledMobile: false, idleMinSec: 5, idleMaxSec: 12, notifyDurationSec: 3,
	});
});

test('a character saved before the power-up gets the default bubble and no decoration', () => {
	use(legacy);
	expect(activeBubbleStyle.value).toEqual(DEFAULT_BUBBLE_STYLE);
	expect(activePostFormDeco.value).toBeNull();
	expect(currentExpression.value?.bubbleShape).toBeUndefined();
	expect(currentExpression.value?.eye).toBeUndefined();
});

test('the bubble shape of a special expression reaches the floating mascot', () => {
	use({ ...legacy, notifyExpression: { url: '/notify.png', bubbleShape: 'cloud' }, birthdayExpression: { url: '/b.png', bubbleShape: 'burst' } });
	announceMessage.value = { text: '通知', expressionType: 'notify', notifyVariant: 0 };
	expect(currentExpression.value?.bubbleShape).toBe('cloud');
	announceMessage.value = { text: 'おめでとう', expressionType: 'birthday' };
	expect(currentExpression.value?.bubbleShape).toBe('burst');
});

test('the bubble style and decoration are read through the normalizer', () => {
	use({ ...legacy, bubbleStyle: { borderWidth: 9, enter: 'pop' } as never, postFormDeco: { url: '/d.png', pc: { size: 999 } } as never });
	expect(activeBubbleStyle.value).toMatchObject({ borderWidth: 4, enter: 'pop', exit: 'none' });
	expect(activePostFormDeco.value).toMatchObject({ url: '/d.png', enter: 'peek', pc: { size: 160 }, sp: { size: 56 } });
});
