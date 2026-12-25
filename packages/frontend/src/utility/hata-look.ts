/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes / Hatask リデザインの共通テーマ（24種・10系統。2026-12-02 にハタキュ系統の2種、2026-12-12 に季節の2種（クリスマス・お正月）を足した）。
// 正本はキャンバス「HataGoes ホーム リデザイン」の HG_THEMES とテーマ一覧（MergedThemes）。旧テーマ（akatsuki 等）とは独立していて、
// 新しい画面だけがこれを読む。旧テーマは新画面が揃ってから一括撤去する（hatagoes-redesign/REDESIGN-PLAN.md）。
// Hatask 統合の段階⑤: 今の8種に、コーヒー・ポップ・ライト・アンティーク（明暗の2つずつ）と、
// 利用者が足したオーロラ（紫基調にピンク・青・紫がにじむ。2026-11-18）を加えた。文字はどれも地の色に対して 4.5:1 以上。

import { ref } from 'vue';
import type { CSSProperties, InjectionKey } from 'vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { hataSvgUrl, kasumiTileSvg, snowTileSvg } from '@/utility/hata-season-art.js';
// 2026-12-19: 組み込みの 24 種のほか、Hataskey のテーマ（変換したもの・ファイルから読んだもの）の配色も受け取る
import { hataPatternFill, hataPatternImage, isHataLookPattern } from '@/theme/hata-pattern.js';
import type { HataLookPattern, HataTheme } from '@/theme/hata-theme.js';
import { parseColor, toCss } from '@/theme/hata-color.js';
import { themeMoved, themeMovedView } from '@/theme/theme-moved.js';

export const HATA_LOOK_THEMES = [
	'night', 'day', 'sumi', 'yuki', 'sakura', 'koke', 'noel', 'hinata',
	// 2026-12-12: 季節の家族に明るいクリスマス（holly。古いテーマの christmas と id を分ける）とお正月
	'holly', 'shogatsu',
	'latte', 'espresso', 'soda', 'neon', 'paper', 'slate', 'parchment', 'walnut', 'nebula', 'opal',
	// 2026-11-27: Hataskey 14.0 のリリースフィルムの黄緑×青（components/hata-whats-new/film/scenes/look.ts）を「芽吹き」として逆輸入
	'sprout', 'firefly',
	// 2026-12-02: ハタキュ系統。昼「らくがき」（方眼のらくがき帳に青いマーカー）と夜「よふかし」（紺のノートに白いふちのシール）。
	// 色と地はここ、ハタキュの絵・手描きの線・丸ゴシックの見出しは utility/hata-kyu-look.ts と components/hatakyu/ が足す。
	'rakugaki', 'yofukashi',
] as const;
export type HataLookTheme = (typeof HATA_LOOK_THEMES)[number];

export type HataLookTokens = {
	bg: string;
	panel: string;
	panel2: string;
	line: string;
	line2: string;
	text: string;
	sub: string;
	muted: string;
	accent: string;
	onAccent: string;
	accentSoft: string;
};

