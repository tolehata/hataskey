/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defineAsyncComponent } from 'vue';
import type { UsedMaterial } from './materials.js';
import * as os from '@/os.js';

/** 結果の画面の「使った素材」。追加した人と、通報の操作を出す */
export function showUsedMaterials(materials: UsedMaterial[]): void {
	const { dispose } = os.popup(defineAsyncComponent(() => import('@/components/hatakyu-tower/HataTowerUsedMaterials.vue')), { materials }, {
		closed: () => dispose(),
	});
}
