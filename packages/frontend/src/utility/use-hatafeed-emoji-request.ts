/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): 絵文字の申請の4手順（選択 → 名前と分類 → 出典 → 最終確認）の状態。正本はキャンバス HataFeedEmojiRequestPC / Mobile。
// 2026-11-25：カスタム絵文字の管理の権限がある人（manage）は、申請でなく直接追加する。利用規約と申請枠は無く、出典を必ず書き、使えるロールを選べる。
// 送る API と引数は今までの申請と同じ。「修正して再申請」は、前回の内容を引き継いで開き、申請枠を使わない（resubmitOf）。

import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { HataFeedEmojiDraft, HataFeedEmojiRemote } from '@/utility/hatafeed-emoji-draft.js';
import { emptyEmojiDraft, isMeaningfulEmojiDraft, readEmojiDraft, removeEmojiDraft, writeEmojiDraft } from '@/utility/hatafeed-emoji-draft.js';
import type { PortalRole } from '@/utility/hatafeed-emoji-portal.js';
import { emojiChangeError } from '@/utility/hatafeed.js';
import { fixEmojiName, importEmojis, portalErrorText, portalFailure, portalNameError, remoteEmojiName, remoteLicense } from '@/utility/hatafeed-emoji-portal.js';
import { customEmojisMap } from '@/custom-emojis.js';
import { hataFeedNotify } from '@/utility/hatafeed-ui.js';
import { useHataGoesPickers } from '@/utility/hatagoes-pickers.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
const formCopy = i18n.ts._hata._hatafeed._emojiRequestForm;
const formCopyX = i18n.tsx._hata._hatafeed._emojiRequestForm;

export type HataFeedEmojiQuota = { limit: number; used: number; remaining: number; canRemote: boolean; resetAt: string | null; termsUrl: string | null };
export type HataFeedEmojiHelp = 'name' | 'category' | 'tags' | 'license' | 'local' | 'sensitive';
export type HataFeedRemoteEmoji = { id: string; name: string; host: string | null; url: string; category?: string | null; aliases?: string[]; license?: string | null };
export type HataFeedEmojiStep = 1 | 2 | 3 | 4;

export const HATAFEED_EMOJI_STEPS: readonly { step: HataFeedEmojiStep; label: string }[] = [
	{ step: 1, label: formCopy.select }, { step: 2, label: formCopy.nameCategory }, { step: 3, label: formCopy.source }, { step: 4, label: formCopy.finalCheck },
];

/** 1項目の書き方（「？」の吹き出し）。文言はキャンバスのまま */
export const HATAFEED_EMOJI_HELP: Record<HataFeedEmojiHelp, { label: string; text: string; example?: string }> = {
	name: { label: formCopy.name, text: formCopy.nameHelp, example: formCopy.nameExample },
	category: { label: formCopy.category, text: formCopy.categoryHelp },
	tags: { label: formCopy.tags, text: formCopy.tagsHelp, example: formCopy.tagsExample },
	license: { label: formCopy.licenseLabel, text: formCopy.licenseHelp },
	local: { label: formCopy.localLabel, text: formCopy.localHelp },
	sensitive: { label: formCopy.sensitive, text: formCopy.sensitiveHelp },
};

const NAME = /^[a-z0-9_]+$/u;
const MAX_TAGS = 10;
const REMOTE_PAGE = 6;
const AUTOSAVE = 400;

/** ファイル名や元の名前から、使える名前を作る（英小文字・数字・_ だけ）。 */
export function deriveEmojiName(source: string): string {
	return (source.split('/').pop()?.split('?')[0] ?? '').replace(/\.[a-z0-9]+$/iu, '').toLowerCase().replace(/[^a-z0-9_]/gu, '_').replace(/^_+|_+$/gu, '').slice(0, 64);
}

export function isEmojiName(name: string): boolean { return NAME.test(name) && name.length <= 128; }