export const HATA_LOOK_TOKENS: Record<HataLookTheme, HataLookTokens> = {
	night: { bg: '#0E1117', panel: '#161B24', panel2: '#1D2330', line: '#262D3B', line2: '#353D4E', text: '#EEF0F4', sub: '#C9CFDA', muted: '#A1AABB', accent: '#F28C9E', onAccent: '#2A0F16', accentSoft: 'rgba(242,140,158,0.16)' },
	day: { bg: '#F3F1EC', panel: '#FFFFFF', panel2: '#F4F1EB', line: '#E4DFD6', line2: '#CFC8BC', text: '#1C1F26', sub: '#3B404B', muted: '#5F6573', accent: '#C43F5B', onAccent: '#FFFFFF', accentSoft: 'rgba(196,63,91,0.10)' },
	sumi: { bg: '#0B0B0C', panel: '#141415', panel2: '#1C1C1E', line: '#2A2A2D', line2: '#3A3A3E', text: '#F5F5F5', sub: '#D0D0D3', muted: '#A6A6AB', accent: '#F5F5F5', onAccent: '#0B0B0C', accentSoft: 'rgba(245,245,245,0.12)' },
	yuki: { bg: '#0E1822', panel: '#142230', panel2: '#1A2B3C', line: '#23374A', line2: '#2F475E', text: '#EAF2F8', sub: '#C6D5E1', muted: '#9DB2C3', accent: '#86D4E8', onAccent: '#08202A', accentSoft: 'rgba(134,212,232,0.14)' },
	sakura: { bg: '#FBF1F3', panel: '#FFFFFF', panel2: '#FCEEF1', line: '#F0D9DF', line2: '#E2BFC8', text: '#2A1A20', sub: '#4A3239', muted: '#7A5C66', accent: '#C2416A', onAccent: '#FFFFFF', accentSoft: 'rgba(194,65,106,0.10)' },
	koke: { bg: '#0F1612', panel: '#16201A', panel2: '#1C2A22', line: '#24352B', line2: '#31473A', text: '#EAF2EC', sub: '#C5D6CA', muted: '#9DB3A4', accent: '#8FD19E', onAccent: '#0B2013', accentSoft: 'rgba(143,209,158,0.15)' },
	noel: { bg: '#1A0D10', panel: '#26141A', panel2: '#311A21', line: '#45242D', line2: '#5C303B', text: '#FBF1E4', sub: '#E9D7C6', muted: '#C4AA9C', accent: '#E8C25C', onAccent: '#2A1A05', accentSoft: 'rgba(232,194,92,0.16)' },
	hinata: { bg: '#FBF6E6', panel: '#FFFFFF', panel2: '#FDF5DC', line: '#EFE3BE', line2: '#DCCB97', text: '#2A2410', sub: '#4A4024', muted: '#6E6238', accent: '#9A6A00', onAccent: '#FFFFFF', accentSoft: 'rgba(242,194,48,0.22)' },
	holly: { bg: '#F6F3EA', panel: '#FFFEF9', panel2: '#EFF2EA', line: '#DDE3D6', line2: '#BFCAB7', text: '#18301F', sub: '#34493B', muted: '#53675A', accent: '#2D6A4A', onAccent: '#FFFFFF', accentSoft: 'rgba(45,106,74,0.12)' },
	shogatsu: { bg: '#F7F2E8', panel: '#FFFDF8', panel2: '#F3ECDF', line: '#E6DCC8', line2: '#D0C2A4', text: '#1C1814', sub: '#423A31', muted: '#64584A', accent: '#B23A1E', onAccent: '#FFFFFF', accentSoft: 'rgba(178,58,30,0.10)' },
	latte: { bg: '#F4ECE3', panel: '#FFFAF4', panel2: '#F1E6DA', line: '#E3D5C5', line2: '#CDB9A4', text: '#2B1E16', sub: '#4A372B', muted: '#6E5A4C', accent: '#8A5A3B', onAccent: '#FFFFFF', accentSoft: 'rgba(138,90,59,0.12)' },
	espresso: { bg: '#17110E', panel: '#211915', panel2: '#2B211C', line: '#3A2D26', line2: '#4C3B32', text: '#F3E9DF', sub: '#D8C7B8', muted: '#A8968A', accent: '#D9A06B', onAccent: '#24140A', accentSoft: 'rgba(217,160,107,0.16)' },
	soda: { bg: '#F2F6FF', panel: '#FFFFFF', panel2: '#EEF3FF', line: '#DCE4F7', line2: '#C2CEEC', text: '#141A33', sub: '#323A5C', muted: '#5A6385', accent: '#D42A66', onAccent: '#FFFFFF', accentSoft: 'rgba(212,42,102,0.12)' },
	neon: { bg: '#0D0B1A', panel: '#161329', panel2: '#1E1A36', line: '#2B2650', line2: '#3A3468', text: '#F1EEFF', sub: '#CFC8F2', muted: '#9D95C9', accent: '#5CF2D0', onAccent: '#04201A', accentSoft: 'rgba(92,242,208,0.14)' },
	paper: { bg: '#FAFAF8', panel: '#FFFFFF', panel2: '#F3F3F0', line: '#E6E6E1', line2: '#D2D2CB', text: '#1A1A18', sub: '#3A3A36', muted: '#62625C', accent: '#2F6FDB', onAccent: '#FFFFFF', accentSoft: 'rgba(47,111,219,0.10)' },
	slate: { bg: '#14181D', panel: '#1C2128', panel2: '#232A33', line: '#2F3742', line2: '#3E4855', text: '#ECF0F4', sub: '#C9D1DA', muted: '#96A1AE', accent: '#8AB4F8', onAccent: '#0B1A33', accentSoft: 'rgba(138,180,248,0.16)' },
	// muted はキャンバスの #74664F だと panel2 の上で 4.43:1 だったので、4.5:1 を超える #6C5E48 にした（段階⑤のテストで発見 2026-11-18）
	parchment: { bg: '#F1E8D3', panel: '#FBF5E6', panel2: '#EFE4CB', line: '#DECFAE', line2: '#C9B68D', text: '#2E2416', sub: '#4D3F2A', muted: '#6C5E48', accent: '#8C3B2A', onAccent: '#FFF8EC', accentSoft: 'rgba(140,59,42,0.12)' },
	walnut: { bg: '#1A140F', panel: '#241B14', panel2: '#2E231A', line: '#3E3024', line2: '#503E2E', text: '#F0E4CF', sub: '#D6C4A6', muted: '#A8957A', accent: '#C9A15A', onAccent: '#23180A', accentSoft: 'rgba(201,161,90,0.16)' },
	nebula: { bg: '#140F24', panel: '#1D1631', panel2: '#261D3E', line: '#33284F', line2: '#43365F', text: '#F3EEFF', sub: '#D7CEF2', muted: '#A99ECC', accent: '#E58BD0', onAccent: '#2A0A24', accentSoft: 'rgba(229,139,208,0.16)' },
	opal: { bg: '#F6F1FB', panel: '#FFFFFF', panel2: '#F3ECFA', line: '#E6DCF2', line2: '#D2C3E6', text: '#21183A', sub: '#41355E', muted: '#64587F', accent: '#8A4FC4', onAccent: '#FFFFFF', accentSoft: 'rgba(138,79,196,0.10)' },
	// 芽吹き：昼は白い面に青のアクセント（映像の #2F7BEA だと白文字が 4.5:1 に届かないので一段濃い #1E63C8）、夜は濃紺に黄緑のアクセント
	sprout: { bg: '#EEF4F2', panel: '#FFFFFF', panel2: '#F1F7EC', line: '#DCE6DE', line2: '#C5D3C8', text: '#15212B', sub: '#3A4954', muted: '#5E6E77', accent: '#1E63C8', onAccent: '#FFFFFF', accentSoft: 'rgba(30,99,200,0.10)' },
	firefly: { bg: '#091322', panel: '#111C2F', panel2: '#17253C', line: '#22324B', line2: '#2E4163', text: '#EEF4FF', sub: '#C6D3E8', muted: '#93A5C2', accent: '#B5E853', onAccent: '#102006', accentSoft: 'rgba(181,232,83,0.14)' },
	// ハタキュ：昼は青緑がかった方眼紙に紺の文字とハタキュの青（マーカーの #0F7BFF は白文字が 4.5:1 に届かないので、アクセントは一段濃い #0A66DB）。
	// 夜は紺のノートに、ハタキュのお腹のクリーム色のアクセント
	rakugaki: { bg: '#E4EFEA', panel: '#F8FDFC', panel2: '#EAF5F3', line: '#C9DDE6', line2: '#9FC3D6', text: '#0D2340', sub: '#2A4466', muted: '#4D6684', accent: '#0A66DB', onAccent: '#FFFFFF', accentSoft: 'rgba(15,123,255,0.12)' },
	yofukashi: { bg: '#0A1A30', panel: '#10243F', panel2: '#16304F', line: '#24446B', line2: '#3A6390', text: '#EEFAFA', sub: '#C8DDEA', muted: '#9AB6CC', accent: '#FADB94', onAccent: '#2B1C00', accentSoft: 'rgba(250,219,148,0.14)' },
};

