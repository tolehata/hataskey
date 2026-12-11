/* SPDX-License-Identifier: AGPL-3.0-only */
import { computed, shallowRef, watch } from 'vue';

/** 起動時の設定確認から、歓迎トーストを表示先へ渡すまで。 */
export const welcomeBackRequest = shallowRef<'idle' | 'checking' | 'showing'>('idle');
const displays = shallowRef(0);
export const welcomeBackState = computed(() => displays.value > 0 ? 'showing' : welcomeBackRequest.value);

/** 歓迎の文を自前の出し方で出す UI（Hataskey UI V）の受け手。1 つだけ持つ（あとから付けたものが勝つ） */
type WelcomeBackSink = (message: string) => void;
let welcomeBackSinkFn: WelcomeBackSink | null = null;

/** 歓迎のトースト（MkToast の welcome）を、共通のトーストの代わりに受け取る。外す関数を返す（ほかの受け手に替わっていたら何もしない） */
export function registerWelcomeBackSink(sink: WelcomeBackSink): () => void {
	welcomeBackSinkFn = sink;
	return () => {
		if (welcomeBackSinkFn === sink) welcomeBackSinkFn = null;
	};
}

/** いまの受け手（なければ null） */
export function welcomeBackSink(): WelcomeBackSink | null {
	return welcomeBackSinkFn;
}

/** トーストが閉じる・表示先が変わる・ページから離れるまで、実際の表示を優先する。 */
export function useWelcomeBackDisplay(visible: () => boolean): void {
	watch(visible, (value, _, onCleanup) => {
		if (!value) return;
		displays.value++;
		onCleanup(() => { displays.value--; });
	}, { immediate: true, flush: 'sync' });
}
