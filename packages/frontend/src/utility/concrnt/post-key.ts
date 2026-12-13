/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 同時投稿の投稿の鍵の形。写しの削除で、つないでいるアカウントの投稿の鍵より広いものを消さないために使う。
// DOM も通信も使わない（待ちの仕組みが service.js を読まずに使えるよう、ここに置く）。

/**
 * uri が、その ccid の投稿の鍵（newConcrntPostKey・publish が作る cckv://<ccid>/concrnt.world/profiles/<プロフィール>/posts/<CDID>）なら、
 * そのプロフィール名を返す。プロフィール・リスト・絵文字パック・ほかの人の記録など、投稿の鍵でないものは null。
 */
export function concrntOwnPostProfile(ccid: string, uri: string): string | null {
	const prefix = `cckv://${ccid}/concrnt.world/profiles/`;
	if (!ccid || !uri.startsWith(prefix)) return null;
	const match = /^([^/?#\\\s*]{1,200})\/posts\/([0-9a-z]{1,64})$/.exec(uri.slice(prefix.length));
	if (!match || match[1] === '.' || match[1] === '..') return null;
	return match[1];
}
