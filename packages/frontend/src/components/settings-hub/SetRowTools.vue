<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 値を持つ項目の根。中に項目の操作を入れると、「…」（初期値に戻す・同期・アカウントごとの値）を重ねて付ける。
「…」の場所は、使う側が --set-tools-inset で決め、根の data-tools があるときだけ空ける。
説明（def.help）のある項目には「？」を常に出す。場所は「…」の左（--set-help-inset で替えられる）で、根の data-help があるときだけ空ける -->
<template>
<div
	:class="$style.root"
	:data-setting="def.key"
	:data-tools="hasTools ? '' : undefined"
	:data-help="def.help != null && openHelp != null ? '' : undefined"
	@pointerdown="onPointerdown"
	@pointermove="onPointermove"
	@pointerup="cancelPress"
	@pointercancel="cancelPress"
	@touchend="onTouchend"
	@contextmenu="onContextmenu"
	@click.capture="onClickCapture"
>
	<slot></slot>
	<SetPending :def="def"/>
	<button
		v-if="def.help != null && openHelp != null"
		ref="helpEl"
		type="button"
		class="_button"
		:class="$style.help"
		aria-haspopup="dialog"
		:aria-expanded="helpOpened"
		:aria-label="i18n.tsx._hata._settingsHub._help.open({ name: def.label })"
		:title="helpOpened ? i18n.ts.close : i18n.ts._hata._settingsHub._help.title"
		data-help-open
		@click="openHelp(def, helpEl!)"
	>
		<i :class="helpOpened ? 'ti ti-x' : 'ti ti-help-circle'" aria-hidden="true"></i>
	</button>
	<button
		v-if="hasTools"
		ref="toolsEl"
		type="button"
		class="_button"
		:class="$style.tools"
		aria-haspopup="menu"
		:aria-expanded="opened"
		:aria-label="i18n.tsx._hata._settingsHub._tools.menu({ name: def.label })"
		:title="opened ? i18n.ts.close : i18n.ts.menu"
		@click="showMenu"
	>
		<i :class="opened ? 'ti ti-x' : 'ti ti-dots'" aria-hidden="true"></i>
	</button>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, ref, useTemplateRef } from 'vue';
import SetPending from './SetPending.vue';
import { openedHelpKey, openHelpKey } from './open-help.js';
import type { MenuItem } from '@/types/menu.js';
import type { SettingDef } from '@/settings/types.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { settingChangerKey } from '@/settings/change.js';

const props = defineProps<{
	def: SettingDef;
}>();

const changer = inject(settingChangerKey)!;
// 設定画面の外（見本など）では、説明を開く所が無いので「？」を出さない
const openHelp = inject(openHelpKey, null);
const openedHelp = inject(openedHelpKey, null);
const helpOpened = computed(() => openedHelp?.value === props.def.key);
const helpEl = useTemplateRef('helpEl');
const toolsEl = useTemplateRef('toolsEl');
const opened = ref(false);
/** 「…」に入れる物があるか */
const hasTools = computed(() => props.def.resettable !== false || (props.def.store?.prefKeys.length ?? 0) > 0);

function isReset(item: MenuItem): boolean {
	return 'text' in item && item.text === i18n.ts.resetToDefaultValue;
}

function isDivider(item: MenuItem): boolean {
	return 'type' in item && item.type === 'divider';
}

function menuItems(): MenuItem[] {
	// prefer のメニューの「初期値に戻す」は、その場で保存して「元に戻す」も再読み込みの知らせも出ないので、受け口を通す物に替える
	const reset: MenuItem[] = props.def.resettable === false ? [] : [{
		icon: 'ti ti-refresh',
		text: i18n.ts.resetToDefaultValue,
		danger: true,
		action: () => { changer.reset(props.def); },
	}];
	const keys = props.def.store?.prefKeys ?? [];
	if (keys.length === 1) return prefer.getPerPrefMenu(keys[0]).flatMap(item => isReset(item) ? reset : [item]);
	return [...reset, ...keys.flatMap((key): MenuItem[] => [
		{ type: 'divider' },
		{ type: 'label', text: props.def.prefNames?.[key] ?? key },
		...prefer.getPerPrefMenu(key).filter(item => !isReset(item) && !isDivider(item)),
	])];
}

