/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// アプリ名の表記揺れや話し言葉を、実際のメニュー項目に対応付ける。
/** @type {Record<string, string[]>} */
export const menuAliases = {
	notifications: ['通知', '通知一覧', 'おしらせ一覧'], drive: ['ドライブ', 'ファイル管理', 'drive'],
	search: ['検索', '検索窓'], profile: ['自分のプロフィール', 'プロフィール', 'マイページ', '自分のプロフ'],
	favorites: ['お気に入り', 'スター'], lists: ['リスト', 'ユーザーリスト'], antennas: ['アンテナ'],
	clips: ['クリップ'], followRequests: ['フォローリクエスト', 'フォロー申請'], channels: ['チャンネル'],
	achievements: ['実績', 'バッジ'], explore: ['みつける', '見つける', '探す'], announcements: ['お知らせ', 'アナウンス'],
	// ユーザーグループ（groups）はナビから消したので、ここからも案内しない。
};

export const settingsAliases = ['設定', 'せってい', '環境設定'];
