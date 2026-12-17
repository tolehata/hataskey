/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: コンカレントのアプリでの承認で、Hataskey にログインする API（signin-with-concrnt/*）。
 * 要求・検証・連携は HataConcrntSigninService に任せ、ここは「だれとしてログインさせてよいか」だけを決める。
 * ID Token・pollToken・browserToken・引換券は、ログにもエラーにも出さない。
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type * as Misskey from 'cherrypick-js';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import type { Config } from '@/config.js';
import type Logger from '@/logger.js';
import { getIpHash } from '@/misc/get-ip-hash.js';
import type { MiLocalUser, MiUser } from '@/models/User.js';
import type { MiUserProfile, SigninsRepository, UserProfilesRepository, UserSecurityKeysRepository } from '@/models/_.js';
import { IdService } from '@/core/IdService.js';
import { LoggerService } from '@/core/LoggerService.js';
import { UserAuthService } from '@/core/UserAuthService.js';
import { WebAuthnService } from '@/core/WebAuthnService.js';
import { HataConcrntSigninError, HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import type { ConcrntDelivery, ConcrntIdentity } from '@/core/HataConcrntSigninService.js';
import { describeErrorSafely } from '@/core/hata-concrnt-signin/safe-error.js';
import { verifyPasskey, verifyTotp } from '@/core/hata-concrnt-signin/second-factor.js';
import { sanitizeReturnTo } from '@/core/hata-concrnt-signin/text.js';
import { RateLimiterService } from './RateLimiterService.js';
import { SigninService } from './SigninService.js';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import type { FastifyInstance, FastifyPluginOptions, FastifyReply, FastifyRequest } from 'fastify';

type Result = Misskey.entities.SigninWithConcrntResult;
type SigninSuccess = Misskey.entities.SigninFlowResponse & { finished: true };
type Body = Record<string, unknown>;
type Destination = { returnTo: string; mode: 'switch' | 'add' };
type ProofOwner = { userId: MiUser['id']; ccid: string };

const ERRORS = {
	unavailable: { status: 403, code: 'CONCRNT_SIGNIN_UNAVAILABLE', id: 'b15a57c7-50dd-474d-a475-1e964d32878b', message: 'Concrnt sign-in is unavailable.' },
	requestExpired: { status: 400, code: 'CONCRNT_REQUEST_EXPIRED', id: '844e17d8-d336-4e51-b4c8-261573aec72c', message: 'Concrnt request is invalid or expired.' },
	proofExpired: { status: 400, code: 'CONCRNT_PROOF_EXPIRED', id: 'eb3ea5f0-0356-4771-824d-01361da2e05b', message: 'Concrnt proof is invalid or expired.' },
	// ここから下の id は、今のログイン・API と同じもの
	suspended: { status: 403, code: 'YOUR_ACCOUNT_SUSPENDED', id: 'e03a5f46-d309-4865-9b69-56282d94e1eb', message: 'Your account has been suspended.' },
	incorrectTotp: { status: 403, code: 'INCORRECT_TOTP', id: 'cdf1235b-ac71-46d4-a3a6-84ccce48df6f', message: 'Incorrect TOTP.' },
	incorrectPasskey: { status: 403, code: 'INCORRECT_PASSKEY', id: '93b86c4b-72f9-40eb-9815-798928603d1e', message: 'Passkey verification failed.' },
	rateLimit: { status: 429, code: 'TOO_MANY_AUTHENTICATION_FAILURES', id: '22d05606-fbcf-421a-a2db-b32610dcfd1b', message: 'Too many failed attempts to sign in. Try again later.' },
	invalidParam: { status: 400, code: 'INVALID_PARAM', id: '3d81ceae-475f-4600-b2a8-2bc116157532', message: 'Invalid param.' },
	payloadTooLarge: { status: 413, code: 'PAYLOAD_TOO_LARGE', id: '3d81ceae-475f-4600-b2a8-2bc116157532', message: 'Payload too large.' },
	unsupportedMediaType: { status: 415, code: 'UNSUPPORTED_MEDIA_TYPE', id: 'cf67a7cd-e621-47f5-bd2d-ca2038e0c98f', message: 'Content-Type must be application/json.' },
	internal: { status: 500, code: 'INTERNAL_ERROR', id: '5d37dbcb-891e-41ca-a3d6-e690c97775ac', message: 'Internal error occurred. Please contact us if the error persists.' },
} as const;

class SigninWithConcrntFailure extends Error {
	constructor(public readonly reason: keyof typeof ERRORS) {
		super(reason);
	}
}

function fail(reason: keyof typeof ERRORS): never {
	throw new SigninWithConcrntFailure(reason);
}

const LIMITS = {
	start: { duration: 10 * 60 * 1000, max: 30 },
	status: { duration: 60 * 1000, max: 240 },
	'second-factor': { duration: 60 * 60 * 1000, max: 10 },
	'second-factor-challenge': { duration: 60 * 60 * 1000, max: 20 },
} as const;

/** ID Token とパスキーの応答が入れば足りる大きさ */
const BODY_LIMIT = 64 * 1024;

