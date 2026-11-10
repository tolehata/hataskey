/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import MascotUpdateEndpoint from '@/server/api/endpoints/hata/mascot/update.js';

function character(tail?: string | null) {
	const image = { url: 'https://media.example.test/mascot.png', driveFileId: 'owned', label: '表情', text: 'こんにちは', bubbleX: 0.5, bubbleY: 0.9, bubbleTail: tail };
	return {
		id: 'mascot', name: 'マスコット',
		expressions: [{ ...image, id: 'expression', questionEnabled: true, qBubbleTail: tail }],
		phrases: [{ id: 'phrase', text: 'こんにちは', expressionId: 'expression' }],
		notifyExpression: { ...image, exclaimEnabled: true, eBubbleTail: tail },
		notifyExpression2: { ...image, exclaimEnabled: true, eBubbleTail: tail },
		birthdayExpression: { ...image },
		charBirthdayExpression: { ...image },
	};
}

function fixture() {
	const profile = { hataConsentMascot: true };
	const policies = { canUseMascot: true, mascotMaxCharacters: 3, mascotMaxExpressions: 5, mascotMaxPhrases: 10 };
	const file = { id: 'owned', userId: 'owner', type: 'image/png', size: 500 * 1024 };
	const profiles = { findOneByOrFail: vi.fn(async () => profile), update: vi.fn() };
	const files = { findBy: vi.fn(async () => [file]) };
	const endpoint = new MascotUpdateEndpoint(
		{ url: 'https://server.example.test', driveUrl: 'https://media.example.test' } as never,
		profiles as never,
		files as never,
		{ getUserPolicies: vi.fn(async () => policies) } as never,
	);
	return {
		profile, policies, file, profiles, files,
		save: (value = character()) => endpoint.exec({ characters: [value] }, { id: 'owner' } as never, null, null),
	};
}

const tailSlots = [
	['expressions', 'bubbleTail'],
	['expressions', 'qBubbleTail'],
	['notifyExpression', 'bubbleTail'],
	['notifyExpression', 'eBubbleTail'],
	['notifyExpression2', 'bubbleTail'],
	['notifyExpression2', 'eBubbleTail'],
	['birthdayExpression', 'bubbleTail'],
	['charBirthdayExpression', 'bubbleTail'],
] as const;

function imageSlot(value: ReturnType<typeof character>, name: typeof tailSlots[number][0]): Record<string, unknown> {
	return name === 'expressions' ? value.expressions[0] : value[name];
}

describe('mascot bubble settings persistence', () => {
	test.each(['left', 'right', 'top', 'bottom'])('saves %s for every normal and special bubble', async tail => {
		const f = fixture();
		await expect(f.save(character(tail))).resolves.toMatchObject({ ok: true });
		const saved = f.profiles.update.mock.calls[0][1].hataMascotData.characters[0];
		for (const [slot, field] of tailSlots) expect(imageSlot(saved, slot)[field]).toBe(tail);
		expect(saved.expressions[0]).toMatchObject({ bubbleX: 0.5, bubbleY: 0.9, driveFileId: 'owned' });
		expect(saved.phrases[0].expressionId).toBe('expression');
		expect(f.profiles.findOneByOrFail).toHaveBeenCalledWith({ userId: 'owner' });
		expect(f.profiles.update.mock.calls[0][0]).toBe('owner');
	});

	test.each([undefined, null])('keeps the legacy left default for %s tails', async tail => {
		const f = fixture();
		await f.save(character(tail));
		const saved = f.profiles.update.mock.calls[0][1].hataMascotData.characters[0];
		for (const [slot, field] of tailSlots) expect(imageSlot(saved, slot)[field]).toBe('left');
	});

	test.each(tailSlots)('rejects an unsupported tail in %s.%s before saving', async (slot, field) => {
		const f = fixture();
		const value = character('left');
		imageSlot(value, slot)[field] = 'diagonal';
		await expect(f.save(value)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		expect(f.profiles.update).not.toHaveBeenCalled();
	});
});

describe('mascot update image and account boundaries', () => {
	test.each(['expressions', 'notifyExpression', 'notifyExpression2', 'birthdayExpression', 'charBirthdayExpression'] as const)('rejects another account’s image in %s', async slot => {
		const f = fixture();
		const value = character('top');
		imageSlot(value, slot).driveFileId = 'foreign';
		f.files.findBy.mockResolvedValue([f.file, { ...f.file, id: 'foreign', userId: 'other' }]);
		await expect(f.save(value)).rejects.toMatchObject({ code: 'MASCOT_IMAGE_NOT_FOUND' });
		expect(f.profiles.update).not.toHaveBeenCalled();
	});

	test('rejects a missing image instead of saving a broken reference', async () => {
		const f = fixture();
		f.files.findBy.mockResolvedValue([]);
		await expect(f.save(character('bottom'))).rejects.toMatchObject({ code: 'MASCOT_IMAGE_NOT_FOUND' });
		expect(f.profiles.update).not.toHaveBeenCalled();
	});

	test.each([
		{ type: 'image/svg+xml', size: 1, code: 'MASCOT_INVALID_IMAGE_TYPE' },
		{ type: 'image/png', size: 500 * 1024 + 1, code: 'MASCOT_IMAGE_TOO_LARGE' },
	])('rejects invalid image metadata: $code', async ({ type, size, code }) => {
		const f = fixture();
		Object.assign(f.file, { type, size });
		await expect(f.save(character('top'))).rejects.toMatchObject({ code });
		expect(f.profiles.update).not.toHaveBeenCalled();
	});

	test.each(['consent', 'role'] as const)('requires the existing %s permission before an update', async denied => {
		const f = fixture();
		if (denied === 'consent') f.profile.hataConsentMascot = false;
		else f.policies.canUseMascot = false;
		await expect(f.save(character('bottom'))).rejects.toMatchObject({ code: denied === 'consent' ? 'MASCOT_NOT_CONSENTED' : 'MASCOT_FORBIDDEN' });
		expect(f.files.findBy).not.toHaveBeenCalled();
		expect(f.profiles.update).not.toHaveBeenCalled();
	});
});
