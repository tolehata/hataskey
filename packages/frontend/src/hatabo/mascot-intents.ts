/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readInstruction } from './ja/intents.js';
import type { Intent } from './types.js';

export function mascotIntent(raw: string): Intent | undefined {
	const { plain, words, balanced } = readInstruction(raw);
	const s = plain.toLowerCase().replace(/[\s。!、]/gu, '');
	if (!balanced || words.length || !/マスコット|はたマス|ハタキュ/.test(s) || /タイムライン|ノート|タスク|予定|投稿(?!フォーム)|検索|探して|アプリ|ピン|メニュー|テーマ|キャラを追加|データ|絵文字|イシュー|@/.test(s)) return;
	const base = { kind: 'mascot' };
	if (/^(?:マスコット|はたマス|ハタキュ)の?(?:設定|利用規約|管理画面)(?:を)?(?:開いて|開きたい|見たい|見せて|確認したい)?[?]?$/.test(s)) return { ...base, action: 'open' };
	if (/やめ|ないで|しない|しなくて|ずに|したら|場合|変更せず|したくない|禁止|だけど|なら|じゃなく|ではなく|削除|以外/.test(s)) return { kind: 'unsupported' };
	const mobile = /スマホ|スマートフォン|携帯|モバイル/.test(s);
	const desktop = /pc|パソコン|デスクトップ/.test(s);
	if (mobile && desktop) return { kind: 'unsupported' };
	const field = mobile ? 'mobile' : desktop ? 'desktop' : undefined;
	const body = s.replace(/(?:pc|パソコン|デスクトップ|スマホ|スマートフォン|携帯|モバイル)(?:で|の|は|だけ)?/g, '')
		.replace(/^(?:マスコット|はたマス|ハタキュ)(?:の|を|は|で|って)?/, '');
	if (body === s) return;
	if (/^(?:表示設定|表示状況|表示状態|通知設定|設定)(?:を|は)?(?:見せて|教えて|確認|一覧|どうなってる|確認して)?[?]?$/.test(body)) return { ...base, list: true, verb: 'list' };
	const key = /投稿フォーム.*(?:装飾|デコ)/.test(body) ? 'deco' :
		/目.*(?:戻|秒)/.test(body) ? 'eyeReturnSec' : /目の?追|目線|視線/.test(body) ? 'eye' :
		/誕生日/.test(body) ? 'tellBirthday' : /セリフ|台詞|ランダム|ひとりごと/.test(body) ? 'tellRandomPhrases' :
		/未読|ログイン時/.test(body) ? 'tellUnreadOnLogin' : /通知.*(?:秒|時間|長さ)/.test(body) ? 'notifyDurationSec' :
		/hataskの?通知/.test(body) ? 'tellHataskNotifications' : /通知/.test(body) ? 'tellNotifications' :
		/^(?:フローティング|表示|非表示|オフ|オン|隠して|出して|今|現在|いま|有効|無効|どう)/.test(body) ? 'float' : undefined;
	if (!key) return;
	const read = /[?]|教えて|何秒|どうなって|確認|なってる|なっている|表示中|(?:ですか|なの|かな|オンか|オフか)$/.test(body);
	if (read) return { ...base, key, field, verb: 'list', list: true };
	if (key === 'notifyDurationSec' || key === 'eyeReturnSec') {
		const duration = body.match(/(?<![.\d+-])(\d+)秒(?:に|へ)?(?:変えて|変更して|して|設定して|する)(?:ほしい|ください)?$/);
		return duration ? { ...base, key, amount: Number(duration[1]), verb: 'configure' } : { kind: 'unsupported' };
	}
	const toggle = body.match(/(非表示|表示|オフ|オン|有効|無効|隠して|出して)(?:に|へ)?(?:して|する|変えて|変更して|設定して)?(?:ほしい|ください)?$/);
	if (!toggle) return;
	return { ...base, key, field, verb: 'configure', on: /^(?:表示|オン|有効|出して)$/.test(toggle[1]) };
}
