<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインの PC の「自分の申請」（キャンバス HataFeedEmojiPC）。
左 300px＝申請ボタン → 申請枠 → 集計、真ん中＝一覧（状態のカプセル・伸びる検索・「…」のメニュー）、右 440px＝詳細。
狭い窓（compact。デッキ UI。モックは無い）は 左 220px と一覧だけを出し、選ぶと詳細に入れ替わる。
-->
<template>
<div ref="rootEl" class="hatafeed-look-scope" :class="$style.own" :data-compact="compact || undefined">
	<section class="hfl-rise" :class="$style.side" :aria-label="ownCopy.request" :inert="covered">
		<div :class="$style.art" aria-hidden="true"><span :class="$style.artLeft"><img v-if="faces[0]" :src="faces[0]" alt=""><HataFeedIcon v-else name="smile" :size="34" :stroke="1.6"/></span><span :class="$style.artRight"><img v-if="faces[1]" :src="faces[1]" alt=""><HataFeedIcon v-else name="smile" :size="34" :stroke="1.6"/></span><span :class="$style.artMain"><HataFeedIcon name="emoji" :size="40" :stroke="1.8"/></span></div>
		<button type="button" class="hfl-press" :class="$style.request" @click="emit('request')"><HataFeedIcon name="plus" :size="18" :stroke="2.2"/>{{ canManage ? ownCopy.addEmoji : ownCopy.requestEmoji }}</button>
		<HataFeedEmojiQuotaCard v-if="quota && !isStaff && !canManage" :quota="quota"/>
		<div role="list" :aria-label="ownCopy.requestSummary" :class="$style.summary"><span v-for="item in summary" :key="item.label" role="listitem"><HataFeedIcon :name="item.icon" :size="17" :stroke="2"/><b>{{ item.count }}</b><span>{{ item.label }}</span></span></div>
	</section>

	<section class="hfl-rise" :class="$style.list" :style="{ animationDelay: '.04s' }" :aria-label="ownCopy.requests" :inert="covered">
		<div :class="$style.bar">
			<div role="tablist" :aria-label="ownCopy.status" :class="$style.tabs"><button v-for="item in OWN_EMOJI_FILTERS" :key="item.id" type="button" role="tab" class="hfl-press" :class="$style.tab" :aria-selected="filter === item.id" :aria-label="ownCopyX.tabLabel({ label: item.label, p: countOf(item.id) })" :title="item.label" @click="filter = item.id"><HataFeedIcon :name="item.icon" :size="18" :stroke="2"/><HataTabLabel :on="filter === item.id" :gap="6">{{ item.label }} <span :class="$style.tabCount">{{ countOf(item.id) }}</span></HataTabLabel></button></div>
			<span :class="$style.grow"></span>
			<HataFeedExpandSearch v-model="query" :class="$style.search" :label="ownCopy.searchEmojiName" :placeholder="ownCopy.emojiName" :delay="0"/>
		</div>
		<div ref="rowsEl" class="hfl-scroll" :class="$style.rows">
			<HataFeedNothingYet v-if="ready && !rows.length" label="Nothing here yet"/>
			<div v-for="request in rows" :key="request.id" :class="$style.row" :data-on="selected?.id === request.id && (!compact || detailOpen)" :data-menu="menuFor === request.id || undefined" @keydown.esc="closeMenu">
				<button type="button" class="hfl-press" :class="$style.open" :aria-current="selected?.id === request.id ? 'true' : undefined" :data-emoji="request.id" @click="select(request.id)">
					<span :class="$style.thumb"><img v-if="imageOf(request)" :src="imageOf(request)!" alt="" loading="lazy" :data-dim="isOff(request) || undefined"></span>
					<span :class="$style.rowText"><span class="hfl-ell" :class="$style.name">:{{ nameOf(request) }}:</span><span :class="$style.rowMeta"><span :class="$style.pill" :data-tone="ownEmojiState(request).tone"><HataFeedIcon :name="ownEmojiState(request).icon" :size="12" :stroke="2.2"/>{{ ownEmojiState(request).label }}</span><span :class="$style.when"><template v-if="emojiRequestDisplayStatus(request) === 'approved'">{{ ownCopyX.registeredOn({ p: formatEmojiDay(request.resolvedAt ?? request.createdAt) }) }}</template><MkTime v-else :time="request.createdAt" mode="relative"/></span></span></span>
				</button>
				<div :class="$style.menuWrap">
					<button type="button" class="hfl-press" :class="$style.menuButton" :aria-label="ownCopyX.actionsFor({ p: nameOf(request) })" aria-haspopup="menu" :aria-expanded="menuFor === request.id" @click="toggleMenu(request.id)"><HataFeedIcon name="dots" :size="18" :stroke="2.6"/></button>
					<HataFeedOwnEmojiMenu v-if="menuFor === request.id" :request="request" @pick="run(request, $event)"/>
				</div>
			</div>
		</div>
	</section>

	<section ref="detailEl" class="hfl-rise" :class="$style.detail" :style="{ animationDelay: '.08s' }" :aria-label="ownCopy.requestDetails" :data-open="compact ? detailOpen : undefined" :aria-hidden="compact && !detailOpen ? true : undefined" :inert="compact && !detailOpen ? true : undefined" :tabindex="compact ? -1 : undefined">
		<button v-if="compact" type="button" class="hfl-press" :class="$style.backButton" :aria-label="ownCopy.backList" :title="ownCopy.backList" @click="detailOpen = false"><HataFeedIcon name="chevronLeft" :size="20" :stroke="2.2"/></button>
		<div v-if="!selected" :class="$style.center">{{ ready ? ownCopy.chooseHint : ownCopy.loading }}</div>
		<div v-else class="hfl-scroll" :class="$style.body">
			<HataFeedEmojiPair :url="imageOf(selected)" :alt="`:${nameOf(selected)}:`" :height="176" :image="96" :radius="20"/>
			<div :class="$style.head">
				<span :class="$style.headText"><b class="hfl-ell">:{{ nameOf(selected) }}:</b><span :class="[$style.pill, $style.pillBig]" :data-tone="ownEmojiState(selected).tone"><HataFeedIcon :name="ownEmojiState(selected).icon" :size="13" :stroke="2.2"/>{{ ownEmojiState(selected).label }}</span></span>
				<div :class="$style.menuWrap" @keydown.esc="closeMenu">
					<button type="button" class="hfl-press" :class="$style.menuRing" :aria-label="ownCopyX.actionsFor({ p: nameOf(selected) })" aria-haspopup="menu" :aria-expanded="menuFor === 'detail'" @click="toggleMenu('detail')"><HataFeedIcon name="dots" :size="18" :stroke="2.6"/></button>
					<HataFeedOwnEmojiMenu v-if="menuFor === 'detail'" :request="selected" @pick="run(selected, $event)"/>
				</div>
			</div>
			<ol :aria-label="ownCopy.progress" :class="$style.steps"><li v-for="(item, index) in progress" :key="item.label" :data-state="item.state"><span :class="[$style.line, $style.lineLeft]" :data-on="index > 0 && item.state !== 'later'" :data-none="index === 0 || undefined" aria-hidden="true"></span><span :class="[$style.line, $style.lineRight]" :data-on="index < progress.length - 1 && progress[index + 1].state !== 'later'" :data-none="index === progress.length - 1 || undefined" aria-hidden="true"></span><span :class="$style.dot"><HataFeedIcon :name="item.icon" :size="18" :stroke="2"/></span><b>{{ item.label }}</b><span>{{ item.at ? formatEmojiDay(item.at) : '—' }}</span></li></ol>
			<div v-if="notice" :class="$style.notice"><HataFeedIcon :name="notice.icon" :size="16" :stroke="2.2"/>{{ notice.text }}</div>
			<div v-if="selected.resolvedComment" :class="$style.comment"><HfAvatar :user="selected.resolvedBy ?? null" :size="32"/><div><span :class="$style.commentHead"><b v-if="selected.resolvedBy"><MkUserName :user="selected.resolvedBy"/></b><span :class="$style.role">{{ ownCopy.moderator }}</span><span v-if="selected.resolvedAt">{{ formatEmojiTime(selected.resolvedAt) }}</span></span><span :class="$style.commentText">{{ selected.resolvedComment }}</span></div></div>
			<div v-if="selected.canResubmit" :class="$style.resubmit"><span><b>{{ ownCopy.canResubmit }}</b><span>{{ ownCopy.resubmitNote }}</span></span><button type="button" class="hfl-press" :class="$style.resubmitButton" @click="emit('resubmit', selected)"><HataFeedIcon name="refresh" :size="16" :stroke="2"/>{{ ownCopy.fixResubmit }}</button></div>
			<div v-else-if="selected.status === 'rejected'" :class="[$style.resubmit, $style.resubmitUsed]"><span><b>{{ ownCopy.alreadyResubmitted }}</b><span>{{ ownCopy.resubmitUsedNote }}</span></span><button type="button" class="hfl-press" :class="$style.newButton" @click="emit('request')"><HataFeedIcon name="plus" :size="16" :stroke="2"/>{{ ownCopy.newRequest }}</button></div>
			<div :class="$style.facts">
				<div><HataFeedIcon name="tag" :size="17" :stroke="2" role="img" aria-hidden="false" :aria-label="ownCopy.categoryTags"/><span><span :class="$style.chipStrong">{{ selected.category || ownCopy.noCategory }}</span><span v-for="tag in selected.aliases" :key="tag" :class="$style.chip">{{ tag }}</span></span></div>
				<div><HataFeedIcon name="document" :size="17" :stroke="2" role="img" aria-hidden="false" :aria-label="ownCopy.source"/><span :class="$style.factText">{{ selected.license || ownCopy.notFilled }}</span></div>
				<div><HataFeedIcon name="globe" :size="17" :stroke="2" role="img" aria-hidden="false" :aria-label="ownCopy.visibility"/><span><span :class="$style.chip">{{ selected.localOnly ? ownCopy.serverOnly : ownCopy.federated }}</span><span v-if="selected.isSensitive" :class="$style.chip">{{ ownCopy.sensitive }}</span></span></div>
				<div><HataFeedIcon name="shield" :size="17" :stroke="2" role="img" aria-hidden="false" :aria-label="ownCopy.termsUse"/><span :class="$style.factText">{{ emojiTermsText(selected) }}</span></div>
			</div>
			<HataFeedEmojiChangeHistory v-if="selected.latestChange" ref="historyEl" :key="`${selected.id}-${selected.latestChange.updatedAt}`" :requestId="selected.id"/>
		</div>
	</section>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { OwnEmojiAction, OwnEmojiFilter } from '@/utility/hatafeed-own-emoji.js';
