/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 開いたボタンそのものを × に変える（モック ui/icons.js の morphToClose・setExpanded の写し）。板の頭に別の × は置かない。
// 絵だけのボタン（iconButton）は、Vue の部品がテンプレートに書くので写さない。
// 足す × の絵は素の class（ti ti-x morph-x）と、ボタンの素の class morph だけを持つ。形は、そのボタンを置く部品の CSS が
// 素の名前で書く（右上の並びのボタンは VChrome の .top-right の規則）。

/**
 * 開いている間、ボタンそのものを × に変える。今の絵が回って消え、× が回って出る。
 * 開け閉めは aria-expanded で決まる（CSS の .morph）。closeLabel は開いている間の名前
 */
export function morphToClose(button: HTMLElement, closeLabel: string): void {
	if (!button.querySelector(':scope > .morph-x')) {
		const x = window.document.createElement('i');
		x.className = 'ti ti-x morph-x';
		x.setAttribute('aria-hidden', 'true');
		button.append(x);
		button.classList.add('morph');
	}
	button.dataset.closeLabel = closeLabel;
}

/** aria-expanded と名前を一緒に切り替える（開いている間は「…を閉じる」） */
export function setExpanded(button: HTMLElement, open: boolean): void {
	if (open && !button.dataset.openLabel) button.dataset.openLabel = button.getAttribute('aria-label') ?? '';
	button.setAttribute('aria-expanded', String(open));
	const label = open ? button.dataset.closeLabel : button.dataset.openLabel;
	if (label) {
		button.setAttribute('aria-label', label);
		button.title = label;
	}
	if (!open) delete button.dataset.openLabel;
}
