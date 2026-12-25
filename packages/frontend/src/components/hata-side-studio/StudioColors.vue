<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio の設定の、背景・枠・文字の色とグラデーション -->
<template>
<div class="hst-field" data-stack="true">
	<div class="hst-colors">
		<label v-for="color in colors" :key="color.key"><input type="color" :value="studioCssColor(target[color.key])" @pointerdown="guardBorder(color.key, $event)" @keydown.enter="guardBorder(color.key, $event)" @input="target[color.key] = ($event.target as HTMLInputElement).value"><span>{{ color.label }}</span></label>
	</div>
</div>
<label v-if="hiddenBorder" class="hst-field"><span>{{ copy.showBorder }}</span><input v-model="hiddenBorder.borderVisible" type="checkbox" role="switch" class="hst-switch"></label>
<template v-if="surface">
	<StudioRange v-model="surface.borderWidth" :label="copy.borderWidth" :min="0" :max="5" unit="px"/>
	<label class="hst-field"><span>{{ copy.borderStyle }}</span><span class="hst-select"><select v-model="surface.borderStyle"><option value="solid">{{ copy.solid }}</option><option value="dashed">{{ copy.dashed }}</option><option value="double">{{ copy.double }}</option></select><i class="ti ti-chevron-down"></i></span></label>
</template>
<label class="hst-field"><span>{{ copy.twoColorGradient }}</span><input v-model="gradient.gradientEnabled" type="checkbox" role="switch" class="hst-switch"></label>
<template v-if="gradient.gradientEnabled">
	<div class="hst-field"><span class="hst-gradient" :style="{ background: gradientCss(gradient) }"></span></div>
	<label class="hst-field"><span>{{ copy.secondColor }}</span><input type="color" class="hst-color" :value="studioCssColor(gradient.gradientTo)" @input="gradient.gradientTo = ($event.target as HTMLInputElement).value"></label>
	<StudioRange v-model="gradient.gradientAngle" :label="copy.direction" :min="0" :max="360" unit="°"/>
	<label class="hst-field"><span>{{ copy.colorTransition }}</span><span class="hst-select"><select v-model="gradient.gradientEasing"><option value="linear">{{ copy.even }}</option><option value="ease-in">{{ copy.slowStart }}</option><option value="ease-out">{{ copy.slowEnd }}</option><option value="ease-in-out">{{ copy.smoothBothEnds }}</option></select><i class="ti ti-chevron-down"></i></span></label>
</template>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import StudioRange from './StudioRange.vue';
import { studioCssColor, useStudio } from './studio.js';
import type { HataSideNode, HataSidePostButtonAppearance } from '@/utility/hata-side-studio.js';
import { gradientCss } from '@/utility/hata-side-studio.js';
import { i18n } from '@/i18n.js';

type ColorKey = 'background' | 'border' | 'foreground';

const props = defineProps<{ item: HataSideNode | HataSidePostButtonAppearance; keys: readonly ColorKey[] }>();
const copy = i18n.ts._hata._hataSideStudio._main;
const studio = useStudio();
const labels: Record<ColorKey, string> = { background: copy.background, border: copy.border, foreground: copy.text };
const colors = computed(() => props.keys.map(key => ({ key, label: labels[key] })));
// 編集中の並び（draft）の中の物をそのまま書き換える。履歴は draft の変化から作られる
const target = computed(() => props.item as unknown as Record<ColorKey, string>);
const gradient = computed(() => props.item);
const surface = computed(() => 'borderWidth' in props.item ? props.item : null);
/** 縮小メニューのボタン。既定では枠線を出さない */
const hiddenBorder = computed(() => studio.editMode.value === 'collapsed' && 'borderVisible' in props.item ? props.item : null);

function guardBorder(key: ColorKey, event: Event) {
	if (key !== 'border' || !hiddenBorder.value || hiddenBorder.value.borderVisible) return;
	event.preventDefault();
	void studio.showBorderFirst(hiddenBorder.value);
}
</script>
