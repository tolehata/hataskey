<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 旗鯖fork: HataSideStudio の使い方。見本は、いま開いている画面そのものを縮めた写し -->
<template>
<div class="hst-dim">
	<section ref="panel" class="hst-guide" role="dialog" aria-modal="true" :aria-label="copy.guideTitle" tabindex="-1">
		<header><i class="ti ti-help"></i><h2>{{ copy.guideTitle }}</h2><button type="button" class="_button hst-icon" :aria-label="copy.close" :title="copy.close" @click="emit('done', true)"><i class="ti ti-x"></i></button></header>
		<div class="hst-steps" role="img" :aria-label="`${index + 1} / ${steps.length}`"><span v-for="(_, at) in steps" :key="at" :data-on="at === index || undefined">{{ at + 1 }}</span></div>
		<div class="hst-guidebody">
			<div ref="sample" class="hst-sample" aria-hidden="true"></div>
			<div class="hst-guidetext" aria-live="polite"><small><i :class="step.icon"></i>{{ step.label }}</small><h3>{{ step.title }}</h3><p>{{ step.body }}</p></div>
		</div>
		<footer>
			<button v-if="index === 0" type="button" class="_button hst-button" @click="emit('done', true)">{{ copy.guideLater }}</button>
			<button v-else type="button" class="_button hst-button" @click="index--">{{ copy.back }}</button>
			<button type="button" class="_button hst-button" data-primary="true" @click="next">{{ index === steps.length - 1 ? copy.start : copy.next }}<i class="ti ti-arrow-right"></i></button>
		</footer>
	</section>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { i18n } from '@/i18n.js';

const props = defineProps<{ screen: HTMLElement | null; phone: boolean }>();
const emit = defineEmits<{ done: [skipped: boolean] }>();
const copy = i18n.ts._hata._hataSideStudio._main;
const panel = ref<HTMLElement | null>(null);
const sample = ref<HTMLElement | null>(null);
const index = ref(0);
const opener = window.document.activeElement as HTMLElement | null;

const steps = [
	{ icon: 'ti ti-sparkles', label: copy.guideWelcome, title: copy.tutorialWelcomeTitle, body: copy.tutorialWelcomeBody, part: null },
	{ icon: 'ti ti-plus', label: copy.add, title: copy.tutorialCreateTitle, body: copy.tutorialCreateBody, part: props.phone ? 'nav' : 'add' },
	{ icon: 'ti ti-hand-move', label: copy.guideMove, title: copy.tutorialArrangeTitle, body: props.phone ? copy.tutorialArrangeTouchBody : copy.tutorialArrangeBody, part: props.phone ? null : 'preview' },
	{ icon: 'ti ti-adjustments-horizontal', label: copy.item, title: copy.tutorialCustomizeTitle, body: copy.tutorialCustomizeBody, part: props.phone ? null : 'settings' },
	{ icon: 'ti ti-device-floppy', label: copy.save, title: copy.tutorialSaveTitle, body: copy.tutorialSaveBody, part: props.phone ? 'nav' : 'actions' },
];
const step = computed(() => steps[index.value]);

function next() {
	if (index.value < steps.length - 1) index.value++;
	else emit('done', false);
}

/** 画面の写しを枠に収める。part があれば、そこを大きく写す */
function draw() {
	const frame = sample.value;
	const screen = props.screen;
	if (!frame || !screen) return;
	const width = screen.offsetWidth;
	const height = screen.offsetHeight;
	const { clientWidth, clientHeight } = frame;
	if (!width || !height || !clientWidth || !clientHeight) return;
	const copied = screen.cloneNode(true) as HTMLElement;
	copied.querySelectorAll('iframe, video, audio, [data-studio-float]').forEach(element => element.remove());
	copied.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
	Object.assign(copied.style, { width: '100%', height: '100%' });

	let scale = Math.min(clientWidth / width, clientHeight / height) * .94;
	let x = (clientWidth - width * scale) / 2;
	let y = (clientHeight - height * scale) / 2;
	const part = step.value.part && screen.querySelector<HTMLElement>(`[data-studio-part="${step.value.part}"]`);
	if (part && part.offsetWidth && part.offsetHeight) {
		const rect = part.getBoundingClientRect();
		const outer = screen.getBoundingClientRect();
		scale = Math.min((clientWidth - 48) / rect.width, (clientHeight - 48) / rect.height, 1.15);
		x = (clientWidth - rect.width * scale) / 2 - (rect.left - outer.left) * scale;
		y = (clientHeight - rect.height * scale) / 2 - (rect.top - outer.top) * scale;
		if (width * scale > clientWidth) x = Math.max(clientWidth - width * scale, Math.min(0, x));
		if (height * scale > clientHeight) y = Math.max(clientHeight - height * scale, Math.min(0, y));
	}
	const box = window.document.createElement('div');
	Object.assign(box.style, { width: `${width}px`, height: `${height}px`, transform: `translate(${x}px, ${y}px) scale(${scale})` });
	box.inert = true;
	box.append(copied);
	frame.replaceChildren(box);
}

watch(index, () => void nextTick(draw));
onMounted(() => {
	panel.value?.focus({ preventScroll: true });
	draw();
	window.addEventListener('resize', draw);
});
onBeforeUnmount(() => {
	window.removeEventListener('resize', draw);
	void nextTick(() => { if (opener?.isConnected) opener.focus({ preventScroll: true }); });
});
</script>
