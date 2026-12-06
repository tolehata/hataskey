<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: コントロールパネル「HataGoesのカルーセル」。HataGoes 新ホームの「今日の窓」の2枚目以降と、
送り方・あいさつの見た目を管理者が決める。並びはキャンバス「HataGoes ホーム リデザイン」の CarouselAdmin。
色はキャンバスの暗い配色ではなく、コントロールパネルのテーマに合わせる。
-->
<template>
<PageWithHeader>
	<div :class="$style.page">
		<MkLoading v-if="loading"/>
		<div v-else-if="!draft" class="_gaps_m">
			<p role="alert">{{ carouselCopy.loadFailed }}</p>
			<MkButton @click="load">{{ carouselCopy.retry }}</MkButton>
		</div>
		<template v-else>
			<header :class="[$style.header, $style.fade]">
				<h1 :class="$style.h1"><span :class="$style.latin">Carousel</span>{{ carouselCopy.title }}</h1>
				<span :class="$style.saveState" role="status">{{ saving ? carouselCopy.saving : dirty ? carouselCopy.dirty : carouselCopy.saved }}</span>
				<button type="button" :class="[$style.save, $style.press]" :disabled="saving || !dirty" @click="save">{{ carouselCopy.save }}</button>
			</header>

			<div :class="$style.columns">
				<section :aria-label="carouselCopy.listRegion" :class="$style.side">
					<div :class="[$style.card, $style.list, $style.rise]">
						<div :class="$style.listHead">
							<h2 :class="$style.h2">{{ carouselCopy.slides }}<span :class="$style.circ">{{ 1 + draft.slides.length }}</span></h2>
							<button type="button" :class="[$style.ghost, $style.press]" :disabled="draft.slides.length >= HATA_CAROUSEL_MAX_SLIDES" @click="addSlide"><i class="ti ti-plus" aria-hidden="true"></i>{{ carouselCopy.add }}</button>
						</div>
						<div :class="$style.rows">
							<div :class="$style.row" :data-selected="String(selected === 0)">
								<span :class="$style.handle" data-locked="true" aria-hidden="true"><i class="ti ti-lock"></i></span>
								<button type="button" :class="$style.pickRow" :aria-pressed="selected === 0" @click="selected = 0">
									<span :class="$style.thumb" :style="thumbStyle(draft.greeting)" aria-hidden="true"></span>
									<span :class="$style.rowText"><span :class="$style.rowName">{{ carouselCopyX.greetingRow({ p: BG_NAMES[draft.greeting.bg] }) }}</span><span :class="$style.rowMeta">{{ carouselCopy.greetingMeta }}</span></span>
								</button>
								<button type="button" role="switch" aria-checked="true" :aria-label="carouselCopy.greetingAlwaysShown" :class="$style.switch" disabled><span :class="$style.knob"></span></button>
							</div>
							<div
								v-for="(slide, index) in draft.slides"
								:key="slide.id"
								:class="$style.row"
								:data-selected="String(selected === index + 1)"
								:data-off="String(!slide.on)"
								:data-drop="String(dropIndex === index)"
								@dragover.prevent="dropIndex = index"
								@dragleave="dropIndex = dropIndex === index ? null : dropIndex"
								@drop.prevent="onDrop(index)"
							>
								<button
									type="button"
									:class="$style.handle"
									draggable="true"
									:aria-label="carouselCopyX.orderOf({ p: rowName(slide, index) })"
									:title="i18n.ts._hata._admin._carousel.dragToReorder"
									data-reorder-handle
									@dragstart="onDragStart($event, index)"
									@dragend="dragIndex = null; dropIndex = null"
									@keydown.up.prevent="move(index, -1)"
									@keydown.down.prevent="move(index, 1)"
								><i class="ti ti-grip-vertical" aria-hidden="true"></i></button>
								<button type="button" :class="$style.pickRow" :aria-pressed="selected === index + 1" @click="selected = index + 1">
									<span :class="$style.thumb" :style="thumbStyle(slide)" aria-hidden="true"></span>
									<span :class="$style.rowText"><span :class="$style.rowName">{{ rowName(slide, index) }}</span><span :class="$style.rowMeta">{{ KIND_NAMES[slide.kind] }} ・ {{ slide.end ? i18n.tsx._hata._admin._carousel.until({ time: hataCarouselTimeLabel(slide.end) }) : i18n.ts._hata._admin._carousel.always }}</span></span>
								</button>
								<button type="button" role="switch" :aria-checked="slide.on" :aria-label="carouselCopyX.showSlide({ p: rowName(slide, index) })" :class="$style.switch" @click="slide.on = !slide.on"><span :class="$style.knob"></span></button>
							</div>
						</div>
					</div>

					<div :class="[$style.card, $style.globals, $style.rise]" style="animation-delay: 0.08s">
						<h2 :class="$style.h2">{{ carouselCopy.overall }}</h2>
						<div v-for="item in GLOBALS" :key="item.key" :class="$style.globalRow">
							<span>{{ item.label }}</span>
							<button type="button" role="switch" :aria-checked="draft.settings[item.key]" :aria-label="item.label" :class="$style.switch" @click="draft.settings[item.key] = !draft.settings[item.key]"><span :class="$style.knob"></span></button>
						</div>
						<div :class="$style.field">
							<label for="hgc-interval" :class="$style.rangeLabel"><span>{{ carouselCopy.interval }}</span><span :class="$style.latin">{{ draft.settings.interval }}s</span></label>
							<input id="hgc-interval" v-model.number="draft.settings.interval" :class="$style.range" type="range" min="3" max="20" step="1">
						</div>
						<div :class="$style.field">
							<span id="hgc-transition" :class="$style.label">{{ carouselCopy.transition }}</span>
							<div role="group" aria-labelledby="hgc-transition" :class="$style.seg" style="--cols: 2">
								<button v-for="item in TRANSITIONS" :key="item.id" type="button" :aria-pressed="draft.settings.transition === item.id" @click="draft.settings.transition = item.id">{{ item.label }}</button>
							</div>
						</div>
					</div>
				</section>

				<section :aria-label="carouselCopy.editRegion" :class="[$style.card, $style.editor, $style.rise]" style="animation-delay: 0.1s">
					<div :class="$style.editorHead">
						<h2 :class="$style.h2">{{ carouselCopyX.slideN({ p: selected + 1 }) }}</h2>
						<button v-if="current" type="button" :class="[$style.danger, $style.press]" @click="removeSlide">{{ carouselCopy.delete }}</button>
						<span v-else :class="$style.locked"><i class="ti ti-lock" aria-hidden="true"></i>{{ carouselCopy.alwaysFirst }}</span>
					</div>

					<div :class="$style.field">
						<span id="hgc-kind" :class="$style.label">{{ carouselCopy.kind }}</span>
						<div role="group" aria-labelledby="hgc-kind" :class="$style.seg" style="--cols: 4">
							<button type="button" :aria-pressed="!current" :disabled="!!current">{{ carouselCopy.greeting }}</button>
							<button v-for="kind in KINDS" :key="kind" type="button" :aria-pressed="current?.kind === kind" :disabled="!current" @click="current && (current.kind = kind)">{{ KIND_NAMES[kind] }}</button>
						</div>
					</div>

					<template v-if="current">
						<div :class="$style.grid2">
							<div :class="$style.field"><label for="hgc-kicker" :class="$style.label">{{ carouselCopy.kicker }}</label><input id="hgc-kicker" v-model="current.kicker" :class="$style.input" :maxlength="HATA_CAROUSEL_LIMITS.kicker"></div>
							<div :class="$style.field">
								<label for="hgc-audience" :class="$style.label">{{ carouselCopy.audience }}</label>
								<select id="hgc-audience" v-model="current.audience" :class="$style.input"><option v-for="audience in HATA_CAROUSEL_AUDIENCES" :key="audience" :value="audience">{{ HATA_CAROUSEL_AUDIENCE_NAMES[audience] }}</option></select>
							</div>
						</div>
						<!-- 旗鯖fork(2026-11-29 利用者の指示): 見せる人を「選んだ人たちだけ／選んだ人たち以外」にしたときの、人の一覧 -->
						<div v-if="hataCarouselAudienceUsesUsers(current.audience)" :class="$style.field" data-audience-users>
							<span id="hgc-users" :class="$style.label">{{ (current.audience === 'users' ? i18n.tsx._hata._admin._carousel.shownUsersCount : i18n.tsx._hata._admin._carousel.hiddenUsersCount)({ n: current.userIds.length, max: HATA_CAROUSEL_MAX_USERS }) }}</span>
							<ul v-if="current.userIds.length" :class="$style.users" aria-labelledby="hgc-users">
								<li v-for="id in current.userIds" :key="id" :class="$style.user" :data-user="id">
									<span>{{ userLabel(id) }}</span>
									<button type="button" :class="$style.userRemove" :aria-label="carouselCopyX.removeUser({ p: userLabel(id) })" :title="carouselCopy.remove" @click="removeAudienceUser(id)"><i class="ti ti-x" aria-hidden="true"></i></button>
								</li>
							</ul>
							<p v-else :class="$style.usersEmpty">{{ current.audience === 'users' ? carouselCopy.noUsersRequired : carouselCopy.noUsersAll }}</p>
							<div><MkButton small :disabled="current.userIds.length >= HATA_CAROUSEL_MAX_USERS" data-action="add-audience-user" @click="addAudienceUser"><i class="ti ti-user-plus" aria-hidden="true"></i> {{ carouselCopy.addUser }}</MkButton></div>
						</div>
						<div :class="$style.field">
							<label for="hgc-title" :class="$style.label">{{ carouselCopy.heading }}</label>
							<textarea id="hgc-title" v-model="current.title" :class="[$style.input, $style.textarea]" rows="2" :maxlength="HATA_CAROUSEL_LIMITS.title"></textarea>
						</div>
						<div :class="$style.grid2">
							<div :class="$style.field"><label for="hgc-button" :class="$style.label">{{ carouselCopy.buttonText }}</label><input id="hgc-button" v-model="current.button" :class="$style.input" :maxlength="HATA_CAROUSEL_LIMITS.button"></div>
							<div :class="$style.field"><label for="hgc-link" :class="$style.label">{{ carouselCopy.buttonLink }}</label><input id="hgc-link" v-model.trim="current.link" :class="$style.input" placeholder="https://" :maxlength="HATA_CAROUSEL_LIMITS.link"></div>
						</div>
					</template>
					<p v-else :class="$style.note">{{ carouselCopy.greetingNote }}</p>

					<div :class="$style.field">
						<span id="hgc-bg" :class="$style.label">{{ carouselCopy.bg }}</span>
						<div :class="$style.bgRow">
							<div role="group" aria-labelledby="hgc-bg" :class="[$style.seg, $style.bgSeg]" style="--cols: 3">
								<button v-for="bg in BGS" :key="bg" type="button" :aria-pressed="look.bg === bg" @click="look.bg = bg">{{ BG_NAMES[bg] }}</button>
							</div>
							<div v-if="look.bg === 'solid'" role="group" :aria-label="carouselCopy.bgColor" :class="$style.swatches">
								<button v-for="swatch in HATA_CAROUSEL_SWATCHES" :key="swatch.color" type="button" :class="$style.swatch" :style="{ background: swatch.color }" :aria-label="carouselCopyX.bgColorNamed({ name: swatch.name })" :aria-pressed="look.color === swatch.color" @click="look.color = swatch.color"></button>
							</div>
						</div>
						<template v-if="look.bg === 'image'">
							<div v-if="look.image" :class="$style.chosen">
								<img :src="look.image" alt="" :class="$style.chosenImage">
								<button type="button" :class="[$style.ghost, $style.press]" @click="chooseImage">{{ carouselCopy.changeImage }}</button>
								<button type="button" :class="[$style.ghost, $style.press]" @click="look.image = null">{{ carouselCopy.remove }}</button>
							</div>
							<button v-else type="button" :class="[$style.drop, $style.press]" @click="chooseImage"><i class="ti ti-upload" aria-hidden="true"></i>{{ carouselCopy.chooseImage }}</button>
						</template>
					</div>

					<div :class="$style.grid2">
						<div :class="$style.field">
							<span id="hgc-pos" :class="$style.label">{{ carouselCopy.position }}</span>
							<div role="group" aria-labelledby="hgc-pos" :class="$style.seg" style="--cols: 3">
								<button v-for="pos in POSITIONS" :key="pos.id" type="button" :aria-pressed="look.pos === pos.id" @click="look.pos = pos.id">{{ pos.label }}</button>
							</div>
						</div>
						<div :class="$style.field">
							<label for="hgc-blur" :class="$style.rangeLabel" data-sub="true"><span>{{ carouselCopy.blur }}</span><span :class="$style.latin">{{ look.blur }}</span></label>
							<input id="hgc-blur" v-model.number="look.blur" :class="[$style.range, $style.blurRange]" type="range" min="0" max="24" step="1">
						</div>
					</div>

					<div v-if="current" :class="$style.grid2">
						<div :class="$style.field"><label for="hgc-start" :class="$style.label">{{ carouselCopy.start }}</label><input id="hgc-start" :class="$style.input" type="datetime-local" :value="hataLocalInputValue(current.start)" @change="current.start = hataIsoFromLocalInput(($event.target as HTMLInputElement).value)"></div>
						<div :class="$style.field"><label for="hgc-end" :class="$style.label">{{ carouselCopy.end }}</label><input id="hgc-end" :class="$style.input" type="datetime-local" :value="hataLocalInputValue(current.end)" @change="current.end = hataIsoFromLocalInput(($event.target as HTMLInputElement).value)"></div>
					</div>

					<div v-if="!current" :class="[$style.globalRow, $style.mascotRow]">
						<span>{{ carouselCopy.mascot }}</span>
						<button type="button" role="switch" :aria-checked="draft.greeting.mascot" :aria-label="carouselCopy.mascot" :class="$style.switch" @click="draft.greeting.mascot = !draft.greeting.mascot"><span :class="$style.knob"></span></button>
					</div>
				</section>

				<section :aria-label="carouselCopy.preview" :class="[$style.card, $style.preview, $style.rise]" style="animation-delay: 0.16s">
					<div :class="$style.previewHead">
						<h2 :class="[$style.h2, $style.latin]">Preview</h2>
						<div role="group" :aria-label="carouselCopy.device" :class="$style.devices">
							<button type="button" :aria-pressed="device === 'desktop'" @click="device = 'desktop'">PC</button>
							<button type="button" :aria-pressed="device === 'mobile'" @click="device = 'mobile'">{{ carouselCopy.mobile }}</button>
						</div>
					</div>
					<div ref="frameWrapEl" :class="$style.frameWrap">
						<div :class="$style.frame" :data-device="device" :style="frameStyle" data-preview-frame>
							<HatagoesTodayWindow :key="device" ref="previewRef" theme="night" :layout="device" userName="◯◯" :carousel="previewCarousel">
								<template #mascot><span :class="$style.mascotRing"><span></span></span></template>
							</HatagoesTodayWindow>
						</div>
					</div>
					<dl :class="$style.facts">
						<dt>{{ carouselCopy.period2 }}</dt><dd>{{ period }}</dd>
						<dt>{{ carouselCopy.audience }}</dt><dd data-fact-audience>{{ audienceSummary }}</dd>
						<dt>{{ carouselCopy.order }}</dt><dd>{{ selected + 1 }} / {{ 1 + draft.slides.length }}{{ current && !current.on ? carouselCopy.notShownNow : '' }}</dd>
					</dl>
				</section>
			</div>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import type { HataCarousel, HataCarouselAdminSlide, HataCarouselBg, HataCarouselConfig, HataCarouselKind, HataCarouselLook, HataCarouselPosition, HataCarouselSettings, HataCarouselTransition } from '@/utility/hata-carousel.js';
