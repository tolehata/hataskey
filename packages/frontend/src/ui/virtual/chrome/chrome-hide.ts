/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 景色の空いた所を軽く押すと、画面のまわり（左上・右上・ページの点・＋・下の入力バー）を隠す（設計 4.7。台帳の Task 18a の Ruling。
// モック main.js 141〜161 行の setChromeHidden・押しの見極め、1373〜1375 行の popupOpen・composerOpen、1399・1440 行の軽い押し）。
// - 隠すのは html の chrome-hidden（見た目の規則は VChrome.vue・VInputBar.vue にある）。切り替えるたびに chrome-quick を 300ms 付けて速く動かす。
// - 窓の pointerdown（capture。ほかの「外を押したら閉じる」より先に受けるので、virtual.vue の setup で作る）で、その押しが
//   「閉じる・起こすだけ」になるか（logic/tap-hide.js の pressOnlyCloses）を決める。押した瞬間に、隠している・薄れて眠っている（#v-chrome の idle）・
//   何か開いている（popups と、下の POPUP_SELECTORS のカード・板）・入力欄が開いている・書いている（フォーカスが入力欄）なら、その押しでは隠さない。
//   隠している間の押しは、どこを押しても戻す。キーを押しても戻す（窓の keydown の capture）。
// - 景色の空いた所の押し（sceneTap）が軽い押しで、押した瞬間に何もなければ隠す。軽い押しの見極め（isLightTap）は景色がする。
//   選び板が開いているときは閉じるだけにする（virtual.vue が sceneTap をここへ渡す前に見る）。2F でも同じ（モック 1399 行）。
// - dispose で聞き手と時計を外し、html の class を残さない。

import { pressOnlyCloses } from '../logic/tap-hide.js';

/**
 * 押した瞬間に DOM にあれば「閉じるだけ」にする、カード・板（モック main.js 1373〜1374 行）。
 * 右上の島の板（モックの notifyUI.sheetOpen。.ni-sheet.on は板が開いている間だけ。浮かぶ通知や知らせで灯る .notify-island.open は数えない）・
 * 人の小さなカード・投稿とプロフィールのカード・浮かぶ投稿欄の幕・ページを並べる画面（Task 29）・お知らせのダイアログ。
 * ＋ の板（Task 30）のように DOM で探せないものは、createChromeHide の popups に足す
 */
export const POPUP_SELECTORS = ['#v-chrome .ni-sheet.on', '.person-card', '.note-card', '.pf-back', '.ring-ed', '.ann-dialog'] as const;

/** 隠すのを速く動かす時間（モック main.js の setChromeHidden） */
const QUICK_MS = 300;

export type VChromeHide = {
	/** まわりを隠しているか */
	readonly hidden: boolean;
	/** いちばん最近の押しが「閉じる・起こすだけ」だったか */
	readonly pressBusy: boolean;
	/**
	 * いちばん最近の押しが、押した瞬間に入力欄・投稿欄・カード・板を閉じるためのものだったか。
	 * 景色の物（焚き火・人・カモメなど）の押しを止める判断。隠している・薄れているだけ、火の選び板（tapExempt）だけでは false
	 */
	readonly pressCloses: boolean;
	/** 今カードや板が開いているか（popups と POPUP_SELECTORS。Esc で臨時のページを閉じない条件にも使う） */
	popupOpen(): boolean;
	/** 隠す・戻す（同じ向きなら何もしない） */
	setHidden(on: boolean): void;
	/** 景色の空いた所の押し。軽い押しで、押した瞬間に何もなければ隠す */
	sceneTap(light: boolean): void;
	dispose(): void;
};

export function createChromeHide(o: {
	/** まわりが薄れて眠っているか（#v-chrome の idle） */
	idle(): boolean;
	/** DOM で探さない開いているもの（人の一覧・選び板・＋ の板など）。どれかが true なら閉じるだけ */
	popups: ReadonlyArray<() => boolean>;
	/** popups のうち、景色の物の押しを止める数え方からは外すもの（火の選び板。その押しは焚き火へ届く） */
	tapExempt?: ReadonlyArray<() => boolean>;
	/** 入力欄が開いているか（下の入力バーを広げている・浮かぶ投稿欄を開いている） */
	composing(): boolean;
	/** 聞く窓（省くと window） */
	target?: Window;
}): VChromeHide {
	const target = o.target ?? window;
	const doc = target.document;
	const root = doc.documentElement;
	const popupQuery = POPUP_SELECTORS.join(', ');
	let pressBusy = false;
	let pressCloses = false;
	let quickTimer = 0;

	const isHidden = () => root.classList.contains('chrome-hidden');

	function setHidden(on: boolean) {
		if (isHidden() === on) return;
		root.classList.add('chrome-quick');
		root.classList.toggle('chrome-hidden', on);
		target.clearTimeout(quickTimer);
		quickTimer = target.setTimeout(() => root.classList.remove('chrome-quick'), QUICK_MS);
	}

	const popupOpen = () => o.popups.some(isOpen => isOpen()) || doc.querySelector(popupQuery) != null;

	function onPointerDown() {
		const hidden = isHidden();
		// 入力欄で書いているときの押しは、キーボードをしまうだけ（まわりは隠さない）
		const a = doc.activeElement;
		const writing = a instanceof HTMLElement && (a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName));
		const composing = o.composing() || writing;
		pressBusy = pressOnlyCloses({ hidden, idle: o.idle(), popup: popupOpen(), composing });
		const exempt = o.tapExempt ?? [];
		pressCloses = composing || o.popups.some(isOpen => !exempt.includes(isOpen) && isOpen()) || doc.querySelector(popupQuery) != null;
		// 隠している間は、どこを押しても戻す
		if (hidden) setHidden(false);
	}

	const onKeyDown = () => setHidden(false);

	target.addEventListener('pointerdown', onPointerDown, true);
	target.addEventListener('keydown', onKeyDown, true);
	let disposed = false;

	return {
		get hidden() {
			return isHidden();
		},
		get pressBusy() {
			return pressBusy;
		},
		get pressCloses() {
			return pressCloses;
		},
		popupOpen,
		setHidden,
		sceneTap(light) {
			if (light && !pressBusy) setHidden(true);
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			target.removeEventListener('pointerdown', onPointerDown, true);
			target.removeEventListener('keydown', onKeyDown, true);
			target.clearTimeout(quickTimer);
			root.classList.remove('chrome-hidden', 'chrome-quick');
		},
	};
}
