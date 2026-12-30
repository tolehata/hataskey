/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { HATA_TOWER, HataTower } from './tower.js';
import type { HataTowerDrop, HataTowerFrame, HataTowerShape, HataTowerState } from './types.js';

declare const setImmediate: undefined | ((fn: () => void) => void);

const STEPS_PER_FRAME = Math.round(HATA_TOWER.FRAME_MS / HATA_TOWER.STEP_MS);

function nextTurn(): Promise<void> {
	return new Promise(resolve => {
		if (typeof setImmediate === 'function') setImmediate(resolve);
		else setTimeout(resolve, 0);
	});
}

/** 1 手を最後まで計算し、動きの記録と次の状態を返す。渡した状態は変えない */
export async function simulateHataTowerDrop(state: HataTowerState, x: number, angle: number, opts: {
	random?: () => number;
	shapes?: readonly HataTowerShape[];
	/** ほかの処理へ順番を譲る。sliceMs ミリ秒計算するごとに呼ぶ */
	pause?: () => Promise<void>;
	sliceMs?: number;
} = {}): Promise<HataTowerDrop> {
	const { pause = nextTurn, sliceMs = 4 } = opts;
	const tower = new HataTower({ state, random: opts.random, shapes: opts.shapes });
	const last = new Map<number, string>();
	const frames: HataTowerFrame[] = [];
	const record = (t: number) => {
		const frame: HataTowerFrame = { t, moved: [], removed: [] };
		const present = new Set<number>();
		for (const { id, body } of tower.items) {
			present.add(id);
			const place = [Math.round(body.position.x * 10) / 10, Math.round(body.position.y * 10) / 10, Math.round(body.angle * 1000) / 1000] as const;
			const key = place.join();
			if (last.get(id) === key) continue;
			last.set(id, key);
			frame.moved.push([id, ...place]);
		}
		for (const id of last.keys()) {
			if (present.has(id)) continue;
			last.delete(id);
			frame.removed.push(id);
		}
		frames.push(frame);
	};

	const piece = tower.drop(x, angle)!;
	record(0);
	let steps = 0;
	let sliceStart = Date.now();
	for (;;) {
		const result = tower.step();
		steps++;
		const t = Math.round(steps * HATA_TOWER.STEP_MS * 10) / 10;
		if (result != null) {
			record(t);
			return { state: tower.serialize(), pieceId: piece.id, lost: result.lost, height: result.height, durationMs: t, frames };
		}
		if (steps % STEPS_PER_FRAME === 0) record(t);
		if (Date.now() - sliceStart >= sliceMs) {
			await pause();
			sliceStart = Date.now();
		}
	}
}
