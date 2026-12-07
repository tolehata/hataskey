/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI 2 のグラス表示（html.hataGlassUi。utility/hatasaba-device-prefs.ts が起動のときにいつも付ける）は、
// <html> の class で本物のノート・パネル・ポップアップを差し替える。UI V のカードと本物のポップアップ（リアクションの選び板など）の
// 見た目が崩れるので、UI V の間は外しておき、ほかの処理が付け直してもすぐ外す（UI S の hataskey3.vue 51〜76 行と同じ）。

const GLASS_CLASS = 'hataGlassUi';

/** 外して見張り始める。返す関数で見張りをやめる（付け直しはしない。UI S と同じく、UI を替えると読み直すため） */
export function keepGlassUiOff(root: HTMLElement = window.document.documentElement): () => void {
	const remove = () => {
		if (root.classList.contains(GLASS_CLASS)) root.classList.remove(GLASS_CLASS);
	};
	remove();
	const observer = new MutationObserver(remove);
	observer.observe(root, { attributes: true, attributeFilter: ['class'] });
	return () => observer.disconnect();
}
