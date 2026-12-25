<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio の設定「項目」。選んだボタン・グループ・ウィジェットを調整する -->
<template>
<div v-if="!node" class="hst-empty"><i class="ti ti-pointer"></i><b>{{ copy.selectItemFromPreview }}</b><span>{{ copy.selectItemOpensSettings }}</span></div>
<template v-else>
	<div class="hst-who">
		<span class="hst-mark"><StudioIcon :icon="studioNodeIcon(node)" :menuId="node.type === 'button' ? node.menuId : undefined" :size="28"/></span>
		<div><b><HataAppWordmark v-if="brand" :app="brand" :onDark="studio.dark.value"/><template v-else>{{ studioNodeName(node) }}</template></b><small>{{ place }}</small></div>
		<div class="hst-cap">
			<button type="button" class="_button hst-icon" :disabled="step.index <= 0" :aria-label="copyx.moveItemUp({ item: studioNodeName(node) })" :title="copy.moveUp" @click="studio.stepNode(node.id, -1)"><i class="ti ti-arrow-up"></i></button>
			<button type="button" class="_button hst-icon" :disabled="step.index >= step.count - 1" :aria-label="copyx.moveItemDown({ item: studioNodeName(node) })" :title="copy.moveDown" @click="studio.stepNode(node.id, 1)"><i class="ti ti-arrow-down"></i></button>
			<button type="button" class="_button hst-icon" data-danger="true" :aria-label="copy.delete" :title="copy.delete" @click="studio.requestRemoveNode(node.id)"><i class="ti ti-trash"></i></button>
		</div>
	</div>
	<p v-if="studio.isUiS" class="hst-note">{{ words.uiSAppearanceNote }}</p>

	<template v-if="node.type === 'group'">
		<section class="hst-section"><h3>{{ copy.name }}</h3><div class="hst-box">
			<div class="hst-field" data-stack="true"><input v-model="node.name" class="hst-text" maxlength="80" :aria-label="copy.groupName"></div>
			<label class="hst-field"><span>{{ copy.showGroupNameTopLeft }}</span><input v-model="node.showName" type="checkbox" role="switch" class="hst-switch"></label>
		</div></section>
		<section class="hst-section"><h3>{{ copy.layout }}</h3><div class="hst-box"><div class="hst-field" data-stack="true">
			<StudioOptions tall :label="copy.layout" :options="layouts" :modelValue="layout" @update:modelValue="setLayout(node, $event)"/>
			<small v-if="studio.groupHasLargeItems(node)">{{ copy.largeItemsPreventMultipleColumns }}</small>
		</div></div></section>
		<template v-if="!studio.isUiS">
			<section class="hst-section"><h3>{{ copy.groupSurface }}</h3><div class="hst-box"><StudioColors :item="node" :keys="['background', 'border']"/></div></section>
			<section class="hst-section"><h3>{{ copy.textReadability }}</h3><div class="hst-box">
				<label class="hst-field"><span>{{ copy.groupTextColor }}<small v-if="contrast">{{ copyx.contrastRatio({ ratio: contrast.minimumRatio.toFixed(1) }) }}</small><small v-if="contrast?.low" class="hst-warn"><i class="ti ti-alert-triangle"></i>{{ copy.lowContrastColors }}</small></span><input type="color" class="hst-color" :value="studioCssColor(node.foreground)" @input="studio.applyGroupTextColor(node, ($event.target as HTMLInputElement).value)"></label>
				<div v-if="contrast" class="hst-field"><button type="button" class="_button hst-small" data-wide="true" @click="studio.applyGroupTextColor(node, contrast.recommended)"><i class="ti ti-wand"></i>{{ copy.applyRecommendedColor }}</button></div>
			</div></section>
		</template>
		<section v-if="studio.groups.value.length > 1" class="hst-section"><h3>{{ copy.merge }}</h3><div class="hst-box">
			<label class="hst-field"><span>{{ copy.mergeIntoAnotherGroup }}</span><span class="hst-select"><select value="" @change="merge(node.id, $event.target as HTMLSelectElement)"><option value="">{{ copy.choose }}</option><option v-for="group in studio.groups.value.filter(item => item.id !== node?.id)" :key="group.id" :value="group.id">{{ studioNodeName(group) }}</option></select><i class="ti ti-chevron-down"></i></span></label>
		</div></section>
	</template>

	<template v-else>
		<section v-if="expanded" class="hst-section"><h3>{{ copy.placement }}</h3><div class="hst-box">
			<label class="hst-field"><span>{{ copy.location }}</span><span class="hst-select"><select :value="parent?.id ?? ''" @change="moveTo(node.id, $event.target as HTMLSelectElement)"><option value="">{{ copy.outsideGroup }}</option><option v-for="group in studio.groups.value" :key="group.id" :value="group.id">{{ studioNodeName(group) }}</option></select><i class="ti ti-chevron-down"></i></span></label>
			<label v-if="node.type === 'widget'" class="hst-field"><span>{{ copy.type }}</span><span class="hst-select"><select :value="node.kind" @change="studio.changeWidgetKind(node, ($event.target as HTMLSelectElement).value as HataSideWidgetKind)"><option v-for="widget in studio.availableWidgets.value" :key="widget.kind" :value="widget.kind">{{ widget.label }}</option></select><i class="ti ti-chevron-down"></i></span></label>
		</div></section>

		<section v-if="expanded || !studio.isUiS" class="hst-section"><h3>{{ copy.shapeAndSize }}</h3><div class="hst-box">
			<div v-if="!studio.isUiS" class="hst-field" data-stack="true"><StudioOptions v-model="node.shape" tall :label="copy.shape" :options="shapes"/></div>
			<div v-if="expanded" class="hst-field" data-stack="true">
				<StudioOptions :label="copy.size" :options="sizes" :modelValue="node.size" @update:modelValue="studio.setNodeSize(node, $event)"/>
				<small v-if="multipleColumns">{{ copy.largeUnavailableInMultipleColumns }}</small>
			</div>
		</div></section>

		<template v-if="node.type === 'widget'">
			<section v-if="Object.keys(node.data).length > 0" class="hst-section"><h3>{{ copy.widgetContent }}</h3><div class="hst-box">
				<StudioDataField v-for="(value, key) in node.data" :key="key" :name="settingLabel(node, String(key))" :value="value" :multiline="key === 'script'" @change="setData(node, String(key), $event)"/>
			</div></section>
			<section v-for="size in studioSizes" :key="size.value" class="hst-section"><h3>{{ copyx.sizeSpecificSettings({ size: size.label }) }}</h3><div class="hst-box">
				<StudioRange v-model="node.sizeSettings[size.value].minHeight" :label="copy.minimumHeight" :min="48" :max="520" :step="4" unit="px"/>
				<StudioDataField v-for="(value, key) in node.sizeSettings[size.value].data ?? {}" :key="key" :name="settingLabel(node, String(key))" :value="value" @change="setSizeData(node, size.value, String(key), $event)"/>
			</div></section>
			<p class="hst-foot">{{ copy.contentGrowsWithoutClipping }}</p>
		</template>

		<section v-else-if="expanded" class="hst-section"><h3>{{ copy.display }}</h3><div class="hst-box">
			<label class="hst-field"><span>{{ copy.showTextUnderIcon }}</span><input v-model="node.showLabel" type="checkbox" role="switch" class="hst-switch"></label>
			<StudioRange v-if="!studio.isUiS" v-model="node.rotation" :label="copy.rotation" :min="-12" :max="12" unit="°"/>
		</div></section>

		<section v-if="node.type === 'button' && (node.menuId === 'lists' || node.menuId === 'antennas')" class="hst-section"><h3>{{ copy.directOpenItem }}</h3><div class="hst-box">
			<div class="hst-field"><span>{{ node.menuId === 'lists' ? copy.directList : copy.directAntenna }}<small>{{ node.targetId ? copy.opensSpecifiedItem : copy.opensLastItemWhenUnspecified }}</small></span><button type="button" class="_button hst-small" @click="studio.chooseDirectTarget(node)"><i class="ti ti-list-search"></i>{{ node.targetId ? copy.chooseAgain : copy.choose }}</button></div>
		</div></section>

		<section v-if="!studio.isUiS" class="hst-section"><h3>{{ copy.colorsAndGradient }}</h3><div class="hst-box"><StudioColors :item="node" :keys="['background', 'border', 'foreground']"/></div></section>
	</template>
