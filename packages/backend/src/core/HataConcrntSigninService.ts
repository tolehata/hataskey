/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: コンカレントのアプリでの本人確認（CIP-17）と、Hataskey のアカウント・登録申請との連携を扱う。
 * 要求と検証は @concrnt/auth-client に任せる。API の層は、このサービスだけを呼ぶ。
 * ID Token・pollToken・browserToken・引換券は、ログにもエラーにも出さない。
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { AuthError, ConcrntAuth } from '@concrnt/auth-client';
import type { AuthErrorCode, AuthorizationResponseParams, LoginResult } from '@concrnt/auth-client';
import { In, QueryFailedError } from 'typeorm';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import type * as Redis from 'ioredis';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import type { Config } from '@/config.js';
import { IdService } from '@/core/IdService.js';
import type { MiMeta } from '@/models/Meta.js';
import { MiHataConcrntSignin } from '@/models/HataConcrntSignin.js';
import { MiUser } from '@/models/User.js';
import type { MiLocalUser } from '@/models/User.js';
import { MiUserProfile } from '@/models/UserProfile.js';
import type { HataConcrntSigninsRepository, UsersRepository } from '@/models/_.js';
import { ConcrntProofStore } from './hata-concrnt-signin/proof.js';
import type { ConcrntIdentity } from './hata-concrnt-signin/proof.js';
import { RedisAuthStore, hideWriteError } from './hata-concrnt-signin/store.js';
import { concrntSigninOrigin, sanitizeConcrntDomain, sanitizeConcrntName, sanitizeReturnTo } from './hata-concrnt-signin/text.js';

export type { ConcrntIdentity };

/** 要求に付けておく内容。browserHash は browserToken の SHA-256（hex）。startedAt は始めた時刻（ミリ秒） */
export type ConcrntRequestContext =
	| { purpose: 'signin'; mode: 'switch' | 'add'; returnTo: string; browserHash: string }
	| { purpose: 'apply' }
	| { purpose: 'link'; userId: MiUser['id']; startedAt: number };

type ConcrntStoredDelivery = { context: ConcrntRequestContext } & (
	| { status: 'ok'; identity: ConcrntIdentity }
	| { status: 'denied' });

/** 要求の結果。first は、同じ要求の結果を初めて渡すときだけ true（受け取り直しは false） */
export type ConcrntDelivery = { first: boolean; proofToken: string } & ConcrntStoredDelivery;

export type ConcrntPollExpectation = { purpose: 'signin' } | { purpose: 'apply' } | { purpose: 'link'; userId: MiUser['id'] };

export type ConcrntLinkState = { kind: 'none' } | { kind: 'user'; user: MiLocalUser } | { kind: 'application' };

export type ConcrntStartInput =
	| { purpose: 'signin'; mode: 'switch' | 'add'; returnTo?: unknown }
	| { purpose: 'apply' }
	/** startedAt は、本人かを確かめ始めた時刻（ミリ秒）。確かめている間に解除やパスワードのリセットが済んだら、無効にするため */
	| { purpose: 'link'; userId: MiUser['id']; startedAt?: number };

export type ConcrntStarted = { postUri: string; displayCode: string; exp: number; pollToken: string; fragmentUri?: string; browserToken?: string };

const ERROR_MESSAGES = {
	unavailable: 'Concrnt sign-in is unavailable',
	requestExpired: 'Concrnt request is invalid or expired',
	proofExpired: 'Concrnt proof is invalid or expired',
	taken: 'Concrnt account is already linked',
	alreadyHasLink: 'User already has a linked Concrnt account',
	moveForbidden: 'Linked Concrnt account cannot be moved',
} as const;

export class HataConcrntSigninError extends Error {
	/**
	 * authCode は、ライブラリの AuthError の code だけを写したもの（'invalid_request' は、無い・期限切れ・応答済みの要求）。
	 * 元の文には送られた ID Token の断片が入りうるので、文も cause も持たない。
	 */
	constructor(public readonly reason: keyof typeof ERROR_MESSAGES, public readonly authCode: AuthErrorCode | null = null) {
		super(ERROR_MESSAGES[reason]);
		this.name = 'HataConcrntSigninError';
	}
}

const REDIRECT_PATH = '/signin/concrnt';
const MAX_TOKEN_LENGTH = 256;

