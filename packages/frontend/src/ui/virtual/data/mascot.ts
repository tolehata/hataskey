/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// マスコットの椅子に座らせる立ち絵を読む（設計 6.6）。結果は VWorld.setMascot に渡す。
// 使えない人（canUseMascot が偽）・マスコットを決めていない人・絵が読めないときは null（マスコットの椅子を出さない）。
// メニューのハタキュ（prefs.hatakyu）は別の椅子なので、ここでは見ない。

import type { MascotExpression } from '@/utility/mascot-store.js';
import { $i } from '@/i.js';
import { activeCharacter, expressionDisplayUrl, findExpressionByType, loadMascot } from '@/utility/mascot-store.js';

/** 読み込みを待つ長さ（固まった絵で起動を待たせない） */
const ART_LOAD_TIMEOUT_MS = 10000;

function loadArt(url: string): Promise<HTMLImageElement | null> {
	return new Promise(resolve => {
		try {
			const img = new Image();
			const timer = window.setTimeout(() => resolve(null), ART_LOAD_TIMEOUT_MS);
			img.crossOrigin = 'anonymous';
			img.addEventListener('load', () => { window.clearTimeout(timer); resolve(img); });
			img.addEventListener('error', () => { window.clearTimeout(timer); resolve(null); });
			img.src = url;
		} catch {
			resolve(null);
		}
	});
}

/**
 * 設定画面で決めたキャラの立ち絵。VWorld.setMascot の並びは、0 番が手を振る絵・1 番がくつろぐ絵（なければ 0 だけ）。
 * 笑顔の表情があればそれを手を振る絵に、先頭の表情をくつろぐ絵にする。笑顔が無ければ先頭の表情の 1 枚。
 */
export async function loadMascotArt(): Promise<HTMLImageElement[] | null> {
	try {
		if ($i?.policies.canUseMascot !== true) return null;
		await loadMascot();
		const c = activeCharacter.value;
		const first = c?.expressions[0];
		if (c == null || first == null) return null;
		const smile = findExpressionByType(c, 'smile');
		const picks: MascotExpression[] = smile != null && smile !== first ? [smile, first] : [first];
		const urls = picks.map(ex => expressionDisplayUrl(ex)).filter(u => u !== '');
		if (urls.length === 0) return null;
		const images = await Promise.all(urls.map(loadArt));
		if (images.some(i => i == null)) return null;
		return images as HTMLImageElement[];
	} catch {
		return null;
	}
}
