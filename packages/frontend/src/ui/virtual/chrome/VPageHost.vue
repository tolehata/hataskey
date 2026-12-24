<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
板の中身の置き場（設計 6.5.1）。景色が作るガラスの板（scene/glass-pages.js）の中身の入れ物（world.pageHost）へ、
ページの種類ごとの中身を Teleport で描く。
  - 初めて近づいた（pageNear）板だけ描く（正面から 1 ページ以内。page-near.ts の門）。描いたあとは、輪にある間は残す
  - 輪から外れた板は片付ける（また足されたら、近づいたときに描き直す）
  - 輪が止まっている板（pageSettled から pageLeave まで）だけ active。ほかの板は inert にして、押せず、フォーカスも取らない
    （起動の間は焚き火で止まっているので、どの板も inert。階を移る間は #v-css3d ごと inert（virtual.vue の RIDE_INERT_LAYERS））
種類ごとの中身は下の表で決める。焚き火・書斎は景色を見せるので描かない。
タイムラインは VTimelinePage（Task 26）、お気に入りは VFavoritesPage（Task 27）。
臨時のページ（Task 28）は、写しのない画面（kind 'app'）なら VTempPage（輪の app の道筋を自分のルーターで描く）、写しのあるアプリならアプリの板と同じ中身。
中身が輪の項目を書き換えたいとき（タイムラインの tl・お気に入りの cards・臨時のページの name）は ringEntry を出す。ここで板の uid を付けて外（virtual.vue）へ出し、
virtual.vue が page-ring.js の setEntry・world.setRing・端末の保存（pages / pagesUpper）を行う（臨時のページの name は data/route-flow.ts の rename）。
臨時のページの中で道筋が移ったら route を出す。ここで板の uid を付けて外へ出し、virtual.vue が住所の決まり（data/route-flow.ts）へ渡す。
ブラウザの戻る（use-v-history.ts）のために、臨時のページとアプリの板の「戻れるか」「戻る」の口（defineExpose）を uid ごとに控えて navOf で出し、
板の中で 1 つ進んだ知らせ（moved）を uid を付けて外へ出す。タイムライン・お気に入りは口を持たない（戻れない）。
＋ の追加メニュー（data/add-flow.ts）のために、アプリの板の作成の口（VGlassPage の create）も uid ごとに控えて createOf で出す。
板そのものの CSS（モック index.html 468〜496 行）もここに置く（板と、臨時のページの右上の × は景色が作るので、素の class 名に当てる）。
-->

<template>
<template v-for="page in drawn" :key="page.entry.uid">
	<Teleport :to="page.host">
		<component
			:is="page.def.component"
			:ref="(el: unknown) => keepNav(page.entry.uid, el)"
			v-bind="page.def.props(page.entry, { floor, portrait, active: page.entry.uid === settledUid })"
			:inert="page.entry.uid !== settledUid"
			@exit="backToAnchor"
			@ringEntry="(patch: Partial<VRingEntry>) => emit('ringEntry', page.entry.uid, patch)"
			@route="(path: string) => emit('route', page.entry.uid, path)"
			@moved="emit('moved', page.entry.uid)"
		/>
	</Teleport>
</template>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, ref, shallowReactive, watch } from 'vue';
import { V_ACTIONS, V_WORLD } from '../inject.js';
import VGlassPage from './VGlassPage.vue';
import VTimelinePage from './VTimelinePage.vue';
import VFavoritesPage from './VFavoritesPage.vue';
import VTempPage from './VTempPage.vue';
import type { Component } from 'vue';
import type { VFloor, VRingEntry } from '../world-types.js';
import type { VBoardNav } from '../use-v-history.js';
import type { VBoardCreate } from '../data/add-flow.js';

/** 中身に渡す、板の様子 */
type PageState = { floor: VFloor; portrait: boolean; active: boolean };
/** 種類ごとの中身：描く部品と、渡す値 */
type PageDef = { component: Component; props: (entry: VRingEntry, state: PageState) => Record<string, unknown> };

