<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインの PC の絵文字タブ（キャンバス HataFeedEmojiPC・HataFeedEmojiAdminPC）。
利用者は「自分の申請」だけ。管理者・モデレーターは上のタブで「自分の申請」と「審査」を切り替える。
2026-11-25：カスタム絵文字の管理の権限がある人には「ポータル」（キャンバス HataFeedEmojiManagePC）も出す。
狭い窓（compact。デッキ UI。モックは無い）の審査は、スマホと同じ1列で出す。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.desk" :data-compact="compact || undefined">
	<div v-if="isStaff || canManage" :class="$style.top">
		<div role="tablist" :aria-label="deskCopy.emojiScreens" :class="$style.group">
			<button type="button" role="tab" class="hfl-press" :class="$style.screen" :aria-selected="!reviewing && !portaling" :aria-label="deskCopy.myRequests" :title="deskCopy.myRequests" @click="emit('view', 'own')"><HataFeedIcon name="user" :size="18" :stroke="2"/><HataTabLabel :on="!reviewing && !portaling" :gap="6">{{ deskCopy.myRequests }}</HataTabLabel></button>
			<button v-if="isStaff" type="button" role="tab" class="hfl-press" :class="$style.screen" :aria-selected="reviewing" :aria-label="openTotal ? deskCopyX.reviewCount({ openTotal }) : deskCopy.review" :title="deskCopy.review" @click="emit('view', 'review')"><HataFeedIcon name="shield" :size="18" :stroke="2"/><HataTabLabel :on="reviewing" :gap="6">{{ deskCopy.review }}</HataTabLabel><span v-if="reviewing && openTotal" :class="$style.badge" aria-hidden="true">{{ openTotal }}</span><span v-else-if="openTotal" :class="$style.dot" aria-hidden="true"></span></button>
			<button v-if="canManage" type="button" role="tab" class="hfl-press" :class="$style.screen" :aria-selected="portaling" :aria-label="deskCopy.customEmojiPortal" :title="deskCopy.customEmojiPortal" @click="emit('view', 'portal')"><HataFeedIcon name="grid" :size="17" :stroke="2"/><HataTabLabel :on="portaling" :gap="6">{{ deskCopy.portal }}</HataTabLabel></button>
		</div>
		<template v-if="reviewing">
			<div role="tablist" :aria-label="deskCopy.requestType" class="hfl-fade" :class="$style.group">
				<button v-for="item in EMOJI_REVIEW_KINDS" :key="item.id" type="button" role="tab" class="hfl-press" :class="$style.kind" :aria-selected="review.kind === item.id" :aria-label="item.id === 'log' ? item.label : deskCopyX.tabCount({ label: item.label, p: countOf(item.id) })" :title="item.label" @click="review.setKind(item.id)"><HataFeedIcon :name="item.icon" :size="17" :stroke="2"/><HataTabLabel :on="review.kind === item.id" :gap="6">{{ item.label }}</HataTabLabel><span v-if="countOf(item.id)" :class="$style.count" aria-hidden="true">{{ countOf(item.id) }}</span></button>
			</div>
			<span :class="$style.grow"></span>
			<button type="button" class="hfl-press hfl-fade" :class="$style.own" :aria-label="canManage ? deskCopy.addEmoji : deskCopy.requestYourself" :title="canManage ? deskCopy.addEmoji : deskCopy.requestYourself" @click="emit('request')"><HataFeedIcon name="emoji" :size="20" :stroke="1.9"/></button>
		</template>
		<template v-else-if="portaling">
			<div role="tablist" :aria-label="deskCopy.emojiType" class="hfl-fade" :class="$style.group">
				<button v-for="item in PORTAL_TABS" :key="item.id" type="button" role="tab" class="hfl-press" :class="$style.kind" :aria-selected="portal.source === item.id" :aria-label="item.label" :title="item.label" @click="setPortalSource(item.id)"><HataFeedIcon :name="item.icon" :size="17" :stroke="2"/><HataTabLabel :on="portal.source === item.id" :gap="6">{{ item.label }}</HataTabLabel><span v-if="portalCount(item.id) != null" :class="$style.count" aria-hidden="true">{{ portalCount(item.id) }}</span></button>
			</div>
			<span :class="$style.grow"></span>
			<button type="button" class="hfl-press hfl-fade" :class="$style.own" :aria-label="deskCopy.activityLog" :title="deskCopy.activityLog" :aria-expanded="logOpen" @click="toggleLogs"><HataFeedIcon name="history" :size="19" :stroke="1.9"/></button>
			<button type="button" class="hfl-press hfl-fade" :class="$style.own" :aria-label="deskCopy.exportAsZip" :title="deskCopy.exportAsZip" @click="portal.exportZip()"><HataFeedIcon name="download" :size="19" :stroke="1.9"/></button>
			<button type="button" class="hfl-press hfl-fade hfp-pri" @click="emit('request')"><HataFeedIcon name="plus" :size="18" :stroke="2.4"/>{{ deskCopy.addEmoji }}</button>
		</template>
	</div>

	<HataFeedOwnEmoji
		v-if="!reviewing && !portaling" :requests="own" :ready="ownReady" :isStaff="isStaff" :canManage="canManage" :quota="quota" :focusId="focusOwn" :compact="compact"
		@request="emit('request')" @resubmit="emit('resubmit', $event)" @change="(request, kind) => emit('change', request, kind)" @focused="emit('focused')"
	/>
	<div v-else-if="portaling && compact" :class="$style.narrow"><HataFeedEmojiPortalMobile ref="portalNarrow" :heading="false" :state="portal" :overlay="overlay" @importRemote="emit('importRemote', $event)"/></div>
	<HataFeedEmojiPortal v-else-if="portaling" v-model:logOpen="logOpen" :state="portal" :overlay="overlay" @importRemote="emit('importRemote', $event)"/>
	<div v-else-if="compact" :class="$style.narrow"><HataFeedEmojiReviewMobile :state="review" :log="log" :overlay="overlay"/></div>
	<HataFeedEmojiReviewAdd v-else-if="review.kind === 'add'" :state="review"/>
	<HataFeedEmojiReviewChange v-else-if="review.kind === 'chg'" :state="review"/>
	<HataFeedEmojiReviewLog v-else :log="log"/>
