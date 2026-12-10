<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
お気に入りのページ（設計 6.5.2。モック ui/favorites-page.js と index.html 506〜531 行の写し）。VPageHost が板の入れ物へ Teleport で置く。
柱は、本物の Hatask のホームを、選んだ 4 枚までのカードだけのスマホの 1 列で描く（VAppPane → HatagoesPane の homeLayout。data/favorites-cards.ts）。
モックはホームのスマホの写しのカードを Shadow DOM に積んでいたが、ここは本物の部品なので Shadow DOM は使わない。
見出しはモックの部品。編集の入口は、利用者の頼みで見出しの右の「表示を選ぶ」をやめ、ページの一番下の「✎ 編集」だけにした（選ぶ間の × と ✓ は見出しの右）。選ぶ画面はモックの形のまま（本物の「ホームを並べ替える」の点線の枠と帯。_v-reorder.scss）：
選んだカードは枠に縦に並べ、帯をつかんで動かす（reorder-drag.ts）。残りのカードは見本を 2 列に並べ、押すと入る。× と ✓ は見出しの右。
選んでいる間は、覚えている並びの写しだけを変える。✓ で輪の項目の cards に書き（ringEntry → VPageHost → virtual.vue）、× と Esc では捨てる。
Esc は、このページの中で押したときだけ受ける（窓全体で受けると、ほかの板の Esc まで奪うため。chrome/esc.ts の積み重ねには入れない）。
中のホームの値（ウィジェットの設定）は UI V の端末の保存（vStorage）にだけ書き、本物のホームの並び（homeV4）は読まず、書かない。
見本は名前と絵（VFavoriteSample）。
柱は、カードが枠の下まで届かないとき、カードの高さの割合で伸ばして下の空きをなくす（モックの fit・FILL_CSS。決め方は logic/fav-fill.js）。
本物のカードの部品は変えず、ペインの中のスマホの 1 列（[data-shell-mobile] の子）に印を付け、このページの :global の規則で伸ばす。
-->

<template>
<div
	:class="[...c('fav'), ...(draft ? c('editing') : [])]"
	data-page="favorites"
	:style="{ '--fz': String(scale) }"
	@keydown="onKey"