</template>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import StudioColors from './StudioColors.vue';
import StudioDataField from './StudioDataField.vue';
import StudioIcon from './StudioIcon.vue';
import StudioOptions from './StudioOptions.vue';
import StudioRange from './StudioRange.vue';
import { studioButtonShapes, studioCssColor, studioNodeIcon, studioNodeName, studioSizes, useStudio } from './studio.js';
import type { HataSideButtonSize, HataSideGroup, HataSideWidget, HataSideWidgetKind } from '@/utility/hata-side-studio.js';
import HataAppWordmark from '@/components/HataAppWordmark.vue';
import { hataAppForMenuLabel } from '@/utility/hata-app-brand.js';
import { i18n } from '@/i18n.js';

const copy = i18n.ts._hata._hataSideStudio._main;
const copyx = i18n.tsx._hata._hataSideStudio._main;
const words = i18n.ts._hata._sideStudio;
const studio = useStudio();
const node = computed(() => studio.selected.value);
const expanded = computed(() => studio.editMode.value === 'expanded');
const parent = computed(() => node.value ? studio.parentOf(node.value.id) : null);
const step = computed(() => studio.siblingsOf(node.value?.id ?? ''));
const brand = computed(() => node.value?.type === 'button' ? hataAppForMenuLabel(node.value.menuId, studioNodeName(node.value), node.value.icon) : null);
const contrast = computed(() => node.value ? studio.groupContrast.value.get(node.value.id) ?? null : null);
const multipleColumns = computed(() => (parent.value?.columns ?? studio.profile.value.expanded.columns) > 1);
const place = computed(() => {
	if (!node.value) return '';
	if (node.value.type === 'group') return `${copy.group} · ${copyx.itemCount({ count: node.value.children.length.toString() })}`;
	const kind = node.value.type === 'widget' ? copy.widget : copy.button;
	const where = expanded.value ? parent.value && studioNodeName(parent.value) : copy.collapsedMenu;
	return where ? `${kind} · ${where}` : kind;
});

