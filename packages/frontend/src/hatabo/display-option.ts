/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { globalEvents } from '@/events.js';
import { prefer } from '@/preferences.js';
import { preferenceControls } from '@/pages/settings-redesign/settings-preferences-catalog.js';
import { displayOptions } from './ja/display-options.js';
import { copy, detail, mutation, result } from './core.js';
import { invalidated, report } from './records.js';
import type { Intent, Resolution } from './types.js';

// 設定画面で保存した場合と同じ箇所だけ更新する。設定によっては次回の読み込み時に反映される。
const timeline = new Set(['collapseRenotes', 'collapseReplies', 'enableInfiniteScroll']);
const both = new Set(['showReplyButtonInNoteFooter', 'showRenoteButtonInNoteFooter', 'showClipButtonInNoteFooter', 'showDoReactionButtonInNoteFooter',
	'showSubNoteFooterButton', 'showCopyVisibilityButtonInNoteFooter', 'showReplyInNotification', 'showGapBodyOfTheNote', 'collapseLongNoteContent']);
const onReload = new Set(['enablePullToRefresh', 'enableSeasonalScreenEffect', 'animation', 'showUnreadNotificationsCount']);

export function displayOption(d: Intent): Resolution {
	if (!d.key || !Object.hasOwn(displayOptions, d.key) || !$i) return result(copy.unsupported);
	const key = d.key as keyof typeof displayOptions;
	const setting = preferenceControls.find(s => s.key === key && s.kind === 'switch');
	if (!setting || typeof prefer.s[key] !== 'boolean') return result(copy.unsupported);
	const owner = $i.id;
	const links = [{ label: setting.label, path: '/settings?focusSetting=' + encodeURIComponent(setting.canonicalSearchId) }];
	// 新設定の「アニメーションを減らす」は animation の反転値。
	const value = () => key === 'animation' ? !prefer.s.animation : prefer.s[key];
	const enabled = value();
	if (d.list || d.on == null) return result(i18n.ts.settings, { links, table: detail([[setting.label, enabled ? copy.on : copy.off]]) });
	if (enabled === d.on) return result(copy.noChanges, { links });
	const label = setting.label;

	function change(before: boolean, after: boolean, undo = false): Resolution {
		const same = () => $i?.id === owner && value() === before;
		if (!same()) return result(copy.stale);
		const views = report(i18n.ts.settings, undo ? 'undo' : 'configure', label, [[label, before ? copy.on : copy.off, after ? copy.on : copy.off]], links);
		if (onReload.has(key)) views.answer.text += '\n' + copy.displayReload;
		return mutation('displayOption.' + (undo ? 'undo' : 'configure'), { key, after }, views.preview, async () => {
			if (!same()) throw invalidated();
			await prefer.commit(key, key === 'animation' ? !after : after);
			if (timeline.has(key) || both.has(key)) globalEvents.emit('reloadTimeline');
			if (both.has(key)) globalEvents.emit('reloadNotification');
			return { id: key, answer: views.answer, undo: undo ? undefined : async () => change(after, before, true) };
		}, { confirm: undo || key === 'animation' && !after });
	}

	return change(enabled, d.on);
}
