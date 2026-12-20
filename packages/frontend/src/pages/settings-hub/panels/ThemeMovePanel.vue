<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
テーマの引き継ぎのウィザード。1 つの段で 1 つのことだけを決める。上に段の印、下に進む・戻る。
保存するのは最後の「引き継ぐ」だけで（theme/theme-move.ts）、途中で選んだ内容は端末に控えて、次に開いたら続きから
-->
<template>
<div v-if="done != null" :class="[$style.root, $style.done]" data-move-done>
	<span :class="$style.doneMark" aria-hidden="true"><i class="ti ti-check"></i></span>
	<h2 ref="headingEl" tabindex="-1" :class="$style.title">{{ copy.doneTitle }}</h2>
	<p :class="$style.lead">{{ fill(copy.doneText, { n: done.count }) }}</p>
	<div :class="$style.doneFaces">
		<figure v-for="face in [{ label: i18n.ts.light, theme: done.light }, { label: i18n.ts.dark, theme: done.dark }]" :key="face.label" :class="$style.face">
			<MkThemePreview :theme="face.theme" :class="$style.preview"/>
			<figcaption>{{ face.label }}</figcaption>
		</figure>
	</div>
	<div :class="$style.doneActions">
		<button type="button" class="_button" :class="$style.secondary" @click="customize"><i class="ti ti-brush" aria-hidden="true"></i>{{ copy.keptCustomize }}</button>
		<button type="button" class="_button" :class="$style.secondary" @click="install"><i class="ti ti-file-import" aria-hidden="true"></i>{{ copy.addTheme }}</button>
		<button type="button" class="_button" :class="$style.primary" @click="close">{{ copy.done }}</button>
	</div>
