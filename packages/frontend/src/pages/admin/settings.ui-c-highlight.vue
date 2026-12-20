<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkFolder :defaultOpen="defaultOpen" :canPage="!defaultOpen">
	<template #icon><i class="ti ti-sparkles"></i></template>
	<template #label>{{ copy.highlightTitle }}</template>
	<template v-if="form.modified.value" #footer>
		<MkFormFooter :form="form" :canSaving="valid && !saving"/>
	</template>
	<div class="_gaps">
		<MkSelect v-model="state.target" :items="items" :disabled="saving">
			<template #label>{{ copy.highlightTarget }}</template>
			<template #caption>{{ copy.highlightHint }}<template v-if="state.target === 'hatask.recap'"> {{ copy.highlightRecap }}</template></template>
		</MkSelect>
		<template v-if="selected">
			<FormSplit>
				<MkInput v-model="state.start" type="datetime-local" required :disabled="saving">
					<template #label>{{ i18n.ts._event.startDateTime }}</template>
				</MkInput>
				<MkInput v-model="state.end" type="datetime-local" required :disabled="saving">
					<template #label>{{ i18n.ts._event.endDateTime }}</template>
					<template #caption>
						<span v-if="state.start && state.end && !period" :class="$style.over" role="alert">{{ copy.highlightInvalidPeriod }}</span>
						<template v-else>{{ copy.highlightLocalTime }}</template>
					</template>
				</MkInput>
			</FormSplit>
			<MkTextarea v-model="state.text" :placeholder="fallback" :disabled="saving">
				<template #label>{{ copy.highlightText }}</template>
				<template #caption><span :class="length > 180 && $style.over">{{ length }} / 180</span></template>
			</MkTextarea>
			<div class="_gaps_s">
				<span :class="$style.label">{{ i18n.ts.preview }}</span>
				<FeatureCallout preview :title="selected.title" :icon="selected.icon" :text="state.text.trim() || fallback"/>
			</div>
		</template>
	</div>
</MkFolder>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import MkFolder from '@/components/MkFolder.vue';
import MkFormFooter from '@/components/MkFormFooter.vue';
import MkInput from '@/components/MkInput.vue';
import MkSelect from '@/components/MkSelect.vue';
import type { MkSelectItem } from '@/components/MkSelect.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import FormSplit from '@/components/form/split.vue';
import { useForm } from '@/composables/use-form.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import FeatureCallout from '@/ui/chat/FeatureCallout.vue';
import { featureOption, highlightDefault } from '@/ui/chat/highlight-targets.js';
import type { HighlightConfig } from '@/ui/chat/highlight-targets.js';
import { configuredHighlight } from '@/ui/chat/highlight.js';
import { hataIsoFromLocalInput, hataLocalInputValue } from '@/utility/hata-carousel.js';

type Target = HighlightConfig['target'];
const props = defineProps<{ initial: HighlightConfig; targets: Target[]; defaultOpen?: boolean }>();
const emit = defineEmits<{ 'update:dirty': [dirty: boolean] }>();
const copy = i18n.ts._hata._uiC;
const saving = ref(false);
const form = useForm({
	target: props.initial.target,
	text: props.initial.text,
	start: hataLocalInputValue(props.initial.startsAt ?? null),
	end: hataLocalInputValue(props.initial.endsAt ?? null),
}, async value => {
	if (saving.value || !valid.value) return;
	saving.value = true;
	try {
		const config: HighlightConfig = value.target === 'off'
			? { target: 'off', text: '' }
			: { target: value.target, text: value.text.trim(), ...period.value };
		await os.apiWithDialog('admin/update-meta', { uiCHighlight: config });
		configuredHighlight.value = config;
	} finally {
		saving.value = false;
	}
});
const state = form.state;
watch(form.modified, value => emit('update:dirty', value));
const length = computed(() => Array.from(state.text).length);

function timestamp(input: string, original?: string) {
	if (original && hataLocalInputValue(original) === input) return original;
	const iso = hataIsoFromLocalInput(input);
	return iso && hataLocalInputValue(iso) === input ? iso : null;
}

const period = computed(() => {
	const startsAt = timestamp(state.start, props.initial.startsAt);
	const endsAt = timestamp(state.end, props.initial.endsAt);
	return startsAt && endsAt && Date.parse(startsAt) < Date.parse(endsAt) ? { startsAt, endsAt } : null;
});
const selected = computed(() => state.target === 'off' ? undefined : featureOption(state.target));
const valid = computed(() => state.target === 'off' || (!!selected.value && length.value <= 180 && period.value != null));
const fallback = computed(() => selected.value ? highlightDefault(state.target, selected.value.title) : '');

const items: MkSelectItem<Target>[] = [{ value: 'off', label: copy.highlightOff }];
const groups = new Map<string, { value: Target; label: string }[]>();
for (const value of props.targets) {
	if (value === 'off') continue;
	const info = featureOption(value);
	if (!info) continue;
	const group = info.group ?? 'hataskey';
	if (!groups.has(group)) groups.set(group, []);
	groups.get(group)!.push({ value, label: info.title });
}
for (const [key, label] of Object.entries({ hataskey: 'Hataskey', hatask: 'Hatask', hatady: 'Hatady', hatafeed: 'HataFeed' })) {
	const options = groups.get(key);
	if (options?.length) items.push({ type: 'group', label, items: options });
}
</script>

<style module lang="scss">
.over { color: var(--MI_THEME-error); }
.label { font-size: .9em; }
</style>
