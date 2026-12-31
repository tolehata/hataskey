<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only

旗鯖fork(2026-12-31): 「今回の更新内容」。箱を並べ、題字はペンの字で書く。
1 月の初めは、新年のあいさつの表紙（水引）を先に出す（newYear）。'only' はあいさつだけで、更新内容は出さない。
更新案内は強制的に見せる方針のまま。Esc と外側のクリックでは閉じない（Esc は開いた箱を戻す・動きを飛ばす）。
-->

<template>
<MkModal ref="modal" preferType="dialog" zPriority="middle" :motionPreset="calm() ? 'none' : undefined" @opened="start" @closed="onClosed">
	<div ref="stage" :class="css.stage" :data-mode="store.r.darkMode.value ? 'dark' : 'light'" :data-phase="phase">
		<section ref="dialog" :class="css.dialog" role="dialog" aria-modal="true" :aria-labelledby="phase === 'cover' || newYear === 'only' ? phraseId : titleId" @keydown="onKeydown">
			<template v-if="newYear !== 'only'">
				<div :class="css.body" :inert="phase === 'cover'">
					<div :class="css.scroll" :inert="current != null">
						<div ref="grid" :class="css.grid">
							<div :class="[css.cell, css.title]">
								<svg ref="titleArt" aria-hidden="true"></svg>
								<h2 :id="titleId" ref="heading" tabindex="-1">{{ windowCopy.title }}</h2>
								<p>{{ version }}<button v-if="guide" type="button" :class="css.guide" @click="emit('guide')">{{ guideLabel }}</button></p>
								<div v-if="phase !== 'open'" :class="css.sheet" data-sheet></div>
							</div>
							<div v-for="item in items" :key="item.id" :class="css.cell" :data-item="item.id">
								<WhatsNewArt :id="item.id" :playing="playing" @play="togglePlay"/>
								<h3>{{ item.title }}</h3>
								<p>{{ item.text }}</p>
								<button type="button" :class="css.hit" :aria-label="i18n.tsx._hata._whatsNew._box.detailsOf({ name: item.title })" :aria-expanded="current?.id === item.id" @click="expand(item, $event)"><i class="ti ti-plus" aria-hidden="true"></i></button>
								<div v-if="phase !== 'open'" :class="css.sheet" data-sheet></div>
							</div>
						</div>
					</div>
					<section v-if="current" ref="detail" :class="css.detail" :aria-labelledby="detailId" data-detail>
						<div :class="css.art"><WhatsNewArt :id="current.id" :playing="playing" @play="togglePlay"/></div>
						<div>
							<h3 :id="detailId" ref="detailHeading" tabindex="-1">{{ current.title }}</h3>
							<p>{{ current.lead }}</p>
							<ul><li v-for="point in current.points" :key="point">{{ point }}</li></ul>
							<button v-if="current.link" type="button" :class="css.go" @click="leave(current.link.path)">{{ current.link.label }}<i class="ti ti-arrow-right" aria-hidden="true"></i></button>
						</div>
						<button ref="detailClose" type="button" :class="css.x" :aria-label="i18n.ts.close" :title="i18n.ts.close" @click="collapse"><i class="ti ti-x" aria-hidden="true"></i></button>
					</section>
				</div>
				<footer ref="footer" :class="css.footer" :inert="phase === 'cover'">
					<a :href="HATA_WHATS_NEW.releaseNotes" target="_blank" rel="noopener noreferrer">{{ i18n.ts._hata._whatsNewData.openReleaseNotes }}<i class="ti ti-external-link" aria-hidden="true"></i></a>
					<button type="button" :class="css.ok" @click="close">{{ windowCopy.gotIt }}</button>
				</footer>
			</template>
			<!-- 新年の表紙。途中で押すと、動きを最後まで飛ばす -->
			<div v-if="phase !== 'open'" :class="css.cover" :inert="phase === 'opening'" data-cover @click="skip">
				<p :id="phraseId" ref="phrase" :class="css.phrase" tabindex="-1" :aria-label="phraseLines.join('')"><span v-for="(line, i) in phraseLines" :key="i" aria-hidden="true"><b v-for="(char, k) in line" :key="k" data-char>{{ char }}</b></span></p>
				<div ref="tie" :class="css.tie"></div>
				<button ref="openButton" type="button" :class="css.open" :disabled="!ready" @click.stop="openCover">{{ newYear === 'only' ? i18n.ts.close : i18n.ts._hata._whatsNew._box.seeUpdates }}<i v-if="newYear !== 'only'" class="ti ti-arrow-right" aria-hidden="true"></i></button>
			</div>
		</section>
		<!-- 水引は箱の外、画面の端まで伸びる -->
		<svg v-if="phase !== 'open'" ref="cord" :class="css.cord" aria-hidden="true"></svg>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, useTemplateRef } from 'vue';
