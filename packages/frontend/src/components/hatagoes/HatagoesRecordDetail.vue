<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<MkWindow ref="window" :initialWidth="540" :initialHeight="600" canResize @closed="emit('closed')">
	<template #header>{{ title }}</template>
	<article :class="$style.body">
		<h2><HataskFlowerImage v-if="kind === 'flower'" :flower="flowerImage"/><template v-else>{{ text('emoji') }}</template> {{ title }}</h2>
		<p v-if="kind === 'flower' && owner">{{ owner }}</p>
		<img v-if="photoUrl" :src="photoUrl" :alt="title" :class="$style.photo">
		<dl><template v-for="field in fields" :key="field.label"><dt>{{ field.label }}</dt><dd>{{ field.value }}</dd></template></dl>
		<template v-if="kind === 'event' && responses.length">
			<h3>{{ detailCopy.rsvp }}</h3><ul><li v-for="(response, index) in responses" :key="index">@{{ response.username }} · {{ statusLabel(response.status) }}</li></ul>
		</template>
		<div :class="$style.actions">
			<button v-if="kind === 'cookingRecord' && text('recipeId')" type="button" @click="emit('related', 'recipe', text('recipeId'))">{{ detailCopy.openRecipe }}</button>
			<button v-if="kind === 'cookingRecord' && text('hatadyLogId')" type="button" @click="emit('related', 'log', text('hatadyLogId'))">{{ detailCopy.openHatadyRecord }}</button>
			<button type="button" @click="window?.close()">{{ i18n.ts.close }}</button>
		</div>
	</article>
</MkWindow>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import MkWindow from '@/components/MkWindow.vue';
import HataskFlowerImage from '@/components/hatask/HataskFlowerImage.vue';
import { i18n } from '@/i18n.js';
const detailCopy = i18n.ts._hata._hatask._recordDetail;
const detailCopyX = i18n.tsx._hata._hatask._recordDetail;

const props = defineProps<{ kind: 'event' | 'flower' | 'cookingRecord'; item: Record<string, unknown> }>();
const emit = defineEmits<{ closed: []; related: [kind: 'recipe' | 'log', id: string] }>();
const window = useTemplateRef('window');

function text(key: string): string { const value = props.item[key]; return typeof value === 'string' || typeof value === 'number' ? String(value) : ''; }

const title = computed(() => text(props.kind === 'flower' ? 'name' : 'title'));
const flowerImage = computed(() => ({ speciesId: text('speciesId') || undefined, name: text('speciesId') === 'legacy' ? text('speciesName') || title.value : title.value, emoji: text('emoji') }));
const owner = computed(() => {
	const user = props.item.user as { name?: string; username?: string } | undefined;
	return user?.name || (user?.username ? `@${user.username}` : '');
});
const photoUrl = computed(() => {
	const photo = props.item.photo as { url?: string | null; thumbnailUrl?: string | null } | undefined;
	return photo?.url || photo?.thumbnailUrl || '';
});
const responses = computed(() => Array.isArray(props.item.rsvpResponses) ? props.item.rsvpResponses as { username: string; status: string }[] : []);

function statusLabel(status: string): string { return ({ yes: detailCopy.going, no: detailCopy.notGoing, maybe: detailCopy.maybe, going: detailCopy.going, declined: detailCopy.notGoing } as Record<string, string>)[status] ?? status; }

const fields = computed(() => {
	const rows: { label: string; value: string }[] = [];
	const add = (label: string, value: unknown) => { if (value !== null && value !== undefined && value !== '') rows.push({ label, value: String(value) }); };
	const date = (key: string) => { const value = text(key); const parsed = new Date(value); return value && Number.isFinite(parsed.getTime()) ? parsed.toLocaleString() : value; };
	if (props.kind === 'flower') {
		add(detailCopy.flowerMeaning, text('hanakotoba')); add(detailCopy.harvested, date('harvestedAt'));
	} else if (props.kind === 'event') {
		add(detailCopy.date, [text('date'), text('dateEnd')].filter(Boolean).join(' ～ '));
		add(detailCopy.time, props.item.allDay ? detailCopy.allDay : [text('timeStart'), text('timeEnd')].filter(Boolean).join(' ～ '));
		add(detailCopy.created, text('username') ? `@${text('username')}` : '');
		add(detailCopy.rsvp, props.item.rsvp ? props.item.rsvpClosed ? detailCopy.closed : detailCopy.rsvpOpen : detailCopy.none);
	} else {
		add(detailCopy.cookedAt, date('cookedAt')); add(detailCopy.meal, ({ breakfast: detailCopy.breakfast, lunch: detailCopy.lunch, dinner: detailCopy.dinner, snack: detailCopy.snack } as Record<string, string>)[text('mealSlot')] ?? text('mealSlot'));
		add(detailCopy.cookingTime, props.item.durationSeconds == null ? '' : detailCopyX.minutes({ p: Number(props.item.durationSeconds) / 60 }));
		add(detailCopy.servings, props.item.servings); add(detailCopy.cost, props.item.cost); add(detailCopy.notes, text('memo')); add(detailCopy.recordedAt, date('createdAt'));
	}
	add(detailCopy.visibility, ({ public: detailCopy.public, followers: detailCopy.followers, specified: detailCopy.selectedPeople, private: detailCopy.onlyMe } as Record<string, string>)[text('visibility')] ?? text('visibility'));
	return rows;
});
</script>

<style module>
.body { padding: 24px; overflow-wrap: anywhere; }
.body h2 { margin-top: 0; }
.body dl { display: grid; gap: 8px 20px; grid-template-columns: auto 1fr; }
.body dd { margin: 0; white-space: pre-wrap; }
.photo { display: block; max-width: 100%; max-height: 320px; object-fit: contain; }
.actions { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 24px; }
.actions button { padding: 8px 12px; border-radius: 8px; background: var(--MI_THEME-buttonBg); }
</style>
