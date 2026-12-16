/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 左上の ≡ から開く左メニュー（chrome/VSideMenu.vue）の並びと、項目を押したときの行き先。
// 並びは本物の UI S のスマホの左メニュー（ui/simple.vue の drawerNav）と同じく、HataSideStudio（utility/hata-side-studio.ts）の
// 有効なプロファイルの「拡大」の並び（グループ・ボタン・ウィジェット）。保存の読み方も本物（sanitizeHataSideStudioStore）に任せる。
// 移したモックの logic/side-studio.js も同じ並びを読むが、本物の保存を読む方を正とする（課題文）。
// 保存は端末の localStorage：UI S 専用の hataSideStudioUiS を先に、なければ共通の hataSideStudio。どちらもなければ、
// UI S の設定のサイドバーの並び（simpleUi.sidebar）から作った既定（UI S が初めて開いたときに作るものと同じ）。保存はしない（読むだけ）。
// 出す項目は drawerNav と同じく、もっと！の項目（navbarItemDef）の show が false のものと、つないでいない外部通知を除く。
// 行き先は drawerNav の sidebarItemClick・studioItemClick と同じ道筋。画面は VActions.openRoute で開く（中身は Task 28）。

import { openUiSetup } from '../open-ui-setup.js';
import type { HataSideButton, HataSideNode, HataSideStudioStore, HataSideWidget, SidebarSourceItem } from '@/utility/hata-side-studio.js';
import { miLocalStorage } from '@/local-storage.js';
import { navbarItemDef } from '@/navbar.js';
import { prefer } from '@/preferences.js';
import { clearCache } from '@/utility/clear-cache.js';
import { normalizeHatagoesSidebar } from '@/utility/hatagoes-sidebar.js';
import {
	HATA_SIDE_STUDIO_STORAGE_KEY,
	HATA_SIDE_STUDIO_UI_S_STORAGE_KEY,
	createDefaultStore,
	getActiveHataSideProfile,
	getHataSideStudioGroupDisplayName,
	getHataSideStudioMenuDisplayLabel,
	getHataSideWidgetDisplayLabel,
	sanitizeHataSideStudioStore,
} from '@/utility/hata-side-studio.js';
import { SIDEBAR_ICON_OVERRIDES } from '@/utility/sidebar-icon-overrides.js';

/** 読む保存の名前（先に読む順）。開いている間に、ほかのタブでこれが変わったら描き直す */
export const SIDE_MENU_STORAGE_KEYS = [HATA_SIDE_STUDIO_UI_S_STORAGE_KEY, HATA_SIDE_STUDIO_STORAGE_KEY] as const;

type Shape = HataSideButton['shape'];
type Size = HataSideButton['size'];

/** 左メニューのボタン（名前は表示の名前、絵は Tabler の ti ti-*） */
export type SideMenuButton = {
	type: 'button';
	id: string;
	menuId: string;
	icon: string;
	label: string;
	shape: Shape;
	size: Size;
	showLabel: boolean;
	/** リスト・アンテナのボタンが指すもの */
	targetId?: string;
};
/** 左メニューのウィジェット（中身は描かず、絵と名前の札にする） */
export type SideMenuWidget = { type: 'widget'; id: string; kind: string; label: string; shape: Shape; size: Size };
export type SideMenuLeaf = SideMenuButton | SideMenuWidget;
export type SideMenuGroup = { type: 'group'; id: string; name: string; showName: boolean; columns: 1 | 2 | 3; masonry: boolean; children: SideMenuLeaf[] };
export type SideMenuNode = SideMenuLeaf | SideMenuGroup;
export type SideMenuProfile = { columns: 1 | 2 | 3; nodes: SideMenuNode[] };

type NavbarDef = { show?: boolean; to?: string; action?: (ev?: MouseEvent) => void };
const navbarDef = (id: string) => (navbarItemDef as unknown as Record<string, NavbarDef | undefined>)[id];

/** UI S の設定のサイドバーの並び（HataSideStudio の既定の材料。外のリンクの項目もここにある） */
function sidebarSource(): SidebarSourceItem[] {
	return normalizeHatagoesSidebar(prefer.s['simpleUi.sidebar']);
}

function readStore(): HataSideStudioStore {
	for (const key of SIDE_MENU_STORAGE_KEYS) {
		const raw = miLocalStorage.getItem(key);
		if (raw == null) continue;
		try {
			return sanitizeHataSideStudioStore(JSON.parse(raw), sidebarSource());
		} catch {
			// 読めない保存は次の保存へ
		}
	}
	return createDefaultStore(sidebarSource());
}

/** その項目を出すか（drawerNav の studioMenuItemAvailable） */
export function sideMenuItemAvailable(menuId: string): boolean {
	if (menuId === 'externalNotifications') return prefer.s['external.enabled'] && prefer.s['external.token'] != null;
	return navbarDef(menuId)?.show !== false;
}

