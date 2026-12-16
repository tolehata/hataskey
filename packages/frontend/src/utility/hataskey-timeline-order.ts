/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export { activeUi as timelineOrderUi, setActiveUi as setTimelineOrderUi } from './active-ui.js';

// 基本タブは既存の topNav を正とする。個別の表示スイッチがあるタブの位置だけを重ねる。
export function positionExtraTabs<T extends { id: string }>(tabs: T[], order?: readonly string[]): T[] {
	if (!order?.length) return tabs;
	const extra = (id: string) => id === 'trending' || id === 'hatady';
	const result = tabs.filter(t => !extra(t.id));
	const added = tabs.filter(t => extra(t.id));
	const positions = [...new Set(order)].filter(id => tabs.some(t => t.id === id));
	for (const id of positions) {
		const index = added.findIndex(t => t.id === id);
		if (index < 0) continue;
		result.splice(Math.min(positions.indexOf(id), result.length), 0, ...added.splice(index, 1));
	}
	return [...result, ...added];
}

// UI V でサーバー設定や権限が変わったとき、新たに利用可能になったタブも表示する。
export function orderedBasicTabs<T extends string>(available: T[], order?: readonly string[]): T[] {
	if (!order?.length) return available;
	const items = new Set<string>(available);
	return [...new Set([...order.filter(id => items.has(id)) as T[], ...available])];
}
