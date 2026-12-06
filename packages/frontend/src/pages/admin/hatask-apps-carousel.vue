<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: Hatask 統合の段階④。コントロールパネル「Apps のカルーセル」（キャンバス AppsCarouselAdmin）。
スマホの Apps タブのアプリ紹介カルーセルと、統合ホームの「Server Support」の欄（ホームの支援情報カラム）を決める。
保存先は HataGoes のカルーセルと同じ設定（apps / support）。HataGoes のカルーセルの中身はここでは変えない。
-->
<template>
<PageWithHeader>
	<div :class="$style.page">
		<MkLoading v-if="loading"/>
		<div v-else-if="!draft" class="_gaps_m">
			<p role="alert">{{ appsCarouselCopy.loadFailed }}</p>
			<MkButton @click="load">{{ appsCarouselCopy.retry }}</MkButton>
		</div>
		<template v-else>
			<header :class="$style.header">
				<h1 :class="$style.h1"><span :class="$style.latin">Apps Carousel</span>{{ appsCarouselCopy.heading }}</h1>
				<span :class="$style.saveState" role="status">{{ saving ? appsCarouselCopy.saving : dirty ? appsCarouselCopy.dirty : appsCarouselCopy.saved }}</span>
				<MkButton primary :disabled="saving || !dirty" data-apps-save @click="save">{{ appsCarouselCopy.save }}</MkButton>
			</header>

			<div :class="$style.columns">
				<section :class="$style.card" :aria-label="appsCarouselCopy.slides">
					<div :class="$style.cardHead">
						<h2 :class="$style.h2">{{ appsCarouselCopy.slidesOrder }}</h2>
						<MkButton small :disabled="draft.apps.length >= HATA_APPS_CAROUSEL_MAX" data-apps-add @click="addSlide"><i class="ti ti-plus" aria-hidden="true"></i> {{ appsCarouselCopy.add }}</MkButton>
					</div>
					<p v-if="!draft.apps.length" :class="$style.note">{{ appsCarouselCopy.empty }}</p>
					<div v-for="(slide, index) in draft.apps" :key="slide.id" :class="$style.row" :data-selected="String(selected === index)">
						<span :class="$style.no">{{ index + 1 }}</span>
						<button type="button" :class="$style.pick" :aria-pressed="selected === index" @click="selected = index">
							<span :class="$style.thumb" :style="{ background: colorOf(slide.color) }" aria-hidden="true"></span>
							<span :class="$style.rowText"><b>{{ appName(slide.app) }}</b><small>{{ slide.text }}</small></span>
						</button>
						<button type="button" :class="$style.arrow" :aria-label="appsCarouselCopy.moveUp" :disabled="index === 0" @click="move(index, -1)"><i class="ti ti-chevron-up" aria-hidden="true"></i></button>
						<button type="button" :class="$style.arrow" :aria-label="appsCarouselCopy.moveDown" :disabled="index === draft.apps.length - 1" @click="move(index, 1)"><i class="ti ti-chevron-down" aria-hidden="true"></i></button>
					</div>
				</section>

				<section v-if="current" :class="[$style.card, '_gaps_m']" :aria-label="appsCarouselCopy.content">
					<div :class="$style.cardHead">
						<h2 :class="$style.h2">{{ appsCarouselCopy.content }}</h2>
						<MkButton small danger data-apps-remove @click="removeSlide"><i class="ti ti-trash" aria-hidden="true"></i> {{ appsCarouselCopy.delete }}</MkButton>
					</div>
					<MkSelect v-model="current.app" :items="appItems" data-apps-field="app">
						<template #label>{{ appsCarouselCopy.app }}</template>
					</MkSelect>
					<MkTextarea v-model="current.text" :max="HATA_APPS_CAROUSEL_LIMITS.text" data-apps-field="text">
						<template #label>{{ appsCarouselCopy.description }}</template>
					</MkTextarea>
					<div>
						<span :class="$style.label">{{ appsCarouselCopy.tone }}</span>
						<div role="radiogroup" :aria-label="appsCarouselCopy.tone" :class="$style.choices">
							<button v-for="color in HATA_APPS_CAROUSEL_COLORS" :key="color.id" type="button" role="radio" :aria-checked="current.color === color.id" :aria-label="color.name" :title="color.name" :class="$style.swatch" :style="{ background: color.color }" @click="current.color = color.id"></button>
						</div>
					</div>
					<div>
						<span :class="$style.label">{{ appsCarouselCopy.shape }}</span>
						<div role="radiogroup" :aria-label="appsCarouselCopy.shape" :class="$style.choices">
							<button v-for="shape in HATA_APPS_CAROUSEL_SHAPES" :key="shape.id" type="button" role="radio" :aria-checked="current.shape === shape.id" :class="$style.chip" @click="current.shape = shape.id">{{ shape.name }}</button>
						</div>
					</div>
					<div>
						<span :class="$style.label">{{ appsCarouselCopy.preview }}</span>
						<div :class="$style.preview"><HatagoesAppsCarousel :slides="[current]" @open="() => {}"/></div>
					</div>
				</section>

				<section :class="[$style.card, '_gaps_m']" :aria-label="appsCarouselCopy.supportColumn">
					<div :class="$style.cardHead">
						<h2 :class="$style.h2">{{ appsCarouselCopy.supportColumn }}</h2>
					</div>
					<MkSwitch v-model="draft.support.visible" data-support-column="visible">
						<template #label>{{ appsCarouselCopy.supportColumnShow }}</template>
						<template #caption>{{ appsCarouselCopy.supportColumnCaption }}</template>
					</MkSwitch>
					<div class="_gaps_s">
						<span :class="$style.label">{{ appsCarouselCopyX.communities({ HATA_SUPPORT_COMMUNITY_MAX }) }}</span>
						<div v-for="(link, index) in draft.support.community" :key="index" :class="$style.link">
							<i :class="hataCommunityIcon(link.url)" aria-hidden="true"></i>
							<MkInput v-model="link.label" :max="HATA_APPS_CAROUSEL_LIMITS.label" :aria-label="appsCarouselCopyX.communityName({ p: index + 1 })" placeholder="Discord" data-community-field="label"/>
							<MkInput v-model="link.url" type="url" :aria-label="appsCarouselCopyX.communityUrl({ p: index + 1 })" placeholder="https://" data-community-field="url"/>
							<button type="button" :class="$style.arrow" :aria-label="appsCarouselCopyX.communityRemove({ p: index + 1 })" @click="draft.support.community.splice(index, 1)"><i class="ti ti-x" aria-hidden="true"></i></button>
						</div>
						<MkButton small :disabled="draft.support.community.length >= HATA_SUPPORT_COMMUNITY_MAX" data-community-add @click="draft.support.community.push({ label: '', url: '' })"><i class="ti ti-plus" aria-hidden="true"></i> {{ appsCarouselCopy.addCommunity }}</MkButton>
					</div>
					<MkSwitch v-model="draft.support.showStatus" data-support-column="showStatus">
						<template #label>{{ appsCarouselCopy.showStatus }}</template>
						<template #caption>{{ appsCarouselCopy.showStatusCaption }}</template>
					</MkSwitch>
					<MkSwitch v-model="draft.support.benefitsButton" data-support-column="benefitsButton">
						<template #label>{{ appsCarouselCopy.perksButton }}</template>
					</MkSwitch>
				</section>
			</div>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import type { HataCarouselConfig } from '@/utility/hata-carousel.js';
