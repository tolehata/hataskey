/*
 * 旗鯖fork(Hatady P5): 学習記録を人間可読な .txt にエクスポートする。
 *   既存の hata/hatady/logs (sinceDate/untilDate + untilId ページング) をループ取得し、
 *   日付見出しごとに整形。冒頭にサマリ(期間/総時間/件数/連続)を付与して Blob ダウンロード。
 * 旗鯖fork(Hatady media): 映画・ゲームの作品/記録は、将来の読込拡張に備えた版付き JSON
 *   として別に書き出す。学習時間へ混ぜず、保存済みの言語非依存 enum と公開範囲を維持する。
 *   現時点では書き出し専用で、読込UIは提供しない。
 */
import { buildHatadyAiMarkdown } from '@/utility/hatady-export-ai.js';
import type { HatadyAiExtras } from '@/utility/hatady-export-ai.js';
import type { HatadyLogKind } from '@/utility/hatady-media.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { requireHatadyActivityPage } from '@/utility/hatady-media.js';
import { collectActivityPages, collectWorkPages } from '@/utility/hatady-home.js';
import { HATADY_ACTIVITY_CHOICES, hatadyDuration, hatadySeconds } from '@/utility/hatady-ui.js';
const exportTextCopy = i18n.ts._hata._hatady._exportText;
const exportTextCopyX = i18n.tsx._hata._hatady._exportText;

const MAX_PAGES = 50; // 100件×50 = 上限5000件(暴走防止)

export const HATADY_MEDIA_EXPORT_FORMAT = 'hatady-media' as const;
export const HATADY_MEDIA_EXPORT_VERSION = 1 as const;
export const HATADY_MEDIA_EXPORT_LIMIT_ERROR = 'HATADY_MEDIA_EXPORT_LIMIT_EXCEEDED' as const;
export const HATADY_MEDIA_EXPORT_INVALID_RESPONSE = 'HATADY_MEDIA_EXPORT_INVALID_RESPONSE' as const;
export const HATADY_MEDIA_EXPORT_CURSOR_STALLED = 'HATADY_MEDIA_EXPORT_CURSOR_STALLED' as const;

export type HatadyMediaExportArchive = {
	format: typeof HATADY_MEDIA_EXPORT_FORMAT;
	formatVersion: typeof HATADY_MEDIA_EXPORT_VERSION;
	serverVersion: string;
	exportedAt: string;
	timezone: string;
	works: unknown[];
	sessions: unknown[];
};

export function buildHatadyMediaExportArchive(
	works: unknown[],
	sessions: unknown[],
	opts?: { now?: Date; serverVersion?: string; timezone?: string },
): HatadyMediaExportArchive {
	const now = opts?.now ?? new Date();
	return {
		format: HATADY_MEDIA_EXPORT_FORMAT,
		formatVersion: HATADY_MEDIA_EXPORT_VERSION,
		serverVersion: opts?.serverVersion ?? (typeof _VERSION_ === 'string' ? _VERSION_ : 'unknown'),
		exportedAt: now.toISOString(),
		timezone: opts?.timezone ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'),
		works,
		sessions,
	};
}

type AnyRecord = Record<string, unknown>;

function asRecord(value: unknown): AnyRecord | null {
	return value != null && typeof value === 'object' ? (value as AnyRecord) : null;
}

function pad(n: number): string {
	return n.toString().padStart(2, '0');
}

