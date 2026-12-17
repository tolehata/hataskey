<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面（pages/settings/privacy.vue）の一部で、それだけを読み込めないので写した -->
<template>
<!-- 欄を離れたら、打ち終えるのを待たずに保存する。すぐに「反映」を押しても、確認の文と送る順が新しい期間になる -->
<div class="_gaps_m" @focusout="saveWaiting">
	<div :class="$style.text">{{ i18n.ts._followApproval.description }}</div>
	<MkInfo v-if="locked">{{ i18n.ts._followApproval.inactiveDescription }}</MkInfo>
	<MkDisableSection :disabled="locked">
		<div class="_gaps_m">
			<div v-for="row in rows" :key="row.side" class="_gaps_s">
				<MkSelect v-model="row.mode" :items="modes" @update:modelValue="save(row)">
					<template #label>{{ row.label }}</template>
					<template #caption>{{ row.caption }}</template>
				</MkSelect>
				<template v-if="row.mode === 'custom'">
					<MkInput v-model="row.amount" type="number" :min="1 / FOLLOW_APPROVAL_UNIT_SECONDS[row.unit]" :max="FOLLOW_APPROVAL_MAX_SECONDS / FOLLOW_APPROVAL_UNIT_SECONDS[row.unit]" step="any" @update:modelValue="saveLater(row)">
						<template #label>{{ i18n.ts._followApproval.period }}</template>
						<template #suffix>{{ row.unit === 'day' ? i18n.ts._time.day : i18n.ts._time.hour }}</template>
						<template v-if="secondsOf(row) === undefined" #caption>{{ i18n.ts._followApproval.invalidPeriod }}</template>
					</MkInput>
					<MkSelect v-model="row.unit" :items="units" @update:modelValue="save(row)">
						<template #label>{{ i18n.ts._followApproval.unit }}</template>
					</MkSelect>
				</template>
			</div>
		</div>
	</MkDisableSection>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
import type { FollowApproval } from '@/settings/defs/privacy.js';
import type { FollowApprovalPeriodUnit } from '@/utility/follow-approval.js';
import MkDisableSection from '@/components/MkDisableSection.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import MkSelect from '@/components/MkSelect.vue';
import { i18n } from '@/i18n.js';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { FOLLOW_APPROVAL_MAX_SECONDS, FOLLOW_APPROVAL_UNIT_SECONDS, followApprovalPeriodFromSeconds, followApprovalPeriodToSeconds } from '@/utility/follow-approval.js';

type Side = keyof FollowApproval;
type Row = {
	side: Side;
	label: string;
	caption: string;
	mode: 'default' | 'disabled' | 'custom';
	amount: number | null;
	unit: FollowApprovalPeriodUnit;
};

/** 打つのをやめてから保存するまで */
const DELAY_MS = 1000;
/** 「期間を指定する」を選んだときの期間 */
const FIRST_SECONDS = 7 * 86400;

const changer = inject(settingChangerKey)!;
const def = settingDefs.get('lockNew')!;
/** まだ反映していなくても、効かなくなることを知らせる */
const locked = computed(() => changer.valueOf(settingDefs.get('locked')!) === true);

const modes = [
	{ label: i18n.ts._followApproval.useDefault, value: 'default' as const },
	{ label: i18n.ts.disabled, value: 'disabled' as const },
	{ label: i18n.ts._followApproval.custom, value: 'custom' as const },
];

const units = [
	{ label: i18n.ts._time.hour, value: 'hour' as const },
	{ label: i18n.ts._time.day, value: 'day' as const },
];

const copy: Record<Side, Pick<Row, 'label' | 'caption'>> = {
	local: { label: i18n.ts._followApproval.local, caption: i18n.ts._followApproval.localDescription },
	remote: { label: i18n.ts._followApproval.remote, caption: i18n.ts._followApproval.remoteDescription },
};

function rowOf(side: Side, seconds: number | null): Row {
	return {
		side, ...copy[side],
		mode: seconds == null ? 'default' : seconds === 0 ? 'disabled' : 'custom',
		...followApprovalPeriodFromSeconds(seconds || FIRST_SECONDS),
	};
}

function saved(): FollowApproval {
	return changer.valueOf(def);
}

/** 保存する値。期間が正しくなければ undefined */
function secondsOf({ mode, amount, unit }: Row): number | null | undefined {
	if (mode === 'default') return null;
	return mode === 'disabled' ? 0 : followApprovalPeriodToSeconds(amount, unit) ?? undefined;
}

const rows = ref<Row[]>((['local', 'remote'] as const).map(side => rowOf(side, saved()[side])));
const timers = new Map<Side, number>();

function save(row: Row): void {
	window.clearTimeout(timers.get(row.side));
	timers.delete(row.side);
	const seconds = secondsOf(row);
	if (seconds !== undefined) void changer.change(def, { ...saved(), [row.side]: seconds });
}

function saveLater(row: Row): void {
	window.clearTimeout(timers.get(row.side));
	timers.set(row.side, window.setTimeout(() => save(row), DELAY_MS));
}

function saveWaiting(): void {
	for (const row of rows.value) if (timers.has(row.side)) save(row);
}

// 「元に戻す」と、ほかの端末で変えたとき。打っている途中の欄と、同じ期間の別の書き方（24 時間と 1 日）は、そのままにする
watch(saved, next => {
	rows.value = rows.value.map(row => timers.has(row.side) || secondsOf(row) === next[row.side] ? row : rowOf(row.side, next[row.side]));
});

onDeactivated(saveWaiting);
onBeforeUnmount(saveWaiting);
</script>

<style lang="scss" module>
.text {
	line-height: 1.7;
}
</style>
