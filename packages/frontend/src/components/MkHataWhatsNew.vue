<!-- SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
The caller keeps the dialog queue and records the displayed version on closed.
旗鯖fork: 更新案内は強制的に見せる。×ボタンは置かず、Esc と外側のクリックでは閉じない（最後のページの「わかった」でだけ閉じる）。
-->
<template>
<BambuWizard v-if="showGuide" @closed="onClosed"/>
<WhatsNewBox v-else-if="!legacy" :newYear="newYear" :guide="releasedVersion == null" @guide="showGuide = true" @closed="onClosed"/>
<MkModal v-else ref="modal" preferType="dialog" zPriority="middle" :motionPreset="modalMotionPreset" @close="stop" @opened="startOpening" @closed="onClosed">
	<section ref="releaseRoot" :class="$style.releasePanel" data-release-opening-shell :data-opening="!contentReady" :data-page="page" :data-motion="motion" :data-arrival="arrival" :data-mode="mode" :inert="!opened" :aria-hidden="!opened" role="dialog" aria-modal="true" aria-labelledby="hata-whats-new-title">
		<ReleaseOpening v-if="opened && !contentReady" ref="opening" :motion="motion"/>
		<header :class="$style.releaseHeader">
			<div :class="$style.releaseHeading" data-release-heading><MkHatakyuIllustration v-if="useHatakyuBranding()" :class="$style.releaseMascot" asset="treasureFound" :size="40"/><h1 id="hata-whats-new-title">{{ copy.title }}<wbr><span style="white-space: nowrap;">({{ displayVersion }})</span></h1></div>
		</header>

		<div ref="pageBody" :class="[$style.releaseBody, $style.simpleBody]" :data-feature="currentStory.feature" :inert="!contentReady" :aria-hidden="!contentReady" role="region" :aria-label="whatsNewUiCopy.contentRegion">
			<section v-if="(opened || closing) && contentReady" :key="currentStory.id" :class="[$style.storyPage, $style.simplePage]" data-story="updates" :data-feature="currentStory.feature" :data-summary="currentStory.id">
				<div :class="$style.updatesHeading" data-reveal="lead">
					<!-- 旗鯖fork: rotating があれば、見出しのあとに言葉が縦に滑らかに入れ替わる（最後に最初の言葉をもう一度置いて継ぎ目なく戻る）。
						読み上げには全部の言葉を画面外の文で渡す。動きを止める設定では最初の言葉で止まる（data-motion=false） -->
					<h2 ref="pageTitle" tabindex="-1">{{ currentStory.title }}<template v-if="currentStory.rotating?.length"><span :class="$style.rotating" data-rotating aria-hidden="true"><span :class="$style.rotatingTrack"><span v-for="(phrase, i) in [...currentStory.rotating, currentStory.rotating[0]]" :key="i" :class="$style.rotatingItem" data-rotating-item>{{ phrase }}</span></span></span><span :class="$style.srOnly" data-rotating-text>{{ currentStory.rotating.join('、') }}</span></template></h2>
				</div>
				<div v-if="currentStory.feature === 'hatagoes'" :class="$style.mergeStage" data-reveal="stage" data-feature-mock aria-hidden="true" inert>
					<HatagoesMergeMotion :active="mergeActive" :loop="true"/>
				</div>
				<!-- 旗鯖fork: Hataskey 14.0 のリリースフィルム。映像の文字は読み上げに届かないので、要約を画面外の文で添える -->
				<template v-else-if="currentStory.feature === 'release-film'">
					<div :class="$style.filmStage" data-reveal="stage" data-feature-mock aria-hidden="true" inert>
						<ReleaseFilm :active="filmActive" :motion="filmMotion"/>
					</div>
					<p :class="$style.srOnly" data-film-summary>{{ filmSummary }}</p>
				</template>
				<a v-else :class="$style.releaseNotesLink" :href="currentStory.cards[0].link?.url" target="_blank" rel="noopener noreferrer" data-reveal="stage">{{ currentStory.cards[0].link?.label }}<i class="ti ti-external-link" aria-hidden="true"></i></a>
			</section>
		</div>

		<footer :class="$style.releaseFooter" :inert="!contentReady" :aria-hidden="!contentReady">
			<button v-if="page > 1" :class="[$style.backButton, $style.pageArrow]" :aria-label="whatsNewUiCopy.back" :disabled="changing" @click="move(page - 1)"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<!-- 旗鯖fork: 見出しの上の小見出しは出さない。下の段のラベルも、空のページ（映像）では出さない -->
			<div :class="$style.stepCaption" aria-live="polite"><span v-if="currentStory.label" :class="{ [$style.brandLabel]: isBrandLabel }" data-step-label>{{ currentStory.label }}</span><div :class="$style.stepTrack" aria-hidden="true"><i v-for="n in totalPages" :key="n" :data-current="page === n"></i></div><small>{{ page }} / {{ totalPages }}</small></div>
			<button v-if="page < totalPages" :class="[$style.primaryButton, $style.pageArrow]" :aria-label="whatsNewUiCopy.next" :disabled="changing" @click="move(page + 1)"><i class="ti ti-arrow-right" aria-hidden="true"></i></button>
			<button v-else :class="$style.primaryButton" @click="dismiss">{{ copy.gotIt }}<i class="ti ti-check" aria-hidden="true"></i></button>
		</footer>
	</section>
