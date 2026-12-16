<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow ref="modal" :width="610" :height="600" @close="close" @esc="close" @click="close" @closed="emit('closed')">
	<template #header>{{ copy.hataboLog }} · @{{ username }}</template>
	<div class="_gaps _scrollContainer" :class="$style.body">
		<MkSelect v-model="reason" :items="[...reasons]" :readonly="busy || loaded">
			<template #label>{{ copy.hataboLogReason }}</template>
			<template #caption>{{ copy.hataboAudit }}</template>
		</MkSelect>
		<article v-for="row in rows" :key="row.id" :class="$style.row">
			<MkTime :time="row.createdAt" mode="detail"/>
			<p>{{ row.message === '[DM]' ? copy.hataboRedacted : row.message }}</p>
			<p>{{ row.answer || copy.hataboUnfinished }}</p>
		</article>
		<MkInfo v-if="loaded && !rows.length">{{ copy.hataboEmpty }}</MkInfo>
		<MkButton v-if="more" primary rounded :disabled="busy || !reason" :class="$style.button" @click="read">{{ loaded ? copy.loadMore : copy.hataboView }}</MkButton>
	</div>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { ref, useTemplateRef } from 'vue';
import type { Endpoints } from 'cherrypick-js';
import MkModalWindow from '@/components/MkModalWindow.vue';
import MkButton from '@/components/MkButton.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkInfo from '@/components/MkInfo.vue';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';

const props = defineProps<{ userId: string; username: string }>();
const emit = defineEmits<{ closed: [] }>();
const copy = i18n.ts._hata._consentManager;
const modal = useTemplateRef('modal');
const reasons = [
	{ value: null, label: i18n.ts.pleaseSelect },
	{ value: 'support', label: copy.hataboSupport },
	{ value: 'abuse', label: copy.hataboAbuse },
	{ value: 'incident', label: copy.hataboIncident },
] as const;
const reason = ref<typeof reasons[number]['value']>(null);
const rows = ref<Endpoints['admin/hata/hatabo-logs']['res']>([]);
const loaded = ref(false);
const busy = ref(false);
const more = ref(true);
const close = () => modal.value?.close();

async function read() {
	if (!reason.value || busy.value) return;
	busy.value = true;
	try {
		const result = await misskeyApi('admin/hata/hatabo-logs', {
			userId: props.userId, reason: reason.value, untilId: rows.value.at(-1)?.id, limit: 30,
		});
		rows.value.push(...result);
		more.value = result.length === 30;
		loaded.value = true;
	} catch (error) {
		const code = (error as { code?: string })?.code;
		if (code === 'HATABO_FORBIDDEN' || code === 'PERMISSION_DENIED' || code === 'ACCESS_DENIED') {
			rows.value = [];
			close();
			void os.alert({ type: 'error', text: i18n.ts.permissionDeniedErrorDescription });
		} else {
			void os.alert({ type: 'error', text: i18n.ts.somethingHappened });
		}
	} finally {
		busy.value = false;
	}
}
</script>

<style lang="scss" module>
.body { box-sizing: border-box; padding: 20px; height: 100%; overflow: auto; }
.row {
	border-top: solid 1px var(--MI_THEME-divider);
	padding-block-start: 14px;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	> p { margin: 6px 0; }
	> p:last-child { color: var(--MI_THEME-fgTransparentWeak); }
}
.button { margin-inline: auto; }
</style>
