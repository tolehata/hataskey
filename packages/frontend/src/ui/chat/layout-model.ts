/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Endpoints } from 'cherrypick-js';

export type ChatLayout = Endpoints['hata/ui-c/save']['req']['layout'];
export type ChatItem = ChatLayout['menu'][number];
export type Section = 'menu' | 'timelines' | 'threads';
export type MenuSource = { id: string; visible?: boolean; name?: string };

export const baseTabs = ['home', 'local', 'social', 'global', 'trending', 'hatady'];
const linkedTabs = ['ohtl', 'oltl', 'ctl'] as const;
export type LinkedTimeline = typeof linkedTabs[number];
export function isLinkedTimeline(id: string): id is LinkedTimeline {
	return linkedTabs.some(tab => tab === id);
}

export function supportedTimeline(id: string) {
	return baseTabs.includes(id) || isLinkedTimeline(id) || /^(?:list|antenna|channel):[a-zA-Z0-9._-]+$/.test(id);
}
export const standardMenu = ['search', 'notifications', 'chat', 'drive', 'favorites', 'announcements', 'hatagoes', 'lists', 'antennas', 'channels', 'explore', 'followRequests', 'uiSetup'];
const reserved = new Set(['timeline', 'more', 'admin', 'settings', 'hatabo', 'post', 'realtime']);
const validId = /^[a-zA-Z0-9._:-]{1,100}$/;

export function timelineId(id: string) {
	return id === 'following' ? 'home' : id === 'mixed' ? 'global' : id;
}

function entries(items: readonly MenuSource[], extra: string[]) {
	const found = new Map<string, ChatItem>();
	for (const { id, visible = true, name } of [...items, ...extra.map((id): MenuSource => ({ id, visible: false }))]) {
		if (found.has(id) || !validId.test(id)) continue;
		found.set(id, { id, visible, pinned: false, ...(name ? { name: name.slice(0, 80) } : {}) });
	}
	return Array.from(found.values());
}

// 旧版の固定ボタンはレイアウトに存在しない。保存済みの位置・表示設定と上限いっぱいの並びはそのままにする。
export function withDefaultHatabo(layout: ChatLayout): ChatLayout {
	if (layout.menu.length >= 256 || layout.menu.some(item => item.id === 'hatabo')) return layout;
	return { ...layout, menu: [{ id: 'hatabo', visible: true, pinned: false }, ...layout.menu] };
}

// 保存済みの並びと非表示の指定はそのまま使う。連携情報は端末ごとに判定し、レイアウトには持たせない。
export function withSupportedTimelines(layout: ChatLayout): ChatLayout {
	const timelines = layout.timelines.filter(t => t.id !== 'bubble' && t.id !== 'media');
	if (!timelines.some(t => t.visible && supportedTimeline(t.id))) {
		const home = timelines.find(t => t.id === 'home');
		if (home) timelines[timelines.indexOf(home)] = { ...home, visible: true };
		else if (timelines.length < 128) timelines.unshift({ id: 'home', visible: true, pinned: false });
	}
	for (const id of linkedTabs) {
		if (timelines.length < 128 && !timelines.some(t => t.id === id)) timelines.push({ id, visible: true, pinned: false });
	}
	return { ...layout, timelines };
}

export function importChatLayout(menu: readonly MenuSource[], top: readonly MenuSource[], trending: boolean, hatady: boolean): ChatLayout {
	const tabs = top.map(s => ({ ...s, id: timelineId(s.id) }))
		.filter(s => isLinkedTimeline(s.id) || (baseTabs.includes(s.id) && !['trending', 'hatady'].includes(s.id)));
	const timelines = entries([...tabs, { id: 'trending', visible: trending }, { id: 'hatady', visible: hatady }], baseTabs);
	if (!timelines.some(t => t.visible)) timelines.find(t => t.id === 'home')!.visible = true;
	return withSupportedTimelines(withDefaultHatabo({
		timelines,
		menu: entries(menu.filter(s => !reserved.has(s.id)), standardMenu).slice(0, 256),
		threads: [],
		showWidgets: true,
		showProgress: true,
		showExamples: true,
		motion: true,
	}));
}

// ローカルとソーシャルは返信込みとファイル限定の同時指定を受け付けない。
export function timelinePatch(id: string, change: Partial<ChatItem>): Partial<ChatItem> {
	if (id === 'local' || id === 'social') {
		if (change.onlyFiles) return { ...change, withReplies: false };
		if (change.withReplies) return { ...change, onlyFiles: false };
	}
	return change;
}

export function visibleItems(items: readonly ChatItem[]) {
	// 過去の保存データの pinned は並び順に反映しない。
	return items.filter(t => t.visible);
}

// hata/ui-c/save の threads.maxItems と同じ。非表示のスレッドも保存件数に含む。
export const maxThreads = 500;
export class ThreadLimitError extends Error {}

export function hasThreadSpace(layout: ChatLayout | null, id: string) {
	return !layout || layout.threads.length < maxThreads || layout.threads.some(t => t.id === id);
}

export function rememberThread(layout: ChatLayout, id: string, name: string) {
	const found = layout.threads.find(t => t.id === id);
	if (found) {
		found.visible = true;
		return;
	}
	// 同時に複数の保存が並ぶ場合に備え、最新のレイアウトでも判定する。
	if (layout.threads.length >= maxThreads) throw new ThreadLimitError();
	layout.threads.unshift({ id, name: Array.from(name).slice(0, 80).join(''), pinned: false, visible: true });
}
