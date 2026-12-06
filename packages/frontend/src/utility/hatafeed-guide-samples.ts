/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-25): HataFeed の案内（HataFeed v3）の見本の中身。正本はキャンバス HataFeedGuide* の4枚。
// 人・イシュー・絵文字はすべて作りもの（「旗茶」は使わない）。画面の文字は、実際の HataFeed の画面に合わせる。

import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import { i18n } from '@/i18n.js';
const guideSampleCopy = i18n.ts._hata._hatafeed._guideSamples;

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
	open: { label: guideSampleCopy.statusOpen, icon: 'open' },
	planned: { label: guideSampleCopy.planned, icon: 'planned' },
	inProgress: { label: guideSampleCopy.progress, icon: 'progress' },
	next: { label: guideSampleCopy.nextFix, icon: 'next' },
	resolved: { label: guideSampleCopy.resolved, icon: 'done' },
	pending: { label: guideSampleCopy.checking, icon: 'clock' },
	approved: { label: guideSampleCopy.registered, icon: 'done' },
	rejected: { label: guideSampleCopy.rejected, icon: 'ban' },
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
	{ icon: 'home', label: guideSampleCopy.home },
	{ icon: 'issue', label: guideSampleCopy.issues },
	{ icon: 'map', label: guideSampleCopy.roadmap },
	{ icon: 'smile', label: guideSampleCopy.emoji },
	{ icon: 'flask', label: guideSampleCopy.beta },
];

const NEW_ISSUE: HataFeedGuideCanItem = { en: 'NEW ISSUE', label: guideSampleCopy.createIssue, icon: 'issuePlus' };
const ISSUES: HataFeedGuideCanItem = { en: 'ISSUES', label: guideSampleCopy.viewIssues, icon: 'issue' };
const ROADMAP: HataFeedGuideCanItem = { en: 'ROADMAP', label: guideSampleCopy.roadmap, icon: 'map' };
const BETA: HataFeedGuideCanItem = { en: 'BETA', label: guideSampleCopy.betaFeatures, icon: 'flask' };

/** PC のホームの「やれること」。カスタム絵文字の管理の権限がある人は、申請ではなく追加とポータル */
export function guideCanItems(canManage: boolean): readonly HataFeedGuideCanItem[] {
	return [
		NEW_ISSUE,
		ISSUES,
		canManage ? { en: 'ADD EMOJI', label: guideSampleCopy.addEmoji, icon: 'emoji' } : { en: 'EMOJI REQUEST', label: guideSampleCopy.emojiRequest, icon: 'emoji' },
		canManage ? { en: 'CUSTOM EMOJI', label: guideSampleCopy.customEmoji, icon: 'emojiCheck' } : { en: 'MY EMOJI', label: guideSampleCopy.myEmoji, icon: 'emojiCheck' },
		ROADMAP,
		BETA,
	];
}

/** スマホの「やれること」（イシューのタブ） */
export const GUIDE_PHONE_CAN: readonly HataFeedGuideCanItem[] = [NEW_ISSUE, ISSUES, ROADMAP, BETA];
/** スマホの「やれること」（絵文字のタブ） */
export const GUIDE_PHONE_REQUEST: readonly HataFeedGuideCanItem[] = [{ en: 'EMOJI REQUEST', label: guideSampleCopy.requestEmoji, icon: 'emoji' }];

/** ＋メニュー「Create」のタイル */
export function guideCreateItems(canManage: boolean): readonly Labeled[] {
	return [
		{ icon: 'bug', label: guideSampleCopy.reportBug },
		{ icon: 'bulb', label: guideSampleCopy.sendFeatureRequest },
		{ icon: 'download', label: guideSampleCopy.sendAdoptionRequest },
		{ icon: 'emoji', label: canManage ? guideSampleCopy.addEmoji : guideSampleCopy.requestEmoji },
		{ icon: 'emojiCheck', label: canManage ? guideSampleCopy.customEmoji : guideSampleCopy.myEmoji },
		{ icon: 'map', label: guideSampleCopy.roadmap },
	];
}

