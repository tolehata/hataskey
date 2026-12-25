/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 左上のカプセルから開く左メニューの並び。本物の UI S のスマホの左メニュー（ui/simple.vue の drawerNav）と同じく、
// HataSideStudio（utility/hata-side-studio.ts）の有効なプロファイルの「拡大」の並び（グループ・ボタン・ウィジェット）から描く。
// 保存は端末の localStorage：UI S 専用の hataSideStudioUiS を先に、なければ共通の hataSideStudio を読む。どちらもなければ既定の並び。
// もっと！・設定・リアルタイム・管理は並びの外（メニューの下の固定の段）に描くので、並びからは除く。three も DOM も使わない。

export const SIDE_STUDIO_KEYS = ['hataSideStudioUiS', 'hataSideStudio'];
const FIXED_IDS = new Set(['more', 'settings', 'realtime', 'admin']);
const DEAD_IDS = new Set(['whatsNew', 'portal', 'groups']);
const ALIASES = { hataGoes: 'hatagoes' };

// 本物の HATA_SIDE_STUDIO_MENU_STORAGE_LABELS と同じ表示名（hatagoes は Hatask）
const LABELS = {
	timeline: 'タイムライン', search: '検索', notifications: '通知', externalNotifications: '外部通知', chat: 'メッセージ',
	announcements: 'お知らせ', drive: 'ドライブ', favorites: 'お気に入り', hatask: 'Hatask', hatafeed: 'HataFeed', hatady: 'Hatady',
	hatagoes: 'Hatask', earthquake: '地震・津波情報', uiSetup: 'UI切り替え', explore: 'みつける', followRequests: 'フォロー申請',
	channels: 'チャンネル', reload: 'リロード', cacheClear: 'キャッシュをクリア',
};
const GROUP_NAMES = { basic: '基本機能', hata: 'Hataskey独自', discover: '発見・交流', more: 'その他' };
// 本物の fallbackSidebar と同じ並び
const FALLBACK = [
	['timeline', 'home', 'basic'], ['search', 'search', 'basic'], ['notifications', 'bell', 'basic'], ['externalNotifications', 'bell', 'basic'],
	['chat', 'messages', 'basic'], ['announcements', 'speakerphone', 'basic'], ['drive', 'cloud', 'basic'], ['favorites', 'star', 'basic'],
	['hatagoes', 'sparkles', 'hata'], ['earthquake', 'activity', 'hata'],
	['uiSetup', 'wand', 'discover'], ['explore', 'hash', 'discover'], ['followRequests', 'user-plus', 'discover'], ['channels', 'device-tv', 'discover'],
	['reload', 'refresh', 'more'], ['cacheClear', 'trash', 'more'],
];

const SHAPES = new Set(['rounded', 'circle', 'pill']);
const SIZES = new Set(['small', 'normal', 'large']);
const str = (v, max = 80) => (typeof v === 'string' && v.length <= max ? v : null);
const columnsOf = v => (v === 1 || v === 2 || v === 3 ? v : 1);
const iconOf = v => (typeof v === 'string' && /^ti ti-[a-z0-9-]+$/.test(v) ? v : 'ti ti-point');

function makeButton(menuId, icon) {
	return { type: 'button', id: `button-${menuId}`, menuId, icon: `ti ti-${icon}`, label: LABELS[menuId], shape: 'rounded', size: 'normal', showLabel: true };
}

/** 既定の並び（本物の createDefaultProfile と同じ：続いた同じ種類をひとまとまりのグループにし、グループは 2 列で名前を出す） */
export function defaultSideProfile() {
	const nodes = [];
	let group = null;
	for (const [menuId, icon, key] of FALLBACK) {
		if (!group || group.key !== key) {
			group = { type: 'group', id: `group-${key}`, key, name: GROUP_NAMES[key], showName: true, columns: 2, masonry: false, children: [] };
			nodes.push(group);
		}
		group.children.push(makeButton(menuId, icon));
	}
	for (const g of nodes) delete g.key;
	return { columns: 1, nodes };
}

function readButton(raw) {
	const id = str(raw.menuId);
	if (!id) return null;
	const menuId = ALIASES[id] ?? id;
	if (FIXED_IDS.has(menuId) || DEAD_IDS.has(menuId)) return null;
	return {
		type: 'button',
		id: str(raw.id) ?? `button-${menuId}`,
		menuId,
		icon: iconOf(raw.icon),
		// 知っている項目は本物と同じ表示名（保存された旧名ではなく）
		label: LABELS[menuId] ?? str(raw.label) ?? menuId,
		shape: SHAPES.has(raw.shape) ? raw.shape : 'rounded',
		size: SIZES.has(raw.size) ? raw.size : 'normal',
		showLabel: raw.showLabel !== false,
	};
}
function readWidget(raw) {
	const kind = str(raw.kind, 40);
	if (!kind) return null;
	return { type: 'widget', id: str(raw.id) ?? `widget-${kind}`, kind, label: str(raw.label) ?? kind, shape: SHAPES.has(raw.shape) ? raw.shape : 'rounded', size: SIZES.has(raw.size) ? raw.size : 'normal' };
}
function readLeaf(raw) {
	if (!raw || typeof raw !== 'object') return null;
	if (raw.type === 'button') return readButton(raw);
	if (raw.type === 'widget') return readWidget(raw);
	return null;
}
function readNode(raw) {
	if (raw?.type !== 'group') return readLeaf(raw);
	const children = Array.isArray(raw.children) ? raw.children.map(readLeaf).filter(Boolean) : [];
	if (!children.length) return null;
	return { type: 'group', id: str(raw.id) ?? 'group', name: str(raw.name) ?? '', showName: raw.showName !== false, columns: columnsOf(raw.columns), masonry: raw.masonry === true, children };
}

/**
 * 保存から左メニューの並びを読む（壊れていれば次の保存、どれもなければ既定）
 * @param {{ getItem(key: string): string | null }} storage
 * @returns {{ columns: 1 | 2 | 3, nodes: object[] }}
 */
export function readSideProfile(storage) {
	for (const key of SIDE_STUDIO_KEYS) {
		let store = null;
		try { store = JSON.parse(storage?.getItem(key) ?? 'null'); } catch { store = null; }
		const profiles = Array.isArray(store?.profiles) ? store.profiles : [];
		const profile = profiles.find(p => p?.id === store.activeProfileId) ?? profiles[0];
		const raw = profile?.expanded;
		if (!raw || !Array.isArray(raw.nodes)) continue;
		const nodes = raw.nodes.map(readNode).filter(Boolean);
		if (!nodes.length) continue;
		return { columns: columnsOf(raw.columns), nodes };
	}
	return defaultSideProfile();
}