const DELIVERY_PREFIX = 'hata:concrnt-signin:delivery:';
const SIGNIN_RECORD_PREFIX = 'hata:concrnt-signin:signin-record:';
const TAKING_PREFIX = 'hata:concrnt-signin:delivery-taking:';
const FIRST_PREFIX = 'hata:concrnt-signin:delivery-first:';
const UNLINKED_PREFIX = 'hata:concrnt-signin:unlinked:';
/**
 * 「連携を解除した」の印（秒）。解除の前に始めたもので、パスワードなしに連携まで進めるもののどれよりも長く残す。
 * 最も長いのは、要求 300 ＋ 結果の余裕 60 ＋ 受け取り直し 120 ＋ link・move の引換券 300 ＝ 780 秒
 */
const UNLINKED_TTL = 1800;
/** 受け取り直せる時間（秒） */
const DELIVERY_TTL = 120;
/** 「初めて渡した」の印は、控えより先に消えないようにする（秒） */
const FIRST_TTL = DELIVERY_TTL * 2;
/** 「ログインの記録を残した」の印も、受け取り直せる間は消えないようにする（秒） */
const SIGNIN_RECORD_TTL = DELIVERY_TTL * 2;
/** 取り出している間の印（秒）。取り出した側が止まっても、ほかの問い合わせを長く待たせない */
const TAKING_TTL = 5;
const TAKING_WAIT_MS = 3000;
const TAKING_RETRY_MS = 50;

/** この表の一意の制約。違反したら、行を読み直して決める */
const UNIQUE_CONSTRAINTS = ['IDX_hata_concrnt_signin_ccid', 'IDX_hata_concrnt_signin_user', 'IDX_hata_concrnt_signin_application'];
const MAX_WRITE_ATTEMPTS = 3;

function sha256(value: string): string {
	return createHash('sha256').update(value).digest('hex');
}

function validToken(token: unknown): token is string {
	return typeof token === 'string' && token.length > 0 && token.length <= MAX_TOKEN_LENGTH;
}

/**
 * 検索の条件に使える ID か。この DB の設定（postgres.ts の invalidWhereValuesBehavior）では、null・undefined の条件は
 * 無視され、ほかの人の行が返る。型を信じず、引く前にここで必ず確かめる
 */
function isId(value: unknown): value is string {
	return typeof value === 'string' && value !== '';
}

/** 書く方は、ID が 1 つでも無ければ何もせずに断る */
function requireIds(...values: unknown[]): void {
	if (!values.every(isId)) throw new Error('missing Concrnt sign-in id');
}

function isOwnUniqueViolation(e: unknown): boolean {
	return e instanceof QueryFailedError && e.driverError.code === '23505' && UNIQUE_CONSTRAINTS.includes(e.driverError.constraint);
}

/** id_token と error のちょうど片方だけを受ける。error は nonce と一緒のときだけ。あいまいな応答は、成立も拒否もさせない */
function readResponse(params: AuthorizationResponseParams): AuthorizationResponseParams {
	const { id_token, error, nonce } = params;
	if ((id_token != null) === (error != null)) throw new HataConcrntSigninError('requestExpired');
	if (error != null) {
		if (typeof nonce !== 'string' || nonce === '') throw new HataConcrntSigninError('requestExpired');
		return { error, nonce };
	}
	return { id_token };
}

/** ライブラリの結果から、要るものだけを取る。ID Token はここで落とす */
function toStoredDelivery(result: LoginResult<ConcrntRequestContext>): ConcrntStoredDelivery {
	if (result.status !== 'ok') return { status: 'denied', context: result.context };
	// 検証されているのは sub だけ。name と concrnt_domain は自己申告
	const { sub, name, concrnt_domain } = result.claims;
	return {
		status: 'ok',
		context: result.context,
		identity: { ccid: sub, name: sanitizeConcrntName(name), domain: sanitizeConcrntDomain(concrnt_domain) },
	};
}

function matchesExpectation(context: ConcrntRequestContext, expected: ConcrntPollExpectation): boolean {
	if (expected.purpose === 'link') return context.purpose === 'link' && context.userId === expected.userId;
	return context.purpose === expected.purpose;
}

function isSameBrowser(browserToken: unknown, browserHash: string): boolean {
	if (!validToken(browserToken)) return false;
	const actual = createHash('sha256').update(browserToken).digest();
	const expected = Buffer.from(browserHash, 'hex');
	return actual.length === expected.length && timingSafeEqual(actual, expected);
}

