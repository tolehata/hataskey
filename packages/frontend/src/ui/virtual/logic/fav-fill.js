/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お気に入りの柱を枠いっぱいに使う決め方。カードが枠の下まで届かないときは、カードを伸ばして下の空きをなくす。
// 伸ばした分は、カードの高さの割合で分ける（大きいカードほど大きく伸びる）。カードの中は：
// ・同じ形の行が並ぶカード（ToDo など）は、見出しを上に残したまま行を高くする（区切りの線が行と一緒に動く）
// ・見出しのあるカードは、見出しを上に残し、残りをその下の空きの真ん中に置く
// ・見出しのないカードや 1 つだけのカードは、全体を真ん中に置く
// three も DOM も使わない。

/**
 * 柱を伸ばすか。avail は柱の高さ、natural はカードを積んだ高さ、pad は下に残す余白（どれも写しの中の長さ）。
 * @param {{ avail: number, natural: number, pad: number }} m
 * @returns {{ fill: false } | { fill: true, minHeight: number }}
 */
export function fillPlan({ avail, natural, pad }) {
	if (!(avail > 0) || natural + pad >= avail) return { fill: false };
	return { fill: true, minHeight: Math.floor(avail - pad) };
}

/**
 * カードの中の子の役目。'grow' は高くする行、'start' は上の空き、'end' は下の空きを受け持つ（両方なら真ん中に寄る）。
 * @param {{ head: boolean, cls: string }[]} kids head は見出し（h2 かそれを含む）か、cls は形の名前
 * @returns {string[]}
 */
export function cardParts(kids) {
	const out = kids.map(() => []);
	if (!kids.length) return [];
	const head = kids.length > 1 && kids[0].head;
	const body = kids.map((k, i) => i).slice(head ? 1 : 0);
	const count = new Map();
	for (const i of body) if (kids[i].cls) count.set(kids[i].cls, (count.get(kids[i].cls) ?? 0) + 1);
	const rows = body.filter(i => count.get(kids[i].cls) >= 2);
	if (rows.length) {
		for (const i of rows) out[i].push('grow');
		out[rows.at(-1)].push('end');
	} else {
		out[head ? 0 : body[0]].push(head ? 'end' : 'start');
		out[body.at(-1)].push('end');
	}
	return out.map(p => p.join(' '));
}
