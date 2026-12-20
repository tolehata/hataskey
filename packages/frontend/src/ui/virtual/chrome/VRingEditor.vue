<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
ページを並べる画面（設計 6.4。モック ui/ring-editor.js と index.html 977〜987 行の写し）。virtual.vue が手前の板の層（#v-menus）に置く。
輪に出すページを隠す・足す・並べ替える。形はお気に入りの「表示を選ぶ」と同じく、本物の「ホームを並べ替える」の点線の枠と帯（_v-reorder.scss）：
輪に出ているページは枠に帯と縮小を入れて縦に並べ、帯をつかんで動かす（reorder-drag.ts）。先頭（1F は焚き火・2F は書斎）はいつも先頭で、
つかむ所も隠すボタンもない。足せるページ（隠したもの・もう 1 枚・新しい種類）は 2 列に並べ、＋ で後ろに入る。
変えるのは下書きだけ。✓ で apply（変えたときだけ）と close、× で close。開け閉め・Esc・戻る・扉と階で閉じるのは virtual.vue（data/ring-edit.ts）。
session が null になったら、消える動き（.closing）のあとに外す。
モックは写しの外枠（本物の html の CSS とテーマの値を持つ入れ物）とガラスの層を Shadow DOM に入れていた。ここは .re-host に
暗い既定のテーマの値（darkBaseVars）とガラスの層（.v-glass-skin）を置き、字の組みを本物の html に戻す（glass/_v-real-type.scss）。
同じわけで、.re-host には本物の部品の入れ物の印（.v-real）を付け、UI V の部品の土台（glass/v-base.scss）を中に当てない（頭の段はモックでも影の外なので当てる）。
縮小は種類の絵と札だけ（モックの本物の画面の写真は持たない）。
-->

