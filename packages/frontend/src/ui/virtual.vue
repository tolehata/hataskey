<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
Hataskey UI V の根（設計 6.1・6.2）。main-boot.ts が、保存した UI か ?ui= が virtual のときに開く。
景色（virtual/world.js）を作って配り（V_WORLD）、部品どうしの呼び合いの口（V_ACTIONS）を配り、景色を始める。
景色の層の置き場所（#v-scene・#v-css3d・#v-capsules・#v-people・#v-chrome・#v-menus）はモック index.html の #scene・#css3d・#capsules・#people・#chrome・#menus の写し。
本物のデータと景色のつなぎ（人・マスコット・2F のロール・メニューの選択・ページの輪）は、それぞれの課題がここに足す。
共通の層（XCommon）は景色の層の外に置く（ポップアップを UI V の字と色で包まず、窓が景色の層を押せなくしても押せるように）。
-->

<template>
<div :class="[$style.root, vRootClass, viewing && $style.viewing]" @pointerdown.capture="onScenePointerDown">
	<canvas id="v-scene" ref="sceneEl" :class="$style.scene" :aria-label="sceneLabel"></canvas>
	<button v-if="viewing" ref="viewShield" type="button" :class="$style.viewShield" :aria-label="i18n.ts._hata._uiV.hataria.home" data-swipe-ignore @click.stop="world.setViewing(false)" @keydown.esc.stop="world.setViewing(false)">
		<canvas ref="viewStill" aria-hidden="true"></canvas>
	</button>
	<!-- 板の外の ×（景色が自分で閉じる臨時のページ）は、閉じている途中として覚える（data/ring-edit.ts の createClosingTemps）。
	     [拡大｜×] のカプセルを上のナビの段に出せる間は、板の外のものを隠す（data-temp-ctrl-up。VPageHost の CSS） -->
	<div id="v-css3d" ref="css3dEl" :class="[$style.layer, $style.css3d]" :data-temp-ctrl-up="tempCtrlUp || undefined" @click.capture="closingTemps.panelClick"></div>
	<!-- ガラスの板の中身（景色の CSS3D の板の入れ物 pageHost に描く。設計 6.5.1） -->
	<VPageHost ref="pageHost" :ring="ring" :floor="ringFloor" :portrait="pagePortrait" @ringEntry="onRingEntry" @route="routeFlow.tempMoved" @moved="vHistory.moved"/>
	<!-- お知らせのダイアログ（中身は景色の CSS3D の入れ物 announcementHost に描く。開くたびに作り直す） -->
	<VAnnouncementDialog
		v-if="annCurrent"
		:key="annCurrent.serial"
		:announcement="annCurrent.announcement"
		:calm="reduceMotion"
		:confirm="annFlow.confirm"
		@closing="annFlow.closing(annCurrent.serial)"
		@done="annFlow.done(annCurrent.serial)"
	/>
	<!-- 火から立ちのぼる投稿のカプセル（景色の capsuleLayer。札と広げたカードは VCapsules が描き、位置は景色が書く） -->
	<div id="v-capsules" ref="capsulesEl" :class="[$style.layer, $style.capsules]"><VCapsules :hataria="isHataria" :timeline="capsuleTimeline" :notes="capsuleNotes" :calm="reduceMotion"/></div>
	<!-- 人の層：下の入力バー（中身は本物の投稿欄。#v-people は VInputBar が持つ。モックの #people）。上の段はお知らせの帯 -->
	<VInputBar
		v-if="$i"
		ref="inputBar"
		:draftHeld="composer.floatingHolds"
		:annWanted="annWanted"
		:hataria="isHataria"
		:tourTip="tourTip.open.value"
		@tour="startCityTour"
		@closeTip="tourTip.finish"
		@posted="composer.onPosted"
	>
		<template #ann><VAnnouncementBanner :items="annBanners" @open="annFlow.open"/></template>
	</VInputBar>
	<!-- 景色の上のまわり（#v-chrome は VChrome が持つ。右上の島・カプセル・左上のカプセルの殻のあとに、ほかの部品を口に置く） -->
	<VChrome
		ref="chrome"
		:class="[$style.layer, $style.chrome]"
		:unread="bellUnread"
		:sound="soundOn"
		:floor="floor"
		:away="away"
		:announcementsRead="announcementsRead"
		:calm="reduceMotion"
		:booting="!bootDone"
		:viewing="viewing"
		:canPost="!!$i"
		:addOpen="addOpen"
		@home="onHome"
		@sound="onSound"
		@bell="onBell"
		@menu="onMenu"
		@announcements="onAnnouncements"
		@side="onSide"
		@floor="onFloorTag"
		@toast="onToast"
		@post="addFlow.toggle()"
	>
		<!-- 右上の島に浮かぶ通知（2F とメニューで切っている間は浮かべない）。「ほか N 件」は鐘と同じく一覧を開く -->
		<template #float>
			<VNotifyIsland v-if="notifyFeed" ref="notifyIsland" :incoming="notifyFeed.incoming" :floating="prefs.floating && floor !== 2" @pick="onNotifyPick" @more="onBell"/>
		</template>
		<!-- 右上の砂時計と集中タイマーの板（記録は本物の HataGoes の集中タイマー。終わったら焚き火がはぜ、記録するなら Hatady の活動の記録へ） -->
		<template #focus><VFocusTimer @done="world.stoke()" @record="onFocusRecord"/></template>
		<!-- 左上の島（ガラス・縁・胴）と、カプセルの人の所（札のあと）。一覧は島の胴に描く -->
		<template #left><VLeftIsland :calm="reduceMotion"/></template>
		<template #people>
			<VPeople v-if="mePerson" :me="mePerson" :fire="firePeople" :online="onlineCount" :onlinePeople="onlinePeople" :floor="floor" :annHeight="annBarHeight" @wave="onWave" @roster="onRoster" @person="onPersonRow"/>
		</template>
		<VPageDots :names="dotNameList" :icons="dotIconMap" :current="dotCurrent" @pick="onDotPick" @ringEdit="onRingEdit"/>
		<VSwipeTip :open="swipeTipOpen" :floor="floor" :still="reduceMotion" @close="endSwipeTip"/>
		<!-- 臨時のページの [拡大｜×]。上のナビの段に入るときだけここに出す（入らなければ板の外のカプセル） -->
		<VTempControls :open="onTempPage" :maxed="tempMaxed" @close="onTempControlsClose" @max="onTempControlsMax" @placed="v => tempCtrlUp = v"/>
		<!-- 焚き火を押すと出る選び板・吹き出し・はじめての案内と輪（状態は data/fire-flow.ts。置き場は毎コマ替わるので、入れ物ごと渡す） -->
		<VFirePicker
			ref="firePicker"
			:floor="floor"
			:open="fireOpen"
			:current="fireCurrent"
			:tipShown="fireTipShown"
			:hintShown="fireHintShown"
			:place="fireFlow.place"
			:still="reduceMotion"
			@choose="fireFlow.choose"
			@closeTip="fireFlow.endTip"
			@hover="fireFlow.setHover"
		/>
		<!-- 左メニューと操作盤（中身は左上の島の胴に描く。左メニューの後ろの幕は #v-chrome の直下） -->
		<VSideMenu ref="sideMenu" :me="mePerson" :unread="bellUnread" :announcementsUnread="!announcementsRead" @item="onSideItem"/>
		<VElevatorPanel ref="elevatorPanel" :floor="floor" :upperAllowed="upperAllowed" :calm="reduceMotion" :blocked="riding" @pick="onFloorPick"/>
		<!-- ⋯ の設定の板（中身は右上の島の胴に描く） -->
		<VMenu
			ref="menu"
			:floor="floor"
			:time="prefs.time"
			:timeMoving="timeMoving"
			:weather="prefs.weather"
			:hidden="presenceHidden"
			:floating="prefs.floating"
			:hatakyu="prefs.hatakyu"
			:roofTour="prefs.roofTour"
			:olive="prefs.olive"
			:capsuleTimeline="capsuleTimeline"
			:sound="soundOn"
			:volume="prefs.volume"
			:quality="quality"
			@setTime="onMenuTime"
			@setWeather="w => applyPrefs({ weather: w })"
			@setHidden="onMenuHidden"
			@setFloating="on => updatePrefs({ floating: on })"
			@setHatakyu="on => applyPrefs({ hatakyu: on })"
			@setRoofTour="mode => updatePrefs({ roofTour: mode })"
			@setOlive="m => applyPrefs({ olive: m })"
			@setCapsuleTimeline="onMenuCapsuleTimeline"
			@setSound="onSound"
			@setVolume="onMenuVolume"
			@setTier="t => world.setQuality(t === 'auto' ? null : { tier: t, custom: null })"
			@setItem="onMenuQualityItem"
			@resetQuality="world.setQuality(null)"
			@arrange="onArrange"
		/>
		<!-- 鐘の通知の一覧（中身は右上の島の胴に描く。閉じるは鐘そのものが ×） -->
		<VNotifySheet v-if="notifyFeed" ref="notifySheet" :feed="notifyFeed" @pick="onNotifyPick"/>
		<!-- お知らせの一覧（中身は右上の島の胴に描く。閉じるは「お知らせ」そのものが ×）。行を押すとダイアログで開く -->
		<VAnnouncementSheet v-if="announcements" ref="annSheet" :load="announcements.all" @pick="annFlow.open"/>
		<!-- ＋ の追加メニューの幕と板（口のいちばん最後＝＋ のすぐ前。開け閉めと行き先は data/add-flow.ts） -->
		<VAddSheet v-if="$i" :open="addOpen" :items="addItemsShown" :focusBack="addFocusBack" :button="chrome?.postButton ?? null" @pick="addFlow.pick" @close="addFlow.close()"/>
	</VChrome>
	<!-- 投稿のカード・プロフィールのカード（VActions.openNote・openProfile の中身）と人の小さなカード（モックの #cards） -->
	<VHatariaSeats v-if="isHataria && !away && !riding && !viewing && bootDone" :people="firePeople" :calm="reduceMotion" @info="openSeat"/>
	<VCardsLayer ref="cardsLayer" :hataria="isHataria"/>
	<!-- 手前の板の層：ほかのページの浮かぶ投稿欄（openComposer・＋）と、ページを並べる画面（モックの #menus） -->
	<div id="v-menus" :class="[$style.layer, $style.menus]">
		<VPostForm v-if="$i" ref="postForm" :draftBusyElsewhere="composer.barBusyOn" @posted="composer.onPosted" @closed="composer.onFloatingClosed"/>
		<VRingEditor :session="ringEditSession" @apply="ringEdit.apply" @close="ringEdit.close"/>
	</div>
	<!-- 画面の上の真ん中の知らせ（右上の島がまだ測れていないときの受け皿。モックの #toast） -->
	<VToastLayer ref="toastLayer"/>
	<!-- 階を移る間の幕・「読み込んでいます…」の札・動きを減らす設定の幕・読み上げ（モックの #elevator-shield など） -->
	<VElevatorLayer ref="elevatorLayer" :slowNote="rideSlowNote" :lintelY="rideLintelY" :veil="rideVeil" @skip="world.skipRide()"/>
	<!-- 調べる板（開発のときだけ、?debug=1 で出す。モックの #debug） -->
	<component :is="VDebug" v-if="VDebug" :upperAllowed="upperAllowed" @lowSpec="lowSpecFlow.debugShow()" @setUpper="setUpper"/>
	<VBootScreen v-if="!bootDone" :floor="boot.floor" :failure="failure" @done="bootDone = true"/>
	<VDeviceLost v-if="deviceLost"/>
	<VRendererFailed v-else-if="failure" :message="failure.message"/>
	<!-- 低スペックの警告（起動の画面の上にも出す。いつ出すか・選んだあとは data/low-spec-flow.ts） -->
	<VLowSpecDialog v-if="lowSpecDialog" :key="lowSpecDialog.serial" :calm="reduceMotion" @choose="lowSpecFlow.choose" @done="lowSpecFlow.done(lowSpecDialog.serial)"/>
