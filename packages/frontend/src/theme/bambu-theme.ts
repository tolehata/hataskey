// SPDX-License-Identifier: AGPL-3.0-only

import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { bambuSkyFor } from '@/utility/bambu-glass.js';

/** 指定した時間帯がなければ、ガラスの配色に合わせて朝か夜にする。 */
export function activeBambuSky(time: unknown) {
	const palette = store.r.darkMode.value ? prefer.r.darkTheme.value : prefer.r.lightTheme.value;
	return bambuSkyFor(time, palette?.id);
}
