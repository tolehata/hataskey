/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-25): カスタム絵文字ポータルの状態（キャンバス HataFeedEmojiManage* の Component）。PC とスマホで共通。
// このサーバーの絵文字は全部読んで手元でしぼり込む。リモートは数が多いので、サーバーに探してもらう。

import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { PortalEmoji, PortalFilter, PortalHost, PortalRemoteEmoji, PortalRole, PortalValues } from '@/utility/hatafeed-emoji-portal.js';
import { PORTAL_FLAGS, REMOTE_PAGE, emojiTypeLabel, hasPortalFlag, importEmojis, loadLocalEmojis, loadNewestEmojis, loadRemoteEmojis, loadRemoteHosts, loadRemoteTotal, matchesPortal, portalChanges, portalErrorText, portalFailure, portalNameError, portalValues, remoteEmojiName, remoteLicense, sortPortal, splitTags } from '@/utility/hatafeed-emoji-portal.js';
import { hataFeedNotify } from '@/utility/hatafeed-ui.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { iAmModerator } from '@/i.js';
import { i18n } from '@/i18n.js';
const portalActCopy = i18n.ts._hata._hatafeed._portalActions;
const portalActCopyX = i18n.tsx._hata._hatafeed._portalActions;

export type PortalBulk = { category: string; tagMode: 'keep' | 'add' | 'remove' | 'set'; tags: string; license: string; sensitive: 'keep' | 'on' | 'off'; local: 'keep' | 'on' | 'off'; roleMode: 'keep' | 'all' | 'pick'; roles: PortalRole[] };
export type PortalLog = { key: string; text: string; who: string; at: string; ok: boolean; note: string };

/** 「そのまま」のカテゴリ */
export const KEEP_CATEGORY = '*';

/** 一度に描く数。下まで送ると増やす */
const SHOWN = 240;
const LOGS = 15;

function emptyBulk(): PortalBulk { return { category: KEEP_CATEGORY, tagMode: 'keep', tags: '', license: '', sensitive: 'keep', local: 'keep', roleMode: 'keep', roles: [] }; }

