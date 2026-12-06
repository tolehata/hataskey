/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-25): 絵文字をまとめて追加するときの、確認の表の状態（キャンバス HataFeedEmojiZip*）。
// 中身は ZIP・リモートの絵文字・自分の画像（2枚以上）の3通り。表で直してから、選んだものだけを順に取り込む。
// 上書きするときは、元（ZIP など）に書かれていない項目に今の値を入れておく（利用者の裁定 2026-11-25。消したいときは表で消す）。

import { computed, onBeforeUnmount, reactive, ref, shallowRef } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { PortalEmoji, PortalImportItem, PortalRemoteEmoji, PortalRole, PortalZip } from '@/utility/hatafeed-emoji-portal.js';
import { emojiTypeLabel, fixEmojiName, importEmojis, loadLocalEmojis, openEmojiZip, portalErrorText, portalNameError, portalValues, remoteLicense, splitTags, uploadEmojiZip } from '@/utility/hatafeed-emoji-portal.js';
import { customEmojisMap } from '@/custom-emojis.js';
import { hataFeedNotify } from '@/utility/hatafeed-ui.js';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';
import { i18n } from '@/i18n.js';
const importDataCopy = i18n.ts._hata._hatafeed._importData;
const importDataCopyX = i18n.tsx._hata._hatafeed._importData;

export type ImportAct = 'add' | 'over' | 'skip';
export type ImportValues = { category: string; tags: string; license: string; isSensitive: boolean; localOnly: boolean; roles: PortalRole[] };
export type ImportField = keyof ImportValues;
export type ImportRow = ImportValues & {
	key: string;
	zipPath: string | null;
	remoteId: string | null;
	fileId: string | null;
	fileName: string;
	folder: string | null;
	image: boolean;
	url: string | null;
	typeLabel: string;
	size: number | null;
	width: number | null;
	height: number | null;
	/** ZIP のカテゴリ（フォルダの名前を使う前） */
	metaCategory: string;
	name: string;
	act: ImportAct;
	/** 元に書かれていた値（書かれていない項目は空） */
	base: ImportValues;
	/** 元に書かれていた項目 */
	given: readonly ImportField[];
	/** 表で直した項目 */
	touched: readonly ImportField[];
};
export type ImportKind = 'new' | 'over' | 'skip' | 'bad' | 'off';
export type ImportInfo = { kind: ImportKind; label: string; tone: 'accent' | 'line' | 'bad' | 'off'; message: string };
export type ImportFilter = 'all' | 'new' | 'dup' | 'bad' | 'nolic' | 'skip';
export type ImportColumn = 'category' | 'tags' | 'license' | 'sensitive' | 'local';
export type ImportScope = 'shown' | 'empty' | 'picked';
export type ImportState = 'wait' | 'run' | 'done' | 'fail';

export const IMPORT_FILTERS: readonly { id: ImportFilter; label: string; icon: HataFeedIconName }[] = [
	{ id: 'all', label: importDataCopy.all, icon: 'list' }, { id: 'new', label: importDataCopy.new, icon: 'sparkle' }, { id: 'dup', label: importDataCopy.sameName, icon: 'copy' },
	{ id: 'bad', label: importDataCopy.toFix, icon: 'alertCircle' }, { id: 'nolic', label: importDataCopy.noSource, icon: 'license' }, { id: 'skip', label: importDataCopy.notImported, icon: 'ban' },
];
export const IMPORT_COLUMNS: Record<ImportColumn, { label: string; icon: HataFeedIconName }> = {
	category: { label: importDataCopy.category, icon: 'folder' }, tags: { label: importDataCopy.tags, icon: 'tag' }, license: { label: importDataCopy.source, icon: 'license' }, sensitive: { label: importDataCopy.sensitive, icon: 'eyeOff' }, local: { label: importDataCopy.serverOnly, icon: 'homeSmall' },
};

/** 1回に送る数。多いと、途中の様子が分からない */
const CHUNK = 3;

export const IMPORT_FIELDS: Record<ImportField, string> = { category: importDataCopy.category, tags: importDataCopy.tags, license: importDataCopy.source, isSensitive: importDataCopy.sensitive, localOnly: importDataCopy.serverOnly, roles: importDataCopy.roles };
const FIELDS = Object.keys(IMPORT_FIELDS) as ImportField[];

