/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { loadMascotArt } from './mascot.js';

const mocks = vi.hoisted(() => ({ me: { policies: { canUseMascot: true } } as { policies: { canUseMascot: boolean } } | null, loadMascot: vi.fn() }));
const store = vi.hoisted(() => ({ active: null as unknown }));

vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
vi.mock('@/utility/mascot-store.js', () => {
	return {
		loadMascot: mocks.loadMascot,
		activeCharacter: { get value() { return store.active; } },
		expressionDisplayUrl: (e: { url: string }) => `blob:${e.url}`,
		findExpressionByType: (c: { expressions: Array<{ label: string }> }, t: string) => c.expressions.find(e => e.label === t) ?? null,
	};
});

class FakeImage {
	static all: FakeImage[] = [];
	static failAll = false;
	public crossOrigin: string | null = null;
	private _src = '';
	private handlers = new Map<string, () => void>();
	constructor() {
		FakeImage.all.push(this);
	}
	get src() { return this._src; }
	set src(v: string) {
		this._src = v;
		queueMicrotask(() => this.handlers.get(FakeImage.failAll ? 'error' : 'load')?.());
	}
	public addEventListener(type: string, fn: () => void) {
		this.handlers.set(type, fn);
	}
}

const expr = (id: string, label = id) => ({ id, label, url: `https://drive.example/${id}.png`, driveFileId: id });

beforeEach(() => {
	FakeImage.all = [];
	FakeImage.failAll = false;
	vi.stubGlobal('Image', FakeImage);
	mocks.me = { policies: { canUseMascot: true } };
	mocks.loadMascot.mockReset().mockResolvedValue(undefined);
	store.active = { id: 'c', name: 'c', expressions: [expr('a')], phrases: [] };
});

describe('loadMascotArt', () => {
	test('canUseMascot が偽なら読まずに null', async () => {
		mocks.me = { policies: { canUseMascot: false } };
		await expect(loadMascotArt()).resolves.toBeNull();
		expect(mocks.loadMascot).not.toHaveBeenCalled();
	});

	test('ログインしていなければ null', async () => {
		mocks.me = null;
		await expect(loadMascotArt()).resolves.toBeNull();
	});

	test('マスコットを決めていなければ（キャラが無い・表情が無い）null', async () => {
		store.active = null;
		await expect(loadMascotArt()).resolves.toBeNull();
		store.active = { id: 'c', name: 'c', expressions: [], phrases: [] };
		await expect(loadMascotArt()).resolves.toBeNull();
	});

	test('設定画面で決めた立ち絵を、crossOrigin=anonymous で読んで返す', async () => {
		const art = await loadMascotArt();
		expect(art).toHaveLength(1);
		expect(art![0]).toBe(FakeImage.all[0]);
		expect(FakeImage.all[0]!.src).toBe('blob:https://drive.example/a.png');
		expect(FakeImage.all[0]!.crossOrigin).toBe('anonymous');
	});

	test('笑顔の表情があれば手を振る絵（0 番）にし、先頭の表情をくつろぐ絵（1 番）にする', async () => {
		store.active = { id: 'c', name: 'c', expressions: [expr('a', 'normal'), expr('b', 'smile')], phrases: [] };
		const art = await loadMascotArt();
		expect(art!.map(i => (i as unknown as FakeImage).src)).toEqual(['blob:https://drive.example/b.png', 'blob:https://drive.example/a.png']);
	});

	test('絵が読めなかったら null、取得が投げても null', async () => {
		FakeImage.failAll = true;
		await expect(loadMascotArt()).resolves.toBeNull();
		FakeImage.failAll = false;
		mocks.loadMascot.mockRejectedValueOnce(new Error('x'));
		await expect(loadMascotArt()).resolves.toBeNull();
	});
});