import HfAvatar from '@/components/HfAvatar.vue';
import HataFeedEmojiChangeHistory from '@/components/hatafeed/HataFeedEmojiChangeHistory.vue';
import HataFeedEmojiPair from '@/components/hatafeed/HataFeedEmojiPair.vue';
import HataFeedEmojiQuotaCard from '@/components/hatafeed/HataFeedEmojiQuotaCard.vue';
import HataFeedExpandSearch from '@/components/hatafeed/HataFeedExpandSearch.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedNothingYet from '@/components/hatafeed/HataFeedNothingYet.vue';
import HataFeedOwnEmojiMenu from '@/components/hatafeed/HataFeedOwnEmojiMenu.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import { OWN_EMOJI_FILTERS, emojiTermsText, matchesOwnEmoji, ownEmojiProgress, ownEmojiState } from '@/utility/hatafeed-own-emoji.js';
import { activeEmojiChange, emojiRequestDisplayStatus } from '@/utility/hatafeed.js';
import { formatEmojiDay, formatEmojiTime } from '@/utility/hatafeed-emoji-format.js';
import { i18n } from '@/i18n.js';
const ownCopy = i18n.ts._hata._hatafeed._ownEmoji;
const ownCopyX = i18n.tsx._hata._hatafeed._ownEmoji;

