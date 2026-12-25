/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, inject, onActivated, onDeactivated, onScopeDispose, ref, shallowRef, toValue, watch } from 'vue';
import type { ComputedRef, InjectionKey, MaybeRefOrGetter } from 'vue';

/**
 * 外側の枠（スマホの Hataskey UI S）と、中のページの見出しのやり取り。
 * ページが自分の見出しを出している間、枠は自分のタイトルバーを出さない（2 段にしない）。
 */
export type PageHeaderHost = {
	set: (id: symbol, state: { mascot: boolean } | null) => void;
	/** 枠がページの見出しに任せているか（スマホのときだけ真になりうる） */
	delegated: ComputedRef<boolean>;
	/** 枠のタイトルバーに × があったか。任されたページの見出しは、根の画面でも戻るボタンを出す */
	closable: ComputedRef<boolean>;
};

export const pageHeaderHostKey = Symbol('page-header-host') as InjectionKey<PageHeaderHost>;

/** 枠の側。見出しを出しているページがあるか、その見出しにマスコットを戻すボタンの置き場があるかを持つ。 */
export function createPageHeaderHost(enabled: MaybeRefOrGetter<boolean>, closable: MaybeRefOrGetter<boolean> = false) {
	const headers = shallowRef<ReadonlyMap<symbol, { mascot: boolean }>>(new Map());
	const delegated = computed(() => toValue(enabled) && headers.value.size > 0);
	const mascotDelegated = computed(() => delegated.value && [...headers.value.values()].some(header => header.mascot));
	const host: PageHeaderHost = {
		set(id, state) {
			if (!state && !headers.value.has(id)) return;
			const next = new Map(headers.value);
			if (state) next.set(id, state);
			else next.delete(id);
			headers.value = next;
		},
		delegated,
		closable: computed(() => delegated.value && toValue(closable)),
	};
	return { host, delegated, mascotDelegated };
}

/**
 * ページの見出しの側。shown の間だけ枠に知らせる。KeepAlive で裏に回ったページの分は外す。
 * 戻り値の mascot は見出しの中にマスコットを戻すボタンを置くか、back は枠の × の代わりに戻るボタンを出すか。
 */
export function usePageHeaderHost(shown: MaybeRefOrGetter<boolean>, options: { mascot: boolean }): { mascot: ComputedRef<boolean>; back: ComputedRef<boolean> } {
	const host = inject(pageHeaderHostKey, null);
	if (!host) return { mascot: computed(() => false), back: computed(() => false) };
	const id = Symbol('page-header');
	const active = ref(true);
	onActivated(() => { active.value = true; });
	onDeactivated(() => { active.value = false; });
	watch(() => active.value && toValue(shown), on => host.set(id, on ? { mascot: options.mascot } : null), { immediate: true, flush: 'sync' });
	onScopeDispose(() => host.set(id, null));
	return {
		mascot: computed(() => options.mascot && active.value && host.delegated.value),
		back: computed(() => active.value && host.closable.value),
	};
}