const props = defineProps<{
	/** 今の階の輪（ringChanged） */
	ring: readonly VRingEntry[];
	/** 輪の階（ringChanged の floor） */
	floor: VFloor;
	/** 板が縦長の並び（layoutChanged） */
	portrait: boolean;
}>();
const emit = defineEmits<{
	/** 中身が、その板の輪の項目を書き換えたい（タイムラインの tl・お気に入りの cards・臨時のページの name） */
	ringEntry: [uid: string, patch: Partial<VRingEntry>];
	/** 臨時のページの中で道筋が移った（住所の形） */
	route: [uid: string, path: string];
	/** 板の中で 1 つ進んだ（臨時のページ・アプリの板） */
	moved: [uid: string];
}>();

const world = inject(V_WORLD, null);
const actions = inject(V_ACTIONS, null);

/** アプリの板（Hatask の種類・Hatady・HataFeed・通知） */
const appPage: PageDef = {
	component: VGlassPage,
	props: (entry, state) => ({ uid: entry.uid, kind: entry.kind, portrait: state.portrait, active: state.active }),
};

/** タイムラインのページ（輪の tl で開き、選び直すと ringEntry で書き換える） */
const timelinePage: PageDef = {
	component: VTimelinePage,
	props: (entry, state) => ({ uid: entry.uid, floor: state.floor, tl: entry.tl, portrait: state.portrait, active: state.active }),
};

/** お気に入りのページ（輪の cards の並びで積み、選び直すと ringEntry で書き換える） */
const favoritesPage: PageDef = {
	component: VFavoritesPage,
	props: (entry, state) => ({ cards: entry.cards ?? null, portrait: state.portrait, active: state.active }),
};

/** 臨時のページの写しのない画面（輪の app の道筋を描く） */
const tempPage: PageDef = {
	component: VTempPage,
	props: (entry, state) => ({ uid: entry.uid, path: entry.app ?? '/', portrait: state.portrait }),
};

/** 輪の固定のページの種類 → 中身。焚き火・書斎は描かない */
const PAGES: Partial<Record<string, PageDef>> = {
	home: appPage,
	cal: appPage,
	todo: appPage,
	mood: appPage,
	meal: appPage,
	flowers: appPage,
	hatady: appPage,
	hatafeed: appPage,
	notifications: appPage,
	timeline: timelinePage,
	favorites: favoritesPage,
};
/** 臨時のページ（temp）の種類 → 中身。写しのあるアプリは、輪のページと同じアプリの板 */
const TEMP_PAGES: Partial<Record<string, PageDef>> = {
	app: tempPage,
	home: appPage,
	cal: appPage,
	todo: appPage,
	mood: appPage,
	meal: appPage,
	flowers: appPage,
	hatady: appPage,
	hatafeed: appPage,
	notifications: appPage,
};

const defOf = (entry: VRingEntry): PageDef | undefined => (entry.temp ? TEMP_PAGES : PAGES)[entry.kind];

/** 近づいて描き始めた板の入れ物（uid → 景色の入れ物） */
const hosts = shallowReactive(new Map<string, HTMLElement>());
/** 輪が止まっている板（離れたら null） */
const settledUid = ref<string | null>(null);

const offs = world ? [
	world.events.on('pageNear', ({ uid }) => {
		if (hosts.has(uid) || !props.ring.some(entry => entry.uid === uid)) return;
		const host = world.pageHost(uid);
		if (host) hosts.set(uid, host);
	}),
	world.events.on('pageSettled', ({ uid }) => { settledUid.value = uid; }),
	world.events.on('pageLeave', () => { settledUid.value = null; }),
] : [];
onBeforeUnmount(() => {
	for (const off of offs) off();
});

// 輪から外れた板は片付ける
watch(() => props.ring, ring => {
	const keep = new Set(ring.map(entry => entry.uid));
	for (const uid of [...hosts.keys()]) if (!keep.has(uid)) hosts.delete(uid);
});

const drawn = computed(() => props.ring.flatMap(entry => {
	const host = hosts.get(entry.uid);
	const def = defOf(entry);
	return host && def ? [{ entry, host, def }] : [];
}));

/** 板の「戻れるか」「戻る」の口（uid → 口）。描いている臨時のページとアプリの板だけ */
const navs = new Map<string, VBoardNav>();

/** 板の作成の口（uid → 口）。描いているアプリの板だけ（＋ の追加メニューが、着いた板で本物の作成を開く） */
const creates = new Map<string, VBoardCreate>();