</div>
<XCommon/>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, provide, reactive, ref, shallowRef, toRaw, useTemplateRef, watch } from 'vue';
import { instanceName } from '@@/js/config.js';
import XCommon from './_common_/common.vue';
import { createWorld } from './virtual/world.js';
import { waitForRoofTour } from './virtual/logic/roof-tour-idle.js';
import { useTourTip } from './virtual/data/tour-tip.js';
import { escStack } from './virtual/esc.js';
import { savePrefs } from './virtual/logic/prefs.js';
import { customize } from './virtual/logic/quality.js';
import { loadBootPrefs } from './virtual/data/boot-floor.js';
import { pageLabel } from './virtual/chrome/page-names.js';
import { announceArrive, announceStart, failText, roleLostText } from './virtual/data/floor-texts.js';
import { vStorage } from './virtual/data/prefs.js';
import { initialHidden, toPerson, usePresence } from './virtual/data/presence.js';
import { fetchOnlineUsers, useOnlineCount } from './virtual/data/online.js';
import { loadAvatarImage } from './virtual/data/avatar.js';
import { loadMascotArt } from './virtual/data/mascot.js';
import { createCapsuleFeed } from './virtual/data/capsule-feed.js';
import { createCapsuleNotes } from './virtual/data/capsule-notes.js';
import { useComposer } from './virtual/data/composer.js';
import { isRingTimeline, pruneTimelineChoices } from './virtual/data/timeline-tabs.js';
import { Throttle } from './virtual/logic/presence.js';
import { dotOrder, ringAnchor, savedRing, setEntry } from './virtual/logic/page-ring.js';
import { createSwipeTipGate, loadSwipeTipSeen, saveSwipeTipSeen } from './virtual/logic/swipe-tip.js';
import { dotIcons, dotNames } from './virtual/chrome/page-dots.js';
import { measurePageRoom } from './virtual/chrome/page-room.js';
import { useNotifyFeed } from './virtual/data/notify-feed.js';
import { useAnnouncements } from './virtual/data/announcements.js';
import { useAnnouncementFlow } from './virtual/data/announcement-flow.js';
import { useFireFlow } from './virtual/data/fire-flow.js';
import { openSideMenuItem } from './virtual/data/side-menu.js';
import { createRouteFlow, installNavHook } from './virtual/data/route-flow.js';
import { createClosingTemps, ringAfterEdit, useRingEdit } from './virtual/data/ring-edit.js';
import { createPrefsWriter, liveV } from './virtual/data/live.js';
import { useAddFlow } from './virtual/data/add-flow.js';
import { useLowSpecFlow } from './virtual/data/low-spec-flow.js';
import { useWelcomeGreeting } from './virtual/data/welcome-greeting.js';
import { openUiSetup } from './virtual/open-ui-setup.js';
import { createTempPageEsc, listenEsc } from './virtual/esc.js';
import { useVHistory } from './virtual/use-v-history.js';
import { createChromeHide } from './virtual/chrome/chrome-hide.js';
import { vRootClass } from './virtual/glass/index.js';
import { applyDarkDocument } from './virtual/glass/dark-document.js';
import { V_ACTIONS, V_LEFT_ISLAND, V_WORLD, createVActions, createVLeftIsland, registerActions } from './virtual/inject.js';
import VBootScreen from './virtual/chrome/VBootScreen.vue';
import VDeviceLost from './virtual/chrome/VDeviceLost.vue';
import VRendererFailed from './virtual/chrome/VRendererFailed.vue';
import VPageDots from './virtual/chrome/VPageDots.vue';
import VSwipeTip from './virtual/chrome/VSwipeTip.vue';
import VTempControls from './virtual/chrome/VTempControls.vue';
import VChrome from './virtual/chrome/VChrome.vue';
import VLeftIsland from './virtual/chrome/VLeftIsland.vue';
import VPeople from './virtual/chrome/VPeople.vue';
import VSideMenu from './virtual/chrome/VSideMenu.vue';
import VElevatorPanel from './virtual/chrome/VElevatorPanel.vue';
import VMenu from './virtual/chrome/VMenu.vue';
import VNotifyIsland from './virtual/chrome/VNotifyIsland.vue';
import VNotifySheet from './virtual/chrome/VNotifySheet.vue';
import VToastLayer from './virtual/chrome/VToastLayer.vue';
import VElevatorLayer from './virtual/chrome/VElevatorLayer.vue';
import VHatariaSeats from './virtual/chrome/VHatariaSeats.vue';
import VCardsLayer from './virtual/chrome/VCardsLayer.vue';
import VInputBar from './virtual/chrome/VInputBar.vue';
import VPostForm from './virtual/chrome/VPostForm.vue';
import VAnnouncementBanner from './virtual/chrome/VAnnouncementBanner.vue';
import VAnnouncementDialog from './virtual/chrome/VAnnouncementDialog.vue';
import VAnnouncementSheet from './virtual/chrome/VAnnouncementSheet.vue';
import VCapsules from './virtual/chrome/VCapsules.vue';
import VFirePicker from './virtual/chrome/VFirePicker.vue';
import VPageHost from './virtual/chrome/VPageHost.vue';
import VRingEditor from './virtual/chrome/VRingEditor.vue';
import VAddSheet from './virtual/chrome/VAddSheet.vue';
import VFocusTimer from './virtual/chrome/VFocusTimer.vue';
import VLowSpecDialog from './virtual/chrome/VLowSpecDialog.vue';
import type * as Misskey from 'cherrypick-js';
import type { LiveV } from './virtual/data/live.js';
import type { VOnlineUser } from './virtual/data/online.js';
import type { SideMenuButton } from './virtual/data/side-menu.js';
import type { PageMetadata } from '@/page.js';
import type { PostFormProps } from '@/types/post-form.js';
import type { VCapsuleTimeline, VFloor, VPerson, VPrefs, VQualityState, VQualityValues, VRingEntry, VWorldEvents } from './virtual/world-types.js';
import { provideMetadataReceiver, provideReactiveMetadata } from '@/page.js';
import { mainRouter } from '@/router.js';
import { DI } from '@/di.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
import * as os from '@/os.js';
import { useStream } from '@/stream.js';
import { fetchMutedUsers, isMutedUser } from '@/utility/muted-users.js';
import { registerWelcomeBackSink } from '@/utility/welcome-back-display.js';

// ── 景色と、部品どうしの呼び合いの口（ずっと同じ物を配る。中身は各部品が registerActions で入れる） ──
const world = createWorld();
const actions = createVActions(world);
provide(V_WORLD, world);
provide(V_ACTIONS, actions);
// 本物の画面を開く口（輪のページ・臨時のページ）と住所の決まり。直接開いた道筋も、景色の最初の輪が届いたら開く（data/route-flow.ts）
const routeFlow = createRouteFlow({ world, initialPath: mainRouter.getCurrentFullPath() });
const unregisterRoute = registerActions(actions, { openRoute: routeFlow.openRoute });
// ブラウザの戻るの順（層・板の中の 1 つ前・焚き火。use-v-history.ts）。板の口は VPageHost が uid で引く
const pageHost = useTemplateRef<InstanceType<typeof VPageHost>>('pageHost');
const vHistory = useVHistory({ world, board: uid => pageHost.value?.navOf(uid) ?? null, syncAddress: routeFlow.syncAddress });
// 左上の島の口（ずっと同じ物を配る。中身は VLeftIsland が入れ、人の一覧・左メニュー・操作盤が胴の置き場を頼む）
const leftIsland = createVLeftIsland();
provide(V_LEFT_ISLAND, leftIsland);

// ── ページの見出し（UI S の hataskey3.vue と同じ） ──
const pageMetadata = ref<PageMetadata | null>(null);

function restoreHomeMetadata() {
	pageMetadata.value = { title: instanceName, icon: 'ti ti-home' };
	window.document.title = instanceName;
}

watch(() => mainRouter.currentRoute.value.path, path => {
	if (path === '/') restoreHomeMetadata();
}, { immediate: true, flush: 'post' });

