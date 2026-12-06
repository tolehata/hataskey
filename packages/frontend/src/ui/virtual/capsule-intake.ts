/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 火から立ちのぼる投稿の待ちの列の入り口（world.js が使う）。three も DOM も使わない。
// 同じ投稿の id が二度入ると、二つのカプセルが同じ [data-capsule-id] の要素を取り合う。そこで、待っている・出ている id は
// 入れない（ふつうの投稿も自分の投稿も）。待っている id は、列（logic/capsules.js の CapsuleQueue。中身は変えない）への
// 出し入れと同じ順で覚える。列があふれて古いものを捨てたことは、列の数が増えなかったことで知る。

export type CapsuleQueueLike<N> = {
	readonly size: number;
	push(note: N): void;
	pushOwn(note: N): void;
	next(nowMs: number, visibleCount: number): N | null;
	clear(): void;
};

export function createCapsuleIntake<N extends { id: string }>(queue: CapsuleQueueLike<N>, { isShown }: { isShown: (id: string) => boolean }) {
	/** ふつうの列で待っている id（古い順。列と同じ並び） */
	const waiting: string[] = [];
	/** 自分の投稿の列で待っている id */
	const ownWaiting = new Set<string>();
	const known = (id: string) => ownWaiting.has(id) || waiting.includes(id) || isShown(id);
	return {
		/** ふつうの投稿を列に入れる。待っている・出ている id なら入れずに false */
		push(note: N): boolean {
			if (known(note.id)) return false;
			const before = queue.size;
			queue.push(note);
			waiting.push(note.id);
			// あふれたら、列は古いものから捨てる（数が増えない）
			if (queue.size <= before) waiting.shift();
			return true;
		},
		/** 自分の投稿を列に入れる（待たずにすぐ上がる）。待っている・出ている id なら入れずに false */
		pushOwn(note: N): boolean {
			if (known(note.id)) return false;
			queue.pushOwn(note);
			ownWaiting.add(note.id);
			return true;
		},
		/** 次に立ちのぼる投稿（CapsuleQueue の next） */
		next(nowMs: number, visibleCount: number): N | null {
			const n = queue.next(nowMs, visibleCount);
			if (!n) return null;
			if (!ownWaiting.delete(n.id)) {
				const i = waiting.indexOf(n.id);
				if (i >= 0) waiting.splice(i, 1);
			}
			return n;
		},
		/** 待っているふつうの投稿を捨てる（自分の投稿は残す。CapsuleQueue の clear） */
		clear(): void {
			queue.clear();
			waiting.length = 0;
		},
		/** 列で待っているか */
		has(id: string): boolean {
			return ownWaiting.has(id) || waiting.includes(id);
		},
	};
}
