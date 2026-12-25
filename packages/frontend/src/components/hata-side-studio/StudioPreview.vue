<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio のプレビュー。実際のサイドメニューと同じ構造で描き、項目もグループもどこをつかんでも動かせる -->
<template>
<div
	:ref="setStage" :class="$style.root" :style="{ colorScheme: studio.previewDark.value ? 'dark' : 'light' }"
	:data-ui-s="studio.isUiS ? 'true' : undefined" :data-covered="studio.phone.value && studio.sheet.value === 'item' || undefined" :data-delete="studio.deleteMode.value || undefined" :data-dragging="dragging != null || undefined" :data-moving-group="drag.movingGroup.value || undefined"
	@pointerdown="press" @click="choose"
>
	<div :style="appTheme" :class="[$style.sidebarPreview, expanded && profile.expanded.width === 'wide' && $style.sidebarPreviewWide, !expanded && $style.sidebarPreviewCollapsed]">
		<div :class="$style.serverRow">
			<button type="button" class="_button" :class="$style.serverIcon" :aria-label="copy.serverMenu"><img v-if="instance.iconUrl" :src="instance.iconUrl"><i v-else class="ti ti-server"></i></button>
			<div v-if="!studio.isUiS && expanded" :class="$style.serverName"><small>{{ copy.thisIs }}</small><b>{{ instance.name ?? 'Hataskey' }}</b></div>
			<button v-if="!studio.isUiS && expanded" type="button" class="_button" :class="$style.serverAction" :aria-label="copy.timelineSettings"><i class="ti ti-adjustments"></i></button>
			<button v-if="!studio.isUiS" type="button" class="_button" :class="$style.serverAction" :aria-label="expanded ? copy.collapseMenu : copy.expandMenu" @click.stop="studio.setEditMode(expanded ? 'collapsed' : 'expanded')"><i :class="expanded ? 'ti ti-chevron-left' : 'ti ti-chevron-right'"></i></button>
		</div>
		<div :class="$style.customArea" data-studio-scroll :data-parallax="!studio.isUiS && profile.expanded.parallax ? 'on' : 'off'">
			<div v-if="expanded" :class="$style.expandedNodes" data-studio-list :style="{ '--hss-normal-columns': String(profile.expanded.columns) }">
				<div v-for="node in drag.shown.value" :key="node.id" :class="[$style.previewNode, node.type === 'group' && $style.previewGroup, node.type === 'widget' && $style.previewWidget]" :style="boxStyle(node)" :data-node-id="node.id" :data-group-id="node.type === 'group' ? node.id : undefined" :data-shape="!studio.isUiS && node.type !== 'group' ? node.shape : undefined" :data-size="node.type !== 'group' ? node.size : undefined" :data-selected="studio.selectedId.value === node.id" :data-masonry="!studio.isUiS && node.type === 'group' && node.masonry ? 'on' : undefined" :data-moving="dragging?.id === node.id || undefined" :data-into="isInto(node.id)" :data-blocked="drag.blockedId.value === node.id || undefined">
					<div v-if="node.type === 'group'" :class="$style.groupHead" data-studio-head :data-show-name="node.showName || drag.movingGroup.value ? 'true' : undefined">
						<span v-if="node.showName || drag.movingGroup.value">{{ studioNodeName(node) }}<small v-if="drag.movingGroup.value">{{ copyx.itemCount({ count: node.children.length.toString() }) }}</small></span>
						<div v-if="!drag.movingGroup.value">
							<button v-if="studio.groupContrast.value.get(node.id)?.low" type="button" class="_button" :class="$style.contrastWarning" data-studio-tool :aria-label="copy.adjustTextReadability" :title="copy.adjustTextReadability" @click.stop="studio.selectNode(node.id)"><i class="ti ti-contrast"></i></button>
							<span :class="$style.dragHandle" data-studio-grip :title="copy.moveGroup"><i class="ti ti-grip-vertical"></i></span>
						</div>
					</div>
					<div v-if="node.type === 'group'" :class="$style.groupGrid" data-studio-list :data-empty="node.children.length === 0 ? 'true' : undefined" :style="{ '--hss-columns': String(node.columns) }">
						<div v-for="child in node.children" :key="child.id" :class="child.type === 'button' ? $style.previewButton : $style.previewWidget" :data-node-id="child.id" :data-menu-id="child.type === 'button' ? child.menuId : undefined" :data-shape="studio.isUiS ? undefined : child.shape" :data-size="child.size" :data-brand="child.type === 'button' && isBrandMenu(child.menuId) ? 'true' : undefined" :data-selected="studio.selectedId.value === child.id" :style="boxStyle(child)" :data-moving="dragging?.id === child.id || undefined">
							<ButtonPreview v-if="child.type === 'button'" :button="child" @search="emit('search', $event)"/>
							<WidgetPreview v-else-if="!isHollow(child)" :widget="child"/>
							<span :class="$style.dragHandle" data-studio-grip :title="copy.moveItem"><i class="ti ti-grip-vertical"></i></span>
							<button v-if="studio.deleteMode.value" type="button" class="_button" :class="$style.deleteItem" data-studio-tool :aria-label="copyx.deleteItem({ item: studioNodeName(child) })"><i class="ti ti-x"></i></button>
						</div>
						<p v-if="node.children.length === 0" :class="$style.emptyGroup">{{ copy.dropButtonOrWidgetHere }}</p>
					</div>
					<div v-else-if="node.type === 'button'" :class="$style.previewButton" :data-menu-id="node.menuId" :data-shape="studio.isUiS ? undefined : node.shape" :data-size="node.size" :data-brand="isBrandMenu(node.menuId) ? 'true' : undefined"><ButtonPreview :button="node" @search="emit('search', $event)"/></div>
					<div v-else-if="!isHollow(node)"><WidgetPreview :widget="node"/></div>
					<span v-if="node.type !== 'group'" :class="$style.dragHandle" data-studio-grip :title="node.type === 'button' ? copy.moveItem : copy.moveWidget"><i class="ti ti-grip-vertical"></i></span>
					<button v-if="studio.deleteMode.value" type="button" class="_button" :class="$style.deleteItem" data-studio-tool :aria-label="copyx.deleteItem({ item: studioNodeName(node) })"><i class="ti ti-x"></i></button>
				</div>
			</div>
			<div v-else :class="$style.collapsedButtons" data-studio-list>
				<template v-for="button in drag.shown.value" :key="button.id">
					<div v-if="button.type === 'button'" class="_button" :class="$style.collapsedButton" :data-node-id="button.id" :data-shape="studio.isUiS ? undefined : button.shape" :data-selected="studio.selectedId.value === button.id" :data-moving="dragging?.id === button.id || undefined" :style="studio.nodeStyle(button)" role="button" tabindex="0" :aria-label="studioNodeName(button)" @keydown.enter.self="act(button.id)" @keydown.space.self.prevent="act(button.id)"><HataAppNavIcon v-if="hataAppForMenuIcon(button.menuId, button.icon)" :app="hataAppForMenuIcon(button.menuId, button.icon)!" :size="20" :monochrome="studio.previewDark.value"/><i v-else :class="button.icon"></i><button v-if="studio.deleteMode.value" type="button" class="_button" :class="$style.deleteItem" data-studio-tool :aria-label="copyx.deleteItem({ item: studioNodeName(button) })"><i class="ti ti-x"></i></button></div>
				</template>
			</div>
		</div>
		<div v-if="!studio.isUiS" :class="$style.fixedArea"><button type="button" class="_button"><i class="ti ti-dots"></i><span v-if="expanded">{{ copy.more }}</span></button><button type="button" class="_button"><i class="ti ti-settings"></i><span v-if="expanded">{{ copy.settings }}</span></button><button type="button" class="_button"><i class="ti ti-bolt"></i><span v-if="expanded">{{ copy.realtime }}</span></button><button v-if="$i?.isAdmin || $i?.isModerator" type="button" class="_button"><i class="ti ti-dashboard"></i><span v-if="expanded">{{ copy.controlPanel }}</span></button></div>
		<div v-if="!studio.isUiS" :class="$style.bottomArea">
			<button type="button" class="_button" :class="$style.postButton" :style="studio.postButtonStyle(profile.postButton)"><i :class="profile.postButton.icon === 'paw' ? 'ti ti-paw' : 'ti ti-pencil'"></i><span v-if="expanded">{{ copy.note }}</span></button>
			<div :class="$style.modeToggle" :aria-label="copy.displayMode"><button type="button" class="_button" :aria-pressed="expanded" :aria-label="copy.normalView" @click.stop="studio.setEditMode('expanded')"><i class="ti ti-device-mobile"></i></button><button type="button" class="_button" :aria-pressed="!expanded" :aria-label="copy.deckView" @click.stop="studio.setEditMode('collapsed')"><i class="ti ti-layout-columns"></i></button></div>
			<button type="button" class="_button" :class="$style.accountButton"><img v-if="$i?.avatarUrl" :src="$i.avatarUrl"><i v-else class="ti ti-user-circle"></i><span v-if="expanded"><b>{{ $i?.name || $i?.username || copy.account }}</b><small>@{{ $i?.username }}</small></span></button>
		</div>
		<div v-else :class="$style.uiSFooter" :data-collapsed="expanded ? undefined : 'true'">
			<button v-if="uiSPreviewDeck" type="button" class="_button" :class="$style.uiSPost" :aria-label="copy.note"><component :is="profile.postButton.icon === 'paw' ? PawPrint : Pencil" :size="20"/></button>
			<div :class="$style.uiSFooterTrio">
				<button type="button" class="_button" :aria-label="$i?.isAdmin ? copy.controlPanel : uiSCopy.editSideMenu"><component :is="$i?.isAdmin ? Gauge : PanelsTopLeft" :size="18"/></button>
				<button type="button" class="_button" :aria-label="studio.previewDark.value ? uiSCopy.lightMode : uiSCopy.darkMode"><component :is="studio.previewDark.value ? Sun : Moon" :size="18"/></button>
				<button type="button" class="_button" :aria-label="copy.settings"><Settings :size="18"/></button>
			</div>
			<div :class="$style.uiSFooterPair" :aria-label="copy.displayMode">
				<button type="button" class="_button" :aria-label="copy.normalView" :aria-pressed="!uiSPreviewDeck" @click.stop="uiSPreviewDeck = false"><RectangleVertical :size="18"/></button>
				<button type="button" class="_button" :aria-label="copy.deckView" :aria-pressed="uiSPreviewDeck" @click.stop="uiSPreviewDeck = true"><Columns3 :size="18"/></button>
			</div>
			<button type="button" class="_button" :class="$style.uiSAccount" :aria-label="copy.account"><img v-if="$i?.avatarUrl" :src="$i.avatarUrl" alt=""><i v-else class="ti ti-user-circle"></i><span v-if="expanded">@{{ $i?.username }}</span></button>
		</div>
	</div>
	<p v-if="!expanded" :class="$style.collapsedNotice"><i class="ti ti-info-circle"></i><span>{{ copy.collapsedMenuNotice }}</span></p>
	<div :class="$style.layer" :style="appTheme" data-studio-layer>
		<div v-if="dragging && !drag.over.value && !studio.phone.value && moving" :class="$style.chip" :style="{ transform: `translate(${drag.chip.value.x}px, ${drag.chip.value.y}px) translate(-50%, -120%)` }"><StudioIcon :icon="studioNodeIcon(moving)" :menuId="moving.type === 'button' ? moving.menuId : undefined" :size="18"/>{{ studioNodeName(moving) }}</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, defineComponent, h, onScopeDispose, ref, resolveDynamicComponent, shallowRef, useCssModule } from 'vue';
