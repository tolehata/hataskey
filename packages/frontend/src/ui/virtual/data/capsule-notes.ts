/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 火から立ちのぼるカプセルの、本物の投稿の控え（id → Note）。
// 景色が出すカプセル（VCapsuleView）は id・字・mine しか持たないので、広げたカード（顔・名前・本文・リアクション）と
// カードで開くときの投稿は、ここから引く（chrome/VCapsules.vue）。控えにない id のカプセルは、たたんだ札だけを描く。
// 入れる所は 2 つ：createCapsuleFeed の onCapsule（ほかの人の投稿）と data/composer.ts の onPosted（自分の投稿）。virtual.vue がつなぐ。
// 景色の待ちの列が捨てた投稿が残り続けないよう、上限を決めて古いものから捨てる（いま出ているカプセルの投稿は捨てない）。
// 出ていたカプセルが capsulesChanged の一覧から消えたら、その投稿も消す（sync）。引く値は反応する。

import { shallowReactive } from 'vue';
import type * as Misskey from 'cherrypick-js';

type Note = Misskey.entities.Note;

/** 控えの上限（景色の待ちの列と、出ているカプセルの分より十分に多く） */
export const CAPSULE_NOTES_MAX = 200;

export type VCapsuleNotes = {
	/** 入れる。同じ id は差し替える（古い順の並びは変えない） */
	put(note: Note): void;
	/** その id の投稿（なければ null）。反応する */
	get(id: string): Note | null;
	/** いま出ているカプセルの id（capsulesChanged の一覧）。前に出ていて消えた id の投稿を捨てる */
	sync(ids: Iterable<string>): void;
	readonly size: number;
};

export function createCapsuleNotes(max = CAPSULE_NOTES_MAX): VCapsuleNotes {
	// Map は入れた順に並ぶので、先頭がいちばん古い
	const notes = shallowReactive(new Map<string, Note>());
	/** 最後の capsulesChanged に出ていた id */
	let shown = new Set<string>();

	return {
		put(note) {
			notes.set(note.id, note);
			if (notes.size <= max) return;
			const drop = [...notes.keys()].filter(id => !shown.has(id)).slice(0, notes.size - max);
			for (const id of drop) notes.delete(id);
		},
		get(id) {
			return notes.get(id) ?? null;
		},
		sync(ids) {
			const next = new Set(ids);
			for (const id of shown) {
				if (!next.has(id)) notes.delete(id);
			}
			shown = next;
		},
		get size() {
			return notes.size;
		},
	};
}
