<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインの「イシューの管理」（キャンバス HataFeedIssueAdminPC）。モデレーターだけ。
上に 題名・3つの画面（イシュー／書き出し／プロジェクト）・お知らせ・イシューの画面へ。
イシューは3列：一覧 350px ｜ 本文と最近のコメント ｜ 管理 390px。
狭い窓（compact。デッキ UI。モックは無い）は一覧だけを出し、選ぶと窓の中で 本文｜管理 に入れ替わる（← で一覧へ）。
-->
<template>
<div class="hatafeed-look-scope" :class="$style.admin" :data-compact="compact || undefined">
	<div :class="$style.top">
		<h1 :class="$style.title"><HataFeedIcon :class="$style.titleIcon" name="adjust" :size="20" :stroke="2"/>{{ adminCopy.manageIssues }}</h1>
		<div role="tablist" :aria-label="adminCopy.adminScreens" :class="$style.views">
			<button v-for="item in VIEWS" :key="item.id" type="button" role="tab" class="hfl-press" :class="$style.view" :aria-selected="view === item.id" :aria-label="item.id === 'queue' && newCount ? adminCopyX.tabNew({ label: item.label, newCount }) : item.label" :title="item.label" @click="setView(item.id)"><HataFeedIcon :name="item.icon" :size="18" :stroke="2"/><HataTabLabel :on="view === item.id" :gap="6">{{ item.label }}</HataTabLabel><span v-if="item.id === 'queue' && newCount" :class="$style.badge" aria-hidden="true">{{ newCount }}</span></button>
		</div>
		<span :class="$style.spring"></span>
		<span v-if="toast" role="status" class="hfl-drop" :class="$style.toast"><HataFeedIcon :name="toast.error ? 'alertTriangle' : 'check'" :size="16" :stroke="2.4"/>{{ toast.text }}</span>
		<button type="button" class="hfl-press" :class="$style.leave" @click="emit('close')"><HataFeedIcon name="issue" :size="16" :stroke="2"/>{{ adminCopy.issueScreen }}</button>
	</div>

	<div v-if="view === 'queue'" :class="$style.queue">
		<HataFeedAdminList :class="$style.list" :admin="admin" :inert="compact && detailOpen ? true : undefined" @open="openRow"/>
		<div ref="detail" :class="$style.detail" :data-open="compact ? detailOpen : undefined" :role="compact ? 'dialog' : undefined" :aria-label="compact ? adminCopy.manageIssues : undefined" :aria-hidden="compact && !detailOpen ? true : undefined" :inert="compact && !detailOpen ? true : undefined" :tabindex="compact ? -1 : undefined" @keydown.esc="closeDetail">
			<section class="hfl-rise" :class="$style.card" :style="{ animationDelay: '.05s' }" :aria-label="adminCopy.issueBody">
				<button v-if="compact" type="button" class="hfl-press" :class="$style.back" :aria-label="adminCopy.backList" :title="adminCopy.backList" @click="closeDetail"><HataFeedIcon name="chevronLeft" :size="20" :stroke="2.2"/></button>
				<HataFeedAdminBody :admin="admin" @openIssue="emit('openIssue', $event)"/>
			</section>
			<section class="hfl-rise" :class="$style.card" :style="{ animationDelay: '.1s' }" :aria-label="admin.issue ? adminCopyX.manageNumber({ number: admin.issue.number }) : adminCopy.manage">
				<template v-if="admin.issue && admin.draft">
					<div class="hfl-scroll" :class="$style.fields"><HataFeedAdminFields :admin="admin"/></div>
					<div :class="$style.foot">
						<button type="button" class="hfl-press" :class="$style.close" :disabled="!admin.canManage || admin.busy" @click="admin.toggleClose()"><HataFeedIcon :name="admin.issue.closed ? 'unlock' : 'lock'" :size="16" :stroke="2"/>{{ admin.issue.closed ? adminCopy.reopen : adminCopy.closeIssue }}</button>
						<button type="button" class="hfl-press" :class="$style.remove" :aria-label="adminCopy.deleteIssue" :title="adminCopy.delete" :disabled="admin.busy" @click="confirming = 'issue'"><HataFeedIcon name="trash" :size="17" :stroke="2"/></button>
						<span :class="$style.spring"></span>
						<button v-if="admin.dirty" type="button" class="hfl-press" :class="$style.revert" :aria-label="adminCopy.undoChanges" :title="adminCopy.undo" @click="admin.revert()"><HataFeedIcon name="undo" :size="17" :stroke="2"/></button>
						<button type="button" class="hfl-press" :class="$style.save" :disabled="!admin.dirty || !admin.canManage || admin.busy" @click="admin.save()"><HataFeedIcon name="check" :size="16" :stroke="2.4"/>{{ adminCopy.saveChanges }}</button>
					</div>
				</template>
			</section>
		</div>
	</div>
	<HataFeedAdminExport v-else-if="view === 'export'" :state="exporter" :stack="compact"/>
	<HataFeedAdminProjects v-else ref="projectsView" :state="projects" :stack="compact" @remove="confirming = 'project'"/>

	<HataFeedAdminConfirm :open="confirming != null" :title="confirmTitle" :body="confirmBody" :to="overlay" :busy="admin.busy || projects.busy" @cancel="confirming = null" @confirm="runConfirmed"/>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, toRef, useTemplateRef, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import HataFeedAdminBody from '@/components/hatafeed/HataFeedAdminBody.vue';
