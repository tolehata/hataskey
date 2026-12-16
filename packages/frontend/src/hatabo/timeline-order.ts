/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import { basicTimelineTypes, isAvailableBasicTimeline } from '@/timelines.js';
import { timelineId } from '@/ui/chat/layout-model.js';
import { reorderHk3TopNav } from '@/components/hataskey3/hk3-mobile-order.js';
import { positionExtraTabs, orderedBasicTabs } from '@/utility/hataskey-timeline-order.js';
import { isHataskeyTimelineAllowed } from '@/utility/hataskey-timeline-availability.js';
import { normalizeTopNavIcons, basicTimelineIconClass } from '@/utility/timeline-icons.js';
import { arrangeItems } from './ja/preference-intents.js';
import { copy, mutation, result } from './core.js';
import { settingUndo } from './setting-undo.js';
import { report, invalidated } from './records.js';
import type { Intent, OrderDraft, OrderTarget, Resolution } from './types.js';

const ui = i18n.ts._hata._uiC;
const titles = { simple: 'Hataskey UI', hataskey3: 'Hataskey UI S', virtual: 'Hataskey UI V', code: 'Hataskey UI C' };

function visible(target: OrderTarget): OrderDraft['items'] {
	if (target === 'virtual') {
		const ids = orderedBasicTabs(basicTimelineTypes.filter(isAvailableBasicTimeline), prefer.s['virtual.timelineOrder']);
		return ids.map(id => ({ id, label: i18n.ts._timelines[id], icon: basicTimelineIconClass(id) }));
	}
	const items = normalizeTopNavIcons(prefer.s['simpleUi.topNav'])
		.filter(t => t.visible && ['following', 'local', 'social', 'mixed'].includes(t.id) && isHataskeyTimelineAllowed(t.id))
		.map(t => ({ id: timelineId(t.id), label: t.label, icon: t.icon }));
	if (prefer.s['simpleUi.showTrendingTab']) items.push({ id: 'trending', label: i18n.ts._hata._hataskeyUi3.tabTrending, icon: 'ti ti-flame' });
	if (prefer.s['simpleUi.showHatadyTab']) items.push({ id: 'hatady', label: 'Hatady', icon: 'ti ti-book-2' });
	return positionExtraTabs(items, prefer.s['simpleUi.extraTabOrder']);
}

export function commonOrder(d: Intent, target: Exclude<OrderTarget, 'code'>): Resolution {
	const items = visible(target);
	if (!items.length) return result(copy.noMatch);
	const ids = items.map(item => item.id);
	const title = titles[target];
	const order: OrderDraft = { target, section: 'timelines', items };
	const context = { ...d, orderTarget: target, awaiting: true };
	if (d.list) return result(title + ' · ' + ui.timelines, { order }, context);
	if (d.orderBase && JSON.stringify(d.orderBase) !== JSON.stringify(ids)) return result(copy.stale, { order }, context);
	const next: string[] | null = arrangeItems(ids, d);
	if (!next || next.some(id => !ids.includes(id))) return result(copy.invalid, { order }, context);
	if (next.every((id, i) => id === ids[i])) return result(copy.noChanges, { order }, context);
	const fields: [string, string, string][] = next.map((id, i) => [String(i + 1), items[i].label, items[ids.indexOf(id)].label]);
	const views = report(target === 'virtual' ? title : 'Hataskey UI / UI S', 'configure', ui.timelines, fields);
	const id = target + '.timelines';
	return mutation('order.configure', { target, next }, views.preview, async () => {
		if (JSON.stringify(visible(target)) !== JSON.stringify(items)) throw invalidated();
		if (target === 'virtual') {
			const stored = prefer.s['virtual.timelineOrder'];
			const available = new Set(ids);
			const remaining = [...next];
			const order = stored.map(id => available.has(id) ? remaining.shift() : id).filter((id): id is string => !!id);
			const previous = [...stored];
			const applied = [...new Set([...order, ...remaining])];
			await prefer.commit('virtual.timelineOrder', applied);
			const undo = settingUndo(id, title + ' · ' + ui.timelines, fields,
				() => JSON.stringify(prefer.s['virtual.timelineOrder']) === JSON.stringify(applied),
				async () => { await prefer.commit('virtual.timelineOrder', previous); });
			return { id, answer: views.answer, undo };
		} else {
			const nav = prefer.s['simpleUi.topNav'];
			const previous = nav.map(t => ({ ...t }));
			const extra = [...prefer.s['simpleUi.extraTabOrder']];
			const mobile = miLocalStorage.getItem('hataskeyUi3MobileOrder');
			const base = next.map(id => id === 'home' ? 'following' : id === 'global' ? 'mixed' : id);
			// UI S の端末用ピッカーは表示順の逆。非表示項目やカスタムアイコンを維持する。
			const ordered = reorderHk3TopNav(nav, base.toReversed());
			await prefer.commit('simpleUi.topNav', ordered);
			await prefer.commit('simpleUi.extraTabOrder', base);
			miLocalStorage.removeItem('hataskeyUi3MobileOrder');
			const applied = JSON.stringify([ordered, base]);
			const undo = settingUndo(id, 'Hataskey UI / UI S · ' + ui.timelines, fields,
				() => JSON.stringify([prefer.s['simpleUi.topNav'], prefer.s['simpleUi.extraTabOrder']]) === applied &&
					miLocalStorage.getItem('hataskeyUi3MobileOrder') == null,
				async () => {
					await prefer.commit('simpleUi.topNav', previous);
					await prefer.commit('simpleUi.extraTabOrder', extra);
					if (mobile != null) miLocalStorage.setItem('hataskeyUi3MobileOrder', mobile);
				});
			return { id, answer: views.answer, undo };
		}
	});
}
