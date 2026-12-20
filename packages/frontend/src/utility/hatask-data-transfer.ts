/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hatask の書き出しと読み込み（予定と ToDo・記録）。Hatask の設定（pages/HataskSettings.vue）と新しい設定画面の板（HataskDataPanel.vue）が同じ関数を使う。
// 押せるかどうか（作業中）は画面の側で持ち、ここは 1 回分の処理をして、画面に出す一言を返す。

import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { createHataskPlannerApiStoragePort } from '@/utility/hatask-planner-api.js';
import { createHataskPlannerIntegrity, HATASK_PLANNER_SCOPE, migrateHataskPlannerStorage, normalizeHataskPlannerData, stablePlannerJson, verifyHataskPlannerIntegrity } from '@/utility/hatask-planner-storage.js';
import type { HataskPlannerCollectionKey, HataskPlannerEvent, HataskPlannerRawData, HataskPlannerTemplate } from '@/utility/hatask-planner-storage.js';
import { normalizeHataskPlannerTemplates } from '@/utility/hatask-planner-templates.js';
import { acquireHataskRecordOperation, downloadHataskRecords, exportHataskRecords, finishHataskRecordImport, importHataskRecords, markHataskRecordViewsUnsafe, parseHataskRecordsFile, refreshHataskRecordViews, waitForHataskRecordWrites, HATASK_RECORD_MAX_BYTES } from '@/utility/hatask-record-transfer.js';
import { markHataskExported } from '@/utility/hatask-export-reminder.js';

/** 読み込む前の確かめ。続けるなら true */
export type HataskTransferConfirm = (text: string) => Promise<boolean>;

const plannerCopy = i18n.ts._hata._hatask._planner;
const plannerTx = i18n.tsx._hata._hatask._planner;
const recordCopy = i18n.ts._hata._hatask._records;
const recordTx = i18n.tsx._hata._hatask._records;

/** 書き出した日を残す（Hatask のホームの、書き出しのお知らせが使う）。失敗しても書き出しは済んでいる */
function noteHataskExported(): void {
	void markHataskExported(misskeyApi).catch(error => { console.warn('Hatask export date was not saved:', error); });
}

// #region 記録（きもち・ごはん・花）
/** 記録を書き出す */
export async function exportHataskRecordData(): Promise<string> {
	const token = acquireHataskRecordOperation();
	if (token == null) return recordCopy.operationBusy;
	try {
		await waitForHataskRecordWrites(token);
		downloadHataskRecords(await exportHataskRecords());
		noteHataskExported();
		return recordCopy.exported;
	} catch (error) {
		console.error('Hatask records export failed:', error);
		return recordCopy.exportFailed;
	} finally {
		finishHataskRecordImport(token);
	}
}

/** 記録を読み込む。確かめでやめたら null */
export async function importHataskRecordData(file: File, confirm: HataskTransferConfirm): Promise<string | null> {
	let saved = false;
	let sent = false;
	let token: symbol | null = null;
	try {
		if (file.size > HATASK_RECORD_MAX_BYTES) throw new TypeError('File too large');
		const transfer = parseHataskRecordsFile(await file.text());
		const counts = transfer.data;
		if (!await confirm(recordTx.mergeWarning({ moods: String(counts.moods.length), meals: String(counts.meals.length), flowers: String(counts.flowers.length) }))) return null;
		token = acquireHataskRecordOperation();
		if (token == null) return recordCopy.operationBusy;
		await waitForHataskRecordWrites(token);
		markHataskRecordViewsUnsafe(token);
		sent = true;
		const result = await importHataskRecords(transfer);
		saved = true;
		await refreshHataskRecordViews(token);
		const total = Object.values(result.added).reduce((sum, count) => sum + count, 0);
		const duplicates = Object.values(result.duplicates).reduce((sum, count) => sum + count, 0);
		const conflicts = Object.values(result.conflicts).reduce((sum, count) => sum + count, 0);
		return recordTx.imported({ added: String(total), duplicates: String(duplicates), conflicts: String(conflicts) });
	} catch (error) {
		console.error('Hatask records import failed:', error);
		return saved ? recordCopy.refreshFailed : sent ? recordCopy.unknownState : recordCopy.importFailed;
	} finally {
		if (token != null) finishHataskRecordImport(token);
	}
}
// #endregion

