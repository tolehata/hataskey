/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): HataFeed の新しいデザインのプロジェクトの管理（キャンバス HataFeedIssueAdminPC / Mobile の isProjects）。
// 「停止」は今の動き（作成者とモデレーター以外には見せない）のまま。担当者を決められる人はプロジェクトごとに選べる（変えられるのは管理者だけ）。

import { computed, reactive, ref } from 'vue';
import type { HataFeedProject } from '@/utility/hatafeed-ui.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
const projDataCopy = i18n.ts._hata._hatafeed._adminProjectsData;
const projDataCopyX = i18n.tsx._hata._hatafeed._adminProjectsData;

/** 色の見本（キャンバスの HF_SWATCH）。 */
export const HATAFEED_SWATCHES = ['#F28C9E', '#E0A06B', '#D9C26B', '#8FD19E', '#79B8C4', '#8AB4F8', '#C98FB8', '#C9A15A'] as const;

export type HataFeedAssignPermission = 'admin' | 'moderator';

export const HATAFEED_ASSIGN_PERMISSIONS: readonly { id: HataFeedAssignPermission; label: string }[] = [
	{ id: 'admin', label: projDataCopy.adminsOnly },
	{ id: 'moderator', label: projDataCopy.moderators },
];

export type HataFeedAdminProject = HataFeedProject & { iconUrl?: string | null; assignPermission?: HataFeedAssignPermission };
export type HataFeedProjectDraft = {
	id: string;
	/** まだ作っていない（保存で作る） */
	isNew: boolean;
	isOfficial: boolean;
	name: string;
	genre: string;
	description: string;
	url: string;
	color: string | null;
	suspended: boolean;
	assignPermission: HataFeedAssignPermission;
	iconUrl: string | null;
	/** 選び直したときだけ入る */
	iconFileId: string | null;
};

const EDITABLE = ['name', 'genre', 'description', 'url', 'color', 'suspended', 'assignPermission', 'iconFileId'] as const;

export function hataFeedProjectDraft(project: HataFeedAdminProject): HataFeedProjectDraft {
	return {
		id: project.id, isNew: false, isOfficial: project.isOfficial, name: project.name, genre: project.genre ?? '', description: project.description, url: project.url ?? '',
		color: project.color, suspended: project.suspended, assignPermission: project.assignPermission ?? 'admin', iconUrl: project.iconUrl ?? null, iconFileId: null,
	};
}

/** 変えたところだけ。空にした項目は null で送る（API の約束）。 */
export function hataFeedProjectPatch(draft: HataFeedProjectDraft, saved: HataFeedProjectDraft): Record<string, unknown> {
	const patch: Record<string, unknown> = {};
	for (const key of EDITABLE) {
		if (draft[key] === saved[key]) continue;
		patch[key] = key === 'genre' || key === 'url' ? draft[key].trim() || null : key === 'name' ? draft.name.trim() : draft[key];
	}
	return patch;
}

/** 見本に無い色のプロジェクトでは、その色も選べるように並べる。 */
export function hataFeedProjectColors(color: string | null): string[] {
	const known: readonly string[] = HATAFEED_SWATCHES;
	return color != null && color !== '' && !known.some(item => item.toLowerCase() === color.toLowerCase()) ? [...HATAFEED_SWATCHES, color] : [...HATAFEED_SWATCHES];
}

/** 名前の最初の1文字（絵文字や結合文字も1文字として数える）。 */
export function hataFeedProjectInitial(name: string): string { return [...name.trim()][0] ?? '？'; }

