<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
左上のカプセルの ≡ から開く左メニュー（設計 6.4。モック ui/side-menu.js 全部の写し）。
中身は本物の UI S のスマホの左メニュー（ui/simple.vue の drawerNav）と同じ並び：上にサーバーの名前、HataSideStudio の「拡大」の並び
（グループ・ボタン・ウィジェット。data/side-menu.ts が端末の保存から読む）、区切り、もっと！・設定・リアルタイム、下にノートとアカウント。
出し方だけが違う：左から滑り出す板ではなく、左上のカプセルの島（V_LEFT_ISLAND）が伸びて、そのままメニューになる。
≡ は開いている間 × に変わる（別の × は置かない）。もう一度押す・Esc・外や後ろの幕を押すと縮む。開くたびに並びを読み直す（並べ替えをすぐ映す）。
開き閉めは virtual.vue が toggle を呼ぶ。並びのボタンを押すと閉じてから item で知らせる（行き先は virtual.vue）。
固定の段（サーバーの名前・もっと！・設定・リアルタイム・ノート・アカウント）は本物の UI S と同じ処理をここで呼ぶ。
VChrome の口（default）に置く。後ろの幕（.sm-scrim）は #v-chrome の直下、中身は島の胴の置き場（モックの nav.sm そのもの）に Teleport で描く。
DOM・class 名・aria・CSS の値と時間はモックのまま。要素には CSS モジュールの class とモックの素の class 名の両方を付ける。
-->