// #region 予定と ToDo
type PlannerCollectionSnapshot = { exists: boolean; updatedAt: string | null; revision: string | null; value: unknown; hash?: string; backupCount?: number; latestBackupAt?: string | null };
type PlannerApiSnapshot = {
	version: number;
	collections: Record<HataskPlannerCollectionKey, PlannerCollectionSnapshot> & { templates?: PlannerCollectionSnapshot };
};

function plannerCollectionEntries(snapshot: PlannerApiSnapshot): Array<[string, PlannerCollectionSnapshot]> {
	return Object.entries(snapshot.collections).filter((entry): entry is [string, PlannerCollectionSnapshot] => entry[1] != null);
}

const plannerStoragePort = createHataskPlannerApiStoragePort((endpoint, params) => misskeyApi(endpoint as never, params as never));

async function loadPlannerSnapshot(): Promise<PlannerApiSnapshot> {
	return await misskeyApi('hatask/planner/get' as never, {} as never) as PlannerApiSnapshot;
}

/** サーバーが残した、いちばん新しい控えの日時（表示の言語の書き方）。無いか読めなければ空 */
export async function readHataskPlannerLastBackup(): Promise<string> {
	const snapshot = await loadPlannerSnapshot().catch(() => null);
	if (snapshot == null) return '';
	const dates = plannerCollectionEntries(snapshot).map(([, collection]) => collection.latestBackupAt).filter((date): date is string => typeof date === 'string').sort();
	return dates.length ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(dates[dates.length - 1])) : '';
}

async function preparePlannerImportStorage(): Promise<PlannerApiSnapshot> {
	// 取り込みより先に必ず既存3コレクションを再読込し、移行前原本のshadow作成と
	// 正規化後の完全性検証を完了させる。blocked/failed時は一切取り込まない。
	await plannerStoragePort.refresh();
	const migration = await migrateHataskPlannerStorage(plannerStoragePort, { scope: HATASK_PLANNER_SCOPE });
	if (migration.status !== 'noop' && migration.status !== 'migrated') {
		const detail = migration.issues[0]?.detail ?? migration.stage ?? 'planner migration failed';
		throw new Error(detail);
	}
	return await plannerStoragePort.refresh() as PlannerApiSnapshot;
}

function plannerRawData(snapshot: PlannerApiSnapshot): HataskPlannerRawData {
	return { todos: snapshot.collections.todos.value, folders: snapshot.collections.folders.value, events: snapshot.collections.events.value };
}

