/*
 * SPDX-FileCopyrightText: Tolehata
 * SPDX-License-Identifier: AGPL-3.0-only
 */

type PhraseLanguage = 'en' | 'zh';
type PhraseTable = Readonly<Record<string, string>>;

const TODAY_EVENT_PREFIX = '今日の予定: ';
/** 読み込んだ訳の表。読めなかった言語は空の表にして、原文のまま出す */
const tables: Partial<Record<PhraseLanguage, PhraseTable>> = {};

function phraseLanguage(lang: string): PhraseLanguage | null {
	const normalized = lang.toLowerCase();
	return normalized.startsWith('en') ? 'en' : normalized.startsWith('zh') ? 'zh' : null;
}

/** 訳の表は大きいので、その言語のときだけ読み込む。日本語など、訳さない言語では何も読まない。 */
export async function loadHataskPhraseTranslations(lang: string): Promise<void> {
	const target = phraseLanguage(lang);
	if (target == null || tables[target] != null) return;
	try {
		tables[target] = target === 'en'
			? (await import('./hatask-phrases-en.js')).HATASK_PHRASES_EN
			: (await import('./hatask-phrases-zh.js')).HATASK_PHRASES_ZH;
	} catch (error) {
		console.warn('Failed to load Hatask phrase translations:', error);
		tables[target] = {};
	}
}

/** 訳の表を待たずに出してよいか（訳さない言語か、読み終えた言語） */
export function hataskPhraseTranslationsReady(lang: string): boolean {
	const target = phraseLanguage(lang);
	return target == null || tables[target] != null;
}

function translateLine(source: string, target: PhraseLanguage): string {
	const translated = tables[target]?.[source];
	if (translated) return translated;
	if (source.startsWith(TODAY_EVENT_PREFIX)) {
		const title = source.slice(TODAY_EVENT_PREFIX.length);
		return target === 'en' ? `Today's schedule: ${title}` : `今天的安排：${title}`;
	}
	return source;
}

/**
 * HataEye が生成した固定文だけを翻訳する。
 * 辞書にない文（利用者が入力した予定名など）は原文のまま返す。
 */
export function translateHataskPhrase(source: string, lang: string): string {
	const target = phraseLanguage(lang);
	if (target == null) return source;
	return source.split('\n').map(line => translateLine(line, target)).join('\n');
}