// 2026-12-12: 季節の明るい2種の地の模様。小さな SVG を data URI にして敷き詰める。
/**
 * オーロラ系統と芽吹き系統が持つ「混ざり合い」。地に重ねるにじみ（オーロラはピンク・青・紫、芽吹きは黄緑と青の放射グラデーション）と、
 * 選択中のピルと＋のグラデーション。ピルの上の文字（onAccent）は、グラデーションのどの色の上でも 4.5:1 以上。
 * 地の模様だけを持つテーマもある（ハタキュは方眼、よふかしは星と罫線。季節の明るい2種は、クリスマスが線の雪の結晶と金・緑のにじみ、お正月が青海波の霞。絵は utility/hata-season-art.ts）。
 * 上の2種類のほかはにじみなし・ピルはアクセントの単色。
 */
export const HATA_LOOK_BLENDS: Partial<Record<HataLookTheme, { bgImage: string; fill: string }>> = {
	nebula: {
		bgImage: 'radial-gradient(120% 90% at 0% 0%, rgba(232,121,199,0.28), transparent 55%), radial-gradient(110% 90% at 100% 10%, rgba(110,140,255,0.24), transparent 55%), radial-gradient(120% 100% at 50% 110%, rgba(150,95,255,0.30), transparent 60%)',
		fill: 'linear-gradient(120deg, #E58BD0, #B48CFF 52%, #7FA0FF)',
	},
	opal: {
		bgImage: 'radial-gradient(120% 90% at 0% 0%, rgba(240,150,205,0.32), transparent 55%), radial-gradient(110% 90% at 100% 10%, rgba(140,170,255,0.30), transparent 55%), radial-gradient(120% 100% at 50% 110%, rgba(185,145,245,0.32), transparent 60%)',
		fill: 'linear-gradient(120deg, #A8428F, #7E4BC0 52%, #4A63C2)',
	},
	// 芽吹き：昼は白い文字が乗るよう濃い緑から青へ、夜は暗い文字が乗るよう明るい黄緑から水色・青へ
	sprout: {
		bgImage: 'radial-gradient(120% 90% at 0% 0%, rgba(181,232,83,0.30), transparent 55%), radial-gradient(110% 90% at 100% 10%, rgba(58,134,255,0.20), transparent 55%), radial-gradient(120% 100% at 50% 110%, rgba(92,242,208,0.18), transparent 60%)',
		fill: 'linear-gradient(120deg, #3F7D17, #2A7266 52%, #1F6AC6)',
	},
	firefly: {
		bgImage: 'radial-gradient(120% 90% at 0% 0%, rgba(181,232,83,0.20), transparent 55%), radial-gradient(110% 90% at 100% 10%, rgba(58,134,255,0.24), transparent 55%), radial-gradient(120% 100% at 50% 110%, rgba(92,242,208,0.16), transparent 60%)',
		fill: 'linear-gradient(120deg, #B5E853, #7FD6C2 52%, #8DB8FF)',
	},
	// ハタキュ：にじみのかわりに、昼は 22px の方眼、夜は 26px の罫線とところどころの星。どちらも repeating / 点なので background-size なしで敷き詰まる。
	// ピルはアクセントの単色
	rakugaki: {
		bgImage: 'repeating-linear-gradient(0deg, rgba(15,123,255,0.075) 0 1px, transparent 1px 22px), repeating-linear-gradient(90deg, rgba(15,123,255,0.075) 0 1px, transparent 1px 22px)',
		fill: '#0A66DB',
	},
	yofukashi: {
		bgImage: 'radial-gradient(1.4px 1.4px at 12% 18%, rgba(250,219,148,0.55), transparent 60%), radial-gradient(1.2px 1.2px at 78% 9%, rgba(238,250,250,0.5), transparent 60%), radial-gradient(1.6px 1.6px at 64% 72%, rgba(250,219,148,0.35), transparent 60%), radial-gradient(1.1px 1.1px at 30% 86%, rgba(238,250,250,0.4), transparent 60%), repeating-linear-gradient(0deg, rgba(53,168,239,0.07) 0 1px, transparent 1px 26px)',
		fill: '#FADB94',
	},
	// 季節（明るい2種）：クリスマスは金と緑のにじみに線の雪の結晶（320 四方に 8 個）、お正月は段のある霞に線の青海波と金のふち（880×560 のタイル）。
	// 2026-12-13 に、色だけで季節に見えないと言われて替えた。どちらも繰り返して敷けるタイルで、ピルはアクセントの単色
	holly: {
		bgImage: `radial-gradient(90% 60% at 100% 0%, rgba(214,170,84,0.16), transparent 60%), radial-gradient(80% 60% at 0% 100%, rgba(45,106,74,0.12), transparent 60%), ${hataSvgUrl(snowTileSvg())}`,
		fill: '#2D6A4A',
	},
	shogatsu: {
		bgImage: hataSvgUrl(kasumiTileSvg()),
		fill: '#B23A1E',
	},
};