function downloadJson(filename: string, value: unknown): void {
	const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
	const url = URL.createObjectURL(blob);
	const link = window.document.createElement('a');
	link.href = url; link.download = filename; link.click();
	window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** 予定と ToDo を書き出す */
export async function exportHataskPlannerData(): Promise<string> {
	try {
		const snapshot = await loadPlannerSnapshot();
		const raw = plannerRawData(snapshot);
		const normalized = normalizeHataskPlannerData(raw);
		const normalizedTemplates = normalizeHataskPlannerTemplates(snapshot.collections.templates?.value ?? []);
		if (normalizedTemplates.invalidCount > 0) throw new TypeError('Invalid Hatask planner templates');
		const exportedAt = new Date();
		downloadJson(`hatask-planner-${exportedAt.toISOString().slice(0, 10)}.json`, {
			format: 'hatask-planner-export', version: 1, exportedAt: exportedAt.toISOString(),
			data: { ...raw, templates: normalizedTemplates.templates },
			integrity: normalized.issues.length === 0 ? createHataskPlannerIntegrity(normalized.data) : null,
			issues: normalized.issues,
			server: { version: snapshot.version, collections: Object.fromEntries(plannerCollectionEntries(snapshot).map(([key, value]) => [key, { updatedAt: value.updatedAt, hash: value.hash, backupCount: value.backupCount, latestBackupAt: value.latestBackupAt }])) },
		});
		noteHataskExported();
		return plannerCopy.dataExported;
	} catch (error) {
		console.error('Hatask planner export failed:', error);
		return plannerCopy.dataExportFailed;
	}
}

function mergePlannerCollection<T extends { id: string }>(current: T[], incoming: T[]): { value: T[]; added: number; collisions: number } {
	const currentById = new Map(current.map(item => [item.id, item]));
	const value = [...current]; let added = 0; let collisions = 0;
	for (const item of incoming) {
		const existing = currentById.get(item.id);
		if (existing) { if (stablePlannerJson(existing) !== stablePlannerJson(item)) collisions++; continue; }
		value.push(item); currentById.set(item.id, item); added++;
	}
	return { value, added, collisions };
}

/** 予定と ToDo を読み込む。今あるものは上書きせず、足すだけ。確かめでやめたら null */
export async function importHataskPlannerData(file: File, confirm: HataskTransferConfirm): Promise<string | null> {
	try {
		const parsed = JSON.parse(await file.text()) as { data?: unknown };
		const source = (parsed && typeof parsed === 'object' && parsed.data != null ? parsed.data : parsed) as HataskPlannerRawData & { templates?: unknown };
		const incoming = normalizeHataskPlannerData(source);
		if (incoming.issues.length) throw new TypeError(incoming.issues[0].message);
		const incomingTemplates = normalizeHataskPlannerTemplates(source.templates ?? []); if (incomingTemplates.invalidCount > 0) throw new TypeError('Invalid Hatask planner templates');
		if (!await confirm(plannerCopy.mergeOnlyWarning)) return null;

		const before = await preparePlannerImportStorage();
		const current = normalizeHataskPlannerData(plannerRawData(before));
		if (current.issues.length) throw new TypeError(current.issues[0].message);
		const currentTemplates = normalizeHataskPlannerTemplates(before.collections.templates?.value ?? []); if (currentTemplates.invalidCount > 0) throw new TypeError('Invalid stored Hatask planner templates');
		// インポートした公開予定のserverEventIdは所有確認前に操作へ使わない。原値は別名で保持する。
		const safeIncomingEvents: HataskPlannerEvent[] = incoming.data.events.map((eventItem): HataskPlannerEvent => {
			if (eventItem.visibility !== 'public' && !eventItem.publicSyncState) return eventItem;
			const item = {
				...eventItem,
				...(eventItem.serverEventId ? { importedServerEventId: eventItem.serverEventId } : {}),
				...(eventItem.publicSyncState ? { importedPublicSyncState: eventItem.publicSyncState } : {}),
				publicSyncState: 'unlinked' as const,
			};
			delete item.serverEventId; delete item.serverEventRevision; delete item.pendingVisibility;
			return item;
		});
		const merges = {
			todos: mergePlannerCollection(current.data.todos, incoming.data.todos),
			folders: mergePlannerCollection(current.data.folders, incoming.data.folders),
			events: mergePlannerCollection(current.data.events, safeIncomingEvents),
			templates: mergePlannerCollection<HataskPlannerTemplate>(currentTemplates.templates, incomingTemplates.templates),
		};
		let added = 0; let collisions = 0;
		const changes = (['todos', 'folders', 'events', 'templates'] as const).flatMap(key => {
			added += merges[key].added; collisions += merges[key].collisions;
			const expectedRevision = key === 'templates'
				? before.collections.templates?.revision ?? null
				: before.collections[key].revision;
			return merges[key].added === 0 ? [] : [{ collection: key, expectedRevision, value: merges[key].value }];
		});
		if (added === 0) return plannerCopy.dataNoChanges;
		// 全revisionの照合後に1 transactionで反映し、途中適用を作らない。
		await misskeyApi('hatask/planner/commit-batch' as never, { changes } as never);
		const after = await loadPlannerSnapshot();
		const expectedData = { todos: merges.todos.value, folders: merges.folders.value, events: merges.events.value };
		const verification = verifyHataskPlannerIntegrity(createHataskPlannerIntegrity(expectedData), plannerRawData(after));
		if (!verification.ok) throw new Error(verification.issues[0]?.detail ?? 'planner import verification failed');
		const afterTemplates = normalizeHataskPlannerTemplates(after.collections.templates?.value ?? []); if (afterTemplates.invalidCount > 0 || stablePlannerJson(afterTemplates.templates) !== stablePlannerJson(merges.templates.value)) throw new Error('planner template import verification failed');
		return plannerTx.dataImported({ count: String(added), collisions: String(collisions) });
	} catch (error) {
		console.error('Hatask planner import failed:', error);
		return plannerCopy.dataImportFailed;
	}
}
// #endregion
