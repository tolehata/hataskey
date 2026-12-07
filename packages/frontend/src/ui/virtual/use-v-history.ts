/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ブラウザの戻る（Android の戻るも）の順（設計 6.5.6）。virtual.vue で 1 つだけ作り、片付けるときに dispose する。
// - 戻るの順（popstate 1 つにつき 1 つ）：
//   1. 層（esc.ts の escStack）が開いていれば、Esc と同じ順でいちばん上を閉じる。
//   2. 層がなく、前の板が最初の道筋から動いていれば、その板の中で 1 つ前に戻る（板の口 VBoardNav。VPageHost が uid で引く）。
//   3. そうでなければ、焚き火（2F では書斎。ringAnchor）へ回る。臨時のページは閉じない。
//   - 焚き火を見ているときは積んだものがないので、戻るはブラウザのいつもの動き（サイトを出る）になる。UI V は何もしない。
//   - 階の移動中（起動の扉も）は、層を閉じるだけにする（板も輪も扉の向こうで、着いた階では輪が作り直される）。
// - 積み方：自分の積んだ項目の数（深さ）を、あるべき数＝層の数＋（焚き火から離れていれば 1＋板の中で移った数）に合わせる。
//   - 層が開いた・焚き火から離れた・板の中で移った（moved）ら pushState で積む。住所は変えない（その時の住所＝data/route-flow.ts の決まり）。
//   - 層が戻る以外（×・Esc・外の押し）で閉じた・焚き火に戻ったら、history.go で戻して下ろす（その popstate は自分のものとして読み飛ばす）。
//   - 同じコマの開け閉めは、microtask でまとめて差し引きで合わせる（続けて閉じても 1 度に戻す。入れ替えは積み直さない）。
//     戻しを頼んだら、その popstate が来るまで次を頼まない（来なければ、少し待って済んだとみなす）。
//   - 板の中の移りはすぐに積む（前の項目に移る前の住所を残し、そのあと route-flow が新しい項目の住所を移った先にする）。
// - 印：積んだ項目と、作ったときの項目の state に { s: この回の印, d: 深さ } を持たせる。
//   - popstate では印を event.state から読む（本体の router.ts の受け手が先に走り、メインのルーターの replace で history.state を {} にするため）。
//   - 処理のあとで、今の項目に印を書き戻し、住所を route-flow の決まりに合わせ直す（syncAddress）。
//   - 印のない項目（前の読み込みの履歴・ハッシュの移り・消された印）へ来たら、頼んだ分（頼んでいなければ 1 つ）戻ったとみなす。
//     多く数えると、あとの戻しでサイトを出てしまうので、少なめに数える。基（深さ 0）より下へは数えない。
//   - 自分の積んだ所より先へ進んだら（進む）、やり直せるものはないので、そこまで戻す。
// - dispose で聞くのをやめ、今の項目の印を消す。

import { escStack } from './esc.js';
import { ringAnchor } from './logic/page-ring.js';
import type { VEscChange } from './esc.js';
import type { VFloor, VWorld } from './world-types.js';

/** 板の「戻れるか」「戻る」の口（臨時のページ・アプリの板が defineExpose で持つ。タイムライン・お気に入りは持たない） */
export type VBoardNav = {
	/** 最初の道筋から動いているか */
	canGoBack(): boolean;
	/** 板の中で 1 つ前の道筋へ戻る（履歴は積まない） */
	goBack(): void;
};

/** 層の積み重ね（esc.ts の escStack と同じ口） */
export type VEscLayers = {
	readonly size: number;
	handle(o?: { editable?: boolean }): boolean;
	onChange(fn: (change: VEscChange) => void): () => void;
};

export type VHistory = {
	/** 板の中で 1 つ進んだ（VPageHost の moved）。前の板なら 1 つ積む */
	moved(uid: string): void;
	dispose(): void;
};

/** 履歴の state に置く印のキー */
export const V_HISTORY_MARK = 'hataskeyUiV';

/** 頼んだ戻しの popstate が来ないとき、済んだとみなすまでの時間 */
const TRAVEL_TIMEOUT_MS = 1000;

type Mark = { s: string; d: number };

/** 印を除いた state（物でなければ空の物） */
function withoutMark(state: unknown): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	if (state == null || typeof state !== 'object' || Array.isArray(state)) return out;
	for (const [k, v] of Object.entries(state)) if (k !== V_HISTORY_MARK) out[k] = v;
	return out;
}

