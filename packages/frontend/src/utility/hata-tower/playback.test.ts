/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { DropPlayback } from './playback.js';
import type { HataTowerPiece } from 'misskey-bubble-game';

const from: HataTowerPiece[] = [{ id: 1, shape: 'a', x: 0, y: -40, angle: 0 }, { id: 2, shape: 'b', x: 50, y: -40, angle: 0 }];
const event = {
	shape: 'c',
	drop: {
		pieceId: 3, lost: 1, height: 20, durationMs: 200,
		frames: [
			{ t: 0, moved: [[1, 0, -40, 0], [2, 50, -40, 0], [3, 10, -200, 0]], removed: [] },
			{ t: 100, moved: [[3, 10, -100, 1]], removed: [] },
			{ t: 200, moved: [[1, 20, -40, 0.5], [3, 10, -80, 1]], removed: [2] },
		] as { t: number; moved: [number, number, number, number][]; removed: number[] }[],
	},
};
const find = (pieces: readonly HataTowerPiece[], id: number) => pieces.find(p => p.id === id);

describe('1 手の動きの再生', () => {
	test('コマの間は、位置も角度も補間する', () => {
		const playback = new DropPlayback(from, event, 1000);
		const { pieces, done } = playback.at(1050);
		expect(done).toBe(false);
		expect(find(pieces, 3)).toEqual({ id: 3, shape: 'c', x: 10, y: -150, angle: 0.5 });
		expect(find(pieces, 1)).toEqual(from[0]);
		expect(find(playback.at(1150).pieces, 1)).toMatchObject({ x: 10, angle: 0.25 });
	});

	test('消えた駒は、そのコマから出ない', () => {
		const playback = new DropPlayback(from, event, 0);
		expect(find(playback.at(199).pieces, 2)).toBeDefined();
		expect(find(playback.at(200).pieces, 2)).toBeUndefined();
	});

	test('終わりを過ぎていれば、途中を飛ばして 1 回で最後の形になる', () => {
		const { pieces, done } = new DropPlayback(from, event, 0).at(60000);
		expect(done).toBe(true);
		expect(pieces).toEqual([{ id: 1, shape: 'a', x: 20, y: -40, angle: 0.5 }, { id: 3, shape: 'c', x: 10, y: -80, angle: 1 }]);
	});

	test('渡した駒は変えない', () => {
		const before = structuredClone(from);
		new DropPlayback(from, event, 0).at(300);
		expect(from).toEqual(before);
	});
});