import MkButton from '@/components/MkButton.vue';
import HatagoesTodayWindow from '@/components/hatagoes/HatagoesTodayWindow.vue';
import * as os from '@/os.js';
import { definePage } from '@/page.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { chooseDriveFile } from '@/utility/drive.js';
import {
	HATA_CAROUSEL_AUDIENCE_NAMES, HATA_CAROUSEL_AUDIENCES, HATA_CAROUSEL_LIMITS, HATA_CAROUSEL_MAX_SLIDES, HATA_CAROUSEL_MAX_USERS, HATA_CAROUSEL_SWATCHES,
	hataCarouselAudienceUsesUsers, hataCarouselConfigProblem, hataCarouselTimeLabel,
	hataIsoFromLocalInput, hataLocalInputValue, newHataCarouselSlide, normalizeHataCarouselConfig,
} from '@/utility/hata-carousel.js';
import { i18n } from '@/i18n.js';
const carouselCopy = i18n.ts._hata._admin._carousel;
const carouselCopyX = i18n.tsx._hata._admin._carousel;

const KIND_NAMES: Record<HataCarouselKind, string> = { info: carouselCopy.kindInfo, image: carouselCopy.image, link: carouselCopy.kindLink };
const KINDS: readonly HataCarouselKind[] = ['info', 'image', 'link'];
const BG_NAMES: Record<HataCarouselBg, string> = { tree: carouselCopy.bgTree, image: carouselCopy.image, solid: carouselCopy.bgSolid };
const BGS: readonly HataCarouselBg[] = ['tree', 'image', 'solid'];
const POSITIONS: readonly { id: HataCarouselPosition; label: string }[] = [{ id: 'left', label: carouselCopy.posLeft }, { id: 'center', label: carouselCopy.posCenter }, { id: 'right', label: carouselCopy.posRight }];
const TRANSITIONS: readonly { id: HataCarouselTransition; label: string }[] = [{ id: 'slide', label: carouselCopy.slides }, { id: 'fade', label: carouselCopy.fade }];
const GLOBALS: readonly { key: keyof Pick<HataCarouselSettings, 'auto' | 'loop' | 'arrows' | 'dots' | 'pauseHover'>; label: string }[] = [
	{ key: 'auto', label: carouselCopy.optAuto },
	{ key: 'loop', label: carouselCopy.optLoop },
	{ key: 'arrows', label: carouselCopy.optArrows },
	{ key: 'dots', label: carouselCopy.optDots },
	{ key: 'pauseHover', label: carouselCopy.optPauseHover },
];

