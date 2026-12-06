<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのスマホの「イシューの管理」（キャンバス HataFeedIssueAdminMobile）。モデレーターだけ。
横から滑り込む面（HataFeedSlidePanel）の中身。見出し（戻る・Manage・検索）→ 3つの画面のタブ → 一覧／書き出し／プロジェクト。
イシューとプロジェクトは、選ぶと右から入る面（.45 秒）で開く。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.root">
	<header :class="$style.head" :inert="detailOpen ? true : undefined">
		<div :class="$style.headSide"><button type="button" class="hfl-press" data-panel-back :class="$style.round" :aria-label="adminMCopy.backIssue" @click="emit('close')"><HataFeedIcon name="chevronLeft" :size="22" :stroke="2"/></button></div>
		<h1 :class="$style.title"><span aria-hidden="true">Manage</span><span :class="$style.sr">{{ adminMCopy.manageIssues }}</span></h1>
		<div :class="[$style.headSide, $style.headEnd]"><HataFeedAdminSearch v-if="view === 'queue'" v-model="admin.query" phone :label="adminMCopy.searchIssues" :placeholder="adminMCopy.searchPlaceholder"/></div>
	</header>
	<div role="tablist" :aria-label="adminMCopy.adminScreens" :class="$style.views" :inert="detailOpen ? true : undefined">
		<span :class="$style.pill" :style="{ transform: `translateX(${VIEWS.findIndex(item => item.id === view) * 100}%)` }" aria-hidden="true"></span>
		<button v-for="item in VIEWS" :key="item.id" type="button" role="tab" :class="$style.view" :aria-selected="view === item.id" :aria-label="item.id === 'queue' && newCount ? adminMCopyX.tabNew({ label: item.label, newCount }) : item.label" @click="setView(item.id)">
			<HataFeedIcon :key="String(view === item.id)" :class="view === item.id ? $style.viewIcon : undefined" :name="item.icon" :size="17" :stroke="2.1"/><span>{{ item.label }}</span><span v-if="item.id === 'queue' && newCount" :class="$style.badge" aria-hidden="true">{{ newCount }}</span>
		</button>
	</div>

	<HataFeedAdminList v-if="view === 'queue'" phone :admin="admin" :inert="detailOpen ? true : undefined" @open="openIssue"/>
	<HataFeedAdminExport v-else-if="view === 'export'" phone :state="exporter"/>
	<HataFeedAdminProjects v-else ref="projectsView" phone :state="projects" @remove="confirming = 'project'"/>

	<section ref="detail" role="dialog" :aria-label="adminMCopy.manageIssues" :class="$style.detail" :data-open="detailOpen" :aria-hidden="!detailOpen" :inert="detailOpen ? undefined : true" tabindex="-1" @keydown.esc.stop="detailOpen = false">
		<div :class="$style.detailHead">
			<button type="button" class="hfl-press" :class="$style.round" :aria-label="adminMCopy.backList" @click="detailOpen = false"><HataFeedIcon name="chevronLeft" :size="22" :stroke="2"/></button>
			<span :class="$style.no">{{ admin.issue ? `#${admin.issue.number}` : '' }}</span>
			<button v-if="admin.issue" type="button" class="hfl-press" :class="[$style.round, $style.sub]" :aria-label="adminMCopyX.openNumber({ number: admin.issue.number })" @click="emit('openIssue', admin.issue.id)"><HataFeedIcon name="external" :size="19" :stroke="2"/></button>
		</div>
		<div :class="$style.scroll">
			<HataFeedAdminBody phone :admin="admin" @openIssue="emit('openIssue', $event)"/>
			<HataFeedAdminFields v-if="admin.issue && admin.draft" phone :admin="admin"/>
		</div>
		<div v-if="admin.issue && admin.draft" :class="$style.foot">
			<button type="button" class="hfl-press" :class="$style.footButton" :aria-label="admin.issue.closed ? adminMCopy.reopen : adminMCopy.closeIssue" :disabled="!admin.canManage || admin.busy" @click="admin.toggleClose()"><HataFeedIcon :name="admin.issue.closed ? 'unlock' : 'lock'" :size="20" :stroke="2"/></button>
			<button type="button" class="hfl-press" :class="[$style.footButton, $style.danger]" :aria-label="adminMCopy.deleteIssue" :disabled="admin.busy" @click="confirming = 'issue'"><HataFeedIcon name="trash" :size="20" :stroke="2"/></button>
			<button type="button" class="hfl-press" :class="$style.save" :disabled="!admin.dirty || !admin.canManage || admin.busy" @click="admin.save()"><HataFeedIcon name="check" :size="18" :stroke="2.4"/>{{ adminMCopy.saveChanges }}</button>
		</div>
	</section>

	<div v-if="toast" role="status" :class="$style.toast"><HataFeedIcon :name="toast.error ? 'alertTriangle' : 'check'" :size="17" :stroke="2.4"/><span class="hfl-ell">{{ toast.text }}</span></div>
	<HataFeedAdminConfirm phone :open="confirming != null" :title="confirmTitle" :body="confirmBody" :to="overlay" :busy="admin.busy || projects.busy" @cancel="confirming = null" @confirm="runConfirmed"/>
