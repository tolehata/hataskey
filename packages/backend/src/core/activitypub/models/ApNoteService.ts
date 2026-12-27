/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { forwardRef, Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { PollsRepository, EmojisRepository, MiMeta, NotesRepository } from '@/models/_.js';
import type { Config } from '@/config.js';
import type { MiRemoteUser } from '@/models/User.js';
import type { MiNote } from '@/models/Note.js';
import { toArray, unique } from '@/misc/prelude/array.js';
import type { MiEmoji } from '@/models/Emoji.js';
import { AppLockService } from '@/core/AppLockService.js';
import type { MiDriveFile } from '@/models/DriveFile.js';
import { NoteCreateService } from '@/core/NoteCreateService.js';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import type Logger from '@/logger.js';
import { IdService } from '@/core/IdService.js';
import { PollService } from '@/core/PollService.js';
import { StatusError } from '@/misc/status-error.js';
import { UtilityService } from '@/core/UtilityService.js';
import { bindThis } from '@/decorators.js';
import { checkHttps } from '@/misc/check-https.js';
import { isDuplicateKeyValueError } from '@/misc/is-duplicate-key-value-error.js';
import type { CustomEmojiService } from '@/core/CustomEmojiService.js';
import { normalizeEmojiHost } from '@/misc/normalize-emoji-host.js';
import { getQuoteUrls, normalizeQuoteUrl } from '@/misc/ap-quote.js';
import { NoteUpdateService } from '@/core/NoteUpdateService.js';
import { IdentifiableError } from '@/misc/identifiable-error.js';
import { getOneApId, getApId, getOneApHrefNullable, validPost, parseApEmoji, getApType } from '../type.js';
import { ApLoggerService } from '../ApLoggerService.js';
import { ApMfmService } from '../ApMfmService.js';
import { ApDbResolverService } from '../ApDbResolverService.js';
import { ApResolverService } from '../ApResolverService.js';
import { ApAudienceService } from '../ApAudienceService.js';
import { ApPersonService } from './ApPersonService.js';
import { extractApHashtags } from './tag.js';
import { ApMentionService } from './ApMentionService.js';
import { ApQuestionService } from './ApQuestionService.js';
import { ApImageService } from './ApImageService.js';
import type { Resolver } from '../ApResolverService.js';
import type { IObject, IPost } from '../type.js';

// 旗鯖fork: Resolver が投げる、同じ処理の中では何度試しても取れない失敗
const RESOLVER_EXHAUSTED_ERROR_IDS = [
	'd592da9f-822f-4d91-83d7-4ceefabcf3d2', // hit recursion limit
	'0dc86cf6-7cd6-4e56-b1e6-5903d62d7ea5', // cannot resolve already resolved one
];

@Injectable()
export class ApNoteService {
	private logger: Logger;

	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.meta)
		private meta: MiMeta,

		@Inject(DI.pollsRepository)
		private pollsRepository: PollsRepository,

		@Inject(DI.emojisRepository)
		private emojisRepository: EmojisRepository,

		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		private idService: IdService,
		private apMfmService: ApMfmService,
		private apResolverService: ApResolverService,

		// 循環参照のため / for circular dependency
		@Inject(forwardRef(() => ApPersonService))
		private apPersonService: ApPersonService,

		private utilityService: UtilityService,
		private apAudienceService: ApAudienceService,
		private apMentionService: ApMentionService,
		private apImageService: ApImageService,
		private apQuestionService: ApQuestionService,
		private appLockService: AppLockService,
		private pollService: PollService,
		private noteCreateService: NoteCreateService,
		private noteEntityService: NoteEntityService,
		private noteUpdateService: NoteUpdateService,
		private apDbResolverService: ApDbResolverService,
		private apLoggerService: ApLoggerService,
		@Inject('CustomEmojiService') private customEmojiService: CustomEmojiService,
	) {
		this.logger = this.apLoggerService.logger;
	}

	@bindThis
	public validateNote(object: IObject, uri: string, actor?: MiRemoteUser): Error | null {
		const expectHost = this.utilityService.punyHost(uri);
		const apType = getApType(object);

		if (apType == null || !validPost.includes(apType)) {
			return new IdentifiableError('d450b8a9-48e4-4dab-ae36-f4db763fda7c', `invalid Note: invalid object type ${apType ?? 'undefined'}`);
		}

		const idHost = object.id && this.utilityService.punyHost(object.id);
		if (object.id && idHost !== expectHost) {
			return new IdentifiableError('d450b8a9-48e4-4dab-ae36-f4db763fda7c', `invalid Note: id has different host. expected: ${expectHost}, actual: ${idHost}`);
		}

		const actualHost = object.attributedTo && this.utilityService.punyHost(getOneApId(object.attributedTo));
		if (object.attributedTo && actualHost !== expectHost) {
			return new IdentifiableError('d450b8a9-48e4-4dab-ae36-f4db763fda7c', `invalid Note: attributedTo has different host. expected: ${expectHost}, actual: ${actualHost}`);
		}

		if (object.published && !this.idService.isSafeT(new Date(object.published).valueOf())) {
			return new IdentifiableError('d450b8a9-48e4-4dab-ae36-f4db763fda7c', 'invalid Note: published timestamp is malformed');
		}

		if (actor) {
			const attribution = (object.attributedTo) ? getOneApId(object.attributedTo) : actor.uri;

			if (attribution !== actor.uri) {
				return new IdentifiableError('d450b8a9-48e4-4dab-ae36-f4db763fda7c', `invalid Note: attribution does not match the actor that send it. attribution: ${attribution}, actor: ${actor.uri}`);
			}
		}

		return null;
	}

	/**
	 * Noteをフェッチします。
	 *
	 * Misskeyに対象のNoteが登録されていればそれを返します。
	 */
	@bindThis
	public async fetchNote(object: string | IObject): Promise<MiNote | null> {
		return await this.apDbResolverService.getNoteFromApId(object);
	}

	/**
	 * Noteを作成します。
	 */
	@bindThis
	public async createNote(value: string | IObject, actor?: MiRemoteUser, resolver?: Resolver, silent = false): Promise<MiNote | null> {
		// eslint-disable-next-line no-param-reassign
		if (resolver == null) resolver = this.apResolverService.createResolver();

		const entryUri = getApId(value);

		// 旗鯖fork: 同じ処理で取得済みなら、取り直さずにその内容を使う。検証は取得したときと同じに行う
		const fetched = typeof value === 'string' ? resolver.takeFetchedPost(value) : undefined;
		const object = fetched ?? await resolver.resolve(value);

		const err = this.validateNote(object, entryUri, actor);
		if (err) {
			this.logger.error(err.message, {
				resolver: { history: resolver.getHistory() },
				value,
				object,
			});
			throw err;
		}

		const note = object as IPost;

		this.logger.debug(`Note fetched: ${JSON.stringify(note, null, 2)}`);

		if (note.id == null) {
			throw new Error('Refusing to create note without id');
		}

		if (!checkHttps(note.id)) {
			throw new Error('unexpected schema of note.id: ' + note.id);
		}

		const url = getOneApHrefNullable(note.url);

		if (url && !checkHttps(url)) {
			throw new Error('unexpected schema of note url: ' + url);
		}

		this.logger.info(`Creating the Note: ${note.id}`);

		// 投稿者をフェッチ
		if (note.attributedTo == null) {
			throw new Error('invalid note.attributedTo: ' + note.attributedTo);
		}

		const uri = getOneApId(note.attributedTo);

		// ローカルで投稿者を検索し、もし凍結されていたらスキップ
		// eslint-disable-next-line no-param-reassign
		actor ??= await this.apPersonService.fetchPerson(uri) as MiRemoteUser | undefined;
		if (actor && actor.isSuspended) {
			throw new IdentifiableError('85ab9bd7-3a41-4530-959d-f07073900109', 'actor has been suspended');
		}

		const apMentionRawCount = new Set(this.apMentionService.extractApMentionObjects(note.tag).map(x => x.href)).size;
		const apMentions = await this.apMentionService.extractApMentions(note.tag, resolver);
		const apHashtags = extractApHashtags(note.tag);

		const cw = note.summary === '' ? null : note.summary;

		// テキストのパース
		let text: string | null = null;
		let html: string | null = null;
		if (note.source?.mediaType === 'text/x.misskeymarkdown' && typeof note.source.content === 'string') {
			text = note.source.content;
		} else if (typeof note._misskey_content !== 'undefined') {
			text = note._misskey_content;
		} else if (typeof note.content === 'string') {
			html = note.content;
			// Check the complete content before resolving a quote or registering attachments.
			text = this.apMfmService.htmlToMfm(html, { tag: note.tag });
		}

		const poll = await this.apQuestionService.extractPollFromQuestion(note, resolver).catch(() => undefined);

		//#region Contents Check
		// 添付ファイルとユーザーをこのサーバーで登録する前に内容をチェックする
		/**
		 * 禁止ワードチェック
		 */
		const hasProhibitedWords = this.noteCreateService.checkProhibitedWordsContain({ cw, text, pollChoices: poll?.choices });
		if (hasProhibitedWords) {
			throw new IdentifiableError('689ee33f-f97c-479a-ac49-1b9f8140af99', 'Note contains prohibited words');
		}
		//#endregion

		// eslint-disable-next-line no-param-reassign
		actor ??= await this.apPersonService.resolvePerson(uri, resolver) as MiRemoteUser;

		// 解決した投稿者が凍結されていたらスキップ
		if (actor.isSuspended) {
			throw new IdentifiableError('85ab9bd7-3a41-4530-959d-f07073900109', 'actor has been suspended');
		}

		const noteAudience = await this.apAudienceService.parseAudience(actor, note.to, note.cc, resolver);
		let visibility = noteAudience.visibility;
		const visibleUsers = noteAudience.visibleUsers;

		// Audience (to, cc) が指定されてなかった場合
		if (visibility === 'specified' && visibleUsers.length === 0) {
			if (typeof value === 'string') {	// 入力がstringならばresolverでGETが発生している
				// こちらから匿名GET出来たものならばpublic
				visibility = 'public';
			}
		}

		// 添付ファイル
		const files: MiDriveFile[] = [];

		for (const attach of toArray(note.attachment)) {
			attach.sensitive ??= note.sensitive;
			const file = await this.apImageService.resolveImage(actor, attach);
			if (file) files.push(file);
		}

		// 旗鯖fork: ここから先で返信先や引用先がこの投稿を指すのは循環なので、もう一度登録させない
		resolver.takeFetchedPost(entryUri);

		// リプライ
		const reply: MiNote | null = note.inReplyTo
			? await this.resolveNote(note.inReplyTo, { resolver })
				.then(async x => {
					if (x == null) {
						this.logger.warn('Specified inReplyTo, but not found');
						throw new Error('inReplyTo not found');
					}

					// 上流 2026.11.1: ローカルのリプライ先をactorが閲覧できない場合は存在しないものとして扱う
					// (localOnlyのノートはリモートユーザーからは参照できない)
					// リモートのノートの公開範囲は配送元サーバーが判断するため、ここではチェックしない
					if (x.userHost === null && (x.localOnly || !(await this.noteEntityService.isVisibleForMe(x, actor.id)))) {
						this.logger.warn('Specified inReplyTo, but not visible to the actor');
						throw new StatusError('inReplyTo not found', 404, 'inReplyTo not found');
					}

					return x;
				})
				.catch(async err => {
					this.logger.warn(`Error in inReplyTo ${note.inReplyTo} - ${err.statusCode ?? err}`);
					throw err;
				})
			: null;

		// 引用
		let quote: MiNote | undefined | null = null;
		let quoteUrls: string[] = [];

		if (note._misskey_quote ?? note.quoteUrl) {
			const tryResolveNote = async (uri: string): Promise<
				| { status: 'ok'; res: MiNote; uri: string }
				| { status: 'permerror' | 'temperror' }
			> => {
				if (!/^https?:/.test(uri)) return { status: 'permerror' };
				try {
					// 旗鯖fork: 返信と同じ resolver を渡し、引用をたどって取りに行く数も 1 回の処理の上限に含める（上流 2026.12.1 と同じ）
					const res = await this.resolveNote(uri, { resolver });
					if (res == null) return { status: 'permerror' };
					// 上流 2026.11.1: localOnly のローカルノートはリモートから引用させない
					if (res.userHost === null && res.localOnly) return { status: 'permerror' };
					return { status: 'ok', res, uri };
				} catch (e) {
					// 旗鯖fork: 取りに行く数の上限に達したときと、同じ処理で取得済みのときは、やり直しても結果が変わらない。
					// 一時の失敗にすると受信のやり直しのたびに上限まで取り直すので、引用なしで保存する。
					// 同じ処理の中で前の取得が一時的に失敗していたときは、Resolver が別の id で知らせるので、やり直しに回る
					const isResolverExhausted = e instanceof IdentifiableError && RESOLVER_EXHAUSTED_ERROR_IDS.includes(e.id);
					return {
						status: isResolverExhausted || (e instanceof StatusError && !e.isRetryable) ? 'permerror' : 'temperror',
					};
				}
			};

			const uris = unique([note._misskey_quote, note.quoteUrl].filter(x => x != null));
			const results = await Promise.all(uris.map(tryResolveNote));

			const resolved = results.filter((x): x is { status: 'ok'; res: MiNote; uri: string } => x.status === 'ok');
			quote = resolved.at(0)?.res;
			if (quote) {
				const quoteId = quote.id;
				quoteUrls = [...getQuoteUrls(quote, this.config.url), ...resolved.filter(x => x.res.id === quoteId).map(x => x.uri)];
			}
			if (!quote) {
				if (results.some(x => x.status === 'temperror')) {
					throw new Error('quote resolve failed');
				}
			}
		}

		if (html != null && quote) {
			text = this.apMfmService.htmlToMfm(html, { tag: note.tag, quoteUrls });
		}

		// vote
		if (reply && reply.hasPoll) {
			const poll = await this.pollsRepository.findOneByOrFail({ noteId: reply.id });

			const tryCreateVote = async (name: string, index: number): Promise<null> => {
				if (poll.expiresAt && Date.now() > new Date(poll.expiresAt).getTime()) {
					this.logger.warn(`vote to expired poll from AP: actor=${actor.username}@${actor.host}, note=${note.id}, choice=${name}`);
				} else if (index >= 0) {
					this.logger.info(`vote from AP: actor=${actor.username}@${actor.host}, note=${note.id}, choice=${name}`);
					await this.pollService.vote(actor, reply, index);

					// リモートフォロワーにUpdate配信（旗鯖fork: 続けて入った票は 30 秒ごとにまとめる）
					this.pollService.deliverQuestionUpdate(reply);
				}
				return null;
			};

			if (note.name) {
				return await tryCreateVote(note.name, poll.choices.findIndex(x => x === note.name));
			}
		}

		const apEmojis = await this.extractNoteEmojiNames(note, actor.host);

		try {
			return await this.noteCreateService.create(actor, {
				createdAt: note.published ? new Date(note.published) : null,
				updatedAt: note.updated ? new Date(note.updated) : null,
				files,
				reply,
				renote: quote,
				// 旗鯖fork: Event 型（題名と日時を持つオブジェクト）も普通のノートとして取り込む。題名は name に残り、表示の本文に【題名】と元の URL が付く
				name: note.name,
				cw,
				text,
				localOnly: false,
				disableRightClick: note.disableRightClick,
				visibility,
				visibleUsers,
				apMentions,
				apMentionRawCount,
				apHashtags,
				apEmojis,
				poll,
				uri: note.id,
				url: url,
				deleteAt: note.deleteAt ? new Date(note.deleteAt) : null,
			}, silent);
		} catch (err: any) {
			if (err.name !== 'duplicated') {
				throw err;
			}
			this.logger.info('The note is already inserted while creating itself, reading again');
			const duplicate = await this.fetchNote(value);
			if (!duplicate) {
				throw new Error('The note creation failed with duplication error even when there is no duplication');
			}
			return duplicate;
		}
	}

	@bindThis
	public async updateNote(value: string | IObject, target: MiNote, resolver?: Resolver, silent = false): Promise<MiNote | null> {
		if (resolver == null) resolver = this.apResolverService.createResolver();

		const object = await resolver.resolve(value);
		const entryUri = getApId(value);

		const err = this.validateNote(object, entryUri);
		if (err) {
			this.logger.error(err.message, {
				resolver: { history: resolver.getHistory() },
				value,
				object,
			});
			throw new Error('invalid note');
		}

		const note = object as IPost;

		// 投稿者をフェッチ
		if (note.attributedTo == null) {
			throw new Error('invalid note.attributedTo: ' + note.attributedTo);
		}

		const actor = await this.apPersonService.resolvePerson(getOneApId(note.attributedTo), resolver) as MiRemoteUser;
		if (actor.id !== target.userId) throw new StatusError('note author does not match the stored author', 403);

		// 投稿者が凍結されていたらスキップ
		if (actor.isSuspended) {
			throw new Error('actor has been suspended');
		}

		// 旗鯖fork: その投稿がいま使っていて URL の変わらない添付は、取り直さない
		const files = await this.apImageService.resolveUpdatedAttachments(actor, note, target.fileIds);

		const cw = note.summary === '' ? null : note.summary;

		// テキストのパース
		let text: string | null = null;
		if (note.source?.mediaType === 'text/x.misskeymarkdown' && typeof note.source.content === 'string') {
			text = note.source.content;
		} else if (typeof note._misskey_content !== 'undefined') {
			text = note._misskey_content;
		} else if (typeof note.content === 'string') {
			let quoteUrls: string[] = [];
			// Updates do not change renoteId. Only suppress a fallback for that existing relationship.
			if (target.renoteId && (note._misskey_quote || note.quoteUrl)) {
				const quote = await this.notesRepository.findOneBy({ id: target.renoteId });
				if (quote) {
					const retainedUrls = getQuoteUrls(quote, this.config.url);
					if ([note._misskey_quote, note.quoteUrl].some(url => url != null && retainedUrls.includes(normalizeQuoteUrl(url) ?? ''))) {
						quoteUrls = retainedUrls;
					}
				}
			}
			text = this.apMfmService.htmlToMfm(note.content, { tag: note.tag, quoteUrls });
		}

		const apHashtags = extractApHashtags(note.tag);

		const apEmojis = await this.extractNoteEmojiNames(note, actor.host);

		const poll = await this.apQuestionService.extractPollFromQuestion(note, resolver).catch(() => undefined);

		try {
			return await this.noteUpdateService.update(actor, {
				updatedAt: note.updated ? new Date(note.updated) : null,
				files,
				name: note.name ?? null,
				cw,
				text,
				disableRightClick: note.disableRightClick,
				apHashtags,
				apEmojis,
				poll,
				deleteAt: note.deleteAt,
			}, target, silent);
		} catch (err: any) {
			this.logger.warn(`note update failed: ${err}`);
			return err;
		}
	}

	/**
	 * Noteを解決します。
	 *
	 * Misskeyに対象のNoteが登録されていればそれを返し、そうでなければ
	 * リモートサーバーからフェッチしてMisskeyに登録しそれを返します。
	 */
	@bindThis
	public async resolveNote(value: string | IObject, options: { sentFrom?: URL, resolver?: Resolver } = {}): Promise<MiNote | null> {
		const uri = getApId(value);

		if (!this.utilityService.isFederationAllowedUri(uri)) {
			throw new StatusError('blocked host', 451);
		}

		const unlock = await this.appLockService.getApLock(uri);

		try {
			//#region このサーバーに既に登録されていたらそれを返す
			const exist = await this.fetchNote(uri);
			if (exist) return exist;
			//#endregion

			if (this.utilityService.isUriLocal(uri)) {
				throw new StatusError('cannot resolve local note', 400, 'cannot resolve local note');
			}

			// リモートサーバーからフェッチしてきて登録
			// ここでuriの代わりに添付されてきたNote Objectが指定されていると、サーバーフェッチを経ずにノートが生成されるが
			// 添付されてきたNote Objectは偽装されている可能性があるため、常にuriを指定してサーバーフェッチを行う。
			const createFrom = options.sentFrom?.origin === new URL(uri).origin ? value : uri;
			return await this.createNote(createFrom, undefined, options.resolver, true);
		} finally {
			unlock();
		}
	}

	private async extractNoteEmojiNames(note: IPost, host: string): Promise<string[]> {
		if (this.utilityService.isMediaSilencedHost(this.meta.mediaSilencedHosts, host)) return [];
		return (await this.extractEmojis(note.tag ?? [], host)).map(emoji => emoji.name);
	}

	@bindThis
	public async extractEmojis(tags: IObject | IObject[], actorHost: string): Promise<MiEmoji[]> {
		const host = normalizeEmojiHost(actorHost);
		if (host == null) return [];

		const byName = new Map<string, NonNullable<ReturnType<typeof parseApEmoji>>>();
		for (const raw of toArray(tags)) {
			const tag = parseApEmoji(raw);
			// 上流 2026.11.1: 画像URLが https の絶対URLでない絵文字は取り込まない
			// （parseApEmoji は相対URLを既に弾いているが、http も上流と同じく本番では受け付けない）
			if (tag != null && checkHttps(tag.url) && !byName.has(tag.name)) byName.set(tag.name, tag);
		}
		if (byName.size === 0) return [];

		const existing = new Map((await this.emojisRepository.findBy({
			host, name: In([...byName.keys()]),
		})).map(emoji => [emoji.name, emoji]));

		return Promise.all([...byName.values()].map(async tag => {
			const { name } = tag;
			const metadata = { uri: tag.uri, license: tag.license, updatedAt: new Date() };
			let emoji = existing.get(name);
			if (!emoji) {
				try {
					const inserted = await this.emojisRepository.insertOne({
						id: this.idService.gen(), host, name, aliases: [], originalUrl: tag.url, publicUrl: tag.url, ...metadata,
					});
					this.customEmojiService.notifyRemoteEmojiUpdated(name, host);
					return inserted;
				} catch (error) {
					if (!isDuplicateKeyValueError(error)) throw error;
					// Another note may have registered this same host/name since the bulk lookup.
					emoji = await this.emojisRepository.findOneBy({ host, name }) ?? undefined;
					if (!emoji) throw error;
				}
			}
			if (emoji.updatedAt != null && !(tag.uri != null && emoji.uri == null) &&
				!(tag.updated > emoji.updatedAt.getTime()) && emoji.originalUrl === tag.url) return emoji;

			// 旗鯖fork: 下の UPDATE が書く画像の URL・uri・ライセンスがすべて手元と同じなら、受け取った時刻だけを進め、
			// 全プロセスのキャッシュを捨てる通知と読み直しをしない。updatedAt を持たない絵文字を毎回「今の時刻」で送る
			// サーバーがあり、届くたびに新しいと判定されるため。時刻は、遅れて届いた古いタグを捨てる判定に要る。
			// uri の無いタグ (undefined) と手元の空の uri (null) は === で外れ、今までどおり更新する。
			if (emoji.updatedAt != null && emoji.originalUrl === tag.url && emoji.uri === tag.uri && emoji.license === tag.license) {
				const { updatedAt } = metadata;
				const touched = await this.emojisRepository.update({ id: emoji.id, host, name, originalUrl: emoji.originalUrl }, { updatedAt });
				if (touched.affected) return { ...emoji, updatedAt };
			}

			// A metadata-only refresh must keep a cached public image. If another delivery has already
			// changed the source, read its committed result instead of overwriting it from this snapshot.
			const updated = await this.emojisRepository.update({ id: emoji.id, host, name, originalUrl: emoji.originalUrl }, {
				...metadata, ...(emoji.originalUrl === tag.url ? {} : { originalUrl: tag.url, publicUrl: tag.url }),
			});
			if (updated.affected) this.customEmojiService.notifyRemoteEmojiUpdated(name, host);
			return this.emojisRepository.findOneByOrFail({ host, name });
		}));
	}
}