const props = withDefaults(defineProps<{
	requests: HataFeedEmojiRequest[];
	ready: boolean;
	isStaff: boolean;
	/** 絵文字を直接追加できる（カスタム絵文字の管理の権限） */
	canManage?: boolean;
	quota: { limit: number; remaining: number; resetAt?: string | null } | null;
	/** 開いたときに選んでおく申請（通知・やることから） */
	focusId?: string | null;
	compact?: boolean;
}>(), { canManage: false, focusId: null, compact: false });

const emit = defineEmits<{
	request: [];
	resubmit: [request: HataFeedEmojiRequest];
	change: [request: HataFeedEmojiRequest, kind: 'updateImage' | 'withdraw' | 'cancel'];
	focused: [];
}>();

const filter = ref<OwnEmojiFilter>('all');
const query = ref('');
const selectedId = ref<string | null>(null);
const menuFor = ref<string | null>(null);
const detailOpen = ref(false);
const rootEl = useTemplateRef('rootEl');
const detailEl = useTemplateRef('detailEl');
const rowsEl = useTemplateRef('rowsEl');
const historyEl = useTemplateRef('historyEl');

const covered = computed(() => props.compact && detailOpen.value ? true : undefined);
const rows = computed(() => {
	const text = query.value.trim().replace(/:/gu, '').toLowerCase();
	return props.requests.filter(request => matchesOwnEmoji(request, filter.value) && (!text || nameOf(request).toLowerCase().includes(text) || request.aliases.some(tag => tag.toLowerCase().includes(text))));
});
const selected = computed(() => props.requests.find(request => request.id === selectedId.value) ?? (props.compact ? null : rows.value[0] ?? null));
const faces = computed(() => props.requests.filter(request => emojiRequestDisplayStatus(request) === 'approved').slice(0, 2).map(request => imageOf(request)));
const progress = computed(() => selected.value ? ownEmojiProgress(selected.value) : []);
const summary = computed<{ label: string; icon: HataFeedIconName; count: number }[]>(() => [
	{ label: ownCopy.awaitingReview, icon: 'clock', count: countOf('waiting') },
	{ label: ownCopy.registered, icon: 'done', count: countOf('registered') },
	{ label: ownCopy.declined, icon: 'minus', count: props.requests.filter(request => request.status === 'rejected' || request.status === 'cancelled').length },
]);
const notice = computed<{ text: string; icon: HataFeedIconName } | null>(() => {
	const request = selected.value;
	if (!request) return null;
	const change = activeEmojiChange(request);
	if (change) return { text: change.kind === 'withdraw' ? (change.status === 'held' ? ownCopy.withdrawHeld : ownCopy.withdrawPending) : (change.status === 'held' ? ownCopy.imageUpdateHeld : ownCopy.imageUpdatePending), icon: 'refresh' };
	return emojiRequestDisplayStatus(request) === 'missing' ? { text: ownCopy.missing, icon: 'alertCircle' } : null;
});

