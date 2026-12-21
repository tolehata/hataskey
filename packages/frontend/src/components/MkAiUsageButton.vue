<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<button ref="anchor" type="button" class="_button" :class="[$style.trigger, { [$style.on]: active }]" :title="t.title" :aria-label="t.title" aria-haspopup="dialog" :aria-expanded="open" @click="open = true">⟨AI⟩</button>
<Teleport to="body">
	<MkModal v-if="open" ref="modal" v-slot="{ maxHeight, type }" :anchorElement="anchor" :anchor="{ x: 'center', y: 'auto' }" :transparentBg="true" :disableBgBlur="true" motionPreset="postform" zPriority="high" @click="modal?.close()" @esc="modal?.close()" @closed="open = false">
		<div class="_popup _gaps_s" :class="$style.panel" :style="{ maxHeight: maxHeight == null ? undefined : `min(75dvh, ${maxHeight}px)`, marginInline: type === 'drawer' ? 'auto' : undefined }" role="dialog" :aria-label="t.title">
			<header :class="$style.row"><strong>{{ t.title }}</strong><button type="button" class="_button" :class="$style.done" @click="modal?.close()">{{ i18n.ts.done }}</button></header>
			<div v-for="row in rows" :key="row.id" :class="$style.row">
				<span>{{ row.label }}</span>
				<div :class="$style.choices" role="group" :aria-label="row.label">
					<button v-for="s in scopes" :key="s" type="button" class="_button" :aria-pressed="s === row.scope" @click="choose(row.id, s)">{{ t[s] }}</button>
				</div>
			</div>
			<template v-if="active">
				<MkSwitch :modelValue="usage?.append !== false" @update:modelValue="setAppend"><template #label>{{ t.append }}</template></MkSwitch>
				<template v-if="active.text && (!localOnly || active.append)">
					<div>{{ t.position }}</div>
					<div :class="$style.choices" role="group" :aria-label="t.position">
						<button v-for="p in positions" :key="p" type="button" class="_button" :aria-pressed="p === position" @click="setPosition(p)">{{ t[p] }}</button>
					</div>
				</template>
				<small v-if="!localOnly">{{ t.required }}</small>
			</template>
		</div>
	</MkModal>
</Teleport>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue';
import type * as Misskey from 'cherrypick-js';
import { i18n } from '@/i18n.js';
import MkSwitch from '@/components/MkSwitch.vue';
import MkModal from '@/components/MkModal.vue';
import type { AiAttachment } from './ai-usage.js';
import { aiOffset, activeAiUsage } from './ai-usage.js';

const props = defineProps<{
	files: AiAttachment[];
	text: string;
	localOnly: boolean;
	field: HTMLTextAreaElement | null;
}>();
const usage = defineModel<Misskey.note.AiUsage | null>({ required: true });
const t = i18n.ts._aiUsage;
const anchor = useTemplateRef<HTMLButtonElement>('anchor');
const modal = useTemplateRef<InstanceType<typeof MkModal>>('modal');
const open = ref(false);
// UI V ではプレビューが伸びると、下端に固定された投稿欄のボタンも移動する。
watch(open, (shown, _, onCleanup) => {
	if (!shown || !anchor.value) return;
	const align = () => modal.value?.align();
	const observer = new ResizeObserver(align);
	observer.observe(anchor.value);
	const form = anchor.value.closest('[data-htk-weather-postform]');
	if (form) observer.observe(form);
	window.addEventListener('resize', align);
	window.addEventListener('scroll', align, true);
	onCleanup(() => {
		observer.disconnect();
		window.removeEventListener('resize', align);
		window.removeEventListener('scroll', align, true);
	});
}, { flush: 'post' });

const scopes = ['none', 'partial', 'full'] as const;
const positions = ['start', 'end', 'cursor'] as const;
const active = computed(() => activeAiUsage(usage.value, props.text, props.files));
const position = computed(() => usage.value?.offset == null ? 'end' : usage.value.offset === 0 ? 'start' : 'cursor');
const rows = computed(() => [
	{ id: '', label: t.body, scope: usage.value?.text ?? 'none' },
	...props.files.flatMap((file, index) => file.type.startsWith('image/') ? [{
		id: file.id,
		label: i18n.tsx._aiUsage.image({ number: index + 1 }),
		scope: usage.value?.images?.find(i => i.fileId === file.id)?.scope ?? 'none',
	}] : []),
]);

function choose(id: string, scope: typeof scopes[number]) {
	const next = { ...usage.value };
	if (id) {
		next.images = next.images?.filter(image => image.fileId !== id) ?? [];
		if (scope !== 'none') next.images.push({ fileId: id, scope });
	} else {
		next.text = scope === 'none' ? undefined : scope;
		if (!next.text) delete next.offset;
	}
	usage.value = next.text || next.images?.length ? next : null;
}

function setAppend(append: boolean) {
	usage.value = { ...usage.value, append };
}

function setPosition(choice: typeof positions[number]) {
	const offset = choice === 'end' ? undefined : choice === 'start' ? 0 : aiOffset(props.text, props.field?.selectionStart ?? props.text.length);
	usage.value = { ...usage.value, offset };
}
</script>

<style module lang="scss">
.trigger {
	padding: 6px 4px;
	border-radius: 12px;
	font: bold 0.95em/1.4 sans-serif;
	white-space: nowrap;
}
.on, .trigger:hover { color: var(--MI_THEME-accent); background: var(--MI_THEME-accentedBg); }
.panel {
	box-sizing: border-box;
	width: min(370px, 95vw);
	max-height: 75dvh;
	overflow: auto;
	padding: 16px;
	font-size: .9em;
	border-radius: var(--MI-radius);
}
.row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.done { padding: 6px; color: var(--MI_THEME-accent); }
.choices {
	display: flex;
	padding: 3px;
	border-radius: 24px;
	background: var(--MI_THEME-buttonBg);
	.row & { width: 72%; }
	> button {
		flex: 1;
		min-height: 34px;
		font-size: .9em;
		border-radius: 22px;
		&[aria-pressed=true] { background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); }
	}
}
</style>