import css from './box.module.css';
import { cordPaths } from './knot.js';
import { preparePen } from './pen.js';
import { getWhatsNewItems } from './box-items.js';
import WhatsNewArt from './WhatsNewArt.vue';
import type { WhatsNewItem } from './box-items.js';
import type { PenLine } from './pen.js';
import MkModal from '@/components/MkModal.vue';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { BAMBU_GUIDE_VERSION, getHataWhatsNewDisplayVersion, HATA_WHATS_NEW } from '@/utility/hata-whats-new.js';
import '@/components/hatask/hatask-fonts.scss';

const props = defineProps<{
	/** 'cover': 新年のあいさつのあとに更新内容を見せる。'only': あいさつだけ */
	newYear?: 'cover' | 'only';
	/** 前の版の案内への入口を出す（メニューから開いたとき） */
	guide?: boolean;
}>();
const emit = defineEmits<{ closed: []; guide: [] }>();

const windowCopy = i18n.ts._hata._whatsNew._window;
const version = getHataWhatsNewDisplayVersion(HATA_WHATS_NEW.version);
const guideLabel = i18n.tsx._hata._whatsNew._box.guideOf({ version: BAMBU_GUIDE_VERSION });
const phraseLines = i18n.ts._hata._whatsNew._box.newYear.split('\n');
const items = getWhatsNewItems();
const uid = useId();
const titleId = `${uid}-title`, phraseId = `${uid}-phrase`, detailId = `${uid}-detail`;

const modal = useTemplateRef('modal');
const stage = useTemplateRef('stage');
const dialog = useTemplateRef('dialog');
const grid = useTemplateRef('grid');
const footer = useTemplateRef('footer');
const heading = useTemplateRef('heading');
const titleArt = useTemplateRef('titleArt');
const phrase = useTemplateRef('phrase');
const tie = useTemplateRef('tie');
const cord = useTemplateRef('cord');
const openButton = useTemplateRef('openButton');
const detail = useTemplateRef('detail');
const detailHeading = useTemplateRef('detailHeading');
const detailClose = useTemplateRef('detailClose');

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const calm = () => !prefer.r.animation.value || reduced.matches;
/** cover: 表紙。opening: 水引がほどけて紙が開く間。open: 更新内容 */
const phase = ref<'cover' | 'opening' | 'open'>(props.newYear ? 'cover' : 'open');
const ready = ref(false);
const current = shallowRef<WhatsNewItem | null>(null);
const playing = ref(false);

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const span = (t: number, from: number, to: number) => clamp((t - from) / (to - from));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;

// ── 描く物。画面の幅が変わったら、同じ進み具合で描き直す ──

/** box.module.css の幅の切り替えと同じ値 */
const NARROW = 900;
const progress = { title: 0, tied: 0, loose: 0 };
let drawTitle: ((value: number) => void) | null = null;
let narrow = false;
let cordShape: { scale: number; gauge: number; reach: number; paper: number } | null = null;

function titleLines(): PenLine[] {
	if (narrow) return [{ text: 'What\'s New', style: { size: 40, hair: 0.026 }, x: 0, y: 0 }];
	return [{ text: 'What\'s', style: { size: 62 }, x: 0, y: 0 }, { text: 'New', style: { size: 62 }, x: 74, y: 172 }];
}

function writeTitle(value: number) {
	progress.title = value;
	drawTitle?.(value);
}

function tieCord(tied: number, loose: number) {
	Object.assign(progress, { tied, loose });
	const svg = cord.value;
	if (!svg || !cordShape) return;
	const paths = cordPaths({ ...cordShape, tied, loose });
	while (svg.children.length > paths.length) svg.lastElementChild?.remove();
	while (svg.children.length < paths.length) svg.append(window.document.createElementNS('http://www.w3.org/2000/svg', 'path'));
	paths.forEach(({ kind, d, width }, i) => {
		const path = svg.children[i];
		path.setAttribute('data-kind', kind);
		path.setAttribute('d', d);
		path.setAttribute('stroke-width', width.toFixed(2));
	});
}