function familyLabel(id: string): string {
	return (i18n.ts._hata._look._families as Record<string, string>)[id] ?? id;
}

/** テーマを選ぶ画面の系統（キャンバスのテーマ一覧の並び）。 */
export const HATA_LOOK_FAMILIES: readonly { id: string; label: string; themes: readonly HataLookTheme[] }[] = [
	{ id: 'basic', get label() { return familyLabel('basic'); }, themes: ['night', 'day'] },
	{ id: 'wa', get label() { return familyLabel('wa'); }, themes: ['sumi', 'yuki', 'sakura', 'koke'] },
	{ id: 'season', get label() { return familyLabel('season'); }, themes: ['noel', 'hinata', 'holly', 'shogatsu'] },
	{ id: 'coffee', get label() { return familyLabel('coffee'); }, themes: ['latte', 'espresso'] },
	{ id: 'pop', get label() { return familyLabel('pop'); }, themes: ['soda', 'neon'] },
	{ id: 'light', get label() { return familyLabel('light'); }, themes: ['paper', 'slate'] },
	{ id: 'antique', get label() { return familyLabel('antique'); }, themes: ['parchment', 'walnut'] },
	{ id: 'aurora', get label() { return familyLabel('aurora'); }, themes: ['nebula', 'opal'] },
	{ id: 'sprout', get label() { return familyLabel('sprout'); }, themes: ['sprout', 'firefly'] },
	{ id: 'hatakyu', get label() { return familyLabel('hatakyu'); }, themes: ['rakugaki', 'yofukashi'] },
];

