/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 一緒にいる人の出入りの差分（world.js の syncPeople が使う）。three も DOM も使わない。
// Vue が渡した「その階の集まりの人（来た順）」と、いま座っている人を比べて、次の 3 つを出す。
//   - 帰った人：前に座っていて、新しい並びにいない人（凍結などで消えた人も、同じ呼び出しで出す）
//   - ミュートが変わった人：前も後もいる人のうち、ミュートが替わった人
//   - 来た人：まだ座っていない人（来た順。同じ id が二度あれば、先のほうだけ）
// 前も後もいる人は、外しも座らせ直しもしない。当てるときは、帰った人を外してから来た人を座らせる（空いた席に座れるように）。

export type PeopleDiffPerson = { id: string; muted?: boolean };

export type PeopleDiff<P> = {
	/** 帰った人の id（座っていた順） */
	leave: string[];
	/** ミュートが変わった人 */
	mute: Array<{ id: string; muted: boolean }>;
	/** 来た人（来た順） */
	join: P[];
};

/**
 * @param seated いま座っている人の id と、当ててあるミュート
 * @param next その階の集まりの人（来た順）
 */
export function diffPeople<P extends PeopleDiffPerson>(seated: ReadonlyMap<string, boolean>, next: readonly P[]): PeopleDiff<P> {
	const want = new Map<string, P>();
	for (const p of next) if (!want.has(p.id)) want.set(p.id, p);
	const leave = [...seated.keys()].filter(id => !want.has(id));
	const mute: Array<{ id: string; muted: boolean }> = [];
	const join: P[] = [];
	for (const p of want.values()) {
		const was = seated.get(p.id);
		if (was === undefined) join.push(p);
		else if (was !== !!p.muted) mute.push({ id: p.id, muted: !!p.muted });
	}
	return { leave, mute, join };
}

/** 差分を当てる順番：帰った人を外し、ミュートを替え、来た人を来た順に座らせる */
export function applyPeopleDiff<P>(diff: PeopleDiff<P>, to: { leave(id: string): void; mute(id: string, muted: boolean): void; join(person: P): void }): void {
	for (const id of diff.leave) to.leave(id);
	for (const m of diff.mute) to.mute(m.id, m.muted);
	for (const p of diff.join) to.join(p);
}
