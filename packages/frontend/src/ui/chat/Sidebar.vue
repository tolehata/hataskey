<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<nav :class="$style.root" :aria-label="nav.menu">
	<header>
		<button type="button" class="_button" :class="$style.instance" aria-haspopup="menu" @click="openInstanceMenu($event, go)">
			<img v-if="instance.iconUrl" :src="instance.iconUrl" alt=""/>
			<Flag v-else :size="18"/>
			<strong class="_ellipsis">{{ instanceName }}</strong><ChevronDown :size="14"/>
		</button>
		<button ref="toggle" type="button" class="_button" :class="$style.tool" :title="simple.collapseMenu" aria-expanded="true" :aria-label="simple.collapseMenu" @click="emit('close')"><PanelLeft :size="18"/></button>
	</header>
	<div :class="$style.scroll">
		<section v-for="section in groups" :key="section.key" :aria-label="section.key === 'menu' ? copy.features : copy[section.key]">
			<div :class="$style.title">
				<button type="button" class="_button" :aria-expanded="expanded[section.key]" @click="expanded[section.key] = !expanded[section.key]">
					{{ section.key === 'menu' ? copy.features : copy[section.key] }}<ChevronDown v-if="expanded[section.key]" :size="13"/><ChevronRight v-else :size="13"/>
				</button>
				<button v-if="section.key === 'timelines'" type="button" class="_button" :class="$style.tool" :title="copy.editMenu" :aria-label="copy.editMenu" @click="emit('edit')"><Settings2 :size="15"/></button>
			</div>
			<template v-if="expanded[section.key]">
				<template v-if="section.key === 'menu'">
					<FeatureCallout v-if="highlight" :title="highlight.title" :icon="highlight.icon" :text="highlight.text" @open="highlight.open" @dismiss="highlights.dismiss"/>
					<button v-for="item in section.items" :key="item.id" type="button" class="_button" :class="[$style.link, isBrand(item) && $style.brand]" :aria-current="currentLink(item) ? 'page' : undefined" @click="openItem(item, $event)">
						<Sparkles v-if="item.id === 'hatabo'" :size="17" aria-hidden="true"/>
						<i v-else :class="icon(item, 'menu')" aria-hidden="true"></i>
						<span class="_ellipsis">{{ label(item, 'menu') }}</span>
						<span v-if="navbarItemDef[item.id]?.indicated" :class="$style.dot" :aria-label="i18n.ts.unread"></span>
					</button>
					<button type="button" class="_button" :class="$style.link" aria-haspopup="dialog" @click="more"><Ellipsis :size="17"/>{{ copy.more }}</button>
				</template>
				<template v-else>
					<p v-if="!section.items.length && section.key === 'threads'" :class="$style.empty">{{ copy.emptyThreads }}</p>
					<div v-for="item in section.items" :key="item.id" :class="$style.row" :data-active="selected === item.id">
						<button type="button" class="_button" :class="$style.link" :aria-current="selected === item.id ? 'page' : undefined" :title="label(item, section.key)" @click="emit('select', item)">
							<i :class="icon(item, section.key)" aria-hidden="true"></i>
							<span class="_ellipsis" :class="isBrand(item) && $style.brand">{{ label(item, section.key) }}</span>
							<small v-if="unread.get(item.id)?.size">{{ unread.get(item.id)?.size }}</small>
						</button>
						<button v-if="section.key === 'threads' && item.id !== draft?.id" type="button" class="_button" :class="[$style.tool, $style.actions]" aria-haspopup="menu" :aria-label="label(item, 'threads') + ' ' + i18n.ts.options" @click="threadMenu(item, $event)"><Ellipsis :size="16"/></button>
					</div>
				</template>
			</template>
		</section>
	</div>
	<footer v-if="$i">
		<button type="button" class="_button" :class="$style.account" :title="nav.account" aria-haspopup="menu" @click="account">
			<MkAvatar :user="$i" :class="$style.avatar" :showIndicator="true" :disableLink="true"/>
			<span class="_ellipsis">@{{ $i.username }}</span>
		</button>
		<button v-if="$i.isAdmin || $i.isModerator" type="button" class="_button" :class="$style.tool" :title="nav.controlPanel" :aria-label="nav.controlPanel" @click="go('/admin')"><Gauge :size="17"/></button>
		<button type="button" class="_button" :class="$style.tool" :title="i18n.ts.settings" :aria-label="i18n.ts.settings" @click="go('/settings')"><Settings :size="17"/></button>
	</footer>
</nav>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, reactive, useTemplateRef, watch } from 'vue';
import { ChevronDown, ChevronRight, Ellipsis, Flag, Gauge, PanelLeft, Settings, Settings2, Sparkles, X } from '@lucide/vue';
import { instanceName } from '@@/js/config.js';
import { chatSessionKey } from '@/ui/chat/keys.js';
import type { ChatItem } from './layout-model.js';
import { removeItem, renameItem } from './items.js';
import { icon, label, menuItems, threadItems, timelineItems } from './workspace.js';
import { openSideMenuItem } from '../virtual/data/side-menu.js';
import { openInstanceMenu } from '../_common_/common.js';
import { instance } from '@/instance.js';
import { navbarItemDef } from '@/navbar.js';
import { loadHataskRecapStatus } from '@/utility/hatask-recap-status.js';
import FeatureCallout from './FeatureCallout.vue';
import { configuredHighlight } from './highlight.js';
import { resolveHighlight } from './highlight-targets.js';
import { $i } from '@/i.js';
import { getAccountMenu } from '@/accounts.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import MkLaunchPad from '@/components/MkLaunchPad.vue';