function countOf(id: OwnEmojiFilter): number { return props.requests.filter(request => matchesOwnEmoji(request, id)).length; }

function nameOf(request: HataFeedEmojiRequest): string { return request.currentEmoji?.name ?? request.name; }

function imageOf(request: HataFeedEmojiRequest): string | null { return request.currentEmoji?.imageUrl ?? request.imageUrl; }

function isOff(request: HataFeedEmojiRequest): boolean { return ownEmojiState(request).tone === 'off'; }

function select(id: string): void {
	menuFor.value = null;
	selectedId.value = id;
	if (props.compact) detailOpen.value = true;
}

function toggleMenu(id: string): void { menuFor.value = menuFor.value === id ? null : id; }

function closeMenu(event: KeyboardEvent): void {
	if (menuFor.value == null) return;
	event.stopPropagation();
	menuFor.value = null;
}

async function run(request: HataFeedEmojiRequest, action: OwnEmojiAction['id']): Promise<void> {
	menuFor.value = null;
	selectedId.value = request.id;
	if (action === 'resubmit') { emit('resubmit', request); return; }
	if (action !== 'history') { emit('change', request, action); return; }
	if (props.compact) detailOpen.value = true;
	await nextTick();
	(historyEl.value?.$el as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' });
}

function onPointer(event: PointerEvent): void {
	if (menuFor.value != null && !(event.target instanceof Element && event.target.closest('[data-own-emoji-menu], [aria-haspopup="menu"]'))) menuFor.value = null;
}

watch(() => [props.focusId, props.requests] as const, ([id, requests]) => {
	if (id == null || !requests.some(request => request.id === id)) return;
	filter.value = 'all';
	select(id);
	emit('focused');
}, { immediate: true });
// 狭い窓の詳細は一覧の上に重なる。いちばん狭いときは全体が縦に流れるので、開くあいだは先頭にそろえ、戻ったら元の位置へ
let scrolled = 0;
watch(() => props.compact && detailOpen.value, async shown => {
	if (shown) scrolled = rootEl.value?.scrollTop ?? 0;
	if (rootEl.value) rootEl.value.scrollTop = shown ? 0 : scrolled;
	await nextTick();
	if (shown) { detailEl.value?.focus({ preventScroll: true }); return; }
	if (props.compact && selectedId.value != null) rowsEl.value?.querySelector<HTMLElement>(`[data-emoji="${CSS.escape(selectedId.value)}"]`)?.focus({ preventScroll: true });
});

onMounted(() => window.document.addEventListener('pointerdown', onPointer));
onBeforeUnmount(() => window.document.removeEventListener('pointerdown', onPointer));
</script>

<style module>
.own { flex: 1; min-width: 0; min-height: 0; display: grid; grid-template-columns: 300px minmax(0, 1fr) 440px; grid-template-rows: minmax(0, 1fr); gap: 14px; color: var(--hl-text); }

.own[data-compact='true'] { position: relative; grid-template-columns: 220px minmax(0, 1fr); gap: 12px; }

.side, .list, .detail { min-width: 0; min-height: 0; box-sizing: border-box; display: flex; flex-direction: column; border: 1px solid var(--hl-line); border-radius: 22px; background: var(--hl-panel); }

.side { padding: 22px 18px 18px; gap: 16px; overflow-y: auto; scrollbar-width: none; }

.side > * { flex: none; }

.own[data-compact='true'] > .side { padding: 16px 12px; gap: 12px; }

.art { position: relative; height: 130px; display: flex; align-items: center; justify-content: center; }

.artLeft, .artRight { position: absolute; top: 30px; width: 64px; height: 64px; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line); border-radius: 20px; background: var(--hl-panel2); color: var(--hl-muted); }

