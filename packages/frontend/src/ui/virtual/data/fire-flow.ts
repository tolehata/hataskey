/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 焚き火の選び板・吹き出し・はじめての案内の状態と、毎コマの決まり（モック main.js の createFirePicker・switchCapsuleTimeline 1026〜1060 行、
// fireTipGate・fireHint・endFireTip・closeFirePicker 1276〜1293 行、焚き火を押したとき 1423〜1437 行、毎コマ 1860〜1878 行）。
// virtual.vue で 1 つだけ作り、見た目は chrome/VFirePicker.vue が props で受ける（data/announcement-flow.ts と同じ形）。
// - 焚き火を押した（景色の fireTap。火ははぜてある）：選び板の状態（logic/capsule-timeline.js の createFirePicker）で次のタイムラインへ進めて
//   切り替え（switchTo）、選び板を出し、はじめての案内を終える。吹き出し（createFireHint）は、板を出すたびにはじめの 3 回まで出し、3.6 秒で消す。
//   板が出ている間にもう一度押したら、使い方がわかったので引っ込め、もう出さない。どちらもこの端末に覚える。
// - 板の札・⋯ のメニューから選んだ（choose）：違うタイムラインなら切り替える（モック 1662 行の setCapsuleTimeline と同じ口。板の今の値もそろう）。
// - 選び板を閉じる：触れずに 4.5 秒（乗せている間・キーボードで中を選んでいる間は数えない）・焚き火のページを離れた（onFire < 0.6）・
//   お知らせのダイアログが開いた・ページを離れた（pageLeave）・階に着いた（floorArrived）。
//   景色の空いた所の押し（sceneTap）と板の外の押しは、まわりを隠す決まりと一緒に virtual.vue がつなぐ（closePicker を呼ぶ）。
// - はじめての案内（logic/swipe-tip.js の門を 5 秒で）：スワイプの案内が済み、焚き火の正面に 5 秒止まったら一度だけ出す。
//   2F・景色が暗い・お知らせを待つ間と開いている間（annBlocking）・選び板が開いている間は数えない。出したコマから 9 秒たつか焚き火を離れたら、
//   閉じるボタン（endTip）でも、焚き火を押しても終え、この端末に見た印を残す。
// - 置き場（place）：選び板か案内が出ている間だけ、景色のコマの fire（炎の先と火床の縁の画面の位置）を写して渡す（景色は同じ物を使い回すので写す）。
//   fire が null のコマ（1F でない）は置き直さない。炎の先・火床の縁が画面の外なら、そこは null のまま渡す（部品が置き直さない。モックの place）。

import { readonly, ref, shallowRef } from 'vue';
import { createFireHint, createFirePicker, loadFireHint, loadFireTipSeen, saveFireHint, saveFireTipSeen } from '../logic/capsule-timeline.js';
import { createSwipeTipGate } from '../logic/swipe-tip.js';
import type { Ref, ShallowRef } from 'vue';
import type { VCapsuleTimeline, VFrame, VStorage, VWorld } from '../world-types.js';

/** はじめての案内を出すまで、焚き火の正面に止まる時間（モック main.js 1276 行） */
export const FIRE_TIP_DELAY_MS = 5000;
/** はじめての案内を出しておく時間（モック main.js 1866 行） */
export const FIRE_TIP_SHOW_MS = 9000;
/** 「焚き火を押すたびに…」の吹き出しを出しておく時間（モック ui/fire-picker.js の showHint） */
export const FIRE_HINT_MS = 3600;

/** 焚き火のページを離れたとみなす、いる度合い（これより下で、選び板と案内を閉じる） */
const LEAVE_FIRE = 0.6;
/** 景色が暗いとみなす薄暗さ（これより上では案内を数えない） */
const DIM_BLOCK = 0.01;

/** 選び板の置き場（景色のコマの fire）。炎の先と、火床の縁の画面の位置と見た目の幅・奥行き */
export type VFirePlace = NonNullable<VFrame['fire']>;

export type VFireFlow = {
	/** 選び板が開いているか */
	pickerOpen: Readonly<Ref<boolean>>;
	/** 選び板の今のタイムライン（火から湧くタイムラインと同じ） */
	current: Readonly<Ref<VCapsuleTimeline>>;
	/** はじめての案内を出しているか */
	tipShown: Readonly<Ref<boolean>>;
	/** 「焚き火を押すたびに…」の吹き出しを出しているか */
	hintShown: Readonly<Ref<boolean>>;
	/** 選び板と案内の置き場（出ている間だけ毎コマ新しい物に替わる） */
	place: Readonly<ShallowRef<VFirePlace | null>>;
	/** 板の札・メニューで選んだ。違うタイムラインなら切り替える */
	choose(id: VCapsuleTimeline): void;
	/** 選び板を閉じる（景色の空いた所・板の外を押したときなど） */
	closePicker(): void;
	/** はじめての案内を終える（閉じるボタン） */
	endTip(): void;
	/** ポインタを乗せている・キーボードで中を選んでいる（その間は触れずに閉じない） */
	setHover(on: boolean): void;
	dispose(): void;
};