import HataFeedAdminConfirm from '@/components/hatafeed/HataFeedAdminConfirm.vue';
import HataFeedAdminExport from '@/components/hatafeed/HataFeedAdminExport.vue';
import HataFeedAdminFields from '@/components/hatafeed/HataFeedAdminFields.vue';
import HataFeedAdminList from '@/components/hatafeed/HataFeedAdminList.vue';
import HataFeedAdminProjects from '@/components/hatafeed/HataFeedAdminProjects.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import { HATAFEED_ADMIN_VIEWS as VIEWS, useHataFeedAdminScreen } from '@/utility/use-hatafeed-admin-screen.js';
import { i18n } from '@/i18n.js';
const adminCopy = i18n.ts._hata._hatafeed._issueAdmin;
const adminCopyX = i18n.tsx._hata._hatafeed._issueAdmin;

const props = withDefaults(defineProps<{
	projectId: string | null;
	active: boolean;
	/** 開いたときに選んでおくイシュー（詳細の「管理画面で開く」） */
	issueId: string | null;
	/** 狭い窓。一覧か 本文｜管理 のどちらか一方だけを出す */
	compact?: boolean;
	/** 削除の確認を差し込む先（シェルの重ねる面） */
	overlay: HTMLElement | null;
}>(), { compact: false });

const emit = defineEmits<{ close: []; openIssue: [id: string]; changed: []; projectsChanged: [] }>();

const { view, admin, exporter, projects, toast, newCount, confirming, confirmTitle, confirmBody, detailOpen, setView, openIssue, runConfirmed, start } = useHataFeedAdminScreen({
	projectId: toRef(props, 'projectId'), active: toRef(props, 'active'), autoSelect: computed(() => !props.compact),
	onChanged: () => emit('changed'), onProjectsChanged: () => emit('projectsChanged'),
	onProjectRemoved: () => projectsView.value?.closeForm(),
});
const projectsView = useTemplateRef('projectsView');
const detail = useTemplateRef('detail');

function openRow(id: string): void { openIssue(id); }

function closeDetail(event?: Event): void {
	if (!props.compact || !detailOpen.value) return;
	event?.stopPropagation();
	detailOpen.value = false;
}

watch(() => props.issueId, id => { if (id != null) openIssue(id); });
watch(() => props.compact && detailOpen.value, async shown => {
	await nextTick();
	if (shown) { detail.value?.focus({ preventScroll: true }); return; }
	if (!props.compact || admin.selectedId == null) return;
	detail.value?.parentElement?.querySelector<HTMLElement>(`[data-admin-issue="${CSS.escape(admin.selectedId)}"]`)?.focus({ preventScroll: true });
});

onMounted(() => { void start(props.issueId); });

defineExpose({ reload: () => admin.reload() });
</script>

<style module>
.admin { position: relative; flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 12px; color: var(--hl-text); }

.top { flex: none; display: flex; align-items: center; gap: 10px; }

.title { flex: none; margin: 0 6px 0 4px; display: flex; align-items: center; gap: 8px; font-size: 18px; font-weight: 700; }

.titleIcon { color: var(--hl-accent); }

.views { flex: none; display: flex; gap: 2px; padding: 4px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); }

.view {
	flex: none;
	box-sizing: border-box;
	height: 38px;
	min-width: 38px;
	padding: 0 10px;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	font: inherit;
	font-size: 13px;
	font-weight: 700;
	cursor: pointer;
	transition: background-color 0.4s cubic-bezier(0.2, 0.75, 0.2, 1), color 0.4s, padding 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1);
}