<template>
<!-- 後ろの幕（本物の drawerBg と同じく、押すと閉じる）。右上のカプセルより奥 -->
<button ref="scrimEl" type="button" :class="[...c('sm-scrim'), ...(isOpen ? c('on') : [])]" tabindex="-1" aria-hidden="true" @click="close()"></button>
<Teleport v-if="menuEl && profile" :to="menuEl">
	<!-- 上：サーバーの名前と、タイムラインの表示の調整（調整の板は UI S の中だけにあるので、いまは閉じるだけ） -->
	<div :class="c('sm-logo-row')">
		<button type="button" :class="c('sm-logo')" @click="openSub($event.currentTarget as HTMLElement, () => openInstanceMenu($event))">
			<span :class="c('sm-logo-wrap')">
				<span :class="c('sm-logo-sub')">{{ T.hereIs }}</span>
				<span :class="c('sm-logo-text')">{{ serverName }}</span>
			</span>
		</button>
		<button type="button" :class="c('glass-btn', 'icon-btn', 'sm-logo-action')" :aria-label="T.timelineOptions" :title="T.timelineOptions" @click="close({ quiet: true })">
			<i class="ti ti-adjustments" aria-hidden="true"></i>
		</button>
	</div>
	<!-- 中：HataSideStudio の並び、区切り、もっと！・設定・リアルタイム（ここだけスクロール） -->
	<div :class="c('sm-scroll')">
		<div :class="c('sm-studio')" :style="{ '--sm-columns': String(profile.columns) }">
			<template v-for="node in profile.nodes" :key="node.id">
				<div v-if="node.type === 'group'" :class="c('sm-group')">
					<div v-if="node.showName && node.name" :class="c('sm-group-title')">{{ node.name }}</div>
					<div :class="c('sm-grid')" :data-columns="node.columns" :data-masonry="node.masonry ? 'on' : undefined" :style="{ '--sm-columns': String(node.columns) }">
						<template v-for="leaf in node.children" :key="leaf.id">
							<div v-if="leaf.type === 'button'" :class="c('sm-slot')" :data-shape="leaf.shape">
								<button type="button" :class="c('sm-item', 'sm-btn')" :data-shape="leaf.shape" :data-size="leaf.size" :data-menu-id="leaf.menuId" :aria-label="hiddenLabel(leaf)" :title="hiddenLabel(leaf)" @click="onItem(leaf, $event)">
									<i :class="[leaf.icon, ...c('sm-icon')]" aria-hidden="true"></i>
									<span v-if="leaf.showLabel" :class="c('sm-label')">{{ leaf.label }}</span>
									<span v-if="badgeText(leaf.menuId)" :class="c('sm-badge')">{{ badgeText(leaf.menuId) }}</span>
									<span v-else-if="hasDot(leaf.menuId)" :class="c('sm-dot')"></span>
								</button>
							</div>
							<div v-else :class="c('sm-widget')" :data-shape="leaf.shape">
								<button type="button" :class="c('sm-widget-btn')" @click="onWidget(leaf)">
									<i class="ti ti-layout-dashboard" aria-hidden="true"></i>
									<span><b>—</b><small>{{ leaf.label }}</small></span>
								</button>
							</div>
						</template>
					</div>
				</div>
				<div v-else-if="node.type === 'button'" :class="c('sm-slot')" :data-shape="node.shape">
					<button type="button" :class="c('sm-item', 'sm-btn')" :data-shape="node.shape" :data-size="node.size" :data-menu-id="node.menuId" :aria-label="hiddenLabel(node)" :title="hiddenLabel(node)" @click="onItem(node, $event)">
						<i :class="[node.icon, ...c('sm-icon')]" aria-hidden="true"></i>
						<span v-if="node.showLabel" :class="c('sm-label')">{{ node.label }}</span>
						<span v-if="badgeText(node.menuId)" :class="c('sm-badge')">{{ badgeText(node.menuId) }}</span>
						<span v-else-if="hasDot(node.menuId)" :class="c('sm-dot')"></span>
					</button>
				</div>
				<div v-else :class="c('sm-widget')" :data-shape="node.shape">
					<button type="button" :class="c('sm-widget-btn')" @click="onWidget(node)">
						<i class="ti ti-layout-dashboard" aria-hidden="true"></i>
						<span><b>—</b><small>{{ node.label }}</small></span>
					</button>
				</div>
			</template>
		</div>
		<div :class="c('sm-divider')"></div>
		<div :class="c('sm-nav')">
			<button type="button" :class="c('sm-item')" @click="onMore">
				<i class="ti ti-dots" :class="c('sm-icon')" aria-hidden="true"></i><span :class="c('sm-label')">{{ T.more }}</span>
			</button>
			<button type="button" :class="c('sm-item')" @click="act(() => actions?.openRoute('/settings'))">
				<i class="ti ti-settings" :class="c('sm-icon')" aria-hidden="true"></i><span :class="c('sm-label')">{{ T.settings }}</span>
			</button>
			<button type="button" :class="[...c('sm-item'), ...(realtime ? c('active') : [])]" :aria-pressed="realtime" @click="toggleRealtime">
				<i :class="[realtime ? 'ti ti-bolt' : 'ti ti-bolt-off', ...c('sm-icon')]" aria-hidden="true"></i><span :class="c('sm-label')">{{ T.realtime }}</span><span :class="[...c('sm-toggle'), ...(realtime ? c('on') : [])]"></span>
			</button>
		</div>
		<!-- 管理者・モデレーターだけ：コントロールパネル（UI S の左メニューと同じ条件。押すと /admin を開いて閉じる） -->
		<template v-if="isStaff">
			<div :class="c('sm-divider')"></div>
			<div :class="c('sm-nav')" data-admin-nav>
				<button type="button" :class="c('sm-item')" data-admin-panel @click="act(() => actions?.openRoute('/admin'))">
					<i class="ti ti-dashboard" :class="c('sm-icon')" aria-hidden="true"></i><span :class="c('sm-label')">{{ i18n.ts.controlPanel }}</span>
				</button>
			</div>
		</template>
	</div>
	<!-- 下：ノート（投稿）とアカウント -->
	<div :class="c('sm-bottom')">
		<button type="button" :class="c('sm-post')" @click="act(() => actions?.openComposer())">
			<i class="ti ti-pencil" aria-hidden="true"></i><span>{{ T.note }}</span>
		</button>
		<!-- 低い画面では名前を隠して顔だけにするので、名前は読み上げにも持たせる -->
		<button v-if="me" type="button" :class="c('sm-account')" :aria-label="i18n.tsx._hata._uiV.sideMenu.account({ handle: me.handle })" @click="onAccount">
			<canvas v-face="{ person: me, image: meImage, size: 56 }" :class="c('sm-avatar')"></canvas>
			<span :class="c('sm-username')">{{ me.handle }}</span>
		</button>
	</div>
