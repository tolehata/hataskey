/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, ref, shallowRef } from 'vue';
import type { ChatItem, ChatLayout, MenuSource, Section } from './layout-model.js';
import { importChatLayout, isLinkedTimeline, supportedTimeline, withDefaultHatabo, withSupportedTimelines, timelineId, timelinePatch, visibleItems } from './layout-model.js';
import { linkedTimelineEnabled } from './linked-timelines.js';
import { configuredHighlight } from './highlight.js';
import { initialMenu } from './studio.js';
import { prefer } from '@/preferences.js';
import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import { navbarItemDef } from '@/navbar.js';
import { store } from '@/store.js';
import { getHataSideStudioMenuDisplayLabel, HATA_SIDE_STUDIO_STORAGE_KEY, HATA_SIDE_STUDIO_UI_S_STORAGE_KEY } from '@/utility/hata-side-studio.js';
import { positionExtraTabs } from '@/utility/hataskey-timeline-order.js';
import { isHataskeyTimelineAllowed } from '@/utility/hataskey-timeline-availability.js';
import { useHataLook, hataLookVars } from '@/utility/hata-look.js';
import { normalizeHatagoesSidebar } from '@/utility/hatagoes-sidebar.js';
import { SIDEBAR_ICON_OVERRIDES } from '@/utility/sidebar-icon-overrides.js';

const copy = i18n.ts._hata._uiC;
export const workspace = shallowRef<ChatLayout | null>(null);
export const layoutError = ref('');
export const layoutSaving = ref(false);
const look = useHataLook({ prefersDark: () => store.s.darkMode });
export const chatTheme = computed(look.theme);
// 旗鯖fork(2026-12-19): 描く配色。テーマを引き継いだアカウントでは、当てているテーマの配色（chatTheme は保存した id のまま、選ぶ画面に使う）
export const chatLook = computed(look.current);
export const themeVars = computed(() => hataLookVars(chatLook.value));
export const saveTheme = look.save;
export const themeSaving = look.saving;
export const loadTheme = () => look.ready.value ? Promise.resolve() : look.load();
let revision = 0;
let owner: string | null = null;
let loading: Promise<void> | undefined;
let queued: Promise<void> = Promise.resolve();
export const motion = computed(() => prefer.r.animation.value && (workspace.value?.motion ?? true));

function studioMenu(): MenuSource[] {
	return initialMenu(normalizeHatagoesSidebar(prefer.s['simpleUi.sidebar']), [
		miLocalStorage.getItem(HATA_SIDE_STUDIO_STORAGE_KEY),
		miLocalStorage.getItem(HATA_SIDE_STUDIO_UI_S_STORAGE_KEY),
	]);
}

function defaults() {
	const layout = importChatLayout(studioMenu(), prefer.s['simpleUi.topNav'], prefer.s['simpleUi.showTrendingTab'], prefer.s['simpleUi.showHatadyTab']);
	const order = prefer.s['simpleUi.extraTabOrder'];
	if (order?.length) {
		const shown = (t: ChatItem) => t.visible && allowedTimeline(t);
		const sorted = positionExtraTabs(layout.timelines.filter(shown), order.map(timelineId));
		let index = 0;
		layout.timelines = layout.timelines.map(t => shown(t) ? sorted[index++] : t);
	}
	if (!layout.timelines.some(t => t.visible && allowedTimeline(t))) layout.timelines.find(t => t.id === 'home')!.visible = true;
	return layout;
}

async function read(id: string, seed: boolean) {
	const result = await misskeyApi('hata/ui-c/get', {});
	if (owner !== id || $i?.id !== id) return;
	configuredHighlight.value = result.highlight;
	if (result.layout != null) {
		workspace.value = withSupportedTimelines(withDefaultHatabo(result.layout));
		revision = result.revision;
	} else if (seed) {
		const layout = defaults();
		try {
			const saved = await misskeyApi('hata/ui-c/save', { layout, revision: 0 });
			if (id !== owner || $i?.id !== id) return;
			workspace.value = layout;
			revision = saved.revision;
		} catch (error) {
			if ((error as { code?: string }).code !== 'UI_C_CONFLICT') throw error;
			await read(id, false);
		}
	}
}

export function ensureWorkspace(refresh = false) {
	const id = $i?.id;
	if (!id || !$i?.policies.canUseUiC) return Promise.resolve();
	if (owner !== id) {
		owner = id;
		loading = undefined;
		workspace.value = null;
		configuredHighlight.value = undefined;
		revision = 0;
	}
	if (!look.ready.value) void look.load();
	if (loading) return loading;
	if (workspace.value && !refresh) return Promise.resolve();
	layoutError.value = '';
	loading = read(id, true).catch(() => {
		if (id === owner) layoutError.value = i18n.ts.somethingHappened;
	}).finally(() => { if (id === owner) loading = undefined; });
	return loading;
}