.artLeft { left: calc(50% - 92px); transform: rotate(-10deg); }

.artRight { right: calc(50% - 92px); transform: rotate(10deg); }

:is(.artLeft, .artRight) > img { max-width: 72%; max-height: 72%; object-fit: contain; }

.artMain { position: relative; width: 84px; height: 84px; display: flex; align-items: center; justify-content: center; border-radius: 26px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); box-shadow: 0 12px 30px rgb(0 0 0 / 25%); }

.request { height: 52px; display: flex; align-items: center; justify-content: center; gap: 8px; border: 0; border-radius: 999px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }

.summary { margin-top: -6px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }

.summary > span { padding: 10px 4px; display: flex; flex-direction: column; align-items: center; gap: 4px; border-radius: 14px; background: var(--hl-panel2); color: var(--hl-sub); }

.summary b { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 18px; color: var(--hl-text); }

.summary > span > span { font-size: 11px; }

.list { padding: 12px 8px 8px; gap: 10px; }

.bar { flex: none; padding: 0 6px; display: flex; align-items: center; gap: 8px; }

.tabs { display: flex; gap: 2px; padding: 4px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel2); }

.tab { flex: none; box-sizing: border-box; height: 36px; min-width: 36px; padding: 0 9px; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; transition: background-color 0.4s cubic-bezier(0.2, 0.75, 0.2, 1), color 0.4s, padding 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1); }