provide(DI.router, mainRouter);
provideMetadataReceiver((metadataGetter) => {
	if (mainRouter.currentRoute.value.path === '/') {
		restoreHomeMetadata();
		return;
	}
	pageMetadata.value = metadataGetter();
	if (pageMetadata.value) {
		window.document.title = `${pageMetadata.value.title} | ${instanceName}`;
	}
});
provideReactiveMetadata(pageMetadata);

// ── 起動 ──
// 低スペックの警告（設計 4.8）。起動の前には出さず、景色を読み込んで猶予をおいてから、使っている間の景色の lowSpec で出す（前に警告を出した端末も同じ）
const lowSpecFlow = useLowSpecFlow({ world, storage: vStorage, openUiSetup });
const lowSpecDialog = lowSpecFlow.dialog;
// 調べる板（開発のとき＝_DEV_ だけ、?debug=1 で出す）。本番の束に入らないよう、_DEV_ の枝の中で読む
const VDebug = _DEV_ && new URLSearchParams(window.location.search).get('debug') === '1' ? defineAsyncComponent(() => import('./virtual/chrome/VDebug.vue')) : null;

const boot = loadBootPrefs($i?.policies.canUseHatabonfireUpperFloor === true);
/** 画面に出ている階。サーバーの入室通知に先立ち、扉の向こうで切り替わる。 */
const floor = ref<VFloor>(boot.floor);
const isHataria = computed(() => floor.value === 3);
const sceneLabel = computed(() => {
	const T = i18n.ts._hata._uiV;
	return isHataria.value ? T.hataria.sceneLabel : floor.value === 2 ? T.people.places.upper : T.sceneLabel;
});
const bootDone = ref(false);
const failure = shallowRef<VWorldEvents['rendererFailed'] | null>(null);
world.events.on('rendererFailed', f => { failure.value = f; });
// 描き手の装置を失った（景色は止まり戻らない）。窓で知らせる。起動の失敗も同時に出ていたら、こちらだけを出す
const deviceLost = shallowRef<VWorldEvents['deviceLost'] | null>(null);
world.events.on('deviceLost', l => { deviceLost.value = l; });

// ── 一緒に火を囲む人（設計 6.7） ──
// ストリームの集まりの人を、景色の椅子（setPeople）に渡す。顔の絵は loadAvatarImage で読み、届いたら image を付けてもう一度渡す（読めない人は作った顔のまま）。
// ミュートの一覧は起動のときに読む（本体と同じ utility/muted-users.ts。mute/list を 100 件ずつ 500 件まで。
// 読めなければ空のまま）。一覧は反応する値なので、届いたら・あとでミュートを変えたら others が作り直される。
/** この画面の居場所の階と「姿を見せずに過ごす」（最初は hideOnlineStatus から。保存しない）。階は着いた階に合わせる（下の操作盤のつなぎ）。姿は ⋯ の設定の板（下のメニューのつなぎ）が替える */
const presenceFloor = ref<VFloor>(boot.floor);
const presenceHidden = ref($i ? initialHidden($i) : false);
const presence = $i ? usePresence({ stream: useStream(), me: $i, floor: presenceFloor, hidden: presenceHidden, muted: isMutedUser }) : null;
if ($i) void fetchMutedUsers();
/** 景色に渡した人の並び（顔の絵が読めた人には image が付く）。左上の人の所の顔と「この火」の人 */
const firePeople = shallowRef<VPerson[]>([]);
if (presence) {
	/** 最後に人を渡した階。集まりの階が変わったら（階を移った・2F に入れなくなった）、前の階の椅子を空ける */
	let peopleFloor: VFloor | null = null;
	/** 読んだ（読んでいる）顔の絵。人の id ごとに、読んだときの avatarUrl と一緒に覚える（同じものは読み直さない） */
	const avatars = new Map<string, { url: string | null; image: HTMLImageElement | null }>();

	/** いまの人の並びに、読めた顔の絵を付けて景色に渡す。いなくなった人の分は捨てる */
	function publishPeople() {
		const room = presence!.roomFloor.value;
		// 到着と入室の通知はどちらが先でもよい。別の階の名札や読み込み中の顔は引き継がない。
		if (peopleFloor != null && (peopleFloor !== room || peopleFloor !== floor.value || peopleFloor !== presenceFloor.value)) {
			world.setPeople(peopleFloor, []);
			peopleFloor = null;
			firePeople.value = [];
			avatars.clear();
		}
		if (room == null || room !== floor.value || room !== presenceFloor.value) return;
		const others = presence!.others.value;
		const ids = new Set(others.map(p => p.id));
		for (const id of avatars.keys()) if (!ids.has(id)) avatars.delete(id);
		const next: VPerson[] = others.map(p => {
			let entry = avatars.get(p.id);
			if (entry == null || entry.url !== p.avatarUrl) {
				const mine = { url: p.avatarUrl, image: null as HTMLImageElement | null };
				entry = mine;
				avatars.set(p.id, mine);
				loadAvatarImage(p).then(image => {
					// 読んでいる間に帰った・絵が替わった・画面を閉じたなら、使わない
					if (disposed || image == null || avatars.get(p.id) !== mine) return;
					mine.image = image;
					publishPeople();
				}).catch(() => {});
			}
			return entry.image ? { ...p, image: entry.image } : p;
		});
		peopleFloor = room;
		world.setPeople(room, next);
		firePeople.value = next;
	}

	watch([presence.others, presence.roomFloor, floor, presenceFloor], publishPeople);
	presence.waves.on('waved', ({ userId }) => {
		if (presence.roomFloor.value === floor.value && presenceFloor.value === floor.value) world.wave(userId);
	});
}

// ── 火から立ちのぼる投稿（設計 6.6 行 1） ──
// 選んだタイムライン（起動のときは覚えの値。焚き火を押す・選び板・⋯ のメニューで切り替える。下の fireFlow）の投稿を絞って景色に渡す。待ちの列と間合いは景色の中。
// 使えないタイムライン（LTL・GTL を許していないサーバー）でも、つなぐだけはつなぐ（サーバーが断るので、何も立ちのぼらない）。
/** 火から湧くタイムライン。変えたら景色の間合い・待ちを切り替える */
const capsuleTimeline = ref<VCapsuleTimeline>(boot.prefs.capsuleTimeline);
/**
 * タイムラインのページを開いている間は true（届いた投稿を捨て、ためない。下の syncCapsulesPaused が今のページの輪の項目で決める）。
 * 景色の側は自分でページの近さを見てカプセルを止める（world.js の setCapsulesPaused）。2F では景色が上げず、CSS（html.floor-2）も隠す
 */
const capsulesPaused = ref(false);
/** カプセルの本物の投稿の控え（広げたカード・カードで開くが使う）。渡す投稿と、送った自分の投稿（下の composer）を入れる */
const capsuleNotes = createCapsuleNotes();
const capsuleFeed = $i
	? createCapsuleFeed({ stream: useStream(), timeline: capsuleTimeline, me: $i, paused: capsulesPaused, muted: isMutedUser, onCapsule: (n, note) => {
		capsuleNotes.put(note);
		world.emitCapsule(n);
	} })
	: null;
watch(capsuleTimeline, id => world.setCapsuleTimeline(id));

// ── 下のページの点（設計 6.5。モック main.js の dots） ──
// 輪（ringChanged）と今のページ（pageChanged）を景色から受ける。点の並びは dotOrder（左端が焚き火の左どなり）。
const ring = ref<VRingEntry[]>([]);
const ringFloor = ref<VFloor>(boot.floor);
/** 今のページの輪の番号 */
const pageIndex = ref(0);
/** 今のページ（行き先）が臨時のページか。臨時のページの × を板の外に置く場所を、板を置いてよい範囲から取る（syncPageRoom） */
const onTempPage = ref(false);
/** 今のページ（行き先）の臨時のページの uid（臨時でなければ null） */
const tempUid = ref<string | null>(null);
/** 大きくしている臨時のページ（景色の tempMaxChanged で覚え、輪から抜けたら忘れる） */
const maxedTemps = ref<ReadonlySet<string>>(new Set());
const tempMaxed = computed(() => tempUid.value != null && maxedTemps.value.has(tempUid.value));
/** [拡大｜×] のカプセルを上のナビの段に置けるか（VTempControls が測る）。置ければ板の上に × の場所を取らず、板の外のカプセルを隠す */
const tempCtrlUp = ref(false);

function setTempTarget(entry: VRingEntry | undefined) {
	onTempPage.value = entry?.temp === true;
	tempUid.value = entry?.temp === true ? entry.uid : null;
}

world.events.on('tempMaxChanged', ({ uid, maxed }) => {
	const next = new Set(maxedTemps.value);
	if (maxed) next.add(uid);
	else next.delete(uid);
	maxedTemps.value = next;
});

function onTempControlsClose() {
	if (tempUid.value != null) closingTemps.closeTemp(tempUid.value);
}

function onTempControlsMax() {
	if (tempUid.value != null) world.setTempMax(tempUid.value, !tempMaxed.value);
}

world.events.on('ringChanged', r => {
	setTempTarget(r.ring[r.index]);
	if ([...maxedTemps.value].some(uid => !r.ring.some(entry => entry.uid === uid))) maxedTemps.value = new Set([...maxedTemps.value].filter(uid => r.ring.some(entry => entry.uid === uid)));
	ring.value = r.ring;
	ringFloor.value = r.floor;
	pageIndex.value = r.index;
	syncCapsulesPaused();
	// 輪から外れたタイムラインのページで選んでいたリストなどは、もう使わない
	pruneTimelineChoices(vStorage, r.floor, r.ring);
});
world.events.on('pageChanged', p => {
	setTempTarget(ring.value.find(entry => entry.uid === p.targetUid));
	pageIndex.value = p.index;
	syncCapsulesPaused();
});

/**
 * 板の中身が、その板の輪の項目を書き換える（タイムラインのページの tl。VPageHost の ringEntry）。
 * 景色へは world.setRing（今の階ならすぐ組み直し、次にその階に着いたときの輪にもする）、端末へはその階の輪（pages / pagesUpper。
 * 臨時のページは覚えない savedRing。モックの applyRing と同じ）。tl に書けるのは基本の 6 つとトレンドだけ
 */
