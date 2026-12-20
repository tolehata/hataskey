/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 共有するのはサーバー上の通過時刻。再生速度や巡回開始からの経過時間を混ぜない。
const seconds = { liner: 30, sun: 20, meteors: 15, storm: 20, aurora: 25, lights: 15, fleet: 25 };
type Kind = keyof typeof seconds;
type Scheduled = { kind: Kind; startMs: number; endMs: number; seed: number };
type Active = Scheduled & { id: string; progress: number };

const slotMs = 120000;
const programmes: Kind[][] = [
	['fleet'], ['sun', 'storm', 'meteors'], ['lights', 'storm'], ['aurora', 'meteors'],
	['sun', 'storm'], ['liner'], ['lights', 'meteors'], ['sun', 'storm'], ['liner', 'aurora', 'meteors'],
];

function schedule(serverMs: number) {
	const list: Scheduled[] = [];
	const current = Math.floor(serverMs / slotMs);
	for (let i = current - 1; i <= current; i++) {
		const seed = Math.imul(i, 0x9e3779b1) >>> 0;
		const startMs = i * slotMs + 10000 + (seed % 70000);
		for (const kind of programmes[(i % programmes.length + programmes.length) % programmes.length]) {
			const duration = kind === 'aurora' ? 85 : kind === 'meteors' ? 42 : seconds[kind];
			list.push({ kind, startMs, endMs: startMs + duration * 1000, seed });
		}
	}
	return list;
}

export function eventsAt(
	serverMs: number | null,
	sky: { capsuleDay: number; sunElevation: number; overcast?: number },
	weather?: { kind: string; intensity?: number },
	events?: readonly Scheduled[],
): Active[] {
	if (serverMs == null || !Number.isFinite(serverMs)) return [];
	const active: Active[] = [];
	const storm = weather?.kind === 'rainHeavy' || weather?.kind === 'storm';
	const clear = !storm && (sky.overcast ?? 0) < 0.52;
	for (const event of events ?? schedule(serverMs)) {
		const { kind, startMs, endMs } = event;
		if (serverMs < startMs || serverMs >= endMs) continue;
		if (kind === 'storm' && !storm) continue;
		if (kind === 'sun' && (!clear || Math.abs(sky.sunElevation) > 0.12)) continue;
		if (kind === 'lights' && (storm || sky.capsuleDay > 0.6 || sky.capsuleDay < 0.1)) continue;
		if ((kind === 'meteors' || kind === 'aurora') && (!clear || sky.capsuleDay > 0.12)) continue;
		active.push({ ...event, id: kind + '-' + startMs, progress: (serverMs - startMs) / (endMs - startMs) });
	}
	return active;
}

export function shotSeconds(kinds: readonly Kind[]) {
	return Math.max(0, ...kinds.map(k => seconds[k]));
}

// 開始時刻の同じ現象は一つの構図に収める。長く尾を引く現象は視点だけ先に戻す。
export function shotAt(events: readonly Active[]) {
	let shot: { kind: Kind; elapsed: number; duration: number } | null = null;
	for (const event of events) {
		const elapsed = event.progress * (event.endMs - event.startMs) / 1000;
		const duration = seconds[event.kind];
		if (elapsed < duration && (!shot || shot.duration < duration)) shot = { kind: event.kind, elapsed, duration };
	}
	return shot;
}

export function shotOverlap(events: readonly Scheduled[], fromMs: number, untilMs: number) {
	let end = fromMs;
	let overlap = 0;
	for (const e of [...events].sort((a, b) => a.startMs - b.startMs)) {
		const until = Math.min(untilMs, e.endMs, e.startMs + seconds[e.kind] * 1000);
		overlap += Math.max(0, until - Math.max(end, e.startMs));
		end = Math.max(end, until);
	}
	return overlap;
}
