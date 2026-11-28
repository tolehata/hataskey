/* SPDX-License-Identifier: AGPL-3.0-only */
import type { HatagoesApp } from './hatagoes-catalog.js';

export type HatagoesSettingHit = { app: HatagoesApp; section: string; label: string; keywords: readonly string[] };

/** Home-only themes belong to the local settings panel, not an embedded app. */
// 旗鯖fork: 新デザインの18テーマ（旧「ホーム専用テーマ」と Hatask の旧テーマ・明暗スイッチは置き換えた）。
export const HATAGOES_HOME_THEME_SEARCH_TERMS = [
	'テーマ', '見た目', '外観', 'デザイン', 'new look', '明暗', 'ライト', 'ダークモード',
	'Night', 'Day', 'Sumi', 'Yuki', 'Sakura', 'Koke', 'Noel', 'Hinata', 'Latte', 'Espresso',
	'Soda', 'Neon', 'Paper', 'Slate', 'Parchment', 'Walnut', 'Nebula', 'Opal',
	'夜', '昼', '墨', '雪', '桜', '苔', '聖夜', '陽だまり', 'オーロラ',
] as const;

/** Every section maps to an existing setting target in its owning app. */
// 旗鯖fork(統合 2026-11-18): Hatask の項目は同じ設定画面の「Hatask」の節にある（旧テーマ・明暗は外した）。
export const HATAGOES_SETTING_INDEX = [
	{ app: 'hatask', section: 'animation', label: 'アニメーション', keywords: ['動き', 'モーション'] },
	{ app: 'hatask', section: 'calendar', label: 'カレンダー', keywords: ['週の始まり', '月曜日', '日曜日'] },
	{ app: 'hatask', section: 'planReminder', label: '予定とToDoの通知', keywords: ['予定の通知', 'ToDoの通知', '共有予定', '参加', '期日', 'リマインダー', 'タイムゾーン', 'プッシュ通知'] },
	{ app: 'hatask', section: 'moodReminder', label: 'きもち記録', keywords: ['きもちの通知', 'リマインダー', '通知時刻', 'タイムゾーン', '平均スコア', '傾向の言葉', 'ふりかえり'] },
	{ app: 'hatask', section: 'sync', label: 'データ同期', keywords: ['同期', '共有'] },
	{ app: 'hatask', section: 'dataSafety', label: 'データの安全性', keywords: ['バックアップ', '復元', '統合'] },
	{ app: 'hatask', section: 'recordTransfer', label: 'きもち・ごはん・お花の記録', keywords: ['書き出し', '読み込み', '引き継ぎ', 'JSON'] },
	{ app: 'hatask', section: 'notifications', label: 'Hataskの通知', keywords: ['実績通知', 'テスト通知', 'プッシュ通知'] },
	{ app: 'hatask', section: 'rateLimit', label: '利用制限', keywords: ['API', 'レート制限', '回数'] },
	{ app: 'hatask', section: 'help', label: 'ヘルプ', keywords: ['チュートリアル', '使い方'] },
	{ app: 'hatady', section: 'theme', label: 'Hatadyのテーマ', keywords: ['見た目', '外観', 'デザイン'] },
	{ app: 'hatady', section: 'manage', label: 'Hatadyの管理', keywords: ['教科', 'チュートリアル', '書き出し', 'エクスポート'] },
	{ app: 'hatady', section: 'sync', label: 'Hatadyの同期', keywords: ['データ共有', 'クラウド'] },
	{ app: 'hatafeed', section: 'theme', label: 'HataFeedのテーマ', keywords: ['見た目', '外観', 'デザイン', 'Hataskのテーマ'] },
	{ app: 'hatafeed', section: 'projects', label: 'プロジェクト設定', keywords: ['プロジェクト', '切り替え', '管理'] },
	{ app: 'hatafeed', section: 'tutorials', label: 'HataFeedの使い方', keywords: ['チュートリアル', '新着情報'] },
] as const satisfies readonly HatagoesSettingHit[];

export function searchHatagoesSettings(query: string, availableApps: readonly HatagoesApp[]): HatagoesSettingHit[] {
	const term = query.trim().toLocaleLowerCase();
	if (!term) return [];
	return HATAGOES_SETTING_INDEX.filter(item => availableApps.includes(item.app)
		&& [item.label, item.app, item.section, ...item.keywords].some(value => value.toLocaleLowerCase().includes(term)));
}
