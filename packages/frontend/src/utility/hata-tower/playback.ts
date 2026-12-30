/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { HataTowerDrop, HataTowerPiece } from 'misskey-bubble-game';

/** サーバーが計算した 1 手の動きを、受け取った時刻から再生する。at に渡す時刻は戻らないこと */
export class DropPlayback {
	private readonly pieces: Map<number, HataTowerPiece>;
	private frame = -1;

	constructor(
		from: readonly HataTowerPiece[],
		private readonly event: { shape: string; drop: Omit<HataTowerDrop, 'state'> },
		private readonly startedAt: number,
	) {
		this.pieces = new Map(from.map(piece => [piece.id, piece]));
	}

	public at(now: number): { pieces: HataTowerPiece[]; done: boolean } {
		const { frames, durationMs } = this.event.drop;
		const elapsed = now - this.startedAt;
		while (this.frame + 1 < frames.length && frames[this.frame + 1].t <= elapsed) this.apply(frames[++this.frame]);

		const next = frames.at(this.frame + 1);
		const pieces = new Map(this.pieces);
		if (this.frame >= 0 && next != null && this.frame + 1 < frames.length) {
			const { t } = frames[this.frame];
			const rate = (elapsed - t) / (next.t - t);
			for (const [id, x, y, angle] of next.moved) {
				const piece = pieces.get(id);
				if (piece == null) continue;
				const mix = (a: number, b: number) => a + (b - a) * rate;
				pieces.set(id, { ...piece, x: mix(piece.x, x), y: mix(piece.y, y), angle: mix(piece.angle, angle) });
			}
		}
		return { pieces: [...pieces.values()], done: elapsed >= durationMs };
	}

	private apply({ moved, removed }: HataTowerDrop['frames'][number]) {
		for (const [id, x, y, angle] of moved) {
			this.pieces.set(id, { id, shape: this.pieces.get(id)?.shape ?? this.event.shape, x, y, angle });
		}
		for (const id of removed) this.pieces.delete(id);
	}
}
