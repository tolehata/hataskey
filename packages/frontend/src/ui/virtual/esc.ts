/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 窓の Esc（モック ui/esc.js の写し。最後の読み手の I4）。板の中にフォーカスがあるときは、それぞれの板が先に受けて止める（ここへは来ない）。
// フォーカスが本文や開いたボタンにあるとき（板の字を押した・Safari でボタンを押したなど）は、いちばん新しく開いたものを閉じる。
// 積み重ね（logic/esc-stack.js）は UI V の部品がみな分け合う 1 つ。窓のキーを聞くのは、UI V の根（virtual.vue）が listenEsc で付けて外す
// （モックは読み込んだときに付けていた。本物は UI を切り替えられるので、開いている間だけ聞く）。
// - escStack は esc-stack.js を変えずに包み、積み下ろし（新しく開いた・開いていたものが閉じた）を知らせる（ブラウザの戻るの順、use-v-history.ts が聞く）。
//   乗せて広げたカプセルのように、離れれば自分で閉じる層は history: false で開き、ブラウザの履歴には数えない（historySize。Esc では閉じる）。
// - 積み重ねが何も閉じなかった Esc は、次の受け手（listenEsc の next）へ渡す。UI V の根は、前の臨時のページを閉じる受け手（createTempPageEsc）を渡す。

import { createEscStack } from './logic/esc-stack.js';
import type { VRingEntry, VWorld } from './world-types.js';

/** 層の積み下ろし。open は新しく開いた、close は開いていたものが閉じた */
export type VEscChange = { type: 'open' | 'close'; id: string };

const stack = createEscStack();
const watchers = new Set<(change: VEscChange) => void>();
/** 開いている層の id と closer（開いた順。esc-stack.js と同じ順に持ち、戻るで数える層だけを閉じるのに使う） */
const layers: Array<{ id: string; closer: () => void }> = [];
/** 履歴に数えない層の id（いま開いているものだけ） */
const unrecorded = new Set<string>();
const historyCount = () => stack.size - unrecorded.size;

function notify(change: VEscChange) {
	for (const fn of [...watchers]) fn(change);
}

/**
 * Esc（とブラウザの戻る）で閉じる層の積み重ね。同じ id を開き直したときは、いちばん上へ移すだけで知らせない
 * （開き直しで履歴に数えるかが変わったときだけ、数が増えれば open・減れば close を知らせる）
 */
export const escStack = {
	/**
	 * 開いた。closer は Esc・戻るで呼ぶ（閉じたら close(id) を呼んでもらう）。
	 * history: false は、ブラウザの履歴に数えない層（離れれば自分で閉じる、乗せて広げたカプセルなど）
	 */
	open(id: string, closer: () => void, o: { history?: boolean } = {}): void {
		const before = stack.size;
		const beforeHistory = historyCount();
		stack.open(id, closer);
		const at = layers.findIndex(x => x.id === id);
		if (at >= 0) layers.splice(at, 1);
		layers.push({ id, closer });
		if (o.history === false) unrecorded.add(id);
		else unrecorded.delete(id);
		if (stack.size > before || historyCount() > beforeHistory) notify({ type: 'open', id });
		else if (historyCount() < beforeHistory) notify({ type: 'close', id });
	},
	/** 閉じた（Esc 以外で閉じたときも） */
	close(id: string): void {
		const before = stack.size;
		stack.close(id);
		if (stack.size < before) {
			const at = layers.findIndex(x => x.id === id);
			if (at >= 0) layers.splice(at, 1);
			unrecorded.delete(id);
			notify({ type: 'close', id });
		}
	},
	/**
	 * いちばん新しく開いたものの closer を呼ぶ。閉じるものがあって呼んだら true。
	 * history: true（ブラウザの戻る）は、履歴に数える層のうちいちばん新しいものを閉じる（上に重なった数えない層は残す）
	 */
	handle(o: { editable?: boolean; history?: boolean } = {}): boolean {
		if (!o.history) return stack.handle(o);
		if (o.editable) return false;
		const top = layers.findLast(x => !unrecorded.has(x.id));
		if (!top) return false;
		top.closer();
		return true;
	},
	get size(): number {
		return stack.size;
	},
	/** 履歴に数える層の数（history: false で開いたものを除く） */
	get historySize(): number {
		return historyCount();
	},
	/** 積み下ろしを聞く。返す関数でやめる */
	onChange(fn: (change: VEscChange) => void): () => void {
		watchers.add(fn);
		return () => { watchers.delete(fn); };
	},
};

const editableTarget = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * 窓の Esc を聞き始める。返す関数でやめる。
 * next は、積み重ねが何も閉じなかったときの次の受け手（入力欄で打った Esc では呼ばない）。閉じたら true を返す
 */
export function listenEsc(target: Window = window, next?: (ev: KeyboardEvent) => boolean): () => void {
	const onKey = (ev: KeyboardEvent) => {
		if (ev.key !== 'Escape' || ev.defaultPrevented) return;
		const editable = editableTarget(ev.target);
		if (escStack.handle({ editable }) || (!editable && next?.(ev) === true)) ev.preventDefault();
	};
	target.addEventListener('keydown', onKey);
	return () => target.removeEventListener('keydown', onKey);
}

/**
 * Esc で閉じる、前の臨時のページの uid（モック main.js 1214〜1220 行）。閉じないときは null。
 * 層がある（先にそちらを閉じる）・カードや板が開いている（chrome-hide.ts の見張り）・なぞって送っている（どこにも止まっていない）・
 * 階の移動中・前が輪のページなら閉じない
 */
export function tempPageForEsc(s: { ring: readonly VRingEntry[]; settled: string | null; layers: number; popupOpen: boolean; riding: boolean }): string | null {
	if (s.layers > 0 || s.popupOpen || s.riding || s.settled == null) return null;
	const entry = s.ring.find(x => x.uid === s.settled);
	return entry?.temp ? entry.uid : null;
}

/** 前の臨時のページを Esc で閉じる受け手（listenEsc の next）。景色の知らせで輪・止まったページ・扉を覚える */
export function createTempPageEsc(o: {
	world: Pick<VWorld, 'events' | 'closeTemp'>;
	/** カードや板が開いているか（chrome-hide.ts の popupOpen） */
	popupOpen(): boolean;
}): { onEsc(): boolean; dispose(): void } {
	let ring: readonly VRingEntry[] = [];
	let settled: string | null = null;
	let riding = false;
	const offs = [
		o.world.events.on('ringChanged', p => { ring = p.ring; }),
		o.world.events.on('pageSettled', p => { settled = p.uid; }),
		o.world.events.on('pageLeave', () => { settled = null; }),
		o.world.events.on('rideStarted', () => { riding = true; }),
		o.world.events.on('rideEnded', () => { riding = false; }),
	];
	return {
		onEsc() {
			const uid = tempPageForEsc({ ring, settled, layers: escStack.size, popupOpen: o.popupOpen(), riding });
			if (uid == null) return false;
			o.world.closeTemp(uid);
			return true;
		},
		dispose() {
			for (const off of offs.splice(0)) off();
		},
	};
}