</Teleport>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, onMounted, onUnmounted, ref, shallowRef, useCssModule, useTemplateRef, watch } from 'vue';
import { instanceName } from '@@/js/config.js';
import { loadAvatarImage } from '../data/avatar.js';
import { SIDE_MENU_STORAGE_KEYS, readSideMenu, sideMenuWidgetRoute } from '../data/side-menu.js';
import { escStack } from '../esc.js';
import { morphToClose, setExpanded } from '../world/icons.js';
import { V_ACTIONS, V_CHROME, V_LEFT_ISLAND } from '../inject.js';
import { vFace } from './face.js';
import type { SideMenuButton, SideMenuProfile, SideMenuWidget } from '../data/side-menu.js';
import type { VPerson } from '../world-types.js';
import { getAccountMenu } from '@/accounts.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import * as os from '@/os.js';
import { store } from '@/store.js';
import { openInstanceMenu } from '@/ui/_common_/common.js';

const props = defineProps<{
	/** 自分（下のアカウント。ログインしていなければ null で出さない） */
	me: VPerson | null;
	/** 通知の未読の数（通知のボタンの数） */
	unread: number;
	/** 読んでいないお知らせがあるか（お知らせのボタンの点） */
	announcementsUnread: boolean;
}>();

const emit = defineEmits<{
	/** 並びのボタンを押した（閉じたあと）。行き先は virtual.vue が決める */
	item: [item: SideMenuButton, ev: MouseEvent];
}>();

const T = computed(() => i18n.ts._hata._uiV.sideMenu);

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

// 胴の幅（本物の板は 250px・画面の 72% まで。島の縁のぶん少し広く）
const SIDE_W = 264;

const chrome = inject(V_CHROME, null);
const island = inject(V_LEFT_ISLAND, null);
const actions = inject(V_ACTIONS, null);

/** メニューの置き場（左上の島の胴の中）。島が入る前に頼んでも、入ったときに作られる */
const menuPanel = island?.panel('menu', {
	tag: 'nav',
	class: c('sm'),
	attrs: { id: 'side-menu', 'aria-label': i18n.ts._hata._uiV.chrome.sideMenu },
	bottom: 16,
	exclusive: true,
	onEvict: () => close({ quiet: true }),
}) ?? null;
const menuEl = computed(() => menuPanel?.el.value ?? null);
const scrimEl = useTemplateRef<HTMLButtonElement>('scrimEl');

const isOpen = ref(false);
/** いま描いている並び（開くたびに読み直す。開くまでは描かない） */
const profile = shallowRef<SideMenuProfile | null>(null);
/** サーバーの名前（空の名前も設定の名前に戻す。UI S の instanceNameStr と同じ） */
const serverName = computed(() => instance.name || instanceName);
/** 管理者かモデレーターか（コントロールパネルの段を出す） */
const isStaff = computed(() => $i != null && ($i.isAdmin || $i.isModerator));
const realtime = computed(() => store.r.realtimeMode.value);

