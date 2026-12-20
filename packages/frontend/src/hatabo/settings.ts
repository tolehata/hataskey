/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SearchIndexItem } from '@/utility/inapp-search.js';
import { genSearchIndexes } from '@/utility/inapp-search.js';
import { initIntlString } from '@/utility/intl-string.js';
import { buildSettingsCatalogV2, searchSettingsV2 } from '@/utility/settings-search-v2.js';
import { toSettingsControlCatalogItemsV2 } from '@/utility/settings-control-search-v2.js';
import { mergeRedesignedPreferenceSearchItems, redesignedPreferenceStableIdAliases, settingsDestinationCatalogItemsV2, suppressLegacyPreferenceSearchMarkers } from '@/pages/settings-redesign/settings-preferences-search-index.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { HATA_LOOK_FAMILIES, HATA_LOOK_NAMES, HATA_LOOK_THEMES, isHataLookTheme, isLightHataLook } from '@/utility/hata-look.js';
import type { ChatItem } from '@/ui/chat/layout-model.js';
import { timelinePatch } from '@/ui/chat/layout-model.js';
import { allowedMenu, allowedTimeline, chatTheme, editWorkspace, ensureWorkspace, icon, label, loadTheme, menuItems, saveTheme, timelineItems, workspace } from '@/ui/chat/workspace.js';
import { timelineOrderUi } from '@/utility/hataskey-timeline-order.js';
import { arrangeItems } from './ja/preference-intents.js';
import { settingUndo } from './setting-undo.js';
import { ask, copy, detail, mutation, result } from './core.js';
import { invalidated, report } from './records.js';
import type { Resolver } from './types.js';

const ui = i18n.ts._hata._uiC;
const links = [{ label: 'Hataskey UI C', path: '/settings/ui/each?focusSetting=cProgress' }];

async function buildCatalog() {
	await initIntlString(true);
	const [legacy, current] = await Promise.all([import('search-index:settings'), import('search-index-v2:settings')]);
	const generated = toSettingsControlCatalogItemsV2(current.settingsControlSearchIndexV2, i18n.ts as unknown as Record<string, unknown>);
	const catalog = buildSettingsCatalogV2(genSearchIndexes(legacy.searchIndexes as SearchIndexItem[]), mergeRedesignedPreferenceSearchItems(generated, $i?.policies.canUseUiC === true), undefined,
		settingsDestinationCatalogItemsV2(), redesignedPreferenceStableIdAliases(generated));
	suppressLegacyPreferenceSearchMarkers(catalog);
	return catalog;
}

let index: ReturnType<typeof buildCatalog> | undefined;
let includesUiC = false;
export const settings: Resolver = async (d, ctx) => {
	const query = d.query?.trim();
	if (!query) return ask(copy.whatSetting, 'query');
	ctx.phase(copy.searching, true);
	const allowed = $i?.policies.canUseUiC === true;
	if (includesUiC !== allowed) {
		includesUiC = allowed;
		index = undefined;
	}
	index ??= buildCatalog().catch(e => { index = undefined; throw e; });
	const catalog = await index;
	const hits = searchSettingsV2(catalog, query, { limit: 24, suggestionsLimit: 6, includeSuggestions: true });
	const matches = [...hits.results, ...hits.suggestions].filter(t => t.searchable);
	const items = [...new Map(matches.map(t => [t.stableId, t])).values()].sort((a, b) => Number(b.source === 'control') - Number(a.source === 'control')).slice(0, 8);
	return result(items.length ? copy.matchedSettings : copy.noMatch, { links: [
		...items.map(t => ({ label: t.label + ' · ' + t.categoryLabel, path: '/settings?focusSetting=' + encodeURIComponent(t.stableId) })),
		{ label: i18n.ts.settings, path: '/settings' },
	] });
};

