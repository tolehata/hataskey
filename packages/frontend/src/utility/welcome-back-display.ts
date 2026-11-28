/* SPDX-License-Identifier: AGPL-3.0-only */
import { computed, shallowRef, watch } from 'vue';

/** 起動時の設定確認から、歓迎トーストを表示先へ渡すまで。 */
export const welcomeBackRequest = shallowRef<'idle' | 'checking' | 'showing'>('idle');
const displays = shallowRef(0);
export const welcomeBackState = computed(() => displays.value > 0 ? 'showing' : welcomeBackRequest.value);

/** トーストが閉じる・表示先が変わる・ページから離れるまで、実際の表示を優先する。 */
export function useWelcomeBackDisplay(visible: () => boolean): void {
	watch(visible, (value, _, onCleanup) => {
		if (!value) return;
		displays.value++;
		onCleanup(() => { displays.value--; });
	}, { immediate: true, flush: 'sync' });
}