async function showMenu(): Promise<void> {
	opened.value = true;
	try {
		// 閉じたときにフォーカスが「…」へ戻れるように、閉じ終わるまで見せておく
		await os.popupMenu(menuItems(), toolsEl.value);
	} finally {
		opened.value = false;
		// MkModal は、閉じるときに pointer-events: auto を書き残す。見えない「…」が押せてしまうので消す
		toolsEl.value?.style.removeProperty('pointer-events');
	}
}

// 指で操作する端末では、長押しで「…」を開く。8px 動くか、離すか、500ms たつまで見る
let press: { x: number; y: number; timer: number } | null = null;

function cancelPress(): void {
	if (press == null) return;
	window.clearTimeout(press.timer);
	press = null;
}

function onPointerdown(ev: PointerEvent): void {
	// 2 本目の指が触れたら、長押しではない
	cancelPress();
	if (!hasTools.value || ev.pointerType === 'mouse' || !ev.isPrimary) return;
	// 字の欄の長押しは、字を選ぶ操作。並べ替え（SetOrder）の取っ手は、つかむ操作。色の欄は、押すだけの札（SetColors）
	if (ev.target instanceof Element && ev.target.closest('input:not([type="color"]), textarea, [data-set-grip]') != null) return;
	press = {
		x: ev.clientX,
		y: ev.clientY,
		timer: window.setTimeout(() => {
			press = null;
			showMenu();
		}, 500),
	};
}

function onPointermove(ev: PointerEvent): void {
	if (press != null && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) >= 8) cancelPress();
}

// 長押しのあとに指を離したときの click を止める。止めないと、値が変わるか、指の下に出たメニューの背景に届いてすぐ閉じる
function onTouchend(ev: TouchEvent): void {
	if (opened.value && ev.cancelable) ev.preventDefault();
}

// メニューが開いている間に項目へ届く click は、長押しの続きだけ
function onClickCapture(ev: MouseEvent): void {
	if (!opened.value) return;
	ev.preventDefault();
	ev.stopPropagation();
}

// 長押しで、ブラウザーのメニューは出さない。マウスの右クリックはそのまま
function onContextmenu(ev: MouseEvent): void {
	if (press != null || opened.value) ev.preventDefault();
}

onBeforeUnmount(cancelPress);
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	position: relative;
	min-width: 0;
	user-select: none;
	-webkit-user-select: none;
	-webkit-touch-callout: none;
}

.tools {
	@include hub.control;

	position: absolute;
	z-index: 1;
	inset: var(--set-tools-inset, auto 10px 10px auto);
	display: grid;
	place-items: center;
	width: 26px;
	height: 26px;
	border-radius: 9px;
	background: var(--hl-panel2);
	color: var(--hl-sub);
	font-size: 15px;
	line-height: 1;
	opacity: 0;
	pointer-events: none;
	transition: opacity .15s, scale .2s hub.$spring;

	&::after {
		content: '';
		position: absolute;
		inset: -8px;
	}

	&:hover {
		scale: 1.14;
	}
}

.help {
	@include hub.control;

	position: absolute;
	z-index: 1;
	inset: var(--set-help-inset, var(--set-tools-inset, auto 10px 10px auto));
	display: grid;
	place-items: center;
	width: 26px;
	height: 26px;
	border-radius: 50%;
	color: var(--hl-muted);
	font-size: 19px;
	line-height: 1;
	transition: color .2s, background .2s, scale .2s hub.$spring;

	&::after {
		content: '';
		position: absolute;
		inset: -8px;
	}

	&:hover {
		color: var(--hl-accent);
		scale: 1.12;
	}

	&[aria-expanded="true"] {
		background: var(--hl-accent-fill);
		color: var(--hl-on-accent);
		font-size: 16px;
	}
}

// 「…」があれば、その左に並べる
.root[data-tools] > .help {
	translate: -32px 0;
}

.root:has(:focus-visible) > .tools,
.tools[aria-expanded="true"] {
	opacity: 1;
	pointer-events: auto;
}

@include hub.hover {
	.root:hover > .tools {
		opacity: 1;
		pointer-events: auto;
	}
}
</style>