<template>
<template v-if="shown">
	<div :key="`s${shown.serial}`" :class="[...c('ring-ed-scrim'), ...(closing ? c('closing') : [])]" data-swipe-ignore></div>
	<div
		:key="`p${shown.serial}`"
		:class="[...c('panel', 'glass', 'ring-ed'), ...(closing ? c('closing') : [])]"
		role="dialog"
		aria-modal="true"
		:aria-label="i18n.ts._hata._uiV.ringEd.title"
		data-swipe-ignore
	>
		<header :class="c('re-head')">
			<span :class="c('fp-title')">
				<i class="ti ti-layout-cards" aria-hidden="true"></i>
				<span>{{ i18n.ts._hata._uiV.ringEd.title }}</span>
			</span>
			<span :class="c('re-acts')">
				<button ref="cancelEl" type="button" :class="c('glass-btn', 'icon-btn', 're-cancel')" :aria-label="i18n.ts._hata._uiV.ringEd.cancel" :title="i18n.ts._hata._uiV.ringEd.cancel" @click="finish(false)">
					<i class="ti ti-x" aria-hidden="true"></i>
				</button>
				<button ref="okEl" type="button" :class="c('glass-btn', 'icon-btn', 're-ok')" :aria-label="i18n.ts._hata._uiV.ringEd.ok" :title="i18n.ts._hata._uiV.ringEd.ok" @click="finish(true)">
					<i class="ti ti-check" aria-hidden="true"></i>
				</button>
			</span>
		</header>
		<div ref="scrollEl" :class="c('re-scroll')">
			<div :class="c('re-host', glassSkinClass, realContentClass)" :style="darkVars">
				<div ref="reEl" :class="c('re')">
					<p :class="c('re-cap')">{{ i18n.ts._hata._uiV.ringEd.shown }}</p>
					<div ref="rowsEl" :class="c('re-rows')">
						<div v-for="(entry, i) in draft" :key="entry.uid" :class="c('home-slot')" data-editing="true" :data-uid="entry.uid" :data-fixed="isFixed(entry) ? '' : undefined">
							<div :class="c('home-slot-head')">
								<div :class="c('card-bar')" data-home-card-bar @pointerdown="onGrip($event, entry)">
									<!-- 先頭（焚き火・書斎・空中庭園）は名前と「いつも最初」だけ -->
									<template v-if="isFixed(entry)">
										<i :class="['ti', `ti-${anchorIcon(shown.floor)}`, ...c('re-lead')]" aria-hidden="true"></i>
										<span :class="c('card-bar-label', 're-name')">{{ anchorName(shown.floor) }}</span>
										<span :class="c('re-fixed')">{{ i18n.ts._hata._uiV.ringEd.fixed }}</span>
									</template>
									<template v-else>
										<i class="ti ti-grip-vertical" aria-hidden="true"></i>
										<span :class="c('card-bar-label', 're-name')">{{ pageLabel(entry) }}</span>
										<button type="button" :class="c('card-bar-move')" :aria-label="i18n.tsx._hata._uiV.ringEd.up({ name: pageLabel(entry) })" data-move="up" :disabled="i <= 1" @click.stop="edit(ringNudge(draft, entry.uid, -1), entry.uid, 'up')">
											<i class="ti ti-arrow-up" aria-hidden="true"></i>
										</button>
										<button type="button" :class="c('card-bar-move')" :aria-label="i18n.tsx._hata._uiV.ringEd.down({ name: pageLabel(entry) })" data-move="down" :disabled="i === draft.length - 1" @click.stop="edit(ringNudge(draft, entry.uid, 1), entry.uid, 'down')">
											<i class="ti ti-arrow-down" aria-hidden="true"></i>
										</button>
										<button type="button" :class="c('card-bar-move')" :aria-label="i18n.tsx._hata._uiV.ringEd.hide({ name: pageLabel(entry) })" data-remove @click.stop="edit(ringHide(draft, entry.uid, { floor: shown.floor }), entry.uid, 'remove', i)">
											<i class="ti ti-minus" aria-hidden="true"></i>
										</button>
									</template>
								</div>
							</div>
							<div :class="c('home-slot-body')">
								<div :class="[...c('re-thumb'), ...(isFixed(entry) ? c('fire') : [])]">
									<i :class="[thumbIcon(entry), ...c('re-big')]" aria-hidden="true"></i>
									<div v-if="chips(entry).length" :class="c('re-chips')">
										<span v-for="(s, k) in chips(entry).slice(0, 4)" :key="k" :class="c('re-chip')">{{ s }}</span>
									</div>
								</div>
							</div>
						</div>
					</div>
					<p :class="c('re-note')">{{ i18n.tsx._hata._uiV.ringEd.note({ name: anchorName(shown.floor) }) }}</p>
					<p :class="c('re-cap')">{{ i18n.ts._hata._uiV.ringEd.addable }}<span :class="c('re-full')" role="status" :hidden="!full">{{ i18n.tsx._hata._uiV.ringEd.max({ max: RING_MAX }) }}</span></p>
					<div :class="c('re-tray')">
						<!-- 足せるページ：名前・印・＋。札のどこを押しても後ろに入る（16 枚あるときは押せない） -->
						<template v-if="addable.length">
							<div v-for="a in addable" :key="a.kind" :class="c('re-add')" :data-kind="a.kind" :aria-disabled="full" @click="full || add(a.kind)">
								<div :class="c('card-bar')">
									<span :class="c('card-bar-label', 're-name')">{{ kindName(a.kind) }}</span>
									<span :class="c('re-why')">{{ whyText(a.why) }}</span>
									<button type="button" :class="c('card-bar-move')" :data-add="a.kind" :aria-label="i18n.tsx._hata._uiV.ringEd.add({ name: kindName(a.kind) })" :disabled="full" @click.stop="add(a.kind)">
										<i class="ti ti-plus" aria-hidden="true"></i>
									</button>
								</div>
								<div :class="c('re-thumb')">
									<i :class="[thumbIcon({ uid: a.kind, kind: a.kind }), ...c('re-big')]" aria-hidden="true"></i>
								</div>
							</div>
						</template>
						<p v-else :class="c('re-empty')">{{ full ? i18n.tsx._hata._uiV.ringEd.fullTray({ max: RING_MAX }) : i18n.ts._hata._uiV.ringEd.noneTray }}</p>
					</div>
					<!-- 画面のいちばん下に Tips：この画面の別の開き方 -->
					<p :class="c('re-tip')">
						<i class="ti ti-bulb" aria-hidden="true"></i>
						<span :class="c('re-tip-text')">
							<b>{{ i18n.ts._hata._uiV.ringEd.tipTitle }}</b>
							<span>{{ i18n.ts._hata._uiV.ringEd.tip }}</span>
						</span>
					</p>
				</div>
			</div>
		</div>
	</div>
