<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- Hatask の書き出しと読み込み。処理は Hatask の設定と同じ関数（utility/hatask-data-transfer.ts）で、読み込みの前に確かめる -->
<template>
<div class="_gaps_m">
	<FormSection first data-hatask-data="planner">
		<template #label>{{ copy.planner }}</template>
		<div class="_gaps_s">
			<p :class="$style.desc">{{ plannerCopy.mergeOnlyWarning }}</p>
			<div :class="$style.actions">
				<MkButton rounded :disabled="plannerBusy" @click="exportPlanner"><i class="ti ti-download" aria-hidden="true"></i> {{ plannerCopy.export }}</MkButton>
				<MkButton rounded :disabled="plannerBusy" @click="plannerInput?.click()"><i class="ti ti-file-upload" aria-hidden="true"></i> {{ plannerCopy.import }}</MkButton>
				<input ref="plannerInput" :class="$style.file" type="file" accept="application/json,.json" tabindex="-1" aria-hidden="true" @change="importPlanner">
			</div>
			<p v-if="lastBackup" :class="$style.meta"><i class="ti ti-shield-check" aria-hidden="true"></i>{{ plannerTx.lastBackup({ date: lastBackup }) }}</p>
			<p :class="$style.meta" role="status" aria-live="polite">{{ plannerMessage }}</p>
		</div>
	</FormSection>
	<FormSection data-hatask-data="records">
		<template #label>{{ recordCopy.title }}</template>
		<div class="_gaps_s">
			<p :class="$style.desc">{{ recordCopy.description }}</p>
			<div :class="$style.actions">
				<MkButton rounded :disabled="recordBusy" @click="exportRecords"><i class="ti ti-download" aria-hidden="true"></i> {{ recordCopy.export }}</MkButton>
				<MkButton rounded :disabled="recordBusy" @click="recordInput?.click()"><i class="ti ti-file-upload" aria-hidden="true"></i> {{ recordCopy.import }}</MkButton>
				<input ref="recordInput" :class="$style.file" type="file" accept="application/json,.json" tabindex="-1" aria-hidden="true" @change="importRecords">
			</div>
			<p :class="$style.meta" role="status" aria-live="polite">{{ recordMessage }}</p>
		</div>
	</FormSection>
</div>
</template>

<script lang="ts" setup>
import { onMounted, ref, useTemplateRef } from 'vue';
import FormSection from '@/components/form/section.vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { exportHataskPlannerData, exportHataskRecordData, importHataskPlannerData, importHataskRecordData, readHataskPlannerLastBackup } from '@/utility/hatask-data-transfer.js';
import type { HataskTransferConfirm } from '@/utility/hatask-data-transfer.js';

const copy = i18n.ts._hata._settingsHub._apps._transfer;
const plannerCopy = i18n.ts._hata._hatask._planner;
const plannerTx = i18n.tsx._hata._hatask._planner;
const recordCopy = i18n.ts._hata._hatask._records;

const plannerInput = useTemplateRef('plannerInput');
const recordInput = useTemplateRef('recordInput');
const plannerBusy = ref(false);
const recordBusy = ref(false);
const plannerMessage = ref('');
const recordMessage = ref('');
const lastBackup = ref('');

const confirm: HataskTransferConfirm = async text => !(await os.confirm({ type: 'warning', text })).canceled;

/** 選んだファイルを取り出して、次に同じファイルを選んでも change が来るように空にする */
function takeFile(event: Event): File | null {
	const input = event.target as HTMLInputElement;
	const file = input.files?.[0] ?? null;
	input.value = '';
	return file;
}

/** 作業中は節のボタンを押せなくし、終わったら一言を出す。やめたら一言は空 */
async function run(busy: typeof plannerBusy, message: typeof plannerMessage, work: () => Promise<string | null>): Promise<void> {
	if (busy.value) return;
	busy.value = true;
	message.value = '';
	try {
		message.value = await work() ?? '';
	} finally {
		busy.value = false;
	}
}

async function exportPlanner(): Promise<void> {
	await run(plannerBusy, plannerMessage, exportHataskPlannerData);
	lastBackup.value = await readHataskPlannerLastBackup();
}

function importPlanner(event: Event): void {
	const file = takeFile(event);
	if (file != null) void run(plannerBusy, plannerMessage, () => importHataskPlannerData(file, confirm));
}

function exportRecords(): void {
	void run(recordBusy, recordMessage, exportHataskRecordData);
}

function importRecords(event: Event): void {
	const file = takeFile(event);
	if (file != null) void run(recordBusy, recordMessage, () => importHataskRecordData(file, confirm));
}

onMounted(async () => {
	lastBackup.value = await readHataskPlannerLastBackup();
});
</script>

<style lang="scss" module>
.desc {
	margin: 0;
	color: var(--MI_THEME-fgMuted);
	font-size: 0.9em;
	text-wrap: pretty;
}

.actions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.file {
	display: none;
}

.meta {
	display: flex;
	align-items: center;
	gap: 6px;
	margin: 0;
	font-size: 0.85em;
	color: var(--MI_THEME-fgMuted);

	&:empty {
		display: none;
	}
}
</style>
