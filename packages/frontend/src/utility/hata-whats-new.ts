/* SPDX-License-Identifier: AGPL-3.0-only */
// The version remains aligned with package.json; boot records it only on close.
export type HataWhatsNewCard = { id: string; label: string; icon: string; title: string; preview?: 'note-actions' | 'emoji-changes'; text?: string[]; points?: string[]; link?: { label: string; url: string } };
export type HataWhatsNewGroup = {
	label: string; title: string; feature?: 'hatagoes' | 'ui-s' | 'ui-s-2' | 'recipes' | 'flowers' | 'release-film'; scene?: 0 | 1 | 2 | 3; cards: HataWhatsNewCard[];
	/** 旗鯖fork: 見出しのあとに縦に入れ替わって続く言葉（例：「Hataskeyで」＋「読書を記録する」…） */
	rotating?: string[];
};
export type HataWhatsNewStory = HataWhatsNewGroup & { id: string };
export const HATA_WHATS_NEW: { version: string; groups: HataWhatsNewGroup[] } = {
	version: '2026.11.0-hata.14.0',
	groups: [
		// 旗鯖fork: Hataskey 14.0 のリリースフィルム（components/hata-whats-new/ReleaseFilm.vue）。「14.0」は映像の中だけ。
		{
			// ラベルは空（映像のページには小見出しも下の段のラベルも出さない）
			label: '', title: 'Hataskeyで', feature: 'release-film',
			rotating: ['読書を記録する', '作業を記録する', '毎日を見守る', 'あなたらしく過ごす'],
			cards: [
				{ id: 'release-film', label: '', icon: 'ti ti-sparkles', title: 'Hataskeyで' },
			],
		},
		{
			label: 'リリースノート', title: '今回の更新は大量の改善や仕様変更を含んでいます。詳しい変更はリリースノートをご確認ください', cards: [
				{ id: 'release-notes', label: 'リリースノート', icon: 'ti ti-notes', title: '今回の更新は大量の改善や仕様変更を含んでいます。詳しい変更はリリースノートをご確認ください', link: { label: 'リリースノートを開く', url: 'https://github.com/tolehata/hataskey/blob/master/HATA-CHANGELOG.md#hata-140' } },
			],
		},
	] satisfies HataWhatsNewGroup[],
};
export function getHataWhatsNewStories(): HataWhatsNewStory[] {
	return HATA_WHATS_NEW.groups.map(group => ({ ...group, id: group.cards[0].id }));
}
export function getHataWhatsNewDisplayVersion(version: string): string {
	const match = version.match(/-hata\.(\d+(?:\.\d+)+)$/);
	return match == null ? version : `hata-${match[1]}`;
}
