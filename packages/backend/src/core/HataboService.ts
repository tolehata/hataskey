/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { In, LessThan, LessThanOrEqual, MoreThan } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { RoleService } from '@/core/RoleService.js';
import { IdService } from '@/core/IdService.js';
import { MiHataboHistory, MiHataboLog, MiHataboReview } from '@/models/Hatabo.js';
import { MiUserProfile } from '@/models/UserProfile.js';
import { ApiError } from '@/server/api/error.js';
import {
	canClaimHataboReceipt, HATABO_CONSENT, HATABO_HISTORY_MS, HATABO_LOG_MS, hataboErrors, hataboPrompt, hataboReviewCutoff, hataboUsage, isHataboControl,
} from './hatabo.js';
import type { HataboReceipt, HataboStatus, HATABO_REASONS } from './hatabo.js';
import type { EntityManager, DataSource } from 'typeorm';

type Page = { untilId?: string; limit: number };
type Begin = { requestId: string; message: string; editId?: string; replyId?: string; priorReplyRequestIds?: string[] };
type RecordResult = { id: string; answer: string; status: Exclude<HataboStatus, 'pending'>; elapsedMs: number };

function turn(row: MiHataboLog | MiHataboHistory) {
	return {
		id: row.id,
		createdAt: row.createdAt.toISOString(),
		message: row.message,
		answer: row.answer,
		elapsedMs: row.elapsedMs,
		status: row.status,
	};
}

// 本人による履歴削除とは独立に、運営記録もそれぞれの期限で削除する。
export async function cleanHataboRecords(manager: EntityManager, now = Date.now()) {
	await manager.delete(MiHataboHistory, { createdAt: LessThanOrEqual(new Date(now - HATABO_HISTORY_MS)) });
	await manager.delete(MiHataboLog, { createdAt: LessThanOrEqual(new Date(now - HATABO_LOG_MS)) });
	await manager.delete(MiHataboReview, { createdAt: LessThanOrEqual(hataboReviewCutoff(now)) });
}

@Injectable()
export class HataboService {
	constructor(
		@Inject(DI.db) private db: DataSource,
		private roles: RoleService,
		private ids: IdService,
	) {}

	private async authorized<T>(userId: string, fn: (manager: EntityManager, now: number, limit: number, seconds: number) => Promise<T>): Promise<T> {
		const policies = await this.roles.getUserPolicies(userId);
		if (!policies.canUseHatabo) throw new ApiError(hataboErrors.forbidden);
		return this.db.transaction(async manager => {
			// 複数タブや複数のサーバーから同時に届いても、利用枠と実行権は本人ごとに直列化する。
			const profile = await manager.findOne(MiUserProfile, {
				where: { userId },
				select: { userId: true, hataConsentHataboDate: true, hataConsentHataboVersion: true },
				lock: { mode: 'pessimistic_write' },
			});
			if (profile?.hataConsentHataboDate == null || profile.hataConsentHataboVersion !== HATABO_CONSENT) throw new ApiError(hataboErrors.consent);
			return fn(manager, Date.now(), policies.hataboLimit, policies.hataboWindow);
		});
	}

	private async available(manager: EntityManager, userId: string, id: string, now: number) {
		const where = { id, userId, createdAt: MoreThan(new Date(now - HATABO_HISTORY_MS)) };
		if (!await manager.existsBy(MiHataboHistory, where)) throw new ApiError(hataboErrors.conflict);
		const log = await manager.findOneBy(MiHataboLog, where);
		if (log == null) throw new ApiError(hataboErrors.conflict);
		return log;
	}

	// 編集と補足の回答を同じ依頼としてたどる。最初の依頼で不足した情報を補った後に書き込みが完了した場合も含む。
	private async related(manager: EntityManager, row: MiHataboLog, now: number): Promise<HataboReceipt[]> {
		const history = await manager.find(MiHataboLog, {
			where: { userId: row.userId, chainId: row.chainId, createdAt: MoreThan(new Date(now - HATABO_HISTORY_MS)) },
			select: { receipts: true }, order: { id: 'DESC' },
		});
		return history.flatMap(entry => entry.receipts.filter(r => r.state !== 'failed'));
	}