</div>
<div v-else :class="$style.root" data-theme-move :data-step="steps.id.value">
	<header :class="$style.head">
		<ol :class="$style.steps" :aria-label="copy.steps">
			<li v-for="(name, i) in STEP_NAMES" :key="name">
				<button
					type="button"
					class="_button"
					:class="$style.stepButton"
					:disabled="i > steps.state.max"
					:aria-current="i === steps.state.step ? 'step' : undefined"
					:data-done="i < steps.state.step"
					@click="steps.go(i)"
				>
					<i :class="$style.stepMark" aria-hidden="true"><i v-if="i < steps.state.step" class="ti ti-check"></i><template v-else>{{ i + 1 }}</template></i>
					<span :class="$style.stepName">{{ name }}</span>
				</button>
			</li>
		</ol>
		<span :class="$style.stepCount" aria-hidden="true">{{ fill(copy.stepCount, { i: steps.state.step + 1, n: STEP_NAMES.length }) }}</span>
	</header>

	<div ref="bodyEl" :class="$style.body">
		<template v-if="steps.id.value === 'intro'">
			<h2 ref="headingEl" tabindex="-1" :class="$style.title">{{ copy.introTitle }}</h2>
			<p :class="$style.lead">{{ copy.introText }}</p>
			<div :class="$style.introFaces" aria-hidden="true">
				<div :class="$style.introPair">
					<figure :class="$style.face"><MkThemePreview :theme="currentOf('light')" :class="$style.preview"/><figcaption>{{ copy.introScreen }}</figcaption></figure>
					<figure v-if="hatask != null" :class="$style.face"><MkThemePreview :theme="hataBuiltinTheme(hatask)" :class="$style.preview"/><figcaption>{{ copy.introApp }}</figcaption></figure>
				</div>
				<i class="ti ti-arrow-right" :class="$style.introArrow"></i>
				<figure :class="$style.face"><MkThemePreview :theme="convertedOf('light')" :class="$style.preview"/><figcaption>{{ copy.introHataskey }}</figcaption></figure>
			</div>
			<div :class="$style.cards">
				<section v-for="card in INTRO_CARDS" :key="card.title" :class="$style.card">
					<i :class="card.icon" aria-hidden="true"></i>
					<h3>{{ card.title }}</h3>
					<p>{{ card.text }}</p>
				</section>
			</div>
			<p v-if="!THEME_AUTO_MOVE_ENABLED" :class="$style.note"><i class="ti ti-calendar-event" aria-hidden="true"></i><span>{{ fill(copy.autoNote, { version: THEME_AUTO_MOVE_VERSION }) }}</span></p>
		</template>

		<template v-else-if="steps.id.value === 'light' || steps.id.value === 'dark'">
			<h2 ref="headingEl" tabindex="-1" :class="$style.title">{{ pickScheme === 'light' ? copy.pickLight : copy.pickDark }}</h2>
			<div :class="$style.pickRow">
				<div role="radiogroup" :aria-label="pickScheme === 'light' ? copy.pickLightGroup : copy.pickDarkGroup" :class="$style.grid" @keydown="onPickKeydown">
					<button
						v-for="(option, i) in picksOf(pickScheme)"
						:key="option.pick"
						type="button"
						role="radio"
						class="_button"
						:class="$style.tile"
						:aria-checked="option.pick === steps.state[pickScheme]"
						:tabindex="option.pick === steps.state[pickScheme] || (i === 0 && !picksOf(pickScheme).some(o => o.pick === steps.state[pickScheme])) ? 0 : -1"
						:data-pick="option.pick"
						@click="steps.state[pickScheme] = option.pick"
					>
						<MkThemePreview :theme="option.theme" :class="$style.preview"/>
						<span :class="$style.tileName">{{ option.theme.name }}</span>
						<small :class="$style.tag">{{ option.tag }}</small>
					</button>
				</div>
				<div :class="$style.large" aria-hidden="true" data-move-pick-sample>
					<ThemeSampleFrame :scene="lookScene" :device="phone ? 'phone' : 'pc'" :theme="convertedOf(pickScheme)" :selected="null" readonly/>
				</div>
			</div>
			<button type="button" role="switch" class="_button" :class="$style.switchRow" :aria-checked="steps.state.fix" data-move-fix @click="steps.state.fix = !steps.state.fix">
				<i class="ti ti-contrast" aria-hidden="true"></i>
				<span>{{ i18n.ts._hata._settingsHub._theme.readableFix }}</span>
				<span :class="$style.switch"></span>
			</button>
		</template>

		<template v-else-if="steps.id.value === 'more'">
			<h2 ref="headingEl" tabindex="-1" :class="$style.title">{{ copy.moreTitle }}</h2>
			<p :class="$style.lead">{{ copy.moreText }}</p>
			<div :class="$style.moreHead">
				<span aria-live="polite" data-move-more-count>{{ steps.state.more.length > 0 ? fill(copy.moreSelected, { n: steps.state.more.length }) : copy.moreNone }}</span>
				<button type="button" class="_button" :class="$style.secondary" :aria-pressed="allSelected" @click="toggleAll">
					<i :class="allSelected ? 'ti ti-x' : 'ti ti-checks'" aria-hidden="true"></i>{{ allSelected ? copy.selectNone : copy.selectAll }}
				</button>
			</div>
			<div role="group" :aria-label="copy.moreGroup" :class="$style.grid">
				<button
					v-for="theme in shownMore"
					:key="theme.id"
					type="button"
					role="checkbox"
					class="_button"
					:class="$style.tile"
					:aria-checked="steps.state.more.includes(theme.id)"
					:data-more="theme.id"
					@click="toggleMore(theme.id)"
				>
					<MkThemePreview :theme="theme" :class="$style.preview"/>
					<i :class="$style.check" aria-hidden="true"><i class="ti ti-check"></i></i>
					<span :class="$style.tileName">{{ theme.name }}</span>
				</button>
			</div>
			<button v-if="moreCandidates.length > moreLimit" type="button" class="_button" :class="$style.more" :aria-expanded="moreOpen" @click="moreOpen = !moreOpen">
				{{ moreOpen ? copy.showSome : fill(copy.showAll, { n: moreCandidates.length }) }}<i class="ti ti-chevron-down" aria-hidden="true"></i>
			</button>
			<p v-if="addedCount > 0" :class="$style.note"><i class="ti ti-circle-check" aria-hidden="true"></i><span>{{ fill(copy.addedAll, { n: addedCount }) }}</span></p>
		</template>

		<template v-else-if="steps.id.value === 'look'">
			<h2 ref="headingEl" tabindex="-1" :class="$style.title">{{ copy.lookTitle }}</h2>
			<div :class="$style.lookBar">
				<div role="radiogroup" :aria-label="i18n.ts._hata._settingsHub._theme.darkMode" :class="$style.segment" :style="{ '--i': lookScheme === 'light' ? 0 : 1 }">
					<span :class="$style.knob"></span>
					<button v-for="scheme in (['light', 'dark'] as const)" :key="scheme" type="button" role="radio" class="_button" :aria-checked="lookScheme === scheme" @click="lookScheme = scheme">{{ scheme === 'light' ? i18n.ts.light : i18n.ts.dark }}</button>
				</div>
				<div role="radiogroup" :aria-label="makeCopy.scenes" :class="$style.segment" :style="{ '--n': SCENES.length, '--i': SCENES.findIndex(x => x.id === lookScene) }" @keydown="onRadioKey">
					<span :class="$style.knob"></span>
					<button v-for="x in SCENES" :key="x.id" type="button" role="radio" class="_button" :aria-checked="lookScene === x.id" :tabindex="lookScene === x.id ? 0 : -1" :data-move-scene="x.id" @click="lookScene = x.id">{{ x.label }}</button>
				</div>
				<div v-if="!phone" :class="$style.capsule" role="group" :aria-label="makeCopy.devices">
					<button v-for="d in DEVICES" :key="d.id" type="button" class="_button" :aria-pressed="lookDevice === d.id" :aria-label="d.label" :title="d.label" :data-move-device="d.id" @click="lookDevice = d.id"><i :class="d.icon" aria-hidden="true"></i></button>
				</div>
				<button type="button" class="_button" :class="$style.secondary" :aria-pressed="trying" data-move-try @click="trying = !trying"><i class="ti ti-eye" aria-hidden="true"></i>{{ copy.tryOn }}</button>
			</div>
			<!-- 現在と引き継ぎ後を同じ画面に重ね、上の枠（引き継ぎ後）を境目の右だけ見せる -->
			<div :class="$style.compare" :style="{ '--split': `${split}%` }" data-move-compare>
				<div :class="$style.layer" data-move-now>
					<ThemeSampleFrame :scene="lookScene" :device="lookDevice" :theme="nowOf(lookScheme)" :selected="null" readonly/>
				</div>
				<div :class="[$style.layer, $style.after]" :style="{ clipPath: `inset(0 0 0 ${split}%)` }" data-move-after>
					<ThemeSampleFrame :scene="lookScene" :device="lookDevice" :theme="convertedOf(lookScheme)" :selected="null" readonly/>
				</div>
				<span :class="$style.line" aria-hidden="true"><i class="ti ti-arrows-horizontal"></i></span>
				<input v-model.number="split" type="range" min="0" max="100" step="1" :class="$style.split" :aria-label="copy.split" :aria-valuetext="`${split}%`" data-move-split>
			</div>
			<div :class="$style.captions">
				<span><i class="ti ti-history" aria-hidden="true"></i><b>{{ copy.lookNow }}</b><small>{{ nowOf(lookScheme).name }}</small></span>
				<span><i class="ti ti-sparkles" aria-hidden="true"></i><b>{{ copy.lookAfter }}</b><small>{{ convertedOf(lookScheme).name }}</small></span>
			</div>
		</template>

		<template v-else>
			<h2 ref="headingEl" tabindex="-1" :class="$style.title">{{ copy.askTitle }}</h2>
			<div :class="$style.summary">
				<button v-for="(scheme, i) in (['light', 'dark'] as const)" :key="scheme" type="button" class="_button" :class="$style.summaryItem" :aria-label="fill(copy.askChange, { label: scheme === 'light' ? i18n.ts.light : i18n.ts.dark, name: convertedOf(scheme).name })" @click="steps.go(i + 1)">
					<MkThemePreview :theme="convertedOf(scheme)" :class="$style.summaryFace"/>
					<span><small>{{ scheme === 'light' ? i18n.ts.light : i18n.ts.dark }}</small><b>{{ convertedOf(scheme).name }}</b></span>
					<i class="ti ti-pencil" aria-hidden="true"></i>
				</button>
				<button type="button" class="_button" :class="$style.summaryItem" :aria-label="copy.askMoreChange" @click="steps.go(3)">
					<em :class="$style.summaryIcon"><i class="ti ti-palette" aria-hidden="true"></i></em>
					<span><small>{{ copy.askMore }}</small><b>{{ fill(copy.count, { n: steps.state.more.length + addedCount }) }}</b></span>
					<i class="ti ti-pencil" aria-hidden="true"></i>
				</button>
			</div>
			<section :class="$style.warn" :aria-labelledby="warnId">
				<h3 :id="warnId"><i class="ti ti-alert-triangle" aria-hidden="true"></i><span>{{ copy.warnTitle }}</span></h3>
				<p>{{ copy.warnText }}</p>
				<ul :class="$style.warnList">
					<li data-lost><i class="ti ti-lock" aria-hidden="true"></i><b>{{ fill(copy.lostMisskey, { n: misskey.length || MISSKEY_THEME_COUNT }) }}</b><small>{{ copy.unusable }}</small></li>
					<li v-for="kept in KEPT" :key="kept.label"><i :class="kept.icon" aria-hidden="true"></i><b>{{ kept.label }}</b><small><i class="ti ti-check" aria-hidden="true"></i>{{ copy.usable }}</small></li>
				</ul>
				<p :class="$style.irreversible"><i class="ti ti-lock" aria-hidden="true"></i>{{ copy.irreversible }}</p>
			</section>
			<label :class="$style.confirm" data-move-confirm>
				<input v-model="steps.state.confirmed" :disabled="!canConfirm" type="checkbox">
				<span :class="$style.box" aria-hidden="true"><i class="ti ti-check"></i></span>
				<span>{{ copy.confirmCheck }}</span>
			</label>
			<p v-if="failed" role="alert" :class="$style.failed"><i class="ti ti-alert-circle" aria-hidden="true"></i>{{ copy.failed }}</p>
		</template>
	</div>

	<footer :class="$style.foot">
		<button v-if="steps.state.step > 0" type="button" class="_button" :class="$style.secondary" data-move-back @click="steps.back()"><i class="ti ti-arrow-left" aria-hidden="true"></i>{{ i18n.ts.goBack }}</button>
		<button v-if="!steps.isLast.value" type="button" class="_button" :class="$style.primary" data-move-next @click="steps.next()">{{ steps.state.step === 0 ? copy.start : copy.next }}<i class="ti ti-arrow-right" aria-hidden="true"></i></button>
		<button v-else type="button" class="_button" :class="[$style.primary, $style.danger]" :disabled="!canConfirm || !steps.canMove.value || moving" data-move-go @click="move">
			<i :class="moving ? 'ti ti-loader-2' : failed ? 'ti ti-refresh' : 'ti ti-lock'" aria-hidden="true"></i>{{ failed ? i18n.ts.retry : copy.move }}
		</button>
	</footer>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, useId, useTemplateRef, watch } from 'vue';