function layout() {
	if (!stage.value) return;
	narrow = stage.value.clientWidth <= NARROW;
	if (titleArt.value) drawTitle = preparePen(titleArt.value, titleLines());
	writeTitle(progress.title);
	if (cord.value && tie.value && dialog.value) {
		// 結びは、表紙のあいた所の真ん中に置く
		const room = tie.value.getBoundingClientRect(), screen = cord.value.getBoundingClientRect();
		const scale = Math.min(narrow ? 24 : 32, Math.max(14, room.height / 5.6));
		cord.value.setAttribute('viewBox', `${-screen.width / 2} ${screen.top - room.top - room.height / 2} ${screen.width} ${screen.height}`);
		cordShape = { scale, gauge: scale * (narrow ? 0.129 : 0.122), reach: screen.width / 2 / scale + 1, paper: dialog.value.clientWidth };
		tieCord(progress.tied, progress.loose);
	}
}

// ── 動き ──

let frame = 0;
let hurry = false;

function play(duration: number, step: (time: number) => void, done?: () => void) {
	window.cancelAnimationFrame(frame);
	hurry = false;
	if (calm()) {
		step(duration);
		done?.();
		return;
	}
	const from = performance.now();
	const tick = (now: number) => {
		const time = hurry || calm() ? duration : Math.min(duration, Math.max(0, now - from));
		step(time);
		if (time < duration) frame = window.requestAnimationFrame(tick);
		else done?.();
	};
	step(0);
	frame = window.requestAnimationFrame(tick);
}

function start() {
	layout();
	if (phase.value === 'open') {
		heading.value?.focus({ preventScroll: true });
		play(1700, time => writeTitle(easeInOut(span(time, 150, 1700))));
		return;
	}
	phrase.value?.focus({ preventScroll: true });
	const chars = [...(phrase.value?.querySelectorAll<HTMLElement>('[data-char]') ?? [])];
	// 字数の多い言語でも、書き終わる時刻をそろえる
	const beat = 1500 / chars.length;
	play(4200, time => {
		chars.forEach((char, i) => {
			char.style.clipPath = `inset(-10% -10% ${100 - easeOut(span(time, 250 + i * beat, 950 + i * beat)) * 112}% -10%)`;
		});
		tieCord(easeInOut(span(time, 1200, 3400)), 1 - easeInOut(span(time, 3200, 3850)));
		if (openButton.value) openButton.value.style.opacity = String(easeOut(span(time, 3750, 4200)));
	}, async () => {
		ready.value = true;
		await nextTick();
		openButton.value?.focus({ preventScroll: true });
	});
}

function skip() {
	if (phase.value === 'cover') hurry = true;
}

/** 水引をほどき、箱の線で分かれた紙を、結び目に近い箱から開く */
function openCover() {
	if (phase.value !== 'cover' || !ready.value) return;
	phase.value = 'opening';
	const untie = (time: number) => {
		tieCord(1 - easeInOut(span(time, 0, 900)), easeOut(span(time, 0, 420)));
		if (phrase.value) phrase.value.style.opacity = String(1 - span(time, 80, 460));
		if (openButton.value) openButton.value.style.opacity = String(1 - span(time, 0, 200));
	};
	if (props.newYear === 'only') {
		play(900, untie, close);
		return;
	}
	const area = grid.value!.getBoundingClientRect();
	const sheets = [...grid.value!.querySelectorAll<HTMLElement>('[data-sheet]')].map(element => {
		const box = element.getBoundingClientRect();
		const x = (box.left + box.width / 2 - area.left) / area.width - 0.5, y = (box.top + box.height / 2 - area.top) / area.height - 0.72;
		return { element, toLeft: x < 0, delay: Math.hypot(x, y) * 420 };
	});
	play(2500, time => {
		untie(time);
		if (grid.value) grid.value.style.background = `color-mix(in srgb, var(--wn-line) ${100 * span(time, 500, 800)}%, var(--wn-paper))`;
		for (const { element, toLeft, delay } of sheets) {
			const cut = `${100 * easeInOut(span(time, 620 + delay, 1230 + delay))}%`;
			element.style.clipPath = toLeft ? `inset(0 ${cut} 0 0)` : `inset(0 0 0 ${cut})`;
		}
		if (footer.value) footer.value.style.opacity = String(span(time, 1100, 1400));
		writeTitle(easeInOut(span(time, 950, 2500)));
	}, async () => {
		if (grid.value) grid.value.style.background = '';
		if (footer.value) footer.value.style.opacity = '';
		phase.value = 'open';
		await nextTick();
		// 開く途中で箱を開いた人のフォーカスは奪わない
		if (!current.value) heading.value?.focus({ preventScroll: true });
	});
}