const loading = ref(true);
const saving = ref(false);
const draft = ref<HataCarouselConfig | null>(null);
const savedJson = ref('');
/** 0 はあいさつ、1 以降は draft.slides[selected - 1] */
const selected = ref(0);
const device = ref<'desktop' | 'mobile'>('desktop');
const dragIndex = ref<number | null>(null);
const dropIndex = ref<number | null>(null);
const previewRef = ref<InstanceType<typeof HatagoesTodayWindow> | null>(null);
const frameWrapEl = shallowRef<HTMLElement | null>(null);
const wrapWidth = ref(0);

// 窓の文字の位置・大きさは実寸（PC 640px・スマホ 390px）の px で決まっているので、
// プレビューは実寸で描いてから枠に合わせて縮める（縮めずに狭く描くと文字がはみ出す）。
const PREVIEW_BASE = { desktop: 640, mobile: 390 } as const;
const frameStyle = computed(() => {
	const base = PREVIEW_BASE[device.value];
	const visual = device.value === 'desktop' ? wrapWidth.value : Math.min(240, wrapWidth.value);
	const scale = visual > 0 ? Math.min(1, visual / base) : 1;
	return { width: `${base}px`, zoom: String(Math.round(scale * 1000) / 1000) };
});
const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(entries => {
	wrapWidth.value = entries[0]?.contentRect.width ?? 0;
});
watch(frameWrapEl, (el, previous) => {
	if (previous) resizeObserver?.unobserve(previous);
	if (el) resizeObserver?.observe(el);
});
onBeforeUnmount(() => resizeObserver?.disconnect());