/** 名前を出さない・丸の形（名前は隠れる）は、名前を読み上げとツールチップに */
const hiddenLabel = (b: SideMenuButton) => (!b.showLabel || b.shape === 'circle' ? b.label : undefined);
/** 通知は数（本物の sbBadge） */
const badgeText = (menuId: string) => (menuId === 'notifications' && props.unread > 0 ? (props.unread > 99 ? '99+' : String(props.unread)) : null);
/** お知らせは未読の点（本物の sbDot） */
const hasDot = (menuId: string) => menuId === 'announcements' && props.announcementsUnread;

// ── 自分の顔（モックの avatar(56)。描くのは face.ts の v-face。絵は初めて開いたときに読む） ──
const meImage = shallowRef<HTMLImageElement | null>(null);
let faceFor: string | null = null;

function loadMyFace() {
	const me = props.me;
	if (!me || me.image || faceFor === me.avatarUrl) return;
	faceFor = me.avatarUrl;
	const url = me.avatarUrl;
	loadAvatarImage(me).then(image => {
		if (!disposed && image && faceFor === url) meImage.value = image;
	}).catch(() => {});
}

/** 押したら閉じてから行う（本物も押すと板を閉じる） */
function act(fn: () => void) {
	close({ quiet: true });
	fn();
}

/** 押すと小窓（メニュー）を開く、並びの項目（本物の navbarItemDef の action が os.popupMenu を開くもの。ヘルプ・サーバー情報・ツール） */
const SUB_MENU_IDS: ReadonlySet<string> = new Set(['help', 'about', 'tools']);

function onItem(item: SideMenuButton, ev: MouseEvent) {
	if (SUB_MENU_IDS.has(item.menuId)) {
		// 小窓を開く項目は、左メニューを開いたまま、押した項目のそばに小窓を出す（ev.currentTarget は同期のうちにしか使えない）
		openSub(ev.currentTarget as HTMLElement, () => emit('item', item, ev));
		return;
	}
	close({ quiet: true });
	emit('item', item, ev);
}

/** ウィジェットの中身は描かない（本物の hssWidgetFallback と同じ、絵と名前の札）。押すと本物の studioWidgetClick と同じ画面へ */
function onWidget(w: SideMenuWidget) {
	close({ quiet: true });
	const path = sideMenuWidgetRoute(w.kind);
	if (path) actions?.openRoute(path);
}

/** もっと！：本物のランチパッド（押したボタンに出す。左メニューは開いたまま） */
function onMore(ev: MouseEvent) {
	const anchor = ev.currentTarget as HTMLElement;
	openSub(anchor, async () => {
		const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkLaunchPad.vue').then(m => m.default), { anchorElement: anchor }, {
			closed: () => dispose(),
		});
	});
}

/** アカウント：本物のアカウントのメニュー（押したボタンに出す。左メニューは開いたまま） */
function onAccount(ev: MouseEvent) {
	const anchor = ev.currentTarget as HTMLElement;
	openSub(anchor, () => getAccountMenu({ withExtraOperation: true }).then(items => os.popupMenu(items, anchor)));
}

// ── 小窓（サブメニュー）：左メニューを閉じずに、その横に出す ──
// 小窓は本物の os.popups に積まれる（os.popupMenu・ランチパッド・サーバーのメニューなど、どれも同じ）ので、押したあとに増えたものを小窓として見張る。
// 小窓は左メニューより手前に出る（os.popup の高い優先度）。小窓の項目を選んで閉じたら、左メニューも閉じる（選んだ項目が別の画面を開くため）。
// 外を押す・Esc で閉じたときは、左メニューは開いたまま、押した項目へフォーカスを戻す。Esc は積み重ね（esc.ts）にも小窓の層を積み、1 回で小窓だけが閉じる。
// 小窓が開かなかったとき（読み込めない・何も出さない項目）は、見張りをやめて今までどおり閉じる。左メニューの幕は小窓の後ろなので、幕を押す余地はない。
const SUB_WAIT_MS = 4000;

type Sub = { anchor: HTMLElement; known: Set<number>; ids: Set<number>; dismissed: boolean; timer: number; stop: () => void };
let sub: Sub | null = null;