function fileStamp(d: Date): string {
	return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

function downloadBlob(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob);
	const a = window.document.createElement('a');
	a.href = url;
	a.download = filename;
	window.document.body.appendChild(a);
	a.click();
	window.document.body.removeChild(a);
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function asItems(value: unknown): unknown[] {
	if (Array.isArray(value)) return value;
	if (value != null && typeof value === 'object') {
		const items = (value as { items?: unknown }).items;
		if (Array.isArray(items)) return items;
	}
	throw new Error(HATADY_MEDIA_EXPORT_INVALID_RESPONSE);
}

export async function fetchMediaPages(
	endpoint: 'hata/hatady/media/works/list' | 'hata/hatady/media/sessions/list',
): Promise<unknown[]> {
	const all: unknown[] = [];
	const seen = new Set<string>();
	let untilId: string | undefined;
	for (let page = 0; page < MAX_PAGES; page++) {
		const response = await misskeyApi(endpoint, { limit: 100, untilId });
		const items = asItems(response);
		if (items.length === 0) break;
		if (items.length > 100) throw new Error(HATADY_MEDIA_EXPORT_INVALID_RESPONSE);
		for (const item of items) {
			if (item == null || typeof item !== 'object') throw new Error(HATADY_MEDIA_EXPORT_INVALID_RESPONSE);
			const itemId = (item as { id?: unknown }).id;
			if (typeof itemId !== 'string' || itemId.length === 0) throw new Error(HATADY_MEDIA_EXPORT_INVALID_RESPONSE);
			if (seen.has(itemId)) throw new Error(HATADY_MEDIA_EXPORT_CURSOR_STALLED);
			seen.add(itemId);
			all.push(item);
		}
		if (items.length < 100) break;
		const lastId = (items.at(-1) as { id?: unknown } | undefined)?.id;
		if (typeof lastId !== 'string' || lastId.length === 0) throw new Error(HATADY_MEDIA_EXPORT_INVALID_RESPONSE);
		if (lastId === untilId) throw new Error(HATADY_MEDIA_EXPORT_CURSOR_STALLED);
		untilId = lastId;
		if (page === MAX_PAGES - 1) {
			const probeResponse = await misskeyApi(endpoint, { limit: 1, untilId });
			if (asItems(probeResponse).length > 0) throw new Error(HATADY_MEDIA_EXPORT_LIMIT_ERROR);
		}
	}
	return all;
}

export type HatadyArchiveFilter = { kinds: readonly HatadyLogKind[]; since: number | null; until: number | null };
/** Version 1 media keys remain unchanged; new record/book arrays are additive. */
export type HatadyFullArchive = HatadyMediaExportArchive & {
	logs: AnyRecord[];
	books: AnyRecord[];
	bookmarks: AnyRecord[];
	bookMemos: AnyRecord[];
};
export type HatadyPreparedExport = {
	archive: HatadyFullArchive;
	records: number;
	works: number;
	contents: string;
	filename: string;
	mimeType: string;
};

export async function readAllHatadyArchive(filter: HatadyArchiveFilter): Promise<HatadyFullArchive> {
	const kinds = new Set(filter.kinds.length ? filter.kinds : HATADY_ACTIVITY_CHOICES.map((kind) => kind.value));
	const untilDate =
		filter.until == null
			? undefined
			: (() => {
				const date = new Date(filter.until);
				date.setHours(23, 59, 59, 999);
				return date.getTime();
			})();
	const [activities, allBooks, allWorks, allSessions] = await Promise.all([
		collectActivityPages(async (cursor) =>
			requireHatadyActivityPage(
				await misskeyApi(
					'hata/hatady/activities' as never,
					{
						scope: 'mine',
						kinds: [...kinds],
						limit: 100,
						sinceDate: filter.since ?? undefined,
						untilDate,
						...(cursor ? { cursor } : {}),
					} as never,
				),
			),
		),
		kinds.has('study')
			? collectWorkPages<AnyRecord & { id: string }>(async (untilId) => {
				const value = await misskeyApi('hata/hatady/books', { limit: 100, untilId });
				if (!Array.isArray(value) || value.some((item) => !item || typeof (item as AnyRecord).id !== 'string')) throw new Error(HATADY_MEDIA_EXPORT_INVALID_RESPONSE);
				return value as unknown as Array<AnyRecord & { id: string }>;
			})
			: Promise.resolve([]),
		fetchMediaPages('hata/hatady/media/works/list'),
		fetchMediaPages('hata/hatady/media/sessions/list'),
	]);
	const logs = activities.filter((activity) => activity.study).map((activity) => activity.study!);
	const hasPeriod = filter.since != null || filter.until != null;
	const bookIds = new Set(logs.map((log) => log.bookId));
	const books = allBooks.filter((book) => !hasPeriod || bookIds.has(book.id));
	const bookmarks: AnyRecord[] = [],
		bookMemos: AnyRecord[] = [];
	// Read saved memo/bookmark IDs through the existing owner-authorized detail API.
	for (const book of books) {
		const result = (await misskeyApi('hata/hatady/books/show', { bookId: book.id })) as AnyRecord;
		if (!Array.isArray(result.bookmarks) || !Array.isArray(result.memos)) throw new Error(HATADY_MEDIA_EXPORT_INVALID_RESPONSE);
		bookmarks.push(...result.bookmarks);
		bookMemos.push(...result.memos);
	}
	const selectedSessions = allSessions.filter((raw) => {
		const session = asRecord(raw);
		if (!session) throw new Error(HATADY_MEDIA_EXPORT_INVALID_RESPONSE);
		const kind = session.kind === 'movie_viewing' ? 'movie' : 'game';
		if (!kinds.has(kind)) return false;
		if (!hasPeriod) return true;
		const at = Date.parse(String(session.occurredAt));
		return (
			Number.isFinite(at) && (filter.since == null || at >= filter.since) && (untilDate == null || at <= untilDate)
		);
	});
	const referenced = new Set([
		...selectedSessions.map((raw) => asRecord(raw)?.workId),
		...logs.map((log) => log.mediaWorkId),
	]);
	const works = allWorks.filter((raw) => {
		const work = asRecord(raw);
		return work && kinds.has(work.kind as HatadyLogKind) && (!hasPeriod || referenced.has(work.id));
	});
	return { ...buildHatadyMediaExportArchive(works, selectedSessions), logs, books, bookmarks, bookMemos };
}

/** format が 'ai' のときは AI に渡す Markdown（旗鯖fork 2026-11-26。目標と統計は ai で渡す） */
export function prepareHatadyExport(archive: HatadyFullArchive, format: 'json' | 'txt' | 'ai', ai?: HatadyAiExtras): HatadyPreparedExport {
	let contents: string;
	if (format === 'ai') contents = buildHatadyAiMarkdown(archive, ai ?? { goals: [], stats: null, since: '', until: '', kindLabel: exportTextCopy.all });
	else if (format === 'json') contents = JSON.stringify(archive, null, 2);
	else {
		const rows = [
			...archive.logs.map((log) => ({
				at: String(log.studiedAt),
				data: log,
				title: String(log.title ?? ''),
				body: String(log.body ?? ''),
				kind: String(log.kind ?? 'study'),
			})),
			...archive.sessions.map((raw) => {
				const session = asRecord(raw)!;
				const work =
					archive.works.map(asRecord).find((work) => work?.id === session.workId) ?? asRecord(session.workSnapshot);
				return {
					at: String(session.occurredAt),
					data: session,
					title: String(work?.title ?? ''),
					body: String(session.note ?? ''),
					kind: session.kind === 'movie_viewing' ? 'movie' : 'game',
				};
			}),
		].sort((a, b) => a.at.localeCompare(b.at));
		const lines = [
			'Hatady',
			exportTextCopyX.summary({ rowsCount: rows.length, p: archive.books.length + archive.works.length }),
			archive.exportedAt,
			'',
		];
		for (const row of rows) {
			lines.push(
				`${row.at} · ${HATADY_ACTIVITY_CHOICES.find((kind) => kind.value === row.kind)?.label ?? row.kind}`,
				row.title,
				hatadyDuration(hatadySeconds(row.data)),
			);
			if (row.body) lines.push(`${asRecord(row.data.details)?.spoiler || row.data.noteSpoiler ? exportTextCopy.spoilerPrefix : ''}${row.body}`);
			// Keep every saved detail in the readable export, including unknown legacy fields.
			lines.push(JSON.stringify(row.data, null, 2), '');
		}
		lines.push(
			exportTextCopy.collectionHeading,
			JSON.stringify(
				{ books: archive.books, works: archive.works, bookmarks: archive.bookmarks, bookMemos: archive.bookMemos },
				null,
				2,
			),
		);
		contents = lines.join('\r\n');
	}
	return {
		archive,
		records: archive.logs.length + archive.sessions.length,
		works: archive.books.length + archive.works.length,
		contents,
		filename: format === 'ai' ? `hatady_ai_${fileStamp(new Date(archive.exportedAt))}.md` : `hatady_${fileStamp(new Date(archive.exportedAt))}.${format}`,
		mimeType: format === 'json' ? 'application/json;charset=utf-8' : format === 'ai' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8',
	};
}

export function downloadPreparedHatadyExport(prepared: HatadyPreparedExport): void {
	downloadBlob(new Blob([prepared.contents], { type: prepared.mimeType }), prepared.filename);
}
