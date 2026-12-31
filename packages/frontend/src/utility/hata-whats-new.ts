/* SPDX-License-Identifier: AGPL-3.0-only */
import { i18n } from '@/i18n.js';
const whatsNewCopy = i18n.ts._hata._whatsNewData;
// The version remains aligned with package.json; boot records it only on close.
export type HataWhatsNewCard = { id: string; label: string; icon: string; title: string; preview?: 'note-actions' | 'emoji-changes'; text?: string[]; points?: string[]; link?: { label: string; url: string } };
export type HataWhatsNewGroup = {
	label: string; title: string; feature?: 'hatagoes' | 'ui-s' | 'ui-s-2' | 'recipes' | 'flowers' | 'release-film'; scene?: 0 | 1 | 2 | 3; cards: HataWhatsNewCard[];
	/** 旗鯖fork: 見出しのあとに縦に入れ替わって続く言葉（例：「Hataskeyで」＋「読書を記録する」…） */
	rotating?: string[];
};
export type HataWhatsNewStory = HataWhatsNewGroup & { id: string };
export const HATA_WHATS_NEW = {
	version: '2026.12.1-hata.14.2.2',
	releaseNotes: 'https://github.com/tolehata/hataskey/blob/master/HATA-CHANGELOG.md#hata-1422',
} as const;
/** 竹の案内（BambuWizard.vue）で紹介している版。案内は、メニューから開いた「更新内容」の中の入口から開ける */
export const BAMBU_GUIDE_VERSION = 'hata-14.2-Bambu';

export const LEGACY_WHATS_NEW: { version: string; groups: HataWhatsNewGroup[] } = {
	version: '2026.11.0-hata.14.1',
	groups: [
		// 旗鯖fork: Hataskey 14.0 のリリースフィルム（components/hata-whats-new/ReleaseFilm.vue）。「14.0」は映像の中だけ。
		{
			// ラベルは空（映像のページには小見出しも下の段のラベルも出さない）
			label: '', title: whatsNewCopy.filmTitle, feature: 'release-film',
			rotating: [whatsNewCopy.filmReading, whatsNewCopy.filmWork, whatsNewCopy.filmDaily, whatsNewCopy.filmYourself],
			cards: [
				{ id: 'release-film', label: '', icon: 'ti ti-sparkles', title: whatsNewCopy.filmTitle },
			],
		},
		{
			label: whatsNewCopy.releaseNotes, title: whatsNewCopy.releaseNotesTitle, cards: [
				{ id: 'release-notes', label: whatsNewCopy.releaseNotes, icon: 'ti ti-notes', title: whatsNewCopy.releaseNotesTitle, link: { label: whatsNewCopy.openReleaseNotes, url: 'https://github.com/tolehata/hataskey/blob/master/HATA-CHANGELOG.md#hata-141' } },
			],
		},
	] satisfies HataWhatsNewGroup[],
};
export function getHataWhatsNewStories(): HataWhatsNewStory[] {
	return LEGACY_WHATS_NEW.groups.map(group => ({ ...group, id: group.cards[0].id }));
}
export function getHataWhatsNewDisplayVersion(version: string): string {
	const match = version.match(/-hata\.(\d+(?:\.\d+)+(?:-[A-Za-z0-9-]+)?)$/);
	return match == null ? version : `hata-${match[1]}`;
}
