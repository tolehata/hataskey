<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
アプリの板の中身（設計 6.5.1。モック ui/snap-page.js の写しの代わりに、本物の画面を描く）。VPageHost が板の入れ物へ Teleport で置く。
  - Hatask の種類（ホーム・カレンダー・ToDo・きもち・ごはん・おはな）・Hatady・HataFeed は、本物の HatagoesPane（pages.ts の PAGE_PATHS の道筋）
  - 通知は、本物の pages/notifications.vue
HatagoesPane に渡す値と知らせの受け方（外枠の受け持ち・板の外へ出る道）は、お気に入りのページと共有の VAppPane に置く。
見た目はいつも夜（Night）と暗い既定のテーマで、ガラスの層をかける（VDarkGlass。Review Focus 2）。並びは板の縦横で PC とスマホを行き来する（Review Focus 4）。
Hatady・HataFeed の板だけ、上の端に外枠の置き場の帯（VAppBand）を置き、帯と中身を合わせて板の大きさにする。
ホームの板だけが、本物のホームの並び（homeV4）を読んで渡し、並べ替えを本物の保存へ渡す。
戻るの口（canGoBack・goBack。use-v-history.ts の VBoardNav）と、中で進んだ知らせ（moved）は VAppPane のものを渡す。通知の板は戻れない。
作成の口（create。＋ の追加メニューが VPageHost の createOf で引く）も VAppPane のものを渡す。
-->

<template>
<VDarkGlass :page="kind" :portrait="portrait">
	<VAppBand v-if="bandApp" ref="band" :app="bandApp" :wide="!portrait"/>
	<div v-if="pane" :class="c('pane-body')">
		<VAppPane
			ref="appPane"
			:target="pane"
			:active="active"
			:wide="!portrait"
			:homeLayout="prefs?.homeLayout.value"
			:saveHomeLayout="prefs ? saveHomeLayout : undefined"
			:hosts="band?.hosts"
			@exit="emit('exit')"
			@moved="emit('moved')"
		/>
	</div>
	<div v-else-if="kind === 'notifications'" :class="c('pane-body', '_pageContainer')">
		<!-- active を渡さないと、前もって描いた板・となりの透明な板でも、見ていない通知を既読にしてしまう -->
		<NotificationsPage :active="active"/>
	</div>
</VDarkGlass>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, inject, onMounted, useCssModule, useTemplateRef } from 'vue';
import { V_ACTIONS } from '../inject.js';
import { paneTarget } from '../pages.js';
import VDarkGlass from './VDarkGlass.vue';
import VAppBand from './VAppBand.vue';
import VAppPane from './VAppPane.vue';
import type { HataskHomeLayout } from '@/utility/hatask-home-layout.js';
import type { HatagoesApp } from '@/utility/hatagoes-catalog.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { provideMetadataReceiver } from '@/page.js';
import { useHatagoesPreferences } from '@/utility/hatagoes-preferences.js';

const NotificationsPage = defineAsyncComponent(() => import('@/pages/notifications.vue'));

const props = withDefaults(defineProps<{
	uid: string;
	kind: string;
	portrait: boolean;
	/** 輪がこの板で止まっている（HatagoesPane の active・paneActive） */
	active?: boolean;
}>(), {
	active: false,
});

const emit = defineEmits<{
	/** 中の画面が閉じた（HatagoesPane の exit）。焚き火へ戻るのは VPageHost */
	exit: [];
	/** 板の中で 1 つ進んだ（VAppPane の moved） */
	moved: [];
}>();

const css = useCssModule();
/** モジュールの class と、素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const actions = inject(V_ACTIONS, null);
/** 操作の知らせ（右上の島） */
const say = (text: string) => actions?.toast(text);

// 板の中の本物の画面の見出し（definePage）は、UI V の見出し（窓の題）へ渡さない。窓の題は本体の住所の画面が決める
// （HatagoesPane は VAppPane の中でも止めている。ここは通知の画面のため）
provideMetadataReceiver(() => {});

const pane = computed(() => paneTarget(props.kind));
const bandApp = computed(() => (pane.value?.app === 'hatady' || pane.value?.app === 'hatafeed' ? pane.value.app : null));
const band = useTemplateRef<InstanceType<typeof VAppBand>>('band');
const appPane = useTemplateRef<InstanceType<typeof VAppPane>>('appPane');

defineExpose({
	/** 最初の道筋から動いているか（ペインのない通知の板は戻れない） */
	canGoBack: (): boolean => appPane.value?.canGoBack() ?? false,
	/** 板の中で 1 つ前の道筋へ戻る */
	goBack(): void {
		appPane.value?.goBack();
	},
	/** 作成を開く（＋ の追加メニュー。外枠の create と同じ値。ペインのない通知の板では何もしない） */
	create(app: HatagoesApp, kind: string): void {
		appPane.value?.create(app, kind);
	},
});

// ホームの並び（外枠の HataGoes の設定の homeV4）。ホームの板だけが読み、並べ替えを保存する。
// 板の種類は uid ごとに決まっていて変わらない（VPageHost は uid で描き分ける）ので、作るときに 1 度だけ見る
// eslint-disable-next-line vue/no-setup-props-reactivity-loss
const prefs = props.kind === 'home' ? useHatagoesPreferences() : null;
onMounted(() => {
	if (prefs && $i) void prefs.load();
});

async function saveHomeLayout(layout: HataskHomeLayout): Promise<void> {
	// 渡すのはホームの板だけ（外枠の HatagoesPane も、渡されていなければ保存を断る）
	if (!prefs) throw new Error('Home layout cannot be saved here');
	try {
		await prefs.save('homeV4', layout);
	} catch (error) {
		say(i18n.ts._hata._hatask._shell.couldNotSaveHome);
		throw error;
	}
}
</script>

<style lang="scss" module>
/* 本物の画面（帯の下の残りを埋める。外枠の .appPane と同じく、高さは板が決める） */
.pane-body {
	flex: 1 1 0;
	min-height: 0;
	position: relative;
}
</style>
