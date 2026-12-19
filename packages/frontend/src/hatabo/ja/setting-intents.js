/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 新しい設定画面の項目を名前で指す依頼。項目の一覧は読まず、言い方だけを見る（どの項目かは setting-defs.ts が決める）

const tail = /(?:ください|ほしい|もらえる|くれる|お願い(?:します)?)?[!！。.]*$/u;
const verbs = '(?:して|する|しよう|変えて|変更して|設定して|切り替えて)';
const subjectEnd = '(?:の設定)?';
const onWords = /^(?:オン|on|有効|表示)$/i;

// 「動きを減らして」「音を消して」は、名前と動きの言い方で別名を探す
/** 言い方・言い切りの形・別名に当たらなかったときに名前で探す向き（オンか） */
const phraseVerbs = [
	['減らして', '減らす', false], ['消して', '消す', false], ['止めて', '止める', false], ['切って', '切る', false],
	['増やして', '増やす', true], ['鳴らして', '鳴らす', true], ['出して', '出す', true],
];

function clean(raw) {
	return raw.normalize('NFKC').trim().replace(tail, '').replace(/[「」『』"]/gu, '').trim();
}

/** 設定の依頼なら意図を返す。どの項目かは決めない */
export function settingIntent(raw) {
	const s = clean(raw);
	if (s === '') return undefined;
	if (/misskey\s*(?:の)?\s*テーマ/i.test(s)) return { kind: 'setting', query: 'Misskey', misskeyTheme: true };
	const read = s.match(new RegExp(`^(.+?)${subjectEnd}(?:って|は)(?:今|いま|現在)?(?:どうなって(?:る|いる|ます)|どう|どっち|何|なに)(?:ですか|なの|か)?[?？]*$`, 'u'));
	if (read) return { kind: 'setting', query: read[1].trim(), list: true };
	const toggle = s.match(new RegExp(`^(.+?)${subjectEnd}(?:を|は|が)?(オン|on|有効|オフ|off|無効|表示|非表示)(?:に|へ)?${verbs}?$`, 'iu'));
	if (toggle) return { kind: 'setting', query: toggle[1].trim(), on: onWords.test(toggle[2]) };
	const value = s.match(new RegExp(`^(.+?)${subjectEnd}(?:を|は)(.+?)(?:に|へ)${verbs}$`, 'u'));
	if (value) return { kind: 'setting', query: value[1].trim(), value: value[2].trim() };
	for (const [said, plain, on] of phraseVerbs) {
		const phrase = s.match(new RegExp(`^(.+?)を${said}$`, 'u'));
		if (phrase) return { kind: 'setting', query: phrase[1].trim(), phrase: `${phrase[1].trim()}を${plain}`, on };
	}
	return undefined;
}