export const preferences: Resolver = async d => {
	if (d.kind === 'displayOption') return (await import('./display-option.js')).displayOption(d);
	if (d.kind === 'look') {
		await loadTheme();
		const current = chatTheme.value;
		const next = d.value;
		if (d.list || !isHataLookTheme(next)) {
			const family = HATA_LOOK_FAMILIES.find(t => t.id === d.family);
			const themes = HATA_LOOK_THEMES.filter(t => (!d.preview || d.preview.includes(t)) && (!family || family.themes.includes(t)) &&
				(!d.mode || (d.mode === 'light') === isLightHataLook(t)));
			return result(d.unknown ? copy.chooseTheme : ui.theme + ' · ' + HATA_LOOK_NAMES[current].en, {
				themes: d.current ? [current] : themes, links: $i?.policies.canUseUiC ? links : undefined,
			}, { ...d, awaiting: true });
		}
		if (next === current) return result(copy.noChanges);
		const views = report('Hatask', 'configure', i18n.ts.theme, [[ui.theme, HATA_LOOK_NAMES[current].en, HATA_LOOK_NAMES[next].en]]);
		return mutation('look.configure', { next }, { ...views.preview, themes: [next] }, async () => {
			if (chatTheme.value !== current) throw invalidated();
			await saveTheme(next);
			const undo = settingUndo(next, ui.theme, [[ui.theme, HATA_LOOK_NAMES[current].en, HATA_LOOK_NAMES[next].en]],
				() => chatTheme.value === next, async () => { await saveTheme(current); });
			return { id: next, answer: { ...views.answer, themes: [next] }, undo };
		});
	}

	if (d.kind === 'order' && d.section !== 'menu') {
		const target = d.orderTarget || timelineOrderUi;
		if (target === 'simple' || target === 'hataskey3' || target === 'virtual') {
			return (await import('./timeline-order.js')).commonOrder(d, target);
		}
		if (target !== 'code') return result(copy.unsupported);
	}
	if (!$i?.policies.canUseUiC) return result(ui.unavailable);
	await ensureWorkspace();
	const original = workspace.value;
	if (!original) return result(copy.failed);
	if (d.section === 'layout' && d.kind === 'timelineOption') {
		const option = d.field;
		if (!['showProgress', 'showExamples', 'showWidgets', 'motion'].includes(option ?? '')) return result(copy.unsupported);
		const key = option as 'showProgress' | 'showExamples' | 'showWidgets' | 'motion';
		if (d.list) return result('Hataskey UI C', { table: detail([[ui[key], original[key] ? copy.on : copy.off]]), links });
		if (d.on == null) return result(copy.unsupported);
		const on = d.on;
		if (original[key] === on) return result(copy.noChanges);
		const views = report('Hataskey UI C', 'configure', ui[key], [[ui[key], original[key] ? copy.on : copy.off, on ? copy.on : copy.off]], links);
		return mutation('timelineOption.configure', { key, on }, views.preview, async () => {
			await editWorkspace(layout => {
				if (layout[key] !== original[key]) throw invalidated();
				layout[key] = on;
			});
			const undo = settingUndo(key, ui[key], [[ui[key], original[key] ? copy.on : copy.off, on ? copy.on : copy.off]],
				() => !!$i?.policies.canUseUiC && workspace.value?.[key] === on, async () => {
					await editWorkspace(layout => {
						if (layout[key] !== on) throw invalidated();
						layout[key] = original[key];
					});
				}, links);
			return { id: key, answer: views.answer, undo };
		});
	}
	const section = d.section === 'menu' ? 'menu' : 'timelines';
	const items = section === 'menu' ? menuItems.value : timelineItems.value;
	const title = section === 'menu' ? ui.menu : ui.timelines;
	const labels = items.map(item => label(item, section));
	const ids = items.map(item => item.id);
	const order = { target: 'code' as const, section, items: items.map((item, i) => ({ id: item.id, label: labels[i], icon: icon(item, section) })) } as const;
	if (d.kind === 'order' && d.list || d.orderBase && JSON.stringify(d.orderBase) !== JSON.stringify(ids)) {
		return result(d.list ? 'Hataskey UI C · ' + title : copy.stale, { order, links }, { ...d, orderTarget: 'code', awaiting: true });
	}
	const target = original[section].find(t => t.id === d.item);
	const apply = async (fn: (items: ChatItem[]) => void) => editWorkspace(next => {
		if (JSON.stringify(next[section]) !== JSON.stringify(original[section])) throw invalidated();
		fn(next[section]);
	});

	if (d.kind === 'order') {
		const next: string[] | null = arrangeItems(ids, d);
		if (!next || next.some(id => !ids.includes(id))) return result(copy.invalid, { links, order });
		if (next.every((id, i) => id === ids[i])) return result(copy.noChanges);
		const ordered = next.map(id => items.find(item => item.id === id)!);
		const fields: [string, string, string][] = ordered.map((item, i) => [String(i + 1), labels[i], label(item, section)]);
		const views = report('Hataskey UI C', 'configure', title, fields, links);
		return mutation('order.configure', { target: 'code', section, next }, views.preview, async () => {
			await apply(all => {
				const replacements = [...ordered];
				const changed = all.map(t => ids.includes(t.id) ? { ...replacements.shift()! } : t);
				all.splice(0, all.length, ...changed);
			});
			const listIds = (all: ChatItem[]) => all.filter(t => t.visible && (section === 'menu' ? allowedMenu(t) : allowedTimeline(t))).map(t => t.id);
			const matches = (all: ChatItem[]) => JSON.stringify(listIds(all)) === JSON.stringify(next);
			const undo = settingUndo('code.' + section, title, fields,
				() => !!$i?.policies.canUseUiC && !!workspace.value && matches(workspace.value[section]), async () => {
					await editWorkspace(layout => {
						const all = layout[section];
						if (!matches(all)) throw invalidated();
						const byId = new Map(all.map(t => [t.id, t]));
						let i = 0;
						for (const [index, row] of all.entries()) {
							if (ids.includes(row.id)) all[index] = byId.get(ids[i++])!;
						}
					});
				}, links);
			return { id: 'code.' + section, answer: views.answer, undo };
		});
	}
	if (!target) return result(copy.noMatch, { links });
	if (section === 'menu' ? !allowedMenu(target) : !allowedTimeline(target)) return result(copy.notAllowed, { links });
	const field = d.field;
	const fields = {
		visible: i18n.ts.show, withRenotes: ui.withRenotes, withSensitive: i18n.ts.withSensitive,
		formTop: ui.formTop, onlyFiles: i18n.ts.withFiles, hideBots: ui.hideBots, localOnly: i18n.ts.localOnly, withReplies: i18n.ts.withReplies,
	};
	if (!field || !Object.hasOwn(fields, field)) return result(copy.unsupported);
	const key = field as keyof typeof fields;
	if (key !== 'visible' && (section === 'menu' || target.id === 'hatady' || key === 'localOnly' && ['media', 'local'].includes(target.id))) return result(copy.unsupported, { links });
	if (d.list) return result(label(target, section), {
		table: detail([[fields[key], target[key] == null ? copy.unset : target[key] ? copy.on : copy.off]]), links,
	});
	if (d.on == null) return result(copy.unsupported);
	if (key === 'visible' && !d.on && section === 'timelines' && !items.some(t => t.id !== target.id)) return result(ui.keepOne, { links });
	const on = d.on;
	if (target[key] === on) return result(copy.noChanges);
	const patch = section === 'timelines' ? timelinePatch(target.id, { [key]: on }) : { [key]: on };
	if (patch[key] !== on) return result(copy.unsupported, { links });
	const changes = (Object.keys(patch) as (keyof typeof fields)[]).filter(k => target[k] !== patch[k]);
	const rows: [string, string, string][] = changes.map(k => [fields[k], target[k] == null ? copy.unset : target[k] ? copy.on : copy.off, patch[k] ? copy.on : copy.off]);
	const views = report(title, 'configure', label(target, section), rows, links);
	return mutation(d.kind + '.configure', { id: target.id, field, on }, views.preview, async () => {
		await apply(all => { Object.assign(all.find(item => item.id === target.id)!, patch); });
		const unchanged = (item?: ChatItem) => !!item && (section === 'menu' ? allowedMenu(item) : allowedTimeline(item)) &&
			changes.every(k => item[k] === patch[k]);
		const undo = settingUndo(target.id, label(target, section), rows,
			() => !!$i?.policies.canUseUiC && unchanged(workspace.value?.[section].find(item => item.id === target.id)), async () => {
				await editWorkspace(layout => {
					const item = layout[section].find(row => row.id === target.id);
					if (!item || !unchanged(item)) throw invalidated();
					// 他の画面で変更された無関係なフィルターはそのままにする。
					for (const k of changes) {
						if (target[k] == null) Reflect.deleteProperty(item, k);
						else Object.assign(item, { [k]: target[k] });
					}
				});
			}, links);
		return { id: target.id, answer: views.answer, undo };
	});
};