export function useVHistory(o: {
	world: Pick<VWorld, 'events' | 'goToPage'>;
	/** その板の口（ない板・まだ描いていない板は null） */
	board(uid: string): VBoardNav | null;
	/** 住所を決まりに合わせ直す（data/route-flow.ts の syncAddress） */
	syncAddress?(): void;
	/** 層の積み重ね（既定は esc.ts の escStack） */
	esc?: VEscLayers;
	/** 履歴（既定は window.history） */
	historyApi?: Pick<History, 'state' | 'pushState' | 'replaceState' | 'go'>;
	/** popstate を聞く窓（既定は window） */
	target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
}): VHistory {
	const esc = o.esc ?? escStack;
	const hist = o.historyApi ?? window.history;
	const win = o.target ?? window;
	/** この回の印（前の読み込み・前の UI V の印と見分ける） */
	const session = Math.random().toString(36).slice(2, 10);

	/** 今いる項目の深さ（作ったときの項目が 0） */
	let depth = 0;
	/** 頼んだ戻しの数（popstate を待っている間だけ 0 でない） */
	let traveling = 0;
	let travelTimer: number | null = null;
	/** 焚き火から離れている間に、板の中で移って積んだ数 */
	let moves = 0;
	let floor: VFloor = 1;
	/** 向かっている（止まっている）ページ。景色が回り出す前は null */
	let target: string | null = null;
	let riding = false;
	let queued = false;
	let disposed = false;

	const markOf = (state: unknown): Mark | null => {
		if (state == null || typeof state !== 'object') return null;
		const m = (state as Record<string, unknown>)[V_HISTORY_MARK] as Partial<Mark> | null | undefined;
		return m != null && m.s === session && typeof m.d === 'number' && Number.isInteger(m.d) && m.d >= 0 ? { s: m.s, d: m.d } : null;
	};
	const marked = (state: unknown, d: number) => ({ ...withoutMark(state), [V_HISTORY_MARK]: { s: session, d } satisfies Mark });

	const anchor = (): string => ringAnchor(floor);
	const away = () => target != null && target !== anchor();
	/** あるべき深さ */
	const want = () => esc.size + (away() ? 1 + moves : 0);

	function stopTravelTimer() {
		if (travelTimer == null) return;
		window.clearTimeout(travelTimer);
		travelTimer = null;
	}

	/** 積んだ数を、あるべき数に合わせる（何度呼んでも同じ） */
	function reconcile() {
		queued = false;
		if (disposed || traveling > 0) return;
		const n = want();
		while (depth < n) {
			depth++;
			hist.pushState(marked(null, depth), '');
		}
		if (depth > n) {
			traveling = depth - n;
			travelTimer = window.setTimeout(() => {
				travelTimer = null;
				// popstate が来なかった：済んだとみなす（少なめに数える）
				depth = Math.max(0, depth - traveling);
				traveling = 0;
				reconcile();
			}, TRAVEL_TIMEOUT_MS);
			hist.go(-traveling);
		}
	}

	function schedule() {
		if (queued || disposed) return;
		queued = true;
		queueMicrotask(reconcile);
	}

	/** 戻る 1 つ分（設計 6.5.6 の順） */
	function stepBack() {
		if (esc.size > 0) {
			esc.handle();
			return;
		}
		if (riding) return;
		const nav = target != null ? o.board(target) : null;
		if (nav?.canGoBack()) {
			nav.goBack();
			moves = Math.max(0, moves - 1);
			return;
		}
		if (away()) {
			target = anchor();
			moves = 0;
			o.world.goToPage(target);
		}
	}

	function onPopState(ev: PopStateEvent) {
		if (disposed) return;
		const m = markOf(ev.state);
		const d = m != null ? m.d : Math.max(0, depth - (traveling || 1));
		const steps = depth - d;
		const mine = Math.min(Math.max(steps, 0), traveling);
		traveling = 0;
		stopTravelTimer();
		depth = d;
		for (let i = mine; i < steps; i++) stepBack();
		hist.replaceState(marked(hist.state, depth), '');
		o.syncAddress?.();
		reconcile();
	}

	/** 焚き火に向かったら、板の中で移った分は数えない（下ろす） */
	function retarget(uid: string | null) {
		target = uid;
		if (!away()) moves = 0;
		schedule();
	}

	hist.replaceState(marked(hist.state, 0), '');
	win.addEventListener('popstate', onPopState);
	const offs = [
		esc.onChange(schedule),
		o.world.events.on('ringChanged', p => {
			floor = p.floor;
			// 階に着いて輪が作り直されたら、向かっているページは新しい輪の今のページ
			retarget(target != null && p.ring.some(x => x.uid === target) ? target : p.ring[p.index]?.uid ?? null);
		}),
		o.world.events.on('pageChanged', p => retarget(p.targetUid)),
		o.world.events.on('rideStarted', () => { riding = true; }),
		o.world.events.on('rideEnded', () => { riding = false; }),
	];

	return {
		moved(uid) {
			if (disposed || uid !== target || !away()) return;
			moves++;
			reconcile();
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			stopTravelTimer();
			for (const off of offs.splice(0)) off();
			win.removeEventListener('popstate', onPopState);
			if (markOf(hist.state) != null) hist.replaceState(withoutMark(hist.state), '');
		},
	};
}
