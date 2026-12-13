/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hatask Recap の共有の画像の行き先（投稿欄に添付する・端末に保存する）。画像そのものは hatask-recap-card.ts が描く。

import * as os from '@/os.js';
import { uploadFile } from '@/utility/drive.js';
import { prefer } from '@/preferences.js';
import { hataskRecapHashtag } from '@/utility/hatask-recap.js';
import { i18n } from '@/i18n.js';

// 上げるのを止めた（abort した）ときの失敗。呼ぶ側が「止めたので何も出さない」と見分けるために出しておく
export { UploadAbortedError } from '@/utility/drive.js';

// 端末に落とした後、object URL を戻すまで待つ時間（すぐに戻すと、保存が始まる前に消える端末がある。ほかの書き出しと同じ）
const REVOKE_DELAY_MS = 1000;

function cardFileName(year: number): string {
	return `recap-${year}.png`;
}

/** 投稿欄に入れておく本文。既定の一言に、サーバー名から作ったハッシュタグを入れる。 */
export function hataskRecapPostText(serverName: string): string {
	return i18n.tsx._hata._hatask._recap._summary.postText({ tag: hataskRecapHashtag(serverName) });
}

/**
 * 画像をドライブ（設定のアップロード先のフォルダ）に上げ、上がったファイルを添付して投稿欄を開く。
 * - 上げるのに失敗したら、投稿欄は開かずに投げる（知らせは drive の uploadFile が出す。ボタンを戻すのは呼ぶ側）。
 * - signal で止めたら、上げるのも止めて投げる（上げている途中なら UploadAbortedError、それ以外は signal の理由）。上げ終わった後に止めても、投稿欄は開かない。
 * - 投稿欄が閉じるのは待たない（開いたら返す）。
 */
export async function shareHataskRecapCard(o: { blob: Blob; year: number; serverName: string; signal?: AbortSignal }): Promise<void> {
	o.signal?.throwIfAborted();
	const upload = uploadFile(o.blob, { name: cardFileName(o.year), folderId: prefer.s.uploadFolder });
	o.signal?.addEventListener('abort', upload.abort, { once: true });
	try {
		const file = await upload.filePromise;
		o.signal?.throwIfAborted();
		// instant：下書きを戻しも保存もしない（Recap の文と画像が書きかけに上書きされず、閉じても書きかけを Recap の文で上書きしない。共有のページと同じ指定）
		void os.post({ initialText: hataskRecapPostText(o.serverName), initialFiles: [file], instant: true });
	} finally {
		o.signal?.removeEventListener('abort', upload.abort);
	}
}

/** 画像を端末に保存する（recap-{年}.png）。保存が始まってから object URL を戻す。 */
export function saveHataskRecapCard(o: { blob: Blob; year: number }): void {
	const url = URL.createObjectURL(o.blob);
	const link = window.document.createElement('a');
	link.href = url;
	link.download = cardFileName(o.year);
	window.document.body.appendChild(link);
	link.click();
	link.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}