>
	<header :class="c('fav-head')">
		<i class="ti ti-star" aria-hidden="true"></i>
		<span :class="c('fav-title')">{{ i18n.ts._hata._uiV.favorites.title }}</span>
		<!-- 選んでいる間だけ × と ✓（丸いガラスのボタン）。ふだんの入口は、ページの一番下の「編集」 -->
		<button ref="cancelEl" type="button" :class="c('glass-btn', 'icon-btn', 'fav-cancel')" :aria-label="i18n.ts._hata._uiV.favorites.cancel" :title="i18n.ts._hata._uiV.favorites.cancel" @click="closeEditor(false)">
			<i class="ti ti-x" aria-hidden="true"></i>
		</button>
		<button type="button" :class="c('glass-btn', 'icon-btn', 'fav-ok')" :aria-label="i18n.ts._hata._uiV.favorites.ok" :title="i18n.ts._hata._uiV.favorites.ok" :disabled="!draft?.length" @click="closeEditor(true)">
			<i class="ti ti-check" aria-hidden="true"></i>
		</button>
	</header>
	<div ref="scrollEl" :class="c('fav-scroll')" :data-fill="filled || undefined">
		<div ref="cardsEl" :class="c('fav-cards')">
			<VDarkGlass page="favorites" :portrait="portrait" flow :class="c('fav-scale')">
				<VAppPane
					v-if="home"
					:target="home"
					:active="active"
					:wide="false"
					:homeLayout="homeLayout"
					:saveHomeLayout="saveHome"
					@exit="emit('exit')"
				/>
			</VDarkGlass>
		</div>
	</div>
	<!-- ページの一番下の「編集」（ペンの絵と字のカプセル）。選んでいる間は隠す。カードの柱（.fav-scroll）の外なので、カードには重ならない -->
	<footer :class="c('fav-foot')" :hidden="!!draft">
		<button ref="editEl" type="button" :class="c('glass-btn', 'fav-edit')" aria-haspopup="dialog" :aria-expanded="!!draft" @click="openEditor()">
			<i class="ti ti-pencil" aria-hidden="true"></i>
			<span>{{ i18n.ts._hata._uiV.favorites.edit }}</span>
		</button>
	</footer>
	<div ref="editorEl" :class="c('fav-editor')" :hidden="!draft">
		<VDarkGlass v-if="draft" page="favorites" :portrait="portrait" flow :class="c('fav-scale')">
			<div :class="c('fav-ed')" data-swipe-ignore role="dialog" :aria-label="i18n.ts._hata._uiV.favorites.adjust">
				<p :class="c('fav-ed-cap')">{{ i18n.ts._hata._uiV.favorites.shownCards }}</p>
				<div ref="rowsEl" :class="c('fav-ed-rows')">
					<!-- 選んだカード：本物の並べ替えと同じ点線の枠に、帯（つまみ・名前・上下・外す）と、カードの見本 -->
					<div v-for="(id, i) in draft" :key="id" :class="c('home-slot')" data-editing="true" :data-home-slot="id" :data-fav="id">
						<div :class="c('home-slot-head')">
							<div :class="c('card-bar')" data-home-card-bar @pointerdown="onGrip($event, id)">
								<i class="ti ti-grip-vertical" aria-hidden="true"></i>
								<span :class="c('card-bar-label')">{{ favoriteName(id) }}</span>
								<button type="button" :class="c('card-bar-move')" :aria-label="i18n.tsx._hata._uiV.favorites.upCard({ name: favoriteName(id) })" :title="i18n.ts._hata._uiV.favorites.up" data-move="up" :disabled="i === 0" @click.stop="nudge(id, -1)">
									<i class="ti ti-arrow-up" aria-hidden="true"></i>
								</button>
								<button type="button" :class="c('card-bar-move')" :aria-label="i18n.tsx._hata._uiV.favorites.downCard({ name: favoriteName(id) })" :title="i18n.ts._hata._uiV.favorites.down" data-move="down" :disabled="i === draft.length - 1" @click.stop="nudge(id, 1)">
									<i class="ti ti-arrow-down" aria-hidden="true"></i>
								</button>
								<button type="button" :class="c('card-bar-move')" :aria-label="i18n.tsx._hata._uiV.favorites.removeCard({ name: favoriteName(id) })" :title="i18n.ts._hata._uiV.favorites.remove" data-remove @click.stop="remove(id)">
									<i class="ti ti-minus" aria-hidden="true"></i>
								</button>
							</div>
						</div>
						<div :class="c('home-slot-body')" data-slot-body>
							<div :class="c('fav-peek')" inert>
								<VFavoriteSample :id="id"/>
							</div>
						</div>
					</div>
					<p v-if="draft.length === 0" :class="c('fav-ed-empty')">{{ i18n.ts._hata._uiV.favorites.empty }}</p>
				</div>
				<p :class="c('fav-ed-cap')">{{ i18n.ts._hata._uiV.favorites.otherCards }}<span :class="c('fav-ed-full')" role="status" :hidden="!full">{{ i18n.tsx._hata._uiV.favorites.max({ n: FAVORITE_MAX }) }}</span></p>
				<div ref="trayEl" :class="c('fav-ed-tray')">
					<!-- 残りのカード：見本。押すと後ろに入る（4 枚あるときは押せない） -->
					<div v-for="id in rest" :key="id" :class="c('fav-thumb')" :data-fav="id" :aria-disabled="full" @click="add(id)">
						<div :class="c('card-bar')">
							<span :class="c('card-bar-label')">{{ favoriteName(id) }}</span>
							<button type="button" :class="c('card-bar-move')" :aria-label="i18n.tsx._hata._uiV.favorites.addCard({ name: favoriteName(id) })" :title="i18n.ts._hata._uiV.favorites.add" data-add :disabled="full" @click.stop="add(id)">
								<i class="ti ti-plus" aria-hidden="true"></i>
							</button>
						</div>
						<div :class="c('fav-thumb-body')" inert>
							<div :class="c('fav-thumb-mini')">
								<VFavoriteSample :id="id"/>
							</div>
						</div>
					</div>
				</div>
			</div>
		</VDarkGlass>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useCssModule, useTemplateRef, watch } from 'vue';