export const HATA_LOOK_NAMES: Record<HataLookTheme, { en: string; ja: string }> = {
	night: { en: 'Night', ja: '夜' },
	day: { en: 'Day', ja: '昼' },
	sumi: { en: 'Sumi', ja: '墨' },
	yuki: { en: 'Yuki', ja: '雪' },
	sakura: { en: 'Sakura', ja: '桜' },
	koke: { en: 'Koke', ja: '苔' },
	noel: { en: 'Noel', ja: '聖夜' },
	hinata: { en: 'Hinata', ja: '陽だまり' },
	holly: { en: 'Christmas', ja: 'クリスマス' },
	shogatsu: { en: 'New Year', ja: 'お正月' },
	latte: { en: 'Latte', ja: 'ラテ' },
	espresso: { en: 'Espresso', ja: 'エスプレッソ' },
	soda: { en: 'Soda', ja: 'ソーダ' },
	neon: { en: 'Neon', ja: 'ネオン' },
	paper: { en: 'Paper', ja: 'ペーパー' },
	slate: { en: 'Slate', ja: 'スレート' },
	parchment: { en: 'Parchment', ja: '羊皮紙' },
	walnut: { en: 'Walnut', ja: 'ウォルナット' },
	nebula: { en: 'Nebula', ja: '星雲' },
	opal: { en: 'Opal', ja: 'オパール' },
	sprout: { en: 'Sprout', ja: '芽吹き' },
	firefly: { en: 'Firefly', ja: '蛍' },
	rakugaki: { en: 'Rakugaki', ja: 'らくがき' },
	yofukashi: { en: 'Yofukashi', ja: 'よふかし' },
};

/** 表示言語でのテーマ名。英字名（HATA_LOOK_NAMES.en）は別に添えるので、同じになる言語では添え字を出さない。 */
export function hataLookLocalName(theme: HataLookTheme): string {
	return (i18n.ts._hata._look._names as Record<string, string | undefined>)[theme] ?? HATA_LOOK_NAMES[theme].ja;
}

/** 英字名と並べて出す意味があるか（英語表示では同じ名前が二度並ぶのを避ける）。 */
export function hataLookShowsLocalName(theme: HataLookTheme): boolean {
	return hataLookLocalName(theme) !== HATA_LOOK_NAMES[theme].en;
}

const LIGHT_THEMES: ReadonlySet<HataLookTheme> = new Set(['day', 'sakura', 'hinata', 'holly', 'shogatsu', 'latte', 'soda', 'paper', 'parchment', 'opal', 'sprout', 'rakugaki']);

// 季節のテーマを「おすすめ」として札を出す期間（[月, 日]、両端を含む）。
const HATA_LOOK_SEASON_PICKS: Partial<Record<HataLookTheme, { from: readonly [number, number]; to: readonly [number, number] }>> = {
	holly: { from: [12, 1], to: [12, 25] },
	shogatsu: { from: [1, 1], to: [1, 15] },
};

/** そのテーマがいまの時期のおすすめか。端末の時刻の月日で決める。 */
export function hataLookSeasonPick(theme: HataLookTheme, now: Date = new Date()): boolean {
	const season = HATA_LOOK_SEASON_PICKS[theme];
	if (!season) return false;
	// 月日を 月*100+日 の数にして比べる。期間は年をまたがない前提（年をまたぐ期間を足すときは from > to の場合の比べ方を直す）。
	const today = (now.getMonth() + 1) * 100 + now.getDate();
	return season.from[0] * 100 + season.from[1] <= today && today <= season.to[0] * 100 + season.to[1];
}

export type HataSeason = 'holly' | 'shogatsu';

/**
 * 季節テーマ（クリスマス・お正月）かどうか。季節の景色とあしらい（data-season）を出すかは、ここだけで決める。
 * 期間ではなく、利用者が選んだテーマで決める（おすすめのバッジの期間は hataLookSeasonPick）。
 */
export function hataLookSeason(theme: HataLookInput): HataSeason | null {
	const look = typeof theme === 'string' ? theme : theme.look;
	return look === 'holly' || look === 'shogatsu' ? look : null;
}