const popupIds = () => os.popups.value.map(p => p.id);
/** 小窓の中（メニュー・ランチパッド）を押したか。外なら閉じる押し */
const inSubPopup = (t: EventTarget | null) => t instanceof Element && t.closest('[role="menu"], .szkkfdyq') != null;

function openSub(anchor: HTMLElement, run: () => unknown) {
	if (sub) return;
	const next: Sub = { anchor, known: new Set(popupIds()), ids: new Set(), dismissed: false, timer: 0, stop: () => {} };
	sub = next;
	next.timer = window.setTimeout(() => {
		// 小窓が出なかった：今までどおり閉じる
		if (sub === next) {
			endSub();
			close({ quiet: true });
		}
	}, SUB_WAIT_MS);
	next.stop = watch(popupIds, () => checkSub(next), { flush: 'sync' });
	try {
		void Promise.resolve(run()).catch(() => {});
	} catch {
		// 開けなかった：待ち時間のあとに閉じる
	}
}

function checkSub(cur: Sub) {
	if (sub !== cur) return;
	const ids = popupIds();
	const fresh = ids.filter(id => !cur.known.has(id) && !cur.ids.has(id));
	if (fresh.length) {
		const first = cur.ids.size === 0;
		for (const id of fresh) cur.ids.add(id);
		if (first) {
			window.clearTimeout(cur.timer);
			window.addEventListener('keydown', onSubKey, true);
			window.addEventListener('pointerdown', onSubPointer, true);
			escStack.open('side-submenu', closeSubByEsc);
		}
		return;
	}
	if (cur.ids.size && [...cur.ids].every(id => !ids.includes(id))) finishSub(cur);
}

/** 小窓が全部閉じた：外・Esc で閉じたなら左メニューは残して項目へフォーカス、項目を選んだなら左メニューも閉じる */
function finishSub(cur: Sub) {
	const { anchor, dismissed } = cur;
	endSub();
	if (!isOpen.value) return;
	if (dismissed) {
		if (anchor.isConnected) anchor.focus({ preventScroll: true });
		return;
	}
	close({ quiet: true });
}

/** 見張りをやめる（小窓そのものは触らない） */
function endSub() {
	const cur = sub;
	if (!cur) return;
	sub = null;
	window.clearTimeout(cur.timer);
	cur.stop();
	window.removeEventListener('keydown', onSubKey, true);
	window.removeEventListener('pointerdown', onSubPointer, true);
	escStack.close('side-submenu');
}

function onSubKey(ev: KeyboardEvent) {
	if (ev.key === 'Escape' && sub) sub.dismissed = true;
}

function onSubPointer(ev: PointerEvent) {
	if (sub && !inSubPopup(ev.target)) sub.dismissed = true;
}

/** Esc（ブラウザの戻る）の積み重ねから：小窓だけを閉じる（左メニューは開いたまま） */
function closeSubByEsc() {
	const cur = sub;
	if (!cur) return;
	cur.dismissed = true;
	os.popups.value = os.popups.value.filter(p => !cur.ids.has(p.id));
	// popups が変わると checkSub が呼ばれて終わる。呼ばれなかったとき（外れていた）のために
	if (sub === cur) finishSub(cur);
}

/** リアルタイム：本物の切り替え（覚えて、読み込み直す） */
async function toggleRealtime() {
	await store.set('realtimeMode', !store.s.realtimeMode);
	window.location.reload();
}

const size = () => ({ w: Math.min(SIDE_W, Math.round(window.innerWidth * 0.76)), h: 100000 });