export const GUIDE_TRAIL: readonly { readonly icon: HataFeedIconName; readonly label: string; readonly stats: readonly Stat[]; readonly rate: string }[] = [
	{ icon: 'emoji', label: guideSampleCopy.emoji, stats: [{ count: 14, label: guideSampleCopy.requested, accent: false }, { count: 9, label: guideSampleCopy.approved, accent: true }], rate: '64%' },
	{ icon: 'issue', label: guideSampleCopy.issues, stats: [{ count: 11, label: guideSampleCopy.created, accent: false }, { count: 7, label: guideSampleCopy.resolvedCount, accent: true }], rate: '58%' },
];

export const GUIDE_ISSUES: readonly HataFeedGuideIssueItem[] = [
	{ status: 'open', title: guideSampleCopy.sampleDraftsDisappear, no: '#148', category: guideSampleCopy.bug, comments: 3, hearts: 12 },
	{ status: 'planned', title: guideSampleCopy.sampleWeeklyCalendar, no: '#147', category: guideSampleCopy.featureRequest, comments: 5, hearts: 21 },
	{ status: 'inProgress', title: guideSampleCopy.sampleReadStatus, no: '#145', category: guideSampleCopy.bug, comments: 8, hearts: 9 },
	{ status: 'resolved', title: guideSampleCopy.samplePostDelay, no: '#136', category: guideSampleCopy.betaFeatures, comments: 6, hearts: 18 },
];

export const GUIDE_ISSUES_LONG: readonly HataFeedGuideIssueItem[] = [
	...GUIDE_ISSUES.slice(0, 3),
	{ status: 'open', title: guideSampleCopy.sampleReactionList, no: '#144', category: guideSampleCopy.adoptionRequest, comments: 2, hearts: 6 },
	{ status: 'next', title: guideSampleCopy.sampleEmojiSearchSlow, no: '#139', category: guideSampleCopy.bug, comments: 4, hearts: 15 },
	GUIDE_ISSUES[3],
	{ status: 'open', title: guideSampleCopy.sampleImageOrientation, no: '#141', category: guideSampleCopy.unresolved, comments: 11, hearts: 4 },
];

/** 「週で見たい」で見つかったもの */
export const GUIDE_FOUND: readonly HataFeedGuideIssueItem[] = [
	GUIDE_ISSUES[1],
	{ status: 'resolved', title: guideSampleCopy.sampleColorByWeek, no: '#128', category: guideSampleCopy.featureRequest, comments: 2, hearts: 7 },
];

export const GUIDE_ACTIVITY: readonly HataFeedGuideActivityItem[] = [
	{ icon: 'reply', who: 'こまち', verb: guideSampleCopy.verbCommented, what: guideSampleCopy.sampleDraftsDisappear, at: guideSampleCopy.n5MinAgo, unread: true },
	{ icon: 'planned', who: '#147', verb: guideSampleCopy.verbPlanned, what: guideSampleCopy.sampleWeeklyCalendar, at: guideSampleCopy.n1HourAgo, unread: true },
	{ icon: 'emoji', who: ':yatta:', verb: guideSampleCopy.verbRegistered, what: guideSampleCopy.whatEmojiRequest, at: guideSampleCopy.yesterday, unread: false },
	{ icon: 'heart', who: 'ゆずき', verb: guideSampleCopy.verbLiked, what: guideSampleCopy.sampleDraftsDisappear, at: guideSampleCopy.yesterday, unread: false },
	{ icon: 'question', who: 'あおい', verb: guideSampleCopy.verbAsked, what: guideSampleCopy.sampleWeeklyCalendar, at: guideSampleCopy.n2DaysAgo, unread: false },
	{ icon: 'done', who: '#136', verb: guideSampleCopy.verbResolved, what: guideSampleCopy.samplePostDelay, at: guideSampleCopy.n3DaysAgo, unread: false },
	{ icon: 'emojiCheck', who: ':tea_time:', verb: guideSampleCopy.verbRegistered, what: guideSampleCopy.whatEmojiRequest, at: guideSampleCopy.n4DaysAgo, unread: false },
];

