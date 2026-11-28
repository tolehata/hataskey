/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-25): HataFeed の案内（HataFeed v3）の見本の中身。正本はキャンバス HataFeedGuide* の4枚。
// 人・イシュー・絵文字はすべて作りもの（「旗茶」は使わない）。画面の文字は、実際の HataFeed の画面に合わせる。

import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';

/** PC・スマホの画面の絵。design（全体のデザイン）は、この2つの home を並べる */
export type HataFeedGuideDeviceScene = 'home' | 'create' | 'nav' | 'find' | 'issues' | 'request' | 'own' | 'portal' | 'news' | 'admin' | 'settings';
export type HataFeedGuideScene = HataFeedGuideDeviceScene | 'design';

export type HataFeedGuideStatus = 'open' | 'planned' | 'inProgress' | 'next' | 'resolved' | 'pending' | 'approved' | 'rejected';
export type HataFeedGuideEmojiName = 'hata_ok' | 'nemui' | 'yatta' | 'tea_time' | 'arigato' | 'hmm' | 'hata_wave';
export type HataFeedGuidePerson = 'あおい' | 'みなと' | 'こまち' | 'ゆずき';
export type HataFeedGuideCanItem = { readonly en: string; readonly label: string; readonly icon: HataFeedIconName };
export type HataFeedGuideIssueItem = { readonly status: HataFeedGuideStatus; readonly title: string; readonly no: string; readonly category: string; readonly comments: number; readonly hearts: number };
export type HataFeedGuideActivityItem = { readonly icon: HataFeedIconName; readonly who: string; readonly verb: string; readonly what: string; readonly at: string; readonly unread: boolean };
export type HataFeedGuideStep = { readonly icon: HataFeedIconName; readonly label: string };
export type HataFeedGuideOwnItem = { readonly name: HataFeedGuideEmojiName; readonly status: HataFeedGuideStatus };
export type HataFeedGuideRoadmapItem = { readonly status: HataFeedGuideStatus; readonly title: string; readonly no: string; readonly hearts: number };
type Labeled = { readonly icon: HataFeedIconName; readonly label: string };
type Stat = { readonly count: number; readonly label: string; readonly accent: boolean };

export const GUIDE_STATUS: Record<HataFeedGuideStatus, Labeled> = {
	open: { label: '受付中', icon: 'open' },
	planned: { label: '対応予定', icon: 'planned' },
	inProgress: { label: '対応中', icon: 'progress' },
	next: { label: '次回修正', icon: 'next' },
	resolved: { label: '解決済み', icon: 'done' },
	pending: { label: '確認中', icon: 'clock' },
	approved: { label: '登録済み', icon: 'done' },
	rejected: { label: 'リジェクト', icon: 'ban' },
};

export const GUIDE_PEOPLE: Record<HataFeedGuidePerson, string> = { あおい: '#7FB59A', みなと: '#8FA7D9', こまち: '#E0A06B', ゆずき: '#C98FB8' };

export const GUIDE_FACES = {
	smile: ['M8.5 10v.01M15.5 10v.01', 'M8 14c2 2.5 6 2.5 8 0'],
	sleep: ['M7.5 10h2.5M14 10h2.5', 'M10.5 15h3'],
	joy: ['M7.5 10.5l1.5-1.5 1.5 1.5M13.5 10.5l1.5-1.5 1.5 1.5', 'M8 13.5h8a4 4 0 0 1-8 0z'],
	flat: ['M8.5 10v.01M15.5 10v.01', 'M9 15h6'],
	wink: ['M8.5 10v.01M14 10h3', 'M8 14c2 2.5 6 2.5 8 0'],
} as const;

export const GUIDE_EMOJI: Record<HataFeedGuideEmojiName, { readonly color: string; readonly face: keyof typeof GUIDE_FACES }> = {
	hata_ok: { color: '#F2C14E', face: 'smile' },
	nemui: { color: '#8FA7D9', face: 'sleep' },
	yatta: { color: '#F28C9E', face: 'joy' },
	tea_time: { color: '#7FB59A', face: 'wink' },
	arigato: { color: '#E0A06B', face: 'smile' },
	hmm: { color: '#C9A15A', face: 'flat' },
	hata_wave: { color: '#79B8C4', face: 'joy' },
};

export const GUIDE_TABS: readonly Labeled[] = [
	{ icon: 'home', label: 'ホーム' },
	{ icon: 'issue', label: 'イシュー' },
	{ icon: 'map', label: 'ロードマップ' },
	{ icon: 'smile', label: '絵文字' },
	{ icon: 'flask', label: 'ベータ' },
];