const dirty = computed(() => draft.value != null && JSON.stringify(draft.value) !== savedJson.value);
const current = computed<HataCarouselAdminSlide | null>(() => selected.value > 0 ? draft.value?.slides[selected.value - 1] ?? null : null);
/** 背景・文字の位置・ぼかしは、あいさつとスライドで同じ項目を使う。 */
const look = computed<HataCarouselLook>(() => current.value ?? draft.value!.greeting);

// プレビューは本物の窓で描く。選んだ1枚だけを、期間や「見せる」に関係なく出し、自動では送らない。
const previewCarousel = computed<HataCarousel | null>(() => {
	const config = draft.value;
	if (!config) return null;
	const s = current.value;
	return {
		settings: { ...config.settings, auto: false, arrows: false, dots: false, transition: 'fade' },
		greeting: config.greeting,
		slides: s ? [{ ...s, start: null, end: null }] : [],
	};
});

const period = computed(() => {
	const s = current.value;
	if (!s || (!s.start && !s.end)) return i18n.ts._hata._admin._carousel.always;
	return i18n.tsx._hata._admin._carousel.period({ start: s.start ? hataCarouselTimeLabel(s.start) : i18n.ts._hata._admin._carousel.now, end: s.end ? hataCarouselTimeLabel(s.end) : i18n.ts._hata._admin._carousel.always });
});