</div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref, toRef, useTemplateRef, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import HataFeedAdminBody from '@/components/hatafeed/HataFeedAdminBody.vue';
import HataFeedAdminConfirm from '@/components/hatafeed/HataFeedAdminConfirm.vue';
import HataFeedAdminExport from '@/components/hatafeed/HataFeedAdminExport.vue';
import HataFeedAdminFields from '@/components/hatafeed/HataFeedAdminFields.vue';
import HataFeedAdminList from '@/components/hatafeed/HataFeedAdminList.vue';
import HataFeedAdminProjects from '@/components/hatafeed/HataFeedAdminProjects.vue';
import HataFeedAdminSearch from '@/components/hatafeed/HataFeedAdminSearch.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { HATAFEED_ADMIN_VIEWS as VIEWS, useHataFeedAdminScreen } from '@/utility/use-hatafeed-admin-screen.js';
import { i18n } from '@/i18n.js';
const adminMCopy = i18n.ts._hata._hatafeed._issueAdminMobile;
const adminMCopyX = i18n.tsx._hata._hatafeed._issueAdminMobile;

const props = defineProps<{
	projectId: string | null;
	active: boolean;
	/** 開いたときに選んでおくイシュー（詳細の「管理画面で開く」） */
	issueId: string | null;
	overlay: HTMLElement | null;
}>();

const emit = defineEmits<{ close: []; openIssue: [id: string]; changed: []; projectsChanged: [] }>();

const { view, admin, exporter, projects, toast, newCount, confirming, confirmTitle, confirmBody, detailOpen, setView, openIssue, runConfirmed, start } = useHataFeedAdminScreen({
	projectId: toRef(props, 'projectId'), active: toRef(props, 'active'), autoSelect: ref(false),
	onChanged: () => emit('changed'), onProjectsChanged: () => emit('projectsChanged'),
	onProjectRemoved: () => projectsView.value?.closeForm(),
});
const projectsView = useTemplateRef('projectsView');
const detail = useTemplateRef('detail');

watch(() => props.issueId, id => { if (id != null) openIssue(id); });
watch(detailOpen, async shown => {
	await nextTick();
	if (shown) { detail.value?.focus({ preventScroll: true }); return; }
	if (admin.selectedId != null) detail.value?.parentElement?.querySelector<HTMLElement>(`[data-admin-issue="${CSS.escape(admin.selectedId)}"]`)?.focus({ preventScroll: true });
});

onMounted(() => { void start(props.issueId); });
</script>

<style module>
.root { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; color: var(--hl-text); font-size: 15px; line-height: 1.6; }

.head { flex: none; padding: 10px 10px 4px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; }

.headSide { display: flex; }

/* 検索が伸びると、その分だけ題名が左へ寄る（キャンバスと同じ） */
.headEnd { justify-content: flex-end; }

.title { margin: 0; font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 19px; letter-spacing: 0.02em; }

.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }

.round { flex: none; width: 44px; height: 44px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-text); cursor: pointer; }

.sub { color: var(--hl-sub); }