export function useHataFeedAdminProjects(options: { flash: (text: string, error?: boolean) => void; onChanged: () => void }) {
	const projects = ref<HataFeedAdminProject[]>([]);
	const counts = ref<Record<string, number>>({});
	const drafts = ref<Record<string, HataFeedProjectDraft>>({});
	const added = ref<HataFeedProjectDraft | null>(null);
	const selectedId = ref<string | null>(null);
	const loading = ref(false);
	const loadError = ref(false);
	const busy = ref(false);
	let sequence = 0;
	let generation = 0;

	const saved = computed<HataFeedProjectDraft | null>(() => {
		const project = projects.value.find(item => item.id === selectedId.value);
		return project ? hataFeedProjectDraft(project) : null;
	});
	const draft = computed<HataFeedProjectDraft | null>(() => added.value?.id === selectedId.value ? added.value : saved.value ? drafts.value[saved.value.id] ?? saved.value : null);
	const patch = computed(() => draft.value && saved.value ? hataFeedProjectPatch(draft.value, saved.value) : {});
	const dirty = computed(() => draft.value?.isNew === true || Object.keys(patch.value).length > 0);
	const canSave = computed(() => !busy.value && dirty.value && draft.value != null && draft.value.name.trim() !== '');
	/** 一覧。保存した名前で並べ、作りかけは最後に足す */
	const rows = computed<{ id: string; name: string; genre: string; color: string | null; iconUrl: string | null; isOfficial: boolean; suspended: boolean; count: number | null }[]>(() => [
		...projects.value.map(project => ({ id: project.id, name: project.name, genre: project.genre ?? '', color: project.color, iconUrl: project.iconUrl ?? null, isOfficial: project.isOfficial, suspended: project.suspended, count: counts.value[project.id] ?? null })),
		...(added.value ? [{ id: added.value.id, name: added.value.name, genre: added.value.genre, color: added.value.color, iconUrl: added.value.iconUrl, isOfficial: false, suspended: added.value.suspended, count: 0 }] : []),
	]);

	async function load(preferred: string | null = null): Promise<void> {
		const request = ++generation;
		loading.value = true;
		loadError.value = false;
		try {
			const list = await misskeyApi('hata/feedback/projects', { limit: 100 }) as unknown as HataFeedAdminProject[];
			if (request !== generation) return;
			projects.value = list;
			if (preferred != null && list.some(project => project.id === preferred)) selectedId.value = preferred;
			else if (!rows.value.some(row => row.id === selectedId.value)) selectedId.value = list[0]?.id ?? null;
			await Promise.all(list.map(async project => {
				const result = await (misskeyApi('hata/feedback/issues/status-counts', { projectId: project.id, includeClosed: true }) as unknown as Promise<{ total: number }>).catch(() => null);
				if (request === generation && result) counts.value = { ...counts.value, [project.id]: result.total };
			}));
		} catch {
			if (request === generation) loadError.value = true;
		} finally {
			if (request === generation) loading.value = false;
		}
	}

	function select(id: string): void { selectedId.value = id; }

	function setDraft(values: Partial<HataFeedProjectDraft>): void {
		const current = draft.value;
		if (!current) return;
		if (current.isNew) added.value = { ...current, ...values };
		else drafts.value = { ...drafts.value, [current.id]: { ...current, ...values } };
	}

	function add(): void {
		added.value ??= {
			id: `new:${++sequence}`, isNew: true, isOfficial: false, name: '', genre: '', description: '', url: '',
			color: HATAFEED_SWATCHES[projects.value.length % HATAFEED_SWATCHES.length], suspended: false, assignPermission: 'admin', iconUrl: null, iconFileId: null,
		};
		selectedId.value = added.value.id;
	}

	function dropDraft(id: string): void {
		const { [id]: _removed, ...rest } = drafts.value;
		drafts.value = rest;
	}

	async function save(): Promise<void> {
		const current = draft.value;
		if (!current || !canSave.value) return;
		busy.value = true;
		try {
			let id = current.id;
			if (current.isNew) {
				const created = await misskeyApi('hata/feedback/projects/create', { name: current.name.trim(), genre: current.genre.trim() || null, description: current.description, url: current.url.trim() || null, color: current.color, iconFileId: current.iconFileId } as never) as unknown as HataFeedAdminProject;
				id = created.id;
				added.value = null;
				// 作る API は停止と担当の設定を受け取らないので、選んでいるときだけ続けて変える
				const rest = { ...(current.suspended ? { suspended: true } : {}), ...(current.assignPermission !== 'admin' ? { assignPermission: current.assignPermission } : {}) };
				if (Object.keys(rest).length > 0) await misskeyApi('hata/feedback/projects/update', { projectId: id, ...rest } as never);
			} else {
				await misskeyApi('hata/feedback/projects/update', { projectId: id, ...patch.value } as never);
				dropDraft(id);
			}
			options.flash(projDataCopyX.saved({ p: current.name.trim() }));
			selectedId.value = id;
			options.onChanged();
			await load(id);
		} catch {
			options.flash(projDataCopy.couldNotSaveProject, true);
			await load();
		} finally {
			busy.value = false;
		}
	}

	async function remove(): Promise<boolean> {
		const current = draft.value;
		if (!current || busy.value || current.isOfficial) return false;
		if (current.isNew) {
			added.value = null;
			selectedId.value = projects.value[0]?.id ?? null;
			return true;
		}
		busy.value = true;
		try {
			await misskeyApi('hata/feedback/projects/delete', { projectId: current.id });
			dropDraft(current.id);
			projects.value = projects.value.filter(project => project.id !== current.id);
			selectedId.value = projects.value[0]?.id ?? null;
			options.flash(projDataCopyX.deleted({ name: current.name }));
			options.onChanged();
			return true;
		} catch {
			options.flash(projDataCopy.couldNotDeleteProject, true);
			return false;
		} finally {
			busy.value = false;
		}
	}

	return reactive({ rows, counts, selectedId, draft, dirty, canSave, loading, loadError, busy, load, select, setDraft, add, save, remove });
}

export type HataFeedAdminProjectsState = ReturnType<typeof useHataFeedAdminProjects>;
