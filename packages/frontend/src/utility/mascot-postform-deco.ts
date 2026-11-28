/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork(マスコットのパワーアップ): 投稿フォーム用の装飾の位置の計算と、出す条件。
 *   - 位置はフォームの右上の角が基準(x: 右端から絵の右端まで、y: フォームに重ねる量、size: 絵の高さ)
 *   - Hataskey UI の通常表示(ui === 'simple' かつデッキでない)だけ。UI S・デッキ・Misskey UI には出さない
 */

import { ref } from 'vue';
import type { MascotDecoDevice, MascotDecoPlacement, MascotPostFormDeco } from '@/utility/mascot-options.js';
import { DECO_LIMITS } from '@/utility/mascot-options.js';

type RectLike = { left: number; top: number; right: number; bottom: number };

/** 絵がフォームの上の余白(pad。PC 32px・スマホ 16px)に収まらない分だけ、フォームを下げる量(px)。 */
export function decoPush(p: MascotDecoPlacement, pad: number): number {
	return Math.max(0, p.size - p.y - (pad - 6));
}

/**
 * 「手前」の絵が投稿ボタン(↑)に被るなら、被らない所まで上へ戻した位置を返す(被らなければ同じものを返す)。
 * 横に重なっていない・「縁で切る」のときは止めない。
 */
export function clampDecoAboveSubmit(p: MascotDecoPlacement, deco: RectLike, submit: RectLike): MascotDecoPlacement {
	if (p.layer !== 'front') return p;
	const overlapsHorizontally = deco.right > submit.left && deco.left < submit.right;
	const over = deco.bottom - (submit.top - 2);
	if (!overlapsHorizontally || over <= 0) return p;
	return { ...p, y: Math.round(p.y - over) };
}

/** 位置調整モードで動かす。端末ごとの範囲に収め、整数の px にする(元の値は変えない)。 */
export function moveDeco(p: MascotDecoPlacement, field: 'x' | 'y' | 'size', delta: number, device: MascotDecoDevice): MascotDecoPlacement {
	const [min, max] = DECO_LIMITS[device][field];
	return { ...p, [field]: Math.min(max, Math.max(min, Math.round(p[field] + delta))) };
}

export function shouldShowPostFormDeco(input: {
	ui: string | null;
	deckMode: boolean;
	deco: MascotPostFormDeco | null;
	desktop: boolean;
	settings: { postFormDecoDesktop?: boolean; postFormDecoMobile?: boolean };
}): boolean {
	if (input.ui !== 'simple' || input.deckMode) return false;
	if (!input.deco || (!input.deco.url && !input.deco.driveFileId)) return false;
	// 既定はデスクトップのみ表示(古い保存データには項目自体が無い)
	return input.desktop ? input.settings.postFormDecoDesktop !== false : input.settings.postFormDecoMobile === true;
}

/**
 * 位置調整モード。設定画面が作業中の装飾を渡して本物の投稿フォームを開き、フォーム側が done で返す。
 * done(null) はやめた(元のまま)。サーバーへの保存は設定画面の保存ボタンで行う(未保存の変更とぶつけない)。
 */
export type MascotDecoAdjustSession = {
	deco: MascotPostFormDeco;
	device: MascotDecoDevice;
	done(next: MascotPostFormDeco | null): void;
};
export const mascotDecoAdjustSession = ref<MascotDecoAdjustSession | null>(null);