export function isHataLookTheme(value: unknown): value is HataLookTheme {
	return typeof value === 'string' && (HATA_LOOK_THEMES as readonly string[]).includes(value);
}

export function isLightHataLook(theme: HataLookInput): boolean {
	return typeof theme === 'string' ? LIGHT_THEMES.has(theme) : theme.light;
}

/**
 * 2026-12-19: 画面を描く配色。組み込みの 24 種は look にその id が入り、変換したテーマなどは look が null（季節の飾りは出さない）。
 * pattern は地の模様（theme/hata-pattern.ts）。
 */
export type HataLook = {
	look: HataLookTheme | null;
	light: boolean;
	tokens: HataLookTokens;
	pattern: HataLookPattern;
	/** テーマの名前（組み込みでないテーマのとき。組み込みは look から表示言語の名前を引く） */
	name?: string;
};
/** 関数が受け取る配色。組み込みの id か、HataLook */
export type HataLookInput = HataLookTheme | HataLook;

export function toHataLook(input: HataLookInput): HataLook {
	if (typeof input !== 'string') return input;
	return { look: input, light: LIGHT_THEMES.has(input), tokens: HATA_LOOK_TOKENS[input], pattern: HATA_LOOK_BLENDS[input] ? `hatask:${input}` : 'none' };
}

/** Hataskey のテーマ（hataLook を持つテーマ）の配色 */
export function hataLookFromTheme(theme: HataTheme): HataLook {
	const l = theme.hataLook;
	// 2026-12-19（見直しの指摘）：ファイルの中身は確かめてから使う。look は組み込みのテーマ（id が hata-<look>）のときだけ、
	// pattern は知っている名前だけ、11 色は CSS の色として書き直す（isHataTheme で読めることは確かめてある）
	const look = isHataLookTheme(l.look) && theme.id === `hata-${l.look}` ? l.look : null;
	const tokens = Object.fromEntries(Object.entries(l.tokens).map(([k, v]) => {
		// 素直な hex・rgb(a) はそのまま（組み込みの見た目を変えない）。ほかは読んだ色で書き直す
		if (typeof v === 'string' && /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(,\s*[\d.]+\s*)?\))$/i.test(v)) return [k, v];
		const c = typeof v === 'string' ? parseColor(v) : null;
		return [k, c ? toCss(c) : v];
	})) as HataLookTokens;
	return { look, light: theme.base === 'light', tokens, pattern: isHataLookPattern(l.pattern) ? l.pattern : 'none', name: typeof theme.name === 'string' ? theme.name : undefined };
}

/** 配色の名前。組み込みなら表示言語の名前、ほかはテーマの名前 */
export function hataLookName(input: HataLookInput): string {
	const l = toHataLook(input);
	return l.look != null ? hataLookLocalName(l.look) : l.name ?? '';
}

/** テーマを選んでいない人の仮の表示。端末の明暗に合わせる。 */
export function fallbackHataLook(prefersDark: boolean): HataLookTheme {
	return prefersDark ? 'night' : 'day';
}

/** トークンを `--hl-*` の CSS 変数にする。新画面のルートにだけ付ける。 */
export function hataLookVars(theme: HataLookInput): CSSProperties {
	const look = toHataLook(theme);
	const t = look.tokens;
	return {
		'--hl-bg': t.bg,
		'--hl-panel': t.panel,
		'--hl-panel2': t.panel2,
		'--hl-line': t.line,
		'--hl-line2': t.line2,
		'--hl-text': t.text,
		'--hl-sub': t.sub,
		'--hl-muted': t.muted,
		'--hl-accent': t.accent,
		'--hl-on-accent': t.onAccent,
		'--hl-accent-soft': t.accentSoft,
		// 段階⑤: にじみ・地の模様（オーロラ・芽吹き・ハタキュ・季節の明るい2種）と、選択中のピル・＋の塗り（ほかのテーマはにじみ・模様なし・アクセントの単色）
		// 2026-12-19: 模様は theme/hata-pattern.ts が決める（組み込みの id なら、上の HATA_LOOK_BLENDS のまま）
		'--hl-bg-image': hataPatternImage(look.pattern, t, look.light),
		'--hl-accent-fill': hataPatternFill(look.pattern, t),
	} as CSSProperties;
}

