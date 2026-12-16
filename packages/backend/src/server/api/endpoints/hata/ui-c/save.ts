/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DI } from '@/di-symbols.js';
import { RoleService } from '@/core/RoleService.js';
import { MiHataUiCLayout } from '@/models/Hatabo.js';
import { ApiError } from '@/server/api/error.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { layoutErrors, layoutSchema, loadLayout } from './_layout.js';
import type { DataSource } from 'typeorm';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	secure: true,
	requiredRolePolicy: 'canUseUiC',
	kind: 'write:account',
	limit: { duration: 60000, max: 90 },
	errors: layoutErrors,
	res: {
		type: 'object',
		properties: {
			revision: { type: 'integer' },
		},
		required: ['revision'],
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		revision: { type: 'integer', minimum: 0, maximum: 2147483646 },
		layout: layoutSchema,
	},
	required: ['revision', 'layout'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, roles: RoleService) {
		super(meta, paramDef, async (ps, me) => {
			const { layout } = ps;
			const sections = [layout.menu, layout.timelines, layout.threads];
			if (!layout.timelines.some(t => t.visible) || sections.some(items => new Set(items.map(t => t.id)).size !== items.length)
				|| layout.threads.some(t => !/^(?:note|dm|room):[a-zA-Z0-9]{1,32}$/.test(t.id))
				|| JSON.stringify(layout).includes('\\u0000')) throw new ApiError(layoutErrors.invalid);
			return db.transaction(async manager => {
				await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`hata-ui-c:${me.id}`]);
				const existing = await loadLayout(roles, manager, me.id);
				if ((existing?.revision ?? 0) !== ps.revision) throw new ApiError(layoutErrors.conflict);
				const revision = ps.revision + 1;
				await manager.save(MiHataUiCLayout, { userId: me.id, revision, layout });
				return { revision };
			});
		});
	}
}
