/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// キーの判定（DOM のイベントの形だけを見る。three も DOM も使わない）。

/**
 * 送る Enter か。かな漢字変換を確定する Enter では送らない。
 * Safari は確定の Enter を compositionend のあとに isComposing=false・keyCode=229 で送ってくるので、そちらも見る。
 * @param {{ key: string, isComposing?: boolean, keyCode?: number }} e
 */
export function isSendEnter(e) {
	return e.key === 'Enter' && !e.isComposing && e.keyCode !== 229;
}

/**
 * ← → で輪を何ページ送るか（+1・−1・0）。
 * Alt・Ctrl・Cmd と一緒のときはブラウザに任せる（Alt+← は「戻る」）。ダイアログやメニューが開いている間（blocked）は送らない。
 * @param {{ key: string, altKey?: boolean, ctrlKey?: boolean, metaKey?: boolean }} e
 * @param {{ blocked?: boolean }} [opts]
 */
export function pagingStep(e, { blocked = false } = {}) {
	if (blocked || e.altKey || e.ctrlKey || e.metaKey) return 0;
	if (e.key === 'ArrowRight') return 1;
	if (e.key === 'ArrowLeft') return -1;
	return 0;
}
