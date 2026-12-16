/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, shallowRef } from 'vue';
import type { HighlightConfig } from './highlight-targets.js';

export const configuredHighlight = shallowRef<HighlightConfig>();

export type FeatureHighlight = {
	id: string;
	title: string;
	text: string;
	icon?: string;
	active?: () => boolean;
	open: () => unknown;
};

// 一時的な案内はレイアウトとは別に保持し、ドロワーを閉じても非表示の選択を保つ。
export function createHighlights() {
	const items = shallowRef<FeatureHighlight[]>([]);
	const dismissed = shallowRef(new Set<string>());
	const current = computed(() => items.value.find(f => !dismissed.value.has(f.id) && (f.active?.() ?? true)));

	function add(item: FeatureHighlight) {
		items.value = [item, ...items.value.filter(f => f.id !== item.id)];
		return () => { items.value = items.value.filter(f => f !== item); };
	}

	function dismiss() {
		if (current.value) dismissed.value = new Set([...dismissed.value, current.value.id]);
	}

	return { current, add, dismiss };
}
