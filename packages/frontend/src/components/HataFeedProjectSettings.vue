<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<section :class="[$style.section, { [$style.headless]: headless }]" :aria-label="projSetCopy.projectSettings">
	<h2 v-if="!headless" :class="$style.title">{{ projSetCopy.project }}</h2>
	<p v-if="loading" role="status">{{ projSetCopy.loading }}</p>
	<p v-else-if="!available && !error">{{ projSetCopy.hatafeedIsntAvailable }}</p>
	<template v-else-if="available">
		<label v-if="projects.length" :class="$style.selector"><span>{{ projSetCopy.targetProject }}</span><select v-model="selectedId" :disabled="busy" :aria-label="projSetCopy.targetProject"><option v-for="project in projects" :key="project.id" :value="project.id">{{ project.name }}{{ project.suspended ? copy.suspendedSuffix : '' }}</option></select></label>
		<p v-else>{{ copy.noProjects }}</p>
		<!-- 旗鯖fork(2026-11-25 利用者の指示): 操作は1行の帯にまとめる（アイコンと短い名前。正式な名前は読み上げとツールチップ） -->
		<div v-if="canExport || isStaff" role="group" :aria-label="projSetCopy.projectActions" class="hf-band">
			<button v-if="canExport" type="button" :aria-label="projSetCopy.exportAria" :title="projSetCopy.exportTitle" :disabled="exportOpen || busy" @click="openExport"><i class="ti ti-download" aria-hidden="true"></i><span>{{ projSetCopy.exportLabel }}</span></button>
			<button v-if="isStaff && currentProject" type="button" :aria-label="copy.editProject" :title="copy.editProject" :disabled="busy" @click="run(editProject)"><i class="ti ti-pencil" aria-hidden="true"></i><span>{{ projSetCopy.edit }}</span></button>
			<button v-if="isStaff" type="button" :aria-label="copy.addProject" :title="copy.addProject" :disabled="busy" @click="run(createProject)"><i class="ti ti-plus" aria-hidden="true"></i><span>{{ projSetCopy.add }}</span></button>
			<template v-if="isStaff && currentProject">
				<button type="button" :aria-label="currentProject.suspended ? copy.resumeProject : copy.suspendProject" :title="currentProject.suspended ? copy.resumeProject : copy.suspendProject" :disabled="busy" @click="run(toggleSuspendProject)"><i :class="currentProject.suspended ? 'ti ti-player-play' : 'ti ti-player-pause'" aria-hidden="true"></i><span>{{ currentProject.suspended ? projSetCopy.resume : projSetCopy.suspend }}</span></button>
				<button type="button" data-danger :aria-label="copy.deleteProjectTitle" :title="copy.deleteProjectTitle" :disabled="busy" @click="run(removeProject)"><i class="ti ti-trash" aria-hidden="true"></i><span>{{ projSetCopy.delete }}</span></button>
			</template>
		</div>
	</template>
	<p v-if="error" role="alert">{{ error }}<button v-if="!available" type="button" class="hy-secondary" @click="load">{{ projSetCopy.reload }}</button></p>
</section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { HataFeedProject } from '@/utility/hatafeed-ui.js';
import { useHataGoesDialogs } from '@/utility/hatagoes-dialogs.js';
import { useHataGoesPopup } from '@/utility/hatagoes-popup.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { hataFeedNotify, hataFeedProjectId } from '@/utility/hatafeed-ui.js';
const projSetCopy = i18n.ts._hata._hatafeed._projectSettings;

const dialogs = useHataGoesDialogs();
const popup = useHataGoesPopup();

