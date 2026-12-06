/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

describe('standalone HataGoes usage accounting', () => {
	// 旗鯖fork(2026-11-25): HataFeed の単独の画面はやめた。2026-12-04: Hatady の単独の画面もやめた。
	// 使った画面はシェル（hatagoes.vue）が数えるので、画面の側では数えない（シェルは陽性対照）
	test('HataFeed and Hatady have no standalone screen, so their pages record nothing', () => {
		const source = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8');
		expect(source('src/pages/hatagoes.vue')).toContain('recordHatagoesScreenUsage(');
		expect(source('src/pages/hatafeed.vue')).not.toContain('recordHatagoesScreenUsage');
		expect(source('src/pages/hatady.vue')).not.toContain('recordHatagoesScreenUsage');
	});
});