import { FAVORITE_MAX, moveFavorite, nudgeFavorite, toggleFavorite } from '../logic/favorites.js';
import { cardParts, fillPlan } from '../logic/fav-fill.js';
import { panelSize } from '../logic/panel-size.js';
import { paneTarget } from '../pages.js';
import { vStorage } from '../data/prefs.js';
import { FAVORITE_AVAILABLE, favoriteCards, favoriteName, favoritesHomeLayout, loadFavoritesHome, saveFavoritesHome } from '../data/favorites-cards.js';
import VDarkGlass from './VDarkGlass.vue';
import VAppPane from './VAppPane.vue';
import VFavoriteSample from './VFavoriteSample.vue';
import { startDrag } from './reorder-drag.js';
import type { VRingEntry } from '../world-types.js';
import type { HataskHomeLayout } from '@/utility/hatask-home-layout.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	/** 輪の項目の cards（選んだカードの並び。null なら既定の 4 枚） */
	cards?: readonly string[] | null;
	portrait: boolean;
	/** 輪がこの板で止まっている */
	active: boolean;
}>();
const emit = defineEmits<{
	/** 輪の項目を書き換える（選んだカードの並びを決めた） */
	ringEntry: [patch: Partial<VRingEntry>];
	/** 中の画面が閉じた。焚き火へ戻るのは VPageHost */
	exit: [];
}>();

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const editEl = useTemplateRef<HTMLButtonElement>('editEl');
const cancelEl = useTemplateRef<HTMLButtonElement>('cancelEl');
const editorEl = useTemplateRef<HTMLElement>('editorEl');
const rowsEl = useTemplateRef<HTMLElement>('rowsEl');
const trayEl = useTemplateRef<HTMLElement>('trayEl');

/** 写しの倍率（見出しの大きさの --fz と、カード・選ぶ画面の zoom） */
const scale = computed(() => panelSize({ page: 'favorites', portrait: props.portrait }).scale);

// ── 柱 ──
/** 本物のホームのペイン（Hatask のホーム） */
const home = paneTarget('home');
/** UI V だけのホームの値（ウィジェットの設定など。vStorage） */
const base = ref<HataskHomeLayout>(loadFavoritesHome(vStorage));
/** 今の並び（輪の項目の cards） */
const current = computed(() => favoriteCards(props.cards));
const homeLayout = computed(() => favoritesHomeLayout(base.value, current.value));

/** 中のホームの保存（HatagoesPane の saveHomeLayout）。UI V の値にだけ書く（本物のホームの並びは変えない） */
async function saveHome(next: HataskHomeLayout): Promise<void> {
	base.value = saveFavoritesHome(vStorage, base.value, next);
}

// ── 柱を枠いっぱいに使う（モック favorites-page.js の fit・markParts。決め方は logic/fav-fill.js）──
// カードが枠の下まで届かないときは、カードの高さの割合で伸ばして下の空きをなくす。
// 下には、カードの列の左右と同じ余白だけ残す。行を高くするのは元の高さの 1.75 倍まで（1 枚だけのときに間延びしないように）。
// 本物のホームのスマホの 1 列（[data-shell-mobile] の子の列）に、モックと同じ印（data-fav-list・data-fav-item・data-fav-part・data-fill、
// --fav-grow・--fav-max）を付け、下の CSS の :global の規則で伸ばす。本物のカードの部品は変えない。
const FILL_PAD = 16;
const ROW_GROW_MAX = 1.75;
const scrollEl = useTemplateRef<HTMLElement>('scrollEl');
const cardsEl = useTemplateRef<HTMLElement>('cardsEl');
/** 伸ばしている（送るものがないので、上下の薄れを消す） */
const filled = ref(false);
/** いま印を付けているカードの列 */
let fitList: HTMLElement | null = null;
let fitFrame = 0;
let alive = true;

