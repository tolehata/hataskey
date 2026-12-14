<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="_gaps_s" :aria-busy="pending !== null">
	<h3 :class="$style.title">{{ copy.title }}</h3>
	<p :class="$style.caption">{{ copy.caption }}</p>
	<MkInput v-model="start" type="datetime-local" required :disabled="busy" data-field="recapStart">
		<template #label>{{ copy.startsAt }}</template>
	</MkInput>
	<MkInput v-model="end" type="datetime-local" required :disabled="busy" data-field="recapEnd">
		<template #label>{{ copy.endsAt }}</template>
		<template #caption>{{ copy.endsAtCaption }}</template>
	</MkInput>
	<MkInput v-model="year" type="number" required :min="YEAR_MIN" :max="YEAR_MAX" :step="1" :disabled="busy" data-field="recapYear">
		<template #label>{{ copy.year }}</template>
		<template #caption>{{ copy.yearCaption }}</template>
	</MkInput>
	<div :class="$style.actions">
		<MkButton primary :disabled="busy || !draft || !changed" data-action="saveRecap" @click="save">{{ copy.save }}</MkButton>
		<MkButton :disabled="busy" data-action="clearRecap" @click="clear">{{ copy.clear }}</MkButton>
	</div>
	<div v-if="pending === 'load'" role="status">{{ i18n.ts.loading }}</div>
	<div v-if="error" role="alert">{{ error }}</div>
	<div v-else-if="saved && !changed" role="status" data-saved>{{ copy.saved }}</div>
</section>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import { i18n } from '@/i18n.js';
import { hataIsoFromLocalInput, hataLocalInputValue } from '@/utility/hata-carousel.js';
import { hataskRecapZoned } from '@/utility/hatask-recap.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const YEAR_MIN = 2000;
const YEAR_MAX = 2100;
/** エラー invalidSettings（始まりが終わりより後・年の 1 月 1 日より前など） */
const INVALID_SETTINGS_ID = '7cc3fb93-3d18-415d-a680-ba2e5f7bdf15';
const copy = i18n.ts._hata._admin._hataskRecap;

const pending = ref<'load' | 'save' | null>(null);
const busy = computed(() => pending.value !== null);
const error = ref('');
const saved = ref(false);
const start = ref('');
const end = ref('');
const year = ref<number | null>(null);
/** 読み込んだ（保存した）ISO の字。さわっていない欄は、秒や時差を落とさずそのまま送る */
const original = ref<{ startsAt: string | null; endsAt: string | null }>({ startsAt: null, endsAt: null });
/** 最後に読んだ（保存した）欄の値。さわったかどうかの比べ元 */
const base = ref({ start: '', end: '', year: null as number | null });

function inputTimestamp(local: string, source: string | null) {
	if (source && local === hataLocalInputValue(source)) return source;
	const iso = hataIsoFromLocalInput(local);
	return iso && hataLocalInputValue(iso) === local ? iso : null;
}

const changed = computed(() => start.value !== base.value.start || end.value !== base.value.end || year.value !== base.value.year);

/** 3 つそろって正しいときだけ送る中身（年は 2000〜2100 の整数。黙って丸めない） */
const draft = computed(() => {
	const startsAt = inputTimestamp(start.value, original.value.startsAt);
	const endsAt = inputTimestamp(end.value, original.value.endsAt);
	const y = year.value;
	if (!startsAt || !endsAt || y == null || !Number.isInteger(y) || y < YEAR_MIN || y > YEAR_MAX) return null;
	return { startsAt, endsAt, year: y };
});

type State = { startsAt: string | null; endsAt: string | null; year: number | null };

function apply(state: State) {
	original.value = { startsAt: state.startsAt, endsAt: state.endsAt };
	start.value = hataLocalInputValue(state.startsAt);
	end.value = hataLocalInputValue(state.endsAt);
	// 設定が無いときの年は、今の Asia/Tokyo の年
	year.value = state.year ?? hataskRecapZoned(new Date().toISOString()).year;
	base.value = { start: start.value, end: end.value, year: year.value };
}

async function load() {
	pending.value = 'load';
	error.value = '';
	try {
		apply(await misskeyApi('admin/hatask/recap/show', {}));
	} catch {
		error.value = copy.loadFailed;
	} finally {
		pending.value = null;
	}
}

async function send(body: State) {
	if (busy.value) return;
	pending.value = 'save';
	error.value = '';
	saved.value = false;
	try {
		await misskeyApi('admin/hatask/recap/update', body);
		apply(body);
		saved.value = true;
	} catch (cause) {
		error.value = cause && typeof cause === 'object' && 'id' in cause && cause.id === INVALID_SETTINGS_ID ? copy.invalid : i18n.ts.somethingHappened;
	} finally {
		pending.value = null;
	}
}

function save() {
	if (draft.value) void send(draft.value);
}

function clear() {
	void send({ startsAt: null, endsAt: null, year: null });
}

onMounted(load);
</script>

<style lang="scss" module>
.title, .caption { margin: 0; }
.caption { font-size: .9em; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
