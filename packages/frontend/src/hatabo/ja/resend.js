/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 補足で名前を受け取ってから実行した操作も、再送時には元の依頼と対応付ける。配列の順番では照合しない。
function matchRequestEdits(prior, next) {
	const left = new Set(prior);
	const pairs = new Map();
	const kind = (p) => p.slot?.effect?.kind || p.intent.kind;
	const subject = (p) => (p.intent.match || p.intent.title || '').trim();
	for (const same of [
		(a, b) => a.raw === b.raw,
		(a, b) => kind(a) === kind(b) && subject(a) && subject(a) === subject(b),
		(a, b) => kind(a) === kind(b),
	]) {
		for (const b of next) {
			if (pairs.has(b)) continue;
			const candidates = [...left].filter((a) => same(a, b));
			if (candidates.length !== 1) continue;
			const a = candidates[0];
			if (next.some((it) => it !== b && !pairs.has(it) && same(a, it))) continue;
			pairs.set(b, a);
			left.delete(a);
		}
	}
	return { pairs, left };
}

export { matchRequestEdits };
