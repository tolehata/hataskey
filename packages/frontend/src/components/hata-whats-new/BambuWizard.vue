<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<MkModal ref="modal" preferType="dialog" zPriority="middle" :motionPreset="motion ? undefined : 'none'" @opened="focusHeading" @closed="emit('closed')">
	<section :class="$style.wizard" :data-page="page.id" :data-motion="motion" :data-dark="dark" :style="{ '--sky': page.sky, '--ink': page.ink }" role="dialog" aria-modal="true" aria-label="What's New" @keydown="navigate">
		<div :class="$style.grove" :data-visible="bookend" aria-hidden="true">
			<HataBambuSky time="morning"/>
			<i v-for="n in 7" :key="n" :style="{ left: (n * 14 - 9) + '%', animationDelay: -n * 2.2 + 's' }"></i>
		</div>
		<header><span v-if="!bookend">What's New</span></header>
		<div ref="body" :class="$style.body">
			<div v-if="contents" :class="$style.contents">
				<h2 ref="heading" tabindex="-1">{{ copy.contents }}</h2>
				<button v-for="(entry, i) in pages" :key="entry.id" type="button" :aria-current="i === index ? 'step' : undefined" @click="move(i)">
					<small>{{ i + 1 }}</small>{{ entry.label || entry.title }}
				</button>
			</div>
			<div v-else-if="bookend" :key="page.id" :class="$style.cover">
				<span>Hataskey</span>
				<h1 ref="heading" tabindex="-1">{{ page.title }}</h1>
				<b v-if="page.id === 'start'">{{ BAMBU_GUIDE_VERSION }}</b>
				<template v-else>
					<p>{{ copy.endBody }}</p>
					<a :href="HATA_WHATS_NEW.releaseNotes" target="_blank" rel="noopener noreferrer">{{ copy.link }} <i class="ti ti-external-link" aria-hidden="true"></i></a>
				</template>
			</div>
			<div v-else :key="page.id" :class="$style.story">
				<div :class="$style.stage" role="group" :aria-label="page.label + ' · ' + copy.demo">
					<div v-if="page.id === 'signin'" :class="$style.panel">
						<b>Concrnt · {{ copy.demo }}</b>
						<template v-if="answer === null">
							<p>{{ copy.match }}</p>
							<strong :class="$style.code">{{ sequences[challenge] }}</strong>
							<button v-for="(seq, i) in sequences" :key="seq" type="button" :class="$style.sequence" @click="choose(i === challenge)">{{ seq }}</button>
						</template>
						<template v-else>
							<i :class="answer ? 'ti ti-circle-check' : 'ti ti-circle-x'" aria-hidden="true"></i>
							<p role="status">{{ answer ? copy.approved : copy.mismatch }}</p>
							<button type="button" :class="$style.retry" @click="choose(null)">{{ copy.retry }}</button>
						</template>
					</div>
					<div v-else-if="page.id === 'ai'" :class="$style.panel">
						<div :class="$style.author">
							<img :src="hatakyuAssetUrl('waving')" alt="">
							<b>@midori</b>
							<i class="ti ti-rocket" aria-hidden="true"></i>
							<button type="button" :aria-label="copy.aiLabel" :aria-expanded="!!choice" @click="choice = choice ? 0 : 1">⟨AI⟩</button>
						</div>
						<p>{{ copy.note }}</p>
						<p v-if="choice" :class="$style.disclosure">{{ copy.partial }}</p>
					</div>
					<div v-else-if="page.id === 'hatady' || page.id === 'feed'" :class="$style.panel">
						<img :class="$style.illustration" :src="hatakyuAssetUrl(page.id === 'hatady' ? 'usingHatady' : 'drawingIssue')" alt="">
						<template v-if="page.id === 'hatady'">
							<b>{{ copy.book }}</b>
							<progress :aria-label="copy.book" :value="choice + 1" max="3"></progress>
							<strong>{{ page.options[choice] }} / 120</strong>
						</template>
						<template v-else>
							<b :class="{ [$style.selected]: choice !== 1 }">{{ copy.subject }}</b>
							<p :class="{ [$style.selected]: choice !== 0 }">{{ copy.issue }}</p>
						</template>
					</div>
					<template v-else-if="pictures.length">
						<button v-if="pictures.length > 1" type="button" :class="$style.picture" :aria-label="copy.nextPreview" @click="choice = (choice + 1) % pictures.length">
							<img :key="choice" :src="pictures[choice]" :alt="page.options[choice]">
						</button>
						<img v-else :class="$style.still" :src="pictures[0]" :alt="page.label">
					</template>
					<div v-if="page.options.length" :class="$style.options">
						<button v-for="(item, i) in page.options" :key="item" type="button" :aria-pressed="choice === i" :aria-label="item" @click="choice = i">
							<img v-if="page.id === 'mascot'" :src="pictures[i]" alt="">
							<i v-else-if="page.id === 'color'" :style="{ background: item }"></i>
							<template v-else>{{ item }}</template>
						</button>
					</div>
				</div>
				<div :class="$style.copy">
					<strong>{{ page.label }}</strong>
					<h2 ref="heading" tabindex="-1">
						<template v-for="(part, i) in titleParts" :key="i"><wbr v-if="i"><span>{{ part }}{{ i < titleParts.length - 1 ? '、' : '' }}</span></template>
					</h2>
					<p>{{ page.text }}</p>
				</div>
			</div>
		</div>
		<footer>
			<button v-if="index > 0" type="button" :class="$style.back" :aria-label="nav.back" @click="contents ? toggleContents() : move(index - 1)"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<button v-if="!bookend" type="button" :class="$style.steps" :aria-label="copy.contents + ' ' + (index + 1) + ' / ' + pages.length" :aria-expanded="contents" @click="toggleContents">
				<i v-for="n in pages.length" :key="n" :data-here="n === index + 1" :data-past="n <= index"></i>
				<small>{{ index + 1 }} / {{ pages.length }}</small>
			</button>
			<button ref="forward" type="button" :class="$style.forward" :data-center="bookend" :disabled="contents" @click="advance">
				{{ last ? i18n.ts.close : index === 0 ? copy.begin : nav.next }}
				<i :class="last ? 'ti ti-check' : 'ti ti-arrow-right'" aria-hidden="true"></i>
			</button>
		</footer>
	</section>