import { useLeaveBlocker } from '../leave-blockers.js';
import { useBeforeUnload } from '../use-before-unload.js';
import { hubPageAt, isHubPath } from '../hub-route.js';
import { THEME_MOVE_STEPS, clearThemeMoveDraft, createThemeMoveSteps, readThemeMoveDraft, writeThemeMoveDraft } from './theme-move-steps.js';
import { $i } from '@/i.js';
import type { ThemePick } from './theme-move-steps.js';
import type { Theme } from '@/theme.js';
import type { HataTheme } from '@/theme/hata-theme.js';
import ThemeSampleFrame from '../sample-frame/ThemeSampleFrame.vue';
import type { SampleDevice, SampleSceneId } from '../sample-frame/scenes/index.js';
import MkThemePreview from '@/components/MkThemePreview.vue';
import { closePanelKey, openPanelKey } from '@/components/settings-hub/open-panel.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { settingDefs } from '@/settings/catalog.js';
import { miLocalStorage } from '@/local-storage.js';
import { store } from '@/store.js';
import { getBuiltinThemesRef } from '@/theme.js';
import { findHataBuiltinTheme, hataBuiltinTheme } from '@/theme/hata-builtin-themes.js';
import { toMovedTheme } from '@/theme/theme-admit.js';
import { THEME_AUTO_MOVE_VERSION, runThemeMove, themeMoveCandidates } from '@/theme/theme-move.js';
import { THEME_AUTO_MOVE_ENABLED } from '@/theme/theme-move-version.js';
import { themeMoveInFlight, themeMoveWizardOpen } from '@/theme/theme-auto-move.js';
import { themeMoved, themeMovedTrial } from '@/theme/theme-moved.js';
import { useHataLook } from '@/utility/hata-look.js';

