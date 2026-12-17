/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: コンカレントのアプリが承認の結果を送ってくる受け口（POST /signin/concrnt）。
 * 送信者には、成否のほかに何も返さない。結果は、始めたブラウザが pollToken で受け取る。
 * 同じパスの GET（アプリから戻るページ）は、今までどおり SPA の配信に任せる。
 */
import { Injectable } from '@nestjs/common';
import { bindThis } from '@/decorators.js';
import type Logger from '@/logger.js';
import { LoggerService } from '@/core/LoggerService.js';
import { HataConcrntSigninError, HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import { describeErrorSafely } from '@/core/hata-concrnt-signin/safe-error.js';
import type { FastifyInstance, FastifyPluginOptions } from 'fastify';

const FORM = 'application/x-www-form-urlencoded';
const BODY_LIMIT = 16 * 1024;
const FIELDS = ['id_token', 'error', 'nonce'] as const;

type CallbackForm = Partial<Record<typeof FIELDS[number], string | string[]>>;

/** 使う項目だけを取り出す（ほかの項目はログにも残さない）。重なった項目は配列のままにし、あとで断る */
function parseForm(body: string): CallbackForm {
	const values = new URLSearchParams(body);
	const form: CallbackForm = {};
	for (const field of FIELDS) {
		const all = values.getAll(field);
		if (all.length > 0) form[field] = all.length === 1 ? all[0] : all;
	}
	return form;
}

@Injectable()
export class HataConcrntCallbackService {
	private logger: Logger;

	constructor(
		private hataConcrntSigninService: HataConcrntSigninService,
		loggerService: LoggerService,
	) {
		this.logger = loggerService.getLogger('concrnt-signin');
	}

	@bindThis
	public createServer(fastify: FastifyInstance, _options: FastifyPluginOptions, done: (err?: Error) => void) {
		// フォームの解析は、この登録の中だけに足す（外の路では、これまでどおり受けない）。ほかの形は下の onRequest で断る
		fastify.addContentTypeParser(FORM, { parseAs: 'string' }, (_request, body, parsed) => {
			parsed(null, parseForm(body.toString()));
		});

		fastify.addHook('onRequest', async (request, reply) => {
			reply.header('Cache-Control', 'no-store');
			// 公式アプリは WebView の fetch で送る。読み取りの許可が無いと、処理が成功してもアプリは失敗とみなす（TypeError: Load failed）。
			// 応答に本文は無く Cookie も使わないので、どこからでも読めてよい。断るときも付け、アプリに HTTP の番号を見せる
			reply.header('Access-Control-Allow-Origin', '*');
			if (!this.hataConcrntSigninService.isEnabled()) return await reply.code(404).send();
			if (request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() !== FORM) return await reply.code(415).send();
		});

		// 本文を読むところの失敗。Fastify が必ず 4xx を付ける（送っている途中で相手が切ったときの ECONNRESET も）。
		// 処理の中の例外は receive が先に受けるので、ここには来ない。どの失敗も、本文に詳細を書かない
		fastify.setErrorHandler(async (error, _request, reply) => {
			const { statusCode } = error as { statusCode?: unknown };
			const known = typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500;
			if (!known) this.logUnexpected(error);
			return await reply.code(known ? statusCode : 400).send();
		});

		fastify.post<{ Body: CallbackForm | null | undefined }>('/signin/concrnt', { bodyLimit: BODY_LIMIT }, async (request, reply) => {
			return await reply.code(await this.receive(request.body ?? {})).send();
		});

		done();
	}

	private async receive(form: CallbackForm): Promise<204 | 400 | 404> {
		const { id_token, error, nonce } = form;
		if (Array.isArray(id_token) || Array.isArray(error) || Array.isArray(nonce)) return 400;
		try {
			await this.hataConcrntSigninService.receivePost({ id_token, error, nonce });
			return 204;
		} catch (e) {
			if (e instanceof HataConcrntSigninError) return e.authCode === 'invalid_request' || e.reason === 'unavailable' ? 404 : 400;
			this.logUnexpected(e);
			return 400;
		}
	}

	private logUnexpected(error: unknown): void {
		this.logger.error({
			eventName: 'concrnt-signin.callback.failed',
			message: 'Internal error occurred in POST /signin/concrnt',
			attributes: describeErrorSafely(error),
		});
	}
}
