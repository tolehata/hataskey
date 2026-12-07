/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページを並べる画面のつなぎ（モック main.js 1234〜1262 行の openRingEditorUI、779〜783 行の hideForRide）。virtual.vue で 1 つだけ作る。
// 画面（chrome/VRingEditor.vue）は props と emit だけを持ち、開いているか・決めたあとの輪・閉じる時機はここが持つ。
// - 開く（点の長押し・⋯ の「ページを並べる」）：開いている間に頼まれても開き直さない。メニューを閉じ、臨時のページを除いた輪（savedRing）と
//   開いた階で画面を出す。Esc の積み重ね（esc.ts の escStack）に入る（それだけでブラウザの戻るの順にも入る。use-v-history.ts）。
// - 閉じる（×・✓・Esc・戻る・扉が閉まり始めた・階が変わった）：どの道でも積み重ねから抜け、開いた元（点・メニューのボタン）へフォーカスを返す。
//   扉と階では決めずに閉じる（開いたままだと、着いた階の輪に別の階の並びを保存してしまう）。
// - 決める（✓）：ringAfterEdit で、決めた並びに臨時のページを戻した輪と、残すページを決める（モックの onApply）。
//   書くのは virtual.vue（景色の setRing と端末の保存）。今のページが消えたら焚き火（2F は書斎）へ回る。
//   景色は setRing で今のページがなくなると先頭へ移り、行き先が変わったので pageLeave を出す。開いていた板・カードは
//   それぞれの部品が pageLeave で閉じる（モックの closePopups の分け持ち）。
// - 閉じている途中の臨時のページ：景色（world.js）は閉じている途中の臨時のページを外に出さないので、createClosingTemps が
//   Vue から見える閉じ方（Esc の closeTemp・板の右上の ×）を覚え、輪から抜けたら忘れる。

import { shallowRef } from 'vue';
import { escStack } from '../esc.js';
import { reinsertTemps, ringAnchor, savedRing } from '../logic/page-ring.js';
import type { ShallowRef } from 'vue';
import type { VFloor, VRingEntry, VWorld } from '../world-types.js';

/** Esc の積み重ねの名前 */
export const RING_EDIT_ESC_ID = 'ring-editor';

/** 開いている並べる画面。ring は臨時のページを除いた輪、floor は開いた階。serial は開くたびに増える */
export type VRingEditSession = { readonly ring: VRingEntry[]; readonly floor: VFloor; readonly serial: number };

/**
 * 決めた並び（臨時のページを除いたもの）から、景色へ渡す輪と残すページを決める（モック main.js の onApply）。
 * 開いた階と今の階が違えば捨てる（null）。臨時のページは開いた元のページのすぐ右へ戻す（reinsertTemps）が、
 * 閉じている途中のものと、輪に出した種類と同じ種類のもの（写しのないアプリ app は種類で比べない）は戻さない。
 * 今のページが残っていればそのまま、なければ焚き火（2F は書斎）。turned は焚き火へ回るとき true
 */
export function ringAfterEdit(o: {
	next: readonly VRingEntry[];
	/** 今の輪（臨時のページを含む） */
	ring: readonly VRingEntry[];
	floor: VFloor;
	openedFloor: VFloor;
	/** 今のページの uid */
	current: string | null;
	closing(uid: string): boolean;
}): { ring: VRingEntry[]; keep: string; turned: boolean } | null {
	if (o.floor !== o.openedFloor) return null;
	const temps = o.ring.filter(entry => entry.temp && !o.closing(entry.uid) && (entry.kind === 'app' || !o.next.some(x => x.kind === entry.kind)));
	const ring = reinsertTemps(o.next, temps) as VRingEntry[];
	const keep = o.current != null && ring.some(entry => entry.uid === o.current) ? o.current : ringAnchor(o.floor) as string;
	return { ring, keep, turned: keep !== o.current };
}

export type VClosingTemps = {
	/** 閉じている途中か */
	has(uid: string): boolean;
	/** 景色の closeTemp に渡し、閉じている途中として覚える（Esc で前の臨時のページを閉じる受け手に渡す） */
	closeTemp(uid: string): void;
	/** 景色の層（#v-css3d）の click を捕まえる側で聞く。板の右上の ×（scene/glass-pages.js の .gp-close）なら、その板の臨時のページを覚える */
	panelClick(ev: Event): void;
	dispose(): void;
};