	// 本人の行ロック下で、同じ質問に対する未実行の回答だけを差し替える。
	// 受付前の通信失敗もあるため、画面で失敗した番号のうち実際に届いたものを照合する。
	private async acceptReply(manager: EntityManager, question: MiHataboLog, attempts: string[]) {
		const { id, userId } = question;
		if (isHataboControl(question.message) || question.message === '[DM]') throw new ApiError(hataboErrors.conflict);
		const prior = attempts.length ? await manager.findBy(MiHataboLog, { userId, requestId: In(attempts) }) : [];
		if (prior.some(t => t.previousId !== id || t.charged || t.chainId !== question.chainId)) throw new ApiError(hataboErrors.conflict);
		if (question.status === 'question' && !prior.length) {
			// 不足項目への回答は質問1件につき一度だけ無料。
			await manager.update(MiHataboLog, { id, userId }, { status: 'done' });
			await manager.update(MiHataboHistory, { id, userId }, { status: 'done' });
			return null;
		}
		const pending = prior.filter(t => t.status === 'pending');
		if (question.status !== 'done' || pending.length !== 1 || prior.some(t =>
			t.receipts.length || isHataboControl(t.message) || t.message === '[DM]' || (t.status !== 'pending' && t.status !== 'stopped'),
		)) throw new ApiError(hataboErrors.conflict);
		const old = pending[0];
		// 古いIDで遅れて届く実行要求を無効化し、監査用に当初の文面と中止の事実を残す。
		await manager.update(MiHataboLog, { id: old.id, userId }, { status: 'stopped' });
		return old;
	}

	public begin(userId: string, input: Begin) {
		return this.authorized(userId, async (manager, now, limit, seconds) => {
			const message = hataboPrompt(input.message);
			const attempts = input.priorReplyRequestIds ?? [];
			if (!message || (input.editId && input.replyId) || (attempts.length && (
				!input.replyId || attempts.includes(input.requestId) || isHataboControl(message) || message === '[DM]'
			))) throw new ApiError(hataboErrors.conflict);
			const previousId = input.editId ?? input.replyId ?? null;
			const charged = input.replyId == null && !isHataboControl(message);
			const existing = await manager.findOneBy(MiHataboLog, { userId, requestId: input.requestId });
			const times = limit === 0 ? [] : (await manager.find(MiHataboLog, {
				where: { userId, charged: true, createdAt: MoreThan(new Date(now - seconds * 1000)) },
				select: { createdAt: true }, order: { createdAt: 'DESC' }, take: limit,
			})).map(r => r.createdAt);
			const usage = () => hataboUsage(limit, seconds, times, now);
			if (existing) {
				const row = await this.available(manager, userId, existing.id, now);
				if (row.message !== message || row.previousId !== previousId || row.charged !== charged) throw new ApiError(hataboErrors.conflict);
				// 受付の応答だけを失った場合に限り再開できる。実行権の取得後は同じ操作を始めない。
				const resumable = row.status === 'pending' && row.receipts.length === 0;
				const parent = resumable && previousId ? await this.available(manager, userId, previousId, now) : null;
				const previous = parent ? await this.related(manager, parent, now) : row.receipts;
				return { ...turn(row), replay: true, resumable, usage: usage(), previous };
			}

			const previous = previousId ? await this.available(manager, userId, previousId, now) : null;
			if (charged && usage().remaining === 0) throw new ApiError(hataboErrors.quota, usage());
			const replaced = input.replyId && previous ? await this.acceptReply(manager, previous, attempts) : null;
			const createdAt = new Date(now);
			const row = manager.create(MiHataboHistory, {
				id: this.ids.gen(), userId, requestId: input.requestId, message, createdAt, status: 'pending', answer: '', elapsedMs: 0,
			});
			if (replaced) {
				// 本人には訂正後の回答のみ表示する。消去・完了した履歴を作り直さない。
				const changed = await manager.update(MiHataboHistory, { userId, id: replaced.id, requestId: replaced.requestId, status: 'pending' },
					{ id: row.id, requestId: row.requestId, message, createdAt });
				if (changed.affected !== 1) throw new ApiError(hataboErrors.conflict);
			} else {
				await manager.insert(MiHataboHistory, row);
			}
			await manager.insert(MiHataboLog, { ...row, previousId, chainId: previous?.chainId ?? row.id, charged, receipts: [] });
			if (charged) times.push(createdAt);
			return { ...turn(row), replay: false, resumable: false, usage: usage(), previous: previous ? await this.related(manager, previous, now) : [] };
		});
	}

