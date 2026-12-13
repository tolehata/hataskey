/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: ノートを削除するときの、コンカレントの写しの扱い。
// 写しの対応は Hataskey のサーバーにあるので、ここは API を呼ぶだけ。コンカレントへの削除は、つないでいる端末の crosspost-queue.ts が行う。
import type * as Misskey from 'cherrypick-js';
import { concrntState } from './runtime.js';
import { cancelConcrntCrosspost, kickConcrntQueue } from './crosspost-queue.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
const copy = i18n.ts._hata._concrnt._copyDelete;

export type ConcrntCopyDeleteChoice = 'both' | 'hataskey' | 'cancel' | 'none';
type Copy = Misskey.entities.HataConcrntCopiesShowResponse;

/** 写しの有無は、短い間だけ覚える（メニューを開くたびに API を呼ばない）。削除や写しの変更のあとは忘れる。 */
const CACHE_MS = 30 * 1000;
const cache = new Map<string, { at: number; copy: Promise<Copy | null> }>();

export function forgetConcrntCopy(noteId?: string): void {
	if (noteId == null) cache.clear();
	else cache.delete(noteId);
}

/** ノートの写しの対応。無ければ null。取れなかったときも null（いまの確認をそのまま出す）。 */
export function findConcrntCopy(noteId: string): Promise<Copy | null> {
	const cached = cache.get(noteId);
	if (cached && Date.now() - cached.at < CACHE_MS) return cached.copy;
	const request = Promise.resolve(misskeyApi('hata/concrnt/copies/show', { noteId })).then(result => result ?? null, () => null);
	cache.set(noteId, { at: Date.now(), copy: request });
	return request;
}

/** この端末で、まだ送れていない同時投稿（待ち・失敗）があるか。取り消せるのはこの種類だけ。 */
function hasWaitingCrosspost(noteId: string): boolean {
	return concrntState.operations.some(operation => operation.type === 'crosspost' && operation.crosspost?.noteId === noteId
		&& !operation.crosspost.messageUri && (operation.status === 'waiting' || operation.status === 'failed'));
}

/** いまコンカレントに接続していて、その写しのアカウントと同じか（違えば署名できず、この端末は消せない）。 */
function isConnectedFor(ccid?: string): boolean {
	return concrntState.status === 'connected' && concrntState.connection != null && (ccid == null || concrntState.connection.ccid === ccid);
}

/**
 * ノートを削除する前の確認。写しも待ちも無ければ 'none'（呼ぶ側はいまの確認をそのまま出す）。
 * あれば、両方から削除・Hataskeyのみ削除・キャンセルを選ぶ窓を出す。
 */
export async function askConcrntCopyDelete(noteId: string, kind: 'delete' | 'deleteAndEdit'): Promise<ConcrntCopyDeleteChoice> {
	const found = await findConcrntCopy(noteId);
	// すでに削除を頼んである写しは、もう一度は聞かない。
	const existing = found && found.state !== 'delete-requested' ? found : null;
	const pending = existing == null && hasWaitingCrosspost(noteId);
	if (!existing && !pending) return 'none';
	const { default: Dialog } = await import('@/components/concrnt/ConcrntCopyDeleteDialog.vue');
	return new Promise<ConcrntCopyDeleteChoice>(resolve => {
		const { dispose } = os.popup(Dialog, { kind, connected: isConnectedFor(existing?.ccid), pending }, {
			done: choice => resolve(choice),
			closed: () => { resolve('cancel'); dispose(); },
		});
	});
}

function errorCode(error: unknown): string | undefined {
	return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
}

/** 写しの削除を頼み、つないでいれば削除を始める。つないでいない端末では、つないでいる端末が次に開いたときに削除される。 */
async function requestDeletion(noteId: string): Promise<'requested' | 'none'> {
	let ccid: string | undefined;
	try {
		ccid = (await misskeyApi('hata/concrnt/copies/request-delete', { noteId }))?.ccid;
	} catch (error) {
		if (errorCode(error) === 'NO_SUCH_COPY') return 'none';
		os.toast(copy.requestFailed);
		return 'none';
	} finally {
		forgetConcrntCopy(noteId);
	}
	if (isConnectedFor(ccid)) void kickConcrntQueue();
	else os.toast(copy.offline);
	return 'requested';
}

/**
 * ノートを削除できたあとに呼ぶ（notes/delete が成功してから）。ここの失敗は投げない（ノートはもう消えている）。
 * both：待ちの同時投稿があれば取り消し、写しがあれば削除を頼む。hataskey：写しを残すと記録する。
 */
export async function afterNoteDeleted(noteId: string, choice: 'both' | 'hataskey'): Promise<void> {
	if (choice === 'both') {
		await cancelConcrntCrosspost(noteId).catch(() => false);
		await requestDeletion(noteId);
		return;
	}
	try {
		await misskeyApi('hata/concrnt/copies/keep', { noteId });
	} catch (error) {
		if (errorCode(error) !== 'NO_SUCH_COPY') os.toast(copy.requestFailed);
	} finally {
		forgetConcrntCopy(noteId);
	}
}

/** Hataskey のノートは残し、コンカレントの投稿だけを削除する（元に戻せないので確認を出す）。 */
export async function deleteConcrntCopyOnly(noteId: string): Promise<void> {
	const { canceled } = await os.confirm({ type: 'warning', title: copy.menuTitle, text: copy.menuText, okText: copy.delete });
	if (canceled) return;
	await requestDeletion(noteId);
}