watch([selected, device, () => current.value?.id], () => {
	void nextTick(() => previewRef.value?.goTo(current.value ? 1 : 0));
});

function rowName(slide: HataCarouselAdminSlide, index: number): string {
	return `${index + 2}. ${slide.title.split('\n').join('')}`;
}

function thumbStyle(item: HataCarouselLook): Record<string, string> {
	if (item.bg === 'tree') return { background: '#65513E' };
	if (item.bg === 'image') return item.image ? { background: `#2A3142 url("${item.image.replace(/["\\]/g, '')}") center / cover` } : { background: '#2A3142' };
	return { background: item.color };
}

function addSlide(): void {
	const config = draft.value;
	if (!config || config.slides.length >= HATA_CAROUSEL_MAX_SLIDES) return;
	config.slides.push(newHataCarouselSlide(config.slides));
	selected.value = config.slides.length;
}

async function removeSlide(): Promise<void> {
	const config = draft.value;
	const s = current.value;
	if (!config || !s) return;
	const { canceled } = await os.confirm({ type: 'warning', text: carouselCopyX.deleteConfirm({ p: s.title.split('\n').join('') }) });
	if (canceled) return;
	config.slides.splice(selected.value - 1, 1);
	selected.value = Math.max(0, selected.value - 1);
}

function move(index: number, delta: number): void {
	const config = draft.value;
	const to = index + delta;
	if (!config || to < 0 || to >= config.slides.length) return;
	const [item] = config.slides.splice(index, 1);
	config.slides.splice(to, 0, item);
	if (selected.value === index + 1) selected.value = to + 1;
	void nextTick(() => {
		// 動かした行の取っ手にフォーカスを戻し、続けて矢印キーで動かせるようにする。
		const handles = window.document.querySelectorAll<HTMLButtonElement>('[data-reorder-handle]');
		handles[to]?.focus();
	});
}

function onDragStart(event: DragEvent, index: number): void {
	dragIndex.value = index;
	event.dataTransfer?.setData('text/plain', String(index));
	if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
}

function onDrop(index: number): void {
	const from = dragIndex.value;
	dragIndex.value = null;
	dropIndex.value = null;
	if (from == null || from === index) return;
	const config = draft.value;
	if (!config) return;
	const selectedId = current.value?.id;
	const [item] = config.slides.splice(from, 1);
	config.slides.splice(index, 0, item);
	if (selectedId) selected.value = config.slides.findIndex(s => s.id === selectedId) + 1;
}

async function chooseImage(): Promise<void> {
	const [file] = await chooseDriveFile({ multiple: false });
	if (!file) return;
	if (!file.type.startsWith('image/')) {
		await os.alert({ type: 'warning', text: carouselCopy.chooseImageFile });
		return;
	}
	look.value.image = file.url;
}