.tab[aria-selected='true'] { padding: 0 13px 0 10px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.tabCount { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 12px; opacity: 0.8; }

.grow { flex: 1; }

.bar > .search[data-open='true'] { width: 240px; }

.rows { flex: 1; min-height: 0; padding-bottom: 120px; display: flex; flex-direction: column; gap: 2px; }

.row { flex: none; position: relative; z-index: 1; display: flex; align-items: center; border: 1px solid transparent; border-radius: 16px; }

.row[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); }

.row[data-menu='true'] { z-index: 5; }

.open { flex: 1; min-width: 0; padding: 8px 4px 8px 10px; display: flex; align-items: center; gap: 12px; border: 0; border-radius: 16px; background: transparent; color: var(--hl-text); font: inherit; text-align: left; cursor: pointer; }

.thumb { flex: none; width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line); border-radius: 14px; background: var(--hl-panel2); }

.thumb > img { max-width: 78%; max-height: 78%; object-fit: contain; }

.thumb > img[data-dim='true'] { opacity: 0.5; }

.rowText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }

.name { font-size: 15px; font-weight: 700; }

.rowMeta { min-width: 0; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

.when { font-size: 12px; color: var(--hl-muted); }

.pill { flex: none; box-sizing: border-box; width: max-content; padding: 2px 9px 2px 7px; display: inline-flex; align-items: center; gap: 5px; border: 1px solid transparent; border-radius: 999px; font-size: 11px; font-weight: 700; }

.pillBig { padding: 4px 12px 4px 9px; font-size: 12px; }

.pill[data-tone='active'] { background: var(--hl-accent-soft); color: var(--hl-accent); }

.pill[data-tone='held'] { border-color: var(--hl-accent); color: var(--hl-accent); }

.pill[data-tone='done'] { border-color: var(--hl-line2); background: var(--hl-panel2); color: var(--hl-sub); }

.pill[data-tone='off'] { border: 1px dashed var(--hl-line2); color: var(--hl-muted); }

.menuWrap { position: relative; flex: none; }

.row > .menuWrap { padding-right: 6px; }

.menuButton { width: 38px; height: 38px; padding: 0; display: flex; align-items: center; justify-content: center; border: 1px solid transparent; border-radius: 999px; background: transparent; color: var(--hl-muted); cursor: pointer; }

.menuButton[aria-expanded='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }

.menuRing { width: 40px; height: 40px; padding: 0; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-sub); cursor: pointer; }

.detail { overflow: hidden; outline: none; }

.own[data-compact='true'] > .detail { position: absolute; inset: 0; z-index: 6; opacity: 0; transform: translateX(28px); visibility: hidden; animation: none; transition: opacity 0.3s ease, transform 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0.45s; }

.own[data-compact='true'] > .detail[data-open='true'] { opacity: 1; transform: none; visibility: visible; transition: opacity 0.3s ease, transform 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0s; }

.backButton { flex: none; width: 36px; height: 36px; margin: 10px 0 0 12px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-text); cursor: pointer; }

.center { flex: 1; padding: 24px; display: flex; align-items: center; justify-content: center; text-align: center; font-size: 13px; color: var(--hl-muted); }

.body { flex: 1; min-height: 0; padding: 16px 18px 18px; display: flex; flex-direction: column; gap: 16px; }

.body > * { flex: none; }

.head { display: flex; align-items: center; gap: 10px; }

.headText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }

.headText > b { font-size: 22px; }

.steps { margin: 0; padding: 14px 10px 10px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-radius: 18px; background: var(--hl-panel2); list-style: none; }

.steps > li { position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px; }