const queueFit = () => {
	if (fitFrame || !alive) return;
	fitFrame = requestAnimationFrame(fit);
};

/** カードの中の子に役目を付ける（見出し・高くする行・空きを受け持つ子）。飾りの絵（HataKyuArt、浮かせて置く）は数えない */
function markParts(item: HTMLElement) {
	if (!item.hasAttribute('data-kyu-card')) return;
	const all = [...item.children] as HTMLElement[];
	const kids = all.filter(k => !/^(STYLE|SCRIPT|TEMPLATE)$/.test(k.tagName) && !k.hasAttribute('data-kyu-art') && window.getComputedStyle(k).display !== 'none');
	for (const k of all) delete k.dataset.favPart;
	cardParts(kids.map(k => ({ head: k.tagName === 'H2' || !!k.querySelector('h2'), cls: k.getAttribute('class') ?? '' })))
		.forEach((part, i) => { if (part) kids[i].dataset.favPart = part; });
}

/** カードの列を実際に送っている入れ物（いちばん近い、縦に送れる祖先。本物では Hatask の .hak-scroll） */
function scrollerOf(list: HTMLElement): HTMLElement | null {
	for (let n = list.parentElement; n && n !== cardsEl.value; n = n.parentElement) {
		if (/auto|scroll/.test(window.getComputedStyle(n).overflowY)) return n;
	}
	return null;
}

/**
 * 列の上から、送る入れ物の見えている下の端までの長さ（列の中の長さ）。
 * 列の上にあるもの（ふつうは 0）だけを画面の上の位置で測り、3D の縮みと zoom は、入れ物の測った大きさの割合で直す。
 * 入れ物が見つからないときは柱（.fav-scroll。写しの倍率の外）の高さを倍率で割る（モックと同じ）
 */
function availBelow(list: HTMLElement): number {
	const scroller = scrollerOf(list);
	if (!scroller) return (scrollEl.value?.clientHeight ?? 0) / scale.value;
	const box = scroller.getBoundingClientRect();
	const k = scroller.offsetHeight && box.height ? box.height / scroller.offsetHeight : 1; // 入れ物の 1px が画面で何 px か
	const above = (list.getBoundingClientRect().top - box.top) / k - scroller.clientTop + scroller.scrollTop;
	return scroller.clientHeight - Math.max(0, above);
}

/** 伸ばさない元の形に戻す */
function unfill(list: HTMLElement) {
	delete list.dataset.fill;
	list.style.minHeight = '';
	list.style.marginBottom = '';
}

/** 伸ばさない高さを測り直して、枠の下まで届かなければ伸ばす */
function fit() {
	fitFrame = 0;
	const list = cardsEl.value?.querySelector<HTMLElement>('[data-shell-mobile] > *') ?? null;
	if (fitList && fitList !== list) unfill(fitList);
	fitList = list;
	if (!list) {
		filled.value = false;
		return;
	}
	unfill(list);
	list.dataset.favList = '';
	const items = [...list.children] as HTMLElement[];
	for (const item of items) {
		item.dataset.favItem = '';
		markParts(item);
	}
	const plan = fillPlan({ avail: availBelow(list), natural: list.offsetHeight, pad: FILL_PAD });
	if (plan.fill) {
		for (const item of items) item.style.setProperty('--fav-grow', String(item.offsetHeight));
		for (const row of list.querySelectorAll<HTMLElement>('[data-fav-part~="grow"]')) row.style.setProperty('--fav-max', `${Math.round(row.offsetHeight * ROW_GROW_MAX)}px`);
		list.dataset.fill = '';
		list.style.minHeight = `${plan.minHeight}px`;
		list.style.marginBottom = `${FILL_PAD}px`;
	}
	filled.value = plan.fill;
}