type Scheme = 'light' | 'dark';

const copy = i18n.ts._hata._settingsHub._theme._move;
const makeCopy = i18n.ts._hata._settingsHub._theme._make;
const SCENES: { id: SampleSceneId; label: string }[] = [
	{ id: 'timeline', label: makeCopy.sceneTimeline },
	{ id: 'misskey', label: makeCopy.sceneMisskey },
	{ id: 'hatask', label: makeCopy.sceneHatask },
];
const DEVICES: { id: SampleDevice; icon: string; label: string }[] = [
	{ id: 'pc', icon: 'ti ti-device-desktop', label: makeCopy.devicePc },
	{ id: 'phone', icon: 'ti ti-device-mobile', label: makeCopy.devicePhone },
];
/** Misskey の組み込みのテーマの数。読み込む前に、確認の段で出す */
const MISSKEY_THEME_COUNT = 37;
/** 「ほかのテーマ」で、はじめに見せる数。スマホは少なく */
const MORE_LIMIT = { wide: 18, phone: 12 };

const STEP_NAMES = THEME_MOVE_STEPS.map(id => ({
	intro: copy.stepIntro, light: copy.stepLight, dark: copy.stepDark, more: copy.stepMore, look: copy.stepLook, ask: copy.stepAsk,
})[id]);
const INTRO_CARDS = [
	{ icon: 'ti ti-hand-click', title: copy.doTitle, text: copy.doText },
	{ icon: 'ti ti-palette', title: copy.canTitle, text: copy.canText },
	{ icon: 'ti ti-lock', title: copy.resultTitle, text: copy.resultText },
];
const KEPT = [
	{ icon: 'ti ti-palette', label: copy.keptColors },
	{ icon: 'ti ti-file-import', label: copy.keptInstall },
	{ icon: 'ti ti-brush', label: copy.keptCustomize },
];

const closePanel = inject(closePanelKey, () => {});
const openPanel = inject(openPanelKey, null);
const warnId = useId();
const headingEl = useTemplateRef<HTMLElement>('headingEl');
const bodyEl = useTemplateRef<HTMLElement>('bodyEl');

// 下書きはアカウントごと。ほかのアカウントで途中まで進めた段から始めない
const draftUserId = $i?.id;
const steps = createThemeMoveSteps(draftUserId != null ? readThemeMoveDraft(draftUserId) : null, prefer.s.themeReadableFix);
const misskey = getBuiltinThemesRef();
const look = useHataLook();
if (!look.ready.value) void look.load().catch(() => {});
/** Hatask で選んでいるテーマ。選んでいなければ null */
const hatask = computed(() => look.error.value ? null : look.choice.value?.theme ?? null);

// 候補が確定するまで、下書きのまま確認を通さない。
const canConfirm = computed(() => !themeMoveInFlight.value && (look.ready.value || look.error.value) && (steps.state.more.length === 0 || misskey.value.length > 0));
const moving = ref(false);
const failed = ref(false);
const done = ref<{ count: number; light: HataTheme; dark: HataTheme } | null>(null);
const trying = ref(false);
const lookScheme = ref<Scheme>(store.s.darkMode ? 'dark' : 'light');
/** スマホで開いたときは、見本もスマホの形だけにする */
const phone = window.matchMedia?.('(max-width: 699px)').matches ?? false;
// 以前の Misskey の UI を使っている人には、はじめから Misskey UI の画面で見せる
const misskeyUi = ['default', 'deck'].includes(miLocalStorage.getItem('ui') ?? '');
const lookScene = ref<SampleSceneId>(misskeyUi ? 'misskey' : 'timeline');
const lookDevice = ref<SampleDevice>(phone ? 'phone' : 'pc');
/** 現在と引き継ぎ後の境目（左から何 %）。画面や端末を替えても残す */
const split = ref(50);
const moreOpen = ref(false);

function fill(text: string, values: Record<string, string | number>): string {
	return text.replace(/\{(\w+)\}/g, (all, key: string) => key in values ? String(values[key]) : all);
}

const pickScheme = computed<Scheme>(() => steps.id.value === 'dark' ? 'dark' : 'light');

