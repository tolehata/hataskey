/* SPDX-License-Identifier: AGPL-3.0-only */

import { afterEach, expect, test, vi } from 'vitest';
import { normalizeMascotBubbleTail } from './mascot-bubble.js';
import { announceMessage, currentExpression, currentPhrase, mascotData } from './mascot-store.js';
import type { MascotCharacter } from './mascot-store.js';

vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(), set: vi.fn(), del: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _hata: { _mascotSettings: {} } }, tsx: { _hata: { _mascotSettings: {} } } } }));

afterEach(() => {
	mascotData.value = null;
	announceMessage.value = null;
	currentPhrase.value = null;
});

test('旧データや未知の値は従来の左向きとして表示する', () => {
	for (const value of [undefined, null, '', 'up', 'down', 1, {}, ['top']]) {
		expect(normalizeMascotBubbleTail(value)).toBe('left');
	}
});

test.each(['left', 'right', 'top', 'bottom'] as const)('%s の口と上下位置を通常・通知2枠・誕生日2枠で保持する', (tail) => {
	const position = { bubbleX: 0.4, bubbleY: 0.9, bubbleTail: tail };
	const character: MascotCharacter = {
		id: 'cat', name: 'cat',
		expressions: [{ id: 'normal', label: '', url: '/normal.png', driveFileId: null, ...position, questionEnabled: true, qBubbleTail: tail }],
		phrases: [{ id: 'hello', text: 'こんにちは', expressionId: 'normal' }],
		notifyExpression: { url: '/notify.png', ...position, exclaimEnabled: true, eBubbleTail: tail },
		notifyExpression2: { url: '/notify2.png', ...position, exclaimEnabled: true, eBubbleTail: tail },
		birthdayExpression: { url: '/birthday.png', ...position },
		charBirthdayExpression: { url: '/char-birthday.png', ...position },
	};
	mascotData.value = { characters: [character], activeCharacterId: character.id, showName: false, updatedAt: 1 };
	currentPhrase.value = character.phrases[0];
	expect(currentExpression.value).toMatchObject({ ...position, qBubbleTail: tail });
	for (const notifyVariant of [0, 1] as const) {
		announceMessage.value = { text: '通知', expressionType: 'notify', notifyVariant };
		expect(currentExpression.value).toMatchObject({ ...position, questionEnabled: true, qBubbleTail: tail, url: notifyVariant === 0 ? '/notify.png' : '/notify2.png' });
	}
	for (const expressionType of ['birthday', 'charBirthday'] as const) {
		announceMessage.value = { text: 'お誕生日おめでとう', expressionType };
		expect(currentExpression.value).toMatchObject({ ...position, url: expressionType === 'birthday' ? '/birthday.png' : '/char-birthday.png' });
	}
});