</template>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useCssModule, useTemplateRef, watch } from 'vue';
import { PAGE_KINDS, RING_MAX, ringAdd, ringAddable, ringHide, ringMove, ringNudge } from '../logic/page-ring.js';
import { darkBaseVars, glassSkinClass, realContentClass } from '../glass/index.js';
import { favoriteCardNames } from '../data/favorites-cards.js';
import { anchorIcon, anchorName } from './floor-display.js';
import { KIND_ICONS } from './page-dots.js';
import { kindName, pageLabel, timelineName } from './page-names.js';
import { startDrag } from './reorder-drag.js';
import type { VRingEditSession } from '../data/ring-edit.js';
import type { VRingEntry } from '../world-types.js';
import { basicTimelineIconClass, isBasicTimeline, trendingTimelineIconClass } from '@/timelines.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	/** 開いている画面（閉じていれば null） */
	session: VRingEditSession | null;
}>();
const emit = defineEmits<{
	/** ✓ で決めた並び（変えたときだけ。臨時のページは含まない） */
	apply: [next: VRingEntry[]];
	/** × か ✓ を押した */
	close: [];
}>();

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

/** 消える動きの長さ（モックの setTimeout 220。CSS の .closing の .22s） */
const CLOSE_MS = 220;
// 暗い既定のテーマの変数は 1 度だけ作る
const darkVars = darkBaseVars();

const cancelEl = useTemplateRef<HTMLButtonElement>('cancelEl');
const okEl = useTemplateRef<HTMLButtonElement>('okEl');
const scrollEl = useTemplateRef<HTMLElement>('scrollEl');
const reEl = useTemplateRef<HTMLElement>('reEl');
const rowsEl = useTemplateRef<HTMLElement>('rowsEl');

/** 描いている画面（閉じている途中も残す） */
const shown = shallowRef<VRingEditSession | null>(null);
const closing = ref(false);
/** 下書きの輪 */
const draft = shallowRef<VRingEntry[]>([]);
/** 開いたときの輪（✓ で変えたかを見る） */
let start = '';
let closeTimer: number | null = null;

const full = computed(() => draft.value.length >= RING_MAX);
const addable = computed(() => (shown.value ? ringAddable(draft.value, { floor: shown.value.floor }) as { kind: string; why: string }[] : []));

/** 先頭に固定のページ（焚き火・書斎・空中庭園）か */
function isFixed(entry: VRingEntry): boolean {
	return !!(PAGE_KINDS as Partial<Record<string, { fixed?: boolean }>>)[entry.kind]?.fixed;
}

/** 足せる理由の印 */
function whyText(why: string): string {
	const table = i18n.ts._hata._uiV.ringEd.why;
	return Object.hasOwn(table, why) ? table[why as keyof typeof table] : '';
}

/** 縮小の絵（モック main.js の ringThumb の icon）。タイムラインは種類の絵（足すときの種類のないものはホーム） */
function thumbIcon(entry: Pick<VRingEntry, 'uid' | 'kind' | 'tl'>): string {
	if (shown.value && isFixed(entry)) return `ti ti-${anchorIcon(shown.value.floor)}`;
	if (entry.kind !== 'timeline') return `ti ti-${KIND_ICONS[entry.kind] ?? 'file'}`;
	if (isBasicTimeline(entry.tl)) return basicTimelineIconClass(entry.tl);
	return entry.tl === 'trending' ? trendingTimelineIconClass() : basicTimelineIconClass('home');
}