// 測り直す時機：柱の大きさが変わった（ResizeObserver）・ペインの中のカードが入れ替わった（MutationObserver。
// 本物のペインは後から読み込まれ、カードの中の行も変わるので、カードの入れ物の下を全部見る）・字の形が届いた・写しの倍率が変わった
let resizeWatch: ResizeObserver | null = null;
let mutationWatch: MutationObserver | null = null;
const fonts = 'fonts' in window.document ? window.document.fonts : null;
onMounted(() => {
	if (typeof ResizeObserver !== 'undefined' && scrollEl.value) {
		resizeWatch = new ResizeObserver(() => queueFit());
		resizeWatch.observe(scrollEl.value);
	}
	if (typeof MutationObserver !== 'undefined' && cardsEl.value) {
		mutationWatch = new MutationObserver(() => queueFit());
		mutationWatch.observe(cardsEl.value, { childList: true, subtree: true });
	}
	fonts?.addEventListener('loadingdone', queueFit);
	fonts?.ready.then(queueFit, queueFit);
	queueFit();
});
onBeforeUnmount(() => {
	alive = false;
	resizeWatch?.disconnect();
	mutationWatch?.disconnect();
	fonts?.removeEventListener('loadingdone', queueFit);
	if (fitFrame) cancelAnimationFrame(fitFrame);
	fitFrame = 0;
});
watch(scale, queueFit);

// ── 選ぶ画面 ──
/** 選んでいる間の並び（覚えている並びの写し）。閉じているときは null */
const draft = ref<string[] | null>(null);
const full = computed(() => (draft.value?.length ?? 0) >= FAVORITE_MAX);
const rest = computed(() => FAVORITE_AVAILABLE.filter(id => !draft.value?.includes(id)));

const calmMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

type EditKind = 'up' | 'down' | 'add' | 'remove' | 'grip';

/** 並びを変えて描き直し、フォーカスを近いボタンへ戻す */
async function edit(next: string[], id: string | null, what: EditKind) {
	if (!draft.value) return;
	const before = draft.value.length;
	draft.value = next;
	await nextTick();
	const ed = editorEl.value;
	if (!ed || !draft.value) return;
	let again: HTMLButtonElement | null = null;
	if (what === 'up' || what === 'down') {
		const b = ed.querySelector<HTMLButtonElement>(`[data-fav="${id}"] [data-move="${what}"]`);
		again = b && !b.disabled ? b : ed.querySelector<HTMLButtonElement>(`[data-fav="${id}"] button:not(:disabled)`);
	} else if (what === 'add') {
		again = ed.querySelector<HTMLButtonElement>(`.fav-ed-rows [data-fav="${id}"] [data-remove]`);
	} else if (what === 'remove') {
		again = rowsEl.value?.querySelector<HTMLButtonElement>('[data-remove]') ?? trayEl.value?.querySelector<HTMLButtonElement>('[data-add]:not(:disabled)') ?? null;
	} else {
		again = ed.querySelector<HTMLButtonElement>(`[data-fav="${id}"] button:not(:disabled)`);
	}
	again?.focus({ preventScroll: true });
	if (what === 'add' && draft.value.length > before) reveal(ed.querySelector<HTMLElement>(`.fav-ed-rows [data-fav="${id}"]`));
}

/** 1 つ上（-1）か下（1）へ */
function nudge(id: string, dir: -1 | 1) {
	if (draft.value) void edit(nudgeFavorite(draft.value, id, dir), id, dir < 0 ? 'up' : 'down');
}

/** お気に入りから外す */
function remove(id: string) {
	if (draft.value) void edit(toggleFavorite(draft.value, id), null, 'remove');
}

/** 残りのカードを後ろに入れる（4 枚あるときは入らない） */
function add(id: string) {
	if (!draft.value || full.value) return;
	void edit(toggleFavorite(draft.value, id), id, 'add');
}

