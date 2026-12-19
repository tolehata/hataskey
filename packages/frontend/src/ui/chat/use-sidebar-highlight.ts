/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, watch } from 'vue';
import { configuredHighlight } from './highlight.js';
import type { createHighlights } from './highlight.js';
import { resolveHighlight } from './highlight-targets.js';
import { $i } from '@/i.js';
import { miLocalStorage } from '@/local-storage.js';
import { loadHataskRecapStatus } from '@/utility/hatask-recap-status.js';
import { misskeyApi } from '@/utility/misskey-api.js';

// 本文の訂正・終了日時の延長では、すでに見た人にもう一度出さない。
// 同じ機能でも開始日時が変わったら次の案内。端末には本文やアカウント情報を保存しない。
const memory = new Map<string, string>();

export function useSidebarHighlight(highlights: ReturnType<typeof createHighlights>, visible: () => boolean, go: (path: string) => void) {
	const tick = ref(0);
	const highlight = highlights.current;
	let mark: (() => void) | undefined;

	watch([configuredHighlight, visible, tick], ([config, open], _, onCleanup) => {
		if (!open || !config?.startsAt) return;
		const { target, startsAt, endsAt } = config;
		const now = Date.now();
		const start = Date.parse(startsAt);
		if (!Number.isFinite(start)) return;
		let timer: number | undefined;
		let cancelled = false;

		function wakeAfter(ms: number) {
			timer = window.setTimeout(() => tick.value++, Math.min(ms, 2147483647));
		}

		onCleanup(() => {
			cancelled = true;
			window.clearTimeout(timer);
			mark = undefined;
		});
		if (now < start) {
			wakeAfter(start - now);
			return;
		}
		if (target === 'off') {
			// 予約時は開始日時だけが届く。新しいレイアウトや編集中の並びを上書きしない。
			const owner = $i?.id;
			if (!owner || !$i?.policies.canUseUiC) return;
			void misskeyApi('hata/ui-c/get', {}).then(result => {
				if (cancelled || owner !== $i?.id || configuredHighlight.value !== config) return;
				if (result.highlight.target === 'off' && result.highlight.startsAt === startsAt) {
					wakeAfter(60000); // 端末の時計がサーバーより進んでいる
				} else {
					configuredHighlight.value = result.highlight;
				}
			}, () => { if (!cancelled) wakeAfter(60000); });
			return;
		}
		const end = endsAt && Date.parse(endsAt);
		if (!end || now >= end) return;
		const key = `hataUiCHighlight:${target}` as const;

		function seen() {
			try {
				return miLocalStorage.getItem(key) === startsAt || memory.get(key) === startsAt;
			} catch {
				return memory.get(key) === startsAt;
			}
		}

		if (seen()) return;
		const feature = resolveHighlight(config, go);
		if (!feature) return;
		if (target === 'hatask.recap') void loadHataskRecapStatus(true);
		const remove = highlights.add(feature);
		wakeAfter(end - now);

		function onStorage(event: StorageEvent) {
			if (event.key === key && event.newValue === startsAt) remove();
		}

		window.addEventListener('storage', onStorage);
		onCleanup(() => {
			window.removeEventListener('storage', onStorage);
			remove();
		});
		mark = () => {
			if (highlight.value !== feature || !visible() || !feature.active?.()) return;
			mark = undefined;
			if (seen()) return remove();
			try {
				miLocalStorage.setItem(key, startsAt);
			} catch {
				memory.set(key, startsAt);
			}
		};
	}, { immediate: true });

	function dismissHighlight() {
		mark?.();
		highlights.dismiss();
	}

	function openHighlight() {
		const item = highlight.value;
		dismissHighlight();
		return item?.open();
	}

	return { highlight, shown: () => mark?.(), openHighlight, dismissHighlight };
}
