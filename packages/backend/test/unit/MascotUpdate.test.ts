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

// 旗鯖fork(マスコットのパワーアップ): 既存の設定を壊さず、新しい項目だけを足す。
const DEFAULT_STYLE = { borderWidth: 1, borderColor: null, bgColor: null, shadow: true, enter: 'none', exit: 'none', speed: 'normal' };
const NEW_KEYS = ['bubbleShape', 'eye', 'bubbleStyle', 'postFormDeco'];
function withoutNewKeys(value: Record<string, unknown>): Record<string, unknown> {
	return Object.fromEntries(Object.entries(value).filter(([key]) => !NEW_KEYS.includes(key)));
}
function powered() {
	const value = character('top') as Record<string, any>;
	value.expressions[0].bubbleShape = 'cloud';
	value.expressions[0].eye = { url: 'https://media.example.test/eye.png', driveFileId: 'owned', order: 'back', rangeX: 0.05, rangeY: 0.04, cx: 0.4, cy: 0.45, smooth: 0.8 };
	for (const slot of ['notifyExpression', 'notifyExpression2', 'birthdayExpression', 'charBirthdayExpression']) value[slot].bubbleShape = 'burst';
	value.bubbleStyle = { borderWidth: 3, borderColor: '#e98d7a', bgColor: '#fff7e6', shadow: false, enter: 'type', exit: 'float', speed: 'fast' };
	value.postFormDeco = { url: 'https://media.example.test/deco.png', driveFileId: 'owned', enter: 'pop', pc: { x: -2, y: 8, size: 84, layer: 'clip', flip: true }, sp: { x: 3, y: 6, size: 56, layer: 'front', flip: false } };
	return value;
}

