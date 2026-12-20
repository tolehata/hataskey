<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section ref="root" class="editor" :class="{ orderEditor: ui?.order, orderHide: !ui?.guide, editWaiting: ui?.waiting }" :data-stage="ui?.stage" :aria-label="ui?.title">
	<canvas class="editSurface" tabindex="-1" :inert="!app.gpuReady && ui?.stage !== 'outline'" :aria-label="ui?.label" :data-brush="ui?.tool"></canvas>
	<div class="editCursor" hidden></div>
	<template v-if="ui">
		<div class="editHeader">
			<div class="porcelain">
				<button class="editCancel" :title="copy.stopEditing" :aria-label="copy.stopEditing" @click="ui.close()"><i class="ti ti-x" aria-hidden="true"></i></button>
				<button v-if="ui.stage === 'relief' || (!ui.order && ui.stage === 'outline')" class="editBack" :title="copy.previous" :aria-label="copy.previous" @click="ui.back()"><i class="ti ti-chevron-left" aria-hidden="true"></i></button>
			</div>
			<h2 class="editTitle">{{ ui.title }}</h2>
			<button v-if="ui.order" class="orderHint" :aria-pressed="ui.guide" :title="copy.guideMarks" @click="ui.guide = !ui.guide; app.requestRender()">
				<canvas aria-hidden="true"></canvas>{{ copy.example }}
			</button>
			<button v-if="ui.stage !== 'source'" class="editNext editPrimary" :disabled="!app.gpuReady" @click="ui.next()">{{ ui.action }}<i class="ti" :class="ui.stage === 'outline' ? 'ti-arrow-right' : 'ti-check'" aria-hidden="true"></i></button>
		</div>
		<section v-if="ui.stage === 'source'" class="editChooser porcelain" :aria-label="copy.selectPhoto" :aria-busy="ui.loading">
			<input :key="ui.fileKey" class="photoFile" type="file" accept="image/png,image/jpeg,image/webp" hidden @change="ui.loadLocal" @cancel="ui.cancelLocal()">
			<button v-if="ui.hasOriginal" class="photoEdit" @click="ui.editOriginal()"><i class="ti ti-photo-edit" aria-hidden="true"></i>{{ copy.editCurrent }}</button>
			<button class="photoChoose editPrimary" @click="ui.chooseLocal()"><i class="ti ti-photo-plus" aria-hidden="true"></i>{{ pickDrive ? copy.device : copy.selectPhoto }}</button>
			<button v-if="pickDrive" class="photoDrive" @click="ui.chooseDrive()"><i class="ti ti-cloud" aria-hidden="true"></i>{{ i18n.ts.drive }}</button>
			<button class="photoSample" :disabled="!ui.hasSample" @click="ui.chooseSample()"><i class="ti ti-flower" aria-hidden="true"></i>{{ copy.useSample }}</button>
		</section>
		<div v-else class="editFooter" :inert="!app.gpuReady && ui.stage === 'relief'">
			<div class="editNavigation">
				<div class="porcelain">
					<button class="editZoomOut" :title="copy.zoomOut" :aria-label="copy.zoomOut" @click="ui.zoom(1 / 1.32)"><i class="ti ti-zoom-out" aria-hidden="true"></i></button>
					<button class="editFit" :title="copy.fit" :aria-label="copy.fit" @click="ui.fit()"><i class="ti ti-focus" aria-hidden="true"></i></button>
					<button class="editZoomIn" :title="copy.zoomIn" :aria-label="copy.zoomIn" @click="ui.zoom(1.32)"><i class="ti ti-zoom-in" aria-hidden="true"></i></button>
				</div>
				<div class="porcelain">
					<button class="editUndo" :title="copy.undo" :aria-label="copy.undo" :disabled="!ui.canUndo" @click="ui.undo()"><i class="ti ti-arrow-back-up" aria-hidden="true"></i></button>
					<button class="editRedo" :title="copy.redo" :aria-label="copy.redo" :disabled="!ui.canRedo" @click="ui.undo(true)"><i class="ti ti-arrow-forward-up" aria-hidden="true"></i></button>
				</div>
			</div>
			<div class="editBrushes porcelain">
				<div role="group" :aria-label="ui.stage === 'outline' ? copy.outlineTools : copy.reliefTools">
					<button v-for="brush in ui.stage === 'outline' ? outline : relief" :key="brush.id" :data-brush="brush.id" :aria-pressed="ui.tool === brush.id" @click="ui.useTool(brush.id)">
						<i class="ti" :class="brush.icon" aria-hidden="true"></i>{{ brush.label }}
					</button>
					<button v-if="ui.stage === 'outline'" class="editAll" @click="ui.keepAll()"><i class="ti ti-photo-check" aria-hidden="true"></i>{{ copy.keepAll }}</button>
				</div>
				<label class="editSize">{{ copy.width }}
					<input class="editWidth" type="range" min="1" max="60" step="0.5" :value="ui.size" :aria-valuetext="ui.size + '%'" @input="ui.setWidth" @change="ui.hideCursor" @pointerup="ui.hideCursor" @blur="ui.hideCursor">
					<span></span><span v-if="ui.order" class="orderSize">{{ ui.size }}%</span>
				</label>
			</div>
		</div>
		<p class="editMessage" role="status">{{ ui.loading ? copy.loadingPhoto : ui.message }}</p>
		<template v-if="ui.order">
			<span v-for="(hole, i) in ui.order.holes" :key="'hole' + i" class="orderSpot cut" :data-hole="i"><b>{{ copy.erase }} {{ hole.size }}%</b></span>
			<span v-for="(mark, i) in ui.order.marks" :key="'mark' + i" class="orderSpot" :class="mark.taps > 0 ? 'raise' : 'dent'" :data-mark="i" role="img" :aria-label="brushMark({ tool: mark.taps > 0 ? copy.raise : copy.dent, size: mark.size, count: Math.abs(mark.taps) })">
				<b><i aria-hidden="true" class="ti" :class="mark.taps > 0 ? 'ti-arrow-up' : 'ti-arrow-down'"></i>{{ mark.size }}% {{ taps({ count: Math.abs(mark.taps) }) }}</b>
			</span>
		</template>
	</template>
</section>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue';
import type { createStudio } from './studio.js';
import { createEditor } from './editor.js';
import { i18n } from '@/i18n.js';
import type { useHataGoesPickers } from '@/utility/hatagoes-pickers.js';

const props = defineProps<{
	app: ReturnType<typeof createStudio>;
	pickDrive?: ReturnType<typeof useHataGoesPickers>['selectDriveFiles'];
}>();
const root = useTemplateRef('root');
const ui = shallowRef<ReturnType<typeof createEditor>>();
const copy = i18n.locale._hata._games._sponge;
const { brushMark, taps } = i18n.tsx._hata._games._sponge;
const outline = [
	{ id: 'erase', icon: 'ti-eraser', label: copy.erase },
	{ id: 'keep', icon: 'ti-brush', label: copy.keep },
	{ id: 'pan', icon: 'ti-arrows-move', label: copy.pan },
];
const relief = [
	{ id: 'raise', icon: 'ti-arrow-up', label: copy.raise },
	{ id: 'dent', icon: 'ti-arrow-down', label: copy.dent },
	{ id: 'smooth', icon: 'ti-mist', label: copy.smooth },
	{ id: 'orbit', icon: 'ti-rotate-3d', label: copy.orbit },
];

onMounted(() => {
	ui.value = createEditor(props.app, root.value, props.pickDrive);
});
onBeforeUnmount(() => ui.value?.dispose());
</script>
