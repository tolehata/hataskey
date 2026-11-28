<!--
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-28 利用者の指示): 花まつりの開催期間（開始・終了）と目標のしずくの数を変える。
期間が終わったあとでも、終了日時を先に延ばせば、進み具合はそのままで続けられる。
いまの祭りの直前に、満開にならないまま終わった祭りがあるときは、そちらを選んで続けられる（延ばしているあいだは、その祭りが優先される）。
満開になった祭りは変えられない（限定の種を配り終えている）。
-->
<template>
<section class="_gaps_s" :aria-busy="pending !== null">
	<h3 :class="$style.title">{{ copy.title }}</h3>
	<p :class="$style.caption">{{ copy.description }}</p>
	<div v-if="festival && target" class="_gaps_s">
		<div data-current>{{ format.current({ start: displayDate(festival.startsAt), end: displayDate(festival.endsAt), total: numberFormat.format(festival.total), goal: numberFormat.format(festival.goal) }) }}</div>
		<template v-if="festival.resumable && !resuming">
			<div data-resumable>{{ format.resumable({ start: displayDate(festival.resumable.startsAt), end: displayDate(festival.resumable.endsAt), total: numberFormat.format(festival.resumable.total), goal: numberFormat.format(festival.resumable.goal) }) }}</div>
			<MkButton small :disabled="busy" data-action="resume" @click="editResumable(true)">{{ copy.resume }}</MkButton>
		</template>
		<template v-if="resuming">
			<div role="status" data-resuming>{{ copy.resuming }}</div>
			<MkButton small :disabled="busy" data-action="current" @click="editResumable(false)">{{ copy.backToCurrent }}</MkButton>
		</template>
		<div v-if="target.bloomedAt != null" role="status" data-bloomed>{{ copy.bloomed }}</div>
		<template v-else>
			<div v-if="ended" role="status" data-ended>{{ copy.ended }}</div>
			<MkInput v-model="start" type="datetime-local" required :disabled="busy" data-field="festivalStart">
				<template #label>{{ copy.start }}</template>
			</MkInput>
			<MkInput v-model="end" type="datetime-local" required :disabled="busy" data-field="festivalEnd">
				<template #label>{{ copy.end }}</template>
			</MkInput>
			<MkInput v-model="goal" type="number" required :min="target.total + 1" :max="GOAL_MAX" :step="1" :disabled="busy" data-field="festivalGoal">
				<template #label>{{ format.goal({ min: numberFormat.format(target.total + 1) }) }}</template>
			</MkInput>
			<div v-if="changed && validationError" role="status" data-invalid>{{ validationError }}</div>
			<div :class="$style.actions">
				<MkButton primary :disabled="busy || !draft || !changed" data-action="saveSchedule" @click="save">{{ i18n.ts.save }}</MkButton>
			</div>
		</template>
	</div>
	<div v-if="pending === 'load'" role="status">{{ i18n.ts.loading }}</div>
	<div v-if="error" role="alert">{{ error }}</div>
	<div v-else-if="saved && !changed" role="status" data-saved>{{ i18n.ts.saved }}</div>
	<MkButton v-if="festival || error" small :disabled="busy" data-action="reloadSchedule" @click="load">{{ i18n.ts.reload }}</MkButton>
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

const emit = defineEmits<{
	/** 保存した（ブーストの欄は、新しい開催期間で読み直す） */
	changed: [];
}>();

const GOAL_MAX = 100000;
const copy = i18n.ts._serverSettings._hataskFestivalSchedule;
const format = i18n.tsx._serverSettings._hataskFestivalSchedule;
const fetchFestival = () => misskeyApi('admin/hatask/flowers/festival/show', {});
type Festival = Awaited<ReturnType<typeof fetchFestival>>;

const festival = ref<Festival | null>(null);
/** 直前に終わった祭りのほうを編集しているか */
const resuming = ref(false);
const target = computed(() => festival.value == null ? null : resuming.value && festival.value.resumable ? festival.value.resumable : festival.value);
const pending = ref<'load' | 'save' | null>(null);
const busy = computed(() => pending.value !== null);
const error = ref('');
const saved = ref(false);
const now = ref(Date.now());
const start = ref('');
const end = ref('');
const goal = ref(0);
const ended = computed(() => target.value != null && now.value >= Date.parse(target.value.endsAt));

function displayDate(iso: string) {
	return dateTimeFormat.format(new Date(iso));
}

// 分までの入力欄をさわっていないときは、保存済みの秒と時差をそのまま送る
function inputTimestamp(local: string, original?: string) {
	if (original && local === hataLocalInputValue(original)) return original;
	const iso = hataIsoFromLocalInput(local);
	return iso && hataLocalInputValue(iso) === local ? iso : null;
}

const selectedStart = computed(() => inputTimestamp(start.value, target.value?.startsAt));
const selectedEnd = computed(() => inputTimestamp(end.value, target.value?.endsAt));
const validationError = computed(() => {
	if (!target.value) return '';
	if (!Number.isInteger(goal.value) || goal.value <= target.value.total || goal.value > GOAL_MAX) return copy.invalidGoal;
	const from = Date.parse(selectedStart.value ?? '');
	const until = Date.parse(selectedEnd.value ?? '');
	return from < until ? '' : copy.invalidPeriod;
});
const draft = computed(() => {
	if (!target.value || validationError.value || !selectedStart.value || !selectedEnd.value) return null;
	return { festivalId: target.value.id, startsAt: selectedStart.value, endsAt: selectedEnd.value, goal: goal.value };
});
const changed = computed(() => target.value != null && (
	goal.value !== target.value.goal
	|| start.value !== hataLocalInputValue(target.value.startsAt)
	|| end.value !== hataLocalInputValue(target.value.endsAt)
));

function fill() {
	start.value = hataLocalInputValue(target.value?.startsAt ?? null);
	end.value = hataLocalInputValue(target.value?.endsAt ?? null);
	goal.value = target.value?.goal ?? 0;
}

function apply(state: Festival, preserveInputs = false) {
	const sameTarget = target.value?.id;
	festival.value = state;
	now.value = Date.now();
	// 続けていた祭りが「いまの祭り」に戻った・無くなったときは、いまの祭りの編集へ
	if (resuming.value && state.resumable?.id !== sameTarget) resuming.value = false;
	if (preserveInputs && target.value?.id === sameTarget) return;
	fill();
}

function editResumable(value: boolean) {
	if (busy.value) return;
	resuming.value = value;
	saved.value = false;
	error.value = '';
	fill();
}

async function load() {
	if (busy.value) return;
	pending.value = 'load';
	error.value = '';
	saved.value = false;
	try {
		// 読み直しでは、保存していない入力を残す
		apply(await fetchFestival(), changed.value);
	} catch {
		error.value = copy.loadFailed;
	} finally {
		pending.value = null;
	}
}

async function save() {
	const body = draft.value;
	if (busy.value || !body || !changed.value) return;
	pending.value = 'save';
	error.value = '';
	saved.value = false;
	try {
		apply(await misskeyApi('admin/hatask/flowers/festival/update', body));
		saved.value = true;
		emit('changed');
	} catch (cause) {
		error.value = cause && typeof cause === 'object' && 'code' in cause && cause.code === 'HATASK_FLOWER_FESTIVAL_CLOSED' ? copy.closed : copy.saveFailed;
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
