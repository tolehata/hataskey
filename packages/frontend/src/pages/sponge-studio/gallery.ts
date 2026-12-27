/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, onBeforeUnmount, onMounted, ref, shallowReactive, watch } from 'vue';
import type { Endpoints } from 'misskey-js';
import type { createStudio } from './studio.js';
import { ownPhoto } from './editor.js';
import { packMold, playMold, stillFrame } from './gallery-frame.js';
import { makeMold } from './mold.js';
import { World } from './physics.js';
import { hasSurface } from './surface.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { misskeyApi } from '@/utility/misskey-api.js';

type Card = Endpoints['hata/sponge/list']['res'][number];
type Detail = Endpoints['hata/sponge/show']['res'];
type Review = Endpoints['hata/sponge/admin/list']['res'][number];
type RecordDetail = Endpoints['hata/sponge/admin/show']['res'];
type Decision = Endpoints['hata/sponge/admin/moderate']['req']['action'];
type Action = Decision | 'report' | 'withdraw';
type Page = 'list' | 'detail' | 'play' | 'preview' | 'review' | 'manage' | 'confirm';
type Studio = ReturnType<typeof createStudio>;
const limit = 12;
const copy = i18n.locale._hata._games._sponge;

function errorCode(error: unknown) {
	return typeof error === 'object' && error && 'code' in error ? error.code : '';
}

function forbidden(error: unknown) {
	return ['SPONGE_FORBIDDEN', 'CREDENTIAL_REQUIRED', 'AUTHENTICATION_FAILED', 'YOUR_ACCOUNT_SUSPENDED', 'YOUR_ACCOUNT_MOVED',
		'ACCESS_DENIED', 'ROLE_PERMISSION_DENIED'].includes(String(errorCode(error)));
}

function knownMessage(error: unknown) {
	if (forbidden(error)) return copy.workForbidden;
	switch (errorCode(error)) {
		case 'SPONGE_NOT_FOUND':
		case 'SPONGE_VIEW_ONLY': return copy.workMissing;
		case 'SPONGE_CONFLICT':
		case 'SPONGE_INVALID_STATE': return copy.workChanged;
		case 'SPONGE_INVALID_MOLD': return copy.moldRejected;
		case 'SPONGE_INVALID':
		case 'INVALID_PARAM': return copy.workInvalid;
		case 'SPONGE_TOO_MANY_WORKS': return copy.workLimit;
		case 'RATE_LIMIT_EXCEEDED': return copy.galleryWait;
		default: return undefined;
	}
}

function allowedActions(record: RecordDetail | null): Decision[] {
	if (!record?.frame || !['public', 'hidden'].includes(record.status)) return [];
	const actions: Decision[] = [record.status === 'public' ? 'hide' : 'restore', 'delete'];
	if (record.pendingReports > 0) actions.unshift('dismiss');
	return actions;
}

function validText(text: string, max: number) {
	return !!text.trim() && !text.includes('\0') && Array.from(text.trim()).length <= max;
}

