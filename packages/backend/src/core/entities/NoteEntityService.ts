/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { note as noteUtils } from 'misskey-js';
import { Inject, Injectable } from '@nestjs/common';
import { EntityNotFoundError, In } from 'typeorm';
import { ModuleRef } from '@nestjs/core';
import { DI } from '@/di-symbols.js';
import type { Packed } from '@/misc/json-schema.js';
import { awaitAll } from '@/misc/prelude/await-all.js';
import type { MiUser } from '@/models/User.js';
import type { MiUtageSession } from '@/models/UtageSession.js';
import { utageSnapshot, type UtageParticipation } from '@/misc/utage-revival.js';
import type { MiNote } from '@/models/Note.js';
import type { MiChannel } from '@/models/Channel.js';
import type { UsersRepository, NotesRepository, FollowingsRepository, PollsRepository, PollVotesRepository, NoteReactionsRepository, ChannelsRepository, ChannelMembersRepository, InstancesRepository, MiMeta, UtageSessionsRepository } from '@/models/_.js';
import { shouldHideNoteByTime } from '@/misc/should-hide-note-by-time.js';
import { PrivateChannelNoteVisibilityError } from '@/misc/private-channel-note-visibility-error.js';
import { getNoteDisplayText } from '@/misc/get-note-display-text.js';
import { bindThis } from '@/decorators.js';
import { DebounceLoader } from '@/misc/loader.js';
import { IdService } from '@/core/IdService.js';
import { ReactionsBufferingService } from '@/core/ReactionsBufferingService.js';
import { RoleService } from '@/core/RoleService.js';
import { MemoryKVCache } from '@/misc/cache.js';
import type { OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import type { CustomEmojiService } from '../CustomEmojiService.js';
import type { ReactionService } from '../ReactionService.js';
import type { UserEntityService } from './UserEntityService.js';
import type { DriveFileEntityService } from './DriveFileEntityService.js';

export type NoteVisibilityInput = Pick<MiNote,
	'id' | 'userId' | 'userHost' | 'channelId' | 'visibility' | 'visibleUserIds' | 'mentions' | 'replyUserId'
> & Partial<Pick<MiNote, 'user' | 'channel' | 'replyId' | 'renoteId' | 'reply' | 'renote'>>;

export type ChannelVisibilityNote = {
	id: MiNote['id'];
	userId: MiUser['id'];
	channelId?: MiChannel['id'] | null;
	replyId?: MiNote['id'] | null;
	renoteId?: MiNote['id'] | null;
	reply?: ChannelVisibilityNote | null;
	renote?: ChannelVisibilityNote | null;
};

/**
 * How long a fetched ancestor is reused. The data never changes, so the cache can only err by
 * remembering a deleted ancestor: that hides its parent a little longer, never reveals anything.
 * Long enough to absorb a burst of reaction events, short enough for a deletion to take effect.
 */
export const CHANNEL_VISIBILITY_NODE_TTL_MS = 1000 * 60 * 5;

/** The immutable part of a note that channel visibility depends on. */
type ChannelVisibilityNode = {
	id: MiNote['id'];
	userId: MiUser['id'];
	channelId: MiChannel['id'] | null;
	replyId: MiNote['id'] | null;
	renoteId: MiNote['id'] | null;
};

type ChannelVisibilityContext = {
	iAmModerator?: boolean;
	iAmAdministrator?: boolean;
	channels?: Map<MiChannel['id'], MiChannel>;
	/** 旗鯖fork: 先祖を DB でたどる前にスタッフかを調べる。どのみちロールを調べる pack・packMany だけが付ける（連合の判定には付けない）。 */
	checkStaffFirst?: boolean;
};

/**
 * 旗鯖fork: 閲覧者のフォローを、その場で DB からまとめて引いた結果。
 * checkedIds に無い人は「フォローしていない」ではなく「調べていない」なので、判定する側が 1 件ずつ調べる。
 */
export type FollowingHint = {
	checkedIds: ReadonlySet<MiUser['id']>;
	followingIds: ReadonlySet<MiUser['id']>;
};

/** 旗鯖fork: 1 回の処理（イベント 1 件、1 人への配信 1 回）の間だけ共有する値。処理をまたいで持ち越さない。 */
export type SharedLoad<T> = { promise?: Promise<T> };

async function loadShared<T>(shared: SharedLoad<T> | undefined, load: () => Promise<T>): Promise<T> {
	if (shared == null) return await load();
	// ほかの人の問い合わせの失敗には巻き込まれず、自分で引き直す。
	if (shared.promise) return await shared.promise.catch(() => load());
	const promise = shared.promise = load();
	promise.catch(() => { shared.promise = undefined; });
	return await promise;
}

/**
 * 旗鯖fork: リノート・引用の先を詳しく（detail: true で）組み立てる深さの上限（上流 2026.12.1 と同じ）。
 * 画面に出すのは、リノート → その引用 → 引用された投稿まで。その先は 1 段だけ、投票や参照先を省いた形で載せる
 */
const MAX_RENOTE_DETAIL_DEPTH = 2;

const VIEWER_BATCH_MAX = 1000;

/**
 * 旗鯖fork: 同じ相手（ノート・投稿者）について、同じ処理の回に来た閲覧者ごとの問い合わせを 1 本にまとめる。
 * 結果は閲覧者の ID で引き当てて返し、次の回へは持ち越さない。
 */
class ViewerBatch<V> {
	private pending = new Map<string, Map<MiUser['id'], PromiseWithResolvers<V | undefined>>>();

	constructor(
		private loadOne: (targetId: string, viewerId: MiUser['id']) => Promise<V | undefined>,
		/** 当てはまった閲覧者だけを返す */
		private loadMany: (targetId: string, viewerIds: MiUser['id'][]) => Promise<Map<MiUser['id'], V>>,
	) {}

	public load(targetId: string, viewerId: MiUser['id']): Promise<V | undefined> {
		// DebounceLoader と同じく、続けて走る処理が出そろってから引く。
		if (this.pending.size === 0) queueMicrotask(() => process.nextTick(() => this.flush()));
		let viewers = this.pending.get(targetId);
		if (viewers == null) this.pending.set(targetId, viewers = new Map());
		let waiter = viewers.get(viewerId);
		if (waiter == null) viewers.set(viewerId, waiter = Promise.withResolvers());
		return waiter.promise;
	}

	private flush(): void {
		const batches = this.pending;
		this.pending = new Map();
		for (const [targetId, viewers] of batches) {
			const waiters = [...viewers];
			for (let i = 0; i < waiters.length; i += VIEWER_BATCH_MAX) void this.run(targetId, waiters.slice(i, i + VIEWER_BATCH_MAX));
		}
	}

	private async run(targetId: string, waiters: [MiUser['id'], PromiseWithResolvers<V | undefined>][]): Promise<void> {
		// 1 人だけなら今までと同じ問い合わせ。まとめた問い合わせが失敗したら、1 人の失敗を広げないよう個別に引き直す。
		const found = waiters.length === 1 ? null : await this.loadMany(targetId, waiters.map(([viewerId]) => viewerId)).catch(() => null);
		for (const [viewerId, { resolve, reject }] of waiters) {
			if (found) resolve(found.get(viewerId));
			else this.loadOne(targetId, viewerId).then(resolve, reject);
		}
	}
}

// is-renote.tsとよしなにリンク
function isPureRenote(note: MiNote): note is MiNote & { renoteId: MiNote['id']; renote: MiNote } {
	return (
		note.renote != null &&
		note.reply == null &&
		note.text == null &&
		note.cw == null &&
		(note.fileIds == null || note.fileIds.length === 0) &&
		!note.hasPoll
	);
}

function getAppearNoteIds(notes: MiNote[]): Set<string> {
	const appearNoteIds = new Set<string>();
	for (const note of notes) {
		if (isPureRenote(note)) {
			appearNoteIds.add(note.renoteId);
		} else {
			appearNoteIds.add(note.id);
		}
	}
	return appearNoteIds;
}

async function nullIfEntityNotFound<T>(promise: Promise<T>): Promise<T | null> {
	try {
		return await promise;
	} catch (err) {
		if (err instanceof EntityNotFoundError) {
			return null;
		}
		throw err;
	}
}

@Injectable()
export class NoteEntityService implements OnModuleInit, OnApplicationShutdown {
	private userEntityService: UserEntityService;
	private driveFileEntityService: DriveFileEntityService;
	private customEmojiService: CustomEmojiService;
	private reactionService: ReactionService;
	private reactionsBufferingService: ReactionsBufferingService;
	private idService: IdService;
	private noteLoader = new DebounceLoader(this.findNoteOrFail);
	private roleService: RoleService;
	private channelVisibilityNodes?: MemoryKVCache<ChannelVisibilityNode>;
	/** 旗鯖fork: 問い合わせ中の節。終わったら（失敗しても）消す。 */
	private channelVisibilityNodeLoads?: Map<MiNote['id'], Promise<Map<MiNote['id'], ChannelVisibilityNode>>>;

	private myReactionBatch?: ViewerBatch<string>;
	private followerBatch?: ViewerBatch<true>;

	// Created on first use so partially constructed instances (and each test) get their own cache.
	private get channelVisibilityNodeCache(): MemoryKVCache<ChannelVisibilityNode> {
		return this.channelVisibilityNodes ??= new MemoryKVCache<ChannelVisibilityNode>(CHANNEL_VISIBILITY_NODE_TTL_MS, 20_000);
	}

	@bindThis
	public onApplicationShutdown(): void {
		this.channelVisibilityNodes?.dispose();
	}

	constructor(
		private moduleRef: ModuleRef,

		@Inject(DI.meta)
		private meta: MiMeta,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		@Inject(DI.followingsRepository)
		private followingsRepository: FollowingsRepository,

		@Inject(DI.pollsRepository)
		private pollsRepository: PollsRepository,

		@Inject(DI.utageSessionsRepository)
		private utageSessionsRepository: UtageSessionsRepository,

		@Inject(DI.pollVotesRepository)
		private pollVotesRepository: PollVotesRepository,

		@Inject(DI.noteReactionsRepository)
		private noteReactionsRepository: NoteReactionsRepository,

		@Inject(DI.channelsRepository)
		private channelsRepository: ChannelsRepository,

		@Inject(DI.channelMembersRepository)
		private channelMembersRepository: ChannelMembersRepository,

		@Inject(DI.instancesRepository)
		private instancesRepository: InstancesRepository,

		//private userEntityService: UserEntityService,
		//private driveFileEntityService: DriveFileEntityService,
		//private customEmojiService: CustomEmojiService,
		//private reactionService: ReactionService,
		//private reactionsBufferingService: ReactionsBufferingService,
		//private idService: IdService,
	) {
	}

	onModuleInit() {
		this.userEntityService = this.moduleRef.get('UserEntityService');
		this.driveFileEntityService = this.moduleRef.get('DriveFileEntityService');
		this.customEmojiService = this.moduleRef.get('CustomEmojiService');
		this.reactionService = this.moduleRef.get('ReactionService');
		this.reactionsBufferingService = this.moduleRef.get('ReactionsBufferingService');
		this.idService = this.moduleRef.get('IdService');
		this.roleService = this.moduleRef.get('RoleService');
	}

	/** プライベート投稿・その投稿を参照する親を、通常の visibility と分けて除外する。 */
	@bindThis
	public async filterChannelVisibleNotes<T extends ChannelVisibilityNote>(notes: T[], meId: MiUser['id'] | null): Promise<T[]> {
		return this.filterChannelVisibleNotesWithContext(notes, meId, {});
	}

	private async filterChannelVisibleNotesWithContext<T extends ChannelVisibilityNote>(notes: T[], meId: MiUser['id'] | null, context: ChannelVisibilityContext): Promise<T[]> {
		if (notes.length === 0) return [];

		const nodes = new Map<string, ChannelVisibilityNote>();
		const parents = new Map<string, Set<string>>();
		const visitedObjects = new Set<ChannelVisibilityNote>();
		const fetchedIds = new Set<string>();
		const pending: ChannelVisibilityNote[] = [...notes];
		for (;;) {
			while (pending.length > 0) {
				const note = pending.pop();
				if (note == null || visitedObjects.has(note)) continue;
				visitedObjects.add(note);
				const previous = nodes.get(note.id);
				const merged = { ...previous, ...note };
				// undefined は未取得。先に得ていた ID/子を失わないようにする。
				if (previous) {
					for (const key of ['channelId', 'replyId', 'renoteId', 'reply', 'renote'] as const) {
						if (note[key] === undefined && previous[key] !== undefined) Object.assign(merged, { [key]: previous[key] });
					}
				}
				nodes.set(note.id, merged);
				for (const [id, child] of [[merged.replyId, merged.reply], [merged.renoteId, merged.renote]] as const) {
					for (const childId of new Set([id, child?.id])) {
						if (childId == null) continue;
						const parentIds = parents.get(childId) ?? new Set<string>();
						parentIds.add(note.id);
						parents.set(childId, parentIds);
					}
					if (child != null) pending.push(child);
				}
			}

			const missingIds = new Set([...parents.keys()].filter(id => !nodes.has(id) && !fetchedIds.has(id)));
			// 更新イベント等の部分 snapshot も、存命なら参照列を補完する。
			for (const note of nodes.values()) {
				if (!fetchedIds.has(note.id) && (note.channelId === undefined || note.replyId === undefined || note.renoteId === undefined)) missingIds.add(note.id);
			}
			if (missingIds.size === 0) break;
			// 旗鯖fork: スタッフには何も隠さないので、先祖をたどらない。チャンネルは表示にも使うので、手元の分だけこの後で引く。
			if (context.checkStaffFirst && await this.isStaff(meId, context)) break;
			for (const id of missingIds) fetchedIds.add(id);
			// 投稿者・チャンネル・返信/引用先は作成後に変わらない。DB で得た節は共有して再利用する。
			pending.push(...await this.loadChannelVisibilityNodes(missingIds));
			// DB に無い子は削除済み。削除イベントの root は受信 snapshot を残す。
		}

		const channelIds = [...new Set([...nodes.values()].flatMap(note => note.channelId == null ? [] : [note.channelId]))];
		if (channelIds.length === 0) return notes;
		// JOIN や共有 broadcast 内の channel は古いことがあるため、常に現在の DB を参照する。
		const channels = await this.channelsRepository.findBy({ id: In(channelIds) });
		context.channels = new Map(channels.map(channel => [channel.id, channel]));
		const privateChannels = new Map(channels.filter(channel => channel.isPrivate).map(channel => [channel.id, channel]));
		if (privateChannels.size === 0) return notes;
		if (await this.isStaff(meId, context)) return notes;
		const membershipIds = meId == null ? [] : [...privateChannels.values()]
			.filter(channel => channel.userId !== meId && !channel.moderatorUserIds.includes(meId))
			.map(channel => channel.id);
		const memberships = meId == null || membershipIds.length === 0 ? [] : await this.channelMembersRepository.findBy({ channelId: In(membershipIds), userId: meId });
		const memberChannels = new Set(memberships.map(member => member.channelId));
		const blocked = new Set<string>();
		for (const note of nodes.values()) {
			const channel = note.channelId == null ? null : privateChannels.get(note.channelId);
			if (channel == null) continue;
			if (meId != null && (note.userId === meId || channel.userId === meId || channel.moderatorUserIds.includes(meId) || memberChannels.has(channel.id))) continue;
			blocked.add(note.id);
		}
		// 逆向きに伝播するので、循環参照・共有された子も一度ずつ処理できる。
		const blockedQueue = [...blocked];
		while (blockedQueue.length > 0) {
			const blockedId = blockedQueue.pop();
			if (blockedId == null) continue;
			for (const parentId of parents.get(blockedId) ?? []) {
				if (blocked.has(parentId)) continue;
				blocked.add(parentId);
				blockedQueue.push(parentId);
			}
		}
		return notes.filter(note => !blocked.has(note.id));
	}

	private async isStaff(meId: MiUser['id'] | null, context: ChannelVisibilityContext): Promise<boolean> {
		return meId != null && ((context.iAmModerator ??= await this.roleService.isModerator({ id: meId })) || (context.iAmAdministrator ??= await this.roleService.isAdministrator({ id: meId })));
	}

	/**
	 * 旗鯖fork: 配信では全接続が同時に同じ節を聞くので、問い合わせ中の結果を id ごとに共有する。
	 * 共有するのは作成後に変わらない列だけで、チャンネルと会員は今までどおり判定のたびに引く。
	 */
	private async loadChannelVisibilityNodes(ids: Iterable<MiNote['id']>): Promise<ChannelVisibilityNode[]> {
		const loads = this.channelVisibilityNodeLoads ??= new Map<MiNote['id'], Promise<Map<MiNote['id'], ChannelVisibilityNode>>>();
		const found: (ChannelVisibilityNode | undefined)[] = [];
		const waits: Promise<void>[] = [];
		const ownIds: MiNote['id'][] = [];
		for (const id of ids) {
			const cached = this.channelVisibilityNodeCache.get(id);
			const load = loads.get(id);
			if (cached) found.push(cached);
			// ほかの人の問い合わせの失敗には巻き込まれず、自分で引き直す。
			else if (load) waits.push(load.catch(() => this.fetchChannelVisibilityNodes([id])).then(nodes => { found.push(nodes.get(id)); }));
			else ownIds.push(id);
		}
		if (ownIds.length > 0) {
			const load = this.fetchChannelVisibilityNodes(ownIds);
			for (const id of ownIds) loads.set(id, load);
			const forget = () => { for (const id of ownIds) loads.delete(id); };
			load.then(forget, forget);
			waits.push(load.then(nodes => { found.push(...nodes.values()); }));
		}
		await Promise.all(waits);
		return found.filter(node => node != null);
	}

	private async fetchChannelVisibilityNodes(ids: MiNote['id'][]): Promise<Map<MiNote['id'], ChannelVisibilityNode>> {
		const fetched = await this.notesRepository.find({
			where: { id: In(ids) },
			select: { id: true, userId: true, channelId: true, replyId: true, renoteId: true },
		});
		const nodes = new Map<MiNote['id'], ChannelVisibilityNode>();
		for (const { id, userId, channelId, replyId, renoteId } of fetched) {
			const node = { id, userId, channelId, replyId, renoteId };
			this.channelVisibilityNodeCache.set(id, node);
			nodes.set(id, node);
		}
		return nodes;
	}

	/**
	 * 旗鯖fork: pack が省いた返信先の投稿者が、閲覧者本人か。
	 * 投稿者は変わらないので、他人と分かっていれば引かない。見せる側に倒すときだけ、返信先が今もあることを DB で確かめる。
	 */
	private async isOmittedReplyMine(replyId: MiNote['id'] | null | undefined, replyUserId: MiUser['id'] | null | undefined, meId: MiUser['id']): Promise<boolean> {
		if (replyId == null) return false;
		const knownUserId = replyUserId ?? this.channelVisibilityNodeCache.get(replyId)?.userId;
		if (knownUserId != null && knownUserId !== meId) return false;
		return await this.notesRepository.exists({ where: { id: replyId, userId: meId } });
	}

	@bindThis
	public async isChannelVisibleForMe(note: ChannelVisibilityNote, meId: MiUser['id'] | null): Promise<boolean> {
		return (await this.filterChannelVisibleNotes([note], meId)).length > 0;
	}

	/**
	 * 旗鯖fork: フォローの有無で見え方が決まりうるノートか。まとめて引く相手を選ぶためだけに使う。
	 * ここから漏れたノートは判定する側が 1 件ずつ調べるので、可視判定そのものは変わらない。
	 */
	private mayDependOnFollowing(
		note: Pick<MiNote, 'id' | 'userId' | 'visibility' | 'mentions' | 'replyUserId'>,
		author: { makeNotesFollowersOnlyBefore?: number | null } | undefined,
		meId: MiUser['id'],
	): boolean {
		if (note.userId === meId || note.replyUserId === meId || (note.mentions && note.mentions.includes(meId))) return false;
		if (note.visibility === 'followers') return true;
		return (note.visibility === 'public' || note.visibility === 'home')
			&& shouldHideNoteByTime(author?.makeNotesFollowersOnlyBefore, this.idService.parse(note.id).date);
	}

	/** 旗鯖fork: 古い値を返しうるキャッシュは使わず、必ず DB の今の値を引く。 */
	private async fetchFollowingHint(followeeIds: ReadonlySet<MiUser['id']>, meId: MiUser['id']): Promise<FollowingHint | undefined> {
		if (followeeIds.size === 0) return undefined;
		const followings = await this.followingsRepository.find({
			where: { followerId: meId, followeeId: In([...followeeIds]) },
			select: { followeeId: true },
		});
		return { checkedIds: followeeIds, followingIds: new Set(followings.map(following => following.followeeId)) };
	}

	/** 旗鯖fork: 閲覧者が followeeId のフォロワーか。配信で同時に聞かれた分は 1 本にまとめる。 */
	private isFollowerOf(followeeId: MiUser['id'], meId: MiUser['id']): Promise<boolean> {
		this.followerBatch ??= new ViewerBatch<true>(
			async (followeeId, followerId) => await this.followingsRepository.exists({ where: { followeeId, followerId } }) || undefined,
			async (followeeId, followerIds) => {
				const followings = await this.followingsRepository.find({
					where: { followeeId, followerId: In(followerIds) },
					select: { followerId: true },
				});
				return new Map(followings.map(following => [following.followerId, true as const]));
			},
		);
		return this.followerBatch.load(followeeId, meId).then(found => found === true);
	}

	@bindThis
	private treatVisibility(packedNote: Packed<'Note'>, meIsAdmin = false): Packed<'Note'>['visibility'] {
		// 旗鯖fork: サーバー管理者はモデレーション上の理由で
		// 「過去のノートをフォロワーのみ」の自動可視性変換をbypass
		if (meIsAdmin) return packedNote.visibility;

		if (packedNote.visibility === 'public' || packedNote.visibility === 'home') {
			const followersOnlyBefore = packedNote.user.makeNotesFollowersOnlyBefore;
			if ((followersOnlyBefore != null)
				&& (
					(followersOnlyBefore <= 0 && (Date.now() - new Date(packedNote.createdAt).getTime() > 0 - (followersOnlyBefore * 1000)))
					|| (followersOnlyBefore > 0 && (new Date(packedNote.createdAt).getTime() < followersOnlyBefore * 1000))
				)
			) {
				packedNote.visibility = 'followers';
			}
		}
		return packedNote.visibility;
	}

	@bindThis
	public async shouldHideNote(
		packedNote: Packed<'Note'>,
		meId: MiUser['id'] | null,
		_hint_?: {
			channelMap?: Map<MiChannel['id'], MiChannel>;
			iAmModerator?: boolean;
			channelVisibilityChecked?: boolean;
			following?: FollowingHint;
			// 旗鯖fork: pack が reply を省いたノート（返信先として組み立てた物）のときに渡す。userId は分かっているときだけ。
			omittedReply?: { userId?: MiUser['id'] | null };
			// 旗鯖fork: 同じ閲覧者に付いているノートをまとめて判定するとき、管理者かどうかを 1 回だけ調べるための入れ物。
			iAmAdministrator?: SharedLoad<boolean>;
		},
	): Promise<boolean> {
		if (!_hint_?.channelVisibilityChecked && !await this.isChannelVisibleForMe(packedNote, meId)) return true;
		if (packedNote.isHidden) return true;
		if (meId === packedNote.userId) return false;

		// 旗鯖fork: サーバー管理者はモデレーション上の理由で
		// 「過去のノートを非公開化」の自動非表示化をbypass (要signin保護はそのまま)
		if (meId != null && await loadShared(_hint_?.iAmAdministrator, () => this.roleService.isAdministrator({ id: meId }))) {
			return false;
		}

		// TODO: isVisibleForMe を使うようにしても良さそう(型違うけど)
		const visibility = this.treatVisibility({ ...packedNote });
		let hide = meId == null && (this.meta.ugcVisibilityForVisitor === 'none'
			|| (this.meta.ugcVisibilityForVisitor === 'local' && packedNote.user.host != null));

		if (packedNote.user.requireSigninToViewContents && meId == null) {
			hide = true;
		}

		if (!hide) {
			const hiddenBefore = packedNote.user.makeNotesHiddenBefore;
			if ((hiddenBefore != null)
				&& (
					(hiddenBefore <= 0 && (Date.now() - new Date(packedNote.createdAt).getTime() > 0 - (hiddenBefore * 1000)))
					|| (hiddenBefore > 0 && (new Date(packedNote.createdAt).getTime() < hiddenBefore * 1000))
				)
			) {
				hide = true;
			}
		}

		// visibility が specified かつ自分が指定されていなかったら非表示
		if (!hide) {
			if (visibility === 'specified') {
				if (meId == null) {
					hide = true;
				} else {
					// 指定されているかどうか
					const specified = packedNote.visibleUserIds?.some(id => meId === id) ?? false;

					if (!specified) {
						hide = true;
					}
				}
			}
		}

		// visibility が followers かつ自分が投稿者のフォロワーでなかったら非表示
		if (!hide) {
			if (visibility === 'followers') {
				if (meId == null) {
					hide = true;
				} else if (packedNote.reply && (meId === packedNote.reply.userId)) {
					// 自分の投稿に対するリプライ
					hide = false;
				} else if (packedNote.mentions && packedNote.mentions.some(id => meId === id)) {
					// 自分へのメンション
					hide = false;
				} else if (_hint_?.omittedReply && await this.isOmittedReplyMine(packedNote.replyId, _hint_.omittedReply.userId, meId)) {
					// 旗鯖fork: 自分の投稿に対するリプライ（reply を省いた分）
					hide = false;
				} else {
					// フォロワーかどうか
					// 旗鯖fork: packMany がまとめて調べた人なら、その結果を使う
					const isFollowing = _hint_?.following?.checkedIds.has(packedNote.userId)
						? _hint_.following.followingIds.has(packedNote.userId)
						: await this.isFollowerOf(packedNote.userId, meId);

					hide = !isFollowing;
				}
			}
		}

		return hide;
	}

	@bindThis
	public hideNote(packedNote: Packed<'Note'>): void {
		packedNote.visibleUserIds = undefined;
		packedNote.fileIds = [];
		packedNote.files = [];
		delete packedNote.aiUsage;
		packedNote.text = null;
		packedNote.poll = undefined;
		packedNote.tags = undefined;
		packedNote.cw = null;
		packedNote.isHidden = true;
		// TODO: hiddenReason みたいなのを提供しても良さそう
	}

	@bindThis
	private async populatePoll(note: MiNote, meId: MiUser['id'] | null) {
		const poll = await this.pollsRepository.findOneByOrFail({ noteId: note.id });
		const choices = poll.choices.map(c => ({
			text: c,
			votes: poll.votes[poll.choices.indexOf(c)],
			isVoted: false,
		}));

		if (meId) {
			if (poll.multiple) {
				const votes = await this.pollVotesRepository.findBy({
					userId: meId,
					noteId: note.id,
				});

				const myChoices = votes.map(v => v.choice);
				for (const myChoice of myChoices) {
					choices[myChoice].isVoted = true;
				}
			} else {
				const vote = await this.pollVotesRepository.findOneBy({
					userId: meId,
					noteId: note.id,
				});

				if (vote) {
					choices[vote.choice].isVoted = true;
				}
			}
		}

		return {
			multiple: poll.multiple,
			expiresAt: poll.expiresAt?.toISOString() ?? null,
			choices,
		};
	}

	// 旗鯖fork: 宴(うたげ)の判定状態を返す。宴ワードを含むローカルノートのみ DB を引く
	// (全ノートで session を照会すると TL 表示が重くなるため、安価な正規表現で足切りする)。
	private static readonly UTAGE_REGEX = /宴|うたげ|ぅたげ|utage/i;

	// 旗鯖fork: 1ノートに対して宴の判定をすべきか? を判定する純粋関数(DBを引かない)。
	private isUtageCandidate(note: MiNote): boolean {
		if (note.userHost != null) return false; // ローカルノートのみ
		const t = `${note.text ?? ''} ${note.cw ?? ''}`;
		return NoteEntityService.UTAGE_REGEX.test(t);
	}

	@bindThis
	private async populateUtage(
		note: MiNote,
		meId: MiUser['id'] | null,
		_hint_?: { utageSessionMap?: Map<string, MiUtageSession>; utageViewer?: MiUser | null },
	) {
		if (!this.isUtageCandidate(note)) return {};
		const session = _hint_?.utageSessionMap !== undefined ? _hint_.utageSessionMap.get(note.id) : await this.utageSessionsRepository.findOneBy({ noteId: note.id });
		if (!session) return {};
		const snapshot = utageSnapshot(session);
		if (!meId || !session.revivalStartedAt) return snapshot;
		const viewer = _hint_?.utageViewer !== undefined ? _hint_.utageViewer : await this.usersRepository.findOneBy({ id: meId });
		const participation: UtageParticipation = meId === session.userId ? 'author'
			: session.revivalSupporterIds.includes(meId) ? 'accepted'
				: session.revivalExcludedUserIds.includes(meId) ? 'existing'
					: viewer && viewer.host == null && !viewer.isBot && !viewer.isSuspended && !viewer.isDeleted ? 'eligible' : 'ineligible';
		return { ...snapshot, utageMyParticipation: participation };
	}

	@bindThis
	public async populateMyReaction(note: { id: MiNote['id']; reactions: MiNote['reactions']; reactionAndUserPairCache?: MiNote['reactionAndUserPairCache']; }, meId: MiUser['id'], _hint_?: {
		myReactions: Map<MiNote['id'], string | null>;
	}) {
		if (_hint_?.myReactions.has(note.id)) {
			const reaction = _hint_.myReactions.get(note.id);
			if (reaction) {
				return this.reactionService.convertLegacyReaction(reaction);
			} else {
				return undefined;
			}
		}

		// 集計やユーザーペアのキャッシュは遅延・重複し得るため、本人の状態は正本を参照する。
		// hint にない遅延読込の返信先・引用先も、未リアクションとは扱わない。
		// 旗鯖fork: 配信で同時に聞かれた分は、閲覧者をまとめて 1 本で引く。
		this.myReactionBatch ??= new ViewerBatch<string>(
			async (noteId, userId) => (await this.noteReactionsRepository.findOneBy({ userId, noteId }))?.reaction,
			async (noteId, userIds) => {
				const reactions = await this.noteReactionsRepository.find({
					where: { noteId, userId: In(userIds) },
					select: { userId: true, reaction: true },
				});
				return new Map(reactions.map(({ userId, reaction }) => [userId, reaction]));
			},
		);
		const reaction = await this.myReactionBatch.load(note.id, meId);

		if (reaction != null) {
			return this.reactionService.convertLegacyReaction(reaction);
		}

		return undefined;
	}

	@bindThis
	public async isVisibleForMe(note: NoteVisibilityInput, meId: MiUser['id'] | null, _hint_?: {
		// 旗鯖fork: fetchDiffs がまとめて引いた材料。渡さなければ 1 件ずつ調べる。
		channelVisibilityChecked?: boolean;
		following?: FollowingHint;
		viewer?: Pick<MiUser, 'host'>;
		// 旗鯖fork: 更新イベント 1 件を大勢に配る間、投稿者の行を共有するための入れ物。
		author?: SharedLoad<MiUser | null>;
	}): Promise<boolean> {
		if (!_hint_?.channelVisibilityChecked && !await this.isChannelVisibleForMe(note, meId)) return false;
		// This code must always be synchronized with the checks in generateVisibilityQuery.
		if (meId == null && (this.meta.ugcVisibilityForVisitor === 'none'
			|| (this.meta.ugcVisibilityForVisitor === 'local' && note.userHost != null))) return false;

		let visibility = note.visibility;
		// Partial responses and note-update events need the same time/sign-in checks as packing.
		if (meId !== note.userId && !(meId != null && await this.roleService.isAdministrator({ id: meId }))) {
			const author = note.user ?? await loadShared(_hint_?.author, () => this.usersRepository.findOneBy({ id: note.userId }));
			if (author == null || (meId == null && author.requireSigninToViewContents)) return false;
			const createdAt = this.idService.parse(note.id).date;
			if (shouldHideNoteByTime(author.makeNotesHiddenBefore, createdAt)) return false;
			if ((visibility === 'public' || visibility === 'home') && shouldHideNoteByTime(author.makeNotesFollowersOnlyBefore, createdAt)) visibility = 'followers';
		}

		// visibility が specified かつ自分が指定されていなかったら非表示
		if (visibility === 'specified') {
			if (meId == null) {
				return false;
			} else if (meId === note.userId) {
				return true;
			} else {
				// 指定されているかどうか
				return note.visibleUserIds.some(id => meId === id);
			}
		}

		// visibility が followers かつ自分が投稿者のフォロワーでなかったら非表示
		if (visibility === 'followers') {
			if (meId == null) {
				return false;
			} else if (meId === note.userId) {
				return true;
			} else if (note.replyUserId && (meId === note.replyUserId)) {
				// 自分の投稿に対するリプライ
				return true;
			} else if (note.mentions && note.mentions.some(id => meId === id)) {
				// 自分へのメンション
				return true;
			} else {
				// フォロワーかどうか
				const [following, user] = await Promise.all([
					_hint_?.following?.checkedIds.has(note.userId)
						? (_hint_.following.followingIds.has(note.userId) ? 1 : 0)
						: this.followingsRepository.count({
							where: {
								followeeId: note.userId,
								followerId: meId,
							},
							take: 1,
						}),
					_hint_?.viewer ?? this.usersRepository.findOneByOrFail({ id: meId }),
				]);

				/* If we know the following, everyhting is fine.

				But if we do not know the following, it might be that both the
				author of the note and the author of the like are remote users,
				in which case we can never know the following. Instead we have
				to assume that the users are following each other.
				*/
				return following > 0 || (note.userHost != null && user.host != null);
			}
		}

		return true;
	}

	@bindThis
	public async packAttachedFiles(fileIds: MiNote['fileIds'], packedFiles: Map<MiNote['fileIds'][number], Packed<'DriveFile'> | null>): Promise<Packed<'DriveFile'>[]> {
		const missingIds = [];
		for (const id of fileIds) {
			if (!packedFiles.has(id)) missingIds.push(id);
		}
		if (missingIds.length) {
			const additionalMap = await this.driveFileEntityService.packManyByIdsMap(missingIds);
			for (const [k, v] of additionalMap) {
				packedFiles.set(k, v);
			}
		}
		return fileIds.map(id => packedFiles.get(id)).filter(x => x != null);
	}

	@bindThis
	public async pack(
		src: MiNote['id'] | MiNote,
		me?: { id: MiUser['id'] } | null | undefined,
		options?: {
			detail?: boolean;
			skipHide?: boolean;
			withReactionAndUserPairCache?: boolean;
			// この pack 呼び出しの根で判定した全参照にだけ引き継ぐ。
			_channelVisibilityChecked?: boolean;
			_channelVisibilityContext?: ChannelVisibilityContext;
			_ancestorNoteIds?: Set<MiNote['id']>;
			// 旗鯖fork: 返信先として組み立てる印。そのまた返信先（reply）だけを省く。
			_omitReply?: boolean;
			// 旗鯖fork: 根から数えた、リノート・引用をたどった段数。
			_renoteDepth?: number;
			_hint_?: {
				bufferedReactions: Map<MiNote['id'], { deltas: Record<string, number>; pairs: ([MiUser['id'], string])[] }> | null;
				myReactions: Map<MiNote['id'], string | null>;
				packedFiles: Map<MiNote['fileIds'][number], Packed<'DriveFile'> | null>;
				packedUsers: Map<MiUser['id'], Packed<'UserLite'>>;
				// 旗鯖fork: packMany で集約した宴セッション状態。エントリが無ければセッション未登録。
				utageSessionMap?: Map<string, MiUtageSession>;
				utageViewer?: MiUser | null;
				// 旗鯖fork: packMany で集約したチャンネル本体・閲覧時メンバーシップ・モデレーター判定。
				channelMap?: Map<MiChannel['id'], MiChannel>;
				iAmModerator?: boolean;
				// 旗鯖fork: packMany で集約した、閲覧者のフォロー。
				following?: FollowingHint;
			};
		},
	): Promise<Packed<'Note'>> {
		const opts = Object.assign({
			detail: true,
			skipHide: false,
			withReactionAndUserPairCache: false,
		}, options);

		const meId = me ? me.id : null;
		const note = typeof src === 'object' ? src : await this.noteLoader.load(src);
		const visibilityContext: ChannelVisibilityContext = opts._channelVisibilityContext ?? { checkStaffFirst: true };
		if (!opts.skipHide && !opts._channelVisibilityChecked && (await this.filterChannelVisibleNotesWithContext([note], meId, visibilityContext)).length === 0) {
			throw new PrivateChannelNoteVisibilityError();
		}
		const renoteDepth = opts._renoteDepth ?? 0;
		const ancestorNoteIds = new Set(opts._ancestorNoteIds);
		ancestorNoteIds.add(note.id);
		const host = note.userHost;
		// 旗鯖fork: packMany 経由のときは isModerator を 1 回だけ呼んで使い回す。
		const iAmModerator = visibilityContext.iAmModerator ?? opts._hint_?.iAmModerator ?? (me ? await this.roleService.isModerator(me as MiUser) : false);
		visibilityContext.iAmModerator = iAmModerator;

		const bufferedReactions = opts._hint_?.bufferedReactions != null
			? (opts._hint_.bufferedReactions.get(note.id) ?? { deltas: {}, pairs: [] })
			: this.meta.enableReactionsBuffering
				? await this.reactionsBufferingService.get(note.id)
				: { deltas: {}, pairs: [] };
		const reactions = this.reactionService.convertLegacyReactions(this.reactionsBufferingService.mergeReactions(note.reactions, bufferedReactions.deltas ?? {}));

		const reactionAndUserPairCache = note.reactionAndUserPairCache.concat(bufferedReactions.pairs.map(x => x.join('/')));

		// 旗鯖fork: ノートのイベントの廃止で、Event 型から取り込んだノートもここで題名と元の URL を本文に添える（編集の配信と同じ組み立て）
		const text = getNoteDisplayText(note);

		// 旗鯖fork: packMany 経由のときは channelMap で 1 回の SELECT に集約する。
		const channel = note.channelId
			? visibilityContext.channels?.get(note.channelId) ?? opts._hint_?.channelMap?.get(note.channelId) ?? note.channel ?? await this.channelsRepository.findOneBy({ id: note.channelId })
			: null;

		const reactionEmojiNames = Object.keys(reactions)
			.filter(x => x.startsWith(':') && x.includes('@') && !x.includes('@.')) // リモートカスタム絵文字のみ
			.map(x => this.reactionService.decodeReaction(x).reaction.replaceAll(':', ''));
		await this.customEmojiService.prefetchEmojis(this.aggregateNoteEmojis([note]));
		const packedFiles = options?._hint_?.packedFiles;
		const packedUsers = options?._hint_?.packedUsers;

		const packed: Packed<'Note'> = await awaitAll({
			id: note.id,
			createdAt: this.idService.parse(note.id).date.toISOString(),
			updatedAt: note.updatedAt ? note.updatedAt.toISOString() : undefined,
			updatedAtHistory: note.updatedAtHistory ? note.updatedAtHistory.map(x => x.toISOString()) : undefined,
			deleteAt: note.deleteAt ? note.deleteAt.toISOString() : undefined,
			userId: note.userId,
			user: packedUsers?.get(note.userId) ?? this.userEntityService.pack(note.user ?? note.userId, me),
			text: text,
			cw: note.cw,
			visibility: note.visibility,
			localOnly: note.localOnly,
			reactionAcceptance: note.reactionAcceptance,
			visibleUserIds: note.visibility === 'specified' ? note.visibleUserIds : undefined,
			aiUsage: note.aiUsage ?? undefined,
			disableRightClick: note.disableRightClick || undefined,
			renoteCount: note.renoteCount,
			repliesCount: note.repliesCount,
			reactionCount: Object.values(reactions).reduce((a, b) => a + b, 0),
			reactions: reactions,
			reactionEmojis: this.customEmojiService.populateEmojis(reactionEmojiNames, host),
			reactionAndUserPairCache: opts.withReactionAndUserPairCache ? reactionAndUserPairCache : undefined,
			emojis: host != null ? this.customEmojiService.populateEmojis(note.emojis, host) : undefined,
			tags: note.tags.length > 0 ? note.tags : undefined,
			fileIds: note.fileIds,
			files: packedFiles != null ? this.packAttachedFiles(note.fileIds, packedFiles) : this.driveFileEntityService.packManyByIds(note.fileIds),
			replyId: note.replyId,
			renoteId: note.renoteId,
			channelId: note.channelId ?? undefined,
			channel: channel ? {
				id: channel.id,
				name: channel.name,
				color: channel.color,
				isSensitive: channel.isSensitive,
				allowRenoteToExternal: channel.allowRenoteToExternal,
				// 旗鯖fork: プライベートチャンネルはチャンネル外リノート不可。フロントでメニューを抑制するため公開。
				isPrivate: channel.isPrivate,
				userId: channel.userId,
			} : undefined,
			mentions: note.mentions.length > 0 ? note.mentions : undefined,
			hasPoll: note.hasPoll || undefined,
			// 旗鯖fork: 宴(うたげ)の判定状態。宴ノートでなければ undefined。
			// 公開状態と、認証済み閲覧者だけの参加状態を初期表示に渡す。
			...await this.populateUtage(note, meId, opts._hint_),
			uri: note.uri ?? undefined,
			url: note.url ?? undefined,
			hasDeliveryTargets: note.deliveryTargets != null,
			...((meId === note.userId || iAmModerator) ? {
				deliveryTargets: note.deliveryTargets ? await (async () => {
					const deliveryTargets = note.deliveryTargets!;
					const instances = await this.instancesRepository.findBy({
						host: In(deliveryTargets.hosts),
					});
					const instanceMap = new Map(instances.map(i => [i.host, i.name]));

					return {
						mode: deliveryTargets.mode,
						hosts: deliveryTargets.hosts,
						names: deliveryTargets.hosts.map(host => instanceMap.get(host) ?? null),
					};
				})() : undefined,
			} : {}),

			...(opts.detail ? {
				clippedCount: note.clippedCount,

				// そもそもJOINしていない場合はundefined、JOINしたけど存在していなかった場合はnullで区別される
				// 旗鯖fork: 返信先のそのまた返信先は載せない（replyId は残る）。会話の根までさかのぼると、深さの分だけ問い合わせと JSON が増えるため。
				reply: opts._omitReply ? undefined : (note.replyId && (note.reply === null || ancestorNoteIds.has(note.replyId))) ? null : note.replyId ? nullIfEntityNotFound(this.pack(note.reply ?? note.replyId, me, {
					// NOTE: 기본값은 false 이지만, 2025.10.0 대응 과정에서 코드가 변경됨에 따라 MkSubNoteContent에서 myReaction을 불러오지 못하는 문제가 있으므로 true로 변경됨.
					// myReaction을 불러오지 못하면 자신이 리액션 했다는 정보를 불러오지 못하므로 이미 리액션을 했더라도 다시 눌러 리액션을 취소하는 기능을 사용할 수 없고, 리액션을 중복으로 등록하려고 시도하게됨.
					detail: true,
					skipHide: opts.skipHide,
					withReactionAndUserPairCache: opts.withReactionAndUserPairCache,
					_channelVisibilityChecked: true,
					_channelVisibilityContext: visibilityContext,
					_ancestorNoteIds: ancestorNoteIds,
					_omitReply: true,
					// 返信先の引用からも同じ上限で止める
					_renoteDepth: renoteDepth,
					_hint_: options?._hint_,
				})) : undefined,

				// そもそもJOINしていない場合はundefined、JOINしたけど存在していなかった場合はnullで区別される
				renote: (note.renoteId && (note.renote === null || ancestorNoteIds.has(note.renoteId))) ? null : note.renoteId ? nullIfEntityNotFound(this.pack(note.renote ?? note.renoteId, me, {
					detail: renoteDepth < MAX_RENOTE_DETAIL_DEPTH,
					_renoteDepth: renoteDepth + 1,
					skipHide: opts.skipHide,
					withReactionAndUserPairCache: opts.withReactionAndUserPairCache,
					_channelVisibilityChecked: true,
					_channelVisibilityContext: visibilityContext,
					_ancestorNoteIds: ancestorNoteIds,
					_hint_: options?._hint_,
				})) : undefined,

				poll: note.hasPoll ? this.populatePoll(note, meId) : undefined,

				...(meId ? {
					myReaction: this.populateMyReaction({
						id: note.id,
						reactions: reactions,
						reactionAndUserPairCache: reactionAndUserPairCache,
					}, meId, options?._hint_),
				} : {}),
			} : {}),
		});

		// 旗鯖fork: 管理者はノート可視性の自動変換をbypass (モデレーション目的)
		const meIsAdmin = visibilityContext.iAmAdministrator ?? (meId != null ? await this.roleService.isAdministrator({ id: meId }) : false);
		visibilityContext.iAmAdministrator = meIsAdmin;
		// Never mutate the shared Drive objects in the packMany cache.
		if (note.aiUsage?.append !== false && note.aiUsage != null) {
			if (packed.text != null) packed.text = noteUtils.aiText(packed.text, note.aiUsage, false);
			packed.files = packed.files?.map(file => ({
				...file,
				comment: noteUtils.aiCaption(file.comment, file.id, note.aiUsage, false),
			}));
		}
		this.treatVisibility(packed, meIsAdmin);

		if (!opts.skipHide) {
			// 深さの上限で reply を省いたときも、「自分への返信なら見せる」を同じに判定する
			const omittedReply = opts._omitReply || renoteDepth > MAX_RENOTE_DETAIL_DEPTH ? { userId: note.reply?.userId ?? note.replyUserId } : undefined;
			if (await this.shouldHideNote(packed, meId, { ...opts._hint_, channelVisibilityChecked: true, omittedReply })) this.hideNote(packed);
		}

		return packed;
	}

	@bindThis
	public async packMany(
		sourceNotes: MiNote[],
		me?: { id: MiUser['id'] } | null | undefined,
		options?: {
			detail?: boolean;
			skipHide?: boolean;
		},
	) {
		if (sourceNotes.length === 0) return [];
		const visibilityContext: ChannelVisibilityContext = { checkStaffFirst: true };
		const notes = options?.skipHide ? sourceNotes : await this.filterChannelVisibleNotesWithContext(sourceNotes, me?.id ?? null, visibilityContext);
		if (notes.length === 0) return [];

		const bufferedReactions = this.meta.enableReactionsBuffering ? await this.reactionsBufferingService.getMany([...getAppearNoteIds(notes)]) : null;

		const meId = me ? me.id : null;
		const myReactionsMap = new Map<MiNote['id'], string | null>();
		if (meId && options?.detail !== false) {
			// 再帰 pack へ渡す本人の状態を一括取得する。集計・ペアキャッシュは判定に使わない。
			const pending = [...notes];
			const visited = new Set<MiNote>();
			while (pending.length > 0) {
				const note = pending.pop();
				if (note == null || visited.has(note)) continue;
				visited.add(note);
				myReactionsMap.set(note.id, null);
				// 未 JOIN の子も既知の ID で先に取得し、それより深い未知の子は単体取得へ委ねる。
				if (note.replyId) myReactionsMap.set(note.replyId, null);
				if (note.renoteId) myReactionsMap.set(note.renoteId, null);
				if (note.reply) pending.push(note.reply);
				if (note.renote) pending.push(note.renote);
			}

			const myReactions = await this.noteReactionsRepository.find({
				where: {
					userId: meId,
					noteId: In([...myReactionsMap.keys()]),
				},
				select: { noteId: true, reaction: true },
			});
			for (const reaction of myReactions) {
				myReactionsMap.set(reaction.noteId, reaction.reaction);
			}
		}

		await this.customEmojiService.prefetchEmojis(this.aggregateNoteEmojis(notes));
		// TODO: 本当は renote とか reply がないのに renoteId とか replyId があったらここで解決しておく
		const fileIds = notes.map(n => [n.fileIds, n.renote?.fileIds, n.reply?.fileIds]).flat(2).filter(x => x != null);
		const packedFiles = fileIds.length > 0 ? await this.driveFileEntityService.packManyByIdsMap(fileIds) : new Map();
		const users = new Map<MiUser['id'], MiUser['id'] | MiUser>();
		// 旗鯖fork: 返信先・リノート元の投稿者も、JOIN 済みならその実体を使い、引き直さない。
		// 同じ人が重なったら今までどおり投稿者本人の側（後ろ）を優先する。
		for (const user of [
			...notes.map(({ reply, replyUserId }) => reply?.user ?? replyUserId).filter(x => x != null),
			...notes.map(({ renote, renoteUserId }) => renote?.user ?? renoteUserId).filter(x => x != null),
			...notes.map(({ user, userId }) => user ?? userId),
		]) {
			const userId = typeof user === 'string' ? user : user.id;
			if (typeof user !== 'string' || !users.has(userId)) {
				users.set(userId, user);
			}
		}
		const packedUsers = await this.userEntityService.packMany([...users.values()], me)
			.then(users => new Map(users.map(u => [u.id, u])));

		// 旗鯖fork: 宴(うたげ)セッションを一括取得して N+1 を解消する。
		//   - ローカル かつ 宴ワードを含むノートだけ DB を引く(個別 pack と同じ足切り)。
		//   - 再帰 pack で参照される reply/renote も hint で吸収するため候補に含める。
		const utageCandidateIds: MiNote['id'][] = [];
		for (const n of notes) {
			if (this.isUtageCandidate(n)) utageCandidateIds.push(n.id);
			if (n.reply && this.isUtageCandidate(n.reply)) utageCandidateIds.push(n.reply.id);
			if (n.renote && this.isUtageCandidate(n.renote)) utageCandidateIds.push(n.renote.id);
		}
		const utageSessionMap = new Map<string, MiUtageSession>();
		const utageViewer = meId && utageCandidateIds.length ? await this.usersRepository.findOneBy({ id: meId }) : null;
		if (utageCandidateIds.length > 0) {
			const sessions = await this.utageSessionsRepository.findBy({ noteId: In(utageCandidateIds) });
			for (const s of sessions) {
				utageSessionMap.set(s.noteId, s);
			}
		}

		// 旗鯖fork: 表示用チャンネル情報も一括取得する。閲覧判定時の最新情報を優先する。
		//   - JOIN 済み(note.channel が non-null)のものは不足分だけ hint に含める。
		//   - 再帰 pack で参照される reply/renote の channelId も対象にする。
		const channelMap = visibilityContext.channels ?? new Map<MiChannel['id'], MiChannel>();
		const collectChannel = (n: MiNote) => {
			if (n.channelId != null && n.channel != null && !channelMap.has(n.channelId)) channelMap.set(n.channelId, n.channel);
		};
		const channelIdsNeeded = new Set<MiChannel['id']>();
		const collectChannelId = (n: MiNote) => {
			if (n.channelId != null && n.channel == null && !channelMap.has(n.channelId)) {
				channelIdsNeeded.add(n.channelId);
			}
		};
		for (const n of notes) {
			collectChannel(n);
			if (n.reply) collectChannel(n.reply);
			if (n.renote) collectChannel(n.renote);
		}
		for (const n of notes) {
			collectChannelId(n);
			if (n.reply) collectChannelId(n.reply);
			if (n.renote) collectChannelId(n.renote);
		}
		if (channelIdsNeeded.size > 0) {
			const channels = await this.channelsRepository.findBy({ id: In([...channelIdsNeeded]) });
			for (const c of channels) channelMap.set(c.id, c);
		}

		// roleService.isModerator は packMany 全体で 1 回だけ呼ぶ。
		const iAmModerator = visibilityContext.iAmModerator ?? (me ? await this.roleService.isModerator(me as MiUser) : false);
		visibilityContext.iAmModerator = iAmModerator;

		// 旗鯖fork: フォローの有無で見え方が決まるノートの投稿者を、参照先の分も含めて 1 回で調べる。
		// 管理者は shouldHideNote がフォローを見る前に通すので、調べない。
		let following: FollowingHint | undefined;
		if (meId != null && !options?.skipHide) {
			const followeeIds = new Set<MiUser['id']>();
			for (const n of notes.flatMap(n => options?.detail === false ? [n] : [n, n.reply, n.renote])) {
				if (n && this.mayDependOnFollowing(n, packedUsers.get(n.userId), meId)) followeeIds.add(n.userId);
			}
			if (followeeIds.size > 0 && !(visibilityContext.iAmAdministrator ??= await this.roleService.isAdministrator({ id: meId }))) {
				following = await this.fetchFollowingHint(followeeIds, meId);
			}
		}

		const packedNotes = await Promise.all(notes.map(async n => {
			try {
				return await this.pack(n, me, {
					...options,
					_channelVisibilityChecked: true,
					_channelVisibilityContext: visibilityContext,
					_hint_: {
						bufferedReactions,
						myReactions: myReactionsMap,
						packedFiles,
						packedUsers,
						utageSessionMap,
						utageViewer,
						channelMap,
						iAmModerator,
						following,
					},
				});
			} catch (err) {
				if (err instanceof PrivateChannelNoteVisibilityError) return null;
				throw err;
			}
		}));
		return packedNotes.filter((note): note is Packed<'Note'> => note != null);
	}

	@bindThis
	public aggregateNoteEmojis(notes: MiNote[]) {
		const emojis: { name: string | null; host: string | null; }[] = [];
		const pushEmojis = (names: string[], host: string | null) => {
			for (const name of names) {
				emojis.push(this.customEmojiService.parseEmojiStr(name, host));
			}
		};

		const processedUserIds = new Set<MiUser['id']>();
		const pushUserEmojis = (user: MiUser, host: string | null) => {
			if (processedUserIds.has(user.id)) return;
			processedUserIds.add(user.id);
			pushEmojis(user.emojis, host);
		};

		for (const note of notes) {
			pushEmojis(note.emojis, note.userHost);
			if (note.renote) {
				pushEmojis(note.renote.emojis, note.renote.userHost);
				if (note.renote.user) {
					pushUserEmojis(note.renote.user, note.renote.userHost);
				}
			}
			for (const reaction of Object.keys(note.reactions)) {
				const decoded = this.reactionService.decodeReaction(reaction);
				if (decoded.name != null) emojis.push({ name: decoded.name, host: decoded.host ?? null });
			}
			if (note.user) {
				pushUserEmojis(note.user, note.userHost);
			}
		}
		return emojis.filter(x => x.name != null && x.host != null) as { name: string; host: string; }[];
	}

	@bindThis
	private findNoteOrFail(id: string): Promise<MiNote> {
		return this.notesRepository.findOneOrFail({
			where: { id },
			relations: { user: true, renote: true, reply: true },
		});
	}

	@bindThis
	public async fetchDiffs(noteIds: MiNote['id'][], meId: MiUser['id'] | null = null) {
		if (noteIds.length === 0) return [];
		if (meId == null && this.meta.ugcVisibilityForVisitor === 'none') return [];

		const fetched = await this.notesRepository.find({
			where: {
				id: In(noteIds),
			},
			select: {
				id: true,
				userId: true,
				channelId: true,
				userHost: true,
				visibility: true,
				visibleUserIds: true,
				mentions: true,
				replyUserId: true,
				// 旗鯖fork: 無いとチャンネルの判定が「未取得」とみなして引き直す
				replyId: true,
				renoteId: true,
				reactions: true,
				reactionAndUserPairCache: true,
			},
		});

		// 旗鯖fork: 可視判定の材料（チャンネル・投稿者・フォロー）をまとめて引く。判定の式は isVisibleForMe のまま。
		const channelVisibleNotes = await this.filterChannelVisibleNotes(fetched, meId);
		// 管理者は投稿者の設定を見ずに判定するので、フォロワー限定の分だけ引く。
		const iAmAdministrator = meId != null && await this.roleService.isAdministrator({ id: meId });
		const authorIds = new Set(channelVisibleNotes
			.filter(note => note.userId !== meId && (!iAmAdministrator || note.visibility === 'followers'))
			.map(note => note.userId));
		const users = authorIds.size === 0 ? new Map<MiUser['id'], MiUser>() : new Map((await this.usersRepository.find({
			where: { id: In(meId == null ? [...authorIds] : [...authorIds, meId]) },
			select: { id: true, host: true, requireSigninToViewContents: true, makeNotesHiddenBefore: true, makeNotesFollowersOnlyBefore: true },
		})).map(user => [user.id, user]));
		const following = meId == null ? undefined : await this.fetchFollowingHint(new Set(channelVisibleNotes
			.filter(note => this.mayDependOnFollowing(note, users.get(note.userId), meId))
			.map(note => note.userId)), meId);
		const viewer = meId == null ? undefined : users.get(meId);

		const notes: MiNote[] = [];
		for (const note of channelVisibleNotes) {
			// 列を絞った投稿者は、判定に渡すだけにしてノートには付けない。
			if (await this.isVisibleForMe({ ...note, user: users.get(note.userId) }, meId, { channelVisibilityChecked: true, following, viewer })) {
				notes.push(note);
			}
		}

		const bufferedReactionsMap = this.meta.enableReactionsBuffering ? await this.reactionsBufferingService.getMany(noteIds) : null;

		const packings = notes.map(note => {
			const bufferedReactions = bufferedReactionsMap?.get(note.id);
			//const reactionAndUserPairCache = note.reactionAndUserPairCache.concat(bufferedReactions.pairs.map(x => x.join('/')));

			const reactions = this.reactionService.convertLegacyReactions(this.reactionsBufferingService.mergeReactions(note.reactions, bufferedReactions?.deltas ?? {}));

			const reactionEmojiNames = Object.keys(reactions)
				.filter(x => x.startsWith(':') && x.includes('@') && !x.includes('@.')) // リモートカスタム絵文字のみ
				.map(x => this.reactionService.decodeReaction(x).reaction.replaceAll(':', ''));

			return this.customEmojiService.populateEmojis(reactionEmojiNames, note.userHost).then(reactionEmojis => ({
				id: note.id,
				reactions,
				reactionEmojis,
			}));
		});

		return await Promise.all(packings);
	}
}