import type { HataAppsCarouselApp, HataAppsCarouselColor, HataAppsExtras } from '@/utility/hata-apps-carousel.js';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import HatagoesAppsCarousel from '@/components/hatagoes/HatagoesAppsCarousel.vue';
import * as os from '@/os.js';
import { definePage } from '@/page.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { getHatagoesScreen } from '@/utility/hatagoes-catalog.js';
import { normalizeHataCarouselConfig } from '@/utility/hata-carousel.js';
import {
	HATA_APPS_CAROUSEL_APPS, HATA_APPS_CAROUSEL_COLORS, HATA_APPS_CAROUSEL_LIMITS, HATA_APPS_CAROUSEL_MAX, HATA_APPS_CAROUSEL_SHAPES,
	HATA_SUPPORT_COMMUNITY_MAX, hataAppsExtrasProblem, hataCommunityIcon, newHataAppsSlide, normalizeHataAppsExtras,
} from '@/utility/hata-apps-carousel.js';
import { i18n } from '@/i18n.js';
const appsCarouselCopy = i18n.ts._hata._admin._appsCarousel;
const appsCarouselCopyX = i18n.tsx._hata._admin._appsCarousel;

const loading = ref(true);
const saving = ref(false);
const draft = ref<HataAppsExtras | null>(null);
const savedJson = ref('');
/** 更新は HataGoes のカルーセルの中身ごと送る（変えずにそのまま返す）。 */
let base: HataCarouselConfig | null = null;
const selected = ref(0);

