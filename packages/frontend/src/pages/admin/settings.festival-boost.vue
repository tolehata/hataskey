<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<section class="_gaps_s" :aria-busy="pending !== null">
	<h3 :class="$style.title">{{ copy.title }}</h3>
	<p :class="$style.caption">{{ copy.description }}</p>
	<div v-if="festival" class="_gaps_s">
		<div data-progress>{{ format.progress({ total: numberFormat.format(festival.total), goal: numberFormat.format(festival.goal) }) }}</div>
		<div>{{ format.seasonPeriod({ start: displayDate(festival.startsAt), end: displayDate(festival.endsAt) }) }}</div>
		<div>{{ festival.boost ? format.schedule({ multiplier: festival.boost.multiplier, start: displayDate(festival.boost.startsAt), end: displayDate(festival.boost.endsAt) }) : copy.unset }}</div>
		<div v-if="closed" role="status">{{ copy.closed }}</div>
		<template v-else>
			<MkInput v-model="multiplier" type="number" required :min="2" :max="100000" :step="1" :disabled="busy" data-field="multiplier">
				<template #label>{{ copy.multiplier }}</template>
			</MkInput>
			<MkInput v-model="start" type="datetime-local" required :disabled="busy" data-field="start">
				<template #label>{{ copy.start }}</template>
			</MkInput>
			<MkButton small :disabled="busy" data-action="now" @click="startNow">{{ copy.now }}</MkButton>
			<MkInput v-model="end" type="datetime-local" required :disabled="busy" data-field="end">
				<template #label>{{ copy.end }}</template>
			</MkInput>
			<div v-if="changed && validationError" role="status">{{ validationError }}</div>
			<div :class="$style.actions">
				<MkButton primary :disabled="busy || !draft || !changed" data-action="save" @click="save(false)">{{ i18n.ts.save }}</MkButton>
				<MkButton v-if="festival.boost" :disabled="busy" data-action="clear" @click="save(true)">{{ copy.clear }}</MkButton>
			</div>
		</template>
	</div>
	<div v-if="pending === 'load'" role="status">{{ i18n.ts.loading }}</div>
	<div v-if="error" role="alert">{{ error }}</div>
	<div v-else-if="saved && !changed" role="status">{{ i18n.ts.saved }}</div>
	<MkButton v-if="festival || error" small :disabled="busy" data-action="reload" @click="load">{{ i18n.ts.reload }}</MkButton>
</section>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { useInterval } from '@@/js/use-interval.js';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import { i18n } from '@/i18n.js';
import { dateTimeFormat, numberFormat } from '@/utility/intl-const.js';
import { hataIsoFromLocalInput, hataLocalInputValue } from '@/utility/hata-carousel.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const copy = i18n.ts._serverSettings._hataskFestivalBoost;
const format = i18n.tsx._serverSettings._hataskFestivalBoost;
const fetchFestival = () => misskeyApi('admin/hatask/flowers/festival/show', {});
type Festival = Awaited<ReturnType<typeof fetchFestival>>;
const festival = ref<Festival | null>(null);
const pending = ref<'load' | 'save' | null>(null);
const busy = computed(() => pending.value !== null);
const error = ref('');
const saved = ref(false);
const stale = ref(false);
const now = ref(Date.now());
const multiplier = ref(2);
const start = ref('');
const end = ref('');
const closed = computed(() => stale.value || (festival.value != null && (festival.value.bloomedAt != null || now.value >= Date.parse(festival.value.endsAt))));

function displayDate(iso: string) {
	return dateTimeFormat.format(new Date(iso));
}

// Preserve seconds and the saved offset when a minute-resolution field was left alone.
function inputTimestamp(local: string, original?: string) {
	if (original && local === hataLocalInputValue(original)) return original;
	const iso = hataIsoFromLocalInput(local);
	return iso && hataLocalInputValue(iso) === local ? iso : null;
}

const selectedStart = computed(() => inputTimestamp(start.value, festival.value?.boost?.startsAt));
const selectedEnd = computed(() => inputTimestamp(end.value, festival.value?.boost?.endsAt));
const validationError = computed(() => {
	if (!Number.isInteger(multiplier.value) || multiplier.value < 2 || multiplier.value > 100000) return copy.invalidMultiplier;
	if (!festival.value || !start.value || !end.value) return '';
	const from = Date.parse(selectedStart.value ?? '');
	const until = Date.parse(selectedEnd.value ?? '');
	return from >= Date.parse(festival.value.startsAt) && until <= Date.parse(festival.value.endsAt) && from < until && until > now.value ? '' : copy.invalidPeriod;
});
const draft = computed(() => {
	if (validationError.value || !selectedStart.value || !selectedEnd.value) return null;
	return { multiplier: multiplier.value, startsAt: selectedStart.value, endsAt: selectedEnd.value };
});
const changed = computed(() => {
	const boost = festival.value?.boost;
	return multiplier.value !== (boost?.multiplier ?? 2)
		|| start.value !== hataLocalInputValue(boost?.startsAt ?? null)
		|| end.value !== hataLocalInputValue(boost?.endsAt ?? null);
});

function apply(state: Festival, preserveInputs = false) {
	festival.value = state;
	now.value = Date.now();
	stale.value = false;
	if (preserveInputs) return;
	multiplier.value = state.boost?.multiplier ?? 2;
	start.value = hataLocalInputValue(state.boost?.startsAt ?? null);
	end.value = hataLocalInputValue(state.boost?.endsAt ?? null);
}

function startNow() {
	start.value = hataLocalInputValue(new Date().toISOString());
}

async function load() {
	if (busy.value) return;
	pending.value = 'load';
	error.value = '';
	saved.value = false;
	try {
		const state = await fetchFestival();
		// Refreshing the same season keeps an unsaved edit. A new season gets its own draft.
		apply(state, festival.value?.id === state.id && changed.value);
	} catch {
		error.value = copy.loadFailed;
	} finally {
		pending.value = null;
	}
}

async function save(clear: boolean) {
	now.value = Date.now();
	if (busy.value || !festival.value || closed.value) return;
	const boost = clear ? null : draft.value;
	if (clear ? !festival.value.boost : !boost || !changed.value) return;
	pending.value = 'save';
	error.value = '';
	saved.value = false;
	try {
		apply(await misskeyApi('admin/hatask/flowers/festival/update-boost', { festivalId: festival.value.id, boost }));
		saved.value = true;
	} catch (cause) {
		if (cause && typeof cause === 'object' && 'code' in cause && cause.code === 'HATASK_FLOWER_FESTIVAL_CLOSED') stale.value = true;
		else error.value = copy.saveFailed;
	} finally {
		pending.value = null;
	}
}

onMounted(load);
useInterval(() => { now.value = Date.now(); }, 1000, { immediate: false, afterMounted: true });
</script>

<style lang="scss" module>
.title, .caption { margin: 0; }
.caption { font-size: .9em; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
