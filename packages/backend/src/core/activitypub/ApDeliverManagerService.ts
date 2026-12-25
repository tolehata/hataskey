/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { IsNull, Not, In } from 'typeorm';
import type { FindOptionsWhere } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { FollowingsRepository, MiFollowing } from '@/models/_.js';
import type { MiLocalUser, MiRemoteUser, MiUser } from '@/models/User.js';
import { QueueService } from '@/core/QueueService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { bindThis } from '@/decorators.js';
import type { IActivity } from '@/core/activitypub/type.js';
import { ThinUser } from '@/queue/types.js';
import { LoggerService } from '@/core/LoggerService.js';
import type Logger from '@/logger.js';

interface IRecipe {
	type: string;
}

interface IFollowersRecipe extends IRecipe {
	type: 'Followers';
}

interface IDirectRecipe extends IRecipe {
	type: 'Direct';
	to: MiRemoteUser;
}

interface ISelectiveFollowersRecipe extends IRecipe {
	type: 'SelectiveFollowers';
	deliveryTargets?: { mode: 'include' | 'exclude'; hosts: string[] } | null;
}

const isFollowers = (recipe: IRecipe): recipe is IFollowersRecipe =>
	recipe.type === 'Followers';

const isDirect = (recipe: IRecipe): recipe is IDirectRecipe =>
	recipe.type === 'Direct';

const isSelectiveFollowers = (recipe: IRecipe): recipe is ISelectiveFollowersRecipe =>
	recipe.type === 'SelectiveFollowers';

class DeliverManager {
	private actor: ThinUser;
	private activity: IActivity | null;
	private recipes: IRecipe[] = [];
	private logger: Logger;
	/** 旗鯖fork: キューへ積み始めたか。execute が失敗したとき、積み直すと重なりうるかを見分ける */
	public enqueueStarted = false;

	/**
	 * Constructor
	 * @param userEntityService
	 * @param followingsRepository
	 * @param queueService
	 * @param actor Actor
	 * @param activity Activity to deliver
	 */
	constructor(
		private userEntityService: UserEntityService,
		private followingsRepository: FollowingsRepository,
		private queueService: QueueService,

		actor: { id: MiUser['id']; host: null; },
		activity: IActivity | null,
		logger: Logger,
	) {
		// 型で弾いてはいるが一応ローカルユーザーかチェック
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
		if (actor.host != null) throw new Error('actor.host must be null');

		// パフォーマンス向上のためキューに突っ込むのはidのみに絞る
		this.actor = {
			id: actor.id,
		};
		this.activity = activity;
		this.logger = logger.createSubLogger('deliver-manager');
	}

	/**
	 * Add recipe for followers deliver
	 */
	@bindThis
	public addFollowersRecipe(): void {
		const deliver: IFollowersRecipe = {
			type: 'Followers',
		};

		this.addRecipe(deliver);
	}

	/**
	 * Add recipe for direct deliver
	 * @param to To
	 */
	@bindThis
	public addDirectRecipe(to: MiRemoteUser): void {
		const recipe: IDirectRecipe = {
			type: 'Direct',
			to,
		};

		this.addRecipe(recipe);
	}

	/**
	 * Add recipe for selective followers deliver
	 */
	@bindThis
	public addSelectiveFollowersRecipe(deliveryTargets?: { mode: 'include' | 'exclude'; hosts: string[] } | null): void {
		const deliver: ISelectiveFollowersRecipe = {
			type: 'SelectiveFollowers',
			deliveryTargets,
		};

		this.addRecipe(deliver);
	}

	/**
	 * Add recipe
	 * @param recipe Recipe
	 */
	@bindThis
	public addRecipe(recipe: IRecipe): void {
		this.recipes.push(recipe);
	}

	/**
	 * Execute delivers
	 */
	@bindThis
	public async execute(): Promise<void> {
		// The value flags whether it is shared or not.
		// key: inbox URL, value: whether it is sharedInbox
		const inboxes = new Map<string, boolean>();

		// build inbox list
		// Process follower recipes first to avoid duplication when processing direct recipes later.
		// SelectiveFollowers takes priority over general Followers
		if (this.recipes.some(r => isSelectiveFollowers(r))) {
			const recipe = this.recipes.find(r => isSelectiveFollowers(r)) as ISelectiveFollowersRecipe;
			const deliveryTargets = recipe.deliveryTargets;

			const whereClause: any = {
				followeeId: this.actor.id,
				followerHost: Not(IsNull()),
			};

			if (deliveryTargets) {
				if (deliveryTargets.mode === 'include') {
					whereClause.followerHost = In(deliveryTargets.hosts);
				} else if (deliveryTargets.mode === 'exclude') {
					whereClause.followerHost = Not(In(deliveryTargets.hosts));
				}
			}

			await this.addFollowerInboxes(inboxes, whereClause);
		} else if (this.recipes.some(r => isFollowers(r))) {
			// followers deliver
			await this.addFollowerInboxes(inboxes, {
				followeeId: this.actor.id,
				followerHost: Not(IsNull()),
			});
		}

		for (const recipe of this.recipes.filter(isDirect)) {
			// check that shared inbox has not been added yet
			if (recipe.to.sharedInbox !== null && inboxes.has(recipe.to.sharedInbox)) continue;

			// check that they actually have an inbox
			if (recipe.to.inbox === null) continue;

			inboxes.set(recipe.to.inbox, false);
		}

		// deliver
		this.enqueueStarted = true;
		await this.queueService.deliverMany(this.actor, this.activity, inboxes);
	}

