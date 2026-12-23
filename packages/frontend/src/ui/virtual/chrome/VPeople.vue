<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
左上のカプセルの人の所と一覧（設計 4.4・6.4。モック ui/people.js の「左上のカプセルの人の所」の写し）。
この火を囲んでいる人の顔と、オンラインの数（緑のまるとかず）。押すとカプセルが幅と高さを一緒に伸ばして一覧になり、このボタンは × に変わる。
もう一度押す・Esc・外を押すと縮む。一覧は左上の島（V_LEFT_ISLAND）の胴の置き場に Teleport で描く。
VChrome の #people の口（1 行目の札のあと）に置く。中身（火の人・数・オンラインの一覧・階）は virtual.vue が props で渡す（設計 6.3）。
手を振る・一覧の開け閉め・行を押したことは知らせるだけ（wave・roster・person。行を押すと virtual.vue が人の小さなカードを開く）。
DOM・class 名・aria・CSS の値と時間はモックのまま。要素には CSS モジュールの class とモックの素の class 名の両方を付ける
（VChrome の fit が .lc-people .faces・.lc-people .online-n を素の名前で測る）。
-->

<template>
<i :class="c('lc-sep')" aria-hidden="true"></i>
<button
	ref="btnEl"
	type="button"
	:class="c('lc-people')"
	:aria-expanded="rosterOpen"
	aria-controls="lc-roster"
	:aria-label="btnLabel"
	:title="btnLabel"
	@click="setRoster(!rosterOpen)"
>
	<span :class="c('faces')" aria-hidden="true">
		<canvas v-for="p in chipFaces" :key="p.id" v-face="{ person: p, image: p.image ?? null, size: 44 }"></canvas>
	</span>
	<span :class="c('online')" aria-hidden="true">
		<span :class="c('online-dot')"></span>
		<span :class="c('online-n')">{{ chipText }}</span>
	</span>
	<!-- 開いている間は、この人のボタンそのものが × になる（別の × は置かない） -->
	<i class="ti ti-x" :class="c('lc-people-x')" aria-hidden="true"></i>
</button>
<Teleport v-if="rosterEl" :to="rosterEl">
	<section v-for="sec in sections" :key="sec.id" :class="c('lc-sec')">
		<div :class="c('lc-sec-head')">
			<h3 :id="`lc-${sec.id}`">{{ sec.title }}</h3>
			<span :class="c('lc-n')">{{ i18n.tsx._hata._uiV.people.count({ n: countOf(sec) }) }}</span>
			<button v-if="sec.id === 'fire'" type="button" :class="c('glass-btn', 'icon-btn', 'lc-wave')" data-key="wave" :aria-label="T.wave" :title="T.wave" @click="emit('wave')">
				<i class="ti ti-hand-stop" aria-hidden="true"></i>
			</button>
		</div>
		<ul :class="c('lc-rows')" :aria-labelledby="`lc-${sec.id}`">
			<li v-for="r in sec.rows" :key="r.person.id">
				<button type="button" :class="c('lc-person')" :data-key="`p-${r.person.id}`" @click="onRow(r, $event)">
					<canvas v-face="{ person: r.person, image: imageOf(r.person), size: 64 }"></canvas>
					<!-- 名前は本物の MkUserName と同じく plain の Mfm（絵文字を絵にする） -->
					<span :class="c('lc-name')"><span :class="c('lc-name-text')"><Mfm :text="r.person.name" :author="authorOf(r.person)" :plain="true" :nowrap="true"/></span><span v-if="r.isMe" :class="c('lc-me')">{{ T.me }}</span></span>
					<span :class="c('lc-handle')">{{ r.person.handle ?? '' }}</span>
					<span :class="c('lc-place', r.place)">
						<i :class="`ti ti-${placeOf(r.place)[1]}`" aria-hidden="true"></i>
						<span>{{ placeOf(r.place)[0] }}</span>
					</span>
				</button>
			</li>
		</ul>
		<p v-if="moreOf(sec) > 0" :class="c('lc-more')">{{ i18n.tsx._hata._uiV.people.more({ n: moreOf(sec) }) }}</p>
	</section>