</MkModal>
</template>
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import BambuWizard from './hata-whats-new/BambuWizard.vue';
import WhatsNewBox from './hata-whats-new/WhatsNewBox.vue';
import ReleaseOpening from './hata-whats-new/ReleaseOpening.vue';
import HatagoesMergeMotion from './hatagoes/motion/HatagoesMergeMotion.vue';
import ReleaseFilm from './hata-whats-new/ReleaseFilm.vue';
import { createReveal } from './hata-whats-new/reveal.js';
import { getHataWhatsNewStories, getHataWhatsNewDisplayVersion, LEGACY_WHATS_NEW } from '@/utility/hata-whats-new.js';
import MkHatakyuIllustration from '@/components/MkHatakyuIllustration.vue';
import MkModal from '@/components/MkModal.vue';
import { useHatakyuBranding } from '@/utility/hatakyu-assets.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { i18n } from '@/i18n.js';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import '@/components/hatask/hatask-fonts.scss';
const whatsNewUiCopy = i18n.ts._hata._whatsNew._dialog;

// Only explicit requests for the previous release use the film.
// newYear: 新年のあいさつを、更新内容の前に出す（cover）か、それだけを出す（only）か
const props = defineProps<{ releasedVersion?: string; newYear?: 'cover' | 'only' }>();
const legacy = props.releasedVersion === LEGACY_WHATS_NEW.version;
// 旗鯖fork: 竹の案内（hata-14.2-Bambu）は、メニューから開いた「更新内容」の中の入口から見られる
const showGuide = ref(false);
const emit = defineEmits<{ closed: [] }>();
const hataGoesHost = inject(HATA_GOES_HOST, null);
const copy = i18n.ts._hata._whatsNew._window;
const displayVersion = getHataWhatsNewDisplayVersion(LEGACY_WHATS_NEW.version);
const modal = useTemplateRef('modal');
const releaseRoot = useTemplateRef('releaseRoot');
const pageTitle = useTemplateRef('pageTitle');
const pageBody = useTemplateRef('pageBody');
const opening = useTemplateRef('opening');
const stories = getHataWhatsNewStories();
const pageId = ref(LEGACY_WHATS_NEW.groups[0].cards[0].id);
const page = computed(() => Math.max(0, stories.findIndex(story => story.id === pageId.value || story.cards.some(card => card.id === pageId.value))) + 1);
const totalPages = computed(() => stories.length);
const currentStory = computed(() => stories[page.value - 1]);
const isBrandLabel = computed(() => ['HataGoes', 'Hataskey UI S 2', 'HataFeed', 'Hatask'].includes(currentStory.value.label));
// 旗鯖fork: リリースフィルムの中身（読み上げ用）。
const filmSummary = whatsNewUiCopy.filmSummary;
const opened = ref(true);
const closing = ref(false);
const contentReady = ref(false);
const changing = ref(true);
const arrival = ref('settled');
const mode = computed(() => store.r.darkMode.value ? 'dark' : 'light');
const media = window.matchMedia('(prefers-reduced-motion: reduce)');
const reduced = ref(media.matches);
const documentVisible = ref(!window.document.hidden);
const motion = computed(() => opened.value && prefer.r.animation.value && !reduced.value && documentVisible.value);
const mergeActive = computed(() => opened.value && contentReady.value && !changing.value && currentStory.value.feature === 'hatagoes' && documentVisible.value);
const filmActive = computed(() => opened.value && contentReady.value && !changing.value && currentStory.value.feature === 'release-film' && documentVisible.value);
// 映像に渡すのは「動かしてよい環境か」だけ。閉じかけ（opened=false）では active が止め、静止画には切り替えない
// 旗鯖fork(2026-11-27 利用者の裁定「いつも再生する」): 映像は OS の「動きを減らす」を見ない。
// Windows の「アニメーション効果」がオフだと Firefox だけがこれを立て、映像が静止画になっていた（Chromium は立てない）。
// 静止画にするのは Hataskey のアニメーション設定がオフのときと、タブが裏のときだけ（モーダルの開閉の動きは今までどおり reduced で止める）
const filmMotion = computed(() => prefer.r.animation.value && documentVisible.value);
const modalMotionPreset = computed<'none' | 'dissolve' | undefined>(() => !documentVisible.value ? 'none' : hataGoesHost ? undefined : !prefer.r.animation.value || reduced.value ? 'none' : contentReady.value ? 'dissolve' : undefined);
const reveal = createReveal();
let transitionRevision = 0;
let entranceRevision = 0;
let disposed = false;
let openingStarted = false;
let closedEmitted = false;

