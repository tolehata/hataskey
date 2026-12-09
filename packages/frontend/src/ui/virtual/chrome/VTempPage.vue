<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
臨時のページの中身（写しのない画面。設計 4.9・6.5.1）。VPageHost が板の入れ物へ Teleport で置く。
本物の components/MkPageWindow.vue と同じく、自分のルーター（createRouter）で輪の app の道筋を RouterView に描く。
  - 中のリンクはこのルーターで移る（DI.router）。/hatask・/hatafeed・/hatady への移りも、MkPageWindow と同じく統合した Hatask で開く。
    移った道筋は住所の形で route に出す（住所を出すかどうかは virtual.vue の data/route-flow.ts が決める）。
  - ただし行き先がアプリの板の住所（pages.ts の PAGE_PATHS。ホーム・カレンダー・Hatady・通知など）なら、中では移らず、
    VActions.openRoute でその板を開く（VAppPane と同じ）。このページの道筋はそのままで、route も出さない。置き換え（replace）は回さない。
  - 中に本物の HataGoes の外枠（pages/hatagoes.vue。設定・Apps など）が描かれても、利用者のテーマや最初のテーマ選択を出さず、
    暗いガラスに合わせた夜の見た目で描く（hataLookOverrideKey。VAppPane がペインに night と「選び済み」を渡すのと同じ値）。
  - 戻るの口（defineExpose の canGoBack・goBack。use-v-history.ts の VBoardNav）：MkPageWindow の _history_ と同じく、中の道筋の履歴を持つ。
    push で積み（moved を route より先に出す）、replace で最後を差し替える。goBack は 1 つ下ろして、1 つ前の道筋へ置き換える（route は出るが、積まない）。
    板の住所へ回したリンク（中で移らない）は積まない。
  - 閉じる口（DI.pageWindowClose。中の画面の「閉じる」）は、景色の closeTemp でこのページを閉じる（右上の × と同じ）。
  - 中の画面の題（definePage）は、窓の題にせず、板の名前にする（ringEntry の name。輪の項目を替えるのは virtual.vue）。
  - 頭の題を省く・頭を細くする合図（shouldOmitHeaderTitle・shouldHeaderThin）は渡さない。窓の頭がないので、題は中の画面が自分で出す。
見た目はほかの板と同じ暗いガラス（VDarkGlass。暗い既定のテーマの変数とガラスの層）。板の大きさは、景色と同じくホームの板（page 'home'）。
中は板いっぱいに組む（fill）。板を一時的に大きくしたとき（scene/glass-pages.js の setMax）は、中の画面も広げて組み直す。
-->

<template>
<VDarkGlass page="home" :portrait="portrait" fill>
	<div :class="c('temp-body', '_forceShrinkSpacer')">
		<RouterView :router="tempRouter"/>
	</div>
</VDarkGlass>
</template>

<script lang="ts" setup>
import { inject, provide, ref, useCssModule } from 'vue';
import { V_ACTIONS, V_WORLD } from '../inject.js';
import { pageKindOf } from '../pages.js';
import VDarkGlass from './VDarkGlass.vue';
import type { VRingEntry } from '../world-types.js';
import type { PageMetadata } from '@/page.js';
import RouterView from '@/components/global/RouterView.vue';
import { DI } from '@/di.js';
import { provideMetadataReceiver, provideReactiveMetadata } from '@/page.js';
import { createRouter } from '@/router.js';
import { hatagoesAddress, hatagoesInternalPath } from '@/utility/hatagoes-navigation.js';
import { hataLookOverrideKey } from '@/utility/hata-look.js';

const props = defineProps<{
	uid: string;
	/** 開く道筋（輪の app。アドレスバーの住所の形） */
	path: string;
	portrait: boolean;
}>();

const emit = defineEmits<{
	/** 中で道筋が移った（住所の形。始めの道筋も出す） */
	route: [path: string];
	/** 中で 1 つ進んだ（push。戻るで戻れる所が 1 つ増えた） */
	moved: [];
	/** 中の画面の題が来た（板の名前にする） */
	ringEntry: [patch: Partial<VRingEntry>];
}>();