export function useHataFeedEmojiPortal(options: { onChanged: () => void }) {
	const source = ref<'local' | 'remote'>('local');
	const view = ref<'grid' | 'table'>('grid');

	// ---- このサーバーの絵文字
	const list = shallowRef<PortalEmoji[]>([]);
	const total = ref(0);
	const ready = ref(false);
	const loading = ref(false);
	const failed = ref(false);
	const filter = ref<PortalFilter>({ category: '*', flag: '', type: '*', when: '*', query: '', sort: 'new' });
	const limit = ref(SHOWN);
	const currentId = ref<string | null>(null);
	const picking = ref(false);
	const picked = ref<string[]>([]);
	const edits = ref<Record<string, PortalValues>>({});
	const failures = ref<Record<string, string>>({});
	const bulk = ref<PortalBulk>(emptyBulk());
	const busy = ref(false);
	let generation = 0;

	const byId = computed(() => new Map(list.value.map(emoji => [emoji.id, emoji])));
	const filtered = computed(() => sortPortal(list.value.filter(emoji => matchesPortal(emoji, filter.value)), filter.value.sort));
	const rows = computed(() => filtered.value.slice(0, limit.value));
	const current = computed(() => currentId.value == null ? null : byId.value.get(currentId.value) ?? null);
	const categories = computed(() => [...new Set(list.value.map(emoji => emoji.category ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ja')));
	const types = computed(() => [...new Set(list.value.map(emoji => emojiTypeLabel(emoji.type)))].sort());
	const categoryRows = computed(() => {
		const counts = new Map<string, number>();
		for (const emoji of list.value) counts.set(emoji.category ?? '', (counts.get(emoji.category ?? '') ?? 0) + 1);
		return [{ id: '*', label: portalActCopy.all, count: list.value.length }, ...categories.value.map(name => ({ id: name, label: name, count: counts.get(name) ?? 0 })), { id: '', label: portalActCopy.noCategory, count: counts.get('') ?? 0 }];
	});
	const flagRows = computed(() => PORTAL_FLAGS.map(flag => ({ ...flag, count: list.value.filter(emoji => hasPortalFlag(emoji, flag.id)).length })));
	const filtering = computed(() => filter.value.flag !== '' || filter.value.type !== '*' || filter.value.when !== '*');

	/** 名前ごとの持ち主（書きかけの名前も数える） */
	const owners = computed(() => {
		const map = new Map<string, string[]>();
		for (const emoji of list.value) {
			const name = emoji.id in edits.value ? edits.value[emoji.id].name : emoji.name;
			map.set(name, [...map.get(name) ?? [], emoji.id]);
		}
		return map;
	});

	function valuesOf(emoji: PortalEmoji): PortalValues { return emoji.id in edits.value ? edits.value[emoji.id] : portalValues(emoji); }

	function nameErrorOf(emoji: PortalEmoji): string { return portalNameError(valuesOf(emoji).name, (owners.value.get(valuesOf(emoji).name) ?? []).some(id => id !== emoji.id)); }

	function isTaken(name: string): boolean { return (owners.value.get(name) ?? []).length > 0; }

	function isDirty(id: string): boolean { return id in edits.value; }

	const dirtyIds = computed(() => Object.keys(edits.value));
	const badIds = computed(() => dirtyIds.value.filter(id => { const emoji = byId.value.get(id); return emoji != null && nameErrorOf(emoji) !== ''; }));

	function patch(id: string, values: Partial<PortalValues>): void {
		const emoji = byId.value.get(id);
		if (!emoji) return;
		const next = { ...valuesOf(emoji), ...values };
		const { [id]: _before, ...rest } = edits.value;
		edits.value = portalChanges(emoji, next) ? { ...rest, [id]: next } : rest;
		if (id in failures.value) { const { [id]: _failure, ...left } = failures.value; failures.value = left; }
	}

	function revert(ids: readonly string[]): void {
		edits.value = Object.fromEntries(Object.entries(edits.value).filter(([id]) => !ids.includes(id)));
		failures.value = Object.fromEntries(Object.entries(failures.value).filter(([id]) => !ids.includes(id)));
	}

	async function load(): Promise<void> {
		const request = ++generation;
		const first = !ready.value;
		let parts: PortalEmoji[] = [];
		loading.value = true;
		failed.value = false;
		try {
			await loadLocalEmojis((part, count) => {
				if (request !== generation) return;
				parts = part;
				// 読み直しのときは、読み終わるまで今の一覧のまま（途中で減って見えないように）
				if (!first) return;
				list.value = part;
				total.value = count;
				ready.value = true;
			});
			if (request !== generation) return;
			list.value = parts;
			total.value = parts.length;
			keepKnown();
			if (remoteTotal.value == null) void countRemote();
		} catch {
			if (request === generation) failed.value = true;
		} finally {
			if (request === generation) loading.value = false;
		}
	}

	/** 無くなった絵文字を、選択と書きかけから外す */
	function keepKnown(): void {
		picked.value = picked.value.filter(id => byId.value.has(id));
		revert(dirtyIds.value.filter(id => !byId.value.has(id)));
		if (currentId.value != null && !byId.value.has(currentId.value)) currentId.value = null;
	}

	/** 追加のあと、新しいものだけ読み足す */
	async function refreshNewest(): Promise<void> {
		if (!ready.value) return;
		const newest = await loadNewestEmojis().catch(() => null);
		if (newest == null) return;
		list.value = [...new Map([...list.value, ...newest].map(emoji => [emoji.id, emoji])).values()];
		total.value = list.value.length;
	}

	/** サーバーで変わった1件を読み直す（画像の差し替えのあと） */
	async function refreshOne(id: string): Promise<void> {
		const emoji = byId.value.get(id);
		if (!emoji) return;
		const response = await misskeyApi('v2/admin/emoji/list', { query: { hostType: 'local', name: emoji.name }, limit: 100 }).catch(() => null);
		const next = response?.emojis.find(item => item.id === id);
		if (next) list.value = list.value.map(item => item.id === id ? next : item);
	}

	async function saveOne(id: string): Promise<boolean> {
		const emoji = byId.value.get(id);
		if (!emoji || !(id in edits.value)) return true;
		const values = edits.value[id];
		const changes = portalChanges(emoji, values);
		if (changes) {
			try {
				await misskeyApi('admin/emoji/update', { id, ...changes } as never);
			} catch (failure) {
				const note = portalErrorText(failure, portalActCopy.couldNotSave);
				failures.value = { ...failures.value, [id]: note };
				record(portalActCopyX.logUpdated({ name: emoji.name }), note);
				return false;
			}
			list.value = list.value.map(item => item.id !== id ? item : {
				...item, name: values.name, category: values.category.trim() || null, aliases: splitTags(values.tags), license: values.license.trim() || null,
				isSensitive: values.isSensitive, localOnly: values.localOnly, roleIdsThatCanBeUsedThisEmojiAsReaction: values.roles, updatedAt: new Date().toISOString(),
			});
		}
		// 保存しているあいだに書き足していたら、その分は書きかけのまま残す
		if (edits.value[id] === values) revert([id]);
		return true;
	}

	/** 直したところを保存する。1件の失敗は、ほかに影響しない */
	async function save(ids: readonly string[]): Promise<boolean> {
		if (busy.value || ids.length === 0 || ids.some(id => badIds.value.includes(id))) return false;
		busy.value = true;
		let done = 0;
		const name = byId.value.get(ids[0])?.id != null ? valuesOf(byId.value.get(ids[0])!).name : '';
		for (const id of ids) if (await saveOne(id)) done++;
		busy.value = false;
		if (done > 0) {
			hataFeedNotify(done === 1 && ids.length === 1 ? portalActCopyX.savedOne({ name }) : portalActCopyX.savedMany({ done }));
			options.onChanged();
		}
		if (done < ids.length) hataFeedNotify(portalActCopyX.saveFailedCount({ p: ids.length - done }));
		return done === ids.length;
	}

	// ---- 選択とまとめて編集
	function togglePick(id: string): void {
		picked.value = picked.value.includes(id) ? picked.value.filter(item => item !== id) : [...picked.value, id];
		picking.value = true;
	}

	function pickAll(): void {
		const ids = filtered.value.map(emoji => emoji.id);
		picking.value = true;
		picked.value = ids.length > 0 && ids.every(id => picked.value.includes(id)) ? [] : ids;
	}

	function stopPicking(): void {
		picking.value = false;
		picked.value = [];
		remotePicked.value = [];
		bulk.value = emptyBulk();
	}

	const pickedEmojis = computed(() => picked.value.flatMap(id => byId.value.get(id) ?? []));
	const bulkReady = computed(() => bulk.value.category !== KEEP_CATEGORY || (bulk.value.tagMode !== 'keep' && splitTags(bulk.value.tags).length > 0) || bulk.value.license.trim() !== '' || bulk.value.sensitive !== 'keep' || bulk.value.local !== 'keep' || bulk.value.roleMode === 'all' || (bulk.value.roleMode === 'pick' && bulk.value.roles.length > 0));

	async function applyBulk(): Promise<boolean> {
		if (busy.value || !bulkReady.value || picked.value.length === 0) return false;
		busy.value = true;
		const ids = [...picked.value];
		const value = bulk.value;
		const words = splitTags(value.tags);
		const next = new Map(pickedEmojis.value.map(emoji => [emoji.id, { ...emoji }]));
		const each = (change: (emoji: PortalEmoji) => void) => { for (const emoji of next.values()) change(emoji); };
		try {
			if (value.category !== KEEP_CATEGORY) {
				await misskeyApi('admin/emoji/set-category-bulk', { ids, category: value.category.trim() || null });
				each(emoji => { emoji.category = value.category.trim() || null; });
			}
			if (value.tagMode === 'add' && words.length > 0) {
				await misskeyApi('admin/emoji/add-aliases-bulk', { ids, aliases: words });
				each(emoji => { emoji.aliases = [...new Set([...emoji.aliases, ...words])]; });
			}
			if (value.tagMode === 'remove' && words.length > 0) {
				await misskeyApi('admin/emoji/remove-aliases-bulk', { ids, aliases: words });
				each(emoji => { emoji.aliases = emoji.aliases.filter(item => !words.includes(item)); });
			}
			if (value.tagMode === 'set' && words.length > 0) {
				await misskeyApi('admin/emoji/set-aliases-bulk', { ids, aliases: words });
				each(emoji => { emoji.aliases = words; });
			}
			if (value.license.trim() !== '') {
				await misskeyApi('admin/emoji/set-license-bulk', { ids, license: value.license.trim() });
				each(emoji => { emoji.license = value.license.trim(); });
			}
			const single: Record<string, unknown> = {};
			if (value.sensitive !== 'keep') single.isSensitive = value.sensitive === 'on';
			if (value.local !== 'keep') single.localOnly = value.local === 'on';
			const roles = value.roleMode === 'pick' ? value.roles : [];
			if (value.roleMode === 'all' || (value.roleMode === 'pick' && roles.length > 0)) single.roleIdsThatCanBeUsedThisEmojiAsReaction = roles.map(role => role.id);
			if (Object.keys(single).length > 0) {
				for (const id of ids) {
					await misskeyApi('admin/emoji/update', { id, ...single } as never);
					const emoji = next.get(id);
					if (!emoji) continue;
					if (value.sensitive !== 'keep') emoji.isSensitive = value.sensitive === 'on';
					if (value.local !== 'keep') emoji.localOnly = value.local === 'on';
					if ('roleIdsThatCanBeUsedThisEmojiAsReaction' in single) emoji.roleIdsThatCanBeUsedThisEmojiAsReaction = roles;
				}
			}
			const now = new Date().toISOString();
			list.value = list.value.map(emoji => next.has(emoji.id) ? { ...next.get(emoji.id)!, updatedAt: now } : emoji);
			// まとめて変えたものの書きかけは、中身が古くなるので捨てる
			revert(ids);
			stopPicking();
			hataFeedNotify(portalActCopyX.bulkChanged({ idsCount: ids.length }));
			options.onChanged();
			return true;
		} catch (failure) {
			const note = portalErrorText(failure, portalActCopy.bulkFailed);
			record(portalActCopyX.logBulk({ idsCount: ids.length }), note);
			hataFeedNotify(note);
			// 途中まで変わっているかもしれないので、読み直す
			void load();
			return false;
		} finally {
			busy.value = false;
		}
	}

	async function remove(ids: readonly string[]): Promise<boolean> {
		if (busy.value || ids.length === 0) return false;
		busy.value = true;
		const name = byId.value.get(ids[0])?.name ?? '';
		try {
			await misskeyApi('admin/emoji/delete-bulk', { ids: [...ids] });
			list.value = list.value.filter(emoji => !ids.includes(emoji.id));
			total.value = list.value.length;
			revert(ids);
			stopPicking();
			if (currentId.value != null && ids.includes(currentId.value)) currentId.value = null;
			hataFeedNotify(ids.length === 1 ? portalActCopyX.deletedOne({ name }) : portalActCopyX.deletedMany({ idsCount: ids.length }));
			options.onChanged();
			return true;
		} catch (failure) {
			const note = portalErrorText(failure, portalActCopy.couldNotDelete);
			record(ids.length === 1 ? portalActCopyX.logDeleteOne({ name }) : portalActCopyX.logDeleteMany({ idsCount: ids.length }), note);
			hataFeedNotify(note);
			return false;
		} finally {
			busy.value = false;
		}
	}

	async function swapImage(id: string, file: Misskey.entities.DriveFile): Promise<void> {
		const emoji = byId.value.get(id);
		if (!emoji || busy.value) return;
		busy.value = true;
		try {
			await misskeyApi('admin/emoji/update', { id, fileId: file.id });
			await refreshOne(id);
			hataFeedNotify(portalActCopyX.replaced({ name: emoji.name }));
			options.onChanged();
		} catch (failure) {
			const note = portalErrorText(failure, portalActCopy.couldNotReplaceImage);
			record(portalActCopyX.logReplace({ name: emoji.name }), note);
			hataFeedNotify(note);
		} finally {
			busy.value = false;
		}
	}

	async function exportZip(): Promise<void> {
		try {
			await misskeyApi('export-custom-emojis', {});
			hataFeedNotify(portalActCopy.exportStarted);
		} catch (failure) {
			hataFeedNotify(portalErrorText(failure, portalActCopy.exportFailed));
		}
	}

	// ---- リモート
	const remoteRowsAll = shallowRef<PortalRemoteEmoji[]>([]);
	const remoteQuery = ref('');
	const remoteHost = ref<string | null>(null);
	const remoteReady = ref(false);
	const remoteLoading = ref(false);
	const remoteFailed = ref(false);
	const remoteMore = ref(false);
	const remoteTotal = ref<number | null>(null);
	const hosts = ref<PortalHost[]>([]);
	const hostQuery = ref('');
	const onlyNew = ref(false);
	const onlyLicensed = ref(false);
	const remoteId = ref<string | null>(null);
	const remotePicked = ref<string[]>([]);
	const remoteForms = ref<Record<string, PortalValues>>({});
	/** この画面で追加したもの（リモートの id → 追加した名前） */
	const added = ref<Record<string, string>>({});
	let remoteGeneration = 0;
	let hostGeneration = 0;

	const localNames = computed(() => new Set(list.value.map(emoji => emoji.name)));
	const remoteRows = computed(() => remoteRowsAll.value.filter(emoji => (!onlyNew.value || (!(emoji.id in added.value) && !localNames.value.has(emoji.name))) && (!onlyLicensed.value || !!emoji.license?.trim())));
	const remoteCurrent = computed(() => remoteRowsAll.value.find(emoji => emoji.id === remoteId.value) ?? null);
	const remotePickedEmojis = computed(() => remotePicked.value.flatMap(id => remoteRowsAll.value.find(emoji => emoji.id === id) ?? []));

	function remoteValues(emoji: PortalRemoteEmoji): PortalValues {
		if (emoji.id in remoteForms.value) return remoteForms.value[emoji.id];
		return { name: emoji.name, category: emoji.category != null && categories.value.includes(emoji.category) ? emoji.category : '', tags: emoji.aliases.join(' '), license: remoteLicense(emoji), isSensitive: false, localOnly: false, roles: [] };
	}

	function remoteNameError(emoji: PortalRemoteEmoji): string { return emoji.id in added.value ? '' : portalNameError(remoteValues(emoji).name, localNames.value.has(remoteValues(emoji).name)); }

	function remoteNameFix(emoji: PortalRemoteEmoji): string { return remoteEmojiName(emoji, name => localNames.value.has(name)); }

	function patchRemote(emoji: PortalRemoteEmoji, values: Partial<PortalValues>): void { remoteForms.value = { ...remoteForms.value, [emoji.id]: { ...remoteValues(emoji), ...values } }; }

	function canAddRemote(emoji: PortalRemoteEmoji): boolean { return !busy.value && !(emoji.id in added.value) && remoteNameError(emoji) === '' && remoteValues(emoji).license.trim() !== ''; }

	async function loadRemote(more: boolean): Promise<void> {
		if (more && (remoteLoading.value || !remoteMore.value)) return;
		const request = ++remoteGeneration;
		remoteLoading.value = true;
		remoteFailed.value = false;
		const last = remoteRowsAll.value.at(-1);
		try {
			const part = await loadRemoteEmojis({ query: remoteQuery.value, host: remoteHost.value, ...(more && last ? { untilId: last.id } : {}) });
			if (request !== remoteGeneration) return;
			remoteRowsAll.value = more ? [...remoteRowsAll.value, ...part.filter(emoji => !remoteRowsAll.value.some(item => item.id === emoji.id))] : part;
			remoteMore.value = part.length >= REMOTE_PAGE;
			remoteReady.value = true;
			if (!more) {
				remotePicked.value = [];
				if (remoteId.value != null && !part.some(emoji => emoji.id === remoteId.value)) remoteId.value = null;
			}
		} catch {
			if (request === remoteGeneration) remoteFailed.value = true;
		} finally {
			if (request === remoteGeneration) remoteLoading.value = false;
		}
	}

	/** リモートのタブに出す数 */
	async function countRemote(): Promise<void> {
		const count = await loadRemoteTotal().catch(() => null);
		if (count != null) remoteTotal.value = count;
	}

	async function loadHosts(): Promise<void> {
		const request = ++hostGeneration;
		const result = await loadRemoteHosts(hostQuery.value).catch(() => null);
		if (request === hostGeneration && result) hosts.value = result;
	}

	async function startRemote(): Promise<void> {
		if (remoteReady.value || remoteLoading.value) return;
		await Promise.all([loadRemote(false), loadHosts()]);
	}

	function toggleRemotePick(id: string): void {
		if (id in added.value) return;
		remotePicked.value = remotePicked.value.includes(id) ? remotePicked.value.filter(item => item !== id) : [...remotePicked.value, id];
		picking.value = true;
	}

	function pickAllRemote(): void {
		const ids = remoteRows.value.filter(emoji => !(emoji.id in added.value)).map(emoji => emoji.id);
		picking.value = true;
		remotePicked.value = ids.length > 0 && ids.every(id => remotePicked.value.includes(id)) ? [] : ids;
	}

	async function addRemote(emoji: PortalRemoteEmoji): Promise<boolean> {
		if (!canAddRemote(emoji)) return false;
		busy.value = true;
		const values = remoteValues(emoji);
		try {
			const [result] = await importEmojis(null, [{ key: emoji.id, remoteEmojiId: emoji.id, name: values.name, category: values.category.trim() || null, aliases: splitTags(values.tags), license: values.license.trim() || null, isSensitive: values.isSensitive, localOnly: values.localOnly, roleIdsThatCanBeUsedThisEmojiAsReaction: values.roles.map(role => role.id), overwrite: false }]);
			if (!result.ok) throw portalFailure(result.error);
			added.value = { ...added.value, [emoji.id]: values.name };
			hataFeedNotify(portalActCopyX.added({ name: values.name }));
			await refreshNewest();
			options.onChanged();
			return true;
		} catch (failure) {
			const note = portalErrorText(failure, portalActCopy.couldNotAdd);
			record(portalActCopyX.logAddRemote({ name: emoji.name }), note);
			hataFeedNotify(note);
			return false;
		} finally {
			busy.value = false;
		}
	}

	/** 表で確認して追加したあと */
	async function onImported(remote: Record<string, string>): Promise<void> {
		added.value = { ...added.value, ...remote };
		remotePicked.value = [];
		picking.value = false;
		// 上書きしたものは新しい順の先頭に来ないので、全部読み直す
		await load();
		options.onChanged();
	}

	/** カスタム絵文字のタブで、その名前の絵文字を開く */
	function showLocal(name: string): void {
		const emoji = list.value.find(item => item.name === name);
		source.value = 'local';
		filter.value = { ...filter.value, category: '*', flag: '', type: '*', when: '*', query: '' };
		if (emoji) currentId.value = emoji.id;
	}

	// ---- 操作の記録
	const logs = ref<PortalLog[]>([]);
	const sessionLogs = ref<PortalLog[]>([]);
	const logsLoading = ref(false);

	/** うまくいかなかった操作は、サーバーに残らないので、この画面で覚える */
	function record(text: string, note: string): void {
		sessionLogs.value = [{ key: `session-${sessionLogs.value.length}`, text, who: portalActCopy.screen, at: new Date().toISOString(), ok: false, note }, ...sessionLogs.value];
	}

	const allLogs = computed(() => [...sessionLogs.value, ...logs.value].sort((a, b) => a.at < b.at ? 1 : -1));

	async function loadLogs(): Promise<void> {
		// モデレーションの記録は、管理者・モデレーターだけが読める
		if (!iAmModerator) return;
		logsLoading.value = true;
		try {
			const parts = await Promise.all((['addCustomEmoji', 'updateCustomEmoji', 'deleteCustomEmoji'] as const).map(type => misskeyApi('admin/show-moderation-logs', { type, limit: LOGS })));
			logs.value = parts.flat().map(log => {
				const info = log.info as { emoji?: { name?: string }; after?: { name?: string } };
				const name = info.emoji?.name ?? info.after?.name;
				const label = name ? `:${name}:` : portalActCopy.emoji;
				return { key: log.id, text: log.type === 'addCustomEmoji' ? portalActCopyX.logAdd({ label }) : log.type === 'deleteCustomEmoji' ? portalActCopyX.logDelete({ label }) : portalActCopyX.logUpdate({ label }), who: log.user.name ?? log.user.username, at: log.createdAt, ok: true, note: '' };
			}).sort((a, b) => a.at < b.at ? 1 : -1).slice(0, LOGS * 2);
		} catch {
			// 読めなければ、この画面の記録だけを出す
		} finally {
			logsLoading.value = false;
		}
	}

	let queryTimer: number | undefined;
	let hostTimer: number | undefined;
	watch([remoteQuery, remoteHost], ([, host], [, before]) => {
		window.clearTimeout(queryTimer);
		if (!remoteReady.value) return;
		queryTimer = window.setTimeout(() => { void loadRemote(false); }, host === before ? 300 : 0);
	});
	watch(hostQuery, () => {
		window.clearTimeout(hostTimer);
		hostTimer = window.setTimeout(() => { void loadHosts(); }, 300);
	});
	watch(filter, () => { limit.value = SHOWN; });
	watch(source, next => {
		stopPicking();
		if (next === 'remote') void startRemote();
	});
	onBeforeUnmount(() => {
		generation++;
		remoteGeneration++;
		hostGeneration++;
		window.clearTimeout(queryTimer);
		window.clearTimeout(hostTimer);
	});

	function setFilter(values: Partial<PortalFilter>): void { filter.value = { ...filter.value, ...values }; }

	function showMore(): void { if (limit.value < filtered.value.length) limit.value += SHOWN; }

	function setBulk(values: Partial<PortalBulk>): void { bulk.value = { ...bulk.value, ...values }; }

	return reactive({
		source, view, list, total, ready, loading, failed, filter, limit, filtered, rows, currentId, current, categories, types, categoryRows, flagRows, filtering,
		picking, picked, pickedEmojis, edits, failures, dirtyIds, badIds, bulk, bulkReady, busy,
		remoteRows, remoteQuery, remoteHost, remoteReady, remoteLoading, remoteFailed, remoteMore, remoteTotal, hosts, hostQuery, onlyNew, onlyLicensed, remoteId, remoteCurrent, remotePicked, remotePickedEmojis, added, localNames,
		allLogs, logsLoading,
		load, refreshNewest, valuesOf, nameErrorOf, isTaken, isDirty, patch, revert, save, togglePick, pickAll, stopPicking, applyBulk, remove, swapImage, exportZip, setFilter, showMore, setBulk,
		startRemote, loadRemote, remoteValues, remoteNameError, remoteNameFix, patchRemote, canAddRemote, toggleRemotePick, pickAllRemote, addRemote, onImported, showLocal, loadLogs, record,
	});
}

export type HataFeedEmojiPortalState = ReturnType<typeof useHataFeedEmojiPortal>;