import { Columns3, Gauge, Moon, PanelsTopLeft, PawPrint, Pencil, RectangleVertical, Settings, Sun } from '@lucide/vue';
import StudioIcon from './StudioIcon.vue';
import { studioAppThemeVars, studioNodeIcon, studioNodeName, useStudio } from './studio.js';
import type { HataSideButton, HataSideNode, HataSideWidget } from '@/utility/hata-side-studio.js';
import { globalEvents } from '@/events.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { getHataSideStudioMenuDisplayLabel, getHataSideWidgetDisplayLabel } from '@/utility/hata-side-studio.js';
import { HATA_SIDE_WIDGET_REGISTRY } from '@/utility/hata-side-studio-widgets.js';
import { hataAppForMenuIcon, hataAppForMenuLabel } from '@/utility/hata-app-brand.js';
import HataAppNavIcon from '@/components/HataAppNavIcon.vue';
import HataAppWordmark from '@/components/HataAppWordmark.vue';
import HataSideStudioEarthquake from '@/components/HataSideStudioEarthquake.vue';
import HataSideStudioFlowers from '@/components/HataSideStudioFlowers.vue';

const emit = defineEmits<{ search: [query: string] }>();
const copy = i18n.ts._hata._hataSideStudio._main;
const copyx = i18n.tsx._hata._hataSideStudio._main;
const uiSCopy = i18n.ts._hata._hataskeyUi3;
const $style = useCssModule();
const studio = useStudio();
const { drag } = studio;
const profile = computed(() => studio.profile.value);
const expanded = computed(() => studio.editMode.value === 'expanded');
const dragging = computed(() => drag.dragging.value);
const moving = computed(() => dragging.value ? studio.nodes.value.flatMap(node => node.type === 'group' ? [node, ...node.children] : [node]).find(node => node.id === dragging.value?.id) : undefined);
const uiSPreviewDeck = ref(false);
// UI S は --hk3-* で描くので、枠の色のままにする
const appTheme = shallowRef<Record<string, string>>();
const readAppTheme = () => { appTheme.value = studio.isUiS ? undefined : studioAppThemeVars(); };
readAppTheme();
globalEvents.on('themeChanged', readAppTheme);
onScopeDispose(() => globalEvents.off('themeChanged', readAppTheme));

function setStage(element: unknown) {
	studio.stageEl.value = element as HTMLElement | null;
}

const isBrandMenu = (id: string): boolean => ['hatask', 'hatady', 'hatafeed', 'hatabo'].includes(id);

function isInto(id: string): true | undefined {
	return drag.spot.value?.containerId === id || undefined;
}

/** 動かしているウィジェットが別の入れ物に入っている間は、中身を作り直さずに高さだけを取る */
function isHollow(node: HataSideNode): boolean {
	return node.type === 'widget' && dragging.value?.id === node.id && drag.spot.value?.containerId !== dragging.value.home.containerId;
}

function boxStyle(node: HataSideNode) {
	return isHollow(node) ? { ...studio.nodeStyle(node), height: `${dragging.value!.height}px` } : studio.nodeStyle(node);
}

function nodeIdAt(event: Event): string | undefined {
	return (event.target as Element).closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
}

function press(event: PointerEvent) {
	const id = nodeIdAt(event);
	if (id) drag.grab(event, id, 'preview');
}

function act(id: string) {
	if (studio.deleteMode.value) void studio.requestRemoveNode(id);
	else studio.selectNode(id);
}