</Teleport>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, onMounted, onUnmounted, ref, shallowReactive, useCssModule, useTemplateRef, watch } from 'vue';
import { rosterSections } from '../logic/online-roster.js';
import { loadAvatarImage } from '../data/avatar.js';
import { escStack } from '../esc.js';
import { V_CHROME, V_LEFT_ISLAND, V_WORLD } from '../inject.js';
import { vFace } from './face.js';
import type * as Misskey from 'cherrypick-js';
import type { VOnlineUser } from '../data/online.js';
import type { VLeftWant } from '../inject.js';
import type { VFloor, VPerson } from '../world-types.js';
import Mfm from '@/components/global/MkMfm.js';
import { i18n } from '@/i18n.js';

/** オンラインの一覧の人（place は Task 9 の API の「いる所」） */
type OnlinePerson = VPerson & { place: VOnlineUser['place'] };
type RosterPerson = Parameters<typeof rosterSections>[0]['me'];
/** 一覧の節（rosterSections の結果。人は渡した VPerson のまま。いる所は Task 9 の 2 つも来るので字で持つ） */
type Section = { id: string; title: string; rows: Array<{ person: VPerson; place: string; isMe: boolean }> };

const props = defineProps<{
	/** 自分（一覧の先頭） */
	me: VPerson;
	/** この火（2F は閲覧室）を囲んでいる人（自分を除く。顔の絵が読めていれば image が付いてくる） */
	fire: readonly VPerson[];
	/** オンラインの数（まだ届いていないときは null で「–」） */
	online: number | null;
	/** 一覧の「オンライン」に出す人（この火にいる人は一覧の側で除く） */
	onlinePeople: readonly OnlinePerson[];
	/** いまいる階（2F は集まりの名前が「この閲覧室」になり、手を振るがない） */
	floor: VFloor;
	/** 入力バーに出している上の段（お知らせの帯）の高さ（px。出していなければ 0。VInputBar の annHeight） */
	annHeight?: number;
}>();

const emit = defineEmits<{
	/** 手を振るを押した */
	wave: [];
	/** 一覧を開いた・閉じた（開いている間は、virtual.vue がオンラインの一覧を読み直す） */
	roster: [open: boolean];
	/** 行を押した（x・y は行の真ん中の下。virtual.vue が、そこに人の小さなカードを開く） */
	person: [p: { person: VPerson; x: number; y: number; isMe: boolean }];
}>();

const T = computed(() => i18n.ts._hata._uiV.people);
const garden = computed(() => props.floor === 3 ? i18n.ts._hata._uiV.hataria.people : null);

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

// 伸びた一覧の幅の上限と、下に空けておく高さ（入力バーに届かない）
const ROSTER_W = 320;
const ROSTER_BOTTOM = 108;

// 一覧の「いる所」の名前と絵（モックの PLACES に、Task 9 の upper・other-study を足したもの）
// 2F 書斎にいる間は、いまいる階の集まりが「この閲覧室」、1F の火を囲んでいる人は「1F ラウンジ」（フロアの設計 5.7）
const PLACES = computed<Record<string, [string, string]>>(() => {
	const p = T.value.places;
	return {
		fire: garden.value ? [garden.value.here, 'plant-2'] : [p.fire, 'campfire'],
		study: [p.study, 'books'],
		lounge: [p.lounge, 'campfire'],
		'other-fire': [p.otherFire, 'flame'],
		roof: [p.roof, 'plant-2'],
		'other-roof': [p.otherRoof, 'plant-2'],
		hataskey: [p.hataskey, 'apps'],
		upper: [p.upper, 'books'],
		'other-study': [p.otherStudy, 'books'],
	};
});
const placeOf = (place: string) => PLACES.value[place] ?? PLACES.value.hataskey;

const chrome = inject(V_CHROME, null);
const island = inject(V_LEFT_ISLAND, null);
const world = inject(V_WORLD, null);

