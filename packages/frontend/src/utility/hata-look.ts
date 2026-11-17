/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes / Hatask リデザインの共通テーマ（8種）。
// 正本はキャンバス「HataGoes ホーム リデザイン」の HG_THEMES。旧テーマ（akatsuki 等）とは独立していて、
// 新しい画面だけがこれを読む。旧テーマは新画面が揃ってから一括撤去する（hatagoes-redesign/REDESIGN-PLAN.md）。

import { ref } from 'vue';
import type { CSSProperties } from 'vue';
import { misskeyApi } from '@/utility/misskey-api.js';

export const HATA_LOOK_THEMES = ['night', 'day', 'sumi', 'yuki', 'sakura', 'koke', 'noel', 'hinata'] as const;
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
};

export const HATA_LOOK_NAMES: Record<HataLookTheme, { en: string; ja: string }> = {
	night: { en: 'Night', ja: '夜' },
	day: { en: 'Day', ja: '昼' },
	sumi: { en: 'Sumi', ja: '墨' },
	yuki: { en: 'Yuki', ja: '雪' },
	sakura: { en: 'Sakura', ja: '桜' },
	koke: { en: 'Koke', ja: '苔' },
	noel: { en: 'Noel', ja: '聖夜' },
	hinata: { en: 'Hinata', ja: '陽だまり' },
};

const LIGHT_THEMES: ReadonlySet<HataLookTheme> = new Set(['day', 'sakura', 'hinata']);

export function isHataLookTheme(value: unknown): value is HataLookTheme {
	return typeof value === 'string' && (HATA_LOOK_THEMES as readonly string[]).includes(value);
}

export function isLightHataLook(theme: HataLookTheme): boolean {
	return LIGHT_THEMES.has(theme);
}

/** テーマを選んでいない人の仮の表示。端末の明暗に合わせる。 */
export function fallbackHataLook(prefersDark: boolean): HataLookTheme {
	return prefersDark ? 'night' : 'day';
}

/** トークンを `--hl-*` の CSS 変数にする。新画面のルートにだけ付ける。 */
export function hataLookVars(theme: HataLookTheme): CSSProperties {
	const t = HATA_LOOK_TOKENS[theme];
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
	} as CSSProperties;
}

export type HataTodayWindowLayout = 'desktop' | 'mobile';

/**
 * 今日の窓のフェード。暗いテーマは地の色へしっかり溶かし、ライトテーマも端は消し切ったうえで幅を短くする
 * （端を残すと白い地との境目が線になって見えるため）。
 */
export function hataTodayWindowMask(theme: HataLookTheme, layout: HataTodayWindowLayout): string {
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

/**
 * テーマ選択で「NEW LOOK」（移行）を出すか。前のデザインのころの保存が残っていれば移行とみなす。
 * HataGoes の `theme` は旧ホームの読み込みがはじめての人にも書くので数えない（`look` も数えない）。
 * Hatask の `settings` は Hatask を使った人にだけある。
 */
export async function loadHataLookMigrating(): Promise<boolean> {
	const [goes, hatask] = await Promise.all([
		misskeyApi('i/registry/get-all', { scope }),
		misskeyApi('i/registry/get-all', { scope: ['client', 'hatask'] }),
	]);
	const goesKeys = Object.keys(object(goes)).filter(name => name !== 'theme' && name !== key);
	return goesKeys.length > 0 || object(hatask).settings != null;
}

/**
 * 新テーマの保存（registry の新キー `look`）。旧キー `theme` は読みも書きもしない。
 * 読み込みに失敗したときは既定値を書き込まない。キーが無いときは choice が null のまま ready になる。
 */
export function useHataLook(options: { prefersDark?: () => boolean } = {}) {
	const prefersDark = options.prefersDark ?? (() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true);
	const choice = ref<HataLookChoice | null>(null);
	const ready = ref(false);
	const error = ref(false);
	const saving = ref(false);

	function theme(): HataLookTheme {
		return choice.value?.theme ?? fallbackHataLook(prefersDark());
	}

	async function load(): Promise<void> {
		try {
			const value = await misskeyApi('i/registry/get', { scope, key });
			choice.value = normalizeHataLookChoice(value);
			error.value = false;
			ready.value = true;
		} catch (err) {
			if ((err as { code?: string } | null)?.code === 'NO_SUCH_KEY') {
				choice.value = null;
				error.value = false;
				ready.value = true;
				return;
			}
			error.value = true;
		}
	}

	async function save(next: HataLookTheme, now = new Date()): Promise<void> {
		if (!isHataLookTheme(next)) throw new TypeError('unknown theme');
		const value: HataLookChoice = { theme: next, chosenAt: now.toISOString() };
		saving.value = true;
		try {
			await misskeyApi('i/registry/set', { scope, key, value });
			choice.value = value;
			error.value = false;
		} finally {
			saving.value = false;
		}
	}

	return { choice, ready, error, saving, theme, load, save };
}