function choose(event: Event) {
	const id = nodeIdAt(event);
	// スマホでは、選んでいる項目をもう一度押すと板を閉じる
	if (id && !(studio.phone.value && !studio.deleteMode.value && studio.sheet.value === 'item' && studio.selectedId.value === id)) act(id);
	else studio.deselect();
}

const ButtonPreview = defineComponent({
	props: { button: { type: Object, required: true } },
	emits: ['search'],
	setup(props, { emit }) {
		const query = ref('');
		return () => {
			const button = props.button as HataSideButton;
			if (!studio.isUiS && button.menuId === 'search' && button.size === 'large' && button.shape !== 'circle') {
				return h('form', { class: $style.searchButtonPreview, onSubmit: (event: Event) => { event.preventDefault(); emit('search', query.value); } }, [
					h('i', { class: button.icon }),
					h('input', { value: query.value, type: 'search', placeholder: copy.searchNotesOrUsers, 'aria-label': copy.searchQuery, onInput: (event: Event) => { query.value = (event.target as HTMLInputElement).value; }, onClick: (event: Event) => event.stopPropagation() }),
					h('button', { class: '_button', type: 'submit', 'aria-label': copy.search, onClick: (event: Event) => event.stopPropagation() }, [h('i', { class: 'ti ti-arrow-right' })]),
				]);
			}
			const large = button.size === 'large' && (studio.isUiS || button.shape !== 'circle');
			const unreadCount = button.menuId === 'notifications' ? Number($i?.unreadNotificationsCount ?? 0) : 0;
			return h('div', { class: large ? $style.largeButtonPreview : $style.buttonPreviewBody }, [
				hataAppForMenuIcon(button.menuId, button.icon) ? h(HataAppNavIcon, { app: hataAppForMenuIcon(button.menuId, button.icon)!, size: 22, monochrome: studio.previewDark.value }) : h('i', { class: button.icon }),
				button.showLabel || (!studio.isUiS && large) ? h('span', [h('b', hataAppForMenuLabel(button.menuId, getHataSideStudioMenuDisplayLabel(button.menuId, button.label), button.icon) ? [h(HataAppWordmark, { app: hataAppForMenuLabel(button.menuId, getHataSideStudioMenuDisplayLabel(button.menuId, button.label), button.icon)!, onDark: studio.previewDark.value })] : getHataSideStudioMenuDisplayLabel(button.menuId, button.label)), large ? h('small', buttonDetail(button.menuId)) : null]) : null,
				large && ['hatask', 'hatady', 'hatafeed'].includes(button.menuId) ? h('em', button.menuId === 'hatask' ? copy.scheduleAndTodo : button.menuId === 'hatady' ? copy.todayStudy : copy.applicationStatus) : null,
				unreadCount > 0 ? h('span', { class: $style.previewBadge, 'aria-label': copyx.unreadCount({ count: unreadCount.toString() }) }, unreadCount > 99 ? '99+' : String(unreadCount)) : null,
			]);
		};
	},
});
const WidgetPreview = defineComponent({
	props: { widget: { type: Object, required: true } },
	setup: props => () => {
		const widget = props.widget as HataSideWidget;
		const definition = HATA_SIDE_WIDGET_REGISTRY[widget.kind];
		const nativeKind = widget.kind === 'flowers' ? 'hataskFlowers' : widget.kind === 'announcements' ? null : widget.kind;
		const sizeSetting = widget.sizeSettings[widget.size];
		const registryMinHeight = definition.sizes[widget.size].minHeight;
		const effectiveMinHeight = widget.kind === 'aichan' ? Math.max(sizeSetting.minHeight, registryMinHeight) : sizeSetting.minHeight;
		const nativeData = { ...(widget.data ?? {}), ...(sizeSetting.data ?? {}) };
		if (widget.kind === 'serverMetric' && widget.size === 'small') nativeData.view = 3;
		const widgetStyle = {
			'--hss-widget-height': `${effectiveMinHeight}px`,
			...(widget.kind === 'aichan' ? { '--hss-aichan-scale': String(Math.min(1, effectiveMinHeight / 350)) } : {}),
		};
		if (widget.kind === 'hataskFlowers' || widget.kind === 'flowers') {
			return h('div', { class: $style.nativeWidgetPreview, 'data-hss-kind': 'hataskFlowers', 'data-hss-size': widget.size, style: widgetStyle }, [h(HataSideStudioFlowers, { size: widget.size })]);
		}
		if (widget.kind === 'earthquake') {
			return h('div', { class: $style.nativeWidgetPreview, 'data-hss-kind': 'earthquake', 'data-hss-size': widget.size, style: widgetStyle }, [h(HataSideStudioEarthquake, { size: widget.size })]);
		}
		if (nativeKind != null) {
			return h('div', {
				class: $style.nativeWidgetPreview,
				'data-hss-kind': widget.kind,
				'data-hss-size': widget.size,
				style: widgetStyle,
			}, [h('div', { class: $style.nativeWidgetFrame, onWheel: widget.kind === 'postForm' ? onPreviewPostFormWheel : undefined }, [
				h(resolveDynamicComponent(`widget-${nativeKind}`) as any, {
					key: `${widget.id}:${widget.size}:${JSON.stringify(nativeData)}`,
					widget: { id: widget.id, name: nativeKind, data: nativeData },
					onUpdateProps: (data: Record<string, unknown>) => { widget.data = { ...(widget.data ?? {}), ...data }; },
				}),
			])]);
		}
		return h('div', { class: $style.widgetBody }, [h('i', { class: definition.icon }), h('div', [h('b', getHataSideWidgetDisplayLabel(widget.kind, widget.label)), h('span', copy.showRecentAnnouncements), h('small', copy.summaryUntilDedicatedWidget)])]);
	},
});

function onPreviewPostFormWheel(event: WheelEvent) {
	const frame = event.currentTarget as HTMLElement | null;
	const footer = (event.target as HTMLElement | null)?.closest?.('.mkw-post-form footer') as HTMLElement | null;
	const target = footer && footer.scrollWidth > footer.clientWidth + 1 ? footer : frame;
	if (!target || target.scrollWidth <= target.clientWidth + 1) return;
	const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
	if (delta === 0) return;
	const before = target.scrollLeft;
	target.scrollLeft += delta;
	if (target.scrollLeft !== before) event.preventDefault();
}

function buttonDetail(menuId: string): string {
	if (menuId === 'hatafeed') return ($i?.isAdmin || $i?.isModerator) ? copy.hatafeedAdminDetail : copy.hatafeedUserDetail;
	if (menuId === 'hatask') return copy.hataskDetail;
	if (menuId === 'hatady') return copy.hatadyDetail;
	if (menuId === 'notifications') return Number($i?.unreadNotificationsCount ?? 0) > 0 ? copyx.recentNotificationsUnread({ count: String($i?.unreadNotificationsCount) }) : copy.noNewNotifications;
	if (menuId === 'announcements') return copy.announcementsDetail;
	if (menuId === 'search') return copy.searchBox;
	if (menuId === 'chat') return copy.chatDetail;
	if (menuId === 'channels') return copy.channelsDetail;
	return copy.open;
}
</script>

<style lang="scss" module>
@use '../hataskey3/side-nav-item' as sideNavItem;

