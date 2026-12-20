/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 先読みと実際のマウントで、URL の上書き・未ログイン時の扱いをそろえる。
export function uiForPage(saved: string | null | undefined, loggedIn: boolean, simpleDeck: boolean, location: Pick<Location, 'pathname' | 'search'>) {
	const params = new URLSearchParams(location.search);
	if (params.has('ui')) return params.get('ui');
	if (params.has('zen')) return 'zen';
	if (!loggedIn) return 'visitor';
	if (saved === 'deck' && simpleDeck && location.pathname !== '/') return 'zen';
	return saved;
}