.steps b { font-size: 12px; }

.steps > li > span:last-child { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 11px; color: var(--hl-muted); }

.line { position: absolute; top: 17px; width: 50%; height: 2px; background: var(--hl-line2); }

.lineLeft { left: 0; }

.lineRight { right: 0; }

.line[data-on='true'] { background: var(--hl-accent); }

.line[data-none='true'] { background: transparent; }

.dot { position: relative; z-index: 1; box-sizing: border-box; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; border: 1.5px solid var(--hl-line2); border-radius: 999px; background: var(--hl-panel); color: var(--hl-muted); }

.steps > li[data-state='done'] > .dot { border: 0; background: var(--hl-accent); color: var(--hl-on-accent); }

.steps > li[data-state='now'] > .dot { border: 2px solid var(--hl-accent); color: var(--hl-accent); }

.steps > li[data-state='off'] > .dot { border-style: dashed; }

.notice { padding: 10px 14px; display: flex; align-items: center; gap: 8px; border-radius: 14px; background: var(--hl-accent-soft); color: var(--hl-accent); font-size: 13px; font-weight: 700; }

.comment { display: flex; gap: 10px; }

.comment > div { flex: 1; min-width: 0; padding: 10px 14px; display: flex; flex-direction: column; gap: 4px; border-radius: 4px 18px 18px 18px; background: var(--hl-panel2); }

.commentHead { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11px; color: var(--hl-muted); }

.commentHead b { color: var(--hl-text); }

.role { padding: 0 6px; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); font-size: 10px; font-weight: 700; }

.commentText { font-size: 13px; line-height: 1.7; color: var(--hl-sub); white-space: pre-wrap; overflow-wrap: anywhere; }

.resubmit { padding: 12px 12px 12px 16px; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; border: 1px solid var(--hl-accent); border-radius: 18px; background: var(--hl-accent-soft); }

.resubmit > span { flex: 1; min-width: 160px; display: flex; flex-direction: column; gap: 2px; }

.resubmit b { font-size: 14px; }

.resubmit > span > span { font-size: 12px; color: var(--hl-muted); }

.resubmitUsed { border: 1px dashed var(--hl-line2); background: transparent; }

.resubmitButton, .newButton { flex: none; height: 40px; padding: 0 16px 0 12px; display: flex; align-items: center; gap: 6px; border-radius: 999px; font: inherit; font-size: 13px; cursor: pointer; }

.resubmitButton { border: 0; background: var(--hl-accent); color: var(--hl-on-accent); font-weight: 700; }

.newButton { border: 1px solid var(--hl-line2); background: transparent; color: var(--hl-text); }

.facts { display: flex; flex-direction: column; border: 1px solid var(--hl-line); border-radius: 18px; }

.facts > div { padding: 11px 14px; display: flex; align-items: center; gap: 12px; }

.facts > div + div { border-top: 1px solid var(--hl-line); }

.facts > div > svg { flex: none; color: var(--hl-muted); }

.facts > div > span { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; gap: 6px; font-size: 13px; overflow-wrap: anywhere; }

.chip, .chipStrong { padding: 2px 10px; border: 1px solid var(--hl-line2); border-radius: 999px; color: var(--hl-sub); }

.chipStrong { border-color: transparent; background: var(--hl-panel2); color: var(--hl-text); }

.factText { color: var(--hl-sub); }

:is(.request, .tab, .open, .menuButton, .menuRing, .backButton, .resubmitButton, .newButton):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

@container (max-width: 600px) {
	.own[data-compact='true'] { display: flex; flex-direction: column; overflow-y: auto; scrollbar-width: thin; }

	.own[data-compact='true']:has(> .detail[data-open='true']) { overflow: hidden; }

	.own[data-compact='true'] > :is(.side, .list) { flex: none; }
}

:global([data-motion='false']) :is(.tab, .detail) { transition: none !important; }

@media (prefers-reduced-motion: reduce) { .tab, .detail { transition: none !important; } }
</style>