const dirty = computed(() => draft.value != null && JSON.stringify(draft.value) !== savedJson.value);
const current = computed(() => draft.value?.apps[selected.value] ?? null);
const appItems = HATA_APPS_CAROUSEL_APPS.map(id => ({ value: id, label: appName(id) }));

function appName(id: HataAppsCarouselApp): string {
	return getHatagoesScreen(id)?.label ?? id;
}

function colorOf(id: HataAppsCarouselColor): string {
	return HATA_APPS_CAROUSEL_COLORS.find(color => color.id === id)?.color ?? HATA_APPS_CAROUSEL_COLORS[0].color;
}

function addSlide(): void {
	const extras = draft.value;
	if (!extras || extras.apps.length >= HATA_APPS_CAROUSEL_MAX) return;
	extras.apps.push(newHataAppsSlide(extras.apps));
	selected.value = extras.apps.length - 1;
}

async function removeSlide(): Promise<void> {
	const extras = draft.value;
	const slide = current.value;
	if (!extras || !slide) return;
	const { canceled } = await os.confirm({ type: 'warning', text: appsCarouselCopyX.deleteConfirm({ p: appName(slide.app) }) });
	if (canceled) return;
	extras.apps.splice(selected.value, 1);
	selected.value = Math.max(0, Math.min(selected.value, extras.apps.length - 1));
}

function move(index: number, delta: number): void {
	const extras = draft.value;
	const to = index + delta;
	if (!extras || to < 0 || to >= extras.apps.length) return;
	const [item] = extras.apps.splice(index, 1);
	extras.apps.splice(to, 0, item);
	if (selected.value === index) selected.value = to;
}

async function load(): Promise<void> {
	loading.value = true;
	try {
		const raw = await misskeyApi('admin/hatagoes/carousel/show', {});
		base = normalizeHataCarouselConfig(raw);
		const extras = normalizeHataAppsExtras(raw);
		draft.value = extras;
		savedJson.value = JSON.stringify(extras);
		selected.value = Math.min(selected.value, Math.max(0, extras.apps.length - 1));
	} catch {
		draft.value = null;
	} finally {
		loading.value = false;
	}
}

