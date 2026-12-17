/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: コンカレントのアプリが /signin/concrnt#id_token=… を開いたとき、値を取り出して URL から消す。
// router・計測・履歴が URL を読む前に動かすため、ここでは何も import しない（_boot_.ts と router.ts が先頭で読み込む）。
// 値はこの変数にだけ置き、着地のページが 1 回だけ受け取る。ログにも出さない。
type ConcrntLanding = {
	params: { id_token?: string; error?: string; nonce?: string };
	requestNonce: string | null;
};

const PATH = '/signin/concrnt';

let landing: ConcrntLanding | null = null;

export function captureConcrntLanding(location: Location, history: History): void {
	if (location.pathname !== PATH) return;
	const { hash, search } = location;
	if (hash !== '' || search !== '') history.replaceState(null, '', PATH);
	const values = new URLSearchParams(hash.slice(1));
	const params: ConcrntLanding['params'] = {};
	for (const key of ['id_token', 'error', 'nonce'] as const) {
		const value = values.get(key);
		if (value != null && value !== '') params[key] = value;
	}
	landing = params.id_token != null || params.error != null
		? { params, requestNonce: new URLSearchParams(search).get('n') }
		: null;
}

/** 取り出した値。渡すのは 1 回だけ */
export function takeConcrntLanding(): ConcrntLanding | null {
	const taken = landing;
	landing = null;
	return taken;
}

captureConcrntLanding(window.location, window.history);
