<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: CTL 投稿の宛先ピッカー（world-app の TimelinePicker と同じ考え方）。
投稿するプロフィール（公開／鍵）、自分のホームへの投稿、複数のタイムラインを選ぶ。
誰が読めるかは選んだプロフィールとタイムラインの設定で決まるため、公開とは表示しない。
-->

<template>
<MkModal ref="modal" v-slot="{ type, maxHeight }" :zPriority="'high'" :preferType="'popup'" :anchorElement="anchorElement" :transparentBg="true" @click="close()" @closed="emit('closed')">
	<div :class="['_popup', $style.root, { [$style.drawer]: type === 'drawer' }]" :style="{ maxHeight: `${maxHeight ? Math.min(maxHeight, 520) : 520}px` }" role="dialog" :aria-label="destCopy.title" @click.stop>
		<section :class="$style.section">
			<h3 :class="$style.heading">{{ destCopy.profile }}</h3>
			<button
				v-for="profile in profiles" :key="profile.id" class="_button" :class="$style.row" role="radio"
				:aria-checked="postProfile === profile.id" :data-active="postProfile === profile.id || undefined" @click="setProfile(profile.id)"
			>
				<img v-if="concrntAvatarUrl(profile.avatarUrl)" :class="$style.avatar" :src="concrntAvatarUrl(profile.avatarUrl)" alt="" referrerpolicy="no-referrer"/>
				<span v-else :class="[$style.avatar, $style.fallback]" aria-hidden="true"><i class="ti ti-user"></i></span>
				<span :class="$style.label">{{ profile.name || profile.id }}<small v-if="profile.id !== 'main'">{{ profile.id }}</small></span>
				<i v-if="profile.visibility === 'restricted'" class="ti ti-lock" :class="$style.lock" :title="destCopy.locked"></i>
				<i v-if="postProfile === profile.id" class="ti ti-check" :class="$style.check"></i>
			</button>
		</section>
		<section :class="$style.section">
			<h3 :class="$style.heading">{{ destCopy.destination }}</h3>
			<button class="_button" :class="$style.row" role="checkbox" :aria-checked="postHome" :data-active="postHome || undefined" @click="setHome(!postHome)">
				<span :class="[$style.avatar, $style.fallback]" aria-hidden="true"><i class="ti ti-home"></i></span>
				<span :class="$style.label">{{ destCopy.myHome }}<small>{{ destCopyX.homeOf({ p: currentProfile?.name || postProfile }) }}</small></span>
				<i v-if="currentProfile?.visibility === 'restricted'" class="ti ti-lock" :class="$style.lock" :title="destCopy.locked"></i>
				<i :class="[postHome ? 'ti ti-square-check-filled' : 'ti ti-square', $style.check]"></i>
			</button>
			<button
				v-for="uri in candidates" :key="uri" class="_button" :class="$style.row" role="checkbox"
				:aria-checked="destinations.includes(uri)" :data-active="destinations.includes(uri) || undefined" @click="toggle(uri)"
			>
				<img v-if="concrntAvatarUrl(info[uri]?.iconUrl)" :class="$style.avatar" :src="concrntAvatarUrl(info[uri]?.iconUrl)" alt="" referrerpolicy="no-referrer"/>
				<span v-else :class="[$style.avatar, $style.fallback]" aria-hidden="true"><i class="ti ti-hash"></i></span>
				<span :class="$style.label">{{ info[uri]?.name ?? (failed.has(uri) ? destCopy.unknownName : destCopy.loading) }}</span>
				<i v-if="info[uri]?.restricted" class="ti ti-lock" :class="$style.lock" :title="destCopy.restrictedTimeline"></i>
				<i :class="[destinations.includes(uri) ? 'ti ti-square-check-filled' : 'ti ti-square', $style.check]"></i>
			</button>
			<p v-if="!candidates.length" :class="$style.note">{{ destCopy.emptyNote }}</p>
		</section>
		<p :class="$style.note"><i class="ti ti-info-circle"></i> {{ destCopy.readersNote }}</p>
		<div :class="$style.footer">
			<button v-if="!modelValue && concrntDestinationsCustomized" class="_button" :class="$style.reset" @click="resetConcrntDestinations()"><i class="ti ti-arrow-back-up"></i>{{ destCopy.resetToList }}</button>
			<button class="_button" :class="$style.done" @click="close()">{{ destCopy.done }}</button>
		</div>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { computed, onMounted, reactive, ref, useTemplateRef } from 'vue';
import type { ConcrntCrosspostTarget, ConcrntTimelineInfo } from '@/utility/concrnt/types.js';
import MkModal from '@/components/MkModal.vue';
import { concrntState, runConcrntAction } from '@/utility/concrnt/runtime.js';
import { concrntDestinations, concrntDestinationsCustomized, concrntDraft, concrntKnownTimelines, concrntPostHome, concrntPostProfile, resetConcrntDestinations } from '@/utility/concrnt/composer.js';
import { concrntAvatarUrl } from '@/utility/concrnt/media.js';
import { i18n } from '@/i18n.js';
const destCopy = i18n.ts._hata._concrnt._destinationPicker;
const destCopyX = i18n.tsx._hata._concrnt._destinationPicker;

