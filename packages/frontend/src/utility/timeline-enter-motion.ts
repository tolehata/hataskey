/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// タイムラインの先頭に新着が入ったときの、新着の入場と、下の投稿を押し下げる動き。
// TransitionGroup を使うと一覧を描くたびに全部の投稿が描き直されるので、行の位置を前後で測って WAAPI で動かす。

export type TimelineEnterDirection = 'top' | 'left' | 'right';

const DURATION_MS = 700;
const EASING = 'cubic-bezier(0.23, 1, 0.32, 1)';
/** 画面に入る新着の数を見積もるための、1 件の低めの高さ */
const MIN_ROW_HEIGHT = 48;
const ENTER_FROM: Record<TimelineEnterDirection, string> = {
	top: 'translateY(max(-64px, -100%))',
	left: 'translateX(max(-64px, -100%))',
	right: 'translateX(min(64px, 100%))',
};

type Options = {
	list: () => HTMLElement | null;
	/** 一覧をスクロールする入れ物。無ければ窓 */
	viewport: () => HTMLElement | null;
	enabled: () => boolean;
	direction: () => TimelineEnterDirection;
};

type Snapshot = {
	list: HTMLElement;
	rows: Set<Element>;
	/** 描き直しで要素が替わっても（日付の区切りが付いたときなど）、同じ投稿の元の位置を引けるようにする */
	ids: Set<string>;
	tops: Map<string, number>;
};

type Running = { row: HTMLElement; animation: Animation; tracked: boolean };

function rowsOf(list: HTMLElement): HTMLElement[] {
	return Array.from(list.children).filter((row): row is HTMLElement => row instanceof HTMLElement && row.dataset.noteRemovalId != null);
}

function notifyCharm(row: HTMLElement, type: 'transitionrun' | 'transitionend'): void {
	// チャームは body に描かれ、投稿の動きを transition の知らせで追う（use-note-charm.ts）。WAAPI は知らせを出さないので代わりに出す。
	// window の capture で聞いているので、ほかの部品へ伝わらないよう bubbles は付けない
	const event = new Event(type);
	Object.defineProperty(event, 'propertyName', { value: 'transform' });
	row.dispatchEvent(event);
}

export function createTimelineEnterMotion(options: Options) {
	let armed = false;
	let snapshot: Snapshot | null = null;
	const running = new Set<Running>();

	function viewportBounds(): { top: number; bottom: number } {
		const rect = options.viewport()?.getBoundingClientRect();
		return { top: Math.max(0, rect?.top ?? 0), bottom: Math.min(window.innerHeight, rect?.bottom ?? window.innerHeight) };
	}

	/** 先頭に新着を足す直前に呼ぶ。次の描画の 1 回だけ動かす */
	function arm(): void {
		armed = options.enabled();
	}

	/** 一覧を描き直す直前に呼ぶ */
	function capture(): void {
		snapshot = null;
		if (!armed) return;
		armed = false;
		const list = options.list();
		// 隠れている一覧は動かさない
		if (list == null || !list.isConnected || list.getClientRects().length === 0) return;
		const bounds = viewportBounds();
		const rows = rowsOf(list);
		const tops = new Map<string, number>();
		for (const row of rows) {
			const rect = row.getBoundingClientRect();
			if (rect.top >= bounds.bottom) break;
			if (rect.bottom > bounds.top) tops.set(row.dataset.noteRemovalId!, rect.top);
		}
		snapshot = { list, rows: new Set(rows), ids: new Set(rows.map(row => row.dataset.noteRemovalId!)), tops };
	}

	function start(row: HTMLElement, keyframe: Keyframe, composite: CompositeOperation): void {
		if (typeof row.animate !== 'function') return;
		let animation: Animation;
		try {
			// 終わりの形は書かず、その行のもとの見た目へ戻す。offset を書かないと、1 つだけの形は終わりの形として扱われ、逆向きに動く
			animation = row.animate([{ ...keyframe, offset: 0 }], { duration: DURATION_MS, easing: EASING, composite });
		} catch {
			return;
		}
		const entry: Running = { row, animation, tracked: row.matches('[data-note-charm-host="on"]') || row.querySelector('[data-note-charm-host="on"]') != null };
		const first = !isTracked(row);
		running.add(entry);
		// 足したばかりの投稿のチャームが聞き始めるのは、この描画の終わり
		if (entry.tracked && first) queueMicrotask(() => { if (isTracked(row)) notifyCharm(row, 'transitionrun'); });
		const done = () => finish(entry);
		animation.finished.then(done, done);
	}

	function isTracked(row: HTMLElement): boolean {
		return [...running].some(entry => entry.row === row && entry.tracked);
	}

	function finish(entry: Running): void {
		if (!running.delete(entry)) return;
		if (![...running].some(other => other.row === entry.row)) entry.row.removeAttribute('data-tl-entering');
		if (entry.tracked && !isTracked(entry.row)) notifyCharm(entry.row, 'transitionend');
	}

	/** 一覧を描き直した直後に呼ぶ */
	function play(): void {
		const before = snapshot;
		snapshot = null;
		if (before == null || options.list() !== before.list || !before.list.isConnected) return;
		const rows = rowsOf(before.list);
		const fresh = rows.filter(row => !before.rows.has(row));
		if (!fresh.some(row => !before.ids.has(row.dataset.noteRemovalId!))) return;

		const bounds = viewportBounds();
		// 描画を省いている投稿は仮の高さで測られるので、画面に入りうる新着だけ先に描く
		const measured = fresh.slice(0, Math.ceil(Math.max(0, bounds.bottom - bounds.top) / MIN_ROW_HEIGHT) + 1);
		for (const row of measured) row.setAttribute('data-tl-entering', '');

		// 測り終えてから動かす。1 件ごとに測る・動かすを繰り返すと、そのたびにレイアウトが走る
		const moves: { row: HTMLElement; keyframe: Keyframe; composite: CompositeOperation }[] = [];
		for (const row of rows) {
			const id = row.dataset.noteRemovalId!;
			const oldTop = before.tops.get(id);
			const isNew = !before.ids.has(id);
			if (oldTop == null && !isNew) continue;
			const rect = row.getBoundingClientRect();
			if (isNew) {
				if (rect.bottom > bounds.top && rect.top < bounds.bottom) moves.push({ row, keyframe: { opacity: 0, transform: ENTER_FROM[options.direction()] }, composite: 'replace' });
			} else if (oldTop != null && Math.abs(oldTop - rect.top) >= 0.5) {
				// 前の動きの途中でも続きから動くよう、重ねて足す
				// CSS の zoom の中（Hataskey UI V の板）では、測った値には倍率が入り、translate にはあとから倍率がかかる
				const scale = row.offsetHeight > 0 && rect.height > 0 ? rect.height / row.offsetHeight : 1;
				moves.push({ row, keyframe: { transform: `translateY(${(oldTop - rect.top) / scale}px)` }, composite: 'add' });
			}
		}
		for (const move of moves) start(move.row, move.keyframe, move.composite);
		const moving = new Set([...running].map(entry => entry.row));
		for (const row of measured) if (!moving.has(row)) row.removeAttribute('data-tl-entering');
	}

	function cancel(): void {
		armed = false;
		snapshot = null;
		for (const entry of [...running]) {
			finish(entry);
			entry.animation.cancel();
		}
	}

	return { arm, capture, play, cancel };
}