function isClosed() { return disposed || !opened.value; }

function syncMotion() { reduced.value = media.matches; }

// Start after MkModal's own entrance; keep its first child stable for focus
// trapping and outside-click handling throughout this decorative sequence.
async function startOpening() {
	if (isClosed() || openingStarted) return;
	openingStarted = true;
	const ticket = transitionRevision;
	await nextTick();
	if (isClosed() || ticket !== transitionRevision) return;
	await opening.value?.play();
	if (isClosed() || ticket !== transitionRevision) return;
	contentReady.value = true;
	changing.value = false;
	await nextTick();
	if (isClosed()) return;
	focusTitle();
	void enter(true);
}

async function enter(initial = false) {
	const ticket = ++entranceRevision;
	await nextTick();
	if (isClosed() || !contentReady.value) return;
	arrival.value = motion.value && !window.document.hidden ? 'arriving' : 'settled';
	await reveal.play([
		...(initial ? [
			{ element: releaseRoot.value?.querySelector<HTMLElement>('header') ?? null, duration: 440, y: 5 },
			{ element: releaseRoot.value?.querySelector('footer') ?? null, delay: 420, duration: 440, y: 5 },
		] : []),
		{ element: pageBody.value?.querySelector<HTMLElement>('[data-reveal="lead"]') ?? null, duration: 480, y: 10 },
		{ element: pageBody.value?.querySelector<HTMLElement>('[data-reveal="stage"]') ?? null, delay: 110, duration: 650, y: 0, scale: .988 },
	], motion.value);
	if (ticket === entranceRevision) arrival.value = 'settled';
}

async function move(next: number) {
	if (isClosed() || changing.value || next < 1 || next > totalPages.value) return;
	const destinationId = stories[next - 1].id;
	const ticket = ++transitionRevision;
	changing.value = true;
	entranceRevision++;
	await reveal.play([{ element: pageBody.value?.firstElementChild as HTMLElement, duration: 150, x: next > page.value ? -12 : 12, y: 0, exit: true }], motion.value);
	if (isClosed() || ticket !== transitionRevision) return;
	pageId.value = destinationId;
	await nextTick();
	if (isClosed()) return;
	if (pageBody.value) pageBody.value.scrollTop = 0;
	pageTitle.value?.focus({ preventScroll: true });
	changing.value = false;
	void enter();
}

function stop() {
	transitionRevision++;
	entranceRevision++;
	opened.value = false;
	changing.value = false;
	arrival.value = 'settled';
	opening.value?.cancel();
	reveal.cancel();
}

function dismiss() {
	if (!opened.value) return;
	closing.value = contentReady.value && motion.value;
	stop();
	modal.value?.close();
}

function onClosed() {
	closing.value = false;
	if (closedEmitted) return;
	closedEmitted = true;
	emit('closed');
}

function settle() {
	entranceRevision++;
	opening.value?.cancel();
	reveal.cancel();
	arrival.value = 'settled';
	if (!contentReady.value) void startOpening();
}

function visibility() { documentVisible.value = !window.document.hidden; if (!documentVisible.value) settle(); }

function focusTitle() { if (opened.value && contentReady.value) pageTitle.value?.focus({ preventScroll: true }); }

watch(motion, enabled => { if (legacy && !enabled) settle(); });
onMounted(() => {
	if (!legacy) return;
	media.addEventListener('change', syncMotion);
	window.document.addEventListener('visibilitychange', visibility);
	if (!motion.value || window.document.hidden) void startOpening();
});
onBeforeUnmount(() => { if (!legacy) return; disposed = true; stop(); media.removeEventListener('change', syncMotion); window.document.removeEventListener('visibilitychange', visibility); });
</script>
<style module src="./hata-whats-new/release.module.css"></style>