export function useGallery(app: Studio) {
	const original = app.world.mold;
	const own = ownPhoto(original);
	const account = computed(() => $i && !$i.isSuspended && !$i.host ? $i.id : null);
	const owner = account.value;
	const role = computed(() => !!(account.value && ($i?.isModerator || $i?.isAdmin)));
	const denied = ref(false);
	const staff = computed(() => role.value && !denied.value);
	const ui = shallowReactive({
		page: 'list' as Page,
		posts: [] as Card[],
		reviews: [] as Review[],
		detail: null as Detail | null,
		trial: null as Pick<Card, 'title' | 'author'> | null,
		record: null as RecordDetail | null,
		pendingOnly: false,
		more: false,
		loading: false,
		saving: false,
		checking: false,
		error: '',
		revealed: false,
		title: '',
		access: 'view' as Card['access'],
		sensitive: false,
		preview: null as ReturnType<typeof packMold> | null,
		previewReady: false,
		action: null as Action | null,
		reason: '',
	});
	const canPublish = computed(() => !!own && !!account.value && account.value === owner && !$i?.movedTo);
	const mine = computed(() => !!account.value && account.value === ui.detail?.author.id);
	const privatePage = computed(() => ui.page === 'manage' || ui.page === 'review' || !!ui.record);
	const decisions = computed(() => allowedActions(ui.record));
	const target = computed(() => ui.record ?? ui.detail);
	const confirmable = computed(() => {
		if (ui.saving || !account.value || ui.loading || ui.checking) return false;
		if (ui.page === 'preview') return canPublish.value && ui.previewReady && !!ui.preview && validText(ui.title, 60);
		if (ui.page !== 'confirm' || !ui.action || !target.value) return false;
		if (ui.action === 'withdraw') return mine.value;
		if (!validText(ui.reason, 400)) return false;
		if (ui.action === 'report') return !mine.value && !!ui.detail;
		return staff.value && decisions.value.includes(ui.action);
	});
	const covered = (work: Pick<Card, 'isSensitive'>) =>
		prefer.s.nsfw !== 'ignore' && (prefer.s.nsfw !== 'respect' || work.isSensitive);
	const visible = computed(() => !!target.value && (ui.revealed || !covered(target.value)));
	let epoch = 0;
	let read: AbortController | undefined;
	let write: AbortController | undefined;
	let completed: { notice: string; error: string } | undefined;
	let selected = '';
	let fromDetail = false;
	let reload = false;
	let closed = false;

	function invalidate() {
		epoch++;
		read?.abort();
		read = undefined;
		ui.loading = false;
	}

	function forgetWrite() {
		write?.abort();
		write = undefined;
		completed = undefined;
		ui.saving = false;
	}

	function current(id: number) {
		return id === epoch && app.displayed && !app.signal.aborted && !closed;
	}

	function clearView() {
		if (app.mode === 'view' || app.mode === 'try') {
			app.leave();
			// 再描画が止まる非表示時でも、閲覧していた画像を WebGL の背面に残さない。
			if (app.gpuReady) app.scene.render();
		}
	}

	function reset(page: Page) {
		invalidate();
		clearView();
		app.tell('');
		ui.page = page;
		ui.checking = false;
		ui.error = '';
		ui.more = false;
		ui.posts = [];
		ui.reviews = [];
		ui.detail = null;
		ui.trial = null;
		ui.record = null;
		ui.revealed = false;
		ui.action = null;
		ui.reason = '';
		ui.title = '';
		ui.preview = null;
		ui.previewReady = false;
		app.focus('.exhibitBack');
	}

	function exit() {
		if (closed) return;
		closed = true;
		forgetWrite();
		reset('list');
		app.leave();
		if (app.gpuReady) app.scene.render();
		app.focus('.gallery');
	}

	function onDeactivate() {
		if (app.signal.aborted || closed) return;
		// 非表示のペインで管理履歴や鑑賞データを保持しない。再表示時は通常一覧から。
		if (ui.page === 'preview' && !ui.saving) return;
		reset('list');
		reload = true;
	}

	function onPause() {
		// 別ウィンドウに移った瞬間に運営の取得を無効化する。復帰前に届いた結果も採用しない。
		if (app.active || !app.displayed || !privatePage.value || closed) return;
		if (ui.saving) {
			onDeactivate();
			return;
		}
		if (ui.loading && ui.page === 'manage') ui.record = null;
		invalidate();
		ui.checking = true;
	}

	function onResume() {
		if (closed || !app.active) return;
		if (reload) {
			// 送信より先に古い一覧を受け取らない。待っている間も工房に戻れる。
			if (ui.saving) return;
			reload = false;
			list();
			if (completed) {
				ui.error = completed.error;
				app.tell(completed.notice);
				completed = undefined;
			}
		} else if (ui.checking && staff.value) {
			if (ui.page === 'review') review();
			else if (!ui.record) inspect(selected);
			else {
				// 取得済みの記録と入力欄は、軽い運営 API で再認証できるまで隠す。
				load(signal => misskeyApi('hata/sponge/admin/list', { limit: 1 }, undefined, signal), () => {
					ui.checking = false;
				});
			}
		}
	}

	function onKey(event: KeyboardEvent) {
		if (event.key !== 'Escape' || event.repeat || event.isComposing) return;
		event.preventDefault();
		back();
	}

	const handlers = { onDeactivate, onPause, onResume, onKey };

	function showWorld(mode: 'view' | 'try', world: World | ReturnType<typeof stillFrame>) {
		const play = mode === 'try';
		app.enter(mode, { camera: true, play, wet: play, renew: play });
		Object.assign(app, handlers);
		app.setWorld(world);
		if (app.gpuReady) app.scene.render();
		app.focus('.exhibitBack');
	}

	function fail(error: unknown, saving = false) {
		const code = errorCode(error);
		const reason = knownMessage(error);
		if (forbidden(error)) {
			if (privatePage.value) denied.value = true;
			if (ui.page === 'list') reset('list');
			else list();
		} else if (ui.checking || code === 'SPONGE_NOT_FOUND' || code === 'SPONGE_VIEW_ONLY') {
			list();
		} else if (code === 'SPONGE_CONFLICT' || code === 'SPONGE_INVALID_STATE') {
			if (staff.value && ui.record) inspect(ui.record.id);
			else list();
		} else if (saving && ui.page === 'preview' && reason === undefined) {
			// 応答だけ失われて公開済みの可能性がある。同じ見本から再送させず一覧を確認できるようにする。
			list();
		}
		ui.error = reason ?? (saving ? copy.galleryWriteError : copy.galleryError);
	}

	// 一度に読み込むページは一つ。fetch の中断と世代の両方で、遅れて返った結果を捨てる。
	async function load<T>(request: (signal: AbortSignal) => Promise<T>, accept: (result: T) => void) {
		invalidate();
		if (!current(epoch)) return;
		const id = epoch;
		read = new AbortController();
		ui.loading = true;
		ui.error = '';
		try {
			const result = await request(read.signal);
			if (current(id)) accept(result);
		} catch (error) {
			// 送信後の一覧更新まで失敗しても、再送前の確認を促す案内を優先する。
			if (ui.page === 'list' && ui.error === copy.galleryWriteError) return;
			if (current(id)) fail(error);
		} finally {
			if (current(id)) {
				read = undefined;
				ui.loading = false;
			}
		}
	}

	function list(more = false) {
		if (!more) reset('list');
		const untilId = ui.posts.at(-1)?.id;
		load(signal => misskeyApi('hata/sponge/list', { limit, untilId }, undefined, signal), rows => {
			ui.posts = ui.posts.concat(rows);
			ui.more = rows.length === limit;
		});
	}

	function review(more = false) {
		if (!staff.value) return;
		if (!more) reset('review');
		const untilId = ui.reviews.at(-1)?.id;
		load(signal => misskeyApi('hata/sponge/admin/list', {
			limit, untilId, pendingOnly: ui.pendingOnly,
		}, undefined, signal), rows => {
			ui.reviews = ui.reviews.concat(rows);
			ui.more = rows.length === limit;
		});
	}

	function inspect(id: string, more = false) {
		if (!staff.value) return;
		selected = id;
		const previous = ui.record;
		if (!more) {
			if (ui.page === 'review' || ui.page === 'detail') fromDetail = ui.page === 'detail';
			reset('manage');
		}
		const untilRevision = more ? previous?.nextUntilRevision : null;
		load(signal => misskeyApi('hata/sponge/admin/show', untilRevision ? { id, untilRevision } : { id }, undefined, signal), data => {
			if (more && previous && previous.revision !== data.revision) {
				inspect(id);
				ui.error = copy.workChanged;
				return;
			}
			ui.record = more && previous ? { ...data, events: [...previous.events, ...data.events] } : data;
			ui.more = data.nextUntilRevision !== null;
		});
	}

	function display() {
		clearView();
		if (!ui.detail || !visible.value) return;
		try {
			showWorld('view', stillFrame(ui.detail.frame));
		} catch (error) {
			clearView();
			ui.detail = null;
			fail(error);
		}
	}

	function reveal() {
		ui.revealed = !ui.revealed;
		if (ui.page === 'detail') display();
	}

	function detail(id: string) {
		selected = id;
		reset('detail');
		load(signal => misskeyApi('hata/sponge/show', { id }, undefined, signal), data => {
			ui.detail = data;
			display();
		});
	}

	function play() {
		if (ui.page !== 'detail' || !visible.value || ui.detail?.access !== 'play') return;
		const { id, isSensitive } = ui.detail;
		reset('play');
		load(signal => misskeyApi('hata/sponge/play', { id }, undefined, signal), data => {
			if (data.access !== 'play' || data.id !== id || data.isSensitive !== isSensitive) {
				detail(id);
				return;
			}
			const world = new World(playMold(data.mold), { floor: true });
			ui.trial = { title: data.title, author: data.author };
			showWorld('try', world);
		});
	}

	function preview() {
		if (!canPublish.value || !own || ui.page !== 'list') return;
		reset('preview');
		ui.sensitive = own.isSensitive;
		ui.access = 'view';
		try {
			const packed = packMold(original);
			if (!hasSurface(playMold(packed))) throw new RangeError();
			ui.preview = packed;
		} catch {
			ui.error = copy.moldRejected;
		}
	}

	function confirm(action: Action) {
		if (ui.loading || ui.saving || ui.checking || !account.value) return;
		if (action === 'report' || action === 'withdraw') {
			if (!ui.detail || (action === 'withdraw') !== mine.value) return;
		} else if (!staff.value || !decisions.value.includes(action)) return;
		invalidate();
		clearView();
		ui.page = 'confirm';
		ui.action = action;
		ui.error = '';
		ui.reason = '';
		ui.more = false;
		app.focus('.exhibitBack');
	}

	async function submit() {
		if (!confirmable.value || !current(epoch) || !app.active) return;
		const id = epoch;
		const author = account.value;
		const moderation = !!ui.record;
		const controller = new AbortController();
		write = controller;
		ui.saving = true;
		ui.error = '';
		// サーバー側の処理完了は中断だけでは判断できない。再送せず、結果不明と伝える。
		const timer = globalThis.setTimeout(() => {
			controller.abort();
			finish('');
		}, 30_000);
		controller.signal.addEventListener('abort', () => globalThis.clearTimeout(timer), { once: true });

		function finish(notice: string, error?: unknown) {
			if (write !== controller) return;
			globalThis.clearTimeout(timer);
			write = undefined;
			ui.saving = false;
			if (closed || app.signal.aborted || author !== account.value) return;
			if (reload) {
				if (moderation && forbidden(error)) denied.value = true;
				completed = { notice, error: notice ? '' : knownMessage(error) ?? copy.galleryWriteError };
				onResume();
				return;
			}
			if (!current(id)) return;
			if (!notice) {
				fail(error, true);
				return;
			}
			if (ui.action === 'report' && ui.detail) detail(ui.detail.id);
			else if (ui.record && staff.value) inspect(ui.record.id);
			else list();
			app.tell(notice);
		}

		try {
			if (ui.page === 'preview' && ui.preview) {
				await misskeyApi('hata/sponge/publish', {
					...ui.preview, title: ui.title.trim(), access: ui.access, isSensitive: ui.sensitive,
				}, undefined, controller.signal);
				finish(copy.publishedWork);
			} else if (ui.action === 'withdraw' && ui.detail) {
				await misskeyApi('hata/sponge/withdraw', { id: ui.detail.id }, undefined, controller.signal);
				finish(copy.workWithdrawn);
			} else if (ui.action === 'report' && ui.detail) {
				await misskeyApi('hata/sponge/report', { id: ui.detail.id, reason: ui.reason.trim() }, undefined, controller.signal);
				finish(copy.reportSent);
			} else if (ui.record && staff.value && ui.action && ui.action !== 'report' && ui.action !== 'withdraw') {
				await misskeyApi('hata/sponge/admin/moderate', {
					id: ui.record.id, expectedRevision: ui.record.revision, action: ui.action, reason: ui.reason.trim(),
				}, undefined, controller.signal);
				finish(copy.actionSaved);
			}
		} catch (error) {
			finish('', error);
		}
	}

	function back() {
		if (ui.saving && ui.page !== 'list') return;
		switch (ui.page) {
			case 'list':
			case 'play':
				exit();
				break;
			case 'confirm':
				if (ui.record) inspect(ui.record.id);
				else detail(selected);
				break;
			case 'manage':
				if (fromDetail) detail(selected);
				else review();
				break;
			default: list();
		}
	}

	function refresh(more = false) {
		if (ui.loading || ui.saving) return;
		switch (ui.page) {
			case 'list': list(more); break;
			case 'review': review(more); break;
			case 'manage': inspect(selected, more); break;
			case 'detail':
			case 'play':
				detail(selected);
				break;
		}
	}

	watch([account, role], ([id, moderator], [previous]) => {
		if (closed || app.signal.aborted) return;
		denied.value = false;
		if (id !== previous || (!moderator && privatePage.value)) {
			forgetWrite();
			reload = !app.displayed;
			ui.pendingOnly = false;
			list();
			ui.error = copy.workForbidden;
		}
	}, { flush: 'sync' });

	watch(() => prefer.s.nsfw, () => {
		if (closed || app.signal.aborted) return;
		ui.revealed = false;
		if (ui.page === 'play') list();
		else if (ui.page === 'detail' && ui.detail) display();
	}, { flush: 'sync' });

	onMounted(() => {
		app.setWorld(new World(makeMold()));
		Object.assign(app, handlers);
		if (app.displayed) list();
		else reload = true;
	});
	onBeforeUnmount(() => {
		closed = true;
		forgetWrite();
		invalidate();
	});

	return { ui, account, staff, canPublish, mine, decisions, target, confirmable, covered, visible,
		review, inspect, reveal, detail, play, preview, confirm, submit, back, refresh };
}
