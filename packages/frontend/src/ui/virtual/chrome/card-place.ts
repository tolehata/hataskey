/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 投稿のカード・プロフィールのカードの置き場所（モック ui/note-card.js の place の写し）。
// 描いたあとの大きさを測って left・top を書き、広がり始める点を --from-x・--from-y に書く（.note-card の card-in が読む）。

export type CardPoint = { x: number; y: number };

/** at：その点の上に開く（通知の板から）。from：画面のまんなかに、その点から広がるように開く（カプセルから）。どちらもなければ真ん中の少し上に、下から */
export function placeCard(card: HTMLElement, at?: CardPoint | null, from?: CardPoint | null): void {
	const w = card.offsetWidth;
	const h = card.offsetHeight;
	const x = at ? at.x - w / 2 : (window.innerWidth - w) / 2;
	const y = at ? at.y - h - 12 : (window.innerHeight - h) / 2 - window.innerHeight * 0.06;
	const left = Math.round(Math.min(window.innerWidth - w - 16, Math.max(16, x)));
	const top = Math.round(Math.min(window.innerHeight - h - 16, Math.max(16, y)));
	card.style.left = `${left}px`;
	card.style.top = `${top}px`;
	const origin = at ?? from;
	card.style.setProperty('--from-x', origin ? `${Math.round(origin.x - (left + w / 2))}px` : '0px');
	card.style.setProperty('--from-y', origin ? `${Math.round(origin.y - (top + h / 2))}px` : '24px');
}
