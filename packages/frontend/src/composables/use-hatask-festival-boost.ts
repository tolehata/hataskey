/* SPDX-License-Identifier: AGPL-3.0-only */
import { shallowRef, watch } from 'vue';
import type { HataskFlowerFestival } from '@/utility/hatask-flower-v2.js';

type Boost = NonNullable<HataskFlowerFestival['boost']>;

export function useHataskFestivalBoost(festival: () => HataskFlowerFestival | undefined) {
	const status = shallowRef<(Boost & { active: boolean }) | null>(null);
	watch(() => {
		const current = festival();
		return current?.bloomedAt ? null : current?.boost;
	}, (boost, _, onCleanup) => {
		status.value = null;
		if (!boost) return;
		const start = Date.parse(boost.startsAt);
		const end = Date.parse(boost.endsAt);
		if (!(start < end)) return;
		let timer: number;
		const update = () => {
			const now = Date.now();
			if (now >= end) {
				status.value = null;
				return;
			}
			const active = now >= start;
			status.value = { ...boost, active };
			// Browsers cap timeouts at about 25 days. A season can last three months.
			timer = window.setTimeout(update, Math.min((active ? end : start) - now, 2_147_483_647));
		};
		update();
		onCleanup(() => window.clearTimeout(timer));
	}, { immediate: true });
	return status;
}