async function save(): Promise<void> {
	const extras = draft.value;
	if (!extras || !base || saving.value) return;
	const trimmed: HataAppsExtras = { apps: extras.apps, support: { ...extras.support, community: extras.support.community.map(link => ({ label: link.label.trim(), url: link.url.trim() })) } };
	const problem = hataAppsExtrasProblem(trimmed);
	if (problem) {
		await os.alert({ type: 'warning', text: problem });
		return;
	}
	saving.value = true;
	try {
		const raw = await misskeyApi('admin/hatagoes/carousel/update', { config: { ...base, ...trimmed } });
		base = normalizeHataCarouselConfig(raw);
		const result = normalizeHataAppsExtras(raw);
		draft.value = result;
		savedJson.value = JSON.stringify(result);
	} catch (err) {
		await os.alert({ type: 'error', title: appsCarouselCopy.saveFailed, text: err instanceof Error ? err.message : String((err as { message?: string } | null)?.message ?? '') });
	} finally {
		saving.value = false;
	}
}

onMounted(load);

definePage(() => ({ title: appsCarouselCopy.title, icon: 'ti ti-apps', needWideArea: true }));
</script>

<style lang="scss" module>
.page { box-sizing: border-box; padding: 22px 28px 32px; }

.header { display: flex; align-items: center; gap: 14px; margin-bottom: 18px; flex-wrap: wrap; }
.h1 { margin: 0 auto 0 0; display: flex; flex-direction: column; gap: 2px; font-size: 14px; font-weight: 700; color: var(--MI_THEME-fgTransparentWeak); }
.latin { font-family: Righteous, sans-serif; font-weight: 400; font-size: 26px; letter-spacing: 0.02em; color: var(--MI_THEME-fg); }
.saveState { font-size: 13px; color: var(--MI_THEME-fgTransparentWeak); }

.columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; align-items: start; }

.card { box-sizing: border-box; padding: 16px; border: 1px solid var(--MI_THEME-divider); border-radius: var(--MI-radius); background: var(--MI_THEME-panel); }
.cardHead { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.h2 { margin: 0 auto 0 0; font-size: 15px; font-weight: 700; }
.note { margin: 0; font-size: 13px; color: var(--MI_THEME-fgTransparentWeak); }
.label { display: block; margin-bottom: 6px; font-size: 0.85em; color: var(--MI_THEME-fgTransparentWeak); }

.row {
	display: flex;
	align-items: center;
	gap: 6px;
	min-height: 52px;
	padding: 4px 6px;
	border-radius: 12px;

	&[data-selected='true'] { background: var(--MI_THEME-accentedBg); outline: 1px solid var(--MI_THEME-accent); }
}

.no { flex: none; width: 20px; text-align: center; font-size: 12px; color: var(--MI_THEME-fgTransparentWeak); }

.pick {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 4px;
	border: 0;
	background: transparent;
	color: inherit;
	text-align: left;
	cursor: pointer;
}

.thumb { flex: none; width: 40px; height: 28px; border-radius: 8px; }

.rowText {
	min-width: 0;
	display: flex;
	flex-direction: column;

	> b, > small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	> small { color: var(--MI_THEME-fgTransparentWeak); }
}

.arrow {
	flex: none;
	width: 32px;
	height: 32px;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--MI_THEME-fg);
	cursor: pointer;

	&:disabled { opacity: 0.4; cursor: default; }
}

.choices { display: flex; flex-wrap: wrap; gap: 8px; }

.swatch {
	width: 40px;
	height: 40px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 999px;
	cursor: pointer;

	&[aria-checked='true'] { outline: 3px solid var(--MI_THEME-accent); outline-offset: 1px; }
}

.chip {
	height: 36px;
	padding: 0 16px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 999px;
	background: transparent;
	color: var(--MI_THEME-fg);
	font-size: 13px;
	cursor: pointer;

	&[aria-checked='true'] { border-color: var(--MI_THEME-accent); background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); }
}

.preview { max-width: 358px; }

.link {
	display: grid;
	grid-template-columns: 20px minmax(0, 0.6fr) minmax(0, 1fr) 32px;
	align-items: center;
	gap: 8px;
}

.swatch:focus-visible, .chip:focus-visible, .arrow:focus-visible, .pick:focus-visible { outline: 2px solid var(--MI_THEME-focus); outline-offset: 2px; }
</style>