// ── 箱を開く ──

const MORPH = { duration: 460, easing: 'cubic-bezier(.3, .75, .15, 1)', fill: 'both' } as const;
const WHOLE = 'inset(0px 0px 0px 0px)';
let opener: HTMLElement | null = null;
let origin: { clip: string; shift: string } | null = null;
let collapsing = false;

async function expand(item: WhatsNewItem, event: MouseEvent) {
	if (current.value) return;
	opener = event.currentTarget as HTMLElement;
	const plus = opener.querySelector('i')!.getBoundingClientRect(), from = opener.getBoundingClientRect();
	current.value = item;
	await nextTick();
	const panel = detail.value, cross = detailClose.value;
	if (!panel || !cross) return;
	const to = panel.getBoundingClientRect(), end = cross.getBoundingClientRect();
	origin = {
		clip: `inset(${from.top - to.top}px ${to.right - from.right}px ${to.bottom - from.bottom}px ${from.left - to.left}px)`,
		shift: `${(plus.left + plus.right - end.left - end.right) / 2}px ${(plus.top + plus.bottom - end.top - end.bottom) / 2}px`,
	};
	if (!calm()) {
		panel.animate([{ clipPath: origin.clip }, { clipPath: WHOLE }], MORPH);
		cross.animate([{ translate: origin.shift, rotate: '-45deg' }, { translate: '0 0', rotate: '0deg' }], MORPH);
	}
	detailHeading.value?.focus({ preventScroll: true });
}

async function collapse() {
	if (!current.value || collapsing) return;
	collapsing = true;
	if (!calm() && origin && detail.value && detailClose.value) {
		const timing = { ...MORPH, duration: MORPH.duration * 0.8 };
		detailClose.value.animate([{ translate: '0 0', rotate: '0deg' }, { translate: origin.shift, rotate: '-45deg' }], timing);
		await detail.value.animate([{ clipPath: WHOLE }, { clipPath: origin.clip }], timing).finished.catch(() => {});
	}
	current.value = null;
	collapsing = false;
	await nextTick();
	opener?.focus({ preventScroll: true });
}

function onKeydown(event: KeyboardEvent) {
	if (current.value && event.key === 'Escape') {
		event.stopPropagation();
		void collapse();
	} else if (phase.value === 'cover' && !ready.value && ['Escape', 'Enter', ' '].includes(event.key)) {
		event.preventDefault();
		event.stopPropagation();
		skip();
	}
}

// ── 効果音の試聴 ──

let audio: HTMLAudioElement | null = null;

function stopSound() {
	audio?.pause();
	audio = null;
	playing.value = false;
}

async function togglePlay() {
	if (playing.value) {
		stopSound();
		return;
	}
	playing.value = true;
	const { bundledSoundUrl } = await import('@/utility/sound.js');
	// 読み込む間に止めた・閉じたときは鳴らさない
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
	if (!playing.value) return;
	audio = new Audio(bundledSoundUrl('hataskey-sound/notification'));
	audio.volume = 0.5;
	audio.onended = stopSound;
	audio.play().catch(stopSound);
}

// ── 閉じる ──

let destination: string | null = null;

function close() {
	stopSound();
	modal.value?.close();
}

function leave(path: string) {
	destination = path;
	close();
}

async function onClosed() {
	emit('closed');
	if (destination == null) return;
	const { mainRouter } = await import('@/router.js');
	mainRouter.pushByPath(destination);
}

onMounted(() => window.addEventListener('resize', layout));
onBeforeUnmount(() => {
	window.removeEventListener('resize', layout);
	window.cancelAnimationFrame(frame);
	stopSound();
});
</script>