const btnEl = useTemplateRef<HTMLButtonElement>('btnEl');
const rosterOpen = ref(false);

/** 一覧の置き場（左上の島の胴の中）。島が入る前に頼んでも、入ったときに作られる */
const rosterPanel = island?.panel('roster', {
	class: c('lc-roster'),
	attrs: { id: 'lc-roster', role: 'region', 'aria-label': T.value.label },
	bottom: ROSTER_BOTTOM,
	exclusive: true,
	onEvict: () => setRoster(false, { quiet: true }),
}) ?? null;
const rosterEl = computed(() => rosterPanel?.el.value ?? null);

// ── カプセルの人の所 ──
const chipFaces = computed(() => props.fire.slice(0, 3));
const chipText = computed(() => (props.online == null ? '–' : String(props.online)));
const peopleLabel = computed(() => i18n.tsx._hata._uiV.people.labelCounts({
	online: props.online == null ? '–' : i18n.tsx._hata._uiV.people.count({ n: props.online }),
	place: props.floor === 2 ? T.value.places.study : placeOf('fire')[0],
	n: props.fire.length + 1,
}));
/** 開いている間は「一覧を閉じる」 */
const btnLabel = computed(() => (rosterOpen.value ? T.value.closeRoster : peopleLabel.value));

// ── 一覧 ──
// オンラインの人の「いる所」には Task 9 の upper・other-study も来る（online-roster.js の JSDoc の型は狭いので合わせる。R34）
const onlineForRoster = computed<RosterPerson[]>(() => props.onlinePeople.map(p => ({ ...p, place: p.place as RosterPerson['place'] })));
const sections = computed<Section[]>(() => rosterSections({
	atFire: [...props.fire], online: onlineForRoster.value, me: props.me, floor: props.floor,
	titles: garden.value ? { ...T.value.sections, fire: garden.value.group } : T.value.sections,
})
	.map(sec => ({ id: sec.id, title: sec.title, rows: sec.rows.map(r => ({ person: r.person as VPerson, place: r.place as string, isMe: r.isMe })) })));

/** 名前の絵文字を引くサーバー（Mfm の author）。人のカード（VPersonCard）と同じく、ハンドル（@ユーザー名@ホスト）から取る */
const authorOf = (p: VPerson) => ({ host: p.handle.split('@')[2] ?? null }) as Misskey.entities.UserLite;

/** 行を押した：その行の真ん中の下に、人の小さなカードを開いてもらう（モック people.js の openCard(…, { below: true })） */
function onRow(r: Section['rows'][number], e: MouseEvent) {
	const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
	emit('person', { person: r.person, x: rect.left + rect.width / 2, y: rect.bottom, isMe: r.isMe });
}

const countOf = (sec: Section) => (sec.id === 'online' && props.online != null ? props.online : sec.rows.length);
const moreOf = (sec: Section) => (sec.id === 'online' && props.online != null ? props.online - (props.fire.length + 1) - sec.rows.length : 0);

// 顔の絵。火の人の絵は virtual.vue が読んで付けてくる。自分とオンラインの人の絵は、一覧を開いたときにここで読む（読めなければ作った顔のまま）
const faceImages = shallowReactive(new Map<string, { url: string | null; image: HTMLImageElement | null }>());
const imageOf = (p: VPerson) => p.image ?? faceImages.get(p.id)?.image ?? null;

function loadFaces() {
	for (const p of [props.me, ...props.onlinePeople]) {
		if (p.image) continue;
		const known = faceImages.get(p.id);
		if (known && known.url === p.avatarUrl) continue;
		const mine = { url: p.avatarUrl, image: null as HTMLImageElement | null };
		faceImages.set(p.id, mine);
		loadAvatarImage(p).then(image => {
			// 読んでいる間に絵が替わった・外れたなら使わない
			if (disposed || image == null || faceImages.get(p.id) !== mine) return;
			faceImages.set(p.id, { url: mine.url, image });
		}).catch(() => {});
	}
}