// 旗鯖fork: コンカレントへの同時投稿。modelValue があるときは、その値だけを読み書きし、CTL の投稿欄の下書き（concrntDraft）は変えない。
const props = defineProps<{ anchorElement?: HTMLElement | null; modelValue?: ConcrntCrosspostTarget }>();
const emit = defineEmits<{ closed: []; 'update:modelValue': [value: ConcrntCrosspostTarget] }>();
const postProfile = computed(() => props.modelValue ? props.modelValue.profile : concrntPostProfile.value);
const postHome = computed(() => props.modelValue ? props.modelValue.postHome : concrntPostHome.value);
const destinations = computed(() => props.modelValue ? props.modelValue.destinations : concrntDestinations.value);

function setProfile(id: string): void {
	if (props.modelValue) emit('update:modelValue', { ...props.modelValue, profile: id });
	else concrntDraft.profile = id;
}

function setHome(value: boolean): void {
	if (props.modelValue) emit('update:modelValue', { ...props.modelValue, postHome: value });
	else concrntDraft.postHome = value;
}

const modal = useTemplateRef('modal');
const info = reactive<Record<string, ConcrntTimelineInfo | undefined>>({});
const failed = ref(new Set<string>());

const profiles = computed<{ id: string; name: string; avatarUrl?: string; visibility: string }[]>(() => concrntState.profiles.length ? concrntState.profiles : [{ id: postProfile.value, name: '', visibility: 'unknown' }]);
const currentProfile = computed(() => concrntState.profiles.find(profile => profile.id === postProfile.value));
// Keep the order stable while toggling: list communities first, then any extra destination.
// A timeline whose name cannot be read is not offered, unless it is already selected (so it can be removed).
const candidates = computed(() => [...new Set([...concrntKnownTimelines.value, ...destinations.value])]
	.filter(uri => !failed.value.has(uri) || destinations.value.includes(uri)));

function toggle(uri: string): void {
	const current = destinations.value;
	const next = current.includes(uri) ? current.filter(item => item !== uri) : [...current, uri];
	if (props.modelValue) emit('update:modelValue', { ...props.modelValue, destinations: next });
	else concrntDraft.destinations = next;
}

function close(): void { modal.value?.close(); }

onMounted(() => {
	for (const uri of candidates.value) {
		runConcrntAction(client => client.getTimelineInfo(uri)).then(value => { info[uri] = value; }, () => { failed.value = new Set([...failed.value, uri]); });
	}
});
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	width: 340px;
	max-width: calc(100vw - 24px);
	overflow-y: auto;
	overscroll-behavior: contain;
	border-radius: 16px;
	padding: 8px;
	box-sizing: border-box;
}

.drawer {
	width: 100%;
	max-width: 100%;
	border-radius: 24px 24px 0 0;
}

.section + .section {
	margin-top: 4px;
	padding-top: 4px;
	border-top: 1px solid var(--MI_THEME-divider);
}

.heading {
	margin: 6px 10px 4px;
	font-size: .78em;
	font-weight: 700;
	opacity: .6;
}

.row {
	display: flex;
	align-items: center;
	gap: 10px;
	width: 100%;
	min-height: 44px;
	padding: 6px 10px;
	box-sizing: border-box;
	border-radius: 10px;
	text-align: left;

	&:hover { background: var(--MI_THEME-buttonHoverBg); }
	&[data-active] { color: var(--MI_THEME-accent); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
}

.avatar {
	flex: none;
	width: 28px;
	height: 28px;
	border-radius: 50%;
	object-fit: cover;
}

.fallback {
	display: grid;
	place-items: center;
	background: var(--MI_THEME-buttonBg);
	color: var(--MI_THEME-fg);
	font-size: 15px;
}

.label {
	flex: 1;
	min-width: 0;
	overflow-wrap: anywhere;
	color: var(--MI_THEME-fg);

	small {
		display: block;
		font-size: .78em;
		opacity: .6;
	}
}

.lock {
	opacity: .7;
}

.check {
	flex: none;
	font-size: 1.15em;
}

.note {
	margin: 8px 10px;
	font-size: .8em;
	opacity: .7;
}

.footer {
	display: flex;
	gap: 8px;
	padding: 4px 6px 4px;
}

.reset {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 8px 10px;
	border-radius: 8px;
	font-size: .85em;

	&:hover { background: var(--MI_THEME-buttonHoverBg); }
}

.done {
	margin-left: auto;
	padding: 8px 16px;
	border-radius: 999px;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	font-weight: bold;
}
</style>
