/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DI } from '@/di-symbols.js';
import { RoleService } from '@/core/RoleService.js';
import type { SchemaType } from '@/misc/json-schema.js';
import { publishedUiCHighlight, uiCHighlight, uiCHighlightSchema } from '@/core/ui-c-highlight.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { layoutErrors, layoutSchema, loadLayout } from './_layout.js';
import type { MiMeta } from '@/models/Meta.js';
import type { DataSource } from 'typeorm';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	secure: true,
	requiredRolePolicy: 'canUseUiC',
	kind: 'read:account',
	limit: { duration: 60000, max: 90 },
	errors: layoutErrors,
	res: {
		type: 'object',
		properties: {
			highlight: uiCHighlightSchema,
			revision: { type: 'integer' },
			layout: { ...layoutSchema, nullable: true },
		},
		required: ['revision', 'layout', 'highlight'],
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
	required: [],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, roles: RoleService, @Inject(DI.meta) serverSettings: MiMeta) {
		super(meta, paramDef, async (_ps, me) => {
			const row = await loadLayout(roles, db.manager, me.id);
			const highlight = publishedUiCHighlight(uiCHighlight(serverSettings.uiCHighlight, serverSettings.hataskRecap));
			return { highlight, revision: row?.revision ?? 0, layout: (row?.layout as SchemaType<typeof layoutSchema> | undefined) ?? null };
		});
	}
}