/** 伸びた一覧の大きさ（幅は画面の左右に同じ余白を残す。高さは中身ぶん。入力バーに届かないよう、左上の島が ROSTER_BOTTOM（とお知らせの段の高さ）で切る） */
function rosterSize(): VLeftWant | null {
	const cap = chrome?.cap.value;
	const roster = rosterEl.value;
	if (!cap || !roster) return null;
	const w = Math.min(ROSTER_W, window.innerWidth - cap.getBoundingClientRect().left * 2);
	roster.style.width = `${w}px`;
	// 入力バーにお知らせの段が出ている間は、その段の高さぶん上で切る（モック people.js の rosterSize）
	return { w, h: roster.scrollHeight, bottom: ROSTER_BOTTOM + (props.annHeight ?? 0) };
}

/** 開け閉め。quiet：ほかのもの（左のメニュー）を開いたので閉じる。フォーカスは動かさない */
function setRoster(open: boolean, { restore = false, quiet = false } = {}) {
	const cap = chrome?.cap.value;
	if (!cap || !rosterPanel || open === rosterOpen.value) return;
	// 開くのは置き場があるとき（左上の島が入っている間）だけ
	if (open && !rosterEl.value) return;
	rosterOpen.value = open;
	if (open) loadFaces();
	// フォーカスがカプセルの外にあっても、Esc で縮む（最後の読み手の I4）
	if (open) escStack.open('roster', () => setRoster(false, { restore: true }));
	else escStack.close('roster');
	// 大きさは左上の島が伸び縮みさせる。開くとほかの押して開くもの（左のメニュー）は閉じる
	rosterPanel.want(open ? rosterSize() : null);
	const btn = btnEl.value;
	const active = window.document.activeElement;
	if (btn && !quiet && (restore || (!open && cap.contains(active) && active !== btn))) btn.focus({ preventScroll: true });
	emit('roster', open);
}

/** 開いている間に人が来た・帰った、画面の大きさが変わった：描き直した中身に大きさを合わせる */
function refreshRoster() {
	if (!rosterOpen.value) return;
	rosterPanel?.want(rosterSize());
}

watch(() => [props.fire, props.online, props.onlinePeople, props.floor, props.me], () => {
	if (rosterOpen.value) loadFaces();
	refreshRoster();
}, { flush: 'post' });

// お知らせの段が出た・しまわれた：一覧の下の端を合わせ直す
watch([() => props.annHeight, garden], refreshRoster, { flush: 'post' });

/** 外を押したら縮む（人のカードの上は外に数えない）。フォーカスは押した先に任せる */
function onPointerDownOutside(e: PointerEvent) {
	const cap = chrome?.cap.value;
	const t = e.target;
	if (rosterOpen.value && cap && !(t instanceof Node && cap.contains(t)) && !(t instanceof Element && t.closest('.person-card'))) setRoster(false);
}

function onCapKeydown(e: KeyboardEvent) {
	if (e.key !== 'Escape' || !rosterOpen.value) return;
	e.stopPropagation();
	setRoster(false, { restore: true });
}

/** 焚き火のページにいる度合い（0〜1）。焚き火のページ以外では、左上のカプセルの人の所を縮めて戻るだけにする */
let offFire: boolean | null = null;

function setOnFire(k: number) {
	const off = k < 0.5;
	if (off && rosterOpen.value) setRoster(false);
	if (off === offFire) return;
	offFire = off;
	chrome?.setCapFlag('off-fire', off);
	if (btnEl.value && btnEl.value.inert !== off) btnEl.value.inert = off;
}

const onResize = () => refreshRoster();
let capEl: HTMLElement | null = null;
let disposed = false;
const offs: Array<() => void> = [];

onMounted(() => {
	capEl = chrome?.cap.value ?? null;
	capEl?.addEventListener('keydown', onCapKeydown);
	window.addEventListener('pointerdown', onPointerDownOutside, true);
	window.addEventListener('resize', onResize);
	if (world) {
		offs.push(
			// お知らせのダイアログを開いている間は、景色の薄暗さの分だけ焚き火から離れたことにする（モック main.js の setOnFire(onFire * (1 - dim))）
			world.events.on('frame', f => setOnFire(f.onFire * (1 - f.dim))),
			// ページを移った・扉が閉まり始めたら、一覧を閉じる（モック main.js の closePopups の人の分）
			world.events.on('pageLeave', () => setRoster(false)),
			world.events.on('rideStarted', () => setRoster(false)),
		);
	}
});