// ---- 旗鯖fork(2026-11-29 利用者の指示): 見せる人を「選んだ人たちだけ／選んだ人たち以外」にしたときの、人の一覧 ----
/** 保存するのは ID だけ。画面に出す名前は、ここに覚えておく（読めなかった人は ID のまま出す） */
const audienceUsers = ref<Record<string, string>>({});
const userLabel = (id: string): string => audienceUsers.value[id] ?? id;
const audienceSummary = computed(() => {
	const s = current.value;
	if (!s) return HATA_CAROUSEL_AUDIENCE_NAMES.all;
	return hataCarouselAudienceUsesUsers(s.audience) ? i18n.tsx._hata._admin._carousel.audienceWithCount({ audience: HATA_CAROUSEL_AUDIENCE_NAMES[s.audience], n: s.userIds.length }) : HATA_CAROUSEL_AUDIENCE_NAMES[s.audience];
});

/** まだ名前を知らない人を、まとめて引く */
async function loadAudienceUsers(config: HataCarouselConfig): Promise<void> {
	const unknown = [...new Set(config.slides.flatMap(s => s.userIds))].filter(id => !(id in audienceUsers.value));
	if (unknown.length === 0) return;
	try {
		const users = await misskeyApi('users/show', { userIds: unknown });
		audienceUsers.value = { ...audienceUsers.value, ...Object.fromEntries(users.map(user => [user.id, `@${user.username}`])) };
	} catch {
		// 名前を引けなくても、ID のまま出して編集は続けられる
	}
}

async function addAudienceUser(): Promise<void> {
	const s = current.value;
	if (!s || s.userIds.length >= HATA_CAROUSEL_MAX_USERS) return;
	const user = await os.selectUser({ includeSelf: true, localOnly: true });
	audienceUsers.value = { ...audienceUsers.value, [user.id]: `@${user.username}` };
	// 選んでいるあいだに別のスライドへ移っても、選びはじめたスライドに足す
	if (!s.userIds.includes(user.id) && s.userIds.length < HATA_CAROUSEL_MAX_USERS) s.userIds = [...s.userIds, user.id];
}

function removeAudienceUser(id: string): void {
	const s = current.value;
	if (s) s.userIds = s.userIds.filter(value => value !== id);
}

async function load(): Promise<void> {
	loading.value = true;
	try {
		const config = normalizeHataCarouselConfig(await misskeyApi('admin/hatagoes/carousel/show', {}));
		void loadAudienceUsers(config);
		draft.value = config;
		savedJson.value = JSON.stringify(config);
		selected.value = Math.min(selected.value, config.slides.length);
	} catch {
		draft.value = null;
	} finally {
		loading.value = false;
	}
}

async function save(): Promise<void> {
	const config = draft.value;
	if (!config || saving.value) return;
	const problem = hataCarouselConfigProblem(config);
	if (problem) {
		await os.alert({ type: 'warning', text: problem });
		return;
	}
	saving.value = true;
	try {
		const result = normalizeHataCarouselConfig(await misskeyApi('admin/hatagoes/carousel/update', { config }));
		draft.value = result;
		savedJson.value = JSON.stringify(result);
	} catch (err) {
		await os.alert({ type: 'error', title: carouselCopy.saveFailed, text: err instanceof Error ? err.message : String((err as { message?: string } | null)?.message ?? '') });
	} finally {
		saving.value = false;
	}
}

onMounted(load);

definePage(() => ({ title: carouselCopy.title, icon: 'ti ti-carousel-horizontal', needWideArea: true }));
</script>

<style lang="scss" module>
// 寸法・並びはキャンバスの CarouselAdmin。色はコントロールパネルのテーマの変数を使う。
$ease: cubic-bezier(0.2, 0.75, 0.2, 1);

.page {
	box-sizing: border-box;
	padding: 22px 28px 32px;
	display: flex;
	flex-direction: column;
	gap: 18px;
	font-size: 14px;
	line-height: 1.55;
	word-break: auto-phrase;

	@media (max-width: 700px) { padding: 16px; }
}

.latin { font-family: 'Righteous', sans-serif; font-weight: 400; }

.header {
	display: flex;
	align-items: center;
	gap: 12px;
	flex-wrap: wrap;
}

// Hataskey fork(2026-11-30 利用者の指摘): 英字と日本語を横に並べると、狭い幅で「Carousel」の横に日本語が
// 1〜2文字ずつ縦に折り返して崩れていた。「Apps のカルーセル」の画面と同じく、英字の下に日本語を置く
.h1 {
	margin: 0;
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 2px;
	font-size: 14px;
	font-weight: 700;
	color: var(--MI_THEME-fgTransparentWeak);

	.latin { font-size: 26px; letter-spacing: 0.02em; color: var(--MI_THEME-fg); }
}

.saveState { font-size: 13px; color: var(--MI_THEME-fgTransparentWeak); }