/** 選ぶ画面の中だけを送って見せる（scrollIntoView は、外側の切り取りの枠まで送ってしまい、見出しが隠れる） */
function reveal(node: HTMLElement | null) {
	const ed = editorEl.value;
	if (!node || !ed) return;
	const h = ed.getBoundingClientRect();
	const r = node.getBoundingClientRect();
	const k = ed.offsetHeight ? h.height / ed.offsetHeight : 1; // 柱の中の 1px が画面で何 px か
	const dy = r.top < h.top ? (r.top - h.top) / k - 8 : r.bottom > h.bottom ? Math.min((r.bottom - h.bottom) / k + 8, (r.top - h.top) / k - 8) : 0;
	if (dy) ed.scrollBy({ top: dy, behavior: calmMotion() ? 'auto' : 'smooth' });
}

/** 帯をつかむ：枠ごと指に付いて動き、離したところへ入る */
function onGrip(ev: PointerEvent, id: string) {
	const rows = rowsEl.value;
	const scroller = editorEl.value;
	const slot = (ev.currentTarget as HTMLElement).closest<HTMLElement>('[data-home-slot]');
	if (!draft.value || !rows || !scroller || !slot) return;
	startDrag({
		scroller,
		rows,
		slot,
		from: [...rows.children].indexOf(slot),
		event: ev,
		onDrop: (from, to) => { if (draft.value) void edit(moveFavorite(draft.value, from, to), id, 'grip'); },
	});
}

async function openEditor() {
	if (draft.value) return;
	draft.value = [...current.value];
	await nextTick();
	if (editorEl.value) editorEl.value.scrollTop = 0;
	// 最初の行の上下のボタン（いちばん上の行は「上へ」が押せないので「下へ」）
	const first = rowsEl.value?.querySelector<HTMLButtonElement>('[data-move]:not(:disabled)')
		?? editorEl.value?.querySelector<HTMLButtonElement>('button:not(:disabled)')
		?? cancelEl.value;
	first?.focus({ preventScroll: true });
}

/** 閉じる。keep なら輪の項目の cards に書く（空のときは書かない）。refocus なら下の「編集」へフォーカスを戻す */
async function closeEditor(keep: boolean, { refocus = true } = {}) {
	if (!draft.value) return;
	const list = draft.value;
	draft.value = null;
	if (keep && list.length) emit('ringEntry', { cards: list });
	if (!refocus) return;
	await nextTick();
	editEl.value?.focus({ preventScroll: true });
}

/** Esc は、このページ（見出しの × ✓ と選ぶ画面）の中で押したときだけ受ける */
function onKey(ev: KeyboardEvent) {
	if (!draft.value || ev.key !== 'Escape') return;
	ev.preventDefault();
	ev.stopPropagation();
	void closeEditor(false);
}

// 縦横が変わったら、覚えずに閉じる（モックの setLayout）
watch(() => props.portrait, () => { void closeEditor(false); });
// ページを離れたら、覚えずに閉じる（隠れた板が Esc とフォーカスを持ち続けないように。離れていく板の中へフォーカスは戻さない）
watch(() => props.active, on => { if (!on) void closeEditor(false, { refocus: false }); });
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;
@use './v-reorder' as r;

/* お気に入りの柱（モック index.html 506〜531 行）。根はモックの .snap-host.fav（景色の .v-page-host の中いっぱいに組む）。
   見出しと表示を選ぶボタンはモックの部品、大きさは写しの倍率（--fz：横長 1.1・縦長 2）に合わせる */
