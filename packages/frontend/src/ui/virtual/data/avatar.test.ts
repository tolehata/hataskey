/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { loadAvatarImage } from './avatar.js';
import type { VPerson } from '../world-types.js';

const mocks = vi.hoisted(() => ({ proxied: vi.fn() }));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: mocks.proxied }));

/** 読み込みの結果を、テストが好きなときに決められる偽の Image */
class FakeImage {
	static all: FakeImage[] = [];
	public crossOrigin: string | null = null;
	public src = '';
	private handlers = new Map<string, () => void>();
	constructor() {
		FakeImage.all.push(this);
	}
	public addEventListener(type: string, fn: () => void) {
		this.handlers.set(type, fn);
	}
	public fire(type: 'load' | 'error') {
		this.handlers.get(type)?.();
	}
}

const person = (o: Partial<VPerson> = {}): VPerson => ({ id: 'u1', name: 'あおい', handle: '@aoi', avatarUrl: 'https://remote.example/a.png', muted: false, hue: 10, motif: 0, ...o });

beforeEach(() => {
	FakeImage.all = [];
	mocks.proxied.mockReset().mockImplementation((u: string) => `https://local.example/proxy/avatar.webp?url=${encodeURIComponent(u)}`);
	vi.stubGlobal('Image', FakeImage);
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('loadAvatarImage', () => {
	test('同じオリジンのプロキシの住所で、crossOrigin=anonymous で読み、load で絵を返す', async () => {
		const p = loadAvatarImage(person());
		const img = FakeImage.all[0]!;
		expect(mocks.proxied).toHaveBeenCalledWith('https://remote.example/a.png', 'avatar', true, true);
		expect(img.src).toBe('https://local.example/proxy/avatar.webp?url=https%3A%2F%2Fremote.example%2Fa.png');
		expect(img.crossOrigin).toBe('anonymous');
		img.fire('load');
		await expect(p).resolves.toBe(img);
	});

	test('falls back to generated face when image fails', async () => {
		const p = loadAvatarImage(person());
		FakeImage.all[0]!.fire('error');
		await expect(p).resolves.toBeNull();
	});

	test('avatarUrl が無ければ読まずに null', async () => {
		await expect(loadAvatarImage(person({ avatarUrl: null }))).resolves.toBeNull();
		expect(FakeImage.all).toHaveLength(0);
	});

	test('住所を作るところで投げても、読み込みが固まっても、投げずに null（固まるのは時間切れで）', async () => {
		mocks.proxied.mockImplementationOnce(() => { throw new Error('boom'); });
		await expect(loadAvatarImage(person())).resolves.toBeNull();
		vi.useFakeTimers();
		const p = loadAvatarImage(person({ id: 'u2' }));
		await vi.advanceTimersByTimeAsync(10_000);
		await expect(p).resolves.toBeNull();
	});
});