export const GUIDE_ISSUE_STEPS: readonly HataFeedGuideStep[] = [
	{ icon: 'inbox', label: guideSampleCopy.received },
	{ icon: 'planned', label: guideSampleCopy.planned },
	{ icon: 'progress', label: guideSampleCopy.progress },
	{ icon: 'done', label: guideSampleCopy.resolvedCount },
];

export const GUIDE_EMOJI_STEPS: readonly HataFeedGuideStep[] = [
	{ icon: 'up', label: guideSampleCopy.requested },
	{ icon: 'eye', label: guideSampleCopy.checked },
	{ icon: 'ban', label: guideSampleCopy.rejected },
];

/** 絵文字の申請の4手順 */
export const GUIDE_WIZARD_STEPS = [guideSampleCopy.select, guideSampleCopy.nameCategory, guideSampleCopy.source, guideSampleCopy.finalCheck] as const;

export const GUIDE_OWN: readonly HataFeedGuideOwnItem[] = [
	{ name: 'yatta', status: 'approved' },
	{ name: 'nemui', status: 'pending' },
	{ name: 'hmm', status: 'rejected' },
	{ name: 'tea_time', status: 'approved' },
];

export const GUIDE_OWN_STATS: readonly Stat[] = [
	{ count: 1, label: guideSampleCopy.awaitingReview, accent: false },
	{ count: 2, label: guideSampleCopy.registered, accent: true },
	{ count: 1, label: guideSampleCopy.declined, accent: false },
];

export const GUIDE_REVIEWS: readonly { readonly name: HataFeedGuideEmojiName; readonly who: HataFeedGuidePerson }[] = [
	{ name: 'yatta', who: 'みなと' },
	{ name: 'nemui', who: 'こまち' },
	{ name: 'hata_wave', who: 'ゆずき' },
];

export const GUIDE_ROADMAP: readonly HataFeedGuideRoadmapItem[] = [
	{ status: 'next', title: guideSampleCopy.sampleFasterEmojiSearch, no: '#139', hearts: 15 },
	{ status: 'inProgress', title: guideSampleCopy.sampleNotificationGrouping, no: '#146', hearts: 25 },
	{ status: 'planned', title: guideSampleCopy.sampleWeekView, no: '#147', hearts: 21 },
];

/** 設定のプロジェクトの操作 */
export const GUIDE_PROJECT_ACTIONS: readonly Labeled[] = [
	{ icon: 'download', label: guideSampleCopy.export },
	{ icon: 'pen', label: guideSampleCopy.edit },
	{ icon: 'plus', label: guideSampleCopy.add },
	{ icon: 'pause', label: guideSampleCopy.pause },
	{ icon: 'trash', label: guideSampleCopy.delete },
];

/** カスタム絵文字ポータルの見本（カスタム絵文字の管理の権限がある人だけの絵） */
export const GUIDE_CATEGORIES: readonly { readonly label: string; readonly count: number }[] = [
	{ label: guideSampleCopy.all, count: 20 },
	{ label: guideSampleCopy.mood, count: 9 },
	{ label: guideSampleCopy.food, count: 6 },
	{ label: guideSampleCopy.words, count: 5 },
];
export const GUIDE_PORTAL: readonly HataFeedGuideEmojiName[] = [
	'hata_ok', 'yatta', 'nemui', 'tea_time',
	'arigato', 'hmm', 'hata_wave', 'hata_ok',
	'tea_time', 'nemui', 'arigato', 'yatta',
	'hata_wave', 'hata_ok', 'hmm', 'tea_time',
	'yatta', 'arigato', 'nemui', 'hata_wave',
];