.views { position: relative; flex: none; box-sizing: border-box; height: 50px; margin: 4px 16px 0; padding: 4px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); }

.pill { position: absolute; top: 4px; left: 4px; width: calc((100% - 8px) / 3); height: 40px; border-radius: 999px; background: var(--hl-accent-fill, var(--hl-accent)); transition: transform 0.5s cubic-bezier(0.2, 0.75, 0.2, 1); }

.view { position: relative; z-index: 1; min-width: 0; height: 40px; padding: 0; display: flex; align-items: center; justify-content: center; gap: 5px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 14px; font-weight: 700; white-space: nowrap; cursor: pointer; transition: color 0.45s; }

.view[aria-selected='true'] { color: var(--hl-on-accent); }

@media (max-width: 380px) { .view { gap: 4px; font-size: 13px; } }

.viewIcon { animation: hfaTabIcon 0.6s cubic-bezier(0.2, 0.75, 0.2, 1) both; }

@keyframes hfaTabIcon {
	0% { opacity: 0; transform: scale(0.3) rotate(-35deg); }
	55% { opacity: 1; transform: scale(1.2) rotate(6deg); }
	100% { opacity: 1; transform: none; }
}

.badge { box-sizing: border-box; min-width: 20px; height: 20px; margin-left: 2px; padding: 0 5px; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 11px; }

.view[aria-selected='true'] > .badge { background: var(--hl-on-accent); color: var(--hl-accent); }

.detail {
	position: absolute;
	inset: 0;
	z-index: 30;
	display: flex;
	flex-direction: column;
	outline: none;
	background: var(--hl-bg-image, none), var(--hl-bg);
	transform: translateX(100%);
	visibility: hidden;
	transition: transform 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0.45s;
}

.detail[data-open='true'] { transform: translateX(0); visibility: visible; transition: transform 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0s; }

.detailHead { flex: none; box-sizing: border-box; height: 58px; padding: 8px 10px 4px; display: flex; align-items: center; gap: 4px; }

.no { flex: 1; min-width: 0; font-family: Righteous, sans-serif; font-synthesis: none; font-size: 18px; }

.scroll { flex: 1; min-height: 0; padding: 4px 16px 24px; display: flex; flex-direction: column; gap: 18px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }

.scroll::-webkit-scrollbar { display: none; }

.foot { flex: none; padding: 12px 16px max(26px, env(safe-area-inset-bottom)); display: flex; align-items: center; gap: 8px; border-top: 1px solid var(--hl-line); background: var(--hl-panel); }

.footButton { flex: none; width: 50px; height: 50px; padding: 0; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); cursor: pointer; }

.danger { color: var(--hl-accent); }

.footButton:disabled { opacity: 0.6; cursor: default; }

.save { flex: 1; height: 50px; padding: 0 18px 0 14px; display: flex; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }

.save:disabled { background: var(--hl-panel2); color: var(--hl-muted); cursor: default; }

.toast {
	position: absolute;
	left: 50%;
	bottom: 104px;
	z-index: 50;
	box-sizing: border-box;
	width: max-content;
	max-width: min(330px, calc(100% - 32px));
	padding: 10px 16px 10px 12px;
	display: flex;
	align-items: center;
	gap: 6px;
	border-radius: 999px;
	background: var(--hl-text);
	color: var(--hl-bg);
	font-size: 13px;
	font-weight: 700;
	box-shadow: 0 10px 30px rgb(0 0 0 / 30%);
	transform: translateX(-50%);
	animation: hfaToast 0.5s cubic-bezier(0.2, 0.75, 0.2, 1) both;
}

@keyframes hfaToast {
	from { opacity: 0; transform: translate(-50%, -12px) scale(0.98); }
	to { opacity: 1; transform: translate(-50%, 0); }
}

:is(.round, .view, .footButton, .save):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

:global([data-motion='false']) :is(.pill, .view, .detail) { transition: none !important; }

:global([data-motion='false']) :is(.viewIcon, .toast) { animation: none; }

@media (prefers-reduced-motion: reduce) {
	.pill, .view, .detail { transition: none !important; }

	.viewIcon, .toast { animation: none; }
}
</style>
