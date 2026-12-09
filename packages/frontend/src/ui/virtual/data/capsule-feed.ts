/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 火から立ちのぼる投稿を、本物のタイムラインのストリームから取る（設計 6.6 行 1）。
// 待ちの列・間合いは景色（world）の中にある。ここは「出してよい投稿だけを絞って emitCapsule へ渡す」ところまで。
//
// - 選んだタイムラインのチャンネルを 1 本だけ開く（home → homeTimeline、local → localTimeline、
//   social → hybridTimeline、global → globalTimeline）。切り替えたら前のチャンネルを閉じて、新しいほうを開く。
// - つなぎ直しは cherrypick-js の Stream がチャンネルごとやってくれるので、ここでは何もしない。
// - 出さない投稿：自分の投稿（自分のカプセルは送信のときに Task 23 が mine で上げる）・ミュートした人の投稿（リノート元も）・
//   ワードミュートに当たる投稿・ハードミュートの言葉に当たる投稿（リノート元・返信元も。本体の判定 checkNoteTreeWordMute）・logic/capsules.js の isEligible に落ちる投稿
//   （本文のないリノート・返信）・見せる文字がない投稿（画像だけなど）。paused の間（タイムラインのページを開いている間）に届いた投稿は、
//   出さず、あとに回しもしない。
// - カプセルの文字：CW があれば CW だけ（隠した本文は見せない）。なければ本文。前後の空白は落とす。
//   挨拶（おはよう・おやすみ）は、その見せる文字から判定する。

import { watch } from 'vue';
import { detectGreeting, isEligible } from '../logic/capsules.js';
import { checkNoteTreeWordMute } from '@/utility/check-note-tree-word-mute.js';
import type * as Misskey from 'cherrypick-js';
import type { Ref } from 'vue';
import type { VCapsuleNote, VCapsuleTimeline } from '../world-types.js';

/** 火のタイムラインとストリームのチャンネル（ソーシャルは hybridTimeline） */
const CHANNELS = {
	home: 'homeTimeline',
	local: 'localTimeline',
	social: 'hybridTimeline',
	global: 'globalTimeline',
} as const satisfies Record<VCapsuleTimeline, string>;

/** カプセルに見せる文字：CW があれば CW だけ（隠した本文は見せない）、なければ本文。前後の空白は落とす（自分のカプセルも同じ。data/composer.ts） */
export function capsuleTextOf(note: Pick<Misskey.entities.Note, 'cw' | 'text'>): string {
	return (note.cw ?? '').trim() || (note.text ?? '').trim();
}

export function createCapsuleFeed(o: {
	stream: Misskey.IStream;
	timeline: Ref<VCapsuleTimeline>;
	me: Misskey.entities.MeDetailed;
	paused: Ref<boolean>;
	/** ミュートしている人か（呼ぶたびに読むので、あとからのミュートの変わりも効く） */
	muted: (userId: string) => boolean;
	onCapsule: (n: VCapsuleNote, note: Misskey.entities.Note) => void;
}): { dispose(): void } {
	let disposed = false;
	let conn: { dispose(): void } | null = null;

	/** ミュートの言葉・ハードミュートの言葉（読むたびに最新の値）を、リノート元・返信元まで含めて本体と同じ判定で見る */
	function wordMuted(note: Misskey.entities.Note): boolean {
		return checkNoteTreeWordMute(note, o.me, o.me.mutedWords ?? [])
			|| checkNoteTreeWordMute(note, o.me, o.me.hardMutedWords ?? []);
	}

	function toCapsule(note: Misskey.entities.Note): VCapsuleNote | null {
		if (note.userId === o.me.id) return null;
		if (o.muted(note.userId)) return null;
		if (note.renote != null && o.muted(note.renote.userId)) return null;
		// ミュートの言葉は本体の判定（正規表現・AND 組）で見るので、isEligible には空を渡す
		if (!isEligible(note, [], [])) return null;
		if (wordMuted(note)) return null;
		const text = capsuleTextOf(note);
		if (!text) return null;
		return { id: note.id, text, mine: false, greeting: detectGreeting(text) };
	}

	function onNote(note: Misskey.entities.Note) {
		if (disposed || o.paused.value) return;
		try {
			const n = toCapsule(note);
			if (n) o.onCapsule(n, note);
		} catch (e) {
			// 1 件の失敗で、あとの投稿を止めない
			console.error('[hataUiV] capsule feed', e);
		}
	}

	function connect() {
		conn?.dispose();
		const c = o.stream.useChannel(CHANNELS[o.timeline.value] ?? CHANNELS.local);
		c.on('note', onNote);
		conn = c;
	}

	// 切り替えの直後に、前のチャンネルの投稿が混ざらないよう同期で動かす
	const stopWatch = watch(o.timeline, connect, { flush: 'sync' });
	connect();

	return {
		dispose() {
			if (disposed) return;
			disposed = true;
			stopWatch();
			conn?.dispose();
			conn = null;
		},
	};
}