/** 板の部品の ref（関数の :ref）。口を持つ部品なら控え、外れたら（null）忘れる */
function keepNav(uid: string, el: unknown) {
	const nav = el as (Partial<VBoardNav> & { create?: unknown }) | null;
	if (nav != null && typeof nav.canGoBack === 'function' && typeof nav.goBack === 'function') navs.set(uid, nav as VBoardNav);
	else navs.delete(uid);
	const create = nav?.create;
	if (typeof create === 'function') creates.set(uid, (app, kind) => create(app, kind));
	else creates.delete(uid);
}

defineExpose({
	/** その板の口（口のない板・描いていない板は null） */
	navOf: (uid: string): VBoardNav | null => navs.get(uid) ?? null,
	/** その板の作成の口（アプリの板でない・描いていない板は null） */
	createOf: (uid: string): VBoardCreate | null => creates.get(uid) ?? null,
});

/** 中の画面が閉じた：その階の先頭のページ（焚き火・書斎）へ回る */
function backToAnchor() {
	const anchor = props.ring.find(entry => entry.kind === 'fire' || entry.kind === 'study') ?? props.ring.at(0);
	if (anchor) actions?.goToPage(anchor.uid);
}
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* ガラスのページ（CSS3D。モック index.html 468〜493 行。px は 3D の中の大きさ（1px ≒ 1.9mm））。
   板（.gpage）と中身の入れ物（.gp-inner・.v-page-host）は景色（scene/glass-pages.js・world.js）が作るので、素の class 名に当てる。
   同じ CSS3D の層のお知らせのダイアログ（.glass3d）に掛からないよう、板の根（.glass-pages）の中に閉じる */