</div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { PortalRemoteEmoji } from '@/utility/hatafeed-emoji-portal.js';
import type { EmojiReviewKind } from '@/utility/hatafeed-emoji-review.js';
import type { HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import HataFeedEmojiPortal from '@/components/hatafeed/HataFeedEmojiPortal.vue';
import HataFeedEmojiPortalMobile from '@/components/hatafeed/HataFeedEmojiPortalMobile.vue';
import HataFeedEmojiReviewAdd from '@/components/hatafeed/HataFeedEmojiReviewAdd.vue';
import HataFeedEmojiReviewChange from '@/components/hatafeed/HataFeedEmojiReviewChange.vue';
import HataFeedEmojiReviewLog from '@/components/hatafeed/HataFeedEmojiReviewLog.vue';
import HataFeedEmojiReviewMobile from '@/components/hatafeed/HataFeedEmojiReviewMobile.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedOwnEmoji from '@/components/hatafeed/HataFeedOwnEmoji.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import { EMOJI_REVIEW_KINDS } from '@/utility/hatafeed-emoji-review.js';
import { loadAllOwnEmojiRequests } from '@/utility/hatafeed-home-data.js';
import { useHataFeedEmojiPortal } from '@/utility/use-hatafeed-emoji-portal.js';
import { useHataFeedEmojiReviewLog } from '@/utility/use-hatafeed-emoji-review-log.js';
import { useHataFeedEmojiReview } from '@/utility/use-hatafeed-emoji-review.js';
import { i18n } from '@/i18n.js';
const deskCopy = i18n.ts._hata._hatafeed._emojiDesk;
const deskCopyX = i18n.tsx._hata._hatafeed._emojiDesk;

const props = withDefaults(defineProps<{
	isStaff: boolean;
	/** 絵文字を直接追加・管理できる（カスタム絵文字の管理の権限） */
	canManage?: boolean;
	active: boolean;
	view: 'own' | 'review' | 'portal';
	/** 審査を開いたときの種類 */
	kind?: EmojiReviewKind;
	quota: { limit: number; remaining: number; resetAt?: string | null } | null;
	/** 開いておく自分の申請・審査する申請（通知・やることから） */
	focusOwn?: string | null;
	focusReview?: { id: string; change: boolean } | null;
	compact?: boolean;
	overlay?: HTMLElement | null;
}>(), { canManage: false, kind: 'add', focusOwn: null, focusReview: null, compact: false, overlay: null });

const emit = defineEmits<{
	view: [view: 'own' | 'review' | 'portal'];
	kind: [kind: EmojiReviewKind];
	request: [];
	resubmit: [request: HataFeedEmojiRequest];
	change: [request: HataFeedEmojiRequest, kind: 'updateImage' | 'withdraw' | 'cancel'];
	changed: [];
	focused: [];
	reviewFocused: [];
	/** ポータルで選んだリモートの絵文字を、表で確認して追加する */
	importRemote: [emojis: PortalRemoteEmoji[]];
	/** ポータルで絵文字を変えた */
	portalChanged: [];
}>();

const PORTAL_TABS: readonly { id: 'local' | 'remote'; label: string; icon: HataFeedIconName }[] = [{ id: 'local', label: deskCopy.customEmoji, icon: 'smile' }, { id: 'remote', label: deskCopy.remote, icon: 'globe' }];

const own = ref<HataFeedEmojiRequest[]>([]);
const ownReady = ref(false);
let ownGeneration = 0;
let reviewStarted: Promise<void> | null = null;

const log = useHataFeedEmojiReviewLog();
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- 開いたときの種類。あとの変化は下の watch
const review = useHataFeedEmojiReview({ kind: props.kind, onChanged: () => {
	// 自分の申請・審査一覧は、持ち主（ページ）からの読み直し（reload）でそろう
	emit('changed');
} });

const portal = useHataFeedEmojiPortal({ onChanged: () => emit('portalChanged') });
const portalNarrow = useTemplateRef('portalNarrow');
const logOpen = ref(false);
let portalStarted = false;

const reviewing = computed(() => props.isStaff && props.view === 'review');
const portaling = computed(() => props.canManage && props.view === 'portal');

function portalCount(id: 'local' | 'remote'): number | null { return id === 'local' ? portal.ready ? portal.total : null : portal.remoteTotal; }

function setPortalSource(source: 'local' | 'remote'): void { portal.source = source; }

function toggleLogs(): void {
	if (props.compact) portalNarrow.value?.openLogs();
	else logOpen.value = !logOpen.value;
}

const openTotal = computed(() => review.openAdd + review.openChg);

function countOf(id: EmojiReviewKind): number { return id === 'log' ? 0 : id === 'add' ? review.openAdd : review.openChg; }

async function loadOwn(): Promise<void> {
	const current = ++ownGeneration;
	const rows = await loadAllOwnEmojiRequests().catch(() => null);
	if (current !== ownGeneration) return;
	if (rows) own.value = rows;
	ownReady.value = true;
}

/** 審査を開く。2回目からは、開いたところで読み直す */
async function startReview(entered: boolean): Promise<void> {
	if (reviewStarted && entered) {
		await reviewStarted;
		await review.refresh();
	} else {
		reviewStarted ??= review.init();
		await reviewStarted;
	}
	const focus = props.focusReview;
	if (!focus) return;
	await review.focus(focus.id, focus.change);
	emit('reviewFocused');
}

async function reload(): Promise<void> {
	await Promise.all([
		loadOwn(),
		...(reviewStarted ? [review.refresh()] : props.isStaff ? [review.loadCounts()] : []),
		...(log.ready ? [log.load()] : []),
		...(portalStarted ? [portal.refreshNewest()] : []),
	]);
}

/** 表で確認して追加したあと（リモートの id → 追加した名前） */
async function markImported(remote: Record<string, string>): Promise<void> {
	if (portalStarted) await portal.onImported(remote);
}

watch(portaling, shown => {
	if (!shown) { logOpen.value = false; return; }
	if (portalStarted) { void portal.refreshNewest(); return; }
	portalStarted = true;
	void portal.load();
}, { immediate: true });
watch(() => props.kind, kind => { review.setKind(kind); });
watch(() => review.kind, kind => { if (kind !== props.kind) emit('kind', kind); });
watch([reviewing, () => props.focusReview], ([shown], [wasShown]) => {
	if (shown) void startReview(wasShown !== true);
}, { immediate: true });
watch(() => props.active, shown => { if (shown) void reload(); });
watch(() => props.isStaff, staff => { if (staff && !reviewStarted) void review.loadCounts(); });
onMounted(() => {
	void loadOwn();
	if (props.isStaff && !reviewStarted) void review.loadCounts();
});

defineExpose({ reload, markImported });
</script>

<style module>
.desk { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 12px; color: var(--hl-text); font-size: 14px; line-height: 1.5; word-break: auto-phrase; line-break: strict; container-type: inline-size; }

.top { flex: none; min-width: 0; display: flex; align-items: center; gap: 10px; }

.group { flex: none; display: flex; gap: 2px; padding: 4px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); }

