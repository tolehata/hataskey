/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { IsNull, Not } from 'typeorm';
import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { DriveFilesRepository, HataTowerMaterialsRepository } from '@/models/_.js';
import { DriveService } from '@/core/DriveService.js';
import { DI } from '@/di-symbols.js';

export const meta = {
	tags: ['admin'],

	requireCredential: true,
	requireModerator: true,
	kind: 'write:admin:drive',
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.driveFilesRepository)
		private driveFilesRepository: DriveFilesRepository,

		@Inject(DI.hataTowerMaterialsRepository)
		private hataTowerMaterialsRepository: HataTowerMaterialsRepository,

		private driveService: DriveService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const files = await this.driveFilesRepository.findBy({
				userId: IsNull(),
			});

			// 旗鯖fork: つみつみハタキュの素材の絵も持ち主のないファイルなので、消さない
			const materials = await this.hataTowerMaterialsRepository.find({ where: { imageFileId: Not(IsNull()) }, select: { imageFileId: true } });
			const inUse = new Set(materials.map(m => m.imageFileId));

			for (const file of files) {
				if (inUse.has(file.id)) continue;
				this.driveService.deleteFile(file);
			}
		});
	}
}