	/**
	 * 旗鯖fork: フォロワー全員の行を読み込まず、宛先の重複を SQL で消す。
	 * WHERE は find と同じ組み立て（setFindOptions）に任せ、空の hosts の扱いなどを変えない。
	 * 並びは、これまでの読み出しに近いフォローの古い順にする（URL の順だと、同じサーバーあての個別の inbox が続いてしまう）。
	 */
	@bindThis
	private async addFollowerInboxes(inboxes: Map<string, boolean>, where: FindOptionsWhere<MiFollowing>): Promise<void> {
		const inbox = 'COALESCE(following.followerSharedInbox, following.followerInbox)';
		const rows = await this.followingsRepository.createQueryBuilder('following')
			.setFindOptions({ where })
			.select(inbox, 'inbox')
			// 同じ URL が sharedInbox でも個別の inbox でもあるときは、sharedInbox とみなす
			.addSelect('BOOL_OR(following.followerSharedInbox IS NOT NULL)', 'isSharedInbox')
			.groupBy(inbox)
			.orderBy('MIN(following.id)')
			.getRawMany<{ inbox: string | null; isSharedInbox: boolean }>();

		for (const row of rows) {
			// 宛先の無い行は飛ばす。find は選んだ列が全部 null の行を返さないので、これまでも警告は出ていなかった
			if (row.inbox === null) continue;
			inboxes.set(row.inbox, row.isSharedInbox);
		}
	}
}

@Injectable()
export class ApDeliverManagerService {
	private logger: Logger;

	constructor(
		@Inject(DI.followingsRepository)
		private followingsRepository: FollowingsRepository,

		private userEntityService: UserEntityService,
		private queueService: QueueService,
		private loggerService: LoggerService,
	) {
		this.logger = this.loggerService.getLogger('ap-deliver-manager', 'blue');
	}

	/**
	 * Deliver activity to followers
	 * @param actor
	 * @param activity Activity
	 */
	@bindThis
	public async deliverToFollowers(actor: { id: MiLocalUser['id']; host: null; }, activity: IActivity): Promise<void> {
		const manager = new DeliverManager(
			this.userEntityService,
			this.followingsRepository,
			this.queueService,
			actor,
			activity,
			this.logger,
		);
		manager.addFollowersRecipe();
		await manager.execute();
	}

	/**
	 * Deliver activity to user
	 * @param actor
	 * @param activity Activity
	 * @param to Target user
	 */
	@bindThis
	public async deliverToUser(actor: { id: MiLocalUser['id']; host: null; }, activity: IActivity, to: MiRemoteUser): Promise<void> {
		const manager = new DeliverManager(
			this.userEntityService,
			this.followingsRepository,
			this.queueService,
			actor,
			activity,
			this.logger,
		);
		manager.addDirectRecipe(to);
		await manager.execute();
	}

	/**
	 * Deliver activity to users
	 * @param actor
	 * @param activity Activity
	 * @param targets Target users
	 */
	@bindThis
	public async deliverToUsers(actor: { id: MiLocalUser['id']; host: null; }, activity: IActivity, targets: MiRemoteUser[]): Promise<void> {
		const manager = new DeliverManager(
			this.userEntityService,
			this.followingsRepository,
			this.queueService,
			actor,
			activity,
			this.logger,
		);
		for (const to of targets) manager.addDirectRecipe(to);
		await manager.execute();
	}

	/**
	 * 旗鯖fork: 知り得る全 sharedInbox に配送する（アカウントの凍結・凍結解除・削除）。
	 * 宛先を読めなかったときだけ例外を投げる。キューへは積み始めるだけで、終わりを待たない。
	 * 全部をこの中で積み始めるので、呼び出し元がこのあとに積むジョブより先に Redis へ届く。
	 */
	@bindThis
	public async deliverToKnownSharedInboxes(actor: { id: MiUser['id'] }, activity: IActivity): Promise<void> {
		// 両方ある行は follower 側だけを使う
		const inbox = 'COALESCE(following.followerSharedInbox, following.followeeSharedInbox)';
		const rows = await this.followingsRepository.createQueryBuilder('following')
			.setFindOptions({
				where: [
					{ followerSharedInbox: Not(IsNull()) },
					{ followeeSharedInbox: Not(IsNull()) },
				],
			})
			.select(inbox, 'inbox')
			.groupBy(inbox)
			.orderBy('MIN(following.id)')
			.getRawMany<{ inbox: string }>()
			.catch(error => {
				// 凍結の処理は例外を握りつぶすので、ここで残す
				this.logger.error({
					eventName: 'deliver.known-shared-inboxes.fetch-failed',
					message: 'Failed to list known shared inboxes',
					attributes: { actorId: actor.id },
					error,
				});
				throw error;
			});

		// まとめて積む deliverMany は使わない。Redis の接続が途中で切れると、ioredis は 1 件ずつの命令なら
		// つなぎ直して送り直すが、まとめた命令の残りは捨てるので、消えたことを知らせられない相手が出る。
		Promise.allSettled(rows.map(row => this.queueService.deliver({ id: actor.id }, activity, row.inbox, true))).then(results => {
			const failures = results.filter(result => result.status === 'rejected');
			if (failures.length === 0) return;
			this.logger.error({
				eventName: 'deliver.known-shared-inboxes.enqueue-failed',
				message: 'Failed to enqueue deliveries to known shared inboxes',
				attributes: { actorId: actor.id, count: failures.length, total: rows.length },
				error: failures[0].reason,
			});
		});
	}

	@bindThis
	public createDeliverManager(actor: { id: MiUser['id']; host: null; }, activity: IActivity | null): DeliverManager {
		return new DeliverManager(
			this.userEntityService,
			this.followingsRepository,
			this.queueService,

			actor,
			activity,
			this.logger,
		);
	}
}