describe('mascot power-up settings keep legacy data intact', () => {
	test('keeps every legacy field exactly as before', async () => {
		const f = fixture();
		await f.save(character('top'));
		const saved = f.profiles.update.mock.calls[0][1].hataMascotData.characters[0];
		expect(withoutNewKeys(saved.expressions[0])).toEqual({
			id: 'expression', label: '表情', url: 'https://media.example.test/mascot.png', driveFileId: 'owned',
			bubbleX: 0.5, bubbleY: 0.9, bubbleScale: 1, bubbleTail: 'top', motion: 'none', motionIntensity: 1,
			questionEnabled: true, qBubbleX: 0.7, qBubbleY: 0.05, qBubbleScale: 1, qBubbleTail: 'top', textColor: null, qTextColor: null,
		});
		expect(withoutNewKeys(saved.notifyExpression)).toEqual({
			url: 'https://media.example.test/mascot.png', driveFileId: 'owned', label: '表情', text: 'こんにちは', motion: 'none', motionIntensity: 1,
			bubbleX: 0.5, bubbleY: 0.9, bubbleScale: 1, bubbleTail: 'top', exclaimEnabled: true, eBubbleX: 0.7, eBubbleY: 0.05, eBubbleScale: 1, eBubbleTail: 'top', textColor: null, eTextColor: null,
		});
		expect(withoutNewKeys(saved.birthdayExpression)).toEqual({
			url: 'https://media.example.test/mascot.png', driveFileId: 'owned', label: '表情', text: 'こんにちは', motion: 'none', motionIntensity: 1,
			bubbleX: 0.5, bubbleY: 0.9, bubbleScale: 1, bubbleTail: 'top', textColor: null,
		});
		expect(saved.expressions[0]).toMatchObject({ bubbleShape: 'round', eye: null });
		for (const slot of ['notifyExpression', 'notifyExpression2', 'birthdayExpression', 'charBirthdayExpression']) expect(saved[slot].bubbleShape).toBe('round');
		expect(saved.bubbleStyle).toEqual(DEFAULT_STYLE);
		expect(saved.postFormDeco).toBeNull();
	});

	test('saves the new bubble, eye and decoration settings', async () => {
		const f = fixture();
		await f.save(powered() as never);
		const saved = f.profiles.update.mock.calls[0][1].hataMascotData.characters[0];
		expect(saved.expressions[0].bubbleShape).toBe('cloud');
		expect(saved.expressions[0].eye).toEqual({ url: 'https://media.example.test/eye.png', driveFileId: 'owned', order: 'back', rangeX: 0.05, rangeY: 0.04, cx: 0.4, cy: 0.45, smooth: 0.8 });
		for (const slot of ['notifyExpression', 'notifyExpression2', 'birthdayExpression', 'charBirthdayExpression']) expect(saved[slot].bubbleShape).toBe('burst');
		expect(saved.bubbleStyle).toEqual({ borderWidth: 3, borderColor: '#e98d7a', bgColor: '#fff7e6', shadow: false, enter: 'type', exit: 'float', speed: 'fast' });
		expect(saved.postFormDeco).toEqual({ url: 'https://media.example.test/deco.png', driveFileId: 'owned', enter: 'pop', pc: { x: -2, y: 8, size: 84, layer: 'clip', flip: true }, sp: { x: 3, y: 6, size: 56, layer: 'front', flip: false } });
	});

	test('clamps out-of-range numbers', async () => {
		const f = fixture();
		const value = powered();
		Object.assign(value.expressions[0].eye, { rangeX: 9, rangeY: -1, cx: -1, cy: 2, smooth: 5 });
		value.bubbleStyle.borderWidth = 99;
		value.postFormDeco.pc = { x: 9999, y: 999, size: 999, layer: 'front', flip: false };
		value.postFormDeco.sp = { x: -999, y: -999, size: 1, layer: 'front', flip: false };
		await f.save(value as never);
		const saved = f.profiles.update.mock.calls[0][1].hataMascotData.characters[0];
		expect(saved.expressions[0].eye).toMatchObject({ rangeX: 0.15, rangeY: 0, cx: 0, cy: 1, smooth: 1 });
		expect(saved.bubbleStyle.borderWidth).toBe(4);
		expect(saved.postFormDeco.pc).toMatchObject({ x: 520, y: 70, size: 160 });
		expect(saved.postFormDeco.sp).toMatchObject({ x: -16, y: -20, size: 32 });
	});

	test('fills missing decoration placements with the defaults', async () => {
		const f = fixture();
		const value = powered();
		delete value.postFormDeco.pc;
		delete value.postFormDeco.sp;
		delete value.postFormDeco.enter;
		value.bubbleStyle = { borderColor: 'red' };
		delete value.expressions[0].eye.order;
		await f.save(value as never);
		const saved = f.profiles.update.mock.calls[0][1].hataMascotData.characters[0];
		expect(saved.postFormDeco).toMatchObject({ enter: 'peek', pc: { x: -2, y: 8, size: 84, layer: 'front', flip: false }, sp: { x: 3, y: 6, size: 56, layer: 'front', flip: false } });
		expect(saved.bubbleStyle).toEqual(DEFAULT_STYLE);
		expect(saved.expressions[0].eye.order).toBe('front');
	});

	test.each([
		['expression shape', (v: Record<string, any>) => { v.expressions[0].bubbleShape = 'star'; }],
		['special shape', (v: Record<string, any>) => { v.notifyExpression.bubbleShape = 'star'; }],
		['enter motion', (v: Record<string, any>) => { v.bubbleStyle.enter = 'zoom'; }],
		['exit motion', (v: Record<string, any>) => { v.bubbleStyle.exit = 'zoom'; }],
		['speed', (v: Record<string, any>) => { v.bubbleStyle.speed = 'warp'; }],
		['eye order', (v: Record<string, any>) => { v.expressions[0].eye.order = 'side'; }],
		['decoration layer', (v: Record<string, any>) => { v.postFormDeco.pc.layer = 'back'; }],
		['decoration motion', (v: Record<string, any>) => { v.postFormDeco.enter = 'zoom'; }],
	])('rejects an unsupported %s before saving', async (_name, mutate) => {
		const f = fixture();
		const value = powered();
		mutate(value);
		await expect(f.save(value as never)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		expect(f.profiles.update).not.toHaveBeenCalled();
	});

	test('drops an eye or decoration without an image', async () => {
		const f = fixture();
		const value = powered();
		value.expressions[0].eye = { order: 'back', rangeX: 0.05 };
		value.postFormDeco = { enter: 'pop', pc: { x: 0, y: 0, size: 60, layer: 'front', flip: false } };
		await f.save(value as never);
		const saved = f.profiles.update.mock.calls[0][1].hataMascotData.characters[0];
		expect(saved.expressions[0].eye).toBeNull();
		expect(saved.postFormDeco).toBeNull();
	});

	test.each(['eye', 'postFormDeco'] as const)('rejects another account’s %s image', async slot => {
		const f = fixture();
		const value = powered();
		(slot === 'eye' ? value.expressions[0].eye : value.postFormDeco).driveFileId = 'foreign';
		f.files.findBy.mockResolvedValue([f.file, { ...f.file, id: 'foreign', userId: 'other' }]);
		await expect(f.save(value as never)).rejects.toMatchObject({ code: 'MASCOT_IMAGE_NOT_FOUND' });
		expect(f.profiles.update).not.toHaveBeenCalled();
	});

	test.each(['eye', 'postFormDeco'] as const)('rejects an outside URL for the %s image', async slot => {
		const f = fixture();
		const value = powered();
		Object.assign(slot === 'eye' ? value.expressions[0].eye : value.postFormDeco, { driveFileId: null, url: 'https://evil.example.test/x.png' });
		await expect(f.save(value as never)).rejects.toMatchObject({ code: 'MASCOT_INVALID_IMAGE_URL' });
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

// 旗鯖fork(マスコットの瞳を増やす): 瞳ごとに位置・大きさ・可動域を持つ新しい形。今の1枚重ねの形はそのまま残す。
describe('mascot pupils', () => {
	const pupil = (extra: Record<string, unknown> = {}) => ({ url: 'https://media.example.test/pupil.png', driveFileId: 'owned', x: 0.4, y: 0.45, size: 0.12, flip: false, order: 'front', rangeX: 0.03, rangeY: 0.02, smooth: 0.4, gx: null, gy: null, ...extra });
	function withPupils(pupils: unknown[]) {
		const value = powered();
		value.expressions[0].eye = { pupils };
		return value;
	}
	const savedEye = (f: ReturnType<typeof fixture>) => f.profiles.update.mock.calls[0][1].hataMascotData.characters[0].expressions[0].eye;

	test('saves each pupil with its own place, size and movement', async () => {
		const f = fixture();
		await f.save(withPupils([pupil(), pupil({ x: 0.6, flip: true, order: 'back', size: 0.2, rangeX: 0.05, smooth: 0.9, gx: 0.5, gy: 0.4 })]) as never);
		expect(savedEye(f)).toEqual({ pupils: [pupil(), pupil({ x: 0.6, flip: true, order: 'back', size: 0.2, rangeX: 0.05, smooth: 0.9, gx: 0.5, gy: 0.4 })] });
	});

	test('clamps pupil numbers and fills defaults', async () => {
		const f = fixture();
		await f.save(withPupils([{ url: 'https://media.example.test/pupil.png', driveFileId: 'owned', x: 3, y: -2, size: 9, rangeX: 1, rangeY: -1, smooth: 4, gx: 5, gy: -5 }, { driveFileId: 'owned' }]) as never);
		expect(savedEye(f)).toEqual({ pupils: [
			pupil({ x: 1, y: 0, size: 1, rangeX: 0.15, rangeY: 0, smooth: 1, gx: 1, gy: 0 }),
			{ url: null, driveFileId: 'owned', x: 0.42, y: 0.44, size: 0.14, flip: false, order: 'front', rangeX: 0.035, rangeY: 0.03, smooth: 0.5, gx: null, gy: null },
		] });
	});

	test('keeps at most four pupils and drops pupils without an image', async () => {
		const f = fixture();
		await f.save(withPupils([pupil(), { x: 0.3 }, pupil(), pupil(), pupil(), pupil()]) as never);
		expect(savedEye(f).pupils).toHaveLength(4);
	});

	test('no pupils means no eye', async () => {
		const f = fixture();
		await f.save(withPupils([{ x: 0.3 }]) as never);
		expect(savedEye(f)).toBeNull();
	});

	test('rejects an unsupported pupil order before saving', async () => {
		const f = fixture();
		await expect(f.save(withPupils([pupil({ order: 'side' })]) as never)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		expect(f.profiles.update).not.toHaveBeenCalled();
	});

	test('rejects another account’s pupil image', async () => {
		const f = fixture();
		f.files.findBy.mockResolvedValue([f.file, { ...f.file, id: 'foreign', userId: 'other' }]);
		await expect(f.save(withPupils([pupil(), pupil({ driveFileId: 'foreign' })]) as never)).rejects.toMatchObject({ code: 'MASCOT_IMAGE_NOT_FOUND' });
		expect(f.profiles.update).not.toHaveBeenCalled();
	});

	test('rejects an outside URL for a pupil image', async () => {
		const f = fixture();
		await expect(f.save(withPupils([pupil({ driveFileId: null, url: 'https://evil.example.test/x.png' })]) as never)).rejects.toMatchObject({ code: 'MASCOT_INVALID_IMAGE_URL' });
		expect(f.profiles.update).not.toHaveBeenCalled();
	});
});