// 旗鯖fork(2026-12-20): 新しい設定画面の板では、板の名前が見出しになるので、見出しと上の仕切りを出さない
defineProps<{ headless?: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const copy = i18n.ts._hata._hatafeed._home;
const copyx = i18n.tsx._hata._hatafeed._home;
const projects = ref<HataFeedProject[]>([]);
const selectedId = ref(hataFeedProjectId.value);
const available = ref(false);
const isStaff = ref(false);
const loading = ref(true);
const busy = ref(false);
const error = ref('');
const exportOpen = ref(false);
const currentProject = computed(() => projects.value.find(project => project.id === selectedId.value));
const canExport = computed(() => available.value && currentProject.value != null && !!$i && (isStaff.value || currentProject.value.ownerId === $i.id));
const colors = [
	{ value: '', label: copy.colorDefault },
	{ value: '#3b9eff', label: copy.colorBlue },
	{ value: '#41b883', label: copy.colorGreen },
	{ value: '#e6a23c', label: copy.colorOrange },
	{ value: '#f56c6c', label: copy.colorRed },
	{ value: '#9b6cf5', label: copy.colorPurple },
	{ value: '#ff8fc3', label: copy.colorPink },
	{ value: '#36c5d1', label: copy.colorCyan },
];

async function loadProjects() {
	projects.value = await misskeyApi('hata/feedback/projects', {}) as HataFeedProject[];
	if (!currentProject.value) selectedId.value = projects.value[0]?.id ?? null;
}

async function load() {
	loading.value = true;
	error.value = '';
	try {
		const access = await misskeyApi('hata/feedback/available', {});
		available.value = access.available;
		isStaff.value = access.isStaff;
		if (access.available) await loadProjects();
	} catch {
		available.value = false;
		error.value = projSetCopy.couldNotLoadProjects;
	} finally {
		loading.value = false;
	}
}

async function run(action: () => Promise<void>) {
	if (!available.value || !isStaff.value || busy.value) return;
	busy.value = true;
	error.value = '';
	try { await action(); } catch { error.value = projSetCopy.couldNotUpdateProject; } finally { busy.value = false; }
}

async function edited() {
	await loadProjects();
	emit('changed');
	hataFeedNotify(projSetCopy.projectUpdated);
}

async function createProject() {
	const { canceled, result } = await dialogs.form(copy.addProject, {
		name: { type: 'string', label: copy.name, required: true },
		genre: { type: 'string', label: copy.genreExample },
		description: { type: 'string', label: copy.description, multiline: true },
		url: { type: 'string', label: copy.repositoryUrl },
		color: { type: 'enum', label: copy.themeColor, enum: colors, default: '' },
	});
	if (canceled) return;
	await misskeyApi('hata/feedback/projects/create', { name: result.name, genre: result.genre || null, description: result.description ?? '', url: result.url || null, color: result.color || null });
	await edited();
}

async function editProject() {
	const project = currentProject.value;
	if (!project) return;
	const { canceled, result } = await dialogs.form(copy.editProject, {
		name: { type: 'string', label: copy.name, required: true, default: project.name },
		genre: { type: 'string', label: copy.genreExample, default: project.genre ?? '' },
		description: { type: 'string', label: copy.description, multiline: true, default: project.description ?? '' },
		url: { type: 'string', label: copy.repositoryUrl, default: project.url ?? '' },
		color: { type: 'enum', label: copy.themeColor, enum: colors, default: project.color ?? '' },
	});
	if (canceled) return;
	await misskeyApi('hata/feedback/projects/update', { projectId: project.id, name: result.name, genre: result.genre || null, description: result.description ?? '', url: result.url || null, color: result.color || null });
	await edited();
}

async function removeProject() {
	const project = currentProject.value;
	if (!project) return;
	const { canceled } = await dialogs.confirm({ type: 'warning', title: copy.deleteProjectTitle, text: copyx.deleteProjectText({ name: project.name }) });
	if (canceled) return;
	await misskeyApi('hata/feedback/projects/delete', { projectId: project.id });
	await edited();
}

async function toggleSuspendProject() {
	const project = currentProject.value;
	if (!project) return;
	if (!project.suspended) {
		const { canceled } = await dialogs.confirm({ type: 'warning', title: copy.suspendProjectTitle, text: copyx.suspendProjectText({ name: project.name }) });
		if (canceled) return;
	}
	await misskeyApi('hata/feedback/projects/update', { projectId: project.id, suspended: !project.suspended });
	await edited();
}

async function openExport() {
	const project = currentProject.value;
	if (!project || !canExport.value || exportOpen.value) return;
	exportOpen.value = true;
	error.value = '';
	try {
		const { dispose } = popup((await import('@/components/HataFeedExportWindow.vue')).default, { projectId: project.id, projectName: project.name }, {
			closed: () => { exportOpen.value = false; dispose(); },
		});
	} catch {
		exportOpen.value = false;
		error.value = copy.exportOpenFailedText;
	}
}

onMounted(load);
</script>

<style module>
.section { display: grid; gap: 16px; padding-top: 20px; border-top: 1px solid var(--hy-border); }
.headless { padding-top: 0; border-top: 0; }
.title { margin: 0; font-size: 18px; }
.selector { display: grid; gap: 8px; min-width: 0; }
.selector > select { width: 100%; min-width: 0; min-height: 44px; padding: 8px 12px; box-sizing: border-box; border: 1px solid var(--hy-border); border-radius: 14px; background: var(--hy-surface); color: var(--hy-ink); font: inherit; text-align: center; }
</style>
