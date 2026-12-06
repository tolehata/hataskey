<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed のプロジェクトの管理（キャンバス HataFeedIssueAdminPC / Mobile の isProjects）。
左に一覧（新しいプロジェクト・名前・ジャンル・イシューの件数・既定・停止中）、右に設定。
スマホと狭い窓は一覧だけで、選ぶと設定が横から入る（.45 秒）。
キャンバスに無いもの：担当者を決められる人（利用者の裁定。変えられるのは管理者だけ）。「停止」は今の動きどおりの文言にした。
-->
<template>
<div :class="$style.projects" :data-phone="phone || undefined" :data-stack="stacked || undefined">
	<section :class="[$style.list, phone ? undefined : 'hfl-rise']" :aria-label="projectsCopy.projectList" :inert="stacked && editing ? true : undefined">
		<button type="button" class="hfl-press" :class="$style.create" @click="create"><HataFeedIcon name="plus" :size="17" :stroke="2.4"/>{{ projectsCopy.newProject }}</button>
		<div :class="[$style.rows, phone ? undefined : 'hfl-scroll']" :aria-busy="state.loading">
			<p v-if="state.loadError" role="alert" :class="$style.empty">{{ projectsCopy.couldNotLoadProjects }}</p>
			<button v-for="row in state.rows" :key="row.id" type="button" class="hfl-press hfl-row" :class="$style.row" :aria-current="!stacked && state.selectedId === row.id ? 'true' : undefined" :data-on="!stacked && state.selectedId === row.id" :data-project="row.id" @click="open(row.id)">
				<span :class="$style.dot" :style="dotStyle(row)" aria-hidden="true"><img v-if="row.iconUrl" :src="row.iconUrl" alt=""><b v-else>{{ hataFeedProjectInitial(row.name) }}</b></span>
				<span :class="$style.rowText"><span class="hfl-ell" :class="$style.rowName">{{ row.name || projectsCopy.untitledProject }}</span><span class="hfl-ell" :class="$style.rowMeta">{{ projectsCopyX.rowMeta({ p: row.genre || projectsCopy.noGenre, p2: row.count ?? '—' }) }}</span></span>
				<span v-if="row.isOfficial" :class="$style.official">{{ projectsCopy.default }}</span>
				<span v-if="row.suspended" :class="$style.suspended">{{ projectsCopy.suspended }}</span>
				<HataFeedIcon v-if="phone" :class="$style.chevron" name="chevronRight" :size="18" :stroke="2"/>
			</button>
		</div>
	</section>

	<section ref="form" :class="[$style.settings, stacked ? undefined : 'hfl-rise']" :style="stacked ? undefined : { animationDelay: '.05s' }" :role="stacked ? 'dialog' : undefined" :aria-label="projectsCopy.projectSettings" :data-open="stacked ? editing : undefined" :aria-hidden="stacked && !editing ? true : undefined" :inert="stacked && !editing ? true : undefined" :tabindex="stacked ? -1 : undefined" @keydown.esc.stop="closeForm">
		<div v-if="stacked" :class="$style.head"><button type="button" class="hfl-press" :class="$style.back" :aria-label="projectsCopy.backProjectList" @click="closeForm"><HataFeedIcon name="chevronLeft" :size="22" :stroke="2.2"/></button><span class="hfl-ell" :class="$style.headTitle">{{ draft?.name }}</span></div>
		<template v-if="draft">
			<div :class="[$style.form, phone ? undefined : 'hfl-scroll']">
				<div :class="[$style.wide, $style.iconRow]"><span :class="$style.icon" :style="dotStyle(draft)" aria-hidden="true"><img v-if="draft.iconUrl" :src="draft.iconUrl" alt=""><template v-else>{{ hataFeedProjectInitial(draft.name) }}</template></span><button type="button" class="hfl-press" :class="$style.pick" @click="pickIcon"><HataFeedIcon name="cloud" :size="17" :stroke="1.9"/>{{ projectsCopy.chooseIcon }}</button></div>
				<label :class="$style.block"><span :class="$style.legend">{{ projectsCopy.name }}</span><input :class="$style.field" :value="draft.name" maxlength="128" :placeholder="projectsCopy.projectName" @input="set('name', $event)"></label>
				<label :class="$style.block"><span :class="$style.legend">{{ projectsCopy.genre }}</span><input :class="$style.field" :value="draft.genre" maxlength="128" :placeholder="projectsCopy.genrePlaceholder" @input="set('genre', $event)"></label>
				<label :class="[$style.block, $style.wide]"><span :class="$style.legend">{{ projectsCopy.description }}</span><textarea rows="3" maxlength="4096" :class="$style.area" :value="draft.description" @input="set('description', $event)"></textarea></label>
				<label :class="[$style.block, $style.wide]"><span :class="$style.legend">URL</span><input type="url" :class="$style.field" :value="draft.url" maxlength="512" placeholder="https://" @input="set('url', $event)"></label>
				<div :class="[$style.block, $style.blockLoose]"><span :class="$style.legend" aria-hidden="true">{{ projectsCopy.color }}</span><div role="radiogroup" :aria-label="projectsCopy.color" :class="$style.swatches"><button v-for="color in hataFeedProjectColors(draft.color)" :key="color" type="button" role="radio" class="hfl-press" :class="$style.swatch" :style="{ background: color }" :aria-checked="draft.color === color" :aria-label="color" @click="state.setDraft({ color })"></button></div></div>
				<div :class="[$style.block, $style.blockLoose]"><span :class="$style.legend">{{ projectsCopy.whoCanAssign }}</span><HataFeedAdminSegments :modelValue="draft.assignPermission" :items="HATAFEED_ASSIGN_PERMISSIONS" :label="projectsCopy.whoCanAssign" :phone="phone" :disabled="!isAdmin" @update:modelValue="state.setDraft({ assignPermission: $event })"/><span v-if="!isAdmin" :class="$style.hint">{{ projectsCopy.adminOnly }}</span></div>
				<div :class="$style.wide"><HataFeedAdminSwitch :on="draft.suspended" :label="projectsCopy.suspendLabel" icon="pause" :phone="phone" @toggle="state.setDraft({ suspended: !draft.suspended })"/><p :class="$style.hint">{{ projectsCopy.suspendHint }}</p></div>
				<p v-if="phone && draft.isOfficial" :class="$style.hint">{{ projectsCopy.cantDeleteDefault }}</p>
			</div>
			<div :class="$style.foot">
				<button v-if="!draft.isOfficial" type="button" class="hfl-press" :class="$style.remove" :aria-label="phone ? projectsCopy.deleteProject : undefined" :disabled="state.busy" @click="emit('remove')"><HataFeedIcon name="trash" :size="phone ? 19 : 16" :stroke="2"/><template v-if="!phone">{{ projectsCopy.delete }}</template></button>
				<span v-else-if="!phone" :class="$style.hint">{{ projectsCopy.cantDeleteDefault }}</span>
				<span v-if="!phone" :class="$style.spring"></span>
				<button type="button" class="hfl-press" :class="$style.save" :disabled="!state.canSave" @click="state.save()"><HataFeedIcon name="check" :size="16" :stroke="2.4"/>{{ projectsCopy.save }}</button>
			</div>
		</template>
	</section>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedAdminProjectsState } from '@/utility/hatafeed-admin-projects.js';