const css = useCssModule();
/** モジュールの class と、素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const world = inject(V_WORLD, null);
const actions = inject(V_ACTIONS, null);

// 道筋は uid ごとに決まっていて変わらない（中で移るのはこのルーター。VPageHost は uid で描き分ける）ので、作るときに 1 度だけ見る
// eslint-disable-next-line vue/no-setup-props-reactivity-loss
const tempRouter = createRouter(hatagoesInternalPath(props.path) ?? props.path);
// 中のリンクから /hatask・/hatafeed・/hatady へ移るときも、統合した Hatask（シェル）で開く（MkPageWindow と同じ）
const pushTempByPath = tempRouter.pushByPath.bind(tempRouter);
const replaceTempByPath = tempRouter.replaceByPath.bind(tempRouter);
tempRouter.pushByPath = (fullPath, flag) => {
	const inner = hatagoesInternalPath(fullPath) ?? fullPath;
	const address = hatagoesAddress(inner);
	// アプリの板の住所なら、中では移らずその板を開く（輪のページへ回る。このページの道筋も route もそのまま）
	if (pageKindOf(address) != null) {
		actions?.openRoute(address);
		return;
	}
	pushTempByPath(inner, flag);
};
// 置き換えは回さない（画面が自分の道筋を整える置き換えまで板へ飛ばさない。VAppPane と同じ）
tempRouter.replaceByPath = fullPath => replaceTempByPath(hatagoesInternalPath(fullPath) ?? fullPath);

const searchMarkerOf = (path: string): string | null => path.split('#')[1] ?? null;
// eslint-disable-next-line vue/no-setup-props-reactivity-loss
const searchMarkerId = ref<string | null>(searchMarkerOf(props.path));

/** 中の道筋の履歴（MkPageWindow の _history_ と同じ形。ルーターの中の道筋） */
const trail: string[] = [tempRouter.getCurrentFullPath()];
tempRouter.addListener('push', ctx => {
	trail.push(ctx.fullPath);
	// 先に積ませてから住所を移す（積んだ前の項目に、移る前の住所が残る）
	emit('moved');
	emit('route', hatagoesAddress(ctx.fullPath));
});
tempRouter.addListener('replace', ctx => {
	trail.splice(-1, 1, ctx.fullPath);
	emit('route', hatagoesAddress(ctx.fullPath));
});
tempRouter.addListener('change', ctx => { searchMarkerId.value = searchMarkerOf(ctx.fullPath); });
tempRouter.init();

provide(DI.router, tempRouter);
provide(DI.pageWindowClose, () => world?.closeTemp(props.uid));
provide(DI.inAppSearchMarkerId, searchMarkerId);
// 中に描く HataGoes の外枠は、暗いガラスに合わせて夜の見た目・選び済みで描く（利用者の明るいテーマや最初のテーマ選択を出さない）
provide(hataLookOverrideKey, { theme: 'night', chosen: true });

const pageMetadata = ref<PageMetadata | null>(null);
/** 最後に板の名前にした題（同じ題を何度も渡さない。画面が作られたときと、KeepAlive から戻ったときに同じ題が来る） */
let namedTitle: string | null = null;
provideMetadataReceiver(getter => {
	const info = getter();
	pageMetadata.value = info;
	if (!info.title || info.title === namedTitle) return;
	namedTitle = info.title;
	emit('ringEntry', { name: info.title });
});
provideReactiveMetadata(pageMetadata);

defineExpose({
	/** 始めの道筋から動いているか */
	canGoBack: (): boolean => trail.length > 1,
	/** 1 つ前の道筋へ戻る（置き換え。積まない） */
	goBack(): void {
		if (trail.length < 2) return;
		trail.pop();
		replaceTempByPath(trail[trail.length - 1]);
	},
});
</script>

<style lang="scss" module>
/* 本物の画面（MkPageWindow の .root と同じ。地はガラスの層が透明にする） */
.temp-body {
	flex: 1 1 0;
	min-height: 0;
	position: relative;
	background: var(--MI_THEME-bg);
	--MI-margin: var(--MI-marginHalf);
}
</style>
