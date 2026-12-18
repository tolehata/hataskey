<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ウォーターマークのプリセットの追加・編集・削除。削除は確認してから。使っていた物なら、使うウォーターマークを「なし」に戻す -->
<template>
<div class="_gaps_m">
	<div class="_gaps_s">
		<XItem
			v-for="preset in presets"
			:key="preset.id"
			:preset="preset"
			@updatePreset="update(preset.id, $event)"
			@del="remove(preset)"
		/>
		<MkButton iconOnly rounded :class="$style.add" :aria-label="i18n.ts.add" @click="add"><i class="ti ti-plus" aria-hidden="true"></i></MkButton>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { keepPanelTitle } from './panel-router.js';
import type { WatermarkPreset } from '@/utility/watermark.js';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import XItem from '@/pages/settings/drive.WatermarkItem.vue';
import { prefer } from '@/preferences.js';

keepPanelTitle();

const presets = computed(() => prefer.r.watermarkPresets.value);

async function add(): Promise<void> {
	const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkWatermarkEditorDialog.vue').then(x => x.default), {}, {
		ok: (preset: WatermarkPreset) => {
			prefer.commit('watermarkPresets', [...prefer.s.watermarkPresets, preset]);
		},
		closed: () => dispose(),
	});
}

function update(id: string, preset: WatermarkPreset): void {
	const index = prefer.s.watermarkPresets.findIndex(p => p.id === id);
	if (index === -1) return;
	prefer.commit('watermarkPresets', prefer.s.watermarkPresets.map((p, i) => i === index ? preset : p));
}

async function remove(preset: WatermarkPreset): Promise<void> {
	const { canceled } = await os.confirm({ type: 'warning', text: i18n.tsx.deleteAreYouSure({ x: preset.name === '' ? `(${i18n.ts.noName})` : preset.name }) });
	if (canceled) return;
	const index = prefer.s.watermarkPresets.findIndex(p => p.id === preset.id);
	if (index === -1) return;
	prefer.commit('watermarkPresets', prefer.s.watermarkPresets.filter((_, i) => i !== index));
	if (prefer.s.defaultWatermarkPresetId === preset.id) prefer.commit('defaultWatermarkPresetId', null);
}
</script>

<style lang="scss" module>
.add {
	margin: 0 auto;
}
</style>