	public checkTurn(userId: string, id: string) {
		return this.authorized(userId, async (manager, now) => {
			const log = await this.available(manager, userId, id, now);
			if (log.status !== 'pending') throw new ApiError(hataboErrors.conflict);
		});
	}

	public receipt(userId: string, id: string, receipt: HataboReceipt) {
		return this.authorized(userId, async (manager, now) => {
			const log = await this.available(manager, userId, id, now);
			const existing = log.receipts.find(r => r.slot === receipt.slot);
			const result = (r: HataboReceipt, granted = false) => ({ ...r, granted });
			if (existing && (existing.state !== 'claimed' || receipt.state === 'claimed')) return result(existing);
			if (log.status !== 'pending' || isHataboControl(log.message) || log.message === '[DM]') throw new ApiError(hataboErrors.conflict);
			if (receipt.state === 'claimed') {
				if (!canClaimHataboReceipt(log.receipts, receipt.slot, receipt.digest)) throw new ApiError(hataboErrors.conflict);
				if (log.previousId) {
					const parent = await this.available(manager, userId, log.previousId, now);
					const prior = (await this.related(manager, parent, now)).find(r => r.state !== 'failed' && (
						r.digest === receipt.digest || (r.slot === receipt.slot && r.kind === receipt.kind && r.kind.endsWith('.create'))
					));
					if (prior) {
						// 編集を繰り返しても、元の操作の実行先を引き継ぐ。
						const inherited = { ...prior, slot: receipt.slot };
						await manager.update(MiHataboLog, { id, userId }, { receipts: [...log.receipts, inherited] });
						return result(inherited);
					}
				}
				log.receipts.push({ slot: receipt.slot, kind: receipt.kind, digest: receipt.digest, state: 'claimed' });
			} else {
				if (!existing || existing.digest !== receipt.digest || existing.kind !== receipt.kind) throw new ApiError(hataboErrors.conflict);
				Object.assign(existing, receipt);
			}
			await manager.update(MiHataboLog, { id, userId }, { receipts: log.receipts });
			return result(receipt, receipt.state === 'claimed');
		});
	}

	public finish(userId: string, input: RecordResult) {
		return this.authorized(userId, async (manager, now) => {
			const log = await this.available(manager, userId, input.id, now);
			if (log.status !== 'pending') return turn(log);
			const change = {
				answer: input.answer.replaceAll('\0', '').trim(),
				elapsedMs: input.elapsedMs,
				status: input.status,
			};
			const where = { userId, id: log.id };
			await manager.update(MiHataboLog, where, change);
			await manager.update(MiHataboHistory, where, change);
			return turn({ ...log, ...change });
		});
	}

	// 退会前やロール変更後にも本人分の書き出しと全削除を可能とする。管理者用の表には触れない。
	public async history(userId: string, page: Page) {
		const rows = await this.db.manager.find(MiHataboHistory, {
			where: { userId, createdAt: MoreThan(new Date(Date.now() - HATABO_HISTORY_MS)), ...(page.untilId ? { id: LessThan(page.untilId) } : {}) },
			order: { id: 'DESC' }, take: page.limit,
		});
		return rows.map(turn);
	}

	public async clear(userId: string) {
		await this.db.manager.delete(MiHataboHistory, { userId });
	}

	public async review(reviewerId: string, userId: string, reason: typeof HATABO_REASONS[number], page: Page) {
		const reviewer = { id: reviewerId };
		if (!await this.roles.isModerator(reviewer)) throw new ApiError(hataboErrors.forbidden);
		// ルート管理者も含め、ページを取得するたびに現在の権限を確かめる。
		if (await this.roles.isAdministrator({ id: userId }) && !await this.roles.isAdministrator(reviewer)) {
			throw new ApiError(hataboErrors.forbidden);
		}
		return this.db.transaction(async manager => {
			// 先に閲覧者・理由を記録する。監査が失敗したら本文は返さない。
			await manager.insert(MiHataboReview, {
				id: this.ids.gen(), userId, reviewerId, reason, createdAt: new Date(), untilId: page.untilId ?? null,
			});
			const rows = await manager.find(MiHataboLog, {
				where: { userId, createdAt: MoreThan(new Date(Date.now() - HATABO_LOG_MS)), ...(page.untilId ? { id: LessThan(page.untilId) } : {}) },
				order: { id: 'DESC' }, take: page.limit,
			});
			return rows.map(turn);
		});
	}
}
