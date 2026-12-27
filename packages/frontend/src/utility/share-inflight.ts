/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';

const inflight = new Map<string, Promise<unknown>>();
const keyOf = (name: string): string => `${$i?.id ?? ''}:${name}`;

/**
 * 同じ取得が重なったら、実行中の 1 つを共有する。終わった結果は残さないので、次の呼び出しは取り直す。
 * アカウントが違うときは共有しない。
 */
export function shareInflight<T>(name: string, load: () => Promise<T>): Promise<T> {
	const key = keyOf(name);
	const current = inflight.get(key) as Promise<T> | undefined;
	if (current) return current;
	const request = load().finally(() => { if (inflight.get(key) === request) inflight.delete(key); });
	inflight.set(key, request);
	return request;
}

/** 実行中の取得を、これからの呼び出しと共有しないようにする（書き換えたあとに、前の値を渡さないため） */
export function dropInflight(name: string): void {
	inflight.delete(keyOf(name));
}