/**
 * 閉じている途中の臨時のページ（モックの closingTemps の代わり）。景色は閉じている途中を外に出さないので、Vue から見える閉じ方を覚える：
 * Esc の受け手（esc.ts の createTempPageEsc）が呼ぶ closeTemp と、板の右上の ×（景色が自分で閉じる）。板は、中身の入れ物（pageHost）を含む .gpage で見分ける。
 * 消える動きのあと景色が輪から抜いたら（ringChanged）忘れる
 */
export function createClosingTemps(o: { world: Pick<VWorld, 'events' | 'closeTemp' | 'pageHost'> }): VClosingTemps {
	const closing = new Set<string>();
	let ring: readonly VRingEntry[] = [];
	const mark = (uid: string) => {
		if (ring.some(entry => entry.uid === uid && entry.temp)) closing.add(uid);
	};
	const off = o.world.events.on('ringChanged', p => {
		ring = p.ring;
		for (const uid of [...closing]) if (!ring.some(entry => entry.uid === uid)) closing.delete(uid);
	});
	return {
		has: uid => closing.has(uid),
		closeTemp(uid) {
			mark(uid);
			o.world.closeTemp(uid);
		},
		panelClick(ev) {
			const box = ev.target instanceof Element ? ev.target.closest('.gp-close')?.closest('.gpage') : null;
			if (!box) return;
			for (const entry of ring) {
				const content = entry.temp ? o.world.pageHost(entry.uid) : null;
				if (content && box.contains(content)) mark(entry.uid);
			}
		},
		dispose: off,
	};
}

export type VRingEdit = {
	/** 開いている画面（閉じていれば null） */
	session: Readonly<ShallowRef<VRingEditSession | null>>;
	/** 開く。opener は閉じたあとにフォーカスを返す所（点・メニューのボタン） */
	open(opener: HTMLElement | null): void;
	/** ✓ で決めた並び（変えたときだけ。閉じるのは close） */
	apply(next: VRingEntry[]): void;
	/** 決めずに閉じる（✓ のあとも呼ぶ） */
	close(): void;
	dispose(): void;
};

export function useRingEdit(o: {
	world: Pick<VWorld, 'events' | 'goToPage'>;
	/** 今の輪（臨時のページを含む） */
	ring(): readonly VRingEntry[];
	/** 今の輪の階 */
	floor(): VFloor;
	/** 今のページの uid */
	current(): string | null;
	closing: Pick<VClosingTemps, 'has'>;
	/** 輪を書く（景色の setRing と、その階の輪の保存。virtual.vue） */
	write(floor: VFloor, ring: VRingEntry[]): void;
	/** 開くときに閉じるもの（⋯ の設定の板） */
	closeMenu(): void;
}): VRingEdit {
	const session = shallowRef<VRingEditSession | null>(null);
	let opener: HTMLElement | null = null;
	let serial = 0;

	function openEditor(from: HTMLElement | null) {
		if (session.value) return;
		o.closeMenu();
		session.value = { ring: savedRing(o.ring()) as VRingEntry[], floor: o.floor(), serial: ++serial };
		opener = from;
		escStack.open(RING_EDIT_ESC_ID, closeEditor);
	}

	function closeEditor() {
		if (!session.value) return;
		session.value = null;
		escStack.close(RING_EDIT_ESC_ID);
		const back = opener;
		opener = null;
		back?.focus({ preventScroll: true });
	}

	function apply(next: VRingEntry[]) {
		const s = session.value;
		if (!s) return;
		const r = ringAfterEdit({ next, ring: o.ring(), floor: o.floor(), openedFloor: s.floor, current: o.current(), closing: uid => o.closing.has(uid) });
		if (!r) return;
		o.write(s.floor, r.ring);
		// 景色は setRing で先頭へ移っている。行き先をはっきり焚き火にしておく（同じ所なので動かない）
		if (r.turned) o.world.goToPage(r.keep);
	}

	const offs = [
		o.world.events.on('rideStarted', closeEditor),
		o.world.events.on('floorArrived', closeEditor),
	];

	return {
		session,
		open: openEditor,
		apply,
		close: closeEditor,
		dispose() {
			for (const off of offs.splice(0)) off();
			if (!session.value) return;
			session.value = null;
			opener = null;
			escStack.close(RING_EDIT_ESC_ID);
		},
	};
}