// 共通のピル・ボタンでも、アクセントとその上に載せる文字を同じテーマの組で渡す。
export function hataLookControlVars(theme: HataLookInput): Record<string, string> {
	const t = toHataLook(theme).tokens;
	return {
		'--MI_THEME-accent': t.accent,
		'--MI_THEME-fgOnAccent': t.onAccent,
		'--MI_THEME-accentedBg': t.accentSoft,
		'--MI_THEME-buttonGradateA': t.accent,
		'--MI_THEME-buttonGradateB': t.accent,
		'--MI_THEME-buttonBg': t.panel2,
		'--MI_THEME-buttonHoverBg': t.accentSoft,
		'--MI_THEME-fgHighlighted': t.text,
	};
}

export type HataTodayWindowLayout = 'desktop' | 'mobile';

/**
 * 今日の窓のフェード。暗いテーマは地の色へしっかり溶かし、ライトテーマも端は消し切ったうえで幅を短くする
 * （端を残すと白い地との境目が線になって見えるため）。
 */
export function hataTodayWindowMask(theme: HataLookInput, layout: HataTodayWindowLayout): string {
	const light = isLightHataLook(theme);
	if (layout === 'desktop') {
		return light
			? 'linear-gradient(to bottom, transparent 0%, #000 7%, #000 93%, transparent 100%)'
			: 'linear-gradient(to bottom, transparent 0%, #000 9%, #000 91%, transparent 100%)';
	}
	return light
		? 'linear-gradient(to bottom, transparent 0%, #000 6%, #000 88%, transparent 100%)'
		: 'linear-gradient(to bottom, transparent 0%, #000 8%, #000 84%, transparent 100%)';
}

export type HataLookChoice = { theme: HataLookTheme; chosenAt: string };

const object = (v: unknown): Record<string, unknown> => v != null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};

/** 保存値を読む。形が崩れていれば「まだ選んでいない」(null) として扱う。 */
export function normalizeHataLookChoice(value: unknown): HataLookChoice | null {
	const v = object(value);
	if (!isHataLookTheme(v.theme)) return null;
	return { theme: v.theme, chosenAt: typeof v.chosenAt === 'string' ? v.chosenAt : '' };
}

const scope = ['client', 'hatagoes'];
const key = 'look';
export const HATASK_THEME_NOTICE_KEY = 'bambuThemeNotice';

/**
 * テーマ選択で「NEW LOOK」（移行）を出すか。前のデザインのころの保存が残っていれば移行とみなす。
 * HataGoes の `theme` は旧ホームの読み込みがはじめての人にも書くので数えない（`look` も数えない）。
 * Hatask の `settings` は Hatask を使った人にだけある。
 */
export async function loadHataLookMigrating(): Promise<boolean> {
	const [goes, hatask] = await Promise.all([
		misskeyApi('i/registry/get-all', { scope }),
		misskeyApi('i/registry/get-all', { scope: ['client', 'hatask'], keys: ['settings'] }),
	]);
	// 旧版・Bambu のテーマ案内の印は、移行判定に数えない
	const goesKeys = Object.keys(object(goes)).filter(name => name !== 'theme' && name !== key && name !== 'kyuNotice' && name !== HATASK_THEME_NOTICE_KEY);
	return goesKeys.length > 0 || object(hatask).settings != null;
}

// 2026-12-19: テーマを引き継いだアカウントでは、画面を「今当てているテーマ」の配色で描く。そのテーマを返す関数を、
// 起動（boot/common.ts）が渡す（ここから store・prefer を読まないため）。渡されていなければ（試し・埋め込み）、今までどおり look で描く
let appliedThemeSource: (() => HataTheme | null) | null = null;

/** 今当てているテーマ（Hataskey のテーマでなければ null）を返す関数を渡す。起動のときに 1 回だけ呼ぶ */
export function setHataLookThemeSource(source: (() => HataTheme | null) | null): void {
	appliedThemeSource = source;
}

// 同じレジストリを読む Hatask・UI C・HATabo・HataFeed で確定した選択を共有する。
// 起動中の画面ごとの読み込み状態と未選択時の明暗は、その画面に任せる。
const choice = ref<HataLookChoice | null>(null);
const saving = ref(false);
let savedRevision = 0;

/**
 * 新テーマの保存（registry の新キー `look`）。旧キー `theme` は読みも書きもしない。
 * 読み込みに失敗したときは既定値を書き込まない。キーが無いときは choice が null のまま ready になる。
 */