function open() {
	if (isOpen.value || !menuPanel || !menuEl.value) return;
	isOpen.value = true;
	profile.value = readSideMenu();
	loadMyFace();
	menuPanel.want(size());
	const btn = chrome?.sideMenuButton.value;
	if (btn) setExpanded(btn, true);
	escStack.open('side-menu', () => close({ restore: true }));
	// 開いたら最初の項目へ（島が伸びて中身が見えてから）
	if (focusTimer != null) window.clearTimeout(focusTimer);
	focusTimer = window.setTimeout(() => {
		focusTimer = null;
		if (isOpen.value) menuEl.value?.querySelector<HTMLElement>('.sm-scroll button')?.focus({ preventScroll: true });
	}, 220);
}

/** restore：× や Esc で閉じたら ≡ にフォーカスを戻す。quiet：項目を押した・ほかのもの（人の一覧・操作盤）を開いた・扉が閉まり始めた */
function close({ restore = false, quiet = false } = {}) {
	if (!isOpen.value) return;
	endSub();
	isOpen.value = false;
	menuPanel?.want(null);
	const btn = chrome?.sideMenuButton.value;
	if (btn) setExpanded(btn, false);
	escStack.close('side-menu');
	if (btn && !quiet && (restore || menuEl.value?.contains(window.document.activeElement))) btn.focus({ preventScroll: true });
}

/** ≡ を押した */
function toggle() {
	if (isOpen.value) close({ restore: true });
	else open();
}

/** 外を押したら閉じる（カプセルの中と幕は、それぞれの押し方で） */
function onPointerDownOutside(ev: PointerEvent) {
	const t = ev.target;
	if (!isOpen.value || !(t instanceof Node) || sub) return;
	if (chrome?.cap.value?.contains(t) || t === scrimEl.value) return;
	close({ quiet: true });
}

const onResize = () => {
	if (isOpen.value) menuPanel?.want(size());
};

/** ほかのタブで並べ替えたら、開いている間も描き直す */
function onStorage(ev: StorageEvent) {
	if (isOpen.value && ev.key != null && (SIDE_MENU_STORAGE_KEYS as readonly string[]).includes(ev.key)) profile.value = readSideMenu();
}

let focusTimer: number | null = null;
let disposed = false;

onMounted(() => {
	// ≡ を左メニューの開け閉めのボタンにする（開いている間、≡ そのものが × になる。× の絵には、この部品の morph の規則の class を足す）
	const btn = chrome?.sideMenuButton.value;
	if (btn) {
		btn.setAttribute('aria-controls', 'side-menu');
		btn.setAttribute('aria-expanded', 'false');
		morphToClose(btn, T.value.close);
		btn.classList.add(css.morph);
		btn.querySelector(':scope > .morph-x')?.classList.add(css['morph-x']);
	}
	window.addEventListener('pointerdown', onPointerDownOutside, true);
	window.addEventListener('resize', onResize);
	window.addEventListener('storage', onStorage);
});

onBeforeUnmount(() => {
	disposed = true;
	endSub();
	window.removeEventListener('pointerdown', onPointerDownOutside, true);
	window.removeEventListener('resize', onResize);
	window.removeEventListener('storage', onStorage);
	if (focusTimer != null) window.clearTimeout(focusTimer);
	if (isOpen.value) {
		isOpen.value = false;
		escStack.close('side-menu');
		const btn = chrome?.sideMenuButton.value;
		if (btn) setExpanded(btn, false);
	}
});

onUnmounted(() => {
	// 置き場の中の描いたもの（Teleport）が外れてから返す
	menuPanel?.dispose();
});

defineExpose({ toggle, open, close });
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;

/* 絵だけのボタンの基本（タイムラインの表示。共有の mixin） */
.glass-btn { @include g.glass-btn; }
.icon-btn { @include g.icon-btn; }
/* ≡ が × になる（モック 273〜276 行。_v-glass.scss の morph。≡ は VChrome のボタンなので、class はこの部品が足す） */
.morph { @include g.morph; }

