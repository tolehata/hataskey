/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** 選び直した時刻を原点にする。新着の波紋・粒子とは別の時計。 */
export const SWITCH_MS = 600;

export function switchPhase(ms: number) {
	if (ms < 100) return 'fade';
	if (ms < 250) return 'split';
	if (ms < 400) return 'align';
	if (ms < SWITCH_MS) return 'form';
	return 'done';
}

export function arrivalMode(count: number) {
	return count >= 4 ? 'quiet' : count >= 2 ? 'stagger' : 'single';
}

/**
 * 表示順・待ち時間は既存の CapsuleQueue が決める。ここは受理済みのIDの演出だけを記憶する。
 * 次が来る前に表示したものは待たせず、後続の件数には含める。本文は保持しない。
 */
export function createArrivalWaves() {
	const recent: Array<{ id: string; at: number }> = [];
	const counts = new Map<string, number>();
	return {
		accept(id: string, nowMs: number) {
			while (recent.length && nowMs - recent[0].at > 500) recent.shift();
			if (counts.has(id) || recent.some(x => x.id === id)) return;
			recent.push({ id, at: nowMs });
			// 4件で最小の演出になるので、直近4件より前にさかのぼる必要はない。
			if (recent.length > 4) recent.shift();
			counts.set(id, recent.length);
			for (const x of recent) {
				const old = counts.get(x.id);
				if (old != null && old < recent.length) counts.set(x.id, recent.length);
			}
			// 通常の列の上限は20件。自分の投稿の分に余裕を持たせても無制限にはしない。
			if (counts.size > 40) counts.delete(counts.keys().next().value!);
		},
		take(id: string) {
			const count = counts.get(id) ?? 1;
			counts.delete(id);
			return arrivalMode(count);
		},
		clear() {
			recent.length = 0;
			counts.clear();
		},
	};
}