:global(.glass-pages) {
	--edge: #ffd9a8;

	/* 板に枠は付けない（縁の線・光の輪・角の飾りなし）。すりガラスの地と、やわらかい影だけ。
	   モックは .glass3d（446 行）に .gpage（471・472 行）を重ねていた。ここは重ねたあとの値と、読みやすさ（87・88 行） */
	:global(.gpage) {
		position: relative;
		border-radius: 40px;
		padding: 0;
		color: var(--ink);
		border: 0;
		box-shadow: 0 40px 90px rgba(0,0,0,.28);
		font-size: 26px;
		font-family: var(--font);
		background: linear-gradient(170deg, rgba(255,255,255,calc(.16 * var(--rd-sheen,1))), rgba(255,255,255,calc(.05 * var(--rd-sheen,1))) 45%, rgba(255,210,160,calc(.06 * var(--rd-sheen,1)))), linear-gradient(rgba(6,10,18,var(--rd-dark-top,var(--rd-dark,0))), rgba(6,10,18,var(--rd-dark-mid,var(--rd-dark,0))), rgba(6,10,18,var(--rd-dark-bot,var(--rd-dark,0))));
		-webkit-backdrop-filter: blur(22px) saturate(1.5);
		backdrop-filter: blur(22px) saturate(1.5);

		@media (pointer: coarse) {
			-webkit-backdrop-filter: blur(11px) saturate(1.5);
			backdrop-filter: blur(11px) saturate(1.5);
		}

		@include g.readability-ink-dim;
		@include g.readability-text-shadow;
	}
	/* 板の濃さ（opacity）は景色（glass-pages.js）が毎コマなめらかに書くので、ふだんは CSS の transition を掛けない
	   （掛けると、回す間は毎コマ新しい transition が立ち上がり、見た目も 0.25 秒遅れて追いかけ、臨時のページを閉じ終えたところでぷつっと消える。2026-12-10）。
	   動きを減らす設定ではページをその場で切り替えるので、現れ方だけはこの transition で柔らかくする */
	@media (prefers-reduced-motion: reduce) {
		:global(.gpage) { transition: opacity .25s linear; }
	}
	:global(.gpage.no-blur) { -webkit-backdrop-filter: none; backdrop-filter: none; background: linear-gradient(rgba(6,10,18,var(--rd-dark-top,var(--rd-dark,0))), rgba(6,10,18,var(--rd-dark-mid,var(--rd-dark,0))), rgba(6,10,18,var(--rd-dark-bot,var(--rd-dark,0)))), rgba(10,16,28,.62); }
	:global(.gpage.portrait) { font-size: 36px; }
	:global(.gp-inner) { position: absolute; inset: 0; padding: 40px 46px; overflow: hidden; display: flex; flex-direction: column; transition: opacity .3s ease, filter .3s ease; }
	:global(.gp-inner.gp-empty) { opacity: 0; filter: blur(6px); transition-duration: .12s; }
	/* 写しのページ（本物の画面の板・お気に入り）：中身は板いっぱいに組む。字の大きさなどは、中の本物の CSS が決める */
	:global(.gp-inner.gp-snap) { padding: 0; display: block; border-radius: inherit; }
	/* 回る途中に隠すときもぼかさず、薄くするだけにする（たくさんの要素の上のぼかしは、現れる間ずっと描き直しになる） */
	:global(.gp-inner.gp-snap.gp-empty) { filter: none; }
	/* 写しの板の中身の入れ物（モックの .snap-host。world.js の .v-page-host）。
	   根で板の読みやすさの変数を止める（板の --rd-* が変わるたびに、中の全要素の組み直しが走らないように）。薄い字はいつも上限（.85） */
	:global(.gp-snap > .v-page-host) { position: absolute; inset: 0; overflow: hidden; border-radius: inherit; }
	:global(.gp-snap > .v-page-host) { --rd-sheen: 1; --rd-dim: .85; --rd-dark: 0; --rd-dark-top: 0; --rd-dark-mid: 0; --rd-dark-bot: 0; --rd-shadow: 0; --ink-dim: rgba(244, 239, 232, .85); }
	/* 板の字の影（text-shadow）は受け継がれる性質で、板の上で数値になってから中へ渡るので、変数を 0 にしても止まらない。
	   ここで切らないと、読みやすさが板に --rd-shadow を書くたび（回す間は毎コマ）、本物の画面の全部の要素の組み直しと字の描き直しが起きる（2026-12-10） */
	:global(.gp-snap > .v-page-host) { text-shadow: none; }
	/* タイムラインの板の中身の入れ物（world.js の .v-page-host）は箱を作らない。モックと同じく、.tl が .gp-inner の縦の並びにじかに入る */
	:global(.gp-inner > .v-page-host[data-v-page="timeline"]) { display: contents; }
	/* 臨時のページの写しのない画面（VTempPage）の入れ物：写しの板と同じく板いっぱいに組み、読みやすさの変数を止める（中は VDarkGlass が板の大きさに組む）。
	   モックは名前だけの板（.app-ph）だったので、その CSS は写さない */
	:global(.gp-inner > .v-page-host[data-v-page="app"]) { position: absolute; inset: 0; overflow: hidden; border-radius: inherit; }
	:global(.gp-inner > .v-page-host[data-v-page="app"]) { --rd-sheen: 1; --rd-dim: .85; --rd-dark: 0; --rd-dark-top: 0; --rd-dark-mid: 0; --rd-dark-bot: 0; --rd-shadow: 0; --ink-dim: rgba(244, 239, 232, .85); text-shadow: none; }
	:global(.gp-temp > .gp-inner) { border-radius: inherit; }
	/* 回る途中に隠すときもぼかさない（本物の画面の上のぼかしは、現れる間ずっと描き直しになる。写しの板と同じ） */
	:global(.gp-temp > .gp-inner.gp-empty) { filter: none; }
	/* 臨時のページの [拡大｜×] のカプセル（scene/glass-pages.js の .gp-ctrl・.gp-max・.gp-close）。2026-12-09 利用者の頼み：
	   丸い × は大きすぎて板の背を縮めていたので、上のナビの段に入るなら、そこに同じカプセルを出し（chrome/VTempControls.vue）、板の外のものは隠す。
	   入らない窓（スマホの幅など）だけ、ここに出す。幅 768px 以上は板の上の縁のすぐ上、狭い窓は下の縁のすぐ下。横の真ん中。
	   大きさは画面の上で上のナビのカプセルと同じ（高さ 52px・ボタン 42px・すき間 14px）になるよう、--gp-k（板の 1px が画面で何 px か）で割る。
	   板を置く場所は、ここに出すときだけ、カプセルの分だけ空けてある（virtual.vue の syncPageRoom・chrome/page-room.ts の CLOSE_ROOM）。
	   .gpage は切り取らないので、外へ出ても切れず、押せる */
	:global(.gpage) :global(.gp-ctrl) {
		--gp-c-h: calc(52px / var(--gp-k, 1));
		--gp-c-gap: calc(14px / var(--gp-k, 1));
		position: absolute;
		z-index: 3;
		top: calc(-1 * (var(--gp-c-h) + var(--gp-c-gap)));
		left: 50%;
		transform: translateX(-50%);
		height: var(--gp-c-h);
		padding: 0 calc(4px / var(--gp-k, 1));
		box-sizing: border-box;
		display: flex;
		align-items: center;
		border: 1px solid rgba(255,255,255,.16);
		border-radius: 999px;
		color: var(--ink);
		background: linear-gradient(170deg, rgba(255,255,255,calc(.13 * var(--rd-sheen,1))), rgba(255,255,255,calc(.04 * var(--rd-sheen,1)))), rgba(14,18,28,.42);
	}
	@media (max-width: 767px) {
		:global(.gpage) :global(.gp-ctrl) { top: auto; bottom: calc(-1 * (var(--gp-c-h) + var(--gp-c-gap))); }
	}
	:global(.gp-ctrl) :global(.glass-btn) {
		@include g.glass-btn;
		@include g.icon-btn;
	}
	/* 板の上のガラスのボタンは暗くしない（モック 90 行の .glass3d .glass-btn） */
	:global(.gpage) :global(.glass-btn) { --rd-dark-btn: 0; }
	/* カプセルの中のボタンは、上のナビのカプセルの中のボタンと同じく地を消し、乗せたときだけ薄く明るくする */
	:global(.gpage) :global(.gp-ctrl) :global(.glass-btn) { width: calc(42px / var(--gp-k, 1)); height: calc(42px / var(--gp-k, 1)); background: transparent; border-color: transparent; }
	:global(.gpage) :global(.gp-ctrl) :global(.glass-btn):hover { background: rgba(255,255,255,.1); }
	:global(.gpage) :global(.gp-ctrl) :global(.glass-btn)[aria-pressed="true"] { background: rgba(255,255,255,.14); }
	/* ぼかしを切ったとき（低い画質を含む）も地を消したまま。上の include が出す no-blur の暗い地（0,4,1）に勝つよう、no-blur の前置きを付けて
	   状態ごとに書き直す（2026-12-10） */
	:global(html.no-blur) & :global(.gpage) :global(.gp-ctrl) :global(.glass-btn) { background: transparent; }
	:global(html.no-blur) & :global(.gpage) :global(.gp-ctrl) :global(.glass-btn):hover { background: rgba(255,255,255,.1); }
	:global(html.no-blur) & :global(.gpage) :global(.gp-ctrl) :global(.glass-btn)[aria-pressed="true"] { background: rgba(255,255,255,.14); }
	:global(.gpage) :global(.gp-ctrl) :global(.ti) { font-size: calc(19px / var(--gp-k, 1)); }
	:global(.gpage) :global(.gp-ctrl-sep) { flex: none; width: calc(1px / var(--gp-k, 1)); height: calc(18px / var(--gp-k, 1)); margin: 0 calc(3.5px / var(--gp-k, 1)); border-radius: 1px; background: rgba(255,255,255,.14); }
	/* 遠くの写しの板：消さずに透明のまま残す（視界に入るときにつかえない）。後ろをにじませる処理だけ止める */
	:global(.gpage.gp-far) { -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: none; }
	/* 見えない板の中で回り続ける飾りも休ませる。近づいて .gp-far が外れると、止めた所から続きを動かす */
	:global(.gpage.gp-far *) { animation-play-state: paused !important; }
}

/* 上のナビの段にカプセルを出しているとき（chrome/VTempControls.vue）は、板の外のカプセルを隠す。
   #v-css3d は .glass-pages の外（親）なので、.glass-pages の入れ子の中には書かない（2026-12-10 利用者の指摘「閉じる・拡大のボタンが 2 つ重なって出る」：
   入れ子に書いていたため「.glass-pages の中の #v-css3d」になって当たらず、2 つが同じ所に重なっていた） */
:global(#v-css3d[data-temp-ctrl-up] .gp-ctrl) { display: none; }

/* 「ガラスのぼかし」を切ったとき（低い画質を含む。モック :root.no-blur の 476・477 行） */
:global(html.no-blur) :global(.glass-pages) :global(.glass3d) {
	-webkit-backdrop-filter: none !important;
	backdrop-filter: none !important;
	background: linear-gradient(rgba(6,10,18,var(--rd-dark,0)), rgba(6,10,18,var(--rd-dark,0))), linear-gradient(160deg, rgba(40,46,60,.86), rgba(18,22,32,.84));
}
</style>