const existing = (name: string): boolean => customEmojisMap.has(name);

/** 値が入っているか（空の文字・オフ・ロールの指定なしは、残すものが無い） */
function hasValue(value: ImportValues[ImportField]): boolean { return Array.isArray(value) ? value.length > 0 : typeof value === 'string' ? value.trim() !== '' : value; }

function baseRow(key: string, name: string, values: Partial<ImportValues> = {}, given: readonly ImportField[] = FIELDS.filter(field => field in values && hasValue(values[field]!))): ImportRow {
	const base: ImportValues = { category: '', tags: '', license: '', isSensitive: false, localOnly: false, roles: [], ...values };
	return { ...base, base, given, touched: [], key, zipPath: null, remoteId: null, fileId: null, fileName: '', folder: null, image: true, url: null, typeLabel: '', size: null, width: null, height: null, metaCategory: '', name, act: existing(name) ? 'skip' : 'add' };
}

export function zipRows(zip: PortalZip): ImportRow[] {
	return zip.entries.map((entry, index) => {
		const usable = entry.image && !entry.tooLarge;
		const values = { category: entry.category ?? '', tags: entry.aliases.join(' '), license: entry.license ?? '', isSensitive: entry.isSensitive, localOnly: entry.localOnly };
		// meta.json には、オン・オフも書かれている（オフと書いてあれば、オフにする）
		const given = FIELDS.filter(field => field !== 'roles' && (hasValue(values[field]) || (entry.hasMeta && (field === 'isSensitive' || field === 'localOnly'))));
		return {
			...baseRow(`zip-${index}`, entry.name, values, given), zipPath: entry.path, fileName: entry.fileName, folder: entry.folder, image: usable, url: entry.preview, typeLabel: entry.tooLarge ? importDataCopy.tooLarge : emojiTypeLabel(entry.type), size: entry.size, width: entry.width, height: entry.height,
			metaCategory: entry.category ?? '',
			...(usable ? {} : { act: 'skip' as const }),
		};
	});
}

export function remoteImportRows(emojis: readonly PortalRemoteEmoji[], categories: readonly string[]): ImportRow[] {
	return emojis.map(emoji => ({
		...baseRow(`remote-${emoji.id}`, emoji.name, { category: emoji.category != null && categories.includes(emoji.category) ? emoji.category : '', tags: emoji.aliases.join(' '), license: remoteLicense(emoji) }), remoteId: emoji.id, fileName: `:${emoji.name}:@${emoji.host ?? ''}`, folder: emoji.host, url: getProxiedImageUrl(emoji.url, 'emoji'),
	}));
}

export function fileImportRows(files: readonly Misskey.entities.DriveFile[]): ImportRow[] {
	return files.map(file => {
		const name = file.name.replace(/\.[^.]+$/u, '');
		const image = file.type.startsWith('image/') && file.type !== 'image/svg+xml';
		return { ...baseRow(`file-${file.id}`, name), fileId: file.id, fileName: file.name, image, url: image ? file.url : null, typeLabel: emojiTypeLabel(file.type), size: file.size, width: file.properties.width ?? null, height: file.properties.height ?? null, ...(image ? {} : { act: 'skip' as const }) };
	});
}