/** 縮小の札：タイムラインは種類の名前、お気に入りは選んだカードの名前（モックの ringThumb の chips） */
function chips(entry: VRingEntry): string[] {
	if (entry.kind === 'timeline') return entry.tl ? [timelineName(entry.tl)] : [];
	if (entry.kind === 'favorites') return favoriteCardNames(entry.cards ?? null);
	return [];
}

watch(() => props.session, s => {
	if (s) {
		if (closeTimer != null) window.clearTimeout(closeTimer);
		closeTimer = null;
		closing.value = false;
		shown.value = s;
		draft.value = s.ring.map(entry => ({ ...entry }));
		start = JSON.stringify(s.ring);
		void nextTick(focusFirst);
	} else if (shown.value && !closing.value) {
		closing.value = true;
		closeTimer = window.setTimeout(() => {
			closeTimer = null;
			shown.value = null;
			closing.value = false;
		}, CLOSE_MS);
	}
}, { immediate: true });

onBeforeUnmount(() => {
	if (closeTimer != null) window.clearTimeout(closeTimer);
});

/** 最初の枠（先頭の次）の押せる最初のボタン（「後ろへ」）か、やめる */
function focusFirst() {
	const first = rowsEl.value?.querySelector<HTMLButtonElement>('[data-uid]:not([data-fixed]) button:not(:disabled)') ?? cancelEl.value;
	first?.focus({ preventScroll: true });
}

/** ✓（keep）と ×。閉じるのは virtual.vue（close を受けて session を null にする） */
function finish(keep: boolean) {
	if (closing.value) return;
	if (keep && JSON.stringify(draft.value) !== start) emit('apply', draft.value);
	emit('close');
}

function add(kind: string) {
	if (!shown.value) return;
	void edit(ringAdd(draft.value, kind, { floor: shown.value.floor }), kind, 'add');
}

/** 帯をつかむ：枠ごと指に付いて動き、離したところへ入る。先頭より前へは入らない */
function onGrip(ev: PointerEvent, entry: VRingEntry) {
	const rows = rowsEl.value;
	const scroller = scrollEl.value;
	const slot = (ev.currentTarget as HTMLElement).closest<HTMLElement>('[data-uid]');
	if (closing.value || isFixed(entry) || !rows || !scroller || !slot) return;
	startDrag({
		scroller,
		rows,
		slot,
		from: [...rows.children].indexOf(slot),
		event: ev,
		min: 1,
		onDrop: (from, to) => { void edit(ringMove(draft.value, from, to), entry.uid, 'grip'); },
	});
}

/** 下書きを変えて描き直し、フォーカスを近いボタンへ戻す（モックの edit） */
async function edit(next: VRingEntry[], key: string, what: 'up' | 'down' | 'add' | 'remove' | 'grip', at = -1) {
	if (closing.value) return;
	const before = draft.value.map(entry => entry.uid);
	draft.value = next;
	await nextTick();
	const q = (s: string) => reEl.value?.querySelector<HTMLElement>(s) ?? null;
	let again: HTMLElement | null = null;
	if (what === 'up' || what === 'down') {
		const b = q(`[data-uid="${key}"] [data-move="${what}"]`) as HTMLButtonElement | null;
		again = b && !b.disabled ? b : q(`[data-uid="${key}"] button:not(:disabled)`);
	} else if (what === 'add') {
		const added = draft.value.find(entry => !before.includes(entry.uid));
		if (added) {
			again = q(`[data-uid="${added.uid}"] [data-remove]`);
			reveal(q(`[data-uid="${added.uid}"]`));
		}
	} else if (what === 'remove') {
		// 隠したら次の枠の −、なければ前の枠の −（先頭には − がないので、足せるページの ＋）
		const rows = [...(rowsEl.value?.children ?? [])];
		again = rows[at]?.querySelector<HTMLElement>('[data-remove]') ?? rows[at - 1]?.querySelector<HTMLElement>('[data-remove]') ?? q('.re-tray [data-add]:not(:disabled)') ?? okEl.value;
	} else {
		again = q(`[data-uid="${key}"] button:not(:disabled)`);
	}
	again?.focus({ preventScroll: true });
}

