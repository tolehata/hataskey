/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { Config } from '@/config.js';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { ApiDocPage } from './api-doc.js';
import type { FastifyInstance, FastifyPluginOptions } from 'fastify';

@Injectable()
export class OpenApiServerService {
	constructor(
		@Inject(DI.config)
		private config: Config,
	) {
	}

	@bindThis
	public createServer(fastify: FastifyInstance, _options: FastifyPluginOptions, done: (err?: Error) => void) {
		fastify.get('/api-doc', (_request, reply) => {
			reply.header('Cache-Control', 'public, max-age=86400');
			reply.type('text/html; charset=utf-8');
			reply.send(ApiDocPage());
		});
		fastify.get('/api.json', async (_request, reply) => {
			reply.header('Cache-Control', 'public, max-age=600');
			// 旗鯖fork: 本家は rolldown の build で作り置きするが、Hataskey は swc なので、求められたときに作る（起動時には読み込まない）
			const { genOpenapiSpec } = await import('./gen-spec.js');
			return genOpenapiSpec(this.config);
		});
		done();
	}
}