/* 左メニュー（モック 853〜921 行） */
.sm { display: flex; flex-direction: column; padding: 10px 10px 12px; overflow: hidden; }
.sm-logo-row { flex: none; display: flex; align-items: center; gap: 4px; margin-bottom: 12px; }
.sm-logo { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 0; border-radius: 12px; background: transparent; color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: background .2s; }
.sm-logo:hover { background: rgba(255,255,255,.07); }
.sm-logo:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }
.sm-logo-wrap { display: flex; flex-direction: column; min-width: 0; }
.sm-logo-sub { margin-bottom: 2px; font-size: 9.5px; line-height: 1; color: var(--ink-dim); }
.sm-logo-text { font-size: 14px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* VChrome の .lc-cap .icon-btn（42px）より後に効くよう、モックの .lc-cap .sm-logo-action に .icon-btn を足して詳しくする（値は同じ） */
:global(.lc-cap) .sm-logo-action.icon-btn { width: 34px; height: 34px; font-size: 17px; color: var(--ink-dim); }
.sm-scroll { flex: 1; min-height: 0; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; padding-bottom: 2px; -webkit-mask-image: linear-gradient(#000 calc(100% - 16px), transparent); mask-image: linear-gradient(#000 calc(100% - 16px), transparent); }
.sm-scroll::-webkit-scrollbar { display: none; }
.sm-studio { padding: 0 2px 8px; }
.sm-group { min-width: 0; margin: 3px 0; padding: 8px; border: 1px solid rgba(255,255,255,.1); border-radius: 14px; }
.sm-group-title { padding: 1px 5px 7px; font-size: 11px; font-weight: 700; color: var(--ink-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sm-grid { display: grid; grid-template-columns: repeat(var(--sm-columns, 1), minmax(0, 1fr)); gap: 4px; min-width: 0; }
.sm-grid[data-masonry="on"] { display: block; column-count: var(--sm-columns, 1); column-gap: 4px; }
.sm-grid[data-masonry="on"] > * { margin: 0 0 4px; break-inside: avoid; }
.sm-slot { min-width: 0; display: grid; align-items: stretch; padding: 1px; }
.sm-slot[data-shape="circle"] { place-items: center; }
.sm-item { position: relative; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 0; border-radius: 10px; background: transparent; color: var(--ink); font: inherit; font-size: 14px; text-align: left; cursor: pointer; opacity: .78; transition: background .2s, opacity .2s; }
.sm-item:hover { background: rgba(255,255,255,.07); opacity: 1; }
.sm-item:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; opacity: 1; }
.sm-item.active { background: rgba(255,184,120,.14); color: #ffc993; opacity: 1; font-weight: 600; }
.sm-icon { flex: none; width: 22px; font-size: 18px; text-align: center; }
.sm-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sm-btn { width: 100%; min-width: 0; min-height: 40px; box-sizing: border-box; }
.sm-grid:is([data-columns="2"], [data-columns="3"]) .sm-btn { flex-direction: column; justify-content: center; gap: 4px; padding: 8px 4px; text-align: center; }
.sm-grid:is([data-columns="2"], [data-columns="3"]) .sm-label { width: 100%; font-size: 12px; line-height: 1.25; }
.sm-btn[data-shape="circle"] { justify-self: center; width: 44px; min-width: 44px; height: 44px; min-height: 44px; padding: 7px; border-radius: 50%; justify-content: center; }
.sm-btn[data-shape="circle"] .sm-label { display: none; }
.sm-btn[data-shape="circle"][data-size="small"] { width: 36px; min-width: 36px; height: 36px; min-height: 36px; }
.sm-btn[data-shape="circle"][data-size="large"] { width: 54px; min-width: 54px; height: 54px; min-height: 54px; }
.sm-btn[data-shape="pill"] { width: calc(100% - 4px); margin-inline: 2px; border-radius: 999px; }
.sm-btn[data-size="small"] { min-height: 34px; padding-block: 6px; font-size: 12.5px; }
.sm-btn[data-size="large"] { min-height: 64px; font-size: 15px; }
.sm-badge { position: absolute; top: 4px; right: 6px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: linear-gradient(180deg, #ffb35c, #ff7a3a); color: #2a1206; font-size: 10px; font-weight: 700; line-height: 16px; text-align: center; }
.sm-dot { position: absolute; top: 8px; right: 10px; width: 7px; height: 7px; border-radius: 50%; background: #ffb878; }
.sm-widget { min-width: 0; padding: 1px; }
.sm-widget-btn { width: 100%; min-height: 56px; display: flex; align-items: center; gap: 10px; padding: 8px 12px; border: 1px solid rgba(255,255,255,.1); border-radius: 12px; background: rgba(255,255,255,.03); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.sm-widget[data-shape="pill"] .sm-widget-btn { border-radius: 999px; }
.sm-widget-btn > :global(.ti) { flex: none; font-size: 20px; color: #ffc993; }
.sm-widget-btn > span { display: grid; min-width: 0; }
.sm-widget-btn b { font-size: 14px; }
.sm-widget-btn small { font-size: 11px; color: var(--ink-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sm-divider { height: 1px; margin: 10px 8px; background: rgba(255,255,255,.1); }
.sm-nav { display: flex; flex-direction: column; gap: 2px; }
.sm-toggle { position: relative; flex: none; width: 32px; height: 18px; margin-left: auto; border-radius: 9px; background: rgba(244,239,232,.15); transition: background .25s; }
.sm-toggle::after { content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--ink); transition: left .25s cubic-bezier(.2,.8,.2,1), background .25s; }
.sm-toggle.on { background: rgba(255,184,120,.4); }
.sm-toggle.on::after { left: 16px; background: #ffb878; }
.sm-bottom { flex: none; display: flex; flex-direction: column; gap: 8px; margin-top: 8px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,.1); }
.sm-post { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 11px 0; border: 0; border-radius: 999px; background: linear-gradient(135deg, #ffb878, #ffcd9a); color: #2a1a0e; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; transition: transform .2s; }
.sm-post:active { transform: scale(.98); }
.sm-post:focus-visible { outline: 2px solid var(--cool); outline-offset: 2px; }
.sm-account { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 6px 8px; border: 0; border-radius: 10px; background: transparent; color: var(--ink); font: inherit; cursor: pointer; transition: background .2s; }
.sm-account:hover { background: rgba(255,255,255,.07); }
.sm-account:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }
.sm-avatar { flex: none; width: 28px; height: 28px; border-radius: 50%; }
.sm-username { font-size: 12.5px; color: var(--ink-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-height: 480px) {
	.sm-logo-row { margin-bottom: 4px; }
	.sm-logo { padding-block: 5px; }
	.sm-bottom { flex-direction: row-reverse; align-items: center; margin-top: 6px; padding-top: 8px; }
	.sm-post { flex: 1; padding: 9px 0; }
	.sm-account { flex: none; padding: 4px; border-radius: 50%; }
	.sm-username { display: none; }
}
/* 後ろの幕（モック 923〜925 行）。#v-chrome の直下で、左上のカプセル（開いている間は lifted で 5）より奥 */
:global(#v-chrome) > .sm-scrim { position: absolute; inset: 0; z-index: 4; padding: 0; border: 0; background: rgba(4,6,12,.42); -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px); opacity: 0; visibility: hidden; pointer-events: none; transition: opacity .25s ease, visibility .25s; }
:global(#v-chrome) > .sm-scrim.on { opacity: 1; visibility: visible; pointer-events: auto; }
:global(html.no-blur) :global(#v-chrome) > .sm-scrim { -webkit-backdrop-filter: none; backdrop-filter: none; }
/* モック 949 行の .morph > .ti の分（≡ の × への変化） */
@media (prefers-reduced-motion: reduce) { .morph > :global(.ti) { transition: opacity .15s; } }
</style>