onBeforeUnmount(() => {
	disposed = true;
	capEl?.removeEventListener('keydown', onCapKeydown);
	window.removeEventListener('pointerdown', onPointerDownOutside, true);
	window.removeEventListener('resize', onResize);
	for (const off of offs.splice(0)) off();
	if (rosterOpen.value) escStack.close('roster');
	if (offFire) chrome?.setCapFlag('off-fire', false);
});

onUnmounted(() => {
	// 置き場の中の描いたもの（Teleport）が外れてから返す
	rosterPanel?.dispose();
});
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* 絵だけのボタンの基本（手を振る。共有の mixin） */
.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }

/* 人の名前・ハンドルは人が書いた文の字（モック 48 行の .lc-name・.lc-handle の分） */
.lc-name, .lc-handle { font-family: var(--font-content); }

/* 札と人の所の間の区切り（モック 741 行。VChrome の .lc-sep と同じ値） */
.lc-sep { flex: none; width: 1px; height: 18px; margin: 0 3.5px; border-radius: 1px; background: rgba(255,255,255,.14); transition: opacity .38s ease, margin .38s cubic-bezier(.2,.8,.2,1), width .38s cubic-bezier(.2,.8,.2,1); }
/* 人の所（モック 742〜761 行）。.lc-cap の印（tight・off-fire・compact・mini）は VChrome の箱に付くので、素の名前で引く */
:global(.lc-cap.tight) .lc-people { height: 38px; }
.lc-people { flex: none; display: flex; align-items: center; gap: 7px; height: 42px; max-width: 200px; padding: 0 12px 0 9px; border: 0; border-radius: 999px; background: transparent; color: var(--ink); font: inherit; cursor: pointer; overflow: hidden; white-space: nowrap; transition: background .2s, max-width .38s cubic-bezier(.2,.8,.2,1), padding .38s cubic-bezier(.2,.8,.2,1), opacity .3s ease; }
.lc-people:hover { background: rgba(255,255,255,.1); }
.lc-people[aria-expanded="true"] { background: rgba(255,255,255,.14); }
/* 一覧を開いている間、人のボタンは × になる（顔と数が薄れ、× が回って出る。ボタンの幅は変えない） */
.lc-people { position: relative; }
.lc-people > :is(.faces, .online) { transition: opacity .18s ease, max-width .3s cubic-bezier(.2,.8,.2,1), margin .3s cubic-bezier(.2,.8,.2,1); }
.lc-people[aria-expanded="true"] > :is(.faces, .online) { opacity: 0; }
.lc-people-x { position: absolute; left: 50%; top: 50%; margin: -9px 0 0 -9px; font-size: 18px; opacity: 0; transform: rotate(-90deg) scale(.6); transition: opacity .2s ease, transform .3s cubic-bezier(.2,.8,.2,1); }
.lc-people[aria-expanded="true"] > .lc-people-x { opacity: 1; transform: none; }
.lc-people:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }
.lc-people .faces { display: flex; }
.lc-people .faces canvas { width: 22px; height: 22px; border-radius: 50%; margin-left: -7px; box-shadow: 0 0 0 1.5px rgba(10,14,22,.7); }
.lc-people .faces canvas:first-child { margin-left: 0; }
/* 焚き火のページ以外：人の所を縮めて、戻るだけのカプセルにする */
:global(.lc-cap.off-fire) .lc-people { max-width: 0; padding: 0; opacity: 0; }
:global(.lc-cap.off-fire) .lc-sep:not(:global(.lc-floor-sep)) { width: 0; margin: 0; opacity: 0; }
/* 右上のカプセルと並ばないとき：顔を外す（compact）、さらに数も外して緑のまるだけにする（mini）。数は読み上げの名前に残る */
.lc-people .faces, .lc-people .online-n { max-width: 120px; overflow: hidden; transition: max-width .3s cubic-bezier(.2,.8,.2,1), margin .3s cubic-bezier(.2,.8,.2,1), opacity .2s ease; }
:global(.lc-cap.compact) .lc-people .faces { max-width: 0; margin-right: -7px; opacity: 0; }
:global(.lc-cap.mini) .lc-people .online-n { max-width: 0; margin-left: -6px; opacity: 0; }