/** 項目が無ければ undefined。文字列でなければ断る（null も） */
function optionalString(body: Body, key: string): string | undefined {
	const value = body[key];
	if (value !== undefined && typeof value !== 'string') fail('invalidParam');
	return value;
}

function requiredString(body: Body, key: string): string {
	return optionalString(body, key) || fail('invalidParam');
}

function readCredential(value: unknown): AuthenticationResponseJSON | undefined {
	if (value === undefined) return undefined;
	// id は鍵を引く条件に使われるので、文字列だけを通す。ほかの中身は WebAuthnService が確かめる
	if (value == null || typeof value !== 'object' || typeof (value as { id?: unknown }).id !== 'string') fail('invalidParam');
	return value as AuthenticationResponseJSON;
}

@Injectable()
export class SigninWithConcrntApiService {
	private logger: Logger;

	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		@Inject(DI.userSecurityKeysRepository)
		private userSecurityKeysRepository: UserSecurityKeysRepository,

		@Inject(DI.signinsRepository)
		private signinsRepository: SigninsRepository,

		private idService: IdService,
		private rateLimiterService: RateLimiterService,
		private signinService: SigninService,
		private userAuthService: UserAuthService,
		private webAuthnService: WebAuthnService,
		private hataConcrntSigninService: HataConcrntSigninService,
		loggerService: LoggerService,
	) {
		this.logger = loggerService.getLogger('concrnt-signin');
	}

	/** /api/signin-with-concrnt の下に登録する。フックと誤りの扱いは、この中だけに効く */
	@bindThis
	public createServer(fastify: FastifyInstance, _options: FastifyPluginOptions, done: (err?: Error) => void) {
		fastify.addHook('onRequest', async (request, reply) => {
			// 親（ApiServerService）が付けた値を上書きする。このあとのどの応答にも付く
			reply.header('Cache-Control', 'no-store');
			reply.header('Access-Control-Allow-Origin', this.config.url);
			reply.header('Access-Control-Allow-Credentials', 'true');

			// Fastify は text/plain も受けるので、ほかのサイトの単純なフォームから呼べないよう、本文を読む前にここで断る
			const mediaType = request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
			if (mediaType !== 'application/json') return await this.sendError(reply, 'unsupportedMediaType');
			if (!this.hataConcrntSigninService.isEnabled()) return await this.sendError(reply, 'unavailable');
		});

		// 読めない JSON・大きすぎる本文など、本文を読むところでの失敗
		fastify.setErrorHandler(async (error, request, reply) => {
			// Fastify は、本文を読むところの失敗に必ず 4xx を付ける（送っている途中で相手が切ったときの ECONNRESET も）。
			// 処理の中の例外は route が先に受けるので、ここには来ない
			const { statusCode } = error as { statusCode?: unknown };
			if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500) {
				return await this.sendError(reply, statusCode === 413 ? 'payloadTooLarge' : statusCode === 415 ? 'unsupportedMediaType' : 'invalidParam');
			}
			return await this.handleError(error, request, reply);
		});

		const route = (path: string, handler: (body: Body, request: FastifyRequest, reply: FastifyReply) => Promise<object>) => {
			fastify.post('/' + path, { bodyLimit: BODY_LIMIT }, async (request, reply) => {
				try {
					const { body } = request;
					const valid = body != null && typeof body === 'object' && !Array.isArray(body);
					// 項目の名前が無い値は、Access log で伏せ字にならない。どの応答になっても残らないよう、最初に捨てる
					if (!valid) request.body = undefined;
					await this.limit(path, request);
					if (!valid) fail('invalidParam');
					const result = await handler(body as Body, request, reply);
					reply.code(200);
					return result;
				} catch (e) {
					return await this.handleError(e, request, reply);
				}
			});
		};
		route('start', this.start);
		route('status', this.status);
		route('exchange', this.exchange);
		route('confirm', this.confirm);
		route('second-factor', this.secondFactor);
		route('second-factor-challenge', this.secondFactorChallenge);

		done();
	}

	private async limit(path: string, request: FastifyRequest): Promise<void> {
		if (!Object.hasOwn(LIMITS, path)) return;
		const limited = await this.rateLimiterService.limit({ key: `signin-with-concrnt:${path}`, ...LIMITS[path as keyof typeof LIMITS] }, getIpHash(request.ip));
		if (limited != null) fail('rateLimit');
	}

	private sendError(reply: FastifyReply, reason: keyof typeof ERRORS): FastifyReply {
		const { status, code, id, message } = ERRORS[reason];
		return reply.code(status).send({ error: { message, code, id } });
	}

	private handleError(e: unknown, request: FastifyRequest, reply: FastifyReply): FastifyReply {
		if (e instanceof SigninWithConcrntFailure) return this.sendError(reply, e.reason);
		if (e instanceof HataConcrntSigninError && (e.reason === 'unavailable' || e.reason === 'requestExpired')) return this.sendError(reply, e.reason);
		this.logUnexpected(request, e);
		return this.sendError(reply, 'internal');
	}

	private logUnexpected(request: FastifyRequest, e: unknown): void {
		this.logger.error({
			eventName: 'concrnt-signin.api.failed',
			message: `Internal error occurred in ${request.routeOptions.url}`,
			attributes: { 'error.id': randomUUID(), ...describeErrorSafely(e) },
		});
	}

	@bindThis
	private async start(body: Body): Promise<Misskey.entities.SigninWithConcrntStartResponse> {
		const { purpose, mode = 'switch' } = body;
		const returnTo = optionalString(body, 'returnTo');
		if (mode !== 'switch' && mode !== 'add') fail('invalidParam');
		if (purpose === 'signin') return await this.hataConcrntSigninService.start({ purpose, mode, returnTo });
		if (purpose === 'apply') return await this.hataConcrntSigninService.start({ purpose });
		return fail('invalidParam');
	}

	@bindThis
	private async status(body: Body, request: FastifyRequest, reply: FastifyReply): Promise<Result> {
		const delivery = await this.poll(requiredString(body, 'pollToken'));
		if (delivery == null) return { status: 'pending' };
		// 受け取り直しのたびに記録を残さないよう、最初の 1 回だけを印で決める
		return await this.settle(delivery, delivery.proofToken, request, reply);
	}

	/** 目的は応答の中にしか無いので、signin・apply の順に試す。違う目的で試しても何も使われない。link はどちらにも合わず、断られる */
	private async poll(pollToken: string): Promise<ConcrntDelivery | null> {
		try {
			return await this.hataConcrntSigninService.poll(pollToken, { purpose: 'signin' });
		} catch (e) {
			if (!(e instanceof HataConcrntSigninError) || e.reason !== 'requestExpired') throw e;
			return await this.hataConcrntSigninService.poll(pollToken, { purpose: 'apply' });
		}
	}

	@bindThis
	private async exchange(body: Body, request: FastifyRequest, reply: FastifyReply): Promise<Result> {
		const params = { id_token: optionalString(body, 'id_token'), error: optionalString(body, 'error'), nonce: optionalString(body, 'nonce') };
		const { delivery, sameBrowser } = await this.hataConcrntSigninService.exchange(params, optionalString(body, 'browserToken'));
		// 拒否のほかは、何よりも先に、始めたブラウザかを見る
		if (delivery.status !== 'denied' && !sameBrowser) return await this.elsewhere(delivery.identity.ccid);
		return await this.settle(delivery, null, request, reply);
	}

	/**
	 * 始めたブラウザか確かめられないとき。他人が作った #id_token を踏まされた場合があるので、ログインも identity の発行もしない。
	 * 名前とサーバー名も攻撃者が決められるので返さない
	 */
	private async elsewhere(ccid: string): Promise<Result> {
		const state = await this.hataConcrntSigninService.resolve(ccid);
		if (state.kind === 'application') return { status: 'application-pending', name: null, domain: null };
		if (state.kind === 'none') return { status: 'elsewhere' };
		const { user } = state;
		if (user.isSuspended) fail('suspended');
		const { proofToken } = await this.hataConcrntSigninService.proofs.issue('elsewhere', { userId: user.id, ccid });
		return { status: 'elsewhere', proofToken, user: { name: user.name, username: user.username } };
	}

	/** 結果を受け取ってよい相手だと分かったあとの、状態ごとの応答 */
	private async settle(delivery: ConcrntDelivery, recordToken: string | null, request: FastifyRequest, reply: FastifyReply): Promise<Result> {
		if (delivery.status === 'denied') return { status: 'denied' };
		const { context, identity } = delivery;
		const state = await this.hataConcrntSigninService.resolve(identity.ccid);

		if (context.purpose === 'apply') {
			return state.kind === 'none' ? { status: 'verified', ...await this.issueIdentity(delivery.proofToken, identity) } : { status: 'taken' };
		}
		if (context.purpose !== 'signin') return fail('requestExpired');

		// context には browserHash もあるので、丸ごとは返さない
		const destination: Destination = { returnTo: sanitizeReturnTo(context.returnTo), mode: context.mode };
		if (state.kind === 'application') return { status: 'application-pending', name: identity.name, domain: identity.domain };
		if (state.kind === 'none') return { status: 'unlinked', ...destination, ...await this.issueIdentity(delivery.proofToken, identity) };
		const { user } = state;
		if (user.isSuspended) fail('suspended');

		const profile = await this.userProfilesRepository.findOneByOrFail({ userId: user.id });
		if (profile.twoFactorEnabled) {
			// 受け取り直しでも毎回出す。有効な券があれば、中身・期限・失敗の数はそのままで、使い終えた券と失効した券は生き返らない。
			// first のときだけにすると、最初の応答が途中で落ちたときに、券の無いまま二要素認証へ進ませてしまう
			await this.hataConcrntSigninService.proofs.issue('second-factor', { userId: user.id, ccid: identity.ccid }, delivery.proofToken);
			return await this.secondFactorResult(user, delivery.proofToken, destination);
		}
		return { status: 'signed-in', signinResponse: await this.completeSignin(user, identity, recordToken, request, reply), ...destination };
	}

	/** identity の引換券。受け取り直しでは、同じ券と残りの期限を返す */
	private async issueIdentity(token: string, identity: ConcrntIdentity): Promise<Misskey.entities.ConcrntProof> {
		const { ccid, name, domain } = identity;
		const { proofToken, expiresAt } = await this.hataConcrntSigninService.proofs.issue('identity', { ccid, name, domain }, token);
		return { proofToken, proofExpiresAt: expiresAt, ccid, name, domain };
	}

	private async secondFactorResult(user: MiLocalUser, proofToken: string, destination: Destination): Promise<Result> {
		return { status: 'second-factor', proofToken, ...await this.passkeyRequest(user), ...destination };
	}

	/** パスキーがある人には、その新しい問い（一度だけ・90 秒）を添える */
	private async passkeyRequest(user: MiLocalUser): Promise<Misskey.entities.SigninWithConcrntSecondFactorChallengeResponse> {
		const hasKeys = await this.userSecurityKeysRepository.countBy({ userId: user.id }) > 0;
		return hasKeys ? { authRequest: await this.webAuthnService.initiateAuthentication(user.id) } : {};
	}

	@bindThis
	private async confirm(body: Body, request: FastifyRequest, reply: FastifyReply): Promise<Result> {
		const proof = await this.hataConcrntSigninService.proofs.consume('elsewhere', requiredString(body, 'proofToken'));
		if (proof == null) return fail('proofExpired');
		const user = await this.resolveOwner(proof);
		// 要求を作ったのは他人かもしれないので、要求の returnTo と mode は使わない
		const destination: Destination = { returnTo: '/', mode: 'switch' };
		const profile = await this.userProfilesRepository.findOneByOrFail({ userId: user.id });
		if (profile.twoFactorEnabled) {
			const { proofToken } = await this.hataConcrntSigninService.proofs.issue('second-factor', { userId: user.id, ccid: proof.ccid });
			return await this.secondFactorResult(user, proofToken, destination);
		}
		return { status: 'signed-in', signinResponse: await this.completeSignin(user, { ccid: proof.ccid }, null, request, reply), ...destination };
	}

	@bindThis
	private async secondFactor(body: Body, request: FastifyRequest, reply: FastifyReply): Promise<Misskey.entities.SigninWithConcrntSecondFactorResponse> {
		const proofToken = requiredString(body, 'proofToken');
		const token = optionalString(body, 'token');
		const credential = readCredential(body.credential);
		if ((token === undefined) === (credential === undefined)) fail('invalidParam');

		const { proofs } = this.hataConcrntSigninService;
		const proof = await proofs.read('second-factor', proofToken);
		if (proof == null) return fail('proofExpired');
		const { id: userId } = await this.resolveOwner(proof);
		// 照合の前に数える。同時に来ても、照合は 5 回まで
		if (!(await proofs.attempt(proofToken)).allowed) fail('proofExpired');

		const profile = await this.userProfilesRepository.findOneByOrFail({ userId });
		if (!await this.verifySecondFactor(profile, token, credential)) {
			await proofs.fail(proofToken);
			await this.signinsRepository.insert({
				id: this.idService.gen(),
				userId,
				ip: request.ip,
				headers: request.headers as any,
				success: false,
			});
			fail(credential !== undefined ? 'incorrectPasskey' : 'incorrectTotp');
		}

		// 同時に 2 件通っても、券を使えるのは 1 件だけ
		if (await proofs.consume('second-factor', proofToken) == null) fail('proofExpired');
		// 照合している間に凍結・解除されていないか、もう一度見る
		const user = await this.resolveOwner(proof);
		return { signinResponse: await this.completeSignin(user, { ccid: proof.ccid }, null, request, reply) };
	}

	/**
	 * パスキーの再試行に使う、新しい問い。問いは一度だけ・90 秒なので、前の問いのままでは何度やり直しても通らない。
	 * 二要素認証の券を持つ相手にだけ返す。券の期限と、照合の回数（5 回まで）は変えない
	 */
	@bindThis
	private async secondFactorChallenge(body: Body): Promise<Misskey.entities.SigninWithConcrntSecondFactorChallengeResponse> {
		const proof = await this.hataConcrntSigninService.proofs.read('second-factor', requiredString(body, 'proofToken'));
		if (proof == null) return fail('proofExpired');
		return await this.passkeyRequest(await this.resolveOwner(proof));
	}

	/**
	 * 照合が外れたときだけ false。途中の Redis・DB の失敗などは投げて、内部の失敗として記録し、500 で答える。
	 * 本人の間違いではないので、ログインの失敗の履歴には残さない。回数は attempt が先に数えているので、やり直せるのは合わせて 5 回まで
	 */
	private async verifySecondFactor(profile: MiUserProfile, token: string | undefined, credential: AuthenticationResponseJSON | undefined): Promise<boolean> {
		if (credential !== undefined) return await verifyPasskey(this.webAuthnService, profile.userId, credential);
		return token !== undefined && await verifyTotp(this.userAuthService, profile, token);
	}

	/** 引換券の人が、いまもその ccid の連携先で、凍結されていないことを確かめる */
	private async resolveOwner(proof: ProofOwner): Promise<MiLocalUser> {
		const state = await this.hataConcrntSigninService.resolve(proof.ccid);
		if (state.kind !== 'user' || state.user.id !== proof.userId) return fail('proofExpired');
		if (state.user.isSuspended) fail('suspended');
		return state.user;
	}

	/**
	 * ログインを成立させる。凍結と二要素認証は、呼ぶ前に確かめておく。
	 * recordToken は、同じ結果を何度も渡しうるとき（status）だけ渡す。記録（履歴・通知・メール・最後に使った日時）は、その券につき 1 回だけ残す。
	 * 受け取り直しでは、最初に渡したのと同じログインの券だけを渡す。ほかの路は、要求か引換券を使い切ったあとに呼ぶので、毎回残す
	 */
	private async completeSignin(
		user: MiLocalUser,
		use: Parameters<HataConcrntSigninService['recordUse']>[0],
		recordToken: string | null,
		request: FastifyRequest,
		reply: FastifyReply,
	): Promise<SigninSuccess> {
		const claim = recordToken == null ? 'first' : await this.hataConcrntSigninService.claimSigninRecord(recordToken, user.token!);
		// 最初に渡したときから、ログインの券が変わっている
		if (claim === 'changed') fail('requestExpired');
		const recording = claim === 'first';
		let response: SigninSuccess;
		try {
			// 途中で許可が切になっていたら、成立させない。ここから signin まで待ちを入れない
			if (!this.hataConcrntSigninService.isEnabled()) fail('unavailable');
			response = recording ? this.signinService.signin(request, reply, user) : { finished: true, id: user.id, i: user.token! };
		} catch (e) {
			if (recording && recordToken != null) await this.hataConcrntSigninService.releaseSigninRecord(recordToken);
			throw e;
		}
		if (recording) {
			// ログインはもう成立しているので、最後に使った日時を書けなくても止めない
			await this.hataConcrntSigninService.recordUse(use).catch(e => this.logUnexpected(request, e));
		}
		return response;
	}
}
