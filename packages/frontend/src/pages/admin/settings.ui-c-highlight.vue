<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkFolder :defaultOpen="defaultOpen">
	<template #icon><i class="ti ti-sparkles"></i></template>
	<template #label>{{ copy.highlightTitle }}</template>
	<template v-if="form.modified.value" #footer>
		<MkFormFooter :form="form" :canSaving="valid && !saving"/>
	</template>
	<div class="_gaps">
		<MkSelect v-model="state.target" :items="items" :disabled="saving">
			<template #label>{{ copy.highlightTarget }}</template>
			<template #caption>{{ state.target === 'hatask.recap' ? copy.highlightRecap : copy.highlightHint }}</template>
		</MkSelect>
		<template v-if="selected">
			<MkTextarea v-model="state.text" :placeholder="fallback" :disabled="saving">
				<template #label>{{ copy.highlightText }}</template>
				<template #caption><span :class="!valid && $style.over">{{ length }} / 180</span></template>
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
import { computed, ref } from 'vue';
import MkFolder from '@/components/MkFolder.vue';
import MkFormFooter from '@/components/MkFormFooter.vue';
import MkSelect from '@/components/MkSelect.vue';
import type { MkSelectItem } from '@/components/MkSelect.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import { useForm } from '@/composables/use-form.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import FeatureCallout from '@/ui/chat/FeatureCallout.vue';
import { featureOption, highlightDefault } from '@/ui/chat/highlight-targets.js';
import type { HighlightConfig } from '@/ui/chat/highlight-targets.js';
import { configuredHighlight } from '@/ui/chat/highlight.js';

type Target = HighlightConfig['target'];
const props = defineProps<{ initial: HighlightConfig; targets: Target[]; defaultOpen?: boolean }>();
const copy = i18n.ts._hata._uiC;
const saving = ref(false);
const form = useForm<HighlightConfig>(props.initial, async value => {
	if (saving.value || !valid.value) return;
	saving.value = true;
	try {
		const config = { target: value.target, text: value.text.trim() };
		await os.apiWithDialog('admin/update-meta', { uiCHighlight: config });
		configuredHighlight.value = config;
	} finally {
		saving.value = false;
	}
});
const state = form.state;
const length = computed(() => Array.from(state.text).length);
const valid = computed(() => length.value <= 180);
const selected = computed(() => state.target === 'off' ? undefined : featureOption(state.target));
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