</MkModal>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue';
import HataBambuSky from '@/components/HataBambuSky.vue';
import MkModal from '@/components/MkModal.vue';
import { BAMBU_GUIDE_VERSION, getHataWhatsNewDisplayVersion, HATA_WHATS_NEW } from '@/utility/hata-whats-new.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import '@/components/hatask/hatask-fonts.scss';

// notesOnly: 最後のページ（リリースノートへのリンク）だけを出す
const props = defineProps<{ notesOnly?: boolean }>();
const emit = defineEmits<{ closed: [] }>();
const version = getHataWhatsNewDisplayVersion(HATA_WHATS_NEW.version);
const copy = i18n.ts._bambuWizard;
const nav = i18n.ts._hata._whatsNew._dialog;
const modal = useTemplateRef('modal');
const body = useTemplateRef('body');
const heading = useTemplateRef('heading');
const forward = useTemplateRef('forward');
const index = ref(0);
const contents = ref(false);
const choice = ref(0);
const challenge = ref(1);
const answer = ref<boolean | null>(null);
const sequences = ['🐙🌵🚲🍙🎈🔔', '🐙🌵🎈🍙🚲🔔', '🐙🎈🌵🍙🚲🔔'];
const art = ['listeningMusic', 'choosingEmoji', 'ridingTrain', 'eatingSnack', 'usingHatady', 'christmasTree'] as const;
const flowers = ['dimorphotheca', 'egret-orchid', 'nerine', 'cymbidium'];
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const prefersReduced = ref(reduced.matches);
const motion = computed(() => prefer.r.animation.value && !prefersReduced.value);

function story(id: string, label: string, title: string, text: string, sky: string, ink: string, options: string[] = []) {
	return { id, label, title, text, sky, ink, options };
}