.view[aria-selected='true'] { padding: 0 13px 0 10px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.badge {
	box-sizing: border-box;
	min-width: 20px;
	height: 20px;
	margin-left: 6px;
	padding: 0 5px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border-radius: 999px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-family: Righteous, sans-serif;
	font-synthesis: none;
	font-weight: 400;
	font-size: 11px;
}

.view[aria-selected='true'] > .badge { background: var(--hl-on-accent); color: var(--hl-accent); }

.spring { flex: 1; }

.toast {
	min-width: 0;
	height: 38px;
	padding: 0 16px 0 12px;
	display: flex;
	align-items: center;
	gap: 6px;
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	font-size: 13px;
	font-weight: 700;
}

/* 狭い窓では見出しの段に入りきらないので、下の真ん中に浮かべる */
.admin[data-compact='true'] .toast { position: absolute; left: 50%; bottom: 16px; z-index: 20; width: max-content; max-width: calc(100% - 32px); height: auto; min-height: 38px; transform: translateX(-50%); animation: none; background: var(--hl-text); color: var(--hl-bg); box-shadow: 0 10px 30px rgb(0 0 0 / 30%); }

.leave { flex: none; height: 40px; padding: 0 16px 0 12px; display: flex; align-items: center; gap: 6px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; cursor: pointer; }

.queue { flex: 1; min-height: 0; display: grid; grid-template-columns: 350px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); gap: 14px; }

.detail { min-width: 0; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 390px; grid-template-rows: minmax(0, 1fr); gap: 14px; }

.card { position: relative; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--hl-line); border-radius: 22px; background: var(--hl-panel); }

.fields { flex: 1; min-height: 0; padding: 16px 18px; }

.foot { flex: none; padding: 12px 16px 14px; display: flex; align-items: center; gap: 8px; border-top: 1px solid var(--hl-line); }

.close, .save { height: 44px; display: flex; align-items: center; justify-content: center; gap: 6px; border-radius: 999px; font: inherit; font-weight: 700; white-space: nowrap; cursor: pointer; }

.close { padding: 0 14px 0 11px; border: 1px solid var(--hl-line2); background: transparent; color: var(--hl-text); font-size: 13px; }

.save { padding: 0 18px 0 14px; border: 0; background: var(--hl-accent); color: var(--hl-on-accent); font-size: 14px; }

.save:disabled { background: var(--hl-panel2); color: var(--hl-muted); cursor: default; }

.remove, .revert { flex: none; width: 44px; height: 44px; padding: 0; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: transparent; cursor: pointer; }

.remove { border: 1px solid var(--hl-line2); color: var(--hl-accent); }

.revert { border: 0; color: var(--hl-sub); }

:is(.close, .remove):disabled { opacity: 0.6; cursor: default; }

.back { flex: none; align-self: flex-start; width: 36px; height: 36px; margin: 10px 0 -8px 12px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-text); cursor: pointer; }

/* 狭い窓：一覧の上に重ね、右から少し滑り込む（イシューのタブと同じ動き） */
.admin[data-compact='true'] > .queue { position: relative; display: flex; flex-direction: column; }

.admin[data-compact='true'] .list { flex: 1; }

.admin[data-compact='true'] .detail {
	position: absolute;
	inset: 0;
	z-index: 6;
	grid-template-columns: minmax(0, 1fr) 340px;
	gap: 10px;
	opacity: 0;
	transform: translateX(28px);
	visibility: hidden;
	outline: none;
	background: var(--hl-bg);
	transition: opacity 0.3s ease, transform 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0.45s;
}

.admin[data-compact='true'] .detail[data-open='true'] { opacity: 1; transform: none; visibility: visible; transition: opacity 0.3s ease, transform 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0s; }

.admin[data-compact='true'] .card { animation: none; }

.admin[data-compact='true'] .foot { padding: 10px 12px 12px; gap: 6px; }

@container (max-width: 680px) {
	.admin[data-compact='true'] .detail { display: flex; flex-direction: column; overflow-y: auto; scrollbar-width: thin; }

	.admin[data-compact='true'] .card { flex: none; }

	.leave { padding: 0 12px; }
}

:is(.view, .leave, .close, .save, .remove, .revert, .back):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

:global([data-motion='false']) :is(.view, .detail) { transition: none !important; }

@media (prefers-reduced-motion: reduce) { .view, .detail { transition: none !important; } }
</style>
