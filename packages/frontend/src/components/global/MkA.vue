<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<a v-if="noteClick" ref="el" :href="destination" :class="active ? activeClass : null" @pointerdown="onPointerdown" @click.prevent.stop="nav" @contextmenu.prevent.stop="onContextmenu">
	<slot></slot>
</a>
<a v-else ref="el" :href="destination" :class="active ? activeClass : null" @pointerdown="onPointerdown" @click.prevent="nav" @contextmenu.prevent.stop="onContextmenu">
	<slot></slot>
</a>
</template>

<script lang="ts">
export type MkABehavior = 'window' | 'browser' | null;
</script>

<script lang="ts" setup>
import { computed, inject, useTemplateRef } from 'vue';
import { url } from '@@/js/config.js';
import * as os from '@/os.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { haptic } from '@/utility/haptic.js';
import { preloadPage } from '@/utility/page-preload.js';

const props = withDefaults(defineProps<{
	to: string;
	activeClass?: null | string;
	behavior?: MkABehavior;
	noteClick?: boolean;
}>(), {
	activeClass: null,
	behavior: null,
	noteClick: false,
});

const injectedBehavior = inject<MkABehavior>('linkNavigationBehavior', null);
const behavior = computed(() => props.behavior ?? injectedBehavior);

const el = useTemplateRef('el');

defineExpose({ $el: el });

const router = useRouter();
// 旗鯖fork: 設定画面内のリンクは、表示先とクリック・コピー先を一致させる。
const settingsLink = inject<((path: string) => string) | null>('settingsLinkDestination', null);
const destination = computed(() => settingsLink?.(props.to) ?? props.to);

const active = computed(() => {
	if (props.activeClass == null) return false;
	const resolved = router.resolve(destination.value);
	if (resolved == null) return false;
	if (resolved.route.path === router.currentRoute.value.path) return true;
	if (resolved.route.name == null) return false;
	if (router.currentRoute.value.name == null) return false;
	return resolved.route.name === router.currentRoute.value.name;
});

// 旗鯖fork: 押した時点（click の前）で、行き先のページの部品を読み始める。遷移・選択・長押しのメニューには触らない
function onPointerdown(ev: PointerEvent) {
	if (ev.button !== 0 || !ev.isPrimary || !['mouse', 'touch'].includes(ev.pointerType)) return;
	if (ev.metaKey || ev.altKey || ev.ctrlKey || ev.shiftKey || behavior.value != null) return;
	const link = el.value;
	if (link == null || link.hasAttribute('disabled') || link.getAttribute('aria-disabled') === 'true' || link.hasAttribute('download') || !['_self', null].includes(link.getAttribute('target'))) return;
	if (!destination.value.startsWith('/') || destination.value.startsWith('//')) return;
	preloadPage(destination.value);
}

function onContextmenu(ev) {
	const selection = window.getSelection();
	if (selection && selection.toString() !== '') return;
	const targetTo = destination.value;
	os.contextMenu([{
		type: 'label',
		text: targetTo,
	}, {
		icon: 'ti ti-app-window',
		text: i18n.ts.openInWindow,
		action: () => {
			os.pageWindow(targetTo);
		},
	}, {
		icon: 'ti ti-player-eject',
		text: i18n.ts.showInPage,
		action: () => {
			router.pushByPath(targetTo, 'forcePage');
		},
	}, { type: 'divider' }, {
		icon: 'ti ti-external-link',
		text: i18n.ts.openInNewTab,
		action: () => {
			window.open(targetTo, '_blank', 'noopener');
		},
	}, {
		icon: 'ti ti-link',
		text: i18n.ts.copyLink,
		action: () => {
			copyToClipboard(`${url}${targetTo}`, 'link');
		},
	}], ev);
}

function openWindow() {
	os.pageWindow(destination.value);
}

function nav(ev: MouseEvent) {
	haptic();

	// 制御キーとの組み合わせは無視（shiftを除く）
	if (ev.metaKey || ev.altKey || ev.ctrlKey) return;

	ev.preventDefault();

	if (behavior.value === 'browser') {
		window.location.href = destination.value;
		return;
	}

	if (behavior.value === 'window') {
		return openWindow();
	}

	if (ev.shiftKey) {
		return openWindow();
	}

	router.pushByPath(destination.value, ev.ctrlKey ? 'forcePage' : null);
}
</script>