const shapes = studioButtonShapes.map(shape => ({ ...shape, shape: shape.value }));
const sizes = computed(() => studioSizes.map(size => ({ ...size, disabled: node.value?.type !== 'group' && node.value != null && !studio.canSetNodeSize(node.value, size.value) })));
const layout = computed(() => node.value?.type !== 'group' ? '1' : node.value.masonry && !studio.isUiS ? 'masonry' : String(node.value.columns));
const layouts = computed(() => {
	const disabled = node.value?.type === 'group' && studio.groupHasLargeItems(node.value);
	return [
		{ value: '1', label: copy.oneColumn, icon: 'ti ti-layout-list' },
		{ value: '2', label: copy.grid, icon: 'ti ti-layout-grid', disabled },
		{ value: '3', label: copy.threeColumns, icon: 'ti ti-layout-grid-add', disabled },
		...(studio.isUiS ? [] : [{ value: 'masonry', label: copy.masonry, icon: 'ti ti-layout-board-split', disabled }]),
	];
});

function setLayout(group: HataSideGroup, value: string) {
	if (value === 'masonry') studio.setGroupLayout(group, group.columns === 3 ? 3 : 2, true);
	else studio.setGroupLayout(group, Number(value) as 1 | 2 | 3, false);
}

function moveTo(id: string, select: HTMLSelectElement) {
	studio.moveToGroup(id, select.value);
	select.value = parent.value?.id ?? ''; // 置けなかったときは、今の所に戻す
}

function merge(id: string, select: HTMLSelectElement) {
	const target = select.value;
	select.value = '';
	if (target) void studio.mergeGroup(id, target);
}

const settingLabels: Record<string, string> = {
	label: copy.displayLabel,
	colored: copy.useAccentColor,
	script: copy.aiScriptToRun,
	showHeader: copy.showHeading,
	height: copy.contentHeight,
	maxEntries: copy.displayItemCount,
	size: copy.clockFaceSize,
	fontSize: copy.fontSize,
	showMs: copy.showMilliseconds,
	showLabel: copy.showAuxiliaryLabel,
	maxItems: copy.flowerCount,
};

function settingLabel(widget: HataSideWidget, key: string): string {
	return widget.kind === 'button' && key === 'label' ? copy.buttonText : settingLabels[key] ?? key;
}

function setData(widget: HataSideWidget, key: string, value: unknown) {
	widget.data = { ...widget.data, [key]: value };
}

function setSizeData(widget: HataSideWidget, size: HataSideButtonSize, key: string, value: unknown) {
	widget.sizeSettings[size].data = { ...widget.sizeSettings[size].data, [key]: value };
}
</script>