.root {
	--studioSurface:light-dark(#fffdf9, #21242b);
	--studioRaised:light-dark(#fff, #292d35);
	--studioMuted:light-dark(#6c655c, #c0b8ad);
	--studioLine:light-dark(#ddd4c8, #40454f);
	--studioDanger:light-dark(#b54751, #f0929a);
	--studioAccent:var(--hl-accent);
	--studioAccentSoft:var(--hl-accent-soft);
	position:relative;
	flex:1;
	display:flex;
	align-items:stretch;
	justify-content:center;
	min-width:0;
	min-height:0;
	padding:16px;
	border-radius:var(--hst-r-stage,16px);
	background:var(--hl-bg);
	color:var(--MI_THEME-fg);
	font-size:14px;
	line-height:1.35;
	user-select:none;
	-webkit-user-select:none;
	-webkit-touch-callout:none;
}
:global([data-phone="true"]) .root { padding:0 0 6px;background:none; }
.sidebarPreview { width:min(100%,300px);height:100%;padding:11px;box-sizing:border-box;display:flex;flex-direction:column;border:1px solid var(--studioLine);border-radius:20px;background:var(--MI_THEME-navBg);color:var(--MI_THEME-fg);overflow:hidden;transition:width .2s ease,padding .2s ease; }
.sidebarPreviewWide { width:min(100%,360px); }
:global([data-phone="true"]) .sidebarPreview:not(.sidebarPreviewCollapsed) { width:min(100%,330px); }
.sidebarPreviewCollapsed { width:64px;padding-inline:8px; }
.serverRow { display:grid;grid-template-columns:40px minmax(0,1fr) 34px 34px;align-items:center;gap:4px;margin-bottom:10px; }
.serverIcon { display:grid;place-items:center;width:40px;height:40px;padding:0;overflow:hidden;border:0;border-radius:12px;background:var(--studioAccent);color:#fff; }
.serverIcon img { width:100%;height:100%;object-fit:cover; }
.serverName { display:grid;gap:1px;min-width:0;padding-inline:7px;text-align:left;line-height:1.08; }
.serverName small { font-size:.6rem;opacity:.58; }
.serverName b { overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.8rem; }
.serverAction { display:grid;place-items:center;width:34px;height:34px;padding:0;border-radius:9px; }
.sidebarPreviewCollapsed .serverRow { display:flex;flex-direction:column;gap:6px; }
.sidebarPreviewCollapsed .serverAction { flex:0 0 34px; }
.customArea { flex:1;min-height:0;padding:3px 5px 10px;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin; }
.root[data-covered] .customArea { padding-bottom:66vh; }
.customArea[data-parallax="on"] .expandedNodes { transform:translateY(var(--hss-parallax,0)); }
.expandedNodes { display:grid;grid-template-columns:repeat(var(--hss-normal-columns,1),minmax(0,1fr));align-items:start;gap:4px;min-width:0;padding:10px;box-sizing:border-box;overflow:visible; }
.previewNode { position:relative;min-width:0;box-sizing:border-box;overflow:visible; }
.previewGroup { grid-column:1/-1;padding:9px;color:var(--hss-fg);border:var(--hss-border-width,1px) var(--hss-border-style,solid) var(--hss-border);border-radius:15px;background:var(--hss-bg);background-clip:padding-box;overflow:visible; }
.groupHead { display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:26px;margin-bottom:6px;font-size:.72rem;font-weight:600; }
.groupHead > div { display:flex;align-items:center;gap:4px; }
.groupHead button { display:grid;place-items:center;width:30px;height:30px;padding:0;border:1px solid var(--studioLine);border-radius:8px;background:var(--studioSurface); }
.contrastWarning { color:#684300!important;border-color:#e0a92f!important;background:#fff0ba!important;animation:contrastPulse 2.4s ease-in-out infinite; }
@keyframes contrastPulse { 0%,100% { box-shadow:0 0 0 0 #e0a92f00; } 45% { box-shadow:0 0 0 4px #e0a92f35; } }
.groupGrid { position:relative;display:grid;grid-template-columns:repeat(var(--hss-columns,1),minmax(0,1fr));align-items:start;gap:4px;min-width:0;min-height:46px;padding:4px;box-sizing:border-box;border-radius:10px; }
.previewGroup[data-masonry="on"] .groupGrid { display:block;columns:var(--hss-columns,1);column-gap:7px; }
.previewGroup[data-masonry="on"] .previewButton,.previewGroup[data-masonry="on"] .previewWidget { width:100%;margin:0 0 7px;break-inside:avoid; }
.previewGroup[data-masonry="on"] .previewWidget { column-span:all; }
.previewButton { position:relative;display:flex;align-items:center;gap:7px;width:100%;min-width:0;min-height:38px;margin-block:var(--hss-rotation-space,0);padding:6px 8px;box-sizing:border-box;color:var(--hss-fg);border:var(--hss-border-width,1px) var(--hss-border-style,solid) var(--hss-border);border-radius:11px;background:var(--hss-bg);background-clip:padding-box;transform:rotate(var(--hss-rotation));transform-origin:center;overflow:visible; }
.buttonPreviewBody { display:flex;align-items:center;gap:7px;min-width:0;width:100%; }
.buttonPreviewBody > i,.largeButtonPreview > i { flex:0 0 auto;font-size:18px; }
.buttonPreviewBody > span,.largeButtonPreview > span { display:grid;min-width:0; }
.buttonPreviewBody b,.buttonPreviewBody small,.largeButtonPreview b { overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
.buttonPreviewBody b { font-size:.82rem;font-weight:550; }.buttonPreviewBody small,.largeButtonPreview small { font-size:.68rem;opacity:.7; }
.largeButtonPreview small { overflow:visible;white-space:normal;line-height:1.35;writing-mode:horizontal-tb;word-break:normal;overflow-wrap:break-word; }
.largeButtonPreview { display:grid;grid-template-columns:minmax(0,1fr);align-items:start;justify-items:start;gap:4px;min-width:0;width:100%;text-align:left; }
.largeButtonPreview > i { width:auto;font-size:20px; }.largeButtonPreview > span { width:100%; }.largeButtonPreview b { font-size:.88rem;white-space:normal;overflow-wrap:anywhere; }
.largeButtonPreview em { justify-self:start;padding:3px 7px;border-radius:999px;background:color-mix(in srgb,var(--hss-fg) 10%,transparent);font-size:.61rem;font-style:normal;white-space:nowrap; }
.previewBadge { position:absolute;z-index:9;top:-4px;right:-4px;display:grid;place-items:center;min-width:18px;height:18px;padding:0 4px;box-sizing:border-box;color:#fff;border:2px solid var(--studioRaised);border-radius:999px;background:var(--studioDanger);font-size:.55rem;font-weight:700;line-height:1; }
.searchButtonPreview { display:grid;grid-template-columns:22px minmax(0,1fr) 27px;align-items:center;gap:6px;width:100%;min-width:0; }
.searchButtonPreview input { width:100%;min-width:0;padding:7px 8px;color:var(--hss-fg);border:1px solid color-mix(in srgb,var(--hss-fg) 24%,transparent);border-radius:9px;background:color-mix(in srgb,var(--studioSurface) 92%,transparent);font-size:.68rem; }
.searchButtonPreview button { display:grid;place-items:center;width:27px;height:27px;border-radius:8px;background:color-mix(in srgb,var(--hss-fg) 12%,transparent); }
.previewButton[data-shape="circle"] { width:44px;min-width:44px;height:44px;min-height:44px;margin-inline:auto;border-radius:50%;aspect-ratio:auto;justify-content:center;padding:7px;overflow:visible; }
.previewButton[data-shape="circle"][data-size="small"] { width:36px;min-width:36px;height:36px;min-height:36px; }
.previewButton[data-shape="circle"][data-size="large"] { display:flex;width:54px;min-width:54px;height:54px;min-height:54px; }
.previewButton[data-shape="circle"] .buttonPreviewBody > span,.previewButton[data-shape="circle"] .largeButtonPreview > span,.previewButton[data-shape="circle"] .largeButtonPreview > em { display:none; }
.previewButton[data-shape="pill"] { width:calc(100% - 8px);margin-inline:4px;border-radius:999px; }
.previewButton[data-size="small"] { min-height:34px;padding:6px;font-size:.8em; }
.previewButton[data-size="large"] { grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr);grid-auto-rows:auto;min-height:86px;align-items:start;padding:10px 11px; }
.previewButton[data-shape="circle"][data-size="large"] { display:flex;grid-column:auto;grid-template-columns:none;grid-template-rows:none;min-height:54px;padding:7px; }
.previewButton[data-menu-id="earthquake"] { container-type:inline-size; }
.previewButton[data-menu-id="earthquake"] .buttonPreviewBody b,
.previewButton[data-menu-id="earthquake"] .largeButtonPreview b { font-size:clamp(9px,11cqi,11px);letter-spacing:-.04em;white-space:normal;overflow-wrap:anywhere;text-overflow:clip;overflow:visible; }
.previewWidget { position:relative;grid-column:1/-1;width:100%;min-width:0;box-sizing:border-box;padding:9px 10px;color:var(--hss-fg);border:var(--hss-border-width,1px) var(--hss-border-style,solid) var(--hss-border);border-radius:13px;background:var(--hss-bg);overflow:visible; }
.previewWidget[data-shape="circle"] { width:58px;min-width:58px;height:58px;min-height:58px;margin-inline:auto;border-radius:50%; }
.previewWidget[data-shape="circle"] .widgetBody > div { display:none; }
.previewWidget[data-shape="pill"] { width:calc(100% - 8px);margin-inline:4px;border-radius:999px;overflow:visible; }
.previewWidget[data-shape="pill"] > :not(button),.previewWidget[data-shape="circle"] > :not(button) { border-radius:inherit;overflow:hidden; }
.widgetBody { display:flex;align-items:center;gap:9px;min-width:0; }
.widgetBody > i { flex:0 0 auto;font-size:22px; }
.widgetBody > div { display:grid;min-width:0; }
.widgetBody span,.widgetBody small { overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.66rem;opacity:.65; }
.nativeWidgetPreview { width:100%;height:auto;min-width:0;min-height:var(--hss-widget-height,160px);box-sizing:border-box;border-radius:10px;overflow:visible;overscroll-behavior:auto; }
.nativeWidgetPreview > * { width:100%;min-width:0;box-sizing:border-box; }
.nativeWidgetFrame { width:100%;height:auto;min-width:0;min-height:var(--hss-widget-height,160px);box-sizing:border-box;overflow:visible;overscroll-behavior:auto;touch-action:auto; }
.nativeWidgetFrame > * { width:100%;min-width:0;box-sizing:border-box; }
.nativeWidgetPreview[data-hss-kind="announcements"] { display:grid;place-items:center;text-align:center; }
.nativeWidgetPreview[data-hss-kind="postForm"] .nativeWidgetFrame { overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;touch-action:pan-x;scroll-behavior:smooth;scrollbar-width:thin; }
.nativeWidgetPreview[data-hss-kind="postForm"] :global(.mkw-post-form) { width:max(100%,260px)!important;min-width:260px!important; }
.nativeWidgetPreview[data-hss-kind="postForm"] :global(.mkw-post-form footer) { display:block!important;width:100%!important;max-width:none!important;overflow-x:auto!important;overflow-y:hidden!important;overscroll-behavior-x:contain;touch-action:pan-x;padding-inline:8px!important;box-sizing:border-box;scrollbar-width:thin; }
.nativeWidgetPreview[data-hss-kind="postForm"] :global(.mkw-post-form footer > div) { display:flex!important;flex-wrap:nowrap!important;width:max-content!important;min-width:100%!important;max-width:none!important;overflow:visible!important; }
.nativeWidgetPreview[data-hss-kind="postForm"] :global(.mkw-post-form footer > div > button) { flex:0 0 38px!important;width:38px!important;min-width:38px!important;height:40px!important; }
.nativeWidgetPreview[data-hss-kind="digitalClock"] .nativeWidgetFrame,
.nativeWidgetPreview[data-hss-kind="clock"] .nativeWidgetFrame,
.nativeWidgetPreview[data-hss-kind="rssTicker"] .nativeWidgetFrame,
.nativeWidgetPreview[data-hss-kind="onlineUsers"] .nativeWidgetFrame { display:grid;place-items:center;overflow:clip; }
.nativeWidgetPreview[data-hss-kind="digitalClock"] :global([data-testid="mkw-digitalClock"]),
.nativeWidgetPreview[data-hss-kind="clock"] :global([data-testid="mkw-clock"]),
.nativeWidgetPreview[data-hss-kind="onlineUsers"] :global([data-testid="mkw-onlineUsers"]) { display:grid!important;place-items:center!important;width:100%!important;height:100%!important;min-height:0!important;padding-block:0!important;box-sizing:border-box; }
.nativeWidgetPreview[data-hss-kind="digitalClock"] :global([data-testid="mkw-digitalClock"]) { padding-block:0!important; }
.nativeWidgetPreview[data-hss-kind="rssTicker"] :global(.mkw-rss-ticker) { width:100%!important;min-height:0!important; }
.nativeWidgetPreview[data-hss-kind="notifications"] :global(.mkw-notifications),
.nativeWidgetPreview[data-hss-kind="externalNotifications"] :global(.mkw-externalNotifications),
.nativeWidgetPreview[data-hss-kind="timeline"] :global(.mkw-timeline) { width:100%!important;height:auto!important;min-height:var(--hss-widget-height,112px)!important;box-sizing:border-box;overflow:clip!important; }
.nativeWidgetPreview[data-hss-kind="notifications"] :global(.mkw-notifications > div:last-child),
.nativeWidgetPreview[data-hss-kind="externalNotifications"] :global(.mkw-externalNotifications > div:last-child),
.nativeWidgetPreview[data-hss-kind="timeline"] :global(.mkw-timeline > div:last-child) { overflow:visible!important; }
.nativeWidgetPreview[data-hss-kind="notifications"] :global(.mkw-notifications > div:last-child > div > div > div > button),
.nativeWidgetPreview[data-hss-kind="timeline"] :global(.mkw-timeline > div:last-child > div > div > div > button) { display:none!important; }
.nativeWidgetPreview[data-hss-kind="notifications"][data-hss-size="small"] :global([data-scroll-anchor]:nth-child(n+2)),
.nativeWidgetPreview[data-hss-kind="timeline"][data-hss-size="small"] :global([data-scroll-anchor]:nth-child(n+2)),
.nativeWidgetPreview[data-hss-kind="notifications"][data-hss-size="normal"] :global([data-scroll-anchor]:nth-child(n+3)),
.nativeWidgetPreview[data-hss-kind="timeline"][data-hss-size="normal"] :global([data-scroll-anchor]:nth-child(n+3)),
.nativeWidgetPreview[data-hss-kind="notifications"][data-hss-size="large"] :global([data-scroll-anchor]:nth-child(n+4)),
.nativeWidgetPreview[data-hss-kind="timeline"][data-hss-size="large"] :global([data-scroll-anchor]:nth-child(n+4)) { display:none!important; }
.nativeWidgetPreview[data-hss-kind="externalNotifications"][data-hss-size="small"] :global(.mkw-externalNotifications > div:last-child > div > div > div:nth-child(n+2)),
.nativeWidgetPreview[data-hss-kind="externalNotifications"][data-hss-size="normal"] :global(.mkw-externalNotifications > div:last-child > div > div > div:nth-child(n+3)),
.nativeWidgetPreview[data-hss-kind="externalNotifications"][data-hss-size="large"] :global(.mkw-externalNotifications > div:last-child > div > div > div:nth-child(n+4)) { display:none!important; }
.nativeWidgetPreview[data-hss-kind="externalNotifications"] :global(.mkw-externalNotifications) div:has(> .ti-plug-connected-x) { display:flex!important;flex-direction:column;align-items:center;justify-content:center;min-height:var(--hss-widget-height,88px)!important;padding:4px 8px!important;box-sizing:border-box;overflow:clip!important;text-align:center; }
.nativeWidgetPreview[data-hss-kind="trends"] :global(.wbrkwala),
.nativeWidgetPreview[data-hss-kind="federation"] :global(.wbrkwalb) { height:auto!important;max-height:none!important;overflow:visible!important; }
.nativeWidgetPreview[data-hss-kind="rss"] :global(.mkw-rss a) { padding:5px 9px!important;font-size:.8rem; }
.nativeWidgetPreview[data-hss-kind="trends"] :global(.tags > div) { min-height:0!important;padding:7px 9px!important; }
.nativeWidgetPreview[data-hss-kind="federation"] :global(.instances > .instance) { min-height:0!important;padding:7px 9px!important; }
.nativeWidgetPreview[data-hss-kind="trends"][data-hss-size="small"] :global(.tags > div:nth-child(n+2)),
.nativeWidgetPreview[data-hss-kind="federation"][data-hss-size="small"] :global(.instances > .instance:nth-child(n+2)),
.nativeWidgetPreview[data-hss-kind="trends"][data-hss-size="normal"] :global(.tags > div:nth-child(n+3)),
.nativeWidgetPreview[data-hss-kind="federation"][data-hss-size="normal"] :global(.instances > .instance:nth-child(n+3)),
.nativeWidgetPreview[data-hss-kind="trends"][data-hss-size="large"] :global(.tags > div:nth-child(n+4)),
.nativeWidgetPreview[data-hss-kind="federation"][data-hss-size="large"] :global(.instances > .instance:nth-child(n+4)) { display:none!important; }
.nativeWidgetPreview[data-hss-kind="photos"][data-hss-size="small"] :global(.mkw-photos [style*="background-image"]:nth-child(n+4)),
.nativeWidgetPreview[data-hss-kind="photos"][data-hss-size="normal"] :global(.mkw-photos [style*="background-image"]:nth-child(n+7)) { display:none!important; }
.nativeWidgetPreview[data-hss-kind="userList"][data-hss-size="small"] :global(.mkw-userList .users > .user:nth-child(n+5)),
.nativeWidgetPreview[data-hss-kind="userList"][data-hss-size="normal"] :global(.mkw-userList .users > .user:nth-child(n+9)),
.nativeWidgetPreview[data-hss-kind="userList"][data-hss-size="large"] :global(.mkw-userList .users > .user:nth-child(n+13)) { display:none!important; }
.nativeWidgetPreview[data-hss-kind="chat"][data-hss-size="small"] :global(.mkw-chat ._gaps_s > a:nth-child(n+2)),
.nativeWidgetPreview[data-hss-kind="chat"][data-hss-size="normal"] :global(.mkw-chat ._gaps_s > a:nth-child(n+3)),
.nativeWidgetPreview[data-hss-kind="chat"][data-hss-size="large"] :global(.mkw-chat ._gaps_s > a:nth-child(n+4)) { display:none!important; }
.nativeWidgetPreview[data-hss-kind="birthdayFollowings"][data-hss-size="small"] :global(.mkw-bdayfollowings a:nth-child(n+7)),
.nativeWidgetPreview[data-hss-kind="birthdayFollowings"][data-hss-size="normal"] :global(.mkw-bdayfollowings a:nth-child(n+13)) { display:none!important; }
.nativeWidgetPreview[data-hss-kind="instanceCloud"] :global(.mkw-instance-cloud canvas) { width:100%!important;height:var(--hss-widget-height,128px)!important;max-height:var(--hss-widget-height,128px)!important; }
.nativeWidgetPreview[data-hss-kind="profile"] .nativeWidgetFrame,
.nativeWidgetPreview[data-hss-kind="profile"] .nativeWidgetFrame > *,
.nativeWidgetPreview[data-hss-kind="profile"] .nativeWidgetFrame > * > * { width:100%!important;max-width:none!important;box-sizing:border-box; }
.nativeWidgetPreview[data-hss-kind="serverMetric"] :global([data-testid="mkw-serverMetric"]),
.nativeWidgetPreview[data-hss-kind="serverMetric"] :global([data-testid="mkw-serverMetric"]) * { min-width:0!important;max-width:100%;box-sizing:border-box;font-variant-numeric:tabular-nums; }
.nativeWidgetPreview[data-hss-kind="serverMetric"] :global([data-testid="mkw-serverMetric"] > div) { width:100%!important;overflow:hidden; }
.nativeWidgetPreview[data-hss-kind="serverMetric"] :global([data-testid="mkw-serverMetric"] svg) { max-width:100%!important;height:auto!important; }
.nativeWidgetPreview[data-hss-kind="aichan"] .nativeWidgetFrame { position:relative;height:var(--hss-widget-height,168px);min-height:var(--hss-widget-height,168px);overflow:hidden; }
.nativeWidgetPreview[data-hss-kind="aichan"] .nativeWidgetFrame > * { position:relative;height:var(--hss-widget-height,168px)!important;overflow:hidden!important; }
.nativeWidgetPreview[data-hss-kind="aichan"] .nativeWidgetFrame iframe { position:absolute;top:0;left:50%;width:300px!important;height:350px!important;max-width:none!important;transform:translateX(-50%) scale(var(--hss-aichan-scale,1));transform-origin:top center; }
.nativeWidgetPreview[data-hss-kind="mascot"][data-hss-size="small"] .nativeWidgetFrame > *,
.nativeWidgetPreview[data-hss-kind="dice"][data-hss-size="small"] .nativeWidgetFrame > * { width:125%!important;transform:scale(.8);transform-origin:top left; }
.nativeWidgetPreview[data-hss-kind="mascot"][data-hss-size="normal"] .nativeWidgetFrame > *,
.nativeWidgetPreview[data-hss-kind="dice"][data-hss-size="normal"] .nativeWidgetFrame > * { width:111.12%!important;transform:scale(.9);transform-origin:top left; }
.dragHandle { position:absolute;z-index:10;top:-9px;left:-9px!important;display:grid!important;place-items:center;width:26px!important;height:26px!important;min-height:26px!important;padding:0!important;border:1px solid var(--studioLine);border-radius:50%!important;color:var(--studioMuted);background:var(--studioRaised);box-shadow:0 2px 7px #0003;cursor:grab;touch-action:none;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .12s ease,transform .12s ease,visibility .12s;transform:scale(.88); }
.deleteItem { position:absolute;z-index:12;top:2px;right:2px;display:grid;place-items:center;width:26px;height:26px;padding:0;border-radius:50%;color:#fff;background:var(--studioDanger);box-shadow:0 2px 8px #0004; }
[data-node-id]:hover > .dragHandle,[data-node-id]:focus-within > .dragHandle,[data-node-id][data-selected="true"] > .dragHandle,
.previewGroup:hover > .groupHead .dragHandle,.previewGroup:focus-within > .groupHead .dragHandle,.previewGroup[data-selected="true"] > .groupHead .dragHandle { opacity:1;visibility:visible;pointer-events:auto;transform:scale(1); }
.collapsedButtons { display:flex;flex-direction:column;align-items:center;gap:4px;width:100%;min-width:0;padding:4px 1px;box-sizing:border-box;overflow:visible; }
.collapsedButton { position:relative;display:grid!important;place-items:center;align-self:center;flex:0 0 44px!important;width:44px!important;min-width:44px!important;max-width:44px!important;height:44px;min-height:44px;margin:0;padding:0!important;box-sizing:border-box;color:var(--hss-fg);border:var(--hss-border-width,1px) var(--hss-border-style,solid) var(--hss-border);border-radius:11px;background:var(--hss-bg);background-clip:padding-box;overflow:visible; }
.collapsedButton[data-shape="circle"] { border-radius:50%; }
.collapsedButton[data-shape="pill"] { height:38px;min-height:38px;flex-basis:38px;border-radius:999px; }
.fixedArea { display:flex;flex-direction:column;gap:2px;padding-top:6px;border-top:1px solid var(--studioLine); }
.fixedArea button { display:flex;align-items:center;gap:9px;min-height:32px;padding:5px 8px;border-radius:9px;font-size:.74rem; }
.sidebarPreviewCollapsed .fixedArea button { justify-content:center;width:46px;padding:5px; }
.bottomArea { display:flex;flex-direction:column;align-items:stretch;gap:7px;padding-top:8px;border-top:1px solid var(--studioLine); }
.postButton { display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:42px;border-radius:13px;color:#fff;background:var(--MI_THEME-accent); }
.modeToggle { display:grid;grid-template-columns:1fr 1fr;gap:3px;padding:3px;box-sizing:border-box;border:1px solid var(--studioLine);border-radius:10px;background:color-mix(in srgb,var(--MI_THEME-panel) 85%,transparent); }
.modeToggle button { display:grid;place-items:center;width:100%;min-width:0;min-height:29px;margin:0;padding:0;border-radius:7px; }
.modeToggle button[aria-pressed="true"] { color:var(--MI_THEME-accent);background:var(--MI_THEME-accentedBg);box-shadow:0 1px 4px #0002; }
.accountButton { display:flex;align-items:center;gap:8px;width:100%;min-width:0;padding:5px;border-radius:10px;text-align:left; }
.accountButton img,.accountButton > i { display:grid;place-items:center;flex:0 0 auto;width:30px;height:30px;border-radius:50%;object-fit:cover;background:var(--studioAccentSoft); }
.accountButton span { display:grid;min-width:0;line-height:1.1; }
.accountButton b,.accountButton small { overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
.accountButton b { font-size:.72rem; }.accountButton small { font-size:.58rem;opacity:.58; }
.sidebarPreviewCollapsed .postButton { width:46px;height:46px;min-height:46px;border-radius:13px; }
.sidebarPreviewCollapsed .modeToggle { width:44px;margin-inline:auto;grid-template-columns:1fr;padding:3px;justify-self:center; }
.sidebarPreviewCollapsed .accountButton { justify-content:center;width:46px;padding:5px; }
.collapsedButton .deleteItem { top:-6px;right:-6px;width:20px;height:20px;font-size:.7rem; }
.collapsedNotice { position:absolute;left:16px;bottom:16px;display:flex;gap:8px;max-width:210px;margin:0;color:var(--hl-muted);font-size:12px;line-height:1.7;text-wrap:pretty; }
.collapsedNotice > i { margin-top:3px;color:var(--hl-accent);font-size:15px; }
:global([data-phone="true"]) .collapsedNotice { left:0;bottom:12px;max-width:118px;font-size:11px; }
.emptyGroup { position:absolute;inset:0;display:grid;place-items:center;margin:0;padding:8px;border:1px dashed var(--studioLine);border-radius:10px;color:var(--studioMuted);font-size:.62rem;text-align:center;text-wrap:balance;pointer-events:none; }
.previewNode[data-selected="true"],.previewButton[data-selected="true"],.previewWidget[data-selected="true"],.collapsedButton[data-selected="true"] { outline:2px solid var(--studioAccent);outline-offset:2px; }
/* iframe が指を受け取ると、選択も移動もできない */
.customArea iframe { pointer-events:none; }

/* UI S は、実際のサイドメニュー（Hk3SideNav）と同じ直線の並びで描く */
.root[data-ui-s="true"] {
	--studioSurface:var(--hk3-bg);
	--studioRaised:var(--hk3-surface);
	--studioMuted:var(--hk3-neutral-700);
	--studioLine:var(--hk3-divider);
	color:var(--hk3-text);
	font-family:'LINE Seed JP',var(--MI-font,sans-serif);
}
.root[data-ui-s="true"] .sidebarPreview { width:200px;max-width:100%;height:100%;padding:0;border:0;border-right:2px solid var(--hk3-divider);outline:1px solid var(--hk3-divider);border-radius:0;background:var(--hk3-bg);color:var(--hk3-text);box-shadow:none; }
.root[data-ui-s="true"] .sidebarPreviewWide { width:232px; }
.root[data-ui-s="true"] .sidebarPreviewCollapsed { width:64px; }
.root[data-ui-s="true"] .serverRow { display:flex;justify-content:center;align-items:center;flex:0 0 58px;margin:0;border-bottom:2px solid var(--hk3-divider); }
.root[data-ui-s="true"] .serverIcon { width:32px;height:32px;border-radius:0;color:var(--hk3-bg);background:var(--hk3-accent); }
.root[data-ui-s="true"] .customArea { padding:0;scrollbar-width:none; }
.root[data-ui-s="true"] .expandedNodes { gap:0;padding:0; }
.root[data-ui-s="true"] .previewNode { min-height:0; }
.root[data-ui-s="true"] .previewWidget { grid-column:auto; }
.root[data-ui-s="true"] .previewNode[data-size="large"],.root[data-ui-s="true"] .previewWidget[data-size="large"] { grid-column:1/-1; }
.root[data-ui-s="true"] .previewWidget { border:0;border-right:1px solid var(--hk3-divider);border-bottom:1px solid var(--hk3-divider);border-radius:0;background:transparent;color:var(--hk3-text);box-shadow:none;transform:none; }
.root[data-ui-s="true"] .previewNode[data-size]:not(.previewWidget) { display:flex;align-items:stretch;height:72px;min-height:72px; }
.root[data-ui-s="true"] .previewNode[data-size="small"]:not(.previewWidget) { height:52px;min-height:52px; }
.root[data-ui-s="true"] .previewNode[data-size="large"]:not(.previewWidget) { height:84px;min-height:84px; }
.root[data-ui-s="true"] .previewButton { @include sideNavItem.frame; margin:0;transform:none;box-shadow:none;overflow:visible; }
.root[data-ui-s="true"] .previewNode[data-size] > .previewButton { flex:1; }
.root[data-ui-s="true"] .buttonPreviewBody,
.root[data-ui-s="true"] .largeButtonPreview { display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;text-align:center;width:100%;min-width:0; }
.root[data-ui-s="true"] .buttonPreviewBody > i,.root[data-ui-s="true"] .largeButtonPreview > i { @include sideNavItem.icon; }
.root[data-ui-s="true"] .buttonPreviewBody > span,.root[data-ui-s="true"] .largeButtonPreview > span { width:100%; }
.root[data-ui-s="true"] .buttonPreviewBody b,.root[data-ui-s="true"] .largeButtonPreview b { @include sideNavItem.label;overflow:visible; }
.root[data-ui-s="true"] .previewButton[data-menu-id="cacheClear"] .buttonPreviewBody b,
.root[data-ui-s="true"] .previewButton[data-menu-id="cacheClear"] .largeButtonPreview b { @include sideNavItem.cache-clear-label; }
.root[data-ui-s="true"] .previewButton[data-menu-id="earthquake"] .buttonPreviewBody b,
.root[data-ui-s="true"] .previewButton[data-menu-id="earthquake"] .largeButtonPreview b { @include sideNavItem.earthquake-label; }
.root[data-ui-s="true"] .previewButton[data-shape="circle"] .buttonPreviewBody > span,
.root[data-ui-s="true"] .previewButton[data-shape="circle"] .largeButtonPreview > span { display:grid; }
.root[data-ui-s="true"] .previewNode[data-size="small"] .buttonPreviewBody > span,
.root[data-ui-s="true"] .previewButton[data-size="small"] .buttonPreviewBody > span,
.root[data-ui-s="true"] .largeButtonPreview small,
.root[data-ui-s="true"] .largeButtonPreview em { display:none; }
.root[data-ui-s="true"] [data-brand="true"] .buttonPreviewBody b,
.root[data-ui-s="true"] [data-brand="true"] .largeButtonPreview b { font-family:'Righteous',system-ui,sans-serif;font-weight:400;letter-spacing:.02em; }
.root[data-ui-s="true"] .previewGroup { padding:0;border:0;border-bottom:2px solid var(--hk3-divider);border-radius:0;background:transparent;color:var(--hk3-text); }
.root[data-ui-s="true"] .groupHead { position:relative;height:0;min-height:0;margin:0;padding:0;color:var(--hk3-neutral-700);font-size:11px;font-weight:800;letter-spacing:.08em;justify-content:center; }
.root[data-ui-s="true"] .groupHead[data-show-name] { @include sideNavItem.heading; height:auto;box-sizing:border-box; }
.root[data-ui-s="true"] .groupHead > div { position:absolute;z-index:11;top:3px;right:4px; }
/* 端まで敷き詰めるので、握りと選択の枠は内側に出す */
.root[data-ui-s="true"] .dragHandle { top:3px;left:3px!important;width:22px!important;height:22px!important;min-height:22px!important; }
.root[data-ui-s="true"] .groupHead .dragHandle { position:relative;top:0;left:0!important; }
.root[data-ui-s="true"] [data-node-id][data-selected="true"] { outline-offset:-2px; }
.root[data-ui-s="true"] .groupGrid { gap:0;padding:0;border-radius:0; }
.root[data-ui-s="true"] .groupGrid .previewButton { border-right:1px solid var(--hk3-divider);border-bottom:1px solid var(--hk3-divider); }
.root[data-ui-s="true"] .previewWidget { padding:0; }
.root[data-ui-s="true"] .collapsedButtons { gap:0;padding:0; }
.root[data-ui-s="true"] .collapsedButton,
.root[data-ui-s="true"] .collapsedButton[data-shape="circle"],
.root[data-ui-s="true"] .collapsedButton[data-shape="pill"] { align-self:stretch;flex:0 0 56px!important;width:100%!important;min-width:0!important;max-width:none!important;height:56px;min-height:56px;border:0;border-bottom:1px solid var(--hk3-divider);border-radius:0;background:transparent;color:var(--hk3-text); }
.uiSFooter { flex:none;border-top:2px solid var(--hk3-divider); }
.uiSFooterTrio { display:grid;grid-template-columns:repeat(3,minmax(0,1fr)); }
.uiSFooterPair { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border-top:1px solid var(--hk3-divider); }
.uiSFooterTrio button,.uiSFooterPair button { display:grid;place-items:center;min-width:0;min-height:42px;border:0;border-right:1px solid var(--hk3-divider);border-radius:0;color:var(--hk3-text);background:transparent; }
.uiSFooterTrio button:last-child,.uiSFooterPair button:last-child { border-right:0; }
.uiSFooterPair button[aria-pressed="true"] { color:var(--hk3-bg);background:var(--hk3-text); }
.uiSFooter[data-collapsed] .uiSFooterTrio,.uiSFooter[data-collapsed] .uiSFooterPair { grid-template-columns:minmax(0,1fr); }
.uiSFooter[data-collapsed] .uiSFooterTrio button,.uiSFooter[data-collapsed] .uiSFooterPair button { border-right:0;border-bottom:1px solid var(--hk3-divider); }
.uiSPost { display:grid;place-items:center;width:100%;min-height:46px;border-radius:0;color:var(--hk3-bg);background:var(--hk3-accent); }
.uiSAccount { display:flex;align-items:center;gap:8px;min-height:52px;width:100%;padding:8px 12px;border-top:1px solid var(--hk3-divider);color:var(--hk3-text); }
.uiSAccount img,.uiSAccount > i { width:30px;height:30px;flex:none;border-radius:50%;object-fit:cover; }
.uiSAccount span { min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:12px; }
.uiSFooter[data-collapsed] .uiSAccount { justify-content:center; }
.root[data-ui-s="true"] .groupHead button { border-radius:4px;box-shadow:none; }

/* プレビューの中での移動。どこをつかんでも動かせる */
.root:not([data-delete]) [data-node-id] { cursor:grab; }
.root[data-dragging],.root[data-dragging] * { cursor:grabbing!important; }
[data-node-id][data-hold] { animation:studioHold .3s .08s both; }
@keyframes studioHold { to { scale:.97; } }
.root [data-node-id][data-moving] { outline:1.5px dashed var(--hl-accent);outline-offset:-1px;border-color:transparent;background:var(--hl-accent-soft);box-shadow:none; }
.root [data-node-id][data-moving] > * { visibility:hidden; }
.root[data-dragging] .dragHandle,.root[data-delete] .dragHandle { display:none!important; }
.root [data-into]:not([data-moving]) { border-color:var(--hl-accent); }
.root [data-blocked] { opacity:.4; }
/* グループを動かす間は見出しだけ */
.root[data-moving-group] .previewGroup > .groupGrid { display:none; }
.root[data-moving-group] .groupHead { margin:0; }
.groupHead small { margin-left:8px;font-weight:400;opacity:.6; }
.root:not([data-ui-s]) .layer { color:var(--MI_THEME-fg); }
.layer { position:fixed;z-index:95;top:0;left:0;width:0;height:0;pointer-events:none; }
.layer [data-studio-lift] { position:absolute;top:0;left:0;will-change:transform; }
.layer [data-studio-lift] > * { width:100%!important;height:100%!important;margin:0!important;border:1px solid var(--hl-accent)!important;outline:0!important;background:color-mix(in srgb,var(--MI_THEME-navBg) 94%,var(--hl-accent))!important;box-shadow:0 14px 30px #0007;scale:1.03; }
.layer [data-studio-lift][hidden] { display:none; }
.chip { position:absolute;top:0;left:0;display:flex;align-items:center;gap:8px;height:40px;padding:0 14px;border:1px solid var(--hl-accent);border-radius:var(--hst-r-control,12px);color:var(--hl-text);background:var(--hl-panel);box-shadow:0 12px 28px #0005;font-size:14px;font-weight:700;white-space:nowrap; }
.chip i { color:var(--hl-accent);font-size:18px; }
/* Hatask の中のスマホなど、高さが足りないときは、並べ替える所を広く取るため動かせない行を畳む */
.sidebarPreview { container:studio-sidebar / size; }
@container studio-sidebar (max-height: 460px) {
	.fixedArea,.modeToggle,.accountButton,.uiSFooterPair,.uiSAccount { display:none; }
}
@media (prefers-reduced-motion:reduce) {
	.sidebarPreview,.dragHandle { transition:none; }
	.contrastWarning,[data-node-id][data-hold] { animation:none; }
}
</style>
