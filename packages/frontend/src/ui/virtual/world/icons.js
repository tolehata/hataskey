/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ボタンの絵は Hataskey と同じ Tabler Icons（@tabler/icons-webfont 3.35.0、MIT）の `ti ti-*` を使う。
// 閉じるは × （ti-x）、送るは ↑ （ti-arrow-up）。文字のラベルは aria-label と title に入れる。

/** 絵だけのボタン（丸いガラス）。icon は Tabler の名前（'x' なら ti-x） */
export function iconButton(icon, label, cls = '') {
	const b = document.createElement('button');
	b.type = 'button';
	b.className = `glass-btn icon-btn ${cls}`.trim();
	const i = document.createElement('i');
	i.className = `ti ti-${icon}`;
	i.setAttribute('aria-hidden', 'true');
	b.appendChild(i);
	b.setAttribute('aria-label', label);
	b.title = label;
	return b;
}

/**
 * 開いている間、ボタンそのものを × に変える（板の頭に別の × は置かない）。今の絵が回って消え、× が回って出る。
 * 開け閉めは aria-expanded で決まる（CSS の .morph）。closeLabel は開いている間の名前
 * @param {HTMLElement} button
 * @param {string} closeLabel
 */
export function morphToClose(button, closeLabel) {
	if (!button.querySelector(':scope > .morph-x')) {
		const x = document.createElement('i');
		x.className = 'ti ti-x morph-x';
		x.setAttribute('aria-hidden', 'true');
		button.append(x);
		button.classList.add('morph');
	}
	button.dataset.closeLabel = closeLabel;
}
/** aria-expanded と名前を一緒に切り替える（開いている間は「…を閉じる」） */
export function setExpanded(button, open) {
	if (open && !button.dataset.openLabel) button.dataset.openLabel = button.getAttribute('aria-label') ?? '';
	button.setAttribute('aria-expanded', String(open));
	const label = open ? button.dataset.closeLabel : button.dataset.openLabel;
	if (label) {
		button.setAttribute('aria-label', label);
		button.title = label;
	}
	if (!open) delete button.dataset.openLabel;
}