/** 今その明るさで当てているテーマ（引き継ぐ前の物） */
function currentOf(scheme: Scheme): Theme {
	return themeMoveCandidates(scheme, null).current;
}

type PickOption = { pick: ThemePick; theme: Theme; tag: string };

/** ライト・ダークの候補。「これまでの配色」・「Hatask で使用中」・「近い配色」で、合わせて 4 つまで */
function picksOf(scheme: Scheme): PickOption[] {
	const c = themeMoveCandidates(scheme, hatask.value);
	const options: PickOption[] = [{ pick: 'current', theme: toMovedTheme(c.current, { fix: steps.state.fix }), tag: copy.tagCurrent }];
	const add = (pick: ThemePick, tag: string) => {
		const theme = hataBuiltinTheme(pick as Exclude<ThemePick, 'current'>);
		if (options.length < 4 && !options.some(o => o.theme.id === theme.id)) options.push({ pick, theme, tag });
	};
	if (c.hatask != null) add(c.hatask, copy.tagHatask);
	for (const near of c.near) add(near, copy.tagNear);
	return options;
}

/** 候補に含まれる選択ならそのまま、消えていれば「これまでの配色」に戻す */
function validPick(scheme: Scheme, pick: ThemePick): ThemePick {
	return pick === 'current' || picksOf(scheme).some(o => o.pick === pick) ? pick : 'current';
}

// Hatask の配色を読み終えたあとで、下書きに残った Hatask の配色が候補から消えていたら既定の候補へ戻す
watch([look.ready, look.error, hatask, () => steps.state.fix], () => {
	if ((!look.ready.value && !look.error.value) || done.value != null) return;
	for (const scheme of ['light', 'dark'] as const) {
		const next = validPick(scheme, steps.state[scheme]);
		if (steps.state[scheme] !== next) {
			steps.state[scheme] = next;
			steps.state.confirmed = false;
		}
	}
}, { immediate: true });

watch(misskey, themes => {
	if (themes.length === 0 || done.value != null) return;
	const available = steps.state.more.filter(id => themes.some(theme => theme.id === id));
	if (available.length === steps.state.more.length) return;
	steps.state.more = available;
	steps.state.confirmed = false;
}, { immediate: true });

/** 引き継ぎに渡すテーマ。「これまでの配色」は変換する前の物 */
function chosenOf(scheme: Scheme): Theme {
	const raw = steps.state[scheme];
	const pick = look.ready.value || look.error.value ? validPick(scheme, raw) : raw;
	return pick === 'current' ? currentOf(scheme) : hataBuiltinTheme(pick);
}

function convertedOf(scheme: Scheme): HataTheme {
	return toMovedTheme(chosenOf(scheme), { fix: steps.state.fix });
}

/**
 * 見比べの「現在」。今の配色のまま（読みやすさの調整はしない）見本に当てる。
 * Hatask の画面は、今は別に選んでいる Hatask のテーマで見せる
 */
function nowOf(scheme: Scheme): HataTheme {
	if (lookScene.value === 'hatask' && hatask.value != null) return hataBuiltinTheme(hatask.value);
	return toMovedTheme(currentOf(scheme), { fix: false });
}

