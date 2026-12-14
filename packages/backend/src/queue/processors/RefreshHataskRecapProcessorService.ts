/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask Recap の全体の数字を、期間のあいだ 3 時間ごとに作り直す。
 */

import { Injectable } from '@nestjs/common';
import { HataskRecapService } from '@/core/HataskRecapService.js';
import { bindThis } from '@/decorators.js';

@Injectable()
export class RefreshHataskRecapProcessorService {
	constructor(
		private hataskRecapService: HataskRecapService,
	) { }

	@bindThis
	public async process(): Promise<void> {
		await this.hataskRecapService.refreshGlobal();
	}
}