/** 枠が見えるように、画面の中だけを送る */
function reveal(node: HTMLElement | null) {
	const scroller = scrollEl.value;
	if (!node || !scroller) return;
	const h = scroller.getBoundingClientRect();
	const r = node.getBoundingClientRect();
	const dy = r.bottom > h.bottom ? r.bottom - h.bottom + 12 : r.top < h.top ? r.top - h.top - 12 : 0;
	if (dy) scroller.scrollBy({ top: dy, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;
@use '../glass/v-real-type' as t;
@use './v-reorder' as r;

.glass { @include g.glass; }
.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }
/* モック 105・127 行の .panel・.fp-title */
.panel { position: absolute; border-radius: 20px; padding: 14px; }
.fp-title { display: inline-flex; align-items: center; gap: 7px; font-size: 14px; letter-spacing: .08em; }
@include g.keyframes-fade-in;
@include g.keyframes-fade-out;
@include g.keyframes-pf-in;
@include g.keyframes-pf-out;

/* ページを並べる画面（モック index.html 977〜987 行）。真ん中に浮かぶガラスの板 */
.ring-ed-scrim { position: absolute; inset: 0; z-index: 35; background: radial-gradient(120% 90% at 50% 40%, rgba(8,10,16,.25), rgba(8,10,16,.6)); animation: fade-in .3s ease; }
.ring-ed-scrim.closing { animation: fade-out .22s ease forwards; }
.ring-ed { position: absolute; z-index: 36; left: 50%; top: 50%; width: min(560px, calc(100vw - 24px)); height: min(860px, calc(100dvh - max(24px, env(safe-area-inset-top)) - max(24px, env(safe-area-inset-bottom)))); transform: translate(-50%, -50%); display: grid; grid-template-rows: auto minmax(0, 1fr); padding: 0; overflow: hidden; border-radius: 26px; animation: pf-in .45s cubic-bezier(.2,.8,.2,1); }
.ring-ed.closing { animation: pf-out .22s ease forwards; }
.re-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 12px 10px 18px; border-bottom: 1px solid rgba(255,255,255,.08); }
.re-acts { display: flex; gap: 8px; }
.ring-ed .re-ok, :global(html.no-blur) .ring-ed .re-ok { color: #2a1a0e; background: linear-gradient(#ffd9a8, #ffb878); border-color: rgba(255, 226, 190, .7); box-shadow: 0 0 16px rgba(255, 170, 90, .35); }
.re-scroll { min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 4px 14px 0; scrollbar-width: thin; }
/* 中身は本物の html の字の組み（モックは写しの根の中に組んでいた） */
.re-host { display: block; @include t.real-html-type; }
@media (prefers-reduced-motion: reduce) { .ring-ed, .ring-ed-scrim { animation: none; } }

/* 中身（モック ring-editor.js の RE_CSS）。帯と点線の枠は本物の並べ替えの写し（_v-reorder.scss） */
@include r.kit;
.re { display: flex; flex-direction: column; gap: 10px; padding: 2px 2px 20px; }
.re-cap { display: flex; align-items: center; gap: 8px; margin: 10px 4px 0; font-size: 11px; font-weight: 700; letter-spacing: .06em; color: var(--hl-muted); }
.re-cap:first-child { margin-top: 2px; }
.re-cap .re-full { margin-left: auto; color: var(--hl-accent); font-weight: 600; letter-spacing: .02em; }
.re-rows { display: flex; flex-direction: column; gap: 10px; position: relative; }
.re-rows > .home-slot { background: color-mix(in srgb, var(--hl-bg) 35%, transparent); transition: transform .22s cubic-bezier(.2,.75,.2,1), box-shadow .22s, opacity .2s; }
.re-rows > .home-slot[data-dragging] { transition: box-shadow .22s; z-index: 2; box-shadow: 0 16px 36px rgba(0,0,0,.45); cursor: grabbing; }
.re-rows > .home-slot[data-fixed] { border-style: solid; border-color: color-mix(in srgb, var(--hl-accent) 45%, var(--hl-line2)); }
.re .card-bar { touch-action: none; }
.re [data-fixed] .card-bar, .re-add .card-bar { touch-action: auto; }
.re .card-bar-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.re .card-bar-move { position: relative; }
.re .card-bar-move::after { content: ''; position: absolute; inset: -7px -3px; }
.re-fixed { flex: none; font-size: 11px; font-weight: 600; padding: 3px 9px; border-radius: 999px; color: var(--hl-accent); background: color-mix(in srgb, var(--hl-accent) 14%, transparent); }
.re-lead { flex: none; font-size: 16px; color: var(--hl-accent); margin: 0 2px 0 4px; }
.re-thumb { position: relative; height: 96px; border-radius: 12px; overflow: hidden; display: grid; place-items: center;
	background: radial-gradient(120% 140% at 20% 0%, color-mix(in srgb, var(--hl-accent) 22%, transparent), transparent 60%), linear-gradient(160deg, color-mix(in srgb, var(--hl-panel2) 85%, transparent), color-mix(in srgb, var(--hl-bg) 70%, transparent)); }
.re-thumb::after { content: ''; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(transparent 55%, rgba(8,10,16,.45)); }
.re-thumb .re-big { position: relative; font-size: 38px; color: var(--hl-accent); filter: drop-shadow(0 4px 14px color-mix(in srgb, var(--hl-accent) 45%, transparent)); }
.re-thumb.fire .re-big { font-size: 44px; color: #ffb878; filter: drop-shadow(0 0 18px rgba(255,150,70,.6)); }
.re-thumb.fire { background: radial-gradient(90% 120% at 50% 110%, rgba(255,140,60,.5), transparent 60%), linear-gradient(160deg, #1a1410, #0d0b0a); }
.re-chips { position: absolute; z-index: 1; left: 8px; bottom: 8px; display: flex; flex-wrap: wrap; gap: 4px; max-width: calc(100% - 16px); }
.re-chip { font-size: 11px; font-weight: 600; line-height: 1.2; padding: 4px 9px; border-radius: 999px; color: #fff; background: rgba(10,12,18,.62); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); white-space: nowrap; }
.re-note { margin: 0 6px; font-size: 11px; line-height: 1.6; color: var(--hl-muted); }
.re-tip { display: flex; align-items: flex-start; gap: 9px; margin: 8px 2px 0; padding: 10px 12px; border-radius: 14px; border: 1px solid var(--hl-line); background: color-mix(in srgb, var(--hl-panel) 35%, transparent); font-size: 11.5px; line-height: 1.6; color: var(--hl-muted); }
.re-tip :global(.ti) { flex: none; font-size: 16px; line-height: 1.15; color: var(--hl-accent); }
.re-tip-text { display: grid; gap: 1px; }
.re-tip-text b { font-size: 11px; font-weight: 700; color: var(--hl-text, currentColor); }
.re-tray { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.re-add { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 5px; border-radius: 18px; border: 1.5px solid var(--hl-line); background: color-mix(in srgb, var(--hl-panel) 45%, transparent); cursor: pointer; transition: border-color .2s, transform .2s, opacity .2s; }
.re-add:hover { border-color: var(--hl-accent); }
.re-add:active { transform: scale(.98); }
.re-add[aria-disabled=true] { opacity: .45; cursor: default; transform: none; }
.re-add[aria-disabled=true]:hover { border-color: var(--hl-line); }
.re-add .card-bar { cursor: pointer; padding-left: 10px; flex-wrap: wrap; row-gap: 4px; }
.re-add .re-thumb { height: 56px; border-radius: 12px; }
.re-add .re-thumb .re-big { font-size: 26px; }
.re-why { flex: none; font-size: 10px; font-weight: 600; padding: 2px 7px; border-radius: 999px; border: 1px solid var(--hl-line2); color: var(--hl-muted); white-space: nowrap; }
.re-empty { border: 1.5px dashed var(--hl-line2); border-radius: 20px; padding: 18px 14px; text-align: center; font-size: 12px; line-height: 1.6; color: var(--hl-muted); }
@media (prefers-reduced-motion: reduce) { .re-rows > .home-slot, .re-add { transition: none; } }
</style>