function onRadioKey(ev: KeyboardEvent): void {
	const delta = ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : 0;
	if (delta === 0 || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
	const radios = [...(ev.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]')];
	const from = radios.indexOf(ev.target as HTMLElement);
	if (from < 0) return;
	ev.preventDefault();
	const to = radios[(from + delta + radios.length) % radios.length];
	to.click();
	to.focus();
}

function onPickKeydown(ev: KeyboardEvent): void {
	const step = ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : 0;
	if (step === 0 || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
	const radios = [...(ev.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]')];
	const from = radios.indexOf(ev.target as HTMLElement);
	if (from < 0) return;
	ev.preventDefault();
	const to = radios[(from + step + radios.length) % radios.length];
	to.click();
	to.focus();
}

// #region ほかのテーマ
/** 選んだライト・ダークと、追加したテーマ（すべて引き継ぐ）を除いた Misskey のテーマ。はじめの 2 段にライトとダークの両方が入るよう、3 つずつ交互に並べる */
const moreCandidates = computed(() => {
	const chosen = new Set([chosenOf('light').id, chosenOf('dark').id, ...prefer.r.themes.value.map(t => t.id)]);
	const rest = misskey.value.filter(t => !chosen.has(t.id));
	const lights = rest.filter(t => t.base !== 'dark');
	const darks = rest.filter(t => t.base === 'dark');
	const ordered: Theme[] = [];
	while (lights.length > 0 || darks.length > 0) ordered.push(...lights.splice(0, 3), ...darks.splice(0, 3));
	return ordered;
});
const moreLimit = window.matchMedia?.('(max-width: 699px)').matches ? MORE_LIMIT.phone : MORE_LIMIT.wide;
const shownMore = computed(() => moreOpen.value ? moreCandidates.value : moreCandidates.value.slice(0, moreLimit));
const allSelected = computed(() => moreCandidates.value.length > 0 && moreCandidates.value.every(t => steps.state.more.includes(t.id)));
/** 追加したテーマ。引き継ぐと、すべて変換して残す */
const addedCount = computed(() => prefer.r.themes.value.filter(t => findHataBuiltinTheme(t.id) == null).length);

function toggleMore(id: string): void {
	steps.state.more = steps.state.more.includes(id) ? steps.state.more.filter(x => x !== id) : [...steps.state.more, id];
}

function toggleAll(): void {
	steps.state.more = allSelected.value ? [] : moreCandidates.value.map(t => t.id);
}
// #endregion

// #region 画面全体で確認。保存せず、引き継いだあとの配色を当てる（boot/common.ts が当て直す）
watch([trying, () => steps.state.fix, () => steps.state.light, () => steps.state.dark], () => {
	themeMovedTrial.value = trying.value ? { light: convertedOf('light'), dark: convertedOf('dark') } : null;
});

function stopTrying(): void {
	trying.value = false;
	themeMovedTrial.value = null;
}
// #endregion

// 段を移ると、試すのをやめ、中身だけを進む向きへ流して、見出しに焦点を移す
watch(() => steps.state.step, async (now, before) => {
	stopTrying();
	await nextTick();
	bodyEl.value?.animate?.([{ opacity: 0, translate: `${now > before ? 56 : -56}px 0` }, {}], { duration: 380, easing: 'cubic-bezier(.3, .7, .2, 1)' });
	// 見出しが上に残るタブの下に隠れないよう、scroll-margin（hub.clear）の分まで流して見せる
	headingEl.value?.focus();
});

watch(() => steps.toDraft(), draft => {
	if (done.value == null && draftUserId != null) writeThemeMoveDraft(draftUserId, draft);
}, { deep: true, flush: 'sync' });

// 2 段目からは、ほかの所へ移る前に聞く。テーマのページへ閉じるのは「中断」なので聞かない
/** 2 段目より先で、まだ引き継いでいない */
const midway = () => steps.state.step >= 1 && done.value == null;
useLeaveBlocker({
	pending: midway,
	leaves: (fullPath: string) => midway() && !(isHubPath(fullPath) && hubPageAt(fullPath)?.path === 'look/theme'),
	confirm: async () => {
		const { canceled } = await os.confirm({ type: 'warning', title: copy.leaveTitle, text: copy.leaveText, okText: copy.leaveOk, cancelText: copy.leaveCancel });
		return !canceled;
	},
});

// 2 段目からは、ページを閉じる・読み込み直すときもブラウザーに聞かせる
useBeforeUnload(midway);

// 設定のページは RouterView の KeepAlive に残るので、外すときだけでなく隠れるときも、試すのをやめウィザード表示中フラグを下ろす
themeMoveWizardOpen.value = true;
onActivated(() => {
	themeMoveWizardOpen.value = true;
});
onDeactivated(() => {
	stopTrying();
	themeMoveWizardOpen.value = false;
});
onBeforeUnmount(() => {
	stopTrying();
	themeMoveWizardOpen.value = false;
});

function close(): void {
	closePanel();
}

async function move(): Promise<void> {
	if (!canConfirm.value || !steps.canMove.value || moving.value) return;
	if (themeMoved.value) {
		if (draftUserId != null) clearThemeMoveDraft(draftUserId);
		os.toast(copy.doneTitle);
		closePanel();
		return;
	}
	if (themeMoveInFlight.value) return;
	moving.value = true;
	themeMoveInFlight.value = true;
	failed.value = false;
	stopTrying();
	try {
		const misskeyThemes = misskey.value;
		const result = await runThemeMove({
			light: chosenOf('light'),
			dark: chosenOf('dark'),
			more: steps.state.more.flatMap(id => misskeyThemes.filter(t => t.id === id)),
			fix: steps.state.fix,
		});
		if (draftUserId != null) clearThemeMoveDraft(draftUserId);
		done.value = result;
		await nextTick();
		headingEl.value?.focus({ preventScroll: true });
	} catch (err) {
		console.error(err);
		failed.value = true;
	} finally {
		moving.value = false;
		themeMoveInFlight.value = false;
	}
}

function customize(): void {
	void settingDefs.get('themeMake')?.run?.();
}

function install(): void {
	const def = settingDefs.get('themeInstall');
	if (def != null) openPanel?.(def);
}
</script>

<style lang="scss" module>
@use '../settings-hub.scss' as hub;

.root {
	@include hub.clear;

	display: flex;
	flex-direction: column;
	gap: 18px;
	word-break: auto-phrase;
	line-break: strict;
}

.head {
	display: flex;
	align-items: center;
	gap: 10px;
}

.steps {
	display: flex;
	flex: 1;
	gap: 4px;
	min-width: 0;
	margin: 0;
	padding: 0;
	list-style: none;

	> li {
		flex: 1;
		min-width: 0;
	}
}

.stepButton {
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 5px;
	width: 100%;
	min-height: 36px;
	padding: 0 6px;
	border-radius: 18px;
	color: var(--hl-sub);
	font-size: 12px;
	font-weight: 700;

	&[aria-current="step"] {
		background: var(--hl-panel2);
		color: var(--hl-text);
	}

	&:disabled {
		opacity: .45;
	}
}

.stepMark {
	flex: none;
	display: grid;
	place-items: center;
	width: 22px;
	height: 22px;
	border-radius: 11px;
	border: 1.5px solid currentColor;
	font-size: 11px;
	font-style: normal;

	[aria-current="step"] > & {
		border-color: var(--hl-accent);
		background: var(--hl-accent);
		color: var(--hl-on-accent);
	}
}

.stepName {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.stepCount {
	display: none;
	color: var(--hl-sub);
	font-size: 12.5px;
	font-weight: 700;
}

.body {
	display: flex;
	flex-direction: column;
	gap: 16px;
	min-height: 0;
}

.title {
	margin: 0;
	font-size: 19px;
	font-weight: 800;
	text-wrap: balance;
	outline: none;
}

.lead {
	margin: -8px 0 0;
	color: var(--hl-sub);
	font-size: 13.5px;
	text-wrap: pretty;
}

.face {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
	margin: 0;
	font-size: 12px;
	font-weight: 700;
	text-align: center;

	figcaption {
		display: flex;
		align-items: baseline;
		justify-content: center;
		gap: 6px;

		small {
			overflow: hidden;
			color: var(--hl-sub);
			font-weight: 600;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
	}
}

.preview {
	display: block;
	width: 100%;
	height: auto;
	border-radius: 10px;
}

.introFaces {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 14px;
	padding: 18px;
	border-radius: 18px;
	background: var(--hl-panel);

	.face {
		flex: 0 1 120px;
	}
}

.introPair {
	display: flex;
	flex: 0 2 250px;
	gap: 10px;
	min-width: 0;
}

.introArrow {
	color: var(--hl-sub);
	font-size: 20px;
}

.cards {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 10px;
}

.card {
	@include hub.card;

	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 14px;

	> i {
		color: var(--hl-accent);
		font-size: 20px;
	}

	h3 {
		margin: 0;
		font-size: 13.5px;
		font-weight: 800;
	}

	p {
		margin: 0;
		color: var(--hl-sub);
		font-size: 12.5px;
		text-wrap: pretty;
	}
}

.note {
	display: flex;
	align-items: flex-start;
	gap: 8px;
	margin: 0;
	color: var(--hl-sub);
	font-size: 12.5px;
	text-wrap: pretty;

	> i {
		flex: none;
		margin-top: 2px;
	}
}

.pickRow {
	display: grid;
	// 見本は本物の画面なので、読める幅を取る（候補と半分ずつ）
	grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
	align-items: start;
	gap: 16px;
}

.grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
	gap: 10px;
}

.tile {
	@include hub.control;

	position: relative;
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
	padding: 5px;
	border-radius: 13px;
	background: var(--hl-panel);
	text-align: center;

	&[aria-checked="true"] {
		box-shadow: 0 0 0 2px var(--hl-accent);
	}
}

.tileName {
	overflow: hidden;
	font-size: 12px;
	font-weight: 700;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.tag {
	color: var(--hl-sub);
	font-size: 11px;
	font-weight: 600;
}

.check {
	position: absolute;
	top: 9px;
	right: 9px;
	display: grid;
	place-items: center;
	width: 22px;
	height: 22px;
	border-radius: 11px;
	background: var(--hl-panel2);
	color: transparent;
	font-size: 13px;
	font-style: normal;

	[aria-checked="true"] > & {
		background: var(--hl-accent);
		color: var(--hl-on-accent);
	}
}

.large {
	align-self: start;
	min-width: 0;
}

.switchRow {
	@include hub.card;
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 56px;
	padding: 0 16px;
	font-size: 13.5px;
	font-weight: 700;
	text-align: start;

	> span:nth-child(2) {
		flex: 1;
	}
}

.switch {
	@include hub.switch;
}

.moreHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	font-size: 13px;
	font-weight: 700;
}

.more {
	@include hub.control;

	display: inline-flex;
	align-items: center;
	align-self: center;
	gap: 6px;
	min-height: 36px;
	padding: 0 16px;
	border-radius: 18px;
	color: var(--hl-sub);
	font-size: 12.5px;
	font-weight: 700;

	&[aria-expanded="true"] > i {
		rotate: 180deg;
	}
}

.lookBar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}

.segment {
	position: relative;
	display: grid;
	grid-template-columns: repeat(var(--n, 2), 1fr);
	min-width: 200px;
	padding: 3px;
	border-radius: 21px;
	background: var(--hl-panel2);

	> button {
		@include hub.control;

		position: relative;
		min-height: 34px;
		padding: 0 14px;
		border-radius: 17px;
		color: var(--hl-sub);
		font-size: 12.5px;
		font-weight: 700;

		&[aria-checked="true"] {
			color: var(--hl-on-accent);
		}
	}
}

.knob {
	position: absolute;
	inset: 3px auto 3px 3px;
	width: calc((100% - 6px) / var(--n, 2));
	border-radius: 17px;
	background: var(--hl-accent);
	transform: translateX(calc(var(--i) * 100%));
	transition: transform .38s hub.$ease;
}

.compare {
	position: relative;
	display: grid;
}

.layer {
	grid-area: 1 / 1;
	min-width: 0;
}

.after {
	pointer-events: none;
}

// 境目の縦の線と、つまみ。線は 1 本だけで、光らせない
.line {
	position: absolute;
	inset-block: 0;
	left: var(--split);
	width: 2px;
	translate: -1px 0;
	background: var(--hl-panel);
	box-shadow: 0 0 0 1px var(--hl-line2);
	pointer-events: none;

	> i {
		position: absolute;
		top: 50%;
		left: 50%;
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		translate: -50% -50%;
		border: 1px solid var(--hl-line2);
		border-radius: 50%;
		background: var(--hl-panel);
		color: var(--hl-text);
		font-size: 17px;
	}
}

.split {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	margin: 0;
	opacity: 0;
	cursor: ew-resize;
}

.compare:has(.split:focus-visible) .line > i {
	outline: 2.5px solid var(--hl-accent);
	outline-offset: 2px;
}

.captions {
	display: flex;
	justify-content: space-between;
	gap: 12px;
	font-size: 12px;
	font-weight: 700;

	> span {
		display: flex;
		align-items: baseline;
		gap: 6px;
		min-width: 0;

		&:last-child {
			justify-content: flex-end;
			text-align: end;
		}
	}

	small {
		overflow: hidden;
		color: var(--hl-sub);
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
}

.capsule {
	display: flex;
	overflow: clip;
	border: 1px solid var(--hl-line2);
	border-radius: 20px;
	background: var(--hl-panel);

	> button {
		@include hub.control;

		display: grid;
		place-items: center;
		width: 40px;
		height: 38px;
		color: var(--hl-sub);
		font-size: 17px;

		&:focus-visible {
			outline-offset: -2.5px;
		}

		&[aria-pressed="true"] {
			background: var(--hl-accent-soft);
			color: var(--hl-accent);
		}
	}

	> button + button {
		border-left: 1px solid var(--hl-line);
	}
}

.summary {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 10px;
}

.summaryItem {
	@include hub.card;
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
	padding: 10px 12px;
	text-align: start;

	> span {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;

		small {
			color: var(--hl-sub);
			font-size: 11.5px;
			font-weight: 700;
		}

		b {
			overflow: hidden;
			font-size: 13px;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
	}

	> .ti-pencil {
		color: var(--hl-sub);
	}
}

.summaryFace {
	flex: none;
	width: 56px;
	height: auto;
	border-radius: 7px;
}

.summaryIcon {
	flex: none;
	display: grid;
	place-items: center;
	width: 56px;
	height: 42px;
	border-radius: 7px;
	background: var(--hl-panel2);
	font-size: 20px;
	font-style: normal;
}

.warn {
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding: 16px;
	border: 1.5px solid var(--st-error);
	border-radius: 18px;

	h3 {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		margin: 0;
		font-size: 14.5px;
		font-weight: 800;
		text-wrap: balance;

		> i {
			flex: none;
			margin-top: 2px;
			color: var(--st-error);
		}
	}

	> p {
		margin: 0;
		color: var(--hl-sub);
		font-size: 12.5px;
		text-wrap: pretty;
	}
}

.warnList {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 8px;
	margin: 0;
	padding: 0;
	list-style: none;

	> li {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 10px 6px;
		border-radius: 12px;
		background: var(--hl-panel);
		font-size: 12px;
		text-align: center;

		> i {
			font-size: 18px;
		}

		small {
			color: var(--hl-sub);
			font-size: 11px;
			font-weight: 700;
		}

		&[data-lost] {
			> i,
			small {
				color: var(--st-error);
			}
		}
	}
}

.irreversible {
	display: flex;
	align-items: center;
	gap: 6px;
	margin: 0;
	font-size: 12.5px;
	font-weight: 800;
}

.confirm {
	display: flex;
	align-items: center;
	gap: 10px;
	font-size: 13.5px;
	font-weight: 700;
	cursor: pointer;

	> input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}

	&:has(input:focus-visible) .box {
		outline: 2.5px solid var(--hl-accent);
		outline-offset: 2px;
	}
}

.box {
	display: grid;
	place-items: center;
	width: 22px;
	height: 22px;
	border: 1.5px solid var(--hl-line2);
	border-radius: 6px;
	color: transparent;
	font-size: 14px;

	input:checked + & {
		border-color: var(--hl-accent);
		background: var(--hl-accent);
		color: var(--hl-on-accent);
	}
}

.failed {
	display: flex;
	align-items: center;
	gap: 8px;
	margin: 0;
	color: var(--st-error);
	font-size: 13px;
	font-weight: 700;
}

.foot {
	display: flex;
	justify-content: flex-end;
	gap: 10px;
	padding-top: 6px;
}

.primary,
.secondary {
	@include hub.control;

	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	min-height: 40px;
	padding: 0 18px;
	border-radius: 20px;
	font-size: 13px;
	font-weight: 700;
}

.primary {
	background: var(--hl-accent);
	color: var(--hl-on-accent);
}

.secondary {
	background: var(--hl-panel2);
}

.danger {
	background: var(--st-error);
	color: #fff;
}

.done {
	align-items: center;
	padding: 24px 0;
	text-align: center;

	.lead {
		margin: 0;
	}
}

.doneMark {
	display: grid;
	place-items: center;
	width: 56px;
	height: 56px;
	border-radius: 28px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-size: 28px;
}

.doneFaces {
	display: flex;
	gap: 14px;

	.face {
		width: 150px;
	}
}

.doneActions {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 10px;
}

@include hub.phone {
	.steps {
		display: none;
	}

	.stepCount {
		display: block;
		margin-left: auto;
	}

	.introFaces {
		gap: 8px;
		padding: 14px 12px;
	}

	.introPair {
		gap: 6px;
	}

	.cards,
	.summary {
		grid-template-columns: minmax(0, 1fr);
	}

	.pickRow {
		grid-template-columns: minmax(0, 1fr);
	}

	.large {
		display: none;
	}

	.warnList {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
}
</style>