@Injectable()
export class HataConcrntSigninService {
	public readonly proofs: ConcrntProofStore;

	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.meta)
		private serverMeta: MiMeta,

		@Inject(DI.redis)
		private redisClient: Redis.Redis,

		@Inject(DI.db)
		private db: DataSource,

		@Inject(DI.hataConcrntSigninsRepository)
		private hataConcrntSigninsRepository: HataConcrntSigninsRepository,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		private idService: IdService,
	) {
		this.proofs = new ConcrntProofStore(this.redisClient);
	}

	/** 公開 URL が、アプリから届く形（https か、手元の http）か */
	@bindThis
	public isAvailable(): boolean {
		return concrntSigninOrigin(this.config.url) != null;
	}

	/** 管理者が許可していて、使える状態か。途中で切にしたらすぐ止まるよう、毎回 meta を読む */
	@bindThis
	public isEnabled(): boolean {
		return this.serverMeta.enableConcrntSignin && this.isAvailable();
	}

	private assertEnabled(): void {
		if (!this.isEnabled()) throw new HataConcrntSigninError('unavailable');
	}

	/** ライブラリを使う。作れなければ unavailable、AuthError は requestExpired にする。Redis の失敗は、内部エラーのまま投げる */
	private async withAuth<T>(fn: (auth: ConcrntAuth<ConcrntRequestContext>) => Promise<T>): Promise<T> {
		this.assertEnabled();
		let auth: ConcrntAuth<ConcrntRequestContext>;
		try {
			auth = new ConcrntAuth<ConcrntRequestContext>({
				origin: concrntSigninOrigin(this.config.url)!,
				redirectPath: REDIRECT_PATH,
				store: new RedisAuthStore(this.redisClient),
			});
		} catch {
			throw new HataConcrntSigninError('unavailable');
		}
		try {
			return await fn(auth);
		} catch (e) {
			if (e instanceof AuthError) throw new HataConcrntSigninError('requestExpired', e.code);
			throw e;
		}
	}

	/** 要求を始める。fragmentUri と browserToken は signin のときだけ返す */
	@bindThis
	public async start(input: ConcrntStartInput): Promise<ConcrntStarted> {
		let context: ConcrntRequestContext;
		let browserToken: string | null = null;
		if (input.purpose === 'signin') {
			browserToken = randomBytes(32).toString('base64url');
			context = { purpose: 'signin', mode: input.mode, returnTo: sanitizeReturnTo(input.returnTo), browserHash: sha256(browserToken) };
		} else if (input.purpose === 'link') {
			requireIds(input.userId);
			context = { purpose: 'link', userId: input.userId, startedAt: input.startedAt ?? Date.now() };
		} else {
			context = { purpose: 'apply' };
		}
		const { postUri, fragmentUri, displayCode, exp, pollToken } = await this.withAuth(auth => auth.start(context));
		return { postUri, displayCode, exp, pollToken, ...(browserToken != null ? { fragmentUri, browserToken } : {}) };
	}

	/** アプリから届いた応答を、始めたブラウザのために預かる。目的は問わない */
	@bindThis
	public async receivePost(params: AuthorizationResponseParams): Promise<void> {
		this.assertEnabled();
		const response = readResponse(params);
		await this.withAuth(auth => auth.receivePost(response));
	}

	/**
	 * 始めたブラウザが結果を受け取る。承認前・期限切れ・知らない pollToken は null。
	 * 2 分の間は、同じ内容を first: false で受け取り直せる。目的や人が違えば requestExpired。
	 * link の要求は、始めたあとに本人が連携を解除していたときも requestExpired
	 */
	@bindThis
	public async poll(pollToken: string, expected: ConcrntPollExpectation): Promise<ConcrntDelivery | null> {
		this.assertEnabled();
		if (!validToken(pollToken)) return null;
		const hash = sha256(pollToken);
		const stored = await this.takeDelivery(pollToken, hash);
		// 待っている間に切にされたら、成立させない
		this.assertEnabled();
		if (stored == null) return null;
		// 控えは置いたあとなので、違う人が先に来ても本来の人は受け取れる。first の印も、合った人だけが取る
		if (!matchesExpectation(stored.context, expected)) throw new HataConcrntSigninError('requestExpired');
		if (stored.context.purpose === 'link' && await this.isInvalidatedByUnlink(stored.context.userId, stored.context.startedAt)) {
			throw new HataConcrntSigninError('requestExpired');
		}
		const first = await this.redisClient.set(FIRST_PREFIX + hash, '1', 'EX', FIRST_TTL, 'NX') === 'OK';
		const proofToken = createHash('sha256').update('hata-concrnt-proof:' + pollToken).digest('base64url');
		return { ...stored, first, proofToken };
	}

	/**
	 * ログインの記録（履歴・通知・メール）を残してよいか。1 つの結果につき、最初の 1 回だけ first。
	 * 受け取り（poll）の first では決められない。最初に渡したときは未連携・審査中・凍結で、受け取り直すまでの間に入れるようになることがある。
	 * 最初に渡したログインの券（nativeToken）のハッシュを印に入れ、受け取り直すときに変わっていれば changed。
	 * 券を作り直したあとや、連携がほかの人に移ったあとに、新しい券を渡さないため
	 */
	@bindThis
	public async claimSigninRecord(proofToken: string, nativeToken: string): Promise<'first' | 'again' | 'changed'> {
		const key = SIGNIN_RECORD_PREFIX + sha256(proofToken);
		const value = sha256(nativeToken);
		// 読む前に印が戻されて（releaseSigninRecord）無くなっていることがあるので、もう一度だけ取りに行く
		for (let i = 0; i < 2; i++) {
			if (await hideWriteError(() => this.redisClient.set(key, value, 'EX', SIGNIN_RECORD_TTL, 'NX')) === 'OK') return 'first';
			const current = await this.redisClient.get(key);
			if (current != null) return current === value ? 'again' : 'changed';
		}
		return 'changed';
	}

	/** 記録を残せなかったとき、次の受け取り直しで残せるように印を消す。消せなくても、元の失敗を隠さない */
	@bindThis
	public async releaseSigninRecord(proofToken: string): Promise<void> {
		await this.redisClient.del(SIGNIN_RECORD_PREFIX + sha256(proofToken)).catch(() => {});
	}

	private async readDelivery(hash: string): Promise<ConcrntStoredDelivery | null> {
		const raw = await this.redisClient.get(DELIVERY_PREFIX + hash);
		return raw == null ? null : JSON.parse(raw) as ConcrntStoredDelivery;
	}

	/**
	 * 結果を控えから読む。控えが無ければ、ライブラリから取り出して控えを置く。
	 * 取り出すと元の結果は消えるので、先に印を置く。印があれば、控えが現れるか印が消えるまで短く待つ
	 * （取り出したあと控えを置くまでの間に、ほかの問い合わせが「まだ承認されていない」と答えないように）
	 */
	private async takeDelivery(pollToken: string, hash: string): Promise<ConcrntStoredDelivery | null> {
		const deadline = Date.now() + TAKING_WAIT_MS;
		for (;;) {
			const found = await this.readDelivery(hash);
			if (found != null) return found;

			const markedAt = Date.now();
			if (await this.redisClient.set(TAKING_PREFIX + hash, '1', 'EX', TAKING_TTL, 'NX') === 'OK') {
				try {
					// 上で読んでから印を置くまでの間に、ほかの問い合わせが控えを置き終えていることがある
					const raced = await this.readDelivery(hash);
					if (raced != null) return raced;
					const result = await this.withAuth(auth => auth.pollResult(pollToken));
					if (result == null) return null;
					const stored = toStoredDelivery(result);
					await hideWriteError(() => this.redisClient.set(DELIVERY_PREFIX + hash, JSON.stringify(stored), 'EX', DELIVERY_TTL));
					return stored;
				} finally {
					// 期限の近くまでかかったときは、もうほかの問い合わせの印かもしれないので消さない。消せなくても期限で消える
					if (Date.now() - markedAt < (TAKING_TTL - 1) * 1000) await this.redisClient.del(TAKING_PREFIX + hash).catch(() => {});
				}
			}

			if (Date.now() >= deadline) return null;
			await new Promise(resolve => setTimeout(resolve, TAKING_RETRY_MS));
		}
	}

	/**
	 * 応答を持ってきたブラウザに、結果をその場で返す（signin の要求だけ）。
	 * sameBrowser が false なら、始めたブラウザか確かめられていない。そのままログインさせてはいけない
	 */
	@bindThis
	public async exchange(params: AuthorizationResponseParams, browserToken?: string): Promise<{ delivery: ConcrntDelivery; sameBrowser: boolean }> {
		this.assertEnabled();
		const response = readResponse(params);
		const stored = toStoredDelivery(await this.withAuth(auth => auth.exchange(response)));
		// 確かめている間に切にされたら、成立させない
		this.assertEnabled();
		if (stored.context.purpose !== 'signin') throw new HataConcrntSigninError('requestExpired');
		return {
			delivery: { ...stored, first: true, proofToken: randomBytes(32).toString('base64url') },
			sameBrowser: isSameBrowser(browserToken, stored.context.browserHash),
		};
	}

	/** ccid の連携先。人が無い・削除済みなら none。凍結は呼び出し側が判断する */
	@bindThis
	public async resolve(ccid: string): Promise<ConcrntLinkState> {
		if (!isId(ccid)) return { kind: 'none' };
		const row = await this.hataConcrntSigninsRepository.findOneBy({ ccid });
		if (row == null) return { kind: 'none' };
		if (row.userId == null) return { kind: 'application' };
		const user = await this.usersRepository.findOneBy({ id: row.userId });
		if (user == null || user.host != null || user.isDeleted) return { kind: 'none' };
		return { kind: 'user', user: user as MiLocalUser };
	}

	@bindThis
	public async show(userId: MiUser['id']): Promise<MiHataConcrntSignin | null> {
		if (!isId(userId)) return null;
		return await this.hataConcrntSigninsRepository.findOneBy({ userId });
	}

	/** ログインに使ったことを記録する。name・domain は、渡さなければ変えない（null を渡すと消える） */
	@bindThis
	public async recordUse(identity: Pick<ConcrntIdentity, 'ccid'> & Partial<ConcrntIdentity>): Promise<void> {
		requireIds(identity.ccid);
		await this.hataConcrntSigninsRepository.update({ ccid: identity.ccid }, {
			lastUsedAt: new Date(),
			...(identity.name !== undefined ? { name: sanitizeConcrntName(identity.name) } : {}),
			...(identity.domain !== undefined ? { domain: sanitizeConcrntDomain(identity.domain) } : {}),
		});
	}

	private async insertRow(
		repository: Repository<MiHataConcrntSignin>,
		owner: { userId: string; applicationId: null } | { userId: null; applicationId: string },
		identity: ConcrntIdentity,
	): Promise<void> {
		const now = new Date();
		await repository.insert({
			id: this.idService.gen(now.getTime()),
			ccid: identity.ccid,
			...owner,
			name: sanitizeConcrntName(identity.name),
			domain: sanitizeConcrntDomain(identity.domain),
			linkedAt: now,
			lastUsedAt: null,
		});
	}

	/**
	 * 行を見て決め、書くまでを 1 つの取引で行う。同時の書き込みに負けて、この表の一意の制約に触れたら、
	 * 新しい取引で行を読み直して決め直す。ほかの DB のエラーはそのまま投げる
	 */
	private async decideAndWrite<T>(fn: (repository: Repository<MiHataConcrntSignin>, manager: EntityManager) => Promise<T>): Promise<T> {
		for (let attempt = 1; ; attempt++) {
			try {
				return await this.db.transaction(async manager => await fn(manager.getRepository(MiHataConcrntSignin), manager));
			} catch (e) {
				if (attempt >= MAX_WRITE_ATTEMPTS || !isOwnUniqueViolation(e)) throw e;
			}
		}
	}

	/**
	 * 連携を書く取引の初めに呼ぶ。本人のプロフィールの行に鍵をかけ、そのあとで解除の印を見る。
	 * 鍵の前にだけ見ると、見てから書くまでの間の解除を見落とす。パスワードのリセットも同じ行から書き始めるので、
	 * リセットが先なら印が見え、こちらが先なら書いた行をリセットが消す。
	 * startedAt は、本人かを確かめ始めた時刻より後にしない。渡さなければ、印が残っている間は断る
	 */
	private async lockOwner(manager: EntityManager, userId: MiUser['id'], startedAt: number | undefined): Promise<void> {
		await manager.getRepository(MiUserProfile).findOne({ where: { userId }, select: { userId: true }, lock: { mode: 'pessimistic_write' } });
		if (await this.isInvalidatedByUnlink(userId, startedAt)) throw new HataConcrntSigninError('proofExpired');
	}

	private async findLink(repository: Repository<MiHataConcrntSignin>, userId: MiUser['id'], ccid: string): Promise<'linked' | 'taken' | 'free'> {
		const rows = await repository.find({ where: [{ ccid }, { userId }] });
		const current = rows.find(row => row.ccid === ccid);
		if (current != null) return current.userId === userId ? 'linked' : 'taken';
		if (rows.length > 0) throw new HataConcrntSigninError('alreadyHasLink');
		return 'free';
	}

	/** いま link を呼んだらどうなるか。何も書かない（本人に ID を見せる前に使う）。自分に別の連携があれば alreadyHasLink */
	@bindThis
	public async checkLink(userId: MiUser['id'], ccid: string): Promise<'linked' | 'taken' | 'free'> {
		requireIds(userId, ccid);
		return await this.findLink(this.hataConcrntSigninsRepository, userId, ccid);
	}

	/**
	 * 連携する。同じ組の行があれば linked、ccid がほかで使われていれば taken、自分に別の連携があれば alreadyHasLink。
	 * 確かめ始めたあとに解除していたら proofExpired
	 */
	@bindThis
	public async link(userId: MiUser['id'], identity: ConcrntIdentity, startedAt?: number): Promise<'linked' | 'taken'> {
		this.assertEnabled();
		requireIds(userId, identity.ccid);
		return await this.decideAndWrite(async (repository, manager) => {
			await this.lockOwner(manager, userId, startedAt);
			const found = await this.findLink(repository, userId, identity.ccid);
			if (found !== 'free') return found;
			await this.insertRow(repository, { userId, applicationId: null }, identity);
			return 'linked';
		});
	}

	/** いま move を呼んだら通るか（画面の案内のため）。決めるのは move */
	@bindThis
	public async canMove(ccid: string, userId: MiUser['id']): Promise<boolean> {
		if (!isId(ccid) || !isId(userId)) return false;
		const rows = await this.hataConcrntSigninsRepository.find({ where: [{ ccid }, { userId }] });
		if (rows.some(row => row.userId === userId && row.ccid !== ccid)) return false;
		const current = rows.find(row => row.ccid === ccid);
		if (current?.userId == null || current.userId === userId) return true;
		const owner = await this.usersRepository.findOne({ where: { id: current.userId }, select: { id: true, isSuspended: true } });
		return owner == null || !owner.isSuspended;
	}

	/**
	 * ccid の連携先を userId に変える。以前の行の削除と新しい行の作成は 1 つの取引で行う。もう自分のものなら何もしない。
	 * 確かめ始めたあとに解除していたら proofExpired。連携を失った人（申請・自分・なしなら null）を返す
	 */
	@bindThis
	public async move(userId: MiUser['id'], identity: ConcrntIdentity, startedAt?: number): Promise<MiUser['id'] | null> {
		this.assertEnabled();
		requireIds(userId, identity.ccid);
		return await this.decideAndWrite(async (repository, manager) => {
			await this.lockOwner(manager, userId, startedAt);
			const current = await repository.findOne({ where: { ccid: identity.ccid }, lock: { mode: 'pessimistic_write' } });
			if (current?.userId === userId) return null;
			if (current?.userId != null) {
				const owner = await manager.getRepository(MiUser).findOne({ where: { id: current.userId }, select: { id: true, isSuspended: true } });
				if (owner?.isSuspended) throw new HataConcrntSigninError('moveForbidden');
			}
			if (await repository.findOneBy({ userId }) != null) throw new HataConcrntSigninError('alreadyHasLink');
			if (current != null) await repository.delete({ id: current.id });
			await this.insertRow(repository, { userId, applicationId: null }, identity);
			return current?.userId ?? null;
		});
	}

	/** 「連携を解除した」の印を置く。これより前に始めた link の要求と、link・move の引換券が使えなくなる */
	@bindThis
	public async markUnlinked(userId: MiUser['id']): Promise<void> {
		requireIds(userId);
		await hideWriteError(() => this.redisClient.set(UNLINKED_PREFIX + userId, String(Date.now()), 'EX', UNLINKED_TTL));
	}

	/**
	 * 連携を外す。許可が切のときも動く。
	 * 前に始めた link の要求と move の引換券は、パスワードなしでもう一度連携できてしまうので、ここで無効にする。
	 * 行を消したあとに印を置くと、その間に届いた受け取り直しが連携し直すので、印を先に置く。
	 * 印を置けなくても（Redis の失敗）行は必ず消し、それから失敗を投げる。成功と答えると、前の要求が無効になっていないことに
	 * だれも気付けない。何度呼んでもよいので、もう一度解除すれば印が置ける。行を消せなければ、その失敗を投げる
	 */
	@bindThis
	public async unlink(userId: MiUser['id']): Promise<void> {
		requireIds(userId);
		try {
			await this.markUnlinked(userId);
		} finally {
			await this.hataConcrntSigninsRepository.delete({ userId });
		}
	}

	/**
	 * パスワードのリセットで、連携も外す。外したら true。許可が切のときも動く。
	 * 同じ取引で先にパスワード（本人の user_profile の行）を書いてから呼ぶ。その行の鍵で、同時の link・move と順番が付く。
	 * 印を置けなければ投げ、取引ごと戻す。印だけが残っても、前に始めた確認が無効になるだけ
	 */
	@bindThis
	public async unlinkInTransaction(manager: EntityManager, userId: MiUser['id']): Promise<boolean> {
		requireIds(userId);
		const { affected } = await manager.getRepository(MiHataConcrntSignin).delete({ userId });
		await this.markUnlinked(userId);
		return (affected ?? 0) > 0;
	}

	/**
	 * startedAt に始めた連携の確認が、そのあとの解除で無効になっているか。
	 * 同じミリ秒なら前後が分からないので、無効とする（解除のあとに始めるものは、応答とパスワードの確かめを挟むので、同じミリ秒にはならない）。
	 * どちらかの時刻が無い・読めないときも無効とする
	 */
	@bindThis
	public async isInvalidatedByUnlink(userId: MiUser['id'], startedAt: number | undefined): Promise<boolean> {
		const unlinkedAt = await this.redisClient.get(UNLINKED_PREFIX + userId);
		return unlinkedAt != null && !(startedAt != null && startedAt > Number(unlinkedAt));
	}

	/**
	 * 申請に連携を付ける。申請の行を書いたのと同じ取引の manager を渡す。連携済みなら taken。
	 *
	 * taken は一意の制約の違反で分かるので、投げた時点で PostgreSQL は取引全体を止めている。
	 * 呼び出し側は、取引の中で捕まえて続けてはいけない。取引の関数の外まで投げて全部戻し、外で taken を API のエラーに写す。
	 */
	@bindThis
	public async attachApplication(manager: EntityManager, applicationId: string, identity: ConcrntIdentity): Promise<void> {
		this.assertEnabled();
		requireIds(applicationId, identity.ccid);
		try {
			await this.insertRow(manager.getRepository(MiHataConcrntSignin), { userId: null, applicationId }, identity);
		} catch (e) {
			if (isOwnUniqueViolation(e)) throw new HataConcrntSigninError('taken');
			throw e;
		}
	}

	/** 承認：申請の連携を、新しいアカウントへ移す。行が無ければ何もしない。許可が切のときも動く */
	@bindThis
	public async approveApplication(manager: EntityManager, applicationId: string, userId: MiUser['id'], now: Date): Promise<void> {
		requireIds(applicationId, userId);
		await manager.getRepository(MiHataConcrntSignin).update({ applicationId }, { applicationId: null, userId, linkedAt: now });
	}

	/** 拒否：申請の連携を消す。許可が切のときも動く */
	@bindThis
	public async deleteForApplication(manager: EntityManager, applicationId: string): Promise<void> {
		requireIds(applicationId);
		await manager.getRepository(MiHataConcrntSignin).delete({ applicationId });
	}

	/** 申請の id ごとの連携。無い申請は入らない */
	@bindThis
	public async forApplications(ids: string[]): Promise<Map<string, ConcrntIdentity>> {
		const valid = ids.filter(isId);
		if (valid.length === 0) return new Map();
		const rows = await this.hataConcrntSigninsRepository.find({ where: { applicationId: In(valid) } });
		return new Map(rows.map(row => [row.applicationId!, { ccid: row.ccid, name: row.name, domain: row.domain }]));
	}
}
