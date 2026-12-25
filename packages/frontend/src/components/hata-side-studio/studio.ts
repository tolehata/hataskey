/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataSideStudio の編集中の状態と操作。画面（pages/hata-side-studio.vue）が 1 つ作り、中の部品が inject で使う。

import { computed, inject, nextTick, onScopeDispose, provide, ref, shallowRef, watch } from 'vue';
import type { ComputedRef, InjectionKey } from 'vue';
import type { HataSideButton, HataSideButtonShape, HataSideButtonSize, HataSideGroup, HataSideNode, HataSidePostButtonAppearance, HataSideStudioProfile, HataSideStudioStore, HataSideWidget, HataSideWidgetKind, SidebarSourceItem } from '@/utility/hata-side-studio.js';
import type { StudioSpot } from '@/utility/hata-side-studio-drag.js';
import {
	HATA_SIDE_STUDIO_DEFAULT_PROFILE_LIMIT, applyHataSideStudioStore, cloneHataSideStudioStore,
	copyCollapsedToExpanded, copyExpandedToCollapsed, createButton, createDefaultProfile, createGroup, createHataSideStudioSourceCatalog, createWidget,
	ensureHataSideStudioInitialized, findHataSideNodeParentGroup, getActiveHataSideProfile, getHataSideNodeContainerColumns, getHataSideStudioCacheLabelSize, getHataSideStudioGroupDisplayName, getHataSideStudioMenuDisplayLabel, getHataSideStudioProfileDisplayName,
	getHataSideWidgetDisplayLabel, gradientCss, hataSideStudioNodeContainsRequiredMenu, hataSideStudioStore, mergeHataSideGroups,
} from '@/utility/hata-side-studio.js';
import { canPlaceHataSideNode, findStudioSpot, moveHataSideNode } from '@/utility/hata-side-studio-drag.js';
import { inspectHataSideContrast, parseHataSideRgb } from '@/utility/hata-side-studio-contrast.js';
import { HATA_SIDE_WIDGET_REGISTRY } from '@/utility/hata-side-studio-widgets.js';
import { SIDEBAR_ICON_OVERRIDES } from '@/utility/sidebar-icon-overrides.js';
import { antennasCache, userListsCache } from '@/cache.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { navbarItemDef } from '@/navbar.js';
import { prefer } from '@/preferences.js';
import * as os from '@/os.js';
import { useStudioDrag } from './studio-drag.js';

const copy = i18n.ts._hata._hataSideStudio._main;
const copyx = i18n.tsx._hata._hataSideStudio._main;

type StudioDialogState = {
	kind: 'confirm' | 'prompt' | 'select';
	title: string;
	text: string;
	icon: string;
	confirmLabel: string;
	cancelLabel: string;
	danger?: boolean;
	value: string;
	options: { value: string; label: string }[];
	resolve: (result: { confirmed: boolean; value: string }) => void;
};
type StudioItem = HataSideButton | HataSideWidget;
type StudioColumns = 1 | 2 | 3;

export const studioButtonShapes: { value: HataSideButtonShape; label: string }[] = [{ value: 'rounded', label: copy.rounded }, { value: 'circle', label: copy.circle }, { value: 'pill', label: copy.capsule }];
export const studioSizes: { value: HataSideButtonSize; label: string }[] = [{ value: 'small', label: copy.small }, { value: 'normal', label: copy.normal }, { value: 'large', label: copy.large }];

let swatch: CanvasRenderingContext2D | null | undefined;