// Each example uses local fixtures. No account data, API calls or settings writes.
const guide = [
	story('start', '', 'Bambu', '', '#e5f2d2', '#146652'),
	story('v', 'Hataskey UI V', copy.vTitle, copy.vBody, '#10203b', '#ffd994'),
	story('c', 'Hataskey UI C', copy.cTitle, copy.cBody, '#e8e6fc', '#5544aa', [copy.timeline, copy.replies, copy.thread]),
	story('bot', 'HATabo', copy.botTitle, copy.botBody, '#d2eefc', '#11649b', [copy.example, copy.request]),
	story('settings', copy.settingsLabel, copy.settingsTitle, copy.settingsBody, '#ecf3f4', '#176765', [i18n.ts.home, copy.recent]),
	story('color', copy.colorLabel, copy.colorTitle, copy.colorBody, '#dcf3eb', '#238669', ['#c2416a', '#107965', '#4251bc']),
	story('glass', copy.glassLabel, copy.glassTitle, copy.glassBody, '#172c4c', '#fbe6a7', [copy.evening, copy.morning, copy.night]),
	story('ui', 'Hataskey UI', copy.uiTitle, copy.uiBody, '#e0f4f0', '#0d7060', [i18n.ts.home, copy.local, i18n.ts.notifications]),
	story('ctl', copy.ctlLabel, copy.ctlTitle, copy.ctlBody, '#dceaff', '#265db4', [copy.explore, copy.list]),
	story('cross', copy.crossLabel, copy.crossTitle, copy.crossBody, '#e2eafa', '#3459aa', [copy.both, copy.only]),
	story('signin', copy.signinLabel, copy.signinTitle, copy.signinBody, '#dff2fb', '#165886'),
	story('ai', copy.aiLabel, copy.aiTitle, copy.aiBody, '#e9efee', '#30665e'),
	story('sponge', copy.spongeLabel, copy.spongeTitle, copy.spongeBody, '#cff3fa', '#095e88'),
	story('mascot', copy.mascotLabel, copy.mascotTitle, copy.mascotBody, '#fff1cf', '#90520d', art.map((_, i) => copy.mascotLabel + ' ' + (i + 1))),
	story('themes', 'Hatask', copy.themesTitle, copy.themesBody, '#e6f5f5', '#236452', [copy.doodle, copy.late, copy.christmas, copy.newYear]),
	story('flower', copy.flowerLabel, copy.flowerTitle, copy.flowerBody, '#f8e9ed', '#903d66', [copy.spring, copy.summer, copy.fall, copy.winter]),
	story('hatady', 'Hatady', copy.hatadyTitle, copy.hatadyBody, '#e1efed', '#156358', ['40', '80', '120']),
	story('feed', 'HataFeed', copy.feedTitle, copy.feedBody, '#e2ecff', '#245585', [copy.title, copy.body, copy.all]),
	story('recap', 'Hatask Recap', copy.recapTitle, copy.recapBody, '#2c1a53', '#ffdf92'),
	story('end', '', version, copy.endBody, '#e3f3d6', '#126650'),
];
const pages = props.notesOnly ? guide.slice(-1) : guide;
const page = computed(() => pages[index.value]);
const titleParts = computed(() => page.value.title.split('、'));
const last = computed(() => index.value === pages.length - 1);
const bookend = computed(() => index.value === 0 || last.value);
const dark = computed(() => ['v', 'glass', 'recap'].includes(page.value.id));
const pictures = computed(() => {
	const { id, options } = page.value;
	if (id === 'mascot') return art.map(key => hatakyuAssetUrl(key));
	if (id === 'flower') return flowers.map(name => '/client-assets/hatask/flowers/limited-' + name + '.webp');
	if (['start', 'end', 'signin', 'ai', 'hatady', 'feed'].includes(id)) return [];
	return Array.from({ length: options.length || 1 }, (_, i) => '/client-assets/bambu/' + id + (i || id === 'themes' ? String(i) : '') + '.webp');
});

let slide: Animation | undefined;
let revision = 0;
let timer: number | undefined;

function stopAuto() {
	window.clearTimeout(timer);
}

function focusHeading() {
	heading.value?.focus({ preventScroll: true });
}

function choose(ok: boolean | null) {
	if (ok == null) challenge.value = (challenge.value + 1) % sequences.length;
	answer.value = ok;
	void nextTick(focusHeading);
}

function toggleContents() {
	stopAuto();
	contents.value = !contents.value;
	void nextTick(focusHeading);
}

function navigate(event: KeyboardEvent) {
	if (contents.value) {
		if (event.key === 'Escape') {
			event.stopPropagation();
			toggleContents();
		}
		return;
	}
	if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
		event.stopPropagation();
		event.preventDefault();
		void move(index.value + (event.key === 'ArrowLeft' ? -1 : 1));
	}
}

function advance() {
	if (last.value) modal.value?.close();
	else void move(index.value + 1);
}

async function move(to: number) {
	if (to < 0 || to >= pages.length) return;
	const ticket = ++revision;
	stopAuto();
	const left = forward.value?.getBoundingClientRect().left;
	slide?.cancel();
	contents.value = false;
	choice.value = 0;
	answer.value = null;
	index.value = to;
	await nextTick();
	if (revision !== ticket) return;
	if (body.value) body.value.scrollTop = 0;
	focusHeading();
	if (!motion.value) return;
	const button = forward.value;
	if (button && left != null && typeof button.animate === 'function') {
		const dx = left - button.getBoundingClientRect().left;
		if (Math.abs(dx) > 1) slide = button.animate([{ translate: dx + 'px 0' }, { translate: '0 0' }], { duration: 540, easing: 'cubic-bezier(.22,.8,.2,1)' });
	}
	if (['ui', 'flower', 'mascot'].includes(page.value.id)) {
		timer = window.setTimeout(() => {
			if (motion.value && window.document.activeElement === heading.value) choice.value = 1;
		}, 2100);
	}
}

function syncMotion() { prefersReduced.value = reduced.matches; }

watch(motion, enabled => {
	if (!enabled) {
		stopAuto();
		slide?.cancel();
	}
});
reduced.addEventListener('change', syncMotion);
onBeforeUnmount(() => {
	revision++;
	stopAuto();
	slide?.cancel();
	reduced.removeEventListener('change', syncMotion);
});
</script>

<style module src="./bambu.module.css"></style>