function onRingEntry(uid: string, patch: Partial<VRingEntry>) {
	// 臨時のページの名前（中の画面の題）は、景色の輪の名前だけ替える（臨時のページは端末に覚えない）
	if ('name' in patch) {
		routeFlow.rename(uid, patch.name ?? '');
		return;
	}
	if ('tl' in patch && !isRingTimeline(patch.tl)) return;
	const floor = ringFloor.value;
	const next = setEntry(ring.value, uid, patch) as VRingEntry[];
	const before = ring.value.find(entry => entry.uid === uid);
	const after = next.find(entry => entry.uid === uid);
	if (!before || JSON.stringify(before) === JSON.stringify(after)) return;
	writeRing(floor, next);
}

/** 輪を書く：景色へ渡し（world.setRing）、端末にその階の輪として覚える（板の中身の ringEntry と、ページを並べる画面の ✓） */
function writeRing(floor: VFloor, next: VRingEntry[]) {
	world.setRing(floor, next);
	updatePrefs(floor === 2 ? { pagesUpper: savedRing(next) as VRingEntry[] } : { pages: savedRing(next) as VRingEntry[] });
}

/** 今のページがタイムラインの間は、火から立ちのぼる投稿を止める（Task 13 の申し送り） */
function syncCapsulesPaused() {
	capsulesPaused.value = ring.value[pageIndex.value]?.kind === 'timeline';
}

// 板の並び（縦長・横長）。板の中の本物の画面が PC とスマホの並びを行き来する（VPageHost）
const pagePortrait = ref(false);
world.events.on('layoutChanged', l => { pagePortrait.value = l.portrait; });

const viewing = ref(false);
const dotNameList = computed(() => dotNames(ring.value, ringFloor.value));
const dotIconMap = computed(() => dotIcons(ring.value, ringFloor.value));
const dotCurrent = computed(() => dotOrder(ring.value.length).indexOf(pageIndex.value));

/** 点を押す：近い向きに回ってそのページへ。なぞりの案内も済ませる */
function onDotPick(k: number) {
	const uid = ring.value[dotOrder(ring.value.length)[k]]?.uid;
	if (uid != null) world.goToPage(uid);
	endSwipeTip();
}

/** 点を長押しした・メニューの「ページを並べる」を押した回数（ページを並べる画面を開く知らせ。下の ringEdit がこれを見て開く） */
const ringEditRequests = ref(0);
/** 開く頼みの元（閉じたらフォーカスを返す所。長押しした点・⋯ のボタン） */
let ringEditOpener: HTMLElement | null = null;

function onRingEdit(opener: HTMLElement | null = null) {
	ringEditOpener = opener;
	ringEditRequests.value++;
}

/** メニューの「ページを並べる」（メニューは自分で閉じる。閉じたあとは ⋯ へフォーカスを返す） */
function onArrange() {
	onRingEdit(chrome.value?.menuButton ?? null);
}

// ── ページを並べる画面（設計 6.4。モック main.js の openRingEditorUI。開け閉めと決めたあとの輪は data/ring-edit.ts、画面は VRingEditor） ──
// 閉じている途中の臨時のページ（景色は外に出さないので、Vue から見える閉じ方を覚える。Esc の受け手（下の tempPageEsc）と板の右上の ×）
const closingTemps = createClosingTemps({ world });
// 開いたまま扉が閉まり始めた・階が変わったら、決めずに閉じる。扉の聞き手（下の rideStarted）より先に聞き、扉が閉まる前の焦点を開いた元へ戻しておく
const ringEdit = useRingEdit({
	world,
	ring: () => ring.value,
	floor: () => ringFloor.value,
	current: () => ring.value[pageIndex.value]?.uid ?? null,
	closing: closingTemps,
	write: writeRing,
	// メニューの「ページを並べる」はメニューが自分で閉じる。点の長押しで開くときに開いていたら閉じる（モックの menu?.close(false)）
	closeMenu: () => menu.value?.close(false),
});
const ringEditSession = ringEdit.session;
watch(ringEditRequests, () => ringEdit.open(ringEditOpener), { flush: 'sync' });

// ── ＋ の追加メニュー（設計 4.6。モック main.js の pickAdd・createAddSheet。開け閉めと行き先は data/add-flow.ts、板は VAddSheet） ──
// ノートは浮かぶ投稿欄、ほかはそのページへ回って、着いた板の作成の口（VPageHost の createOf）へ本物の作成を渡す
const addFlow = useAddFlow({
	world,
	ring: () => ring.value,
	current: () => ring.value[pageIndex.value]?.uid ?? null,
	openComposer: () => actions.openComposer(),
	openRoute: path => actions.openRoute(path),
	create(uid, app, kind) {
		const create = pageHost.value?.createOf(uid);
		if (!create) return false;
		create(app, kind);
		return true;
	},
});
const addOpen = addFlow.open;
const addItemsShown = addFlow.items;
const addFocusBack = addFlow.focusBack;

// ── 焚き火のページの「左右にスワイプ」の案内（設計 6.5。モック main.js の swipeTip・swipeGate） ──
// 景色のコマ（frame）ごとに門（logic/swipe-tip.js）を進める。焚き火の正面に止まり、ほかの案内がない状態が少し続いたら一度だけ出す。
// 自分でページを動かした・点を押した・閉じた・焚き火から離れたら、済ませる（この端末に覚え、もう出さない）。
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const systemReduced = ref(motionQuery.matches);
const syncMotion = () => { systemReduced.value = motionQuery.matches; };
motionQuery.addEventListener('change', syncMotion);
onBeforeUnmount(() => motionQuery.removeEventListener('change', syncMotion));
const reduceMotion = computed(() => systemReduced.value || (prefer.r.animation?.value ?? prefer.s.animation) === false);
const swipeGate = createSwipeTipGate({ seen: loadSwipeTipSeen(vStorage) });
const swipeTipOpen = ref(false);
const tourTip = useTourTip(vStorage);
const tourFirst = computed(() => !!$i && isHataria.value && tourTip.pending.value);
/** 階を移る間（起動の扉も）は出し始めない（扉の奥で出て、開いた途端に現れないように。着いてから待ち直す） */
const rideTo = ref<VFloor | null>(null);
const riding = computed(() => rideTo.value !== null);
world.events.on('rideStarted', r => { rideTo.value = r.to; });
world.events.on('rideEnded', () => { rideTo.value = null; });

function endSwipeTip() {
	if (swipeGate.state === 'done') return;
	if (swipeGate.done() === 'showing') swipeTipOpen.value = false;
	saveSwipeTipSeen(vStorage);
}

// 初期設定、お知らせ、歓迎の表示が終わってから、双眼鏡 → スワイプ → 水面（焚き火）の順にする。
// 操作中は待ち直す。表示済みになれば案内のための DOM 検索もタイマーもいらない。
const guideBusy = computed((): boolean => annFlow.blocking.value || annCurrent.value != null ||
	riding.value || viewing.value || lowSpecDialog.value != null || failure.value != null || deviceLost.value != null ||
	os.popups.value.length > 0 || !!chrome.value?.islandBusy || !!toastLayer.value?.busy ||
	!!inputBar.value?.expanded || !!postForm.value?.isOpen || addOpen.value || fireOpen.value || rosterOpen.value || ringEditSession.value != null);

world.events.on('frame', f => {
	if (swipeGate.state === 'done' && !tourFirst.value) return;
	const busy = f.dim > 0.01 || guideBusy.value || escStack.size > 0 || window.document.hidden;
	if (tourFirst.value) {
		tourTip.update(f.dt, !busy && bootDone.value && !away.value && !swipeTipOpen.value && !fireTipShown.value &&
			f.onFire >= 0.98 && !!inputBar.value?.barVisible && !chromeHide.hidden);
		return;
	}
	if (swipeGate.update(f.dt, { onFire: f.onFire, blocked: busy })) swipeTipOpen.value = true;
	// 案内を出している間に焚き火のページから離れたら（どの方法でも）、閉じる
	if (swipeGate.state === 'showing' && f.onFire < 0.6) endSwipeTip();
});
world.events.on('pageSwiped', endSwipeTip);

// ── 右上のカプセルと島・左上のカプセルの殻（設計 6.4。モック main.js の chrome・notifications のつなぎ） ──
// 殻（VChrome）は形と開け閉めだけを持ち、押したことを知らせる。ここは本物の値（未読・音・階・お知らせ）を渡し、知らせを景色へつなぐ。
// 通知（useNotifyFeed）とお知らせ（useAnnouncements）はここで 1 つずつ作る。浮かぶ通知（VNotifyIsland。#float の口）と鐘の一覧の板（VNotifySheet）、
// お知らせの板（Task 21）は、ここで作った物を受け取って使う（つなぎを二重にしない。作ると標準の通知トーストは止まる）。
// 浮かべるのはメニューの「通知を空間に浮かべる」が入っていて 1F にいる間（モック main.js の setFloating(prefs.floating && !up)）。
const notifyFeed = $i ? useNotifyFeed() : null;
const announcements = $i ? useAnnouncements() : null;
const bellUnread = computed(() => notifyFeed?.unread.value ?? 0);
/** お知らせを全部読んだか（R25：読んだら、鐘の左に「お知らせ」を出す） */
const announcementsRead = computed(() => (announcements?.unread.value.length ?? 0) === 0);
// お知らせの帯（入力バーの上の段）・ダイアログのつなぎ（列・最初の 4.5 秒・既読）。作っている間は共通のお知らせダイアログを止める
const annFlow = useAnnouncementFlow({ feed: announcements, world, toast: text => actions.toast(text) });
const { banners: annBanners, annWanted, current: annCurrent } = annFlow;