/** 絵は Tabler の ti ti-* だけ（ほかは点の絵。モックの logic/side-studio.js と同じ）。本物の表示の差し替え（SIDEBAR_ICON_OVERRIDES）を先に */
function iconOf(b: HataSideButton): string {
	const icon = SIDEBAR_ICON_OVERRIDES[b.menuId] ?? b.icon;
	return /^ti ti-[a-z0-9-]+$/.test(icon) ? icon : 'ti ti-point';
}

function toButton(b: HataSideButton): SideMenuButton | null {
	if (!sideMenuItemAvailable(b.menuId)) return null;
	return {
		type: 'button',
		id: b.id,
		menuId: b.menuId,
		icon: iconOf(b),
		label: getHataSideStudioMenuDisplayLabel(b.menuId, b.label),
		shape: b.shape,
		size: b.size,
		showLabel: b.showLabel,
		...(b.targetId ? { targetId: b.targetId } : {}),
	};
}

function toWidget(w: HataSideWidget): SideMenuWidget {
	return { type: 'widget', id: w.id, kind: w.kind, label: getHataSideWidgetDisplayLabel(w.kind, w.label), shape: w.shape, size: w.size };
}

function toLeaf(n: HataSideButton | HataSideWidget): SideMenuLeaf | null {
	return n.type === 'button' ? toButton(n) : toWidget(n);
}

function toNode(n: HataSideNode): SideMenuNode | null {
	if (n.type !== 'group') return toLeaf(n);
	const children = n.children.map(toLeaf).filter((c): c is SideMenuLeaf => c != null);
	if (children.length === 0) return null;
	return { type: 'group', id: n.id, name: getHataSideStudioGroupDisplayName(n.name), showName: n.showName, columns: n.columns, masonry: n.masonry, children };
}

/** 左メニューの並びを読む（開くたびに読み直す） */
export function readSideMenu(): SideMenuProfile {
	const profile = getActiveHataSideProfile(readStore());
	return {
		columns: profile.expanded.columns,
		nodes: profile.expanded.nodes.map(toNode).filter((n): n is SideMenuNode => n != null),
	};
}

/** drawerNav の sidebarItemClick の道筋（timeline は本物ではページの頭へ送るか / を開く。UI V では / を開く） */
const ROUTES: Readonly<Partial<Record<string, string>>> = {
	timeline: '/',
	search: '/search',
	notifications: '/my/notifications',
	externalNotifications: '/my/external-notifications',
	chat: '/chat',
	announcements: '/announcements',
	drive: '/my/drive',
	favorites: '/my/favorites',
	hatabo: '/hatabo',
	hatagoes: '/hatagoes',
	hatask: '/hatask',
	hatafeed: '/hatafeed',
	hatady: '/hatady',
	earthquake: '/earthquake',
	explore: '/explore',
	followRequests: '/my/follow-requests',
	channels: '/channels',
	lists: '/my/lists',
	// 本物は最後に開いたアンテナを読んで開くか、選ぶ帯を出す（どちらも UI S の中だけにある）。UI V では一覧を開く
	antennas: '/my/antennas',
};

/**
 * 左メニューのボタンを押した（drawerNav の studioItemClick・sidebarItemClick と同じ行き先）。
 * 画面は openRoute で開く。UI の切り替え・リロード・キャッシュのクリアと、もっと！の項目の action は本物と同じ処理を呼ぶ
 */
export function openSideMenuItem(item: Pick<SideMenuButton, 'menuId' | 'targetId'>, ev: MouseEvent | undefined, openRoute: (path: string) => void): void {
	const id = item.menuId;
	if (item.targetId && id === 'lists') {
		miLocalStorage.setItem('hatasabaLastListId', item.targetId);
		openRoute(`/timeline/list/${item.targetId}`);
		return;
	}
	if (item.targetId && id === 'antennas') {
		miLocalStorage.setItem('hatasabaLastAntennaId', item.targetId);
		openRoute(`/timeline/antenna/${item.targetId}`);
		return;
	}
	// UI S の設定で外のリンクにした項目は、新しいタブで開く
	const source = sidebarSource().find(x => x.id === id);
	if (source?.external && source.url) {
		window.open(source.url, '_blank', 'noopener');
		return;
	}
	const path = ROUTES[id];
	if (path != null) {
		openRoute(path);
		return;
	}
	if (id === 'uiSetup') {
		openUiSetup();
		return;
	}
	if (id === 'reload') {
		window.location.reload();
		return;
	}
	if (id === 'cacheClear') {
		void clearCache();
		return;
	}
	// HataSideStudio は「もっと！」（navbarItemDef）の項目も置ける。知らない項目だけ本物の定義に任せる
	const def = navbarDef(id);
	if (def == null || def.show === false) return;
	if (typeof def.to === 'string') {
		openRoute(def.to);
		return;
	}
	def.action?.(ev);
}

/** ウィジェットの札を押したときの行き先（drawerNav の studioWidgetClick。ないものは null） */
export function sideMenuWidgetRoute(kind: string): string | null {
	if (kind === 'flowers') return '/hatask';
	if (kind === 'notifications') return '/my/notifications';
	if (kind === 'announcements') return '/announcements';
	return null;
}