const NEW_ISSUE: HataFeedGuideCanItem = { en: 'NEW ISSUE', label: 'イシューを作成', icon: 'issuePlus' };
const ISSUES: HataFeedGuideCanItem = { en: 'ISSUES', label: 'イシューを見る', icon: 'issue' };
const ROADMAP: HataFeedGuideCanItem = { en: 'ROADMAP', label: 'ロードマップ', icon: 'map' };
const BETA: HataFeedGuideCanItem = { en: 'BETA', label: 'ベータ機能', icon: 'flask' };

/** PC のホームの「やれること」。カスタム絵文字の管理の権限がある人は、申請ではなく追加とポータル */
export function guideCanItems(canManage: boolean): readonly HataFeedGuideCanItem[] {
	return [
		NEW_ISSUE,
		ISSUES,
		canManage ? { en: 'ADD EMOJI', label: '絵文字を追加', icon: 'emoji' } : { en: 'EMOJI REQUEST', label: '絵文字申請', icon: 'emoji' },
		canManage ? { en: 'CUSTOM EMOJI', label: 'カスタム絵文字', icon: 'emojiCheck' } : { en: 'MY EMOJI', label: '申請した絵文字', icon: 'emojiCheck' },
		ROADMAP,
		BETA,
	];
}

/** スマホの「やれること」（イシューのタブ） */
export const GUIDE_PHONE_CAN: readonly HataFeedGuideCanItem[] = [NEW_ISSUE, ISSUES, ROADMAP, BETA];
/** スマホの「やれること」（絵文字のタブ） */
export const GUIDE_PHONE_REQUEST: readonly HataFeedGuideCanItem[] = [{ en: 'EMOJI REQUEST', label: '絵文字を申請', icon: 'emoji' }];

/** ＋メニュー「Create」のタイル */
export function guideCreateItems(canManage: boolean): readonly Labeled[] {
	return [
		{ icon: 'bug', label: '不具合を報告' },
		{ icon: 'bulb', label: '機能要望を送信' },
		{ icon: 'download', label: '取り入れ要望を送信' },
		{ icon: 'emoji', label: canManage ? '絵文字を追加' : '絵文字を申請' },
		{ icon: 'emojiCheck', label: canManage ? 'カスタム絵文字' : '申請した絵文字' },
		{ icon: 'map', label: 'ロードマップ' },
	];
}

export const GUIDE_TRAIL: readonly { readonly icon: HataFeedIconName; readonly label: string; readonly stats: readonly Stat[]; readonly rate: string }[] = [
	{ icon: 'emoji', label: '絵文字', stats: [{ count: 14, label: '申請', accent: false }, { count: 9, label: '承認', accent: true }], rate: '64%' },
	{ icon: 'issue', label: 'イシュー', stats: [{ count: 11, label: '作成', accent: false }, { count: 7, label: '解決', accent: true }], rate: '58%' },
];

export const GUIDE_ISSUES: readonly HataFeedGuideIssueItem[] = [
	{ status: 'open', title: '下書きが消えることがある', no: '#148', category: '不具合', comments: 3, hearts: 12 },
	{ status: 'planned', title: 'カレンダーを週で見たい', no: '#147', category: '機能要望', comments: 5, hearts: 21 },
	{ status: 'inProgress', title: '通知の既読がそろわない', no: '#145', category: '不具合', comments: 8, hearts: 9 },
	{ status: 'resolved', title: '投稿前の秒数を選びたい', no: '#136', category: 'ベータ機能', comments: 6, hearts: 18 },
];

export const GUIDE_ISSUES_LONG: readonly HataFeedGuideIssueItem[] = [
	...GUIDE_ISSUES.slice(0, 3),
	{ status: 'open', title: 'リアクション一覧を見たい', no: '#144', category: '取入要望', comments: 2, hearts: 6 },
	{ status: 'next', title: '絵文字の検索が重い', no: '#139', category: '不具合', comments: 4, hearts: 15 },
	GUIDE_ISSUES[3],
	{ status: 'open', title: '画像の向きが変わる', no: '#141', category: '未解決', comments: 11, hearts: 4 },
];