export async function editWorkspace(change: (next: ChatLayout) => void | false, refresh = false) {
	const id = $i?.id;
	if (!id || !$i?.policies.canUseUiC) throw new Error(copy.unavailable);
	const apply = async () => {
		// 応答を失った保存の再試行もこの列で直列化し、別の設定変更を巻き戻さない。
		await ensureWorkspace(refresh);
		if (refresh && layoutError.value) throw new Error(layoutError.value);
		if (owner !== id || $i?.id !== id || !$i.policies.canUseUiC || !workspace.value) throw new Error(copy.unavailable);
		const next = structuredClone(workspace.value);
		if (change(next) === false) return;
		// 旧版との読み書きに必要な値だけを残し、次の保存からはすべて固定解除とする。
		for (const item of [...next.menu, ...next.timelines, ...next.threads]) item.pinned = false;
		// 連携先しか残っていない別端末では、ホームを一時表示したままスレッドなどを保存できる。
		const available = (t: ChatItem) => t.visible && allowedTimeline(t);
		if (!next.timelines.some(t => t.visible) || (workspace.value.timelines.some(available) && !next.timelines.some(available))) {
			layoutError.value = copy.keepOne;
			throw new Error(copy.keepOne);
		}
		layoutSaving.value = true;
		layoutError.value = '';
		try {
			const saved = await misskeyApi('hata/ui-c/save', { revision, layout: next });
			if (owner === id && id === $i?.id) {
				workspace.value = next;
				revision = saved.revision;
			}
		} catch (error) {
			if ((error as { code?: string }).code === 'UI_C_CONFLICT') {
				await read(id, false);
				layoutError.value = copy.conflict;
			} else {
				layoutError.value = i18n.ts.somethingHappened;
			}
			throw error;
		} finally {
			layoutSaving.value = false;
		}
	};
	const result = queued.then(apply);
	queued = result.catch(() => {});
	return result;
}

export function updateItem(section: Section, id: string, change: Partial<ChatItem>) {
	return editWorkspace(next => {
		const item = next[section].find(x => x.id === id);
		if (item && section === 'timelines' && !allowedTimeline(item)) throw new Error(copy.unavailable);
		if (item) Object.assign(item, section === 'timelines' ? timelinePatch(item.id, change) : change);
	});
}

const tabs: Record<string, [string, string]> = {
	home: [i18n.ts.home, 'home'],
	local: [i18n.ts._timelines.local, 'planet'],
	social: [i18n.ts._timelines.social, 'users'],
	global: [i18n.ts._timelines.global, 'world'],
	ohtl: [i18n.ts._hata._timelineCustom.ohtlLabel, 'home-share'],
	oltl: [i18n.ts._hata._timelineCustom.oltlLabel, 'world-share'],
	ctl: [i18n.ts._hata._concrnt.ctlLabel, 'concrnt-icon'],
	trending: [i18n.ts._hata._hataskeyUi3.tabTrending, 'flame'],
	hatady: ['Hatady', 'book-2'],
	list: [i18n.ts.lists, 'list'],
	antenna: [i18n.ts.antennas, 'antenna'],
	channel: [i18n.ts.channel, 'device-tv'],
	note: [copy.thread, 'message-circle'],
	dm: [i18n.ts.chat, 'lock'],
	room: [i18n.ts.chat, 'users'],
};

export function allowedTimeline(t: ChatItem) {
	if (isLinkedTimeline(t.id)) return linkedTimelineEnabled(t.id);
	return supportedTimeline(t.id) && isHataskeyTimelineAllowed(t.id);
}

export function allowedMenu(t: ChatItem) {
	const [key] = t.id.split(':');
	if (key === 'hatabo') return $i?.policies.canUseHatabo === true;
	if (key === 'externalNotifications') return prefer.s['external.enabled'] && !!prefer.s['external.token'];
	return navbarItemDef[key]?.show !== false && (!!navbarItemDef[key] || ['lists', 'antennas', 'uiSetup', 'reload', 'cacheClear'].includes(key) || prefer.s['simpleUi.sidebar'].some(s => s.id === key && s.external));
}

export function label(t: ChatItem, section: Section) {
	const [key] = t.id.split(':');
	if (section === 'menu') return t.name || navbarItemDef[key]?.title || getHataSideStudioMenuDisplayLabel(key);
	return t.name || tabs[key]?.[0] || key;
}

export function icon(t: ChatItem, section: Section) {
	const [key] = t.id.split(':');
	if (section === 'menu') return SIDEBAR_ICON_OVERRIDES[key] || navbarItemDef[key]?.icon || prefer.s['simpleUi.sidebar'].find(b => b.id === key)?.icon || 'ti ti-point';
	return key === 'ctl' ? 'concrnt-icon' : 'ti ti-' + (tabs[key]?.[1] ?? 'hash');
}

export const timelineItems = computed<ChatItem[]>(() => {
	const timelines = visibleItems(workspace.value?.timelines ?? []);
	const allowed = timelines.filter(allowedTimeline);
	// 別の端末で連携先だけを残していた場合も、未連携の端末で画面を空にしない。
	if (!allowed.length && timelines.some(t => isLinkedTimeline(t.id))) {
		return [{ id: 'home', visible: true, pinned: false }];
	}
	return allowed;
});
export const menuItems = computed(() => visibleItems(workspace.value?.menu ?? []).filter(allowedMenu));
export const threadItems = computed(() => visibleItems(workspace.value?.threads ?? []));
