<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only

Hataskey UI のナビバーの、新しいノートの帯。件数やアイコンは、ここだけで読む。
ui/simple.vue のテンプレートで読むと、新着が 1 件届くたびに画面の枠全体が描き直される。
-->
<template>
<div data-navbar-new-notes :class="$style.newNotesViewport" :data-motion="motion" :data-active="active" :aria-hidden="!active" :inert="!active">
	<div :class="$style.newNotesContent">
		<button class="_button" :class="$style.newNotesButton" type="button" :disabled="!active" :aria-label="label" @click="emit('show')">
			<span ref="flashEl" :class="$style.newNotesFlash" aria-hidden="true"></span>
			<span ref="contentEl" :class="$style.newNotesVisual"><MkTimelineNewNotesContent :avatars="content?.avatars ?? []" :count="content?.count" :text="content?.text" :author="content?.author" :emojiUrls="content?.emojiUrls" :icon="content?.icon" :motion="motion" :compact="compact" :active="content != null"/></span>
			<span :class="$style.newNotesStatus" role="status" aria-atomic="true">{{ active ? label : '' }}</span>
		</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import type { Ref } from 'vue';
import type { HataskeyTimelineNewNotes } from '@/utility/hataskey-timeline-new-notes.js';
import MkTimelineNewNotesContent from '@/components/MkTimelineNewNotesContent.vue';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	/** 今の知らせと、消えていく動きの間も残す中身。Ref のまま渡す（親のテンプレートで .value を読まない） */
	source: { notice: Readonly<Ref<HataskeyTimelineNewNotes | null>>; content: Readonly<Ref<HataskeyTimelineNewNotes | null>> };
	motion: boolean;
	compact: boolean;
}>();
const emit = defineEmits<{
	(ev: 'show'): void;
}>();

const active = computed(() => props.source.notice.value != null);
const content = computed(() => props.source.content.value);
const label = computed(() => {
	const notice = content.value;
	return notice?.count == null ? notice?.text : i18n.tsx.newNoteRecivedCount({ n: notice.count });
});
const flashEl = ref<HTMLElement | null>(null);
const contentEl = ref<HTMLElement | null>(null);
const animations = new Set<Animation>();
let revision = 0;

function stopAnimations() {
	revision++;
	for (const animation of animations) animation.cancel();
	animations.clear();
}

function animate(el: HTMLElement | null, frames: Keyframe[], options: KeyframeAnimationOptions) {
	if (!el?.animate) return;
	const animation = el.animate(frames, options);
	animations.add(animation);
	void animation.finished.catch(() => {}).then(() => {
		const fill = animation.effect?.getTiming().fill;
		if (animation.playState === 'finished' && (fill === 'forwards' || fill === 'both')) return;
		animation.cancel();
		animations.delete(animation);
	});
}

watch([active, () => props.motion], async ([shown, motion]) => {
	stopAnimations();
	if (!motion) return;
	const current = revision;
	await nextTick();
	if (current !== revision) return;
	if (shown) {
		animate(contentEl.value, [{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }], { duration: 460, easing: 'cubic-bezier(.22,1,.36,1)' });
		animate(flashEl.value, [{ clipPath: 'inset(0 50% 0 50%)', opacity: .55 }, { clipPath: 'inset(0 0% 0 0%)', opacity: .3, offset: .55 }, { clipPath: 'inset(0 0% 0 0%)', opacity: 0 }], { duration: 720, easing: 'cubic-bezier(.22,1,.36,1)' });
	} else {
		animate(contentEl.value, [{ transform: 'translateY(0) scale(1)', opacity: 1, filter: 'blur(0)' }, { transform: 'translateY(-40%) scale(.92)', opacity: 0, filter: 'blur(2px)' }], { duration: 300, easing: 'cubic-bezier(.55,0,.8,.2)', fill: 'forwards' });
	}
});
watch(content, value => { if (value == null) stopAnimations(); });
onUnmounted(stopAnimations);

defineExpose({
	/** 帯の地の色を持つ要素（引っぱって更新する間、同じ色を敷くために読む） */
	surface: () => contentEl.value?.parentElement ?? null,
});
</script>

<style lang="scss" module>
.newNotesViewport {
	order: 2;
	display: grid;
	grid-template-rows: 0fr;
	width: 100%;
	min-width: 0;
	opacity: 0;
	transition: grid-template-rows .35s cubic-bezier(.22,1,.36,1), opacity .2s ease;
}
.newNotesViewport[data-active='true'] { grid-template-rows: 1fr; opacity: 1; }
.newNotesContent { min-height: 0; overflow: hidden; }
.newNotesButton {
	--hata-new-notes-accent: var(--MI_THEME-accent);
	--hata-new-notes-fg: var(--MI_THEME-fgOnAccent);
	position: relative;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 100%;
	height: 48px;
	box-sizing: border-box;
	padding: 0 20px;
	background: var(--hata-new-notes-accent);
	color: var(--hata-new-notes-fg);
	font: inherit;
	font-size: 15px;
	font-weight: 800;
	line-height: 1.5;
	overflow: hidden;
	transition: background .15s ease;
	&:hover:not(:disabled) { background: color-mix(in srgb, var(--MI_THEME-accent) 90%, var(--MI_THEME-fg)); }
	&:active:not(:disabled) { background: color-mix(in srgb, var(--MI_THEME-accent) 80%, var(--MI_THEME-fg)); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-fgOnAccent); outline-offset: -3px; border-radius: 0; }
}
.newNotesVisual { position: relative; display: inline-flex; min-width: 0; max-width: 100%; }
.newNotesFlash { position: absolute; inset: 0; background: var(--MI_THEME-fgOnAccent); opacity: 0; pointer-events: none; }
.newNotesStatus { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (max-width: 1099px) {
	.newNotesButton { height: 44px; padding: 0 16px; font-size: 14px; }
}
.newNotesViewport[data-motion='false'],
.newNotesViewport[data-motion='false'] .newNotesButton { transition: none; }
@media (prefers-reduced-motion: reduce) {
	.newNotesViewport, .newNotesButton { transition: none; }
}
</style>