.save {
	height: 42px;
	padding: 0 22px;
	border: 0;
	border-radius: 999px;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	font-weight: 700;
	font-size: 14px;
	cursor: pointer;
}

.columns {
	display: flex;
	flex-wrap: wrap;
	gap: 16px;
	align-items: flex-start;
}

.side {
	flex: 1 1 290px;
	max-width: 340px;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 16px;

	@media (max-width: 700px) { max-width: none; }
}

.card {
	box-sizing: border-box;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 18px;
}

.list { padding: 14px 12px 10px; }

.listHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 0 4px 8px;
}

.h2 {
	margin: 0;
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 15px;
	font-weight: 700;

	&.latin { font-size: 17px; font-weight: 400; }
}

.circ {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	min-width: 22px;
	height: 22px;
	padding: 0 5px;
	border-radius: 999px;
	border: 1.5px solid var(--MI_THEME-fgTransparentWeak);
	font-family: 'Righteous', sans-serif;
	font-size: 12px;
	font-weight: 400;
	line-height: 1;
}

.ghost {
	height: 36px;
	padding: 0 12px;
	border-radius: 999px;
	border: 1px solid var(--MI_THEME-divider);
	background: transparent;
	color: inherit;
	font-size: 13px;
	display: flex;
	align-items: center;
	gap: 4px;
	cursor: pointer;

	&:disabled { opacity: 0.45; cursor: default; }
}

.rows { display: flex; flex-direction: column; gap: 6px; }

.row {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 8px;
	border-radius: 12px;
	transition: background-color 0.3s, opacity 0.3s, box-shadow 0.2s;

	&[data-selected='true'] {
		background: color-mix(in srgb, var(--MI_THEME-fg) 6%, transparent);
		outline: 1px solid var(--MI_THEME-divider);
	}

	&[data-off='true'] { opacity: 0.55; }
	&[data-drop='true'] { box-shadow: inset 0 2px 0 var(--MI_THEME-accent); }
}

.handle {
	flex: none;
	display: flex;
	padding: 2px;
	border: 0;
	border-radius: 6px;
	background: transparent;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 16px;
	cursor: grab;

	&[data-locked='true'] { cursor: default; opacity: 0.6; }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); }
}

.pickRow {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 0;
	border: 0;
	background: transparent;
	color: inherit;
	text-align: left;
	cursor: pointer;
}

.thumb {
	flex: none;
	width: 46px;
	height: 32px;
	border-radius: 6px;
}

.rowText { min-width: 0; display: flex; flex-direction: column; }
.rowName, .rowMeta { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rowName { font-size: 13px; font-weight: 700; }
.rowMeta { font-size: 11px; color: var(--MI_THEME-fgTransparentWeak); }

.switch {
	position: relative;
	flex: none;
	width: 44px;
	height: 26px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 22%, transparent);
	cursor: pointer;
	transition: background-color 0.35s;

	&[aria-checked='true'] { background: var(--MI_THEME-accent); }
	&:disabled { cursor: default; opacity: 0.6; }
}

.knob {
	position: absolute;
	top: 3px;
	left: 3px;
	width: 20px;
	height: 20px;
	border-radius: 999px;
	background: #FFFFFF;
	transition: transform 0.35s $ease;

	.switch[aria-checked='true'] & { transform: translateX(18px); }
}

.globals {
	padding: 14px 16px;
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.globalRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	min-height: 36px;
	font-size: 13px;
}

.field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }

.label, .rangeLabel { font-size: 13px; color: var(--MI_THEME-fgTransparentWeak); }

// 旗鯖fork(2026-11-29): 見せる人を「選んだ人たちだけ／以外」にしたときの、人の一覧
.users { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
.user { display: inline-flex; align-items: center; gap: 4px; min-width: 0; max-width: 100%; padding: 4px 4px 4px 12px; border-radius: 999px; border: 1px solid var(--MI_THEME-divider); background: var(--MI_THEME-panel); font-size: 13px; }
.user > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.userRemove { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--MI_THEME-fgTransparentWeak); cursor: pointer; }
.userRemove:hover, .userRemove:focus-visible { background: var(--MI_THEME-buttonBg); color: var(--MI_THEME-fg); }
.usersEmpty { margin: 0; font-size: 13px; color: var(--MI_THEME-fgTransparentWeak); }

.rangeLabel {
	display: flex;
	justify-content: space-between;
	color: inherit;

	&[data-sub='true'] { color: var(--MI_THEME-fgTransparentWeak); }
}

.range { width: 100%; accent-color: var(--MI_THEME-accent); }
.blurRange { margin-top: 10px; }

