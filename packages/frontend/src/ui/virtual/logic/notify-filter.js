/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 通知の一覧（右上のカプセルから伸びる板）のタブ・フィルタ・日付の見出し。本物の通知の画面（pages/notifications.vue）に合わせる。
// 本物のメンションとダイレクトは投稿の一覧（notes/mentions）なので、返信やダイレクトの通知は「標準」にも出る。
// three も DOM も使わない。

/** 本物と同じ 7 つのタブ（順も同じ） */
export const NOTIFY_TABS = Object.freeze([
	{ id: 'all', label: 'すべて', icon: 'bell' },
	{ id: 'mention', label: 'メンション', icon: 'at' },
	{ id: 'direct', label: 'ダイレクト', icon: 'mail' },
	{ id: 'standard', label: '標準', icon: 'message' },
	{ id: 'hatady', label: 'Hatady', icon: 'book-2' },
	{ id: 'hatask', label: 'Hatask', icon: 'flower' },
	{ id: 'hataFeed', label: 'HataFeed', icon: 'message-report' },
]);

/** フィルタ（出す通知の種類を選ぶ）に出す種類と名前。group は本物のフィルタの節（標準・Hatady・Hatask・HataFeed） */
export const NOTIFY_TYPES = Object.freeze([
	{ id: 'reaction', label: 'リアクション', group: 'standard' },
	{ id: 'reply', label: '返信', group: 'standard' },
	{ id: 'mention', label: 'メンション', group: 'standard' },
	{ id: 'quote', label: '引用', group: 'standard' },
	{ id: 'renote', label: 'リノート', group: 'standard' },
	{ id: 'follow', label: 'フォロー', group: 'standard' },
	{ id: 'receiveFollowRequest', label: 'フォローリクエスト', group: 'standard' },
	{ id: 'achievementEarned', label: '実績の獲得', group: 'standard' },
	{ id: 'hatady', label: 'Hatady の日記', group: 'hatady' },
	{ id: 'hatask', label: 'Hatask の予定・ToDo', group: 'hatask' },
	{ id: 'hataFeed', label: 'HataFeed', group: 'hataFeed' },
]);

const MENTION_TYPES = new Set(['reply', 'mention', 'quote']);

/** 通知のカテゴリ。宛先を絞ったメンションはダイレクト */
export function categoryOf(n) {
	if (n.type === 'hatady' || n.type === 'hatask' || n.type === 'hataFeed') return n.type;
	if (n.type === 'mention' && n.visibility === 'specified') return 'direct';
	if (MENTION_TYPES.has(n.type)) return 'mention';
	return 'standard';
}

const TAB_HAS = {
	all: () => true,
	mention: c => c === 'mention' || c === 'direct',
	direct: c => c === 'direct',
	standard: c => c === 'mention' || c === 'direct' || c === 'standard',
	hatady: c => c === 'hatady',
	hatask: c => c === 'hatask',
	hataFeed: c => c === 'hataFeed',
};

/**
 * タブとフィルタで絞る（順はそのまま）。
 * @param {{ type: string }[]} list
 * @param {{ tab: string, excluded: Iterable<string> }} opts excluded はフィルタで切った種類
 */
export function filterNotifications(list, { tab, excluded }) {
	const off = new Set(excluded);
	const has = TAB_HAS[tab] ?? TAB_HAS.all;
	return list.filter(n => !off.has(n.type) && has(categoryOf(n)));
}

const dayKey = t => {
	const d = new Date(t);
	return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** 日付の見出しの字（渡されないときの日本語。本物の画面は言語ファイルから引いた字を渡す） */
const DAY_LABELS = Object.freeze({ today: '今日', yesterday: '昨日', date: d => `${d.getMonth() + 1}月${d.getDate()}日` });

/**
 * 日付の見出しで分ける（今日・昨日・M月D日）。並びは渡した順のまま。
 * @param {{ at: number }[]} list
 * @param {number} now
 * @param {{ today: string, yesterday: string, date: (d: Date) => string }} [labels] 見出しの字。省くと日本語
 * @returns {{ label: string, items: object[] }[]}
 */
export function groupByDay(list, now, labels = DAY_LABELS) {
	const today = dayKey(now);
	const y = new Date(now);
	y.setDate(y.getDate() - 1);
	const yesterday = dayKey(y.getTime());
	const groups = [];
	for (const item of list) {
		const k = dayKey(item.at);
		let g = groups.at(-1);
		if (!g || g.key !== k) {
			const d = new Date(item.at);
			g = { key: k, label: k === today ? labels.today : k === yesterday ? labels.yesterday : labels.date(d), items: [] };
			groups.push(g);
		}
		g.items.push(item);
	}
	return groups.map(({ label, items }) => ({ label, items }));
}
