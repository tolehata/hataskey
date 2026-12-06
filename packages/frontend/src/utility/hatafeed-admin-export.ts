/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): HataFeed の新しいデザインの書き出し（キャンバス HataFeedIssueAdminPC / Mobile の isExport）。
// 中身は今の書き出し（HataFeedExportWindow）と同じ API・同じファイル。状態・カテゴリは、何も選ばなければ「すべて」。
// 該当の件数は、選び直すたびに数え直す（1時間に10回までの書き出しとは別の API）。最近の書き出しは、この端末にだけ残す。

import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import type { Ref } from 'vue';
import type { HataFeedCategory, HataFeedEditableStatus } from '@/utility/hatafeed.js';
import { downloadHataFeedJson, localDayEndIso, localDayStartIso, validateHataFeedExportRange } from '@/utility/hatafeed-export.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
const exportDataCopy = i18n.ts._hata._hatafeed._adminExportData;
const exportDataCopyX = i18n.tsx._hata._hatafeed._adminExportData;

export type HataFeedExportClosed = 'all' | 'open' | 'closed';
export type HataFeedExportInclude = 'description' | 'comments' | 'code' | 'resolution' | 'authors' | 'stats';

export const HATAFEED_EXPORT_CLOSED: readonly { id: HataFeedExportClosed; label: string }[] = [
	{ id: 'all', label: exportDataCopy.all },
	{ id: 'open', label: exportDataCopy.acceptingOnly },
	{ id: 'closed', label: exportDataCopy.closedOnly },
];

export const HATAFEED_EXPORT_INCLUDES: readonly { id: HataFeedExportInclude; label: string }[] = [
	{ id: 'description', label: exportDataCopy.body },
	{ id: 'comments', label: exportDataCopy.conversation },
	{ id: 'code', label: exportDataCopy.code },
	{ id: 'resolution', label: exportDataCopy.resolutionNote },
	{ id: 'authors', label: exportDataCopy.authors },
	{ id: 'stats', label: exportDataCopy.stats },
];

const COUNT_DELAY = 300;
const HISTORY_MAX = 3;

export type HataFeedExportEntry = { at: string; count: number };

function historyKey(projectId: string): string { return `hatafeed:exports:${$i?.id ?? ''}:${projectId}`; }

/** 最近の書き出し（この端末だけ）。読めない・壊れているときは空。 */
export function readHataFeedExports(projectId: string): HataFeedExportEntry[] {
	try {
		const value = JSON.parse(window.localStorage.getItem(historyKey(projectId)) ?? '[]') as unknown;
		if (!Array.isArray(value)) return [];
		return value.filter((item): item is HataFeedExportEntry => typeof item?.at === 'string' && !Number.isNaN(Date.parse(item.at)) && Number.isInteger(item.count)).slice(0, HISTORY_MAX);
	} catch {
		return [];
	}
}

function writeHataFeedExports(projectId: string, entries: readonly HataFeedExportEntry[]): void {
	try { window.localStorage.setItem(historyKey(projectId), JSON.stringify(entries)); } catch { /* 残せなくても書き出しはできている */ }
}