.seg {
	display: grid;
	grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
	gap: 4px;
	padding: 3px;
	border-radius: 12px;
	background: var(--MI_THEME-bg);

	> button {
		height: 34px;
		border: 0;
		border-radius: 9px;
		background: transparent;
		color: var(--MI_THEME-fgTransparentWeak);
		font-size: 13px;
		cursor: pointer;
		transition: background-color 0.3s, color 0.3s;

		&[aria-pressed='true'] {
			background: color-mix(in srgb, var(--MI_THEME-fg) 12%, transparent);
			color: var(--MI_THEME-fg);
			font-weight: 700;
		}

		&:disabled { opacity: 0.4; cursor: default; }
	}
}

.editor {
	flex: 2 1 380px;
	min-width: 0;
	padding: 18px 20px;
	display: flex;
	flex-direction: column;
	gap: 16px;
}

.editorHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}

.danger {
	height: 34px;
	padding: 0 12px;
	border-radius: 999px;
	border: 1px solid color-mix(in srgb, var(--MI_THEME-error) 45%, transparent);
	background: transparent;
	color: var(--MI_THEME-error);
	font-size: 13px;
	cursor: pointer;
}

.locked {
	display: flex;
	align-items: center;
	gap: 4px;
	font-size: 12px;
	color: var(--MI_THEME-fgTransparentWeak);
}

.grid2 {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 12px;

	@media (max-width: 500px) { grid-template-columns: minmax(0, 1fr); }
}

.input {
	box-sizing: border-box;
	width: 100%;
	height: 40px;
	padding: 0 12px;
	border-radius: 10px;
	border: 1px solid var(--MI_THEME-divider);
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
	font: inherit;
	font-size: 14px;

	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 0; }
}

.textarea {
	height: auto;
	padding: 10px 12px;
	font-size: 15px;
	line-height: 1.5;
	resize: vertical;
}

.note {
	margin: 0;
	font-size: 13px;
	color: var(--MI_THEME-fgTransparentWeak);
}

.bgRow {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px;
}

.bgSeg { flex: 1 1 260px; }

.swatches { display: flex; gap: 6px; }

.swatch {
	width: 30px;
	height: 30px;
	border-radius: 999px;
	border: 2px solid var(--MI_THEME-divider);
	cursor: pointer;

	&[aria-pressed='true'] { border-color: var(--MI_THEME-fg); }
}

.drop {
	height: 76px;
	border-radius: 12px;
	border: 1.5px dashed var(--MI_THEME-divider);
	background: transparent;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 13px;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	cursor: pointer;

	> i { font-size: 20px; }
}

.chosen {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 10px;
}

.chosenImage {
	width: 116px;
	height: 76px;
	border-radius: 12px;
	object-fit: cover;
}

.mascotRow {
	padding-top: 4px;
	border-top: 1px solid var(--MI_THEME-divider);
}

.preview {
	flex: 1 1 360px;
	max-width: 460px;
	min-width: 0;
	padding: 16px;
	display: flex;
	flex-direction: column;
	gap: 12px;

	@media (max-width: 700px) { max-width: none; }
}

.previewHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.devices {
	display: flex;
	padding: 3px;
	border-radius: 999px;
	background: var(--MI_THEME-bg);

	> button {
		height: 30px;
		padding: 0 12px;
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--MI_THEME-fgTransparentWeak);
		font-size: 12px;
		cursor: pointer;
		transition: background-color 0.3s;

		&[aria-pressed='true'] { background: color-mix(in srgb, var(--MI_THEME-fg) 12%, transparent); color: var(--MI_THEME-fg); }
	}
}

.frameWrap { display: flex; justify-content: center; padding: 6px 0; overflow: hidden; }

.frame {
	flex: none;

	&[data-device='mobile'] {
		mask-image: linear-gradient(to bottom, #000 70%, transparent 100%);
		-webkit-mask-image: linear-gradient(to bottom, #000 70%, transparent 100%);
	}
}

.mascotRing {
	box-sizing: border-box;
	width: 40px;
	height: 40px;
	border-radius: 999px;
	border: 2px solid rgba(255, 255, 255, 0.7);
	display: flex;
	align-items: center;
	justify-content: center;

	> span { width: 32px; height: 32px; border-radius: 999px; background: #F3D9A8; }
}

.facts {
	margin: 0;
	display: grid;
	grid-template-columns: auto 1fr;
	gap: 6px 12px;
	font-size: 12px;
	color: var(--MI_THEME-fgTransparentWeak);

	> dd { margin: 0; color: var(--MI_THEME-fg); }
}

.press {
	transition: transform 0.18s $ease, opacity 0.25s;

	&:active:not(:disabled) { transform: scale(0.97); }
	&:disabled { opacity: 0.5; cursor: default; }
}

.fade { animation: hgcFade 0.5s $ease both; }
.rise { animation: hgcRise 0.6s $ease both; }

@keyframes hgcFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes hgcRise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }

@media (prefers-reduced-motion: reduce) {
	.fade, .rise { animation: none; }
	.press, .switch, .knob, .row, .seg > button, .devices > button { transition: none; }
}
</style>