export function useHataLook(options: { prefersDark?: () => boolean; followClientTheme?: boolean } = {}) {
	const prefersDark = options.prefersDark ?? (() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true);
	const ready = ref(false);
	const error = ref(false);

	/** registry に保存したテーマ（選ぶ画面・保存に使う id） */
	function theme(): HataLookTheme {
		return choice.value?.theme ?? fallbackHataLook(prefersDark());
	}

	/**
	 * 2026-12-19: 画面を描く配色。引き継ぐ前は theme() と同じ。引き継いだアカウントと、引き継ぎを画面全体で試している間は、
	 * 今当てているテーマ（明暗に合わせたもの）の配色
	 */
	function current(): HataLookInput {
		if ((options.followClientTheme || themeMovedView.value) && appliedThemeSource != null) {
			const applied = appliedThemeSource();
			if (applied != null) return hataLookFromTheme(applied);
		}
		return theme();
	}

	async function load(): Promise<void> {
		const revision = savedRevision;
		let next: HataLookChoice | null = null;
		try {
			next = normalizeHataLookChoice(await misskeyApi('i/registry/get', { scope, key }));
		} catch (err) {
			if (revision === savedRevision && (err as { code?: string } | null)?.code !== 'NO_SUCH_KEY') {
				error.value = true;
				return;
			}
		}
		// 選択前に始めた読み込みが遅れても、保存した色に古い色をかぶせない。
		if (revision === savedRevision) choice.value = next;
		error.value = false;
		ready.value = true;
	}

	async function save(next: HataLookTheme, now = new Date()): Promise<void> {
		if (!isHataLookTheme(next)) throw new TypeError('unknown theme');
		if (saving.value) throw new Error('Theme save in progress');
		const value: HataLookChoice = { theme: next, chosenAt: now.toISOString() };
		// 2026-12-19: テーマを引き継いだアカウントでは、Hatask などで選んだテーマを適用中のテーマ（その明暗の側）にする。registry の look には書かない。
		// 入口（theme-entry.ts）は theme.ts を読むので、ここでは使うときに読む（読み込みの輪を作らない）
		if (themeMoved.value) {
			const [{ commitSchemeTheme }, { hataBuiltinTheme }] = await Promise.all([import('@/theme/theme-entry.js'), import('@/theme/hata-builtin-themes.js')]);
			commitSchemeTheme(isLightHataLook(next) ? 'light' : 'dark', hataBuiltinTheme(next));
			savedRevision++;
			ready.value = true;
			choice.value = value;
			error.value = false;
			return;
		}
		saving.value = true;
		try {
			await misskeyApi('i/registry/set', { scope, key, value });
			savedRevision++;
			ready.value = true;
			choice.value = value;
			error.value = false;
		} finally {
			saving.value = false;
		}
	}

	return { choice, ready, error, saving, theme, current, load, save };
}

// 旗鯖fork(2026-12-08): 外から見た目を決める差し込み。Hataskey UI V の臨時のページ（ui/virtual/chrome/VTempPage.vue）が、
// 中に描く HataGoes の外枠（pages/hatagoes.vue。設定・Apps など）を暗いガラスに合わせるために渡す（VAppPane がペインに night と
// 「選び済み」を渡すのと同じ値）。差し込みが無いとき（ふつうの UI・デッキ・窓）は、今までどおり利用者の look で描く。
export type HataLookOverride = {
	/** 描くテーマ（利用者のテーマの代わり） */
	theme: HataLookTheme;
	/** 選び済みとして扱う（最初のテーマ選択を出さない） */
	chosen: boolean;
};
export const hataLookOverrideKey: InjectionKey<HataLookOverride> = Symbol('hataLookOverride');

// 旗鯖fork(2026-12-08): 画面が描くテーマと「選び済みか」を決める。差し込みがあればそれを、無ければ useHataLook の値をそのまま使う。
// 保存（save）・読み込み（load）・選んだテーマそのもの（choice）は look のまま。差し込みは見た目だけを替える。
export function hataLookView(look: Pick<ReturnType<typeof useHataLook>, 'choice' | 'ready' | 'theme' | 'current'>, override: HataLookOverride | null) {
	const ownChosen = () => look.ready.value && look.choice.value !== null;
	return {
		/** 利用者自身の look で描いているか（差し込みが無い） */
		own: override == null,
		/** 保存したテーマの id（差し込みがあればその id）。選ぶ画面に渡す */
		theme: (): HataLookTheme => override?.theme ?? look.theme(),
		/** 2026-12-19: 描く配色（差し込みがあればその id、無ければ look.current()） */
		look: (): HataLookInput => override?.theme ?? look.current(),
		/** 選び済みか（アプリのペインの lookChosen） */
		chosen: (): boolean => override?.chosen === true || themeMoved.value || ownChosen(),
		/** 最初のテーマ選択が要るか（読めて、まだ選んでいない。差し込みで選び済み・テーマを引き継いだあとなら要らない） */
		needsChoice: (): boolean => override?.chosen !== true && !themeMoved.value && look.ready.value && look.choice.value === null,
	};
}