import HataFeedAdminSegments from '@/components/hatafeed/HataFeedAdminSegments.vue';
import HataFeedAdminSwitch from '@/components/hatafeed/HataFeedAdminSwitch.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { HATAFEED_ASSIGN_PERMISSIONS, hataFeedProjectColors, hataFeedProjectInitial } from '@/utility/hatafeed-admin-projects.js';
import { useHataGoesPickers } from '@/utility/hatagoes-pickers.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
const projectsCopy = i18n.ts._hata._hatafeed._adminProjects;
const projectsCopyX = i18n.tsx._hata._hatafeed._adminProjects;

const props = withDefaults(defineProps<{ state: HataFeedAdminProjectsState; phone?: boolean; stack?: boolean }>(), { phone: false, stack: false });
const emit = defineEmits<{ remove: [] }>();

const { selectDriveFiles } = useHataGoesPickers();
const isAdmin = $i?.isAdmin === true;
const stacked = computed(() => props.phone || props.stack);
const draft = computed(() => props.state.draft);
const editing = ref(false);
const form = useTemplateRef('form');

function dotStyle(project: { color: string | null; iconUrl: string | null }): Record<string, string> { return project.iconUrl ? {} : { background: project.color || 'var(--hl-line2)' }; }

function open(id: string): void {
	props.state.select(id);
	editing.value = true;
}

