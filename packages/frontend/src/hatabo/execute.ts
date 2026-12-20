/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { misskeyApi } from '@/utility/misskey-api.js';
import { batchSize } from './ja/requests.js';
import { copy, digest, matchEdits, result } from './core.js';
import type { Answer, Effect, Intent, Mode, Mutation, Receipt, Request, Result } from './types.js';

// slot は今回の書き込みを区別する番号。依頼を編集した後の対象は書き込み結果の ID で追跡する。
type Origin = Request & { binding?: { target?: string }; blocked?: boolean };
export type WorkItem = Origin & { slot: number; previous?: Receipt };

// 履歴を読み直した場合、予定・タスクの作成時と同じ内容なら控えの照合値で対象を復元できる。
async function restoredTarget(prior: Origin, receipts: Receipt[]) {
	const kind = prior.intent.kind;
	if (!['task', 'event', 'folder'].includes(kind) || (prior.intent.verb ?? 'create') !== 'create') return;
	const fingerprint = await digest([kind + '.create', { ...prior.intent, targetId: undefined }]);
	const matches = new Set(receipts.filter(r => r.digest === fingerprint && r.kind === kind + '.create').map(r => r.target));
	return matches.size === 1 ? [...matches][0] : undefined;
}

export async function attachPrior(current: Request[], previous: Receipt[], initial: Origin[]): Promise<WorkItem[]> {
	const { pairs } = matchEdits(initial, current);
	const used = new Set<string>();
	const work: WorkItem[] = [];
	// 名前の補足を待つ段階で全件分の位置を確保する。確定済みの操作や後続の依頼を採番し直さない。
	let slot = 0;
	for (const request of current) {
		const item: WorkItem = { ...request, slot, binding: {} };
		slot += request.intent.kind === 'taskNames' ? request.intent.count ?? 1 : 1;
		if (slot > batchSize) return [{ raw: '', slot: 0, intent: { kind: 'tooMany' } }];
		work.push(item);
		const prior: Origin | undefined = pairs.get(request);
		const kind = request.intent.kind;
		const group = previous.filter(r => r.kind.split('.')[0] === kind && r.state !== 'failed');
		if (prior?.blocked || group.some(r => r.state === 'claimed') ||
			(kind === 'template' && request.intent.verb === 'use' &&
				previous.some(r => r.state !== 'failed' && (r.kind === 'event.create' || r.kind === 'task.create')))) {
			item.blocked = true;
			continue;
		}
		if (!group.length && !prior?.binding?.target) continue;
		const target = prior?.binding ? prior.binding.target : prior && await restoredTarget(prior, group);
		const receipt = target && group.find(r => r.target === target);
		if (receipt && !used.has(kind + ':' + target)) {
			used.add(kind + ':' + target);
			item.previous = receipt;
			item.binding = { target };
		} else if (target || group.some(r => r.kind.endsWith('.create') || r.kind.endsWith('.edit'))) {
			// 複数候補、取消し済み、控えの欠落を新規作成にすり替えない。
			item.blocked = true;
		}
	}
	return work;
}

const editable = new Set(['task', 'event', 'meal', 'note', 'issue', 'log', 'book', 'subject', 'goal', 'media', 'session', 'memo', 'bookmark', 'recipe', 'folder']);
export function correctPrior(d: Intent, item: WorkItem): Intent | Result {
	if (item.blocked || item.previous?.state === 'claimed') return result(copy.previousUnknown);
	const previous = item.previous;
	if (!previous || (d.verb ?? 'create') !== 'create' || d.list) return d;
	if (!editable.has(d.kind) || !previous.target || !['create', 'edit'].includes(previous.kind.split('.')[1])) return result(copy.already);
	return { ...d, verb: 'edit', targetId: previous.target, match: undefined };
}

export function needsReview(change: Mutation, mode: Mode, editing = false) {
	if (editing || mode !== 'auto' || change.danger || change.confirm) return true;
	return !/^(?:(?:task|subtask|folder|favoriteFolder|event|meal|log|subject|book|session|media|goal|memo|bookmark)\.(?:create|edit|complete|reopen|progress|restore)|(?:look|order|timelineOption|displayOption|pin|setting)\.configure)$/.test(change.kind);
}

export type WriteHooks = {
	check: () => void;
	checkAutomatic?: () => Promise<void>;
	writing: (busy: boolean) => void;
	warning: (answer: Answer) => void;
};

// 既存の API を呼べるのは実行権を取得した一度だけ。応答を失った場合は再送せず、利用者が結果を確認できるよう実行中のまま残す。
export async function execute(id: string, { slot, previous }: WorkItem, change: Mutation, hooks: WriteHooks): Promise<Effect | undefined> {
	// 作成の照合値は固定。再編集では直前に確定した操作と対象の版も含め、以前の名前への変更と同じ編集の再送を区別する。
	const fingerprint = [change.kind, change.payload];
	if (previous?.state === 'committed' && previous.target && change.kind.endsWith('.edit')) {
		fingerprint.push([previous.target, previous.version, previous.digest]);
	}
	const key = { id, slot, kind: change.kind, digest: await digest(fingerprint) };
	hooks.check();
	const claim = await misskeyApi('hata/hatabo/receipt', { ...key, state: 'claimed' });
	if (!claim.granted) {
		hooks.warning({ text: claim.state === 'committed' ? copy.already : copy.previousUnknown });
		return;
	}
	try {
		hooks.check();
		// 実行権の取得中にも他の画面から承認に切り替わり得る。まだ未実行なので失敗として閉じられる。
		if (hooks.checkAutomatic) {
			await hooks.checkAutomatic();
			hooks.check();
		}
	} catch (error) {
		await misskeyApi('hata/hatabo/receipt', { ...key, state: 'failed' }).catch(() => {});
		throw error;
	}
	hooks.writing(true);
	try {
		const effect = await change.apply();
		try {
			const target = effect.id && /^[a-zA-Z0-9_:.-]{1,128}$/.test(effect.id) ? effect.id : undefined;
			await misskeyApi('hata/hatabo/receipt', { ...key, state: 'committed', target, version: effect.version });
		} catch {
			hooks.warning({ text: copy.receiptFailed });
		}
		return effect;
	} catch (error) {
		const code = (error as { code?: string }).code;
		if (code && /^(?:HATABO_STALE|HATASK_PLANNER_CONFLICT|HATASK_JOURNAL_CONFLICT|INVALID_PARAM|ACCESS_DENIED|PERMISSION_DENIED|HATASK_FLOWER_ACTION_UNAVAILABLE|HATASK_RECORD_MODERATED)$/.test(code)) {
			await misskeyApi('hata/hatabo/receipt', { ...key, state: 'failed' }).catch(() => {});
			throw error;
		}
		throw Object.assign(new Error('Write result unknown'), { code: 'HATABO_WRITE_UNKNOWN' });
	} finally {
		hooks.writing(false);
	}
}