.screen, .kind { position: relative; flex: none; box-sizing: border-box; height: 38px; min-width: 38px; padding: 0 10px; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; transition: background-color 0.4s cubic-bezier(0.2, 0.75, 0.2, 1), color 0.4s, padding 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1); }

.screen[aria-selected='true'] { padding: 0 14px 0 12px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.kind[aria-selected='true'] { padding: 0 12px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.badge { box-sizing: border-box; min-width: 20px; height: 20px; margin-left: 6px; padding: 0 5px; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--hl-on-accent); color: var(--hl-accent); font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 11px; }

.dot { position: absolute; top: 5px; right: 5px; width: 8px; height: 8px; border-radius: 999px; background: var(--hl-accent); box-shadow: 0 0 0 2px var(--hl-panel); }

.count { box-sizing: border-box; min-width: 18px; height: 18px; margin-left: 6px; padding: 0 5px; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 10px; }

.kind[aria-selected='true'] > .count { background: var(--hl-on-accent); color: var(--hl-accent); }

.grow { flex: 1; }

.own { flex: none; width: 44px; height: 44px; padding: 0; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); cursor: pointer; }

.narrow { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--hl-line); border-radius: 22px; background: var(--hl-bg); }

@container (max-width: 760px) {
	.top { flex-wrap: wrap; }
}

:is(.screen, .kind, .own):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

:global([data-motion='false']) :is(.screen, .kind) { transition: none; }

@media (prefers-reduced-motion: reduce) { .screen, .kind { transition: none; } }
</style>