/** 「11/20 18:02」 */
export function formatHataFeedExportTime(at: string): string {
	const date = new Date(at);
	const two = (value: number) => String(value).padStart(2, '0');
	return `${date.getMonth() + 1}/${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

function positive(text: string): number | undefined {
	const value = Number(text.trim().replace(/^#/u, ''));
	return text.trim() !== '' && Number.isInteger(value) ? value : undefined;
}

export function useHataFeedAdminExport(options: { projectId: Readonly<Ref<string | null>>; flash: (text: string, error?: boolean) => void }) {
	const numberFrom = ref('');
	const numberTo = ref('');
	const createdFrom = ref('');
	const createdTo = ref('');
	const closedState = ref<HataFeedExportClosed>('all');
	const statuses = ref<HataFeedEditableStatus[]>([]);
	const categories = ref<HataFeedCategory[]>([]);
	const includes = ref<Record<HataFeedExportInclude, boolean>>({ description: true, comments: true, code: true, resolution: true, authors: true, stats: true });
	const count = ref<number | null>(null);
	const exporting = ref(false);
	const entries = ref<HataFeedExportEntry[]>([]);
	let generation = 0;
	let timer: number | undefined;

	const numberInvalid = computed(() => [numberFrom.value, numberTo.value].some(text => text.trim() !== '' && positive(text) == null));
	const error = computed(() => numberInvalid.value ? exportDataCopy.enterNumbersAsDigits : validateHataFeedExportRange({ numberFrom: positive(numberFrom.value) ?? null, numberTo: positive(numberTo.value) ?? null, createdFrom: createdFrom.value, createdTo: createdTo.value }));
	const canExport = computed(() => !exporting.value && error.value == null && count.value != null && count.value > 0);

	const range = computed(() => ({
		projectId: options.projectId.value,
		numberFrom: positive(numberFrom.value),
		numberTo: positive(numberTo.value),
		createdFrom: localDayStartIso(createdFrom.value),
		createdTo: localDayEndIso(createdTo.value),
		closedState: closedState.value,
		...(statuses.value.length > 0 ? { statuses: [...statuses.value] } : {}),
		...(categories.value.length > 0 ? { categories: [...categories.value] } : {}),
	}));

	async function recount(): Promise<void> {
		const request = ++generation;
		if (error.value != null || options.projectId.value == null) { count.value = null; return; }
		try {
			const result = await misskeyApi('hata/feedback/issues/export-count' as never, range.value as never) as unknown as { count: number };
			if (request === generation) count.value = result.count;
		} catch {
			if (request === generation) count.value = null;
		}
	}

	function toggle<T extends string>(values: Ref<T[]>, key: T): void { values.value = values.value.includes(key) ? values.value.filter(item => item !== key) : [...values.value, key]; }

	function toggleStatus(key: HataFeedEditableStatus): void { toggle(statuses as Ref<HataFeedEditableStatus[]>, key); }

	function toggleCategory(key: HataFeedCategory): void { toggle(categories as Ref<HataFeedCategory[]>, key); }

	function toggleInclude(key: HataFeedExportInclude): void { includes.value = { ...includes.value, [key]: !includes.value[key] }; }

	async function run(): Promise<void> {
		const projectId = options.projectId.value;
		if (!canExport.value || projectId == null) return;
		exporting.value = true;
		try {
			const data = await misskeyApi('hata/feedback/issues/export', {
				...range.value,
				includeDescription: includes.value.description,
				includeComments: includes.value.comments,
				includeCode: includes.value.code,
				includeResolution: includes.value.resolution,
				includeAuthors: includes.value.authors,
				includeStats: includes.value.stats,
			} as never) as unknown as { issueCount: number };
			const now = new Date().toISOString();
			downloadHataFeedJson(data, `hatafeed-issues-${projectId}-${now.slice(0, 10)}.json`);
			entries.value = [{ at: now, count: data.issueCount }, ...entries.value].slice(0, HISTORY_MAX);
			writeHataFeedExports(projectId, entries.value);
			options.flash(exportDataCopyX.exported({ issueCount: data.issueCount }));
		} catch (failure) {
			const limited = (failure as { code?: string } | null)?.code === 'RATE_LIMIT_EXCEEDED';
			options.flash(limited ? exportDataCopy.youveReachedHourlyExport : exportDataCopy.couldNotExport, true);
		} finally {
			exporting.value = false;
		}
	}

	watch(options.projectId, projectId => { entries.value = projectId == null ? [] : readHataFeedExports(projectId); }, { immediate: true });
	watch(range, () => {
		window.clearTimeout(timer);
		timer = window.setTimeout(() => { void recount(); }, COUNT_DELAY);
	}, { deep: true });
	onBeforeUnmount(() => window.clearTimeout(timer));

	return reactive({
		numberFrom, numberTo, createdFrom, createdTo, closedState, statuses, categories, includes, count, exporting, entries, error, canExport,
		recount, toggleStatus, toggleCategory, toggleInclude, run,
	});
}

export type HataFeedAdminExportState = ReturnType<typeof useHataFeedAdminExport>;