function create(): void {
	props.state.add();
	editing.value = true;
}

function closeForm(): void { if (stacked.value) editing.value = false; }

function set(key: 'name' | 'genre' | 'description' | 'url', event: Event): void {
	props.state.setDraft({ [key]: (event.target as HTMLInputElement | HTMLTextAreaElement).value });
}

async function pickIcon(): Promise<void> {
	const [file] = await selectDriveFiles({ multiple: false }).catch(() => []);
	if (file) props.state.setDraft({ iconFileId: file.id, iconUrl: file.thumbnailUrl ?? file.url });
}

// 設定を開いたら設定へ、閉じたら一覧の元の行へフォーカスを移す
watch(() => stacked.value && editing.value, async shown => {
	await nextTick();
	if (shown) { form.value?.focus({ preventScroll: true }); return; }
	if (!stacked.value || props.state.selectedId == null) return;
	form.value?.parentElement?.querySelector<HTMLElement>(`[data-project="${CSS.escape(props.state.selectedId)}"]`)?.focus({ preventScroll: true });
});

onMounted(() => { void props.state.load(); });

defineExpose({ closeForm });
</script>

<style module>
.projects { flex: 1; min-height: 0; display: grid; grid-template-columns: 340px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); gap: 14px; }

.projects[data-stack='true'] { position: relative; display: flex; flex-direction: column; overflow: hidden; }

.list { min-height: 0; box-sizing: border-box; padding: 12px 8px 8px; display: flex; flex-direction: column; gap: 8px; border: 1px solid var(--hl-line); border-radius: 22px; background: var(--hl-panel); }

.projects[data-stack='true'] > .list { flex: 1; }

.projects[data-phone='true'] > .list { padding: 16px 16px 32px; gap: 12px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; border: 0; border-radius: 0; background: transparent; }

.create { flex: none; height: 44px; margin: 0 4px 4px; display: flex; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }

.projects[data-phone='true'] .create { height: 50px; margin: 0; font-size: 15px; }

.rows { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 2px; }

.projects[data-phone='true'] .rows { flex: none; gap: 0; overflow: hidden; border: 1px solid var(--hl-line); border-radius: 18px; background: var(--hl-panel); }

.empty { margin: 0; padding: 24px 12px; text-align: center; color: var(--hl-muted); font-size: 13px; }

.row { flex: none; width: 100%; box-sizing: border-box; padding: 10px; display: flex; align-items: center; gap: 12px; border: 1px solid transparent; border-radius: 14px; background: transparent; color: var(--hl-text); font: inherit; text-align: left; cursor: pointer; }

.row[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); }

.projects[data-phone='true'] .row { padding: 12px 14px; border: 0; border-radius: 0; }

.projects[data-phone='true'] .row + .row { border-top: 1px solid var(--hl-line); }

.dot { flex: none; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; overflow: hidden; border-radius: 12px; color: #14161c; }

.projects[data-phone='true'] .dot { width: 40px; height: 40px; }

.dot > b { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; font-size: 17px; }

.dot > img, .icon > img { width: 100%; height: 100%; object-fit: cover; }

.rowText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }

.rowName { font-size: 14px; font-weight: 700; }

.projects[data-phone='true'] .rowName { font-size: 15px; }

.rowMeta { font-size: 12px; color: var(--hl-muted); }

.official, .suspended { flex: none; padding: 1px 8px; border-radius: 999px; font-size: 11px; }

.official { background: var(--hl-panel2); color: var(--hl-sub); }

.suspended { border: 1px dashed var(--hl-line2); color: var(--hl-muted); }

.chevron { flex: none; color: var(--hl-muted); }

.settings { min-height: 0; display: flex; flex-direction: column; overflow: hidden; outline: none; border: 1px solid var(--hl-line); border-radius: 22px; background: var(--hl-panel); }

.projects[data-stack='true'] > .settings {
	position: absolute;
	inset: 0;
	z-index: 6;
	transform: translateX(104%);
	visibility: hidden;
	transition: transform 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0.45s;
}