/** 色の入力欄に出す #rrggbb。テーマの色や透明は、プレビューの地に重ねたときの見え方で出す */
export function studioCssColor(value: string): string {
	if (/^#[0-9a-f]{6}$/i.test(value)) return value;
	if (swatch === undefined) {
		const canvas = window.document.createElement('canvas');
		canvas.width = canvas.height = 1;
		swatch = canvas.getContext('2d', { willReadFrequently: true });
	}
	if (!swatch) return '#000000';
	const probe = window.document.createElement('i');
	window.document.body.append(probe);
	for (const color of ['var(--MI_THEME-navBg)', value]) {
		probe.style.color = color;
		swatch.fillStyle = window.getComputedStyle(probe).color;
		swatch.fillRect(0, 0, 1, 1);
	}
	probe.remove();
	return `#${[...swatch.getImageData(0, 0, 1, 1).data].slice(0, 3).map(part => part.toString(16).padStart(2, '0')).join('')}`;
}

/** アプリ本体のテーマの色。Hatask の中で開くと枠が --MI_THEME-* を書き換えるので、実物のサイドメニューと同じ色で描くために元の値を取る */
export function studioAppThemeVars(style: CSSStyleDeclaration = window.document.documentElement.style): Record<string, string> {
	return Object.fromEntries(Array.from({ length: style.length }, (_, index) => style.item(index)).filter(name => name.startsWith('--MI_THEME-')).map(name => [name, style.getPropertyValue(name)]));
}

export function studioNodeName(node: HataSideNode): string {
	if (node.type === 'group') return getHataSideStudioGroupDisplayName(node.name);
	return node.type === 'widget' ? getHataSideWidgetDisplayLabel(node.kind, node.label) : getHataSideStudioMenuDisplayLabel(node.menuId, node.label);
}

export function studioNodeIcon(node: HataSideNode): string {
	if (node.type === 'group') return 'ti ti-category';
	return node.type === 'widget' ? HATA_SIDE_WIDGET_REGISTRY[node.kind].icon : node.icon;
}

export function studioProfileName(name: string): string {
	const translated = getHataSideStudioProfileDisplayName(name);
	if (translated !== name) return translated;
	const numbered = /^プロファイル (\d+)$/.exec(name);
	return numbered == null ? name : copyx.numberedProfile({ number: numbered[1] });
}

function sidebarSource() {
	return prefer.r['simpleUi.sidebar'].value as unknown as SidebarSourceItem[];
}

export function createStudio({ isUiS, dark, previewDark }: { isUiS: boolean; dark: ComputedRef<boolean>; previewDark: ComputedRef<boolean> }) {
	const editMode = ref<'expanded' | 'collapsed'>('expanded');
	const tab = ref<'item' | 'menu' | 'save'>('item');
	/** 追加の札で開いている一覧 */
	const pick = ref<'button' | 'widget' | null>(null);
	/** スマホで下から出ている板 */
	const sheet = ref<'order' | 'menu' | 'add' | 'item' | null>(null);
	const phone = ref(false);
	const deleteMode = ref(false);
	const selectedId = ref<string | null>(null);
	const stageEl = shallowRef<HTMLElement | null>(null);
	const profileLimit = computed(() => Math.max(1, Number(($i?.policies as Record<string, unknown> | undefined)?.hataSideStudioProfileLimit ?? HATA_SIDE_STUDIO_DEFAULT_PROFILE_LIMIT)));

	// UIの親レイアウトがStudioより先に初期化されない直接アクセスでも、
	// 従来のサイドメニュ順を最初のプロファイルに取り込んでからdraftを作る。
	ensureHataSideStudioInitialized(sidebarSource());
	const original = ref(cloneHataSideStudioStore(hataSideStudioStore.value));
	const draft = ref(cloneHataSideStudioStore(original.value));
	const hasChanges = computed(() => JSON.stringify(draft.value) !== JSON.stringify(original.value));
	const profile = computed(() => getActiveHataSideProfile(draft.value));
	const nodes = computed<HataSideNode[]>(() => editMode.value === 'collapsed' ? profile.value.collapsed.buttons : profile.value.expanded.nodes);
	const groups = computed(() => profile.value.expanded.nodes.filter((node): node is HataSideGroup => node.type === 'group'));
	const selected = computed(() => findNode(selectedId.value));

	// ===== 取り消し・やり直し =====
	const history = ref<HataSideStudioStore[]>([cloneHataSideStudioStore(draft.value)]);
	const historyIndex = ref(0);
	const canUndo = computed(() => historyIndex.value > 0);
	const canRedo = computed(() => historyIndex.value < history.value.length - 1);
	let historyTimer = 0;
	let historyLocked = false;

	watch(draft, () => {
		if (historyLocked) return;
		window.clearTimeout(historyTimer);
		historyTimer = window.setTimeout(recordHistory, 180);
	}, { deep: true });

	function recordHistory() {
		window.clearTimeout(historyTimer);
		const next = cloneHataSideStudioStore(draft.value);
		if (JSON.stringify(next) === JSON.stringify(history.value[historyIndex.value])) return;
		history.value = [...history.value.slice(0, historyIndex.value + 1), next].slice(-50);
		historyIndex.value = history.value.length - 1;
		notice.value = null; // 前の知らせの「元に戻す」が、あとの変更を戻さないようにする
	}

	/** 履歴に積まずに draft を置き換える */
	function replaceDraft(next: HataSideStudioStore) {
		window.clearTimeout(historyTimer);
		historyLocked = true;
		draft.value = next;
		queueMicrotask(() => { historyLocked = false; });
	}

	function restoreHistory(index: number) {
		if (index < 0 || index >= history.value.length) return;
		historyIndex.value = index;
		replaceDraft(cloneHataSideStudioStore(history.value[index]));
		notice.value = null;
		if (!findNode(selectedId.value)) deselect();
	}

	function undo() {
		recordHistory();
		restoreHistory(historyIndex.value - 1);
	}

	function redo() {
		recordHistory();
		restoreHistory(historyIndex.value + 1);
	}

	// ===== 知らせ =====
	/** 「元に戻す」を付けて出す知らせ */
	const notice = ref<string | null>(null);
	let noticeTimer = 0;

	function announce(text: string) {
		recordHistory();
		notice.value = text;
		window.clearTimeout(noticeTimer);
		noticeTimer = window.setTimeout(() => { notice.value = null; }, 4000);
	}

	onScopeDispose(() => {
		window.clearTimeout(historyTimer);
		window.clearTimeout(noticeTimer);
	});

	// ===== 窓 =====
	const dialog = ref<StudioDialogState | null>(null);

	function openDialog(config: Omit<StudioDialogState, 'resolve'>): Promise<{ confirmed: boolean; value: string }> {
		resolveDialog(false);
		return new Promise(resolve => { dialog.value = { ...config, resolve }; });
	}

	function resolveDialog(confirmed: boolean) {
		const current = dialog.value;
		if (!current) return;
		dialog.value = null;
		current.resolve({ confirmed, value: current.value });
	}

	async function askConfirm(title: string, text: string, confirmLabel: string, icon: string, danger = false): Promise<boolean> {
		return (await openDialog({ kind: 'confirm', title, text, icon, confirmLabel, cancelLabel: copy.cancel, danger, value: '', options: [] })).confirmed;
	}

	function tell(title: string, text: string, icon: string) {
		return openDialog({ kind: 'confirm', title, text, icon, confirmLabel: copy.close, cancelLabel: '', value: '', options: [] });
	}

	// ===== 項目 =====
	function findNode(id: string | null): HataSideNode | null {
		if (!id) return null;
		for (const node of profile.value.expanded.nodes) {
			if (node.id === id) return node;
			const child = node.type === 'group' ? node.children.find(item => item.id === id) : null;
			if (child) return child;
		}
		return profile.value.collapsed.buttons.find(button => button.id === id) ?? null;
	}

	function parentOf(id: string): HataSideGroup | null {
		return editMode.value === 'collapsed' ? null : findHataSideNodeParentGroup(profile.value, id);
	}

	function setNodes(next: HataSideNode[]) {
		if (editMode.value === 'collapsed') profile.value.collapsed.buttons = next.filter((node): node is HataSideButton => node.type === 'button');
		else profile.value.expanded.nodes = next;
	}

	function selectNode(id: string) {
		selectedId.value = id;
		tab.value = 'item';
		if (phone.value) {
			sheet.value = 'item';
			void nextTick(() => { if (sheet.value === 'item') drag.reveal(id); });
		} else pick.value = null;
	}

	function deselect() {
		selectedId.value = null;
		if (sheet.value === 'item') sheet.value = null;
	}

	function containerColumns(containerId: string): StudioColumns {
		if (containerId === 'root') return profile.value.expanded.columns;
		return groups.value.find(group => group.id === containerId)?.columns ?? 1;
	}

	function placeNode(id: string, spot: StudioSpot) {
		const node = findNode(id);
		const from = findStudioSpot(nodes.value, id, editMode.value === 'collapsed' ? 'collapsed' : 'root');
		if (!node || !from) return;
		if (!canPlaceHataSideNode({ type: node.type, large: node.type !== 'group' && node.size === 'large', containerId: from.containerId }, { id: spot.containerId, columns: containerColumns(spot.containerId) })) {
			warnLarge();
			return;
		}
		setNodes(moveHataSideNode(nodes.value, id, spot));
	}

	function warnLarge() {
		os.toast(copy.cannotMoveLargeIntoMultipleColumns, 'ti ti-layout-grid');
	}

	/** その入れ物の中での前後。端ならその向きには動けない */
	function siblingsOf(id: string): { index: number; count: number } {
		const siblings = parentOf(id)?.children ?? nodes.value;
		return { index: siblings.findIndex(node => node.id === id), count: siblings.length };
	}

	function stepNode(id: string, direction: -1 | 1) {
		const { index, count } = siblingsOf(id);
		if (index < 0 || index + direction < 0 || index + direction >= count) return;
		placeNode(id, { containerId: parentOf(id)?.id ?? (editMode.value === 'collapsed' ? 'collapsed' : 'root'), index: index + direction });
	}

	function moveToGroup(id: string, groupId: string) {
		const target = groups.value.find(group => group.id === groupId);
		placeNode(id, { containerId: target?.id ?? 'root', index: target ? target.children.length : profile.value.expanded.nodes.length });
	}

	function addNode(node: StudioItem) {
		const chosen = selected.value;
		const group = editMode.value === 'collapsed' || !chosen ? null : chosen.type === 'group' ? chosen : parentOf(chosen.id);
		if (group) group.children.push(node);
		else setNodes([...nodes.value, node]);
		showAdded(node);
	}

	function showAdded(node: HataSideNode) {
		pick.value = null;
		selectNode(node.id);
		announce(copyx.added({ name: studioNodeName(node) }));
		void nextTick(() => drag.reveal(node.id));
	}

	function addButton(menuId: string) {
		const source = availableMenus.value.find(item => item.id === menuId);
		if (source) addNode(createButton(source, editMode.value === 'collapsed' ? { shape: 'circle', size: 'small', showLabel: false, borderVisible: false } : {}));
	}

	function addWidget(kind: HataSideWidgetKind) {
		if (editMode.value === 'expanded' && availableWidgets.value.some(item => item.kind === kind)) addNode(createWidget(kind));
	}

	function addGroup() {
		if (editMode.value === 'collapsed') return;
		const group = createGroup();
		profile.value.expanded.nodes.push(group);
		showAdded(group);
	}

	async function requestRemoveNode(id: string) {
		const node = findNode(id);
		if (!node) return;
		if (hataSideStudioNodeContainsRequiredMenu(node)) {
			os.toast(i18n.ts._hata._sidebarEditor.alwaysVisible, 'ti ti-lock');
			return;
		}
		const name = studioNodeName(node);
		// 1 つの項目は「元に戻す」で足りる。中に項目を持つグループだけ、先に確かめる
		if (node.type === 'group' && node.children.length > 0
			&& !await askConfirm(copyx.deleteNamed({ name: copyx.itemQuoted({ name }) }), copyx.deleteChildrenTogether({ count: node.children.length.toString() }), copy.deleteAction, 'ti ti-trash', true)) return;
		setNodes(nodes.value.filter(item => item.id !== id).map(item => item.type === 'group' ? { ...item, children: item.children.filter(child => child.id !== id) } : item));
		if (!findNode(selectedId.value)) deselect();
		announce(copyx.removed({ name }));
	}

	const usedMenuIds = computed(() => new Set(nodes.value.flatMap(node => node.type === 'group' ? node.children : [node]).flatMap(node => node.type === 'button' ? [node.menuId] : [])));
	const availableMenus = computed(() => {
		const launchPad = Object.entries(navbarItemDef as Record<string, { show?: unknown; icon?: string; title?: unknown }>)
			.filter(([id, definition]) => !['more', 'whatsNew'].includes(id) && (definition.show == null || definition.show === true))
			.map(([id, definition]) => ({ id, icon: definition.icon ?? 'ti ti-point', label: String(definition.title ?? id), group: 'more' }));
		return createHataSideStudioSourceCatalog(sidebarSource(), launchPad).all
			.map(item => ({ ...item, icon: SIDEBAR_ICON_OVERRIDES[item.id] ?? item.icon }))
			.filter(item => !usedMenuIds.value.has(item.id));
	});
	const availableWidgets = computed(() => Object.entries(HATA_SIDE_WIDGET_REGISTRY)
		.filter(([kind, { availability }]) => kind !== 'flowers' && (!availability.requiresFederation || instance.federation !== 'none') && (!availability.adminOnly || $i?.isAdmin || $i?.isModerator))
		.map(([kind, definition]) => ({ kind: kind as HataSideWidgetKind, label: getHataSideWidgetDisplayLabel(kind as HataSideWidgetKind, definition.label), icon: definition.icon })));
	const counts = computed(() => {
		const items = nodes.value.flatMap(node => node.type === 'group' ? node.children : [node]);
		return {
			items: items.length,
			buttons: items.filter(item => item.type === 'button').length,
			widgets: items.filter(item => item.type === 'widget').length,
			groups: nodes.value.filter(node => node.type === 'group').length,
		};
	});

	// ===== 大きさと列 =====
	const rootHasLargeItems = computed(() => profile.value.expanded.nodes.some(node => node.type !== 'group' && node.size === 'large'));

	function groupHasLargeItems(group: HataSideGroup): boolean {
		return group.children.some(child => child.size === 'large');
	}

	function canSetRootColumns(columns: StudioColumns): boolean {
		return columns === 1 || !rootHasLargeItems.value;
	}

	function setRootColumns(columns: StudioColumns) {
		if (canSetRootColumns(columns)) profile.value.expanded.columns = columns;
	}

	function canSetGroupColumns(group: HataSideGroup, columns: StudioColumns): boolean {
		return columns === 1 || !groupHasLargeItems(group);
	}

	function setGroupLayout(group: HataSideGroup, columns: StudioColumns, masonry: boolean) {
		if (!canSetGroupColumns(group, columns)) return;
		group.columns = columns;
		if (!isUiS) group.masonry = masonry;
	}

	function canSetNodeSize(node: StudioItem, size: HataSideButtonSize): boolean {
		if (editMode.value === 'collapsed') return size === 'small';
		return size !== 'large' || getHataSideNodeContainerColumns(profile.value, node.id) === 1;
	}

	function setNodeSize(node: StudioItem, size: HataSideButtonSize) {
		if (canSetNodeSize(node, size)) node.size = size;
	}

	function changeWidgetKind(widget: HataSideWidget, kind: HataSideWidgetKind) {
		const { kind: nextKind, label, data, sizeSettings, content } = createWidget(kind);
		Object.assign(widget, { kind: nextKind, label, data, sizeSettings, content });
	}

	async function chooseDirectTarget(button: HataSideButton) {
		const isList = button.menuId === 'lists';
		const collection: { id: string; name: string }[] = await (isList ? userListsCache : antennasCache).fetch().catch(() => []);
		if (collection.length === 0) {
			await tell(copy.noSelectableItems, isList ? copy.noListsCreateFirst : copy.noAntennasCreateFirst, 'ti ti-info-circle');
			return;
		}
		const options = collection.map(item => ({ value: item.id, label: item.name }));
		const value = options.some(option => option.value === button.targetId) ? button.targetId! : options[0].value;
		const result = await openDialog({ kind: 'select', title: isList ? copy.directList : copy.directAntenna, text: copy.selectDirectTargetDescription, icon: 'ti ti-list-search', confirmLabel: copy.choose, cancelLabel: copy.cancel, value, options });
		if (result.confirmed && result.value) button.targetId = result.value;
	}

	async function mergeGroup(sourceId: string, targetId: string) {
		if (!await askConfirm(copy.mergeGroups, copy.mergeSelectedGroupDescription, copy.mergeAction, 'ti ti-arrows-join')) return;
		replaceProfile(mergeHataSideGroups(profile.value, sourceId, targetId));
		selectNode(targetId);
		announce(copy.groupsMerged);
	}

	async function showBorderFirst(node: HataSideButton) {
		if (await askConfirm(copy.showBorderFirstQuestion, copy.collapsedBorderHiddenDescription, copy.showBorderAction, 'ti ti-border-corner-i')) node.borderVisible = true;
	}

	// ===== 色 =====
	function resolveCssRgb(value: string, fallback = 'var(--MI_THEME-navBg)') {
		const probe = window.document.createElement('span');
		Object.assign(probe.style, { position: 'fixed', pointerEvents: 'none', opacity: '0', color: value === 'transparent' ? fallback : value });
		window.document.body.appendChild(probe);
		const resolved = parseHataSideRgb(window.getComputedStyle(probe).color);
		probe.remove();
		return resolved;
	}

	function inspectGroupContrast(group: HataSideGroup) {
		const backgrounds = [group.background, ...(group.gradientEnabled ? [group.gradientTo] : [])].map(value => resolveCssRgb(value)).filter(value => value != null);
		const foregrounds = [group.foreground, ...group.children.filter(child => child.background === 'transparent').map(child => child.foreground)]
			.map(value => resolveCssRgb(value, 'var(--MI_THEME-fg)')).filter(value => value != null);
		return backgrounds.length === 0 || foregrounds.length === 0 ? null : inspectHataSideContrast(foregrounds, backgrounds);
	}

	const groupContrast = computed(() => new Map(isUiS ? [] : groups.value.map(group => [group.id, inspectGroupContrast(group)] as const)));

	function applyGroupTextColor(group: HataSideGroup, color: string) {
		group.foreground = color;
		for (const child of group.children) child.foreground = color;
	}

	function nodeStyle(node: HataSideNode): Record<string, string> {
		if (isUiS) return {
			...(node.type === 'button' && node.menuId === 'cacheClear' ? { '--hk3-cache-label-size': getHataSideStudioCacheLabelSize(studioNodeName(node)) } : {}),
			'--hss-bg': 'transparent',
			'--hss-border': 'var(--hk3-divider)',
			'--hss-border-width': '1px',
			'--hss-border-style': 'solid',
			'--hss-fg': 'var(--hk3-text)',
			'--hss-rotation': '0deg',
			'--hss-rotation-space': '0px',
		};
		const rotation = node.type === 'button' ? Number(node.rotation ?? 0) : 0;
		const borderVisible = node.type !== 'button' || node.borderVisible !== false;
		const radians = Math.abs(rotation) * Math.PI / 180;
		const visualWidth = node.type === 'button' && node.shape === 'circle' ? (node.size === 'large' ? 54 : node.size === 'small' ? 36 : 44) : 260;
		const visualHeight = node.type === 'button' && node.size === 'large' ? 66 : 38;
		// 回転後の外接矩形ぶんだけ上下を広げる。通常時の間隔は従来どおり増やさない。
		const rotationSpace = rotation === 0 ? 0 : Math.ceil(Math.max(0, ((visualWidth * Math.sin(radians)) + (visualHeight * Math.cos(radians)) - visualHeight) / 2) + 3);
		return {
			'--hss-bg': gradientCss(node),
			'--hss-border': node.border,
			'--hss-border-width': `${borderVisible ? (node.borderWidth ?? 1) : 0}px`,
			'--hss-border-style': node.borderStyle ?? 'solid',
			'--hss-fg': node.foreground,
			'--hss-rotation': `${rotation}deg`,
			'--hss-rotation-space': `${rotationSpace}px`,
		};
	}

	function postButtonStyle(postButton: HataSidePostButtonAppearance) {
		return isUiS ? { background: 'var(--hk3-accent)', color: 'var(--hk3-bg)' } : { background: gradientCss(postButton), color: postButton.foreground };
	}

	// ===== プロファイルと保存 =====
	function replaceProfile(next: HataSideStudioProfile) {
		const index = draft.value.profiles.findIndex(item => item.id === draft.value.activeProfileId);
		if (index >= 0) draft.value.profiles[index] = next;
	}

	function closePanels() {
		selectedId.value = null;
		pick.value = null;
		sheet.value = null;
		deleteMode.value = false;
	}

	function setEditMode(mode: 'expanded' | 'collapsed') {
		editMode.value = mode;
		closePanels();
	}

	function activateProfile(id: string) {
		draft.value.activeProfileId = id;
		closePanels();
	}

	async function renameProfile() {
		const result = await openDialog({ kind: 'prompt', title: copy.profileName, text: copy.profileNameDescription, icon: 'ti ti-pencil', confirmLabel: copy.change, cancelLabel: copy.cancel, value: studioProfileName(profile.value.name), options: [] });
		const name = result.value.trim().slice(0, 80);
		if (result.confirmed && name) profile.value.name = name;
	}

	async function addProfile() {
		if (draft.value.profiles.length >= profileLimit.value) {
			await tell(copy.profileLimit, copyx.profileLimitDescription({ limit: profileLimit.value.toString() }), 'ti ti-alert-circle');
			return;
		}
		const next = createDefaultProfile(sidebarSource(), i18n.tsx._hata._sideStudio.profileN({ p: draft.value.profiles.length + 1 }));
		draft.value.profiles.push(next);
		activateProfile(next.id);
	}

	async function removeProfile() {
		if (draft.value.profiles.length <= 1) return;
		if (!await askConfirm(copy.deleteProfile, copyx.deleteProfileDescription({ name: studioProfileName(profile.value.name) }), copy.deleteAction, 'ti ti-trash', true)) return;
		const index = draft.value.profiles.findIndex(item => item.id === draft.value.activeProfileId);
		draft.value.profiles.splice(index, 1);
		activateProfile(draft.value.profiles[Math.max(0, index - 1)].id);
	}

	function rebuildProfile() {
		const next = createDefaultProfile(sidebarSource(), profile.value.name);
		next.id = profile.value.id;
		replaceProfile(next);
		closePanels();
	}

	async function resetProfile() {
		if (await askConfirm(copy.resetProfileQuestion, copy.notFinalUntilSaved, copy.reset, 'ti ti-restore')) rebuildProfile();
	}

	async function importCurrentSidebar() {
		if (!await askConfirm(copy.importCurrentOrder, copy.rebuildFromCurrentSidebar, copy.importAction, 'ti ti-list-check')) return;
		rebuildProfile();
		setEditMode('expanded');
	}

	async function copyLayout(direction: 'expandedToCollapsed' | 'collapsedToExpanded') {
		const toCollapsed = direction === 'expandedToCollapsed';
		const target = toCollapsed ? copy.collapsedMenu : copy.expandedMenu;
		if (!await askConfirm(copyx.copyToMenu({ target }), copyx.replaceCurrentOrder({ target }), copy.copyAction, 'ti ti-copy')) return;
		replaceProfile(toCollapsed ? copyExpandedToCollapsed(profile.value) : copyCollapsedToExpanded(profile.value));
		setEditMode(toCollapsed ? 'collapsed' : 'expanded');
	}

	function save(): boolean {
		if (draft.value.profiles.length > profileLimit.value) {
			void tell(copy.cannotSave, copyx.profileLimitShort({ limit: profileLimit.value.toString() }), 'ti ti-alert-circle');
			return false;
		}
		for (const item of draft.value.profiles) item.updatedAt = new Date().toISOString();
		applyHataSideStudioStore(draft.value);
		// 保存時の安全補正後に実際に使われる値を編集画面へ戻し、見た目と保存結果の
		// 食い違い・保存ボタンの再点灯を防ぐ。
		const saved = cloneHataSideStudioStore(hataSideStudioStore.value);
		replaceDraft(saved);
		original.value = cloneHataSideStudioStore(saved);
		history.value = [cloneHataSideStudioStore(saved)];
		historyIndex.value = 0;
		notice.value = null;
		if (!findNode(selectedId.value)) deselect();
		os.toast(copy.savedToThisDevice, 'ti ti-device-floppy');
		return true;
	}

	const drag = useStudioDrag({
		stage: stageEl,
		nodes: () => nodes.value,
		collapsed: () => editMode.value === 'collapsed',
		rootColumns: () => profile.value.expanded.columns,
		masonry: !isUiS,
		phone: () => phone.value,
		covered: () => phone.value && sheet.value === 'item',
		enabled: () => !deleteMode.value,
		calm: () => !prefer.r.animation.value || window.matchMedia('(prefers-reduced-motion: reduce)').matches,
		onStart: id => {
			selectNode(id);
			pick.value = null;
			sheet.value = null;
		},
		onBlocked: warnLarge,
		onDrop: placeNode,
		onRemove: id => void requestRemoveNode(id),
	});

	return {
		isUiS, dark, previewDark, editMode, tab, pick, sheet, phone, deleteMode, selectedId, selected, stageEl,
		draft, hasChanges, profile, profileLimit, nodes, groups, counts, drag,
		canUndo, canRedo, undo, redo, notice, dialog, resolveDialog,
		parentOf, selectNode, deselect, siblingsOf, stepNode, moveToGroup, addButton, addWidget, addGroup, requestRemoveNode,
		availableMenus, availableWidgets, rootHasLargeItems, groupHasLargeItems, canSetRootColumns, setRootColumns, setGroupLayout, canSetNodeSize, setNodeSize,
		changeWidgetKind, chooseDirectTarget, mergeGroup, showBorderFirst, groupContrast, applyGroupTextColor, nodeStyle, postButtonStyle,
		setEditMode, activateProfile, renameProfile, addProfile, removeProfile, resetProfile, importCurrentSidebar, copyLayout, save,
	};
}

export type Studio = ReturnType<typeof createStudio>;
const STUDIO: InjectionKey<Studio> = Symbol('hata-side-studio');

export function provideStudio(studio: Studio): Studio {
	provide(STUDIO, studio);
	return studio;
}

export function useStudio(): Studio {
	const studio = inject(STUDIO);
	if (!studio) throw new Error('HataSideStudio is not provided');
	return studio;
}