.fav { position: absolute; inset: 0; display: flex; flex-direction: column; }
.fav-head { flex: none; display: flex; align-items: center; gap: calc(9px * var(--fz, 1.1)); padding: calc(16px * var(--fz, 1.1)) calc(14px * var(--fz, 1.1)) calc(8px * var(--fz, 1.1)) calc(20px * var(--fz, 1.1)); font-size: calc(17px * var(--fz, 1.1)); font-weight: 700; letter-spacing: .04em; color: var(--ink); }
.fav-head > :global(.ti) { color: var(--edge); filter: drop-shadow(0 0 8px var(--edge)); }
.fav-title { flex: 1; min-width: 0; letter-spacing: .06em; }
.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }
.fav-head .icon-btn { width: calc(38px * var(--fz, 1.1)); height: calc(38px * var(--fz, 1.1)); }
.fav-head .icon-btn :global(.ti) { font-size: calc(18px * var(--fz, 1.1)); }
/* × と ✓ は選んでいる間だけ（✓ は暖かい色で、決めるボタンだとわかるように） */
.fav:not(.editing) :is(.fav-cancel, .fav-ok) { display: none; }
.fav-head .fav-ok { color: #2a1a0e; background: linear-gradient(#ffd9a8, #ffb878); border-color: rgba(255, 226, 190, .7); box-shadow: 0 0 16px rgba(255, 170, 90, .35); }
.fav-head .fav-ok:disabled { opacity: .4; cursor: default; box-shadow: none; }
/* ぼかしを切ったとき（低い画質を含む）も ✓ の暖かい地を残す。mixin の no-blur の暗い地（0,2,1）に負けると、暗い丸に暗い ✓ で見えなくなる
   （モックは .gpage .fav-head .fav-ok（0,3,0）で勝っていた。2026-12-10） */
:global(html.no-blur) .fav-head .fav-ok { background: linear-gradient(#ffd9a8, #ffb878); }
.fav-scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; scrollbar-width: none; mask-image: linear-gradient(transparent, #000 14px, #000 calc(100% - 28px), transparent); transition: opacity .2s ease; }
.fav-scroll::-webkit-scrollbar { display: none; }
/* カードを枠の下まで伸ばしているときは、送るものがないので上下の薄れを消す（カードの縁がはっきり見えるように） */
.fav-scroll[data-fill] { -webkit-mask-image: none; mask-image: none; }
/* カードの入れ物。本物のホームのペインは自分の高さ（height: 100%・container-type: size）の中で送るので、送る入れ物の高さいっぱいにする
   （モックは写しの高さの閉じ込めを外して、送る入れ物で送っていた） */
.fav-cards { display: block; height: 100%; }
.fav-cards > .fav-scale { height: 100%; }
/* 本物のホームの根の上下の余白（スマホは上 14px と、下のナビの分の 100px）は、お気に入りの中では外す
   （モックの UNCLIP と同じ。柱はカードの列だけで、伸ばしたときは下に 16px だけ残す。左右の 16px は残す） */
.fav-cards :global(.hg-new-home[data-layout='mobile']) { padding-top: 0; padding-bottom: 0; }
/* 柱を枠いっぱいに使う（モック favorites-page.js の FILL_CSS。印は fit が付ける） */
.fav-cards :global([data-fav-list][data-fill] > [data-fav-item]) { flex-grow: var(--fav-grow, 1); }
.fav-cards :global([data-fav-list][data-fill] [data-fav-part~="grow"]) { flex-grow: 1; max-height: var(--fav-max, none); }
.fav-cards :global([data-fav-list][data-fill] [data-fav-part~="start"]) { margin-top: auto; }
.fav-cards :global([data-fav-list][data-fill] [data-fav-part~="end"]) { margin-bottom: auto; }
/* ページの一番下の「編集」。柱の下に自分の高さを持つので、柱の使える高さ（fav-fill の avail）はその分だけ縮み、カードに重ならずページの外へもはみ出さない */
.fav-foot { flex: none; display: flex; justify-content: center; padding: calc(8px * var(--fz, 1.1)) calc(14px * var(--fz, 1.1)) calc(14px * var(--fz, 1.1)); }
.fav-foot[hidden] { display: none; }
.fav-edit { display: inline-flex; align-items: center; justify-content: center; gap: calc(7px * var(--fz, 1.1)); min-height: calc(40px * var(--fz, 1.1)); padding: 0 calc(20px * var(--fz, 1.1)); border-radius: 999px; font: inherit; font-size: calc(14px * var(--fz, 1.1)); font-weight: 700; letter-spacing: .06em; color: var(--ink); cursor: pointer; }
.fav-edit :global(.ti) { font-size: calc(18px * var(--fz, 1.1)); }
/* 選ぶ画面：カードの代わりに出す（重ねない。後ろのカードが透けて読みにくくならないように） */
.fav.editing .fav-scroll { opacity: 0; visibility: hidden; }
.fav-editor { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; scrollbar-width: none; mask-image: linear-gradient(transparent, #000 12px, #000 calc(100% - 24px), transparent); animation: fav-in .22s ease; }
.fav-editor::-webkit-scrollbar { display: none; }
.fav-editor[hidden] { display: none; }
.fav.editing .fav-scroll { position: absolute; inset: 0; }
@keyframes fav-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .fav-editor { animation: none; } .fav-scroll { transition: none; } }

/* 選ぶ画面（モック favorites-page.js の EDITOR_CSS）。帯と点線の枠は本物の並べ替えの写し（_v-reorder.scss）。
   左右の 16px は、モックで選ぶ画面を置いていた写しの根（本物のスマホの .root の padding: 14px 16px 100px。UNCLIP は上下だけ外す）の余白。
   柱のカードと同じ幅にする（倍率は .fav-scale の zoom がかける） */
@include r.kit;
.fav-ed { display: flex; flex-direction: column; gap: 10px; padding: 2px 16px 22px; }
.fav-ed-cap { display: flex; align-items: center; gap: 8px; margin: 10px 4px 0; font-size: 11px; font-weight: 700; letter-spacing: .06em; color: var(--hl-muted); }
.fav-ed-cap .fav-ed-full { margin-left: auto; color: var(--hl-accent); font-weight: 600; letter-spacing: .02em; }
.fav-ed-rows { display: flex; flex-direction: column; gap: 10px; position: relative; }
.fav-ed-rows > .home-slot { background: color-mix(in srgb, var(--hl-bg) 35%, transparent); transition: transform .22s cubic-bezier(.2,.75,.2,1), box-shadow .22s, opacity .2s; }
.fav-ed-rows > .home-slot[data-dragging] { transition: box-shadow .22s; z-index: 2; box-shadow: 0 16px 36px rgba(0,0,0,.45); cursor: grabbing; }
/* 暗いガラスの外枠（VDarkGlass）が中の全部に touch-action: pan-y !important を当てるので、帯の値は !important で勝たせる */
.fav-ed .card-bar { touch-action: none !important; }
.fav-ed .card-bar-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fav-ed .card-bar-move { position: relative; }
.fav-ed .card-bar-move::after { content: ''; position: absolute; inset: -7px -3px; }
/* 見本の箱。中身（VFavoriteSample）だけを替えれば、本物のカードの縮小に描き直せる
   （本物のカードを入れるときは、モックの「出てくるときの動きを止める」規則と、.fav-thumb-mini の縮め方（fitThumbs）も足す） */
.fav-peek { max-height: 150px; overflow: hidden; pointer-events: none; -webkit-mask-image: linear-gradient(#000 62%, transparent); mask-image: linear-gradient(#000 62%, transparent); }
.fav-ed-empty { border: 1.5px dashed var(--hl-line2); border-radius: 20px; padding: 22px 14px; text-align: center; font-size: 12px; line-height: 1.6; color: var(--hl-muted); }
.fav-ed-tray { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.fav-thumb { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 5px; border-radius: 18px; border: 1.5px solid var(--hl-line); background: color-mix(in srgb, var(--hl-panel) 45%, transparent); cursor: pointer; transition: border-color .2s, transform .2s, opacity .2s; }
.fav-thumb:hover { border-color: var(--hl-accent); }
.fav-thumb:active { transform: scale(.98); }
.fav-thumb[aria-disabled=true] { opacity: .45; cursor: default; transform: none; }
.fav-thumb[aria-disabled=true]:hover { border-color: var(--hl-line); }
.fav-thumb .card-bar { cursor: pointer; touch-action: auto !important; padding-left: 10px; }
.fav-thumb-body { height: 92px; overflow: hidden; border-radius: 12px; pointer-events: none; -webkit-mask-image: linear-gradient(#000 55%, transparent); mask-image: linear-gradient(#000 55%, transparent); }
@media (prefers-reduced-motion: reduce) { .fav-ed-rows > .home-slot, .fav-thumb { transition: none; } }
</style>