// ── 焚き火の選び板・はじめての案内（設計 6.6。モック main.js 1026〜1060・1276〜1293・1423〜1437・1662・1860〜1878 行） ──
// 焚き火を押す（fireTap）・板の札・⋯ のメニューで火から湧くタイムラインを切り替え、覚える（capsuleTimeline を見ている watch が setCapsuleTimeline を呼ぶ）。
// 状態と毎コマの決まり（閉じる・案内の門・置き場）は data/fire-flow.ts。景色の空いた所の押しと板の外の押しは、下の「景色の空いた所の押し」の所でつなぐ。
// 景色のコマの聞き手は、なぞりの案内（swipeGate）とお知らせ（annFlow）のあとに付く（同じコマの済んだ・開いたを見る。モックと同じ順）。
const fireFlow = useFireFlow({
	world,
	storage: vStorage,
	current: capsuleTimeline.value,
	switchTo: id => {
		capsuleTimeline.value = id;
		updatePrefs({ capsuleTimeline: id });
	},
	swipeDone: () => swipeGate.state === 'done',
	annBlocking: () => tourFirst.value || guideBusy.value || escStack.size > 0,
	annDialogOpen: () => annFlow.dialogOpen.value,
});
// 置き場（fireFlow.place）は毎コマ替わるので、取り出さずに入れ物ごと渡す（テンプレートで値に開くと、VChrome が毎コマ描き直す）
const { pickerOpen: fireOpen, current: fireCurrent, tipShown: fireTipShown, hintShown: fireHintShown } = fireFlow;
const firePicker = useTemplateRef<InstanceType<typeof VFirePicker>>('firePicker');

/**
 * 押した通知の先へ（浮かぶ札・鐘の一覧の行。行き先は useNotifyFeed の target）。投稿は投稿のカード、人は人のカード、
 * Hatask は輪にあるそのページへ回り、なければ本物の Hatask の画面（通知の Hatask の道筋か /hatask）。ほかは本物の画面
 */
