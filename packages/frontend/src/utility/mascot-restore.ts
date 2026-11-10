/* SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, onScopeDispose, shallowRef, toValue, watch } from 'vue';
import type { MaybeRefOrGetter } from 'vue';

type MascotRestore = { imageUrl: string; label: string; flip?: boolean; restore: () => void };
const entry = shallowRef<{ owner: symbol; button: MascotRestore } | null>(null);
const hosts = new Set<symbol>();
const hostCount = shallowRef(0);

export const mobileMascotRestore = computed(() => entry.value?.button ?? null);
export const mobileMascotRestoreHostAvailable = computed(() => hostCount.value > 0);

export function setMobileMascotRestore(owner: symbol, button: MascotRestore | null): void {
	if (button) entry.value = { owner, button };
	else if (entry.value?.owner === owner) entry.value = null;
}

// Register the navigation slot even before a mascot has been minimized. This lets
// the floating mascot recover when switching to a UI without a navigation slot.
export function useMobileMascotRestoreHost(active: MaybeRefOrGetter<boolean>): void {
	const id = Symbol('mascot-restore-host');
	watch(() => toValue(active), enabled => {
		if (enabled) hosts.add(id);
		else hosts.delete(id);
		hostCount.value = hosts.size;
	}, { immediate: true, flush: 'sync' });
	onScopeDispose(() => {
		hosts.delete(id);
		hostCount.value = hosts.size;
	});
}