export function useHataFeedEmojiImport(options: { onImported: (remote: Record<string, string>) => void }) {
	let disposed = false;
	const origin = ref<'zip' | 'remote' | 'files'>('zip');
	/** 表の見出しに出す名前（ZIP の名前など） */
	const label = ref('');
	const rows = shallowRef<ImportRow[]>([]);
	const open = ref(false);

	// ---- ZIP を読む
	const zip = shallowRef<PortalZip | null>(null);
	const zipName = ref('');
	const zipSize = ref<number | null>(null);
	const zipProgress = ref(0);
	const zipReading = ref(false);
	const zipError = ref('');
	const folderCategory = ref(true);
	let zipFile: File | null = null;
	let zipDriveId: string | null = null;
	let zipGeneration = 0;

	async function readZip(read: () => Promise<PortalZip>, name: string, size: number | null): Promise<void> {
		const request = ++zipGeneration;
		zip.value = null;
		zipName.value = name;
		zipSize.value = size;
		zipProgress.value = 0;
		zipReading.value = true;
		zipError.value = '';
		try {
			const result = await read();
			if (request !== zipGeneration) return;
			zip.value = result;
		} catch (failure) {
			if (request !== zipGeneration) return;
			zipError.value = (failure as { code?: string } | null)?.code === 'ZIP_TOO_BIG' ? importDataCopy.zipTooBig : portalErrorText(failure, importDataCopy.invalidZip);
			zipName.value = '';
			zipFile = null;
			zipDriveId = null;
		} finally {
			if (request === zipGeneration) zipReading.value = false;
		}
	}

	async function pickZip(file: File): Promise<void> {
		zipFile = file;
		zipDriveId = null;
		await readZip(() => uploadEmojiZip(file, ratio => { zipProgress.value = ratio; }), file.name, file.size);
	}

	async function pickDriveZip(file: Misskey.entities.DriveFile): Promise<void> {
		zipFile = null;
		zipDriveId = file.id;
		await readZip(() => openEmojiZip(file.id), file.name, file.size);
	}

	function clearZip(): void {
		zipGeneration++;
		zip.value = null;
		zipName.value = '';
		zipReading.value = false;
		zipError.value = '';
		zipFile = null;
		zipDriveId = null;
	}

	/** 預けた ZIP の時間切れ。手元の ZIP なら、黙って預け直す */
	async function renewZip(): Promise<boolean> {
		try {
			const next = zipFile ? await uploadEmojiZip(zipFile, () => {}) : zipDriveId ? await openEmojiZip(zipDriveId) : null;
			if (next == null) return false;
			zip.value = next;
			return true;
		} catch {
			return false;
		}
	}

	const zipStats = computed(() => {
		const list = zip.value ? applyFolder(zipRows(zip.value)) : [];
		const taken = countNames(list);
		const of = (kind: ImportKind) => list.filter(row => infoOf(row, taken).kind === kind).length;
		return { total: list.length, fresh: of('new'), dup: list.filter(row => row.image && existing(row.name)).length, bad: of('bad'), off: list.filter(row => !row.image).length };
	});

	/** フォルダの名前をカテゴリにする（meta.json にカテゴリがあるものはそのまま） */
	function applyFolder(list: ImportRow[]): ImportRow[] {
		return list.map(row => {
			const category = row.metaCategory !== '' ? row.metaCategory : folderCategory.value ? row.folder ?? '' : '';
			return { ...row, category, base: { ...row.base, category } };
		});
	}

	function start(list: ImportRow[], from: 'zip' | 'remote' | 'files', name: string): void {
		origin.value = from;
		label.value = name;
		rows.value = list;
		filter.value = 'all';
		query.value = '';
		picked.value = [];
		states.value = {};
		errors.value = {};
		phase.value = 'table';
		currentState.value = 'idle';
		if (list.some(row => row.image && existing(row.name))) void loadCurrent();
		focusKey.value = list.find(row => infoOf(row).kind === 'bad')?.key ?? list[0]?.key ?? null;
		open.value = true;
	}

	function openTable(): void { if (zip.value) start(applyFolder(zipRows(zip.value)), 'zip', zipName.value); }

	function openRemote(emojis: readonly PortalRemoteEmoji[], categories: readonly string[]): void { start(remoteImportRows(emojis, categories), 'remote', importDataCopyX.remoteLabel({ emojisCount: emojis.length })); }

	function openFiles(files: readonly Misskey.entities.DriveFile[]): void { start(fileImportRows(files), 'files', importDataCopyX.filesLabel({ filesCount: files.length })); }

	function closeTable(): void { open.value = false; }

	// ---- 今の絵文字（上書きのとき、書かれていない項目に入れる）
	const current = shallowRef(new Map<string, PortalEmoji>());
	const currentState = ref<'idle' | 'loading' | 'ready'>('idle');
	let currentGeneration = 0;

	function currentValues(name: string): ImportValues | null {
		const emoji = current.value.get(name);
		return emoji ? portalValues(emoji) : null;
	}

	/** 上書きするときに、今の値を入れておく項目 */
	function keptOf(row: ImportRow): ImportField[] {
		const now = row.act === 'over' ? currentValues(row.name) : null;
		return now ? FIELDS.filter(field => !row.touched.includes(field) && !row.given.includes(field) && hasValue(now[field])) : [];
	}

	/** 表に出す値：直した値 ＞ 元に書かれた値 ＞ 今の値（上書きのとき） ＞ 元の値（フォルダの名前など） */
	function compose(row: ImportRow): ImportRow {
		const kept = keptOf(row);
		const now = kept.length > 0 ? currentValues(row.name)! : null;
		const pick = <K extends ImportField>(field: K): ImportValues[K] => row.touched.includes(field) ? row[field] : now && kept.includes(field) ? now[field] : row.base[field];
		return { ...row, category: pick('category'), tags: pick('tags'), license: pick('license'), isSensitive: pick('isSensitive'), localOnly: pick('localOnly'), roles: pick('roles') };
	}

	async function loadCurrent(): Promise<void> {
		if (currentState.value !== 'idle') return;
		const request = ++currentGeneration;
		currentState.value = 'loading';
		let list: PortalEmoji[] = [];
		try {
			await loadLocalEmojis(part => { list = part; });
			if (request !== currentGeneration || disposed) return;
			current.value = new Map(list.map(emoji => [emoji.name, emoji]));
			currentState.value = 'ready';
			rows.value = rows.value.map(compose);
		} catch {
			if (request !== currentGeneration || disposed) return;
			currentState.value = 'idle';
			// 今の値が分からないまま上書きすると消してしまうので、取り込まないに戻す
			if (!rows.value.some(row => row.act === 'over')) return;
			rows.value = rows.value.map(row => row.act === 'over' ? compose({ ...row, act: 'skip' }) : row);
			hataFeedNotify(importDataCopy.loadCurrentFailed);
		}
	}

	// ---- 表
	const filter = ref<ImportFilter>('all');
	const query = ref('');
	const picked = ref<string[]>([]);
	const focusKey = ref<string | null>(null);

	function countNames(list: readonly ImportRow[]): Map<string, number> {
		const map = new Map<string, number>();
		for (const row of list) if (row.image && row.act !== 'skip') map.set(row.name, (map.get(row.name) ?? 0) + 1);
		return map;
	}

	const nameCounts = computed(() => countNames(rows.value));

	function infoOf(row: ImportRow, taken: ReadonlyMap<string, number> = nameCounts.value): ImportInfo {
		if (!row.image) return { kind: 'off', label: row.typeLabel === importDataCopy.tooLarge ? importDataCopy.tooLarge : importDataCopy.notImage, tone: 'off', message: '' };
		if (row.act === 'skip') return { kind: 'skip', label: importDataCopy.notImported, tone: 'off', message: '' };
		const bad = portalNameError(row.name, false);
		if (bad) return { kind: 'bad', label: importDataCopy.fixName, tone: 'bad', message: importDataCopy.nameRule };
		if ((taken.get(row.name) ?? 0) > 1) return { kind: 'bad', label: importDataCopy.duplicateName, tone: 'bad', message: importDataCopy.duplicateInImport };
		if (existing(row.name)) return row.act === 'over' ? { kind: 'over', label: importDataCopy.overwrite, tone: 'line', message: '' } : { kind: 'bad', label: importDataCopy.duplicateName, tone: 'bad', message: importDataCopy.nameTaken };
		return { kind: 'new', label: importDataCopy.new, tone: 'accent', message: '' };
	}

	function isDup(row: ImportRow): boolean { return row.image && existing(row.name); }

	function matches(row: ImportRow, id: ImportFilter): boolean {
		if (id === 'new') return infoOf(row).kind === 'new';
		if (id === 'dup') return isDup(row);
		if (id === 'bad') return infoOf(row).kind === 'bad';
		if (id === 'nolic') return row.image && row.act !== 'skip' && row.license.trim() === '';
		return id === 'skip' ? row.act === 'skip' : true;
	}

	const filters = computed(() => IMPORT_FILTERS.map(item => ({ ...item, count: rows.value.filter(row => matches(row, item.id)).length })));
	const shown = computed(() => {
		const word = query.value.toLowerCase().replace(/:/gu, '').trim();
		return rows.value.filter(row => matches(row, filter.value) && (word === '' || [row.name, row.tags, row.license, row.category, row.fileName].join(' ').toLowerCase().includes(word)));
	});
	const shownImages = computed(() => shown.value.filter(row => row.image));
	const focused = computed(() => rows.value.find(row => row.key === focusKey.value) ?? null);
	const ready = computed(() => rows.value.filter(row => ['new', 'over'].includes(infoOf(row).kind)));
	const bad = computed(() => rows.value.filter(row => infoOf(row).kind === 'bad'));
	const counts = computed(() => ({ fresh: ready.value.filter(row => infoOf(row).kind === 'new').length, over: ready.value.filter(row => infoOf(row).kind === 'over').length, skip: rows.value.length - ready.value.length - bad.value.length }));

	function setRows(keys: ReadonlySet<string>, change: (row: ImportRow) => Partial<ImportRow>): void {
		rows.value = rows.value.map(row => {
			if (!keys.has(row.key) || !row.image) return row;
			const values = change(row);
			return compose({ ...row, ...values, touched: [...new Set([...row.touched, ...FIELDS.filter(field => field in values)])] });
		});
		if (rows.value.some(row => row.act === 'over')) void loadCurrent();
	}

	function patch(key: string, values: Partial<ImportRow>): void {
		setRows(new Set([key]), row => {
			// 名前を変えたら、取り込みかたを決め直す。今ある名前になっても、黙って上書きにはしない（選んでもらう）
			if (values.name != null && values.name !== row.name && (row.act !== 'skip' || (existing(row.name) && !existing(values.name)))) return { ...values, act: 'add' };
			return values;
		});
	}

	function setAct(key: string, act: ImportAct): void { patch(key, { act }); }

	function fixedName(row: ImportRow): string { return fixEmojiName(row.name, name => existing(name) || rows.value.some(item => item.key !== row.key && item.name === name)); }

	function fix(key: string): void { const row = rows.value.find(item => item.key === key); if (row) setRows(new Set([key]), () => ({ name: fixedName(row), act: 'add' })); }

	function togglePick(key: string): void {
		if (!rows.value.find(row => row.key === key)?.image) return;
		picked.value = picked.value.includes(key) ? picked.value.filter(item => item !== key) : [...picked.value, key];
	}

	function pickAll(): void {
		const keys = shownImages.value.map(row => row.key);
		picked.value = keys.length > 0 && keys.every(key => picked.value.includes(key)) ? [] : keys;
	}

	/** 選んだものを取り込む（同じ名前があるものは上書き）／外す */
	function setPicked(act: 'take' | 'skip'): void {
		setRows(new Set(picked.value), row => ({ act: act === 'skip' ? 'skip' : existing(row.name) ? 'over' : 'add' }));
		picked.value = [];
	}

	// ---- 列をまとめて設定
	function scopeRows(column: ImportColumn, scope: ImportScope): ImportRow[] {
		if (scope === 'picked') return rows.value.filter(row => picked.value.includes(row.key));
		return shownImages.value.filter(row => scope !== 'empty' || (column === 'category' ? row.category === '' : column === 'tags' ? row.tags.trim() === '' : column === 'license' ? row.license.trim() === '' : true));
	}

	function setColumn(column: ImportColumn, scope: ImportScope, value: { text?: string; mode?: 'add' | 'set'; on?: boolean }): void {
		const target = scopeRows(column, scope);
		const words = splitTags(value.text ?? '');
		setRows(new Set(target.map(row => row.key)), row => {
			if (column === 'category') return { category: (value.text ?? '').trim() };
			if (column === 'license') return { license: (value.text ?? '').trim() };
			if (column === 'sensitive') return { isSensitive: value.on === true };
			if (column === 'local') return { localOnly: value.on === true };
			return { tags: (value.mode === 'set' ? words : [...new Set([...splitTags(row.tags), ...words])]).join(' ') };
		});
		hataFeedNotify(importDataCopyX.bulkSet({ targetCount: target.length, p: IMPORT_COLUMNS[column].label }));
	}

	// ---- 取り込む
	const phase = ref<'table' | 'run' | 'result'>('table');
	const states = ref<Record<string, ImportState>>({});
	const errors = ref<Record<string, string>>({});
	const queue = ref<string[]>([]);
	const doneCount = computed(() => queue.value.filter(key => states.value[key] === 'done' || states.value[key] === 'fail').length);
	const runningName = computed(() => rows.value.find(row => states.value[row.key] === 'run')?.name ?? '');
	const okRows = computed(() => rows.value.filter(row => states.value[row.key] === 'done'));
	const failRows = computed(() => rows.value.filter(row => states.value[row.key] === 'fail'));
	const canRun = computed(() => phase.value === 'table' && ready.value.length > 0 && bad.value.length === 0 && (counts.value.over === 0 || currentState.value === 'ready'));

	function toItem(row: ImportRow): PortalImportItem {
		return {
			key: row.key, ...(row.zipPath != null ? { zipPath: row.zipPath } : row.remoteId != null ? { remoteEmojiId: row.remoteId } : { fileId: row.fileId! }),
			name: row.name, category: row.category.trim() || null, aliases: splitTags(row.tags), license: row.license.trim() || null, isSensitive: row.isSensitive, localOnly: row.localOnly, roleIdsThatCanBeUsedThisEmojiAsReaction: row.roles.map(role => role.id), overwrite: row.act === 'over',
		};
	}

	async function send(items: PortalImportItem[], renewed = false): Promise<{ key: string; ok: boolean; error: string | null }[]> {
		try {
			return await importEmojis(origin.value === 'zip' ? zip.value?.token ?? null : null, items);
		} catch (failure) {
			if (!renewed && origin.value === 'zip' && (failure as { code?: string } | null)?.code === 'ZIP_EXPIRED' && await renewZip()) return await send(items, true);
			const code = (failure as { code?: string } | null)?.code ?? null;
			return items.map(item => ({ key: item.key, ok: false, error: code }));
		}
	}

	async function run(): Promise<void> {
		if (!canRun.value) return;
		const targets = ready.value;
		queue.value = targets.map(row => row.key);
		states.value = Object.fromEntries(targets.map(row => [row.key, 'wait' as const]));
		errors.value = {};
		picked.value = [];
		phase.value = 'run';
		for (let index = 0; index < targets.length && !disposed; index += CHUNK) {
			const chunk = targets.slice(index, index + CHUNK);
			states.value = { ...states.value, ...Object.fromEntries(chunk.map(row => [row.key, 'run' as const])) };
			const results = await send(chunk.map(toItem));
			const next = { ...states.value };
			const notes = { ...errors.value };
			for (const row of chunk) {
				const result = results.find(item => item.key === row.key);
				next[row.key] = result?.ok ? 'done' : 'fail';
				if (!result?.ok) notes[row.key] = portalErrorText(result?.error ?? null, importDataCopy.couldNotAdd);
			}
			states.value = next;
			errors.value = notes;
		}
		phase.value = 'result';
		// 上書きで今の値が変わったので、次は読み直す
		currentState.value = 'idle';
		options.onImported(Object.fromEntries(okRows.value.flatMap(row => row.remoteId != null ? [[row.remoteId, row.name]] : [])));
	}

	/** 失敗したものだけを、表に戻す */
	function retry(): void {
		const failed = new Set(failRows.value.map(row => row.key));
		rows.value = rows.value.map(row => failed.has(row.key) ? row : compose({ ...row, act: 'skip' }));
		if (rows.value.some(row => row.act === 'over')) void loadCurrent();
		states.value = {};
		phase.value = 'table';
		filter.value = 'all';
		focusKey.value = [...failed][0] ?? null;
	}

	onBeforeUnmount(() => { disposed = true; zipGeneration++; });

	return reactive({
		origin, label, rows, open, phase, zip, zipName, zipSize, zipProgress, zipReading, zipError, zipStats, folderCategory,
		filter, filters, query, shown, shownImages, picked, focusKey, focused, ready, bad, counts, canRun, states, errors, queue, doneCount, runningName, okRows, failRows,
		pickZip, pickDriveZip, clearZip, openTable, openRemote, openFiles, closeTable, infoOf, isDup, keptOf, currentState, patch, setAct, fixedName, fix, togglePick, pickAll, setPicked, scopeRows, setColumn, run, retry,
	});
}

export type HataFeedEmojiImportState = ReturnType<typeof useHataFeedEmojiImport>;