/** 「週で見たい」で見つかったもの */
export const GUIDE_FOUND: readonly HataFeedGuideIssueItem[] = [
	GUIDE_ISSUES[1],
	{ status: 'resolved', title: '予定を週ごとに色分けしたい', no: '#128', category: '機能要望', comments: 2, hearts: 7 },
];

export const GUIDE_ACTIVITY: readonly HataFeedGuideActivityItem[] = [
	{ icon: 'reply', who: 'こまち', verb: 'がコメント', what: '下書きが消えることがある', at: '5分前', unread: true },
	{ icon: 'planned', who: '#147', verb: 'が対応予定に', what: 'カレンダーを週で見たい', at: '1時間前', unread: true },
	{ icon: 'emoji', who: ':yatta:', verb: 'を登録', what: '絵文字の申請', at: '昨日', unread: false },
	{ icon: 'heart', who: 'ゆずき', verb: 'がいいね', what: '下書きが消えることがある', at: '昨日', unread: false },
	{ icon: 'question', who: 'あおい', verb: 'から質問', what: 'カレンダーを週で見たい', at: '2日前', unread: false },
	{ icon: 'done', who: '#136', verb: 'が解決', what: '投稿前の秒数を選びたい', at: '3日前', unread: false },
	{ icon: 'emojiCheck', who: ':tea_time:', verb: 'を登録', what: '絵文字の申請', at: '4日前', unread: false },
];

export const GUIDE_ISSUE_STEPS: readonly HataFeedGuideStep[] = [
	{ icon: 'inbox', label: '受付' },
	{ icon: 'planned', label: '対応予定' },
	{ icon: 'progress', label: '対応中' },
	{ icon: 'done', label: '解決' },
];

export const GUIDE_EMOJI_STEPS: readonly HataFeedGuideStep[] = [
	{ icon: 'up', label: '申請' },
	{ icon: 'eye', label: '確認' },
	{ icon: 'ban', label: 'リジェクト' },
];

/** 絵文字の申請の4手順 */
export const GUIDE_WIZARD_STEPS = ['選択', '名前と分類', '出典', '最終確認'] as const;

export const GUIDE_OWN: readonly HataFeedGuideOwnItem[] = [
	{ name: 'yatta', status: 'approved' },
	{ name: 'nemui', status: 'pending' },
	{ name: 'hmm', status: 'rejected' },
	{ name: 'tea_time', status: 'approved' },
];

export const GUIDE_OWN_STATS: readonly Stat[] = [
	{ count: 1, label: '確認待ち', accent: false },
	{ count: 2, label: '登録済み', accent: true },
	{ count: 1, label: '見送り', accent: false },
];

export const GUIDE_REVIEWS: readonly { readonly name: HataFeedGuideEmojiName; readonly who: HataFeedGuidePerson }[] = [
	{ name: 'yatta', who: 'みなと' },
	{ name: 'nemui', who: 'こまち' },
	{ name: 'hata_wave', who: 'ゆずき' },
];

export const GUIDE_ROADMAP: readonly HataFeedGuideRoadmapItem[] = [
	{ status: 'next', title: '絵文字の検索を速くする', no: '#139', hearts: 15 },
	{ status: 'inProgress', title: '通知のまとめ方を見直す', no: '#146', hearts: 25 },
	{ status: 'planned', title: 'カレンダーの週の表示', no: '#147', hearts: 21 },
];

/** 設定のプロジェクトの操作 */
export const GUIDE_PROJECT_ACTIONS: readonly Labeled[] = [
	{ icon: 'download', label: '書き出し' },
	{ icon: 'pen', label: '編集' },
	{ icon: 'plus', label: '追加' },
	{ icon: 'pause', label: '停止' },
	{ icon: 'trash', label: '削除' },
];

/** カスタム絵文字ポータルの見本（カスタム絵文字の管理の権限がある人だけの絵） */
export const GUIDE_CATEGORIES: readonly { readonly label: string; readonly count: number }[] = [
	{ label: 'すべて', count: 20 },
	{ label: 'きもち', count: 9 },
	{ label: 'たべもの', count: 6 },
	{ label: 'ことば', count: 5 },
];
export const GUIDE_PORTAL: readonly HataFeedGuideEmojiName[] = [
	'hata_ok', 'yatta', 'nemui', 'tea_time',
	'arigato', 'hmm', 'hata_wave', 'hata_ok',
	'tea_time', 'nemui', 'arigato', 'yatta',
	'hata_wave', 'hata_ok', 'hmm', 'tea_time',
	'yatta', 'arigato', 'nemui', 'hata_wave',
];