/* 伸びた一覧（モック 817〜835 行） */
.lc-roster { padding: 2px 10px 12px; overflow-y: auto; overscroll-behavior: contain; }
.lc-sec + .lc-sec { margin-top: 8px; padding-top: 6px; border-top: 1px solid rgba(255,255,255,.08); }
.lc-sec-head { display: flex; align-items: center; gap: 8px; min-height: 38px; padding: 0 2px 0 8px; }
.lc-sec-head h3 { margin: 0; font-size: 12px; font-weight: 600; color: var(--ink-dim); }
.lc-n { font-size: 12px; color: var(--ink-dim); font-variant-numeric: tabular-nums; }
/* 手を振る。VChrome の .lc-cap .icon-btn（42px）より後に効くよう、モックの .lc-cap .lc-wave に .icon-btn を足して詳しくする（値は同じ） */
:global(.lc-cap) .lc-wave.icon-btn { width: 36px; height: 36px; margin-left: auto; }
:global(.lc-cap) .lc-wave :global(.ti) { font-size: 18px; }
.lc-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.lc-person { width: 100%; min-height: 50px; display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; grid-template-rows: auto auto; align-items: center; column-gap: 10px; padding: 6px 10px 6px 8px; border: 0; border-radius: 16px; background: transparent; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.lc-person:hover { background: rgba(255,255,255,.07); }
.lc-person:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }
.lc-person canvas { grid-row: 1 / span 2; width: 34px; height: 34px; border-radius: 50%; }
.lc-name { grid-column: 2; align-self: end; display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 13.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lc-name-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lc-me { flex: none; padding: 1px 7px; border-radius: 999px; background: rgba(255,255,255,.1); color: var(--ink-dim); font-size: 10.5px; font-weight: 500; }
.lc-handle { grid-column: 2; align-self: start; min-width: 0; font-size: 11.5px; color: var(--ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lc-place { grid-column: 3; grid-row: 1 / span 2; display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--ink-dim); white-space: nowrap; }
.lc-place :global(.ti) { font-size: 14px; }
.lc-place.fire { color: #ffc993; }
.lc-more { margin: 4px 0 0; padding: 0 8px; font-size: 12px; color: var(--ink-dim); }

/* この火を囲んでいる人数：緑のまる＋かず（モック 1145〜1148 行） */
.lc-people .online { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
.online-dot { width: 9px; height: 9px; border-radius: 50%; background: #4ade80; box-shadow: 0 0 0 2px rgba(74,222,128,.22), 0 0 10px rgba(74,222,128,.75); animation: online-breathe 3.2s ease-in-out infinite; }
@keyframes online-breathe { 50% { box-shadow: 0 0 0 4px rgba(74,222,128,.12), 0 0 14px rgba(74,222,128,.55); } }
@media (prefers-reduced-motion: reduce) { .online-dot { animation: none; } }
/* ぼかしを切った軽い見た目（低い画質を含む）でも止める。低い画質は景色を 30fps に絞るが、この点が box-shadow を動かし続けると、
   画面の合成が 60Hz で回り続ける（2026-12-10）。点の光はそのまま残す */
:global(html.no-blur) .online-dot { animation: none; }
@media (prefers-reduced-motion: reduce) {
	/* モック 928 行の人の所の分（箱と札の区切りは VChrome） */
	.lc-people, .lc-sep { transition-property: opacity; transition-duration: .2s; }
	/* モック 949 行の .lc-people-x */
	.lc-people-x { transition: opacity .15s; }
}
</style>
