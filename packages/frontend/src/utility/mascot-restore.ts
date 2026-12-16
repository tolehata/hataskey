/* SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, onScopeDispose, shallowRef, toValue, watch } from 'vue';
import type { MaybeRefOrGetter } from 'vue';

type MascotRestore = { imageUrl: string; label: string; flip?: boolean; restore: () => void };
const entry = shallowRef<{ owner: symbol; button: MascotRestore } | null>(null);
const hosts = new Set<symbol>();
// ページ内に専用の置き場がある間は、外側のナビに同じ復元ボタンを出さない。
const preferredHosts = new Set<symbol>();
const preferred = shallowRef<symbol>();
const hostCount = shallowRef(0);

export const mobileMascotRestore = computed(() => preferred.value ? null : entry.value?.button ?? null);
export const mobileMascotRestoreHostAvailable = computed(() => hostCount.value > 0);

export function setMobileMascotRestore(owner: symbol, button: MascotRestore | null): void {
	if (button) entry.value = { owner, button };
	else if (entry.value?.owner === owner) entry.value = null;
}

// Register the navigation slot even before a mascot has been minimized. This lets
// the floating mascot recover when switching to a UI without a navigation slot.
export function useMobileMascotRestoreHost(active: MaybeRefOrGetter<boolean>, priority = false) {
	const id = Symbol('mascot-restore-host');

	function update(enabled: boolean) {
		if (enabled) hosts.add(id);
		else hosts.delete(id);
		if (priority) {
			if (enabled) preferredHosts.add(id);
			else preferredHosts.delete(id);
			preferred.value = [...preferredHosts].at(-1);
		}
		hostCount.value = hosts.size;
	}

	watch(() => toValue(active), update, { immediate: true, flush: 'sync' });
	onScopeDispose(() => update(false));
	return computed(() => preferred.value === id ? entry.value?.button ?? null : mobileMascotRestore.value);
}
