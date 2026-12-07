/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 窓の Esc（モック ui/esc.js の写し。最後の読み手の I4）。板の中にフォーカスがあるときは、それぞれの板が先に受けて止める（ここへは来ない）。
// フォーカスが本文や開いたボタンにあるとき（板の字を押した・Safari でボタンを押したなど）は、いちばん新しく開いたものを閉じる。
// 積み重ね（logic/esc-stack.js）は UI V の部品がみな分け合う 1 つ。窓のキーを聞くのは、UI V の根（virtual.vue）が listenEsc で付けて外す
// （モックは読み込んだときに付けていた。本物は UI を切り替えられるので、開いている間だけ聞く）。

import { createEscStack } from './logic/esc-stack.js';

export const escStack = createEscStack();

const editableTarget = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** 窓の Esc を聞き始める。返す関数でやめる */
export function listenEsc(target: Window = window): () => void {
	const onKey = (e: KeyboardEvent) => {
		if (e.key !== 'Escape' || e.defaultPrevented) return;
		if (escStack.handle({ editable: editableTarget(e.target) })) e.preventDefault();
	};
	target.addEventListener('keydown', onKey);
	return () => target.removeEventListener('keydown', onKey);
}
