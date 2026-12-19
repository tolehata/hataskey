<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	「？」で開く項目の説明。オフとオンの見本を左右に並べ、今の側に印を付け、文は 1 つだけ添える。
	重ねる物は設定画面（index.vue）の 1 か所に出す。PC は押したボタンの下か上、スマホの形は下から出るシート。
	閉じるボタンは置かず、押した「？」が × になる。Esc と外側で閉じる
-->
<template>
<div :class="$style.veil" data-hub-help-veil @click="emit('close')"></div>
<div ref="panelEl" role="dialog" tabindex="-1" :class="$style.panel" :style="place" :aria-label="title" data-hub-help>
	<h2 :class="$style.title">{{ def.label }}</h2>
	<div :class="$style.pair">
		<figure v-for="(caption, i) in captions" :key="i" :class="$style.figure" :data-now="i === now">
			<div :class="$style.sample" aria-hidden="true">
				<component :is="sample" v-if="sample != null" :on="i === 1"/>
			</div>
			<figcaption :class="$style.caption">{{ caption }}<i v-if="i === now" class="ti ti-check" aria-hidden="true"></i></figcaption>
		</figure>
	</div>
	<p :class="$style.sentence">{{ def.help?.sentence }}</p>
	<small v-if="def.origin != null" :class="$style.origin"><i :class="def.origin === 'cherrypick' ? 'ti ti-cherry' : 'ti ti-flag'" aria-hidden="true"></i>{{ copy[def.origin] }}</small>
</div>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, inject, onMounted, ref, useTemplateRef } from 'vue';
import { helpSamples } from './help/index.js';
import type { SettingDef } from '@/settings/types.js';
import { i18n } from '@/i18n.js';
import { settingChangerKey } from '@/settings/change.js';

const props = defineProps<{
	def: SettingDef;
	/** 押した「？」。PC ではこのそばに出す */
	anchor: HTMLElement;
}>();

const emit = defineEmits<{
	close: [];
}>();

const copy = i18n.ts._hata._settingsHub._help;
const changer = inject(settingChangerKey)!;
const panelEl = useTemplateRef('panelEl');
const title = computed(() => i18n.tsx._hata._settingsHub._help.open({ name: props.def.label }));
const captions = computed(() => props.def.help?.labels ?? [copy.off, copy.on]);
const sample = computed(() => {
	const load = props.def.help == null ? undefined : helpSamples[props.def.help.sample];
	return load == null ? null : defineAsyncComponent(load);
});

/** 今の値がどちらの側か。0 がオフ（選択肢なら初めの物）、1 がオン */
const now = computed(() => {
	const value = changer.valueOf(props.def);
	if (props.def.kind === 'switch') return value === true ? 1 : 0;
	if (props.def.quick != null) return value === props.def.quick.on ? 1 : 0;
	return value === props.def.options?.[0]?.value ? 0 : 1;
});

const place = ref<Record<string, string>>({});

onMounted(() => {
	const panel = panelEl.value!;
	panel.focus({ preventScroll: true });
	const frame = panel.offsetParent;
	if (!(frame instanceof HTMLElement)) return;
	// 押したボタンの下に出す。入らなければ上に出す。左右は枠の中に収める
	const f = frame.getBoundingClientRect();
	const r = props.anchor.getBoundingClientRect();
	const width = panel.offsetWidth;
	const height = panel.offsetHeight;
	let y = r.bottom - f.top + 8;
	const up = y + height > f.height - 10;
	if (up) y = Math.max(10, r.top - f.top - height - 8);
	const x = Math.min(f.width - width - 14, Math.max(14, r.left + r.width / 2 - f.left - width / 2));
	place.value = {
		'--help-x': `${x}px`,
		'--help-y': `${y}px`,
		'--help-origin': `${r.left + r.width / 2 - f.left - x}px ${up ? '100%' : '0'}`,
	};
});
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.veil {
	position: absolute;
	z-index: 10;
	inset: 0;
}

.panel {
	--help-x: 14px;
	--help-y: 62px;

	position: absolute;
	z-index: 12;
	top: var(--help-y);
	left: var(--help-x);
	box-sizing: border-box;
	width: min(540px, calc(100% - 28px));
	max-height: calc(100% - 20px - var(--st-tray));
	overflow-y: auto;
	overscroll-behavior: contain;
	padding: 20px;
	border: 1px solid var(--hl-line2);
	border-radius: 26px;
	outline: none;
	background: var(--hl-panel);
	box-shadow: 0 14px 44px rgba(0, 0, 0, .2);
	transform-origin: var(--help-origin, 50% 0);
	animation: open .24s hub.$ease;
	word-break: auto-phrase;
	line-break: strict;
}

@keyframes open {
	from {
		opacity: 0;
		scale: .96;
	}
}

.title {
	margin: 0 0 14px;
	font-size: 15.5px;
	font-weight: 700;
	text-wrap: balance;
}

.pair {
	display: grid;
	grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
	gap: 12px;
}

.figure {
	min-width: 0;
	margin: 0;
}

.sample {
	display: grid;
	align-content: center;
	gap: 8px;
	box-sizing: border-box;
	height: 158px;
	padding: 12px;
	overflow: hidden;
	border-radius: 18px;
	background: var(--hl-bg);
	font-size: 11.5px;
}

.figure[data-now="true"] .sample {
	box-shadow: 0 0 0 2px var(--hl-accent);
}

.caption {
	display: flex;
	justify-content: center;
	align-items: center;
	gap: 5px;
	margin-top: 8px;
	color: var(--hl-sub);
	font-size: 12px;
	font-weight: 700;
}

.figure[data-now="true"] .caption {
	color: color-mix(in oklab, var(--hl-accent) 70%, var(--hl-text));
}

.sentence {
	margin: 14px 0 0;
	color: var(--hl-sub);
	font-size: 13.5px;
	line-height: 1.75;
	text-wrap: pretty;
}

.origin {
	display: flex;
	align-items: center;
	gap: 6px;
	margin-top: 10px;
	color: var(--hl-muted);
	font-size: 11.5px;

	> i {
		font-size: 15px;
	}
}

@include hub.phone {
	.veil {
		background: rgba(0, 0, 0, .18);
	}

	.panel {
		top: auto;
		right: 10px;
		bottom: calc(10px + var(--st-tray));
		left: 10px;
		width: auto;
		max-height: calc(100% - #{hub.$bar} - 20px - var(--st-tray));
		border-radius: 28px;
		animation-name: sheet;
		animation-duration: .36s;
	}

	.pair {
		gap: 8px;
	}

	.sample {
		height: 168px;
		padding: 8px;
		font-size: 11px;
	}
}

@keyframes sheet {
	from {
		translate: 0 calc(100% + 10px);
	}
}
</style>