const copyPlace = (f: VFirePlace): VFirePlace => ({
	tip: f.tip ? { x: f.tip.x, y: f.tip.y } : null,
	rim: f.rim ? { x: f.rim.x, y: f.rim.y, w: f.rim.w, h: f.rim.h } : null,
});

export function useFireFlow(o: {
	world: Pick<VWorld, 'events'>;
	/** 吹き出しの数と案内の見た印を覚える所（vStorage） */
	storage: VStorage;
	/** 始めのタイムライン（覚えの capsuleTimeline） */
	current: VCapsuleTimeline;
	/** タイムラインを切り替える（火から湧くタイムラインを替えて覚える） */
	switchTo(id: VCapsuleTimeline): void;
	/** 「左右にスワイプ」の案内が済んだか（済むまでは、はじめての案内を数えない） */
	swipeDone(): boolean;
	/** お知らせの最初のダイアログを待つ間と、開いている間（annFlow の blocking） */
	annBlocking(): boolean;
	/** お知らせのダイアログが開いている間（annFlow の dialogOpen） */
	annDialogOpen(): boolean;
}): VFireFlow {
	const picker = createFirePicker({ current: o.current });
	const tipGate = createSwipeTipGate({ seen: loadFireTipSeen(o.storage), delayMs: FIRE_TIP_DELAY_MS });
	const hint = createFireHint(loadFireHint(o.storage));

	const pickerOpen = ref(false);
	const current = ref(picker.current as VCapsuleTimeline);
	const tipShown = ref(false);
	const hintShown = ref(false);
	const place = shallowRef<VFirePlace | null>(null);
	let hover = false;
	/** 案内を出してからの時間（ms） */
	let tipMs = 0;
	let hintTimer = 0;

	function hideHint() {
		hintShown.value = false;
		window.clearTimeout(hintTimer);
	}

	function showHint() {
		hintShown.value = true;
		window.clearTimeout(hintTimer);
		hintTimer = window.setTimeout(hideHint, FIRE_HINT_MS);
	}

	function closePicker() {
		picker.close();
		pickerOpen.value = false;
		hover = false;
		hideHint();
	}

	function endTip() {
		if (tipGate.state === 'done') return;
		if (tipGate.done() === 'showing') tipShown.value = false;
		saveFireTipSeen(o.storage);
	}

	function switchTo(id: VCapsuleTimeline) {
		current.value = id;
		o.switchTo(id);
	}

	function choose(id: VCapsuleTimeline) {
		if (picker.choose(id)) switchTo(id);
	}

	/** 焚き火を押した：次のタイムラインへ進めて切り替え、選び板を出す（モック main.js 1423〜1437 行） */
	function onFireTap() {
		const wasOpen = pickerOpen.value;
		switchTo(picker.tapFire().current as VCapsuleTimeline);
		pickerOpen.value = true;
		endTip();
		if (wasOpen) {
			hint.onRetap();
			hideHint();
			saveFireHint(o.storage, hint.state);
		} else if (hint.onOpen()) {
			showHint();
			saveFireHint(o.storage, hint.state);
		}
	}

	/** 毎コマ（モック main.js 1860〜1878 行） */
	function onFrame(f: VFrame) {
		if (picker.update(f.dt, { hover }) || (pickerOpen.value && (f.onFire < LEAVE_FIRE || o.annDialogOpen()))) closePicker();
		const blocked = f.floor === 2 || !o.swipeDone() || f.dim > DIM_BLOCK || o.annBlocking() || pickerOpen.value;
		if (tipGate.update(f.dt, { onFire: f.onFire, blocked })) {
			tipShown.value = true;
			tipMs = 0;
		}
		if (tipGate.state === 'showing' && ((tipMs += f.dt) > FIRE_TIP_SHOW_MS || f.onFire < LEAVE_FIRE)) endTip();
		if ((pickerOpen.value || tipShown.value) && f.fire) place.value = copyPlace(f.fire);
	}

	const offs = [
		o.world.events.on('fireTap', onFireTap),
		o.world.events.on('frame', onFrame),
		o.world.events.on('pageLeave', closePicker),
		o.world.events.on('floorArrived', closePicker),
	];
	let disposed = false;

	return {
		pickerOpen: readonly(pickerOpen),
		current: readonly(current),
		tipShown: readonly(tipShown),
		hintShown: readonly(hintShown),
		place,
		choose,
		closePicker,
		endTip,
		setHover(on) {
			hover = on;
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			for (const off of offs) off();
			window.clearTimeout(hintTimer);
		},
	};
}
