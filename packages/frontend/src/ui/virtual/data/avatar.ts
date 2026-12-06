/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 椅子の顔になる本人のアバターの絵を読む。景色（scene/presence.js の drawAvatar）が丸く切り抜いて描く。
// 読めなければ null を返し、景色の側は personLook の作った顔で描く（投げない）。
// 景色は絵を WebGL のテクスチャにするので、汚れた（cross-origin の）画像は使えない。
// そのため、同じオリジンのプロキシの住所で、crossOrigin = 'anonymous' で読む。

import type { VPerson } from '../world-types.js';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';

/** 読み込みを待つ長さ。これを過ぎたら作った顔のままにする（固まった画像で、ほかの人の顔まで待たせない） */
export const AVATAR_LOAD_TIMEOUT_MS = 8000;

export function loadAvatarImage(person: Pick<VPerson, 'avatarUrl'>): Promise<HTMLImageElement | null> {
	const avatarUrl = person.avatarUrl;
	if (avatarUrl == null || avatarUrl === '') return Promise.resolve(null);
	return new Promise(resolve => {
		try {
			const img = new Image();
			let timer: number | null = null;
			const done = (result: HTMLImageElement | null) => {
				if (timer != null) window.clearTimeout(timer);
				resolve(result);
			};
			img.crossOrigin = 'anonymous';
			img.addEventListener('load', () => done(img));
			img.addEventListener('error', () => done(null));
			timer = window.setTimeout(() => done(null), AVATAR_LOAD_TIMEOUT_MS);
			// mustOrigin：外の画像サーバーではなく、この鯖のプロキシ（同じオリジン）から。noFallback：fallback=1 が付くと、読めない絵にも
			// サーバーが代わりの絵を 200 で返し、error が起きず作った顔に戻れない
			img.src = getProxiedImageUrl(avatarUrl, 'avatar', true, true);
		} catch {
			resolve(null);
		}
	});
}