const toggle = useTemplateRef('toggle');
defineExpose({ focusToggle: () => toggle.value?.focus({ preventScroll: true }) });
const props = defineProps<{ selected: string; path: string; draft?: ChatItem | null }>();
const emit = defineEmits<{ close: []; edit: []; select: [item: ChatItem]; navigate: [path: string] }>();
const copy = i18n.ts._hata._uiC;
const nav = i18n.ts._hata._hataskeyUi3;
const simple = i18n.ts._hata._hatasabaUi._simple;
const { unread, highlights } = inject(chatSessionKey)!;
const groups = computed(() => [
	{ key: 'timelines', items: timelineItems.value },
	{ key: 'menu', items: menuItems.value },
	{ key: 'threads', items: props.draft && !threadItems.value.some(t => t.id === props.draft?.id) ? [props.draft, ...threadItems.value] : threadItems.value },
] as const);
const expanded = reactive({ timelines: true, menu: true, threads: true });
const highlight = highlights.current;
watch(configuredHighlight, (config, _, onCleanup) => {
	const feature = resolveHighlight(config, go);
	if (!feature) return;
	onCleanup(highlights.add(feature));
	if (config?.target === 'hatask.recap') void loadHataskRecapStatus();
}, { immediate: true });

function go(path: string) {
	emit('navigate', path);
}

function currentLink(item: ChatItem) {
	const to = navbarItemDef[item.id]?.to;
	return typeof to === 'string' && (props.path === to || props.path.startsWith(to + '/'));
}

function isBrand(item: ChatItem) {
	return /^(?:hatask|hatagoes|hatady|hatafeed|hatabo|hatasidestudio)$/i.test(item.id);
}

function openItem(item: ChatItem, ev: MouseEvent) {
	const [menuId, targetId] = item.id.split(':');
	openSideMenuItem({ menuId, targetId }, ev, go);
}

function account(ev: MouseEvent) {
	const anchor = ev.currentTarget;
	void getAccountMenu({ withExtraOperation: true }).then(menu => os.popupMenu(menu, anchor));
}

let dispose: (() => void) | undefined;

function more(ev: MouseEvent) {
	dispose?.();
	dispose = os.popup(MkLaunchPad, { anchorElement: ev.currentTarget as HTMLElement, sidebarMenuIds: menuItems.value.map(item => item.id) }, { closed: () => { dispose?.(); dispose = undefined; } }).dispose;
}

function threadMenu(item: ChatItem, ev: MouseEvent) {
	os.popupMenu([
		{ text: i18n.ts.rename, icon: 'ti ti-pencil', action: () => renameItem('threads', item) },
		{ text: copy.removeThread, icon: 'ti ti-trash', danger: true, action: () => removeItem('threads', item) },
	], ev.currentTarget);
}

onBeforeUnmount(() => dispose?.());
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	width: 100%;
	height: 100%;
	box-sizing: border-box;
	background: var(--hl-panel);
	padding: env(safe-area-inset-top) 10px max(8px, env(safe-area-inset-bottom));
	font-size: 14px;
	> header, > footer, .title { display: flex; align-items: center; }
	> header { min-height: 56px; padding-inline: 4px; }
	> footer { padding: 10px 0 0; border-top: 1px solid var(--hl-line); }
	button { color: inherit; border-radius: 10px; min-height: 34px; &:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; } }
}
.scroll { flex: 1; min-height: 0; overflow: auto; scrollbar-width: thin; }
.instance, .account, .link, .tool { display: flex; align-items: center; gap: 10px; padding: 0 10px; min-width: 0; text-align: start; }
.instance, .account { flex: 1; min-height: 42px; font-size: 14px; img { width: 21px; height: 21px; border-radius: 6px; } }
.scroll section:first-child .title { margin-top: 0; }
.instance strong { font-size: 15px; }
.avatar { width: 29px; height: 29px; flex: none; }
.tool { width: 34px; padding: 0; justify-content: center; flex-shrink: 0; color: var(--hl-sub); }
.link { width: 100%; font-weight: 500; min-height: 37px !important; padding-inline: 12px; margin: 1px 0; }
.link i, .root svg { flex-shrink: 0; }
.link i { width: 17px; text-align: center; font-size: 17px; }
.link small, .dot { margin-left: auto; color: var(--hl-accent); }
.dot { flex-shrink: 0; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.title { justify-content: space-between; margin: 15px 0 2px; padding: 0 4px 0 12px; color: var(--hl-sub); > button:first-child { display: flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 600; } }
.row { display: flex; align-items: center; border-radius: 10px; .link { flex: 1; background: transparent; } }
.row[data-active='true'], .scroll .link[aria-current='page'] { background: var(--hl-panel2); color: var(--hl-text); }
.brand { font-family: 'Righteous', system-ui, sans-serif; font-weight: 400; font-size: 15px; }
.empty { font-size: 12px; margin: 6px 12px; line-height: 1.65; color: var(--hl-sub); }
@media (hover: hover) {
	.root button:hover, .row:hover { background: color-mix(in srgb, var(--hl-text) 6%, transparent); }
	.row .link:hover { background: transparent; }
	.row:not(:hover, :focus-within) .actions { opacity: 0; }
}
@media (pointer: coarse) {
	.root button { min-height: 42px !important; }
	.tool { width: 40px; }
}
</style>
