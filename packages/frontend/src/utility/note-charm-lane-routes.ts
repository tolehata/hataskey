/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 旗鯖fork(2026-11-19 利用者の指摘): ノートチャームの帯（列の右の 110px）は、チャームの付くノート（MkNote / MkNoteDetailed）を
 * 出す画面だけで取る。前は「帯を取らない画面」を1つずつ外す作りで、設定・地震・津波情報など、ノートを出さない画面に太い帯が出ていた。
 *
 * ここに無い画面（あとから足した画面を含む）は帯を取らない。ノートを出す画面を足したときは、ここに1行足す。
 * 一覧は router.definition.ts の各画面から、MkNote / MkNoteDetailed まで import をたどって調べたもの（2026-11-19）。
 */
const NOTE_CHARM_LANE_PATHS: readonly RegExp[] = [
	/^\/$/u, // タイムライン
	/^\/timeline$/u,
	/^\/timeline\/(?:antenna|list)\/[^/]+$/u, // アンテナ・リストのタイムライン
	/^\/@[^/]+(?:\/(?!following$|followers$)[^/]+)?$/u, // ユーザーのページ（ノート・ファイル・リアクションなどのタブ）。フォロー・フォロワーの一覧は除く
	/^\/@[^/]+\/pages\/.+$/u, // Pages（ノートを埋め込める）
	/^\/notes\/[^/]+(?:\/[^/]+)?$/u,
	/^\/channels\/(?!new$)[^/]+$/u, // チャンネルのタイムライン（作成・編集は除く）
	/^\/clips\/[^/]+$/u,
	/^\/explore(?:\/.*)?$/u,
	/^\/search$/u,
	/^\/tags\/[^/]+$/u,
	/^\/roles\/[^/]+$/u, // ロールのタイムライン
	/^\/my\/favorites$/u,
	/^\/my\/notifications$/u, // メンション・ダイレクトのタブ
	/^\/my\/drive\/file\/[^/]+$/u, // そのファイルが付いたノート
	/^\/pages\/(?:new|edit\/[^/]+)$/u, // Pages の編集（ノートの埋め込みの見本）
	/^\/qr$/u,
];

/** 実際の URL（クエリ・# を含んでもよい）が、ノートチャームの帯を取る画面か */
export function isNoteCharmLanePath(fullPath: string): boolean {
	const path = fullPath.split('?')[0].split('#')[0] || '/';
	return NOTE_CHARM_LANE_PATHS.some(pattern => pattern.test(path));
}