function onNotifyPick(n: Misskey.entities.Notification) {
	if (!notifyFeed) return;
	const t = notifyFeed.target(n);
	if (t.kind === 'note') actions.openNote(t.noteId);
	else if (t.kind === 'user') actions.openProfile(t.userId);
	else if (t.kind === 'route') actions.openRoute(t.path);
	else {
		const entry = ring.value.find(page => page.kind === t.pageKind);
		const link = (n as { link?: string | null }).link;
		if (entry) actions.goToPage(entry.uid);
		else actions.openRoute(link != null && /^\/hatask(?:[/?#]|$)/.test(link) ? link : '/hatask');
	}
}

/** 端末に覚えたメニューの選択。変えたら vStorage に書く */
const prefs = reactive(boot.prefs) as VPrefs;

const writePrefs = createPrefsWriter();

/** 覚えを一部だけ変えて書く。ほかのタブや設定の画面で変えた値は消さない */
function updatePrefs(patch: Partial<VPrefs>) {
	writePrefs(prefs, patch);
	Object.assign(prefs, patch);
}

const soundOn = ref(prefs.sound);

// 読み込めなかった階を次回のために残す。起動の扉がない「動きを減らす」場合にも知らせる。
let bootNotice: string | null = null;
watch([bootDone, riding], ([ready, moving]) => {
	if (!ready || moving || bootNotice == null) return;
	elevatorLayer.value?.say(bootNotice);
	elevatorPanel.value?.showNotice(bootNotice);
	bootNotice = null;
}, { flush: 'post' });

let revokedOnWayToRoof = false;
/** 到着時に居場所も新しい階へ移す */
world.events.on('floorArrived', a => {
	revokedOnWayToRoof = false;
	floor.value = a.floor;
	presenceFloor.value = a.floor;
	// 2F の書斎では投稿のカプセルを立てない（html.floor-2。CSS は下）。最後にいた階を覚える（次の起動の startFloor が読む。モック main.js の applyFloor）
	window.document.documentElement.classList.toggle('floor-2', a.floor === 2);
	if (a.failedBootFloor != null) {
		bootNotice = a.failedBootFloor === 3 ? i18n.ts._hata._uiV.hataria.loadFailed : failText(a.floor, a.failedBootFloor);
	} else if (prefs.floor !== a.floor) {
		updatePrefs({ floor: a.floor });
	}
	// 起動のとき（quiet）は読み上げない
	if (!a.quiet) elevatorLayer.value?.say(announceArrive(a.floor));
});
/**
 * 下の入力バーとほかのページの浮かぶ投稿欄（ログインしているときだけ）と、投稿欄のつなぎ
 * （openComposer の焚き火とほかのページの振り分け・送ったあとの自分のカプセルと知らせ・浮かぶ投稿欄を閉じたら入力バーが下書きを読み直す・
 * 同じ下書きを 2 つの本物の投稿欄が持つとき、送っている途中の字をもう一方に戻させない（floatingHolds・barBusyOn））
 */
const inputBar = useTemplateRef<InstanceType<typeof VInputBar>>('inputBar');
/** 入力バーに出している上の段（お知らせの帯）の高さ。人の一覧の下の端をその分だけ上げる */
const annBarHeight = computed(() => inputBar.value?.annHeight ?? 0);
const postForm = useTemplateRef<InstanceType<typeof VPostForm>>('postForm');
const composer = useComposer({ world, actions, floor, meId: $i?.id ?? null, inputBar: () => inputBar.value, floatingForm: () => postForm.value, capsuleNotes });
/** 焚き火のページ以外へ向かっているか（輪の 0 番が焚き火・書斎。焚き火へ戻るを伸ばす） */
const away = ref(false);
world.events.on('pageChanged', p => { away.value = p.targetIndex !== 0; });

/** いまいる階の先頭へ戻る（焚き火・書斎・空中庭園） */
function onHome() {
	world.goToPage(ringAnchor(floor.value));
}

/** 音を切り替える（覚えて、景色の音に渡す。知らせは殻が島に出す） */
function onSound(on: boolean) {
	soundOn.value = on;
	updatePrefs({ sound: on });
	world.setSound(on, prefs.volume);
}

// ── ⋯ の設定の板（設計 6.4。モック main.js の createMenu のつなぎ。表示と開け閉めは VMenu） ──
// 値は端末に覚える（updatePrefs）。景色に届く分（時間・天気・ハタキュ・木の飾り）は setPrefs で渡す（景色が差を見て当てる）。
// ハタキュの入り切りは景色のハタキュの席だけ（マスコットの椅子 setMascot は起動のときに 1 度だけ）。
const menu = useTemplateRef<InstanceType<typeof VMenu>>('menu');
const notifySheet = useTemplateRef<InstanceType<typeof VNotifySheet>>('notifySheet');
/** 空が移っている間（「時刻の移動中」） */
const timeMoving = ref(false);
world.events.on('frame', f => { timeMoving.value = f.timeMoving; });
/** 今の画質（景色が始まるまでは null。画質の節はそれまで出さない） */
const quality = shallowRef<VQualityState | null>(null);
// 「ガラスのぼかし」を切ったとき（低い画質を含む）は、html に no-blur を付ける。上のナビ・左の島・入力欄などの軽い見た目（_v-glass.scss）は
// これを見て backdrop-filter をやめる。付け忘れていた間は、低い画質でも常に出ているすりガラスが毎コマ景色をぼかし直していた（2026-12-10）
world.events.on('qualityChanged', e => {
	quality.value = e.state;
	window.document.documentElement.classList.toggle('no-blur', !e.state.q.glassBlur);
});

/** 覚えを替えて、景色にも渡す */
function applyPrefs(patch: Partial<VPrefs>) {
	updatePrefs(patch);
	world.setPrefs(toRaw(prefs));
}

function onMenuTime(mode: VPrefs['time']['mode'], hour: number) {
	applyPrefs({ time: { mode, hour: mode === 'fixed' ? hour : prefs.time.hour } });
}

/** 姿を見せずに過ごす：その場かぎり（保存しない）。人の集まりは presenceHidden を見て入り直す */
function onMenuHidden(on: boolean) {
	presenceHidden.value = on;
	actions.toast(on ? i18n.ts._hata._uiV.menu.hiddenOnSay : i18n.ts._hata._uiV.menu.hiddenOffSay);
}

/** 焚き火から湧く投稿：選び板と同じ口で切り替えて覚える（違うときだけ。選び板の今の値もそろう。モック main.js 1662 行） */
function onMenuCapsuleTimeline(id: VCapsuleTimeline) {
	fireFlow.choose(id);
}

function onMenuVolume(v: number) {
	updatePrefs({ volume: v });
	world.setSound(soundOn.value, v);
}

/** 細かい項目を 1 つ変える（段階の残りの値はそのまま、カスタムになる） */
function onMenuQualityItem(key: keyof VQualityValues, value: number | boolean) {
	if (quality.value) world.setQuality(customize(quality.value, key, value));
}

// ── 設定の画面との口（data/live.ts）。メニューで変えたときと同じ関数へ渡す ──
/** 輪を替える。今の階なら、ページを並べる画面で決めたときと同じ（臨時のページを戻し、今のページが消えたら先頭へ回る） */
function applyRing(to: VFloor, next: VRingEntry[]) {
	const edited = ringAfterEdit({ next, ring: ring.value, floor: ringFloor.value, openedFloor: to, current: ring.value[pageIndex.value]?.uid ?? null, closing: uid => closingTemps.has(uid) });
	writeRing(to, edited?.ring ?? next);
	if (edited?.turned) world.goToPage(edited.keep);
}

const live: LiveV = {
	prefs,
	apply: ({ sound, volume, capsuleTimeline: timeline, pages, pagesUpper, ...rest }) => {
		if (Object.keys(rest).length > 0) applyPrefs(rest);
		if (sound !== undefined) onSound(sound);
		if (volume !== undefined) onMenuVolume(volume);
		if (timeline !== undefined) fireFlow.choose(timeline);
		if (pages != null) applyRing(1, pages);
		if (pagesUpper != null) applyRing(2, pagesUpper);
	},
	quality,
	setQuality: value => world.setQuality(value),
	hidden: presenceHidden,
};
liveV.value = live;
onBeforeUnmount(() => {
	if (liveV.value === live) liveV.value = null;
});

// 押したことの受け手。中身はそれぞれの課題がここに入れる（まだの物は何もしない）
/** 鐘（と浮かぶ通知の「ほか N 件」）：通知の一覧の板を開く（開いている間の鐘は ×。閉じるのは VChrome） */
function onBell() {
	notifySheet.value?.open();
}

/** ⋯：設定の板を開け閉めする（中身は VMenu） */
function onMenu() {
	menu.value?.toggle();
}

/** 集中のあとの「記録する」：本物の Hatask と同じく Hatady の活動の記録（create('hatady', 'activity')）を、Hatady の板で開く */
function onFocusRecord() {
	addFlow.createOn('hatady', 'hatady', 'activity');
}

const annSheet = useTemplateRef<InstanceType<typeof VAnnouncementSheet>>('annSheet');

/** お知らせ（全部読んだら鐘の左に出る）：お知らせの一覧を開け閉めする（中身は VAnnouncementSheet） */
function onAnnouncements() {
	annSheet.value?.toggle();
}

// ── 階を移る操作盤と左メニュー（設計 6.4。モック main.js の elevatorPanel・sideMenu・elevator のつなぎ） ──
// 開け閉めと中身は部品（VElevatorPanel・VSideMenu）が持ち、ここは景色と本物の値につなぐ。
// 扉の動き（rideStarted・rideEnded）はここで受けて部品を閉じる・知らせる（部品の聞き手より先に呼ばれるので、部品は扉を聞かない）。
const sideMenu = useTemplateRef<InstanceType<typeof VSideMenu>>('sideMenu');
const elevatorPanel = useTemplateRef<InstanceType<typeof VElevatorPanel>>('elevatorPanel');

/** 2F（書斎）に入れるか（ロールの方針 canUseHatabonfireUpperFloor）。景色を始める前に渡し、$i の方針が変わったら渡し直す */
const upperAllowed = ref(false);

function setUpper(allowed: boolean) {
	upperAllowed.value = allowed;
	world.setUpperAllowed(allowed);
}

watch(() => $i?.policies.canUseHatabonfireUpperFloor === true, setUpper, { immediate: true });

function announceRoleLost() {
	const text = roleLostText();
	actions.toast(text);
	elevatorLayer.value?.say(text);
}

// 屋上は書斎の権限を使わない。2F → 3F の途中で取り消されたら、
// 3F の読み込みに失敗してエレベーターが実際に 1F へ向かう場合だけ知らせる。
presence?.revoked.on('floorRevoked', () => {
	setUpper(false);
	if (floor.value === 3) return;
	if (rideTo.value === 3) {
		revokedOnWayToRoof = floor.value === 2;
		return;
	}
	announceRoleLost();
	presenceFloor.value = 1;
	world.goFloor(1);
});

/** 読み込めずに元の階へ戻った知らせ。扉が開き切ってから操作盤に出す（モックの failed → opened） */
let pendingNotice: string | null = null;

/**
 * 扉の間に inert にする層（モック main.js の setLayersInert の ['css3d', 'capsules', 'people', 'cards', 'chrome']）。
 * 景色に貼り付いたものとまわりに焦点が入らないようにする（人の層 #v-people は、ログインしていなければない）。
 * 手前の板の層 #v-menus も足す（浮かぶ投稿欄は扉が閉まり始めると閉じるが、消える動きの間に焦点が入らないように）
 */
const RIDE_INERT_LAYERS = ['v-css3d', 'v-capsules', 'v-people', 'v-chrome', 'v-cards', 'v-hataria-seats', 'v-menus'];

function setLayersInert(on: boolean) {
	for (const id of RIDE_INERT_LAYERS) window.document.getElementById(id)?.toggleAttribute('inert', on);
}

/** 扉が閉まる前に焦点のあったもの（なければ・body なら階の札）。扉が開き切ったら戻す（フロアの設計 5.9） */
let rideFocus: HTMLElement | null = null;

const chrome = useTemplateRef<InstanceType<typeof VChrome>>('chrome');
const elevatorLayer = useTemplateRef<InstanceType<typeof VElevatorLayer>>('elevatorLayer');

// ── ガラスの板を置いてよい上と下の端（モック main.js の measurePageRoom。上の島と下のページの点のあいだに板を収める） ──
// 景色が板を並べるのは輪が届いたとき（ringChanged）なので、点を描き終えたあと（flush: 'post'。点が 1 つ以下なら隠れる）に測る。
// 階を移って輪が替わったときも同じ。ほかは窓の大きさが変わったときに測り直す（onMounted の resize）
function syncPageRoom() {
	world.setPageRoom(measurePageRoom((chrome.value?.$el as HTMLElement | undefined) ?? null, window, { temp: onTempPage.value, controlsUp: tempCtrlUp.value }));
}

watch([dotNameList, onTempPage, tempCtrlUp], syncPageRoom, { flush: 'post' });

// 扉の幕・札・動きを減らす設定の幕の様子は、景色が毎コマ渡す（frame.ride）
const rideSlowNote = ref(false);
const rideLintelY = ref(0);
const rideVeil = ref(0);
world.events.on('frame', f => {
	rideSlowNote.value = f.ride.slowNote;
	rideLintelY.value = f.ride.lintelY;
	rideVeil.value = f.ride.veil;
});

world.events.on('rideStarted', r => {
	if (revokedOnWayToRoof && r.to === 1) {
		revokedOnWayToRoof = false;
		announceRoleLost();
	}
	pendingNotice = null;
	// 扉が閉まり始めたら、開いている板を静かに閉じる
	sideMenu.value?.close({ quiet: true });
	elevatorPanel.value?.close({ quiet: true });
	// 動きを減らす設定では扉を出さないので、待つ間は操作盤に一行出す（起動の扉では出さない）
	if (reduceMotion.value && !r.boot) elevatorPanel.value?.showStatus(i18n.ts._hata._uiV.elevator.moving);
	// 閉じたあとの焦点を控え、景色に貼り付いた層とまわりを inert に（html.in-elevator が全面の幕を出す。起動の扉でも同じ）
	// 起動の扉では控えない（モックの起動の扉は hideForRide を通らず tripFocus が null のまま。開き切っても焦点を動かさない）
	if (!r.boot) {
		const active = window.document.activeElement;
		rideFocus = active instanceof HTMLElement && active !== window.document.body ? active : (chrome.value?.floorButton ?? null);
	}
	window.document.documentElement.classList.add('in-elevator');
	setLayersInert(true);
	// 起動の扉は読み上げない（モックの quiet）
	if (!r.boot) elevatorLayer.value?.say(announceStart(r.to));
});
world.events.on('floorFailed', f => {
	pendingNotice = failText(f.from, f.floor);
	elevatorLayer.value?.say(pendingNotice);
});
world.events.on('rideEnded', () => {
	window.document.documentElement.classList.remove('in-elevator');
	setLayersInert(false);
	// inert の間に焦点が外れているので、扉が閉まる前の所へ戻す。つながっていない・inert の中なら階の札へ
	const back = rideFocus;
	rideFocus = null;
	const active = window.document.activeElement;
	if (back && (!active || active === window.document.body)) {
		if (back.isConnected && !back.closest('[inert]')) back.focus({ preventScroll: true });
		if (window.document.activeElement !== back) chrome.value?.floorButton?.focus({ preventScroll: true });
	}
	elevatorPanel.value?.showStatus(null);
	if (pendingNotice != null) {
		elevatorPanel.value?.showNotice(pendingNotice);
		pendingNotice = null;
	}
	elevatorPanel.value?.refresh();
});

/** 階の札：エレベーターの操作盤を開け閉めする */
function onFloorTag() {
	elevatorPanel.value?.toggle();
}

/** 操作盤で行き先を選んだ（板が閉じたあと）。景色が断ったら（扉が動いている・入れない）何もしない */
function onFloorPick(to: VFloor) {
	world.goFloor(to);
}

/** ≡：左メニューを開け閉めする */
function onSide() {
	sideMenu.value?.toggle();
}

/** 左メニューの項目を押した（閉じたあと）。通知は鐘の一覧、お知らせはお知らせの一覧、タイムライン・お気に入りは輪にあればそのページへ回り、ほかは本物の画面を開く */
function onSideItem(item: SideMenuButton, ev: MouseEvent) {
	if (item.menuId === 'notifications' && notifySheet.value) {
		notifySheet.value.open();
		return;
	}
	if (item.menuId === 'announcements' && annSheet.value) {
		annSheet.value.open();
		return;
	}
	if (item.menuId === 'timeline' || item.menuId === 'favorites') {
		const entry = ring.value.find(r => r.kind === item.menuId);
		if (entry) {
			world.goToPage(entry.uid);
			return;
		}
	}
	openSideMenuItem(item, ev, path => actions.openRoute(path));
}

const toastLayer = useTemplateRef<InstanceType<typeof VToastLayer>>('toastLayer');

/**
 * 操作の知らせの受け皿。どの部品の知らせも V_ACTIONS の toast から VChrome の島へ行き、島がまだ測れていない（起動の直後など）ときだけここへ来る。
 * 画面の上の真ん中の知らせの層（VToastLayer。モック people.js の toast と #toast の層）に出す（モック main.js の setToastSink と同じ 1 つの口）
 */
function onToast(text: string) {
	toastLayer.value?.show(text);
}

// ── 左上のカプセルの人の所と一覧（設計 4.4・6.7。モック main.js 399〜467・561〜562・1336・1784 行のつなぎ） ──
// 火の人は集まりの人（景色に渡した並び）、数は get-online-users-count（15 秒ごと）、一覧のオンラインは hata/ui-v/online-users。
// 一覧のオンラインは、開いたときと、開いている間に数か火の人が変わったときに読み直す（モックは一覧が変わるたびに描き直していた）。
/** 自分（一覧の先頭。ログインしていなければ人の所を出さない） */
const mePerson = computed<VPerson | null>(() => ($i ? toPerson($i, false) : null));

// ── 起動の歓迎（おかえりなさい。本体の起動が MkToast の welcome で出すもの） ──
// 共通のトーストは景色と合わないので、UI V を開いている間は受け取って預かり、扉が開いて景色が見えてから
// 右上の島の札（自分の顔とあいさつ）で出す。島に出せない間（浮かべない設定・2F・板が開いている）は操作の知らせで出す
const notifyIsland = useTemplateRef<InstanceType<typeof VNotifyIsland>>('notifyIsland');
const welcomeGreeting = useWelcomeGreeting({
	ready: computed(() => bootDone.value && failure.value == null && lowSpecDialog.value == null),
	show: message => {
		if (!notifyIsland.value?.greet(message, mePerson.value)) actions.toast(message);
	},
});
const releaseWelcomeSink = registerWelcomeBackSink(message => welcomeGreeting.receive(message));

const onlineCounter = $i ? useOnlineCount() : null;
const onlineCount = computed(() => onlineCounter?.count.value ?? null);
const rosterOpen = ref(false);
const onlineUsers = shallowRef<VOnlineUser[]>([]);
const onlinePeople = computed(() => onlineUsers.value.map(u => ({ ...toPerson(u.user, isMutedUser(u.user.id)), place: u.place })));
/** 最後に読み始めた回（遅れて届いた古い一覧で、新しい一覧を戻さない） */
let onlineSeq = 0;

async function refreshOnlineUsers() {
	const seq = ++onlineSeq;
	try {
		const users = await fetchOnlineUsers();
		if (disposed || seq !== onlineSeq) return;
		onlineUsers.value = users;
	} catch {
		// 読めなければ前の一覧のまま
	}
}

watch(floor, () => {
	// 前の階で読み始めた一覧には、いまいる場所と違う「この火」「この庭園」が含まれる。
	onlineSeq++;
	onlineUsers.value = [];
});
watch([rosterOpen, onlineCount, () => presence?.others.value, floor], () => {
	if (rosterOpen.value) void refreshOnlineUsers();
});

function onRoster(open: boolean) {
	rosterOpen.value = open;
}

/** 手を振る（一覧の 1F・3F の節から）。自分の姿は画面の手前なので、自分には短い知らせで伝える（モック main.js 404〜409 行） */
function onWave() {
	if (!presence || !$i) return;
	if (presenceHidden.value) {
		actions.toast(i18n.ts._hata._uiV.people.waveHidden);
		return;
	}
	if (!presence.wave()) {
		actions.toast(i18n.ts._hata._uiV.people.waveTooSoon);
		return;
	}
	world.wave($i.id);
	actions.toast(i18n.ts._hata._uiV.people.waved);
}

// ── 人の小さなカード（モック main.js の seatTap と people.js の行の openCard） ──
const cardsLayer = useTemplateRef<InstanceType<typeof VCardsLayer>>('cardsLayer');

/** 景色の椅子を押したら、その人の小さなカードを押した点の上に開く（プロフィールはカードの中のボタンから） */
function openSeat(t: { userId: string; x: number; y: number }) {
	const p = firePeople.value.find(x => x.id === t.userId);
	if (p) cardsLayer.value?.openPerson(p, t.x, t.y);
}

world.events.on('seatTap', t => {
	if (t.floor === floor.value) openSeat(t);
});

/** 左上の一覧の行を押したら、行の下に開く */
function onPersonRow(r: { person: VPerson; x: number; y: number; isMe: boolean }) {
	cardsLayer.value?.openPerson(r.person, r.x, r.y, { isMe: r.isMe, below: true });
}

// ── 景色の空いた所の押しと、まわりを隠す（設計 4.7。モック main.js 141〜161・1291・1373〜1375・1399・1437〜1440 行。決まりは chrome/chrome-hide.ts） ──
// 押した瞬間に開いていれば、その押しは閉じるだけにするもの（DOM で探すカード・板は chrome-hide.ts の POPUP_SELECTORS）。＋ の板と、低スペックの警告（消えていく間も）もここ
const firePickerOpen = () => fireOpen.value;
const pressPopups: Array<() => boolean> = [() => rosterOpen.value, firePickerOpen, () => addOpen.value, () => lowSpecDialog.value != null];
// 窓の押しを、ほかの「外を押したら閉じる」より先に受ける（部品の聞き手は onMounted で付くので、ここで作れば先になる）
const chromeHide = createChromeHide({
	idle: () => !!window.document.getElementById('v-chrome')?.classList.contains('idle'),
	popups: pressPopups,
	// 火の選び板だけが開いているときの押しは、焚き火を押して次へ進めるので、景色の物の押しを止めない
	tapExempt: [firePickerOpen],
	composing: () => !!inputBar.value?.expanded || !!postForm.value?.isOpen,
});
// 層が閉じなかった Esc で、前の臨時のページを閉じる（カードや板が開いていないとき。esc.ts）
// 閉じたものは、ページを並べる画面の ✓ で戻さないように、閉じている途中として覚える
const tempPageEsc = createTempPageEsc({ world: { events: world.events, closeTemp: closingTemps.closeTemp }, popupOpen: chromeHide.popupOpen });
// 選び板が開いていれば閉じるだけで、まわりは隠さない。そうでなければ、軽い押しで隠す（2F でも同じ）。
// 選び板の外を押しても閉じる（焚き火そのもの＝景色の canvas を押したときは、次へ進めるので閉じない）
// 投稿欄・入力・カード・板を閉じるための押しは、焚き火・人・カモメ・マスコット・ハタキュを動かさない（sceneTap だけが届く）
world.setTapGate(() => chromeHide.pressCloses);
world.events.on('sceneTap', t => {
	if (fireOpen.value) fireFlow.closePicker();
	else if (isHataria.value && !away.value && t.light && !chromeHide.pressBusy && !riding.value && bootDone.value && !annFlow.blocking.value) beginTour('scene');
	else chromeHide.sceneTap(t.light);
});

function onPickerOutsidePress(ev: PointerEvent) {
	if (fireOpen.value && ev.target !== sceneEl.value && !firePicker.value?.contains(ev.target as Node | null)) fireFlow.closePicker();
}

/** 景色を押したら、見るだけになっていた画面が入り直す（設計 6.7.3。座っていれば何も送らない）。押すたびには呼ばない */
const reclaimGate = new Throttle(2000);

function onScenePointerDown() {
	if (presence && reclaimGate.tryAt(Date.now())) presence.reclaim();
}

const sceneEl = useTemplateRef<HTMLCanvasElement>('sceneEl');
const viewShield = useTemplateRef<HTMLButtonElement>('viewShield');
const viewStill = useTemplateRef<HTMLCanvasElement>('viewStill');
let tourFrom: 'button' | 'scene' | 'auto' = 'scene';
let tourFocus: HTMLElement | null = null;

function beginTour(from: typeof tourFrom) {
	tourFrom = from;
	world.setViewing(true);
}

function startCityTour() {
	if (!isHataria.value || away.value || riding.value || viewing.value || !bootDone.value || annFlow.blocking.value) return;
	tourTip.finish();
	beginTour('button');
}

watch(viewing, active => {
	if (active) return;
	const back = tourFocus;
	tourFocus = null;
	if (!isHataria.value || away.value || riding.value) return;
	const focused = window.document.activeElement;
	if (focused && focused !== window.document.body) return;
	if (tourFrom === 'button') inputBar.value?.focusTour();
	else if (back?.isConnected && !back.closest('[inert], [hidden], [aria-hidden="true"]') && !back.matches(':disabled')) back.focus({ preventScroll: true });
}, { flush: 'post' });

watch(reduceMotion, reduced => {
	world.setReduceMotion(reduced);
	if (reduced && viewing.value && tourFrom === 'auto') world.setViewing(false);
});

// カプセルは、履歴に載らないホバー展開も含めて最後の層を閉じてから待ち直す。
// スワイプ案内は自分で閉じるまで残るので、表示から改めて15秒待つ。
const canAutoTour = computed(() => prefs.roofTour === 'auto' && !reduceMotion.value && !away.value &&
	!guideBusy.value && !tourTip.open.value && !fireTipShown.value);
// 設定変更の前からキーボードで操作している場合もある。屋上にいる間は入力方法を引き継ぎ、タイマーだけ止める。
watch(() => isHataria.value && bootDone.value, (enabled, _, onCleanup) => {
	if (!enabled) return;
	const idle = waitForRoofTour(() => canAutoTour.value && escStack.size === 0, () => {
		if (chromeHide.popupOpen() || inputBar.value?.expanded || postForm.value?.isOpen) return;
		if (swipeTipOpen.value) {
			if (window.document.activeElement?.closest('.swipe-tip')) return;
			endSwipeTip();
		}
		beginTour('auto');
	});
	const off = escStack.onChange(idle.schedule);
	const stop = watch([canAutoTour, swipeTipOpen], idle.schedule);
	onCleanup(() => {
		stop();
		off();
		idle.dispose();
	});
}, { immediate: true });
watch(viewShield, el => el?.focus({ preventScroll: true }), { flush: 'post' });
let returnTimer: number | undefined;
world.events.on('viewingChanged', ({ active, capture }) => {
	window.clearTimeout(returnTimer);
	const still = viewStill.value;
	const canvas = sceneEl.value;
	if (active && !viewing.value) {
		const focused = window.document.activeElement;
		tourFocus = focused instanceof HTMLElement && focused !== window.document.body ? focused : null;
	}
	if (!active && capture && !reduceMotion.value && still && canvas) {
		// 描き終えた直後の1枚だけを残し、席へ戻ってから重ねて消す。
		still.width = canvas.width;
		still.height = canvas.height;
		still.getContext('2d')?.drawImage(canvas, 0, 0);
		still.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: 'forwards' });
		returnTimer = window.setTimeout(() => { viewing.value = false; }, 500);
	} else viewing.value = active;
});
const css3dEl = useTemplateRef<HTMLElement>('css3dEl');
const capsulesEl = useTemplateRef<HTMLElement>('capsulesEl');
let disposed = false;

async function start() {
	// 前に警告を出した端末でも、起動の前には窓を出さない。景色を読み込んで猶予をおいてから見直す（まだ遅ければ lowSpec で窓を出す）
	const lowSpecRecheck = lowSpecFlow.recheckAtBoot();
	const canvas = sceneEl.value;
	const css3d = css3dEl.value;
	const capsuleLayer = capsulesEl.value;
	if (disposed || !canvas || !css3d || !capsuleLayer) return;
	// 失敗しても投げない（rendererFailed で知らせる）
	// マスコットの立ち絵（使えない人・決めていない人・読めないときは null で椅子を出さない）。景色の起動を待たせない
	void loadMascotArt().catch(() => null).then(art => { if (!disposed) world.setMascot(art); });
	await world.start({ serverTime: async signal => (await misskeyApi('ping', {}, undefined, signal)).pong, canvas, css3d, capsuleLayer, prefs: boot.prefs, floor: boot.floor, reduceMotion: reduceMotion.value, storage: vStorage, lowSpecRecheck, labels: { pageName: e => isHataria.value && e.kind === 'fire' ? i18n.ts._hata._uiV.hataria.garden : pageLabel(e), closePage: i18n.ts._hata._uiV.temp.close, maximizePage: i18n.ts._hata._uiV.temp.maximize, restorePage: i18n.ts._hata._uiV.temp.restore, pageControls: i18n.ts._hata._uiV.temp.controls } });
}

/** 窓の Esc（開いている板を閉じ、なければ前の臨時のページを閉じる）。UI V を開いている間だけ聞く */
let unlistenEsc: (() => void) | null = null;
/** メインのルーターの移りを道筋の口へ回す navHook を外す（前の navHook に戻す） */
let removeNavHook: (() => void) | null = null;
/** 画面全体（html）を本物の既定の暗いテーマにそろえたのを戻す（本物のポップアップを暗い景色の上で読めるように） */
let releaseDarkDocument: (() => void) | null = null;
/** 本物の os.post（投稿のカードの返信・引用など）を、ガラスの投稿欄へ回す受け手を外す */
let releasePostFormInterceptor: (() => void) | null = null;

/** ガラスの投稿欄（入力バー・浮かぶ投稿欄）が受けられる頼みの鍵。ほかの鍵が付いた頼みは標準の投稿のダイアログへ流す */
const COMPOSER_KEYS = new Set(['reply', 'renote']);

/**
 * 本物の os.post の受け手。頼みが返信・引用（reply・renote、またはその両方）だけなら openComposer に回し、
 * 焚き火なら入力バー、ほかのページなら浮かぶ投稿欄で開く（今の振り分けのまま）。
 * チャンネル・編集・下書きの字やファイル・公開範囲などが付いた頼みと、ログインしていないときは false（標準のダイアログ）
 */
function interceptPostForm(request: PostFormProps): boolean {
	if (!$i) return false;
	const reply = request.reply ?? null;
	const renote = request.renote ?? null;
	if (reply == null && renote == null) return false;
	for (const [key, value] of Object.entries(request)) {
		if (!COMPOSER_KEYS.has(key) && value != null) return false;
	}
	actions.openComposer({ reply: reply ?? undefined, renote: renote ?? undefined });
	return true;
}

onMounted(() => {
	window.document.documentElement.dataset.vUi = 'true';
	releaseDarkDocument = applyDarkDocument();
	unlistenEsc = listenEsc(window, tempPageEsc.onEsc);
	removeNavHook = installNavHook(mainRouter, path => actions.openRoute(path));
	releasePostFormInterceptor = os.registerPostFormInterceptor(interceptPostForm);
	window.addEventListener('pointerdown', onPickerOutsidePress, true);
	window.addEventListener('resize', syncPageRoom);
	void start();
});
onBeforeUnmount(() => {
	window.clearTimeout(returnTimer);
	disposed = true;
	unlistenEsc?.();
	removeNavHook?.();
	releasePostFormInterceptor?.();
	releasePostFormInterceptor = null;
	releaseDarkDocument?.();
	vHistory.dispose();
	tempPageEsc.dispose();
	ringEdit.dispose();
	addFlow.dispose();
	lowSpecFlow.dispose();
	releaseWelcomeSink();
	welcomeGreeting.dispose();
	closingTemps.dispose();
	unregisterRoute();
	routeFlow.dispose();
	window.removeEventListener('pointerdown', onPickerOutsidePress, true);
	window.removeEventListener('resize', syncPageRoom);
	presence?.dispose();
	onlineCounter?.stop();
	capsuleFeed?.dispose();
	composer.dispose();
	notifyFeed?.dispose();
	annFlow.dispose();
	fireFlow.dispose();
	chromeHide.dispose();
	announcements?.dispose();
	world.dispose();
	window.document.documentElement.classList.remove('in-elevator', 'floor-2', 'no-blur');
	setLayersInert(false);
	delete window.document.documentElement.dataset.vUi;
});
</script>

<style lang="scss" module>
/* UI V の字と色（モック index.html の html・body の写し。html に掛かるものは下の :global の所）。
   本物の画面のポップアップ（共通の層）は、この外に出るので、いつもの字と色のまま。
   字の大きさの基準（16px）・行の高さ（normal）・border-box・Tabler の絵の形は、根の印（vRootClass）で UI V の部品の土台（glass/v-base.scss）が当てる */
.root {
	color: var(--ink);
	font-family: var(--font);
	/* Righteous には太字がない。英字を作り物の太字にしない（日本語は今どおり太字） */
	font-synthesis-weight: none;
	touch-action: none;
	-webkit-user-select: none;
	user-select: none;
	-webkit-tap-highlight-color: transparent;
}
.scene { position: fixed; inset: 0; width: 100vw; height: 100dvh; display: block; }
@media (pointer: coarse) {
	.root { --v-glass-radius: 9px; }
}
.viewing :global(:is(#v-css3d, #v-capsules, #v-chrome, #v-menus, #v-cards, #v-people, #v-toast)) {
	display: none !important;
}
.viewShield {
	position: fixed;
	inset: 0;
	z-index: 45;
	padding: 0;
	border: 0;
	background: transparent;
	touch-action: none;
	cursor: pointer;
}
.viewShield canvas { display: block; width: 100%; height: 100%; }
.layer { position: fixed; inset: 0; pointer-events: none; }
.layer > * { pointer-events: auto; }
/* 火から立ちのぼる投稿のカプセル（--day は景色が書く） */
.capsules { z-index: 6; --day: 0; }
/* ガラスの板と、空間のお知らせ（CSS3D。入れ物は景色が作る。モック 445 行の .css3d-root） */
.css3d { z-index: 8; }
.css3d :global(.css3d-root) { position: absolute; inset: 0; }
/* 景色の上のまわり（右上・左上・ページの点など） */
.chrome { z-index: 20; }
/* 手前の板（浮かぶ投稿欄。モック 95 行の #menus） */
.menus { z-index: 34; }
</style>

<style lang="scss">
/* UI V の色と字（モック index.html の :root）。テーマカラーは、本物のテーマが置く --MI_THEME-accent をそのまま使う */
html[data-v-ui] {
	--bg: #05080f;
	--ink: #f4efe8;
	--ink-dim: rgba(244, 239, 232, .62);
	--glass: rgba(10, 16, 28, .55);
	--glass-edge: rgba(200, 244, 255, .35);
	--warm: #ffcf8a;
	--cool: #9fe8ff;
	--theme-accent: var(--MI_THEME-accent);
	/* 人が書いた文（投稿・名前・入力）の字。アプリが出す英数字は Righteous（--font） */
	--font-content: system-ui, -apple-system, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic UI", sans-serif;
	--font: 'Camp Righteous', var(--font-content);
	overflow: hidden;
	background: var(--bg);
	/* 端でのゴム引き・まとめて戻る動きを止める（モック index.html の html, body。UI V の間だけ。外したら戻る） */
	overscroll-behavior: none;
}
html[data-v-ui] body { overscroll-behavior: none; }

/* 起動の間は、景色の上のまわりを隠す（扉が開き始めてから出す。モックの :root.booting）。
   浮かぶ通知は VChrome が持つ（知らせの層 #v-toast は Task 18a、カードの層 #v-cards は Task 22、人の層 #v-people は Task 23a、手前の板の層 #v-menus は Task 23b） */
html[data-v-ui].booting :is(#v-chrome, #v-css3d, #v-capsules, #v-people, #v-cards, #v-menus, #v-toast, #elevator-note, #floor-veil) {
	opacity: 0 !important;
	pointer-events: none !important;
}

/* 階を移る間（フロアの設計 5.3。モック index.html の :root.in-elevator）：景色に貼り付いたもの（ガラスのページ・投稿のカプセル・ページの点・投稿のボタン）は扉の奥に隠れる。
   ページの点が隠れるので、スワイプの案内も隠す（開き切ったら戻る）。臨時のページの [拡大｜×] を上の段に出しているとき（VTempControls の .temp-ctrl）も、板と一緒に隠す。左上と右上のまわりは扉の手前に残る。
   押せないよう全面を覆う幕（#elevator-shield。VElevatorLayer）が受ける。下の入力バー（人の層）も隠れる。浮かぶ通知は VChrome が持つ */
html.in-elevator :is(#v-css3d, #v-capsules, #v-people, #v-cards),
html.in-elevator #v-chrome > :is(.page-dots, .post-btn, .swipe-tip, .temp-ctrl) {
	opacity: 0 !important;
	pointer-events: none !important;
	transition: opacity .3s ease !important;
}
/* 2F の書斎では投稿のカプセルを立てない（フロアの設計 5.7） */
html.floor-2 #v-capsules { display: none; }

/* 共通の読み込み表示（右上の回転アイコン）は、右上のカプセルと景色に重なるので、UI V では出さない（UI S の html[data-hk3-ui] #wait と同じ） */
html[data-v-ui] #wait {
	display: none;
}

/* Righteous（OFL、assets/CREDITS.md）。英数字と記号だけに割り当て、日本語は --font-content の字に戻る。
   字はリポジトリの assets/Righteous-Regular.woff2（モックの fonts/Righteous-Regular.woff2 と同じ物）。扉の数字（scene/elevator-doors.js）もこの名前で読む */
@font-face {
	font-family: 'Camp Righteous';
	src: url('/client-assets/Righteous-Regular.woff2') format('woff2');
	font-weight: 400;
	font-display: swap;
	unicode-range: U+0020-007E, U+00A0-00FF;
}
</style>