/** 前回の申請の内容を引き継ぐ。画像が消えているときは選び直す。 */
export function emojiDraftFromRequest(request: HataFeedEmojiRequest): HataFeedEmojiDraft {
	const image = request.sourceType !== 'remote';
	return {
		...emptyEmojiDraft(),
		source: image ? 'image' : 'remote',
		file: image && request.fileId && request.imageUrl ? { id: request.fileId, name: '', url: request.imageUrl, size: null, width: null, height: null } : null,
		remote: !image && request.originalUrl ? { name: request.name, host: request.remoteHost, url: request.originalUrl } : null,
		name: request.name,
		category: request.category ?? '',
		tags: request.aliases.slice(0, MAX_TAGS),
		license: request.license ?? '',
		localOnly: request.localOnly,
		isSensitive: request.isSensitive,
	};
}

export function useHataFeedEmojiRequest(options: {
	isStaff: boolean;
	resubmit: HataFeedEmojiRequest | null;
	/** 申請でなく、直接追加する */
	manage?: boolean;
	onDone: () => void;
	/** 画像を2枚以上選んだとき（直接の追加だけ。表でまとめて確かめる） */
	onMany?: (files: Misskey.entities.DriveFile[]) => void;
}) {
	const adding = options.manage === true && options.resubmit == null;
	const pickers = useHataGoesPickers();
	const termsCopy = i18n.ts._hata._hatafeed._emojiTerms;
	const draftId = options.resubmit ? `hatafeed:emoji-resubmit:${options.resubmit.id}` : adding ? 'hatafeed:emoji:add' : `hatafeed:emoji:${options.isStaff ? 'staff' : 'member'}`;

	const form = ref<HataFeedEmojiDraft>(options.resubmit ? emojiDraftFromRequest(options.resubmit) : emptyEmojiDraft());
	const tagDraft = ref('');
	const help = ref<HataFeedEmojiHelp | null>(null);
	const done = ref(false);
	const submitting = ref(false);
	const uploading = ref(false);
	const error = ref('');
	const offer = ref<{ draft: HataFeedEmojiDraft; savedAt: number } | null>(null);
	const categories = ref<string[]>([]);
	/** リアクションに使えるロール（直接の追加だけ） */
	const roles = ref<PortalRole[]>([]);
	/** ZIP でまとめて追加（直接の追加だけ） */
	const zipMode = ref(false);

	const quota = ref<HataFeedEmojiQuota | null>(null);
	const quotaLoaded = ref(false);
	const quotaError = ref(false);
	const termsOpened = ref(false);
	const termsAccepted = ref(false);
	const termsUrl = computed(() => quota.value?.termsUrl ?? null);

	const remoteOpen = ref(false);
	const remoteQuery = ref('');
	const remoteHost = ref('');
	const remoteRows = ref<HataFeedRemoteEmoji[]>([]);
	const remotePage = ref(0);
	const remoteHasMore = ref(false);
	const remoteLoading = ref(false);
	const remoteSearched = ref(false);
	let remoteGeneration = 0;
	let closeTimer: number | undefined;
	let saveTimer: number | undefined;

	const saved = readEmojiDraft(draftId);
	if (saved && options.resubmit) form.value = { ...saved.draft, step: 1 };
	else if (saved) offer.value = saved;

	const previewUrl = computed(() => form.value.source === 'remote' ? form.value.remote?.url ?? null : form.value.file?.url ?? null);
	const nameTaken = (name: string): boolean => customEmojisMap.has(name);
	const nameMessage = computed(() => form.value.name === '' ? '' : adding ? portalNameError(form.value.name, nameTaken(form.value.name)) : isEmojiName(form.value.name) ? '' : formCopy.nameRule);
	const nameOk = computed(() => form.value.name !== '' && nameMessage.value === '');
	const nameBad = computed(() => nameMessage.value !== '');
	const categoryOk = computed(() => form.value.newCategory == null || form.value.newCategory.trim() !== '');
	const categoryLabel = computed(() => form.value.newCategory != null ? form.value.newCategory.trim() : form.value.category);
	const termsOk = computed(() => adding ? form.value.license.trim() !== '' : quotaLoaded.value && (termsUrl.value == null || (termsOpened.value && termsAccepted.value)));
	const quotaEmpty = computed(() => !adding && !options.isStaff && !options.resubmit && quota.value != null && quota.value.remaining <= 0);
	const canRemote = computed(() => adding || options.isStaff || quota.value?.canRemote === true);
	const stepOk = computed<Record<HataFeedEmojiStep, boolean>>(() => ({ 1: previewUrl.value != null && !quotaEmpty.value, 2: nameOk.value && categoryOk.value, 3: termsOk.value, 4: true }));
	const nextLocked = computed(() => !stepOk.value[form.value.step] || uploading.value);
	const canSubmit = computed(() => !submitting.value && stepOk.value[1] && stepOk.value[2] && stepOk.value[3]);
	const remotePageRows = computed(() => remoteRows.value.slice(remotePage.value * REMOTE_PAGE, (remotePage.value + 1) * REMOTE_PAGE));
	const remoteCanNext = computed(() => remoteHasMore.value || (remotePage.value + 1) * REMOTE_PAGE < remoteRows.value.length);

	const summary = computed<{ label: string; icon: HataFeedIconName; value: string; step: HataFeedEmojiStep }[]>(() => [
		{ label: formCopy.image, icon: 'photo', value: form.value.source === 'remote' ? [form.value.remote ? `:${form.value.remote.name}:` : '', form.value.remote?.host ?? ''].filter(Boolean).join('・') : form.value.file?.name || formCopy.selectedImage, step: 1 },
		{ label: formCopy.name, icon: 'letter', value: `:${form.value.name}:`, step: 2 },
		{ label: formCopy.categoryTags, icon: 'tag', value: [`${categoryLabel.value || formCopy.noCategory}${form.value.newCategory != null ? formCopy.newCategory : ''}`, form.value.tags.join(' ')].filter(Boolean).join('・'), step: 2 },
		{ label: formCopy.source, icon: 'document', value: form.value.license.trim() || formCopy.notFilled, step: 3 },
		{ label: formCopy.visibility, icon: 'globe', value: `${form.value.localOnly ? formCopy.serverOnly : formCopy.federated}${form.value.isSensitive ? formCopy.sensitiveSuffix : ''}`, step: 3 },
		adding ? { label: formCopy.rolesCanUse, icon: 'lock', value: roles.value.length ? roles.value.map(role => role.name).join('、') : formCopy.everyone, step: 3 } : { label: formCopy.termsUse, icon: 'shield', value: termsUrl.value == null ? formCopy.notSet : termsAccepted.value ? formCopy.agreed : formCopy.notAgreed, step: 3 },
	]);

	async function loadQuota(): Promise<void> {
		quotaError.value = false;
		try {
			const next = await misskeyApi('hata/feedback/emoji-quota', {}) as unknown as HataFeedEmojiQuota;
			// 規約が変わっていたら、もう一度開いてからでないと同意できない
			if (quota.value != null && next.termsUrl !== quota.value.termsUrl) resetTerms();
			quota.value = next;
			quotaLoaded.value = true;
		} catch {
			quotaLoaded.value = false;
			quotaError.value = true;
		}
	}

	function resetTerms(): void {
		termsOpened.value = false;
		termsAccepted.value = false;
	}

	async function init(): Promise<void> {
		const [list] = await Promise.all([
			(misskeyApi('hata/feedback/emoji-categories', {}) as unknown as Promise<string[]>).catch((): string[] => []),
			adding ? Promise.resolve() : loadQuota(),
		]);
		categories.value = list;
		// 前回の申請が、まだ無いカテゴリを提案していたとき
		if (form.value.newCategory == null && form.value.category && !list.includes(form.value.category)) patch({ newCategory: form.value.category, category: '' });
	}

	function patch(values: Partial<HataFeedEmojiDraft>): void {
		form.value = { ...form.value, ...values };
		error.value = '';
	}

	// ---- 書きかけ
	function saveNow(): void {
		window.clearTimeout(saveTimer);
		if (done.value || offer.value) return;
		const unchanged = options.resubmit != null && JSON.stringify({ ...form.value, step: 1 }) === JSON.stringify(emojiDraftFromRequest(options.resubmit));
		if (unchanged) removeEmojiDraft(draftId);
		else writeEmojiDraft(draftId, form.value);
	}

	watch(form, () => {
		window.clearTimeout(saveTimer);
		if (done.value || offer.value) return;
		saveTimer = window.setTimeout(saveNow, AUTOSAVE);
	}, { deep: true });

	function resumeDraft(): void {
		if (!offer.value) return;
		const draft = offer.value.draft;
		offer.value = null;
		// 規約の同意は残していないので、最終確認まで進んでいても出典の手順から
		form.value = { ...draft, step: draft.step === 4 ? 3 : draft.step };
		if (draft.newCategory == null && draft.category && categories.value.length > 0 && !categories.value.includes(draft.category)) patch({ newCategory: draft.category, category: '' });
	}

	function dismissDraft(): void {
		offer.value = null;
		removeEmojiDraft(draftId);
	}

	let left = false;

	/** 閉じるとき。書きかけがあれば残したことを知らせる（閉じるボタンと片付けの両方から呼ばれるので1回だけ） */
	function leave(): void {
		if (left) return;
		left = true;
		saveNow();
		if (!done.value && !offer.value && isMeaningfulEmojiDraft(form.value) && readEmojiDraft(draftId)) hataFeedNotify(formCopy.draftSaved);
	}

	// ---- 画像
	function useFile(file: Misskey.entities.DriveFile): void {
		patch({
			source: 'image',
			file: { id: file.id, name: file.name, url: file.url, size: file.size, width: file.properties.width ?? null, height: file.properties.height ?? null },
			name: form.value.name || (adding ? fixEmojiName(deriveEmojiName(file.name), nameTaken) : deriveEmojiName(file.name)),
		});
	}

	/** 1枚ならそのまま、2枚以上なら表でまとめて確かめる */
	function useFiles(files: readonly Misskey.entities.DriveFile[]): void {
		if (files.length === 0) return;
		if (files.length === 1 || !adding || !options.onMany) useFile(files[0]);
		else options.onMany([...files]);
	}

	async function pickDrive(): Promise<void> {
		if (quotaEmpty.value || uploading.value) return;
		useFiles(await pickers.selectDriveFiles({ multiple: adding }).catch(() => []));
	}

	async function upload(...files: File[]): Promise<void> {
		if (quotaEmpty.value || uploading.value || files.length === 0) return;
		const images = (adding ? files : files.slice(0, 1)).filter(file => file.type.startsWith('image/'));
		if (images.length === 0) { error.value = formCopy.chooseImageFile; return; }
		uploading.value = true;
		error.value = '';
		try {
			const { uploadFile } = await import('@/utility/drive.js');
			const uploaded: Misskey.entities.DriveFile[] = [];
			for (const file of images) uploaded.push(await uploadFile(file, { name: file.name }).filePromise);
			useFiles(uploaded);
		} catch {
			error.value = formCopy.couldNotUpload;
		} finally {
			uploading.value = false;
		}
	}

	async function chooseAndUpload(): Promise<void> {
		if (quotaEmpty.value || uploading.value) return;
		const os = await import('@/os.js');
		await upload(...await os.chooseFileFromPc({ multiple: adding }).catch(() => []) as File[]);
	}

	function unpick(): void { patch({ file: null }); }

	function setSource(source: 'image' | 'remote' | 'zip'): void {
		if (source === 'remote' && !canRemote.value) return;
		zipMode.value = adding && source === 'zip';
		if (source === 'zip') return;
		patch({ source });
		if (source === 'remote' && !remoteSearched.value) void searchRemote(true);
	}

	async function searchRemote(reset: boolean): Promise<void> {
		const request = ++remoteGeneration;
		remoteLoading.value = true;
		remoteSearched.value = true;
		try {
			const query = { query: remoteQuery.value.trim() || null, host: remoteHost.value.trim() || null };
			const last = remoteRows.value.at(-1);
			const rows = await misskeyApi((adding ? 'admin/emoji/list-remote' : 'hata/feedback/remote-emojis') as 'hata/feedback/remote-emojis', { ...query, limit: REMOTE_PAGE + 1, ...(reset || !last ? {} : { untilId: last.id }) } as never) as unknown as HataFeedRemoteEmoji[];
			if (request !== remoteGeneration) return;
			remoteHasMore.value = rows.length > REMOTE_PAGE;
			remoteRows.value = [...(reset ? [] : remoteRows.value), ...rows.slice(0, REMOTE_PAGE)];
			if (reset) remotePage.value = 0;
		} catch {
			if (request === remoteGeneration && reset) { remoteRows.value = []; remoteHasMore.value = false; }
		} finally {
			if (request === remoteGeneration) remoteLoading.value = false;
		}
	}

	async function nextRemote(): Promise<void> {
		if (remoteLoading.value) return;
		if ((remotePage.value + 1) * REMOTE_PAGE >= remoteRows.value.length && remoteHasMore.value) await searchRemote(false);
		if ((remotePage.value + 1) * REMOTE_PAGE < remoteRows.value.length) remotePage.value++;
	}

	function previousRemote(): void { if (remotePage.value > 0) remotePage.value--; }

	function toggleRemoteSearch(): void {
		window.clearTimeout(closeTimer);
		remoteOpen.value = !remoteOpen.value;
	}

	/** 検索の欄からフォーカスが外れたら、.12 秒後に閉じる（キャンバス）。言葉が入っているあいだは閉じない */
	function blurRemoteSearch(): void {
		window.clearTimeout(closeTimer);
		closeTimer = window.setTimeout(() => { if (!remoteQuery.value.trim() && !remoteHost.value.trim()) remoteOpen.value = false; }, 120);
	}

	function pickRemote(row: HataFeedRemoteEmoji): void {
		const remote: HataFeedEmojiRemote = { name: row.name, host: row.host, url: row.url, ...(adding ? { id: row.id } : {}) };
		const known = row.category != null && categories.value.includes(row.category);
		patch({
			source: 'remote', remote, name: adding ? nameTaken(row.name) ? remoteEmojiName(row, nameTaken) : row.name : deriveEmojiName(row.name),
			...(adding ? { license: remoteLicense({ license: row.license ?? null, host: row.host }) } : {}),
			...(known ? { category: row.category!, newCategory: null } : {}),
			...(row.aliases?.length ? { tags: [...new Set(row.aliases.map(item => item.trim()).filter(Boolean))].slice(0, MAX_TAGS) } : {}),
		});
	}

	// ---- 名前と分類
	function addTags(): void {
		const added = tagDraft.value.trim().split(/\s+/u).filter(Boolean).map(item => item.slice(0, 128));
		patch({ tags: [...new Set([...form.value.tags, ...added])].slice(0, MAX_TAGS) });
		tagDraft.value = '';
	}

	function removeTag(tag: string): void { patch({ tags: form.value.tags.filter(item => item !== tag) }); }

	function toggleHelp(key: HataFeedEmojiHelp): void { help.value = help.value === key ? null : key; }

	// ---- 手順
	function go(step: HataFeedEmojiStep): void {
		if (step > form.value.step) return;
		help.value = null;
		patch({ step });
	}

	function back(): void { if (form.value.step > 1) go((form.value.step - 1) as HataFeedEmojiStep); }

	function next(): void {
		if (nextLocked.value || form.value.step === 4) return;
		if (tagDraft.value.trim()) addTags();
		help.value = null;
		patch({ step: (form.value.step + 1) as HataFeedEmojiStep });
	}

	/** 直接追加する。できたら、申請のときと同じように続ける */
	async function add(more: boolean): Promise<void> {
		submitting.value = true;
		error.value = '';
		const value = form.value;
		const values = { name: value.name, category: categoryLabel.value || null, aliases: value.tags, license: value.license.trim() || null, isSensitive: value.isSensitive, localOnly: value.localOnly, roleIdsThatCanBeUsedThisEmojiAsReaction: roles.value.map(role => role.id) };
		try {
			if (value.source === 'image') {
				await misskeyApi('admin/emoji/add', { ...values, fileId: value.file!.id });
			} else {
				const [result] = await importEmojis(null, [{ key: 'one', remoteEmojiId: value.remote!.id, ...values, overwrite: false }]);
				if (!result.ok) throw portalFailure(result.error);
			}
			removeEmojiDraft(draftId);
			window.clearTimeout(saveTimer);
			options.onDone();
			done.value = !more;
			if (more) {
				hataFeedNotify(formCopyX.added({ name: value.name }));
				restart();
			}
		} catch (failure) {
			const code = (failure as { code?: string } | null)?.code;
			if (code === 'DUPLICATE_NAME') patch({ step: 2 });
			if (code === 'NO_SUCH_FILE' || code === 'NOT_FOUND') patch({ step: 1 });
			error.value = portalErrorText(failure, formCopy.couldNotAdd);
		} finally {
			submitting.value = false;
		}
	}

	async function submit(more: boolean): Promise<void> {
		if (!canSubmit.value) return;
		if (adding) { await add(more); return; }
		submitting.value = true;
		error.value = '';
		const value = form.value;
		try {
			await misskeyApi('hata/feedback/emoji-requests/create', {
				name: value.name,
				category: categoryLabel.value || null,
				aliases: value.tags,
				license: value.license.trim() || null,
				localOnly: value.localOnly,
				isSensitive: value.isSensitive,
				sourceType: value.source,
				fileId: value.source === 'image' ? value.file?.id ?? null : null,
				originalUrl: value.source === 'remote' ? value.remote?.url ?? null : null,
				remoteHost: value.source === 'remote' ? value.remote?.host ?? null : null,
				termsAccepted: termsUrl.value != null && termsAccepted.value,
				termsUrl: termsUrl.value,
				...(options.resubmit ? { resubmitOf: options.resubmit.id } : {}),
			} as never);
			removeEmojiDraft(draftId);
			window.clearTimeout(saveTimer);
			options.onDone();
			done.value = !more;
			void loadQuota();
			if (more) {
				hataFeedNotify(formCopyX.requested({ name: value.name }));
				restart();
			}
		} catch (failure) {
			const code = (failure as { code?: string } | null)?.code;
			if (code === 'EMOJI_REQUEST_TERMS_REQUIRED') {
				resetTerms();
				await loadQuota();
				patch({ step: 3 });
				error.value = termsCopy.changed;
			} else if (code === 'HATAFEED_EMOJI_QUOTA_EXCEEDED') {
				await loadQuota();
				error.value = formCopy.quotaUsed;
			} else if (code === 'HATAFEED_EMOJI_ALREADY_RESUBMITTED') {
				error.value = formCopy.alreadyResubmitted;
			} else {
				error.value = emojiChangeError(failure);
			}
		} finally {
			submitting.value = false;
		}
	}

	/** 続けて申請する。取得元・カテゴリ・規約の同意はそのまま、画像と名前などは空にする */
	function restart(): void {
		done.value = false;
		tagDraft.value = '';
		form.value = { ...emptyEmojiDraft(), source: form.value.source, category: form.value.category };
		roles.value = [];
	}

	onBeforeUnmount(() => {
		window.clearTimeout(closeTimer);
		window.clearTimeout(saveTimer);
	});

	return reactive({
		isStaff: options.isStaff, resubmit: options.resubmit, adding, zipMode, roles, nameMessage,
		form, tagDraft, help, done, submitting, uploading, error, offer, categories,
		quota, quotaLoaded, quotaError, quotaEmpty, canRemote, termsUrl, termsOpened, termsAccepted,
		remoteOpen, remoteQuery, remoteHost, remoteRows, remotePageRows, remotePage, remoteCanNext, remoteLoading, remoteSearched,
		previewUrl, nameOk, nameBad, categoryOk, categoryLabel, stepOk, nextLocked, canSubmit, summary,
		init, loadQuota, patch, resumeDraft, dismissDraft, leave, pickDrive, upload, chooseAndUpload, unpick, setSource,
		searchRemote, nextRemote, previousRemote, toggleRemoteSearch, blurRemoteSearch, pickRemote, addTags, removeTag, toggleHelp, go, back, next, submit, restart,
	});
}

export type HataFeedEmojiRequestState = ReturnType<typeof useHataFeedEmojiRequest>;