.projects[data-stack='true'] > .settings[data-open='true'] { transform: none; visibility: visible; transition: transform 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), visibility 0s linear 0s; }

.projects[data-phone='true'] { position: static; }

.projects[data-phone='true'] > .settings { z-index: 30; border: 0; border-radius: 0; background: var(--hl-bg-image, none), var(--hl-bg); }

.head { flex: none; box-sizing: border-box; height: 58px; padding: 8px 10px 4px; display: flex; align-items: center; gap: 4px; }

.back { flex: none; width: 44px; height: 44px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: var(--hl-text); cursor: pointer; }

.headTitle { flex: 1; min-width: 0; font-size: 16px; font-weight: 700; }

.form { flex: 1; min-height: 0; padding: 20px 24px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-content: start; gap: 18px 24px; }

.projects[data-phone='true'] .form { padding: 4px 16px 24px; display: flex; flex-direction: column; gap: 16px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }

.projects[data-phone='true'] .form > * { flex: none; }

.wide { grid-column: 1 / -1; }

.iconRow { display: flex; align-items: center; gap: 16px; }

.icon { flex: none; width: 64px; height: 64px; display: flex; align-items: center; justify-content: center; overflow: hidden; border-radius: 18px; color: #14161c; font-family: Righteous, sans-serif; font-synthesis: none; font-size: 28px; }

.pick { height: 40px; padding: 0 14px 0 11px; display: flex; align-items: center; gap: 6px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; cursor: pointer; }

.projects[data-phone='true'] .pick { height: 44px; font-size: 14px; }

.block { min-width: 0; display: flex; flex-direction: column; gap: 6px; }

.blockLoose { gap: 8px; }

.legend { font-size: 12px; font-weight: 700; color: var(--hl-muted); }

.field, .area { box-sizing: border-box; width: 100%; border: 1px solid var(--hl-line2); border-radius: 12px; background: var(--hl-bg); color: var(--hl-text); font: inherit; font-size: 14px; }

.field { height: 40px; padding: 0 12px; }

.area { padding: 10px 12px; line-height: 1.7; resize: vertical; }

.projects[data-phone='true'] :is(.field, .area) { font-size: 15px; }

.projects[data-phone='true'] .field { height: 46px; }

.swatches { display: flex; flex-wrap: wrap; gap: 8px; }

.projects[data-phone='true'] .swatches { gap: 10px; }

.swatch { width: 34px; height: 34px; padding: 0; border: 0; border-radius: 999px; cursor: pointer; }

.projects[data-phone='true'] .swatch { width: 38px; height: 38px; }

.swatch[aria-checked='true'] { box-shadow: 0 0 0 2px var(--hl-panel), 0 0 0 4px var(--hl-text); }

.hint { margin: 6px 0 0; font-size: 12px; color: var(--hl-muted); }

.foot > .hint, .block > .hint { margin: 0; }

.projects[data-phone='true'] .hint { font-size: 13px; }

.foot { flex: none; padding: 12px 18px 14px; display: flex; align-items: center; gap: 8px; border-top: 1px solid var(--hl-line); }

.projects[data-phone='true'] .foot { padding: 12px 16px max(26px, env(safe-area-inset-bottom)); background: var(--hl-panel); }

.spring { flex: 1; }

.remove { height: 44px; padding: 0 14px 0 11px; display: flex; align-items: center; justify-content: center; gap: 6px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-accent); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }

.projects[data-phone='true'] .remove { flex: none; width: 50px; height: 50px; padding: 0; }

.save { height: 44px; padding: 0 18px 0 14px; display: flex; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }

.projects[data-phone='true'] .save { flex: 1; height: 50px; }

.save:disabled { background: var(--hl-panel2); color: var(--hl-muted); cursor: default; }

.remove:disabled { opacity: 0.6; cursor: default; }

:is(.create, .row, .back, .pick, .field, .area, .swatch, .remove, .save):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

.row:focus-visible { outline-offset: -2px; }

:global([data-motion='false']) .settings { transition: none !important; }

@media (prefers-reduced-motion: reduce) { .settings { transition: none !important; } }

@container (max-width: 640px) {
	.projects[data-stack='true'] .form { grid-template-columns: minmax(0, 1fr); }
}
</style>
