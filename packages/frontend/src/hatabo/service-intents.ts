/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readInstruction } from './ja/intents.js';
import { dateRange } from './ja/bot-filters.js';
import type { Intent } from './types.js';

export function studioIntent(raw: string): Intent | undefined {
	const { plain, words, balanced } = readInstruction(raw);
	const s = plain.trim().replace(/[\s。!?]/gu, '');
	const m = s.match(/^(?:(?:hataskey)?ui[sc]?の?)?(?:hatasidestudio|ハタサイドスタジオ)(.*)$/i);
	if (!balanced || !m || words.length > 1 || /投稿|ノート|チャット|メッセージ|タイムライン|共有|@/.test(s)) return;
	// 「UI CのHataSideStudio」は見る対象。「HataSideStudioをUI Cに」のような移し替えとは区別する。
	const code = /^(?:hataskey)?uic/i.test(s);
	if (/uic/i.test(m[1]) || /追加|削除|戻して|適用|インポート|読み込んで|保存して|ないで|やめ|せず|したら|しない|たくない|しなくて|の方法/.test(s)) return { kind: 'unsupported' };
	if (/(?:並び替え|並べ替え|変え|切り替え)(?:たい|て)|(?:変更|編集|カスタマイズ)(?:したい|して)/.test(m[1])) return { kind: 'sideStudio', action: 'open', field: code ? 'code' : undefined };
	if (/変更|しておいて|切り替え|移動|非表示|並び替え|並べ替え/.test(s)) return { kind: 'unsupported' };
	if (/開いて|起動|ひらいて|編集/.test(s)) return;
	if (!/表示|見せ|みせ|一覧|確認|どこ|探して|検索|教えて|いくつ|何個/.test(m[1])) return;
	const field = code ? 'code' : /uis/i.test(s) ? 'hataskey3' : /ui(?![cs])|通常版/i.test(s) ? 'simple' : undefined;
	const section = /レイアウト|プロファイル/.test(s) ? 'profiles' : /縮小|閉じた/.test(s) ? 'collapsed' : /拡大|展開|通常メニュー/.test(s) ? 'expanded' : 'both';
	const query = words[0] ?? m[1].match(/^(?:の|で)?(?:縮小メニューの|拡大メニューの)?(.+?)(?:はどこ|の場所|を探して|を検索して)/)?.[1];
	return { kind: 'sideStudio', section, field, query, list: true, verb: 'list' };
}

export function profileIntent(raw: string): Intent | undefined {
	const { text, balanced } = readInstruction(raw);
	const s = text.toLowerCase().replace(/[\s「」『』。!、]/gu, '');
	if (!balanced || !/^(?:自分の|私の)?(?:hatady|はたでぃ|ハタディ)(?:の|で)?(?:私の|自分の)?(?:プロフィール|プロフ)/.test(s)) return;
	if (/qr|二次元|共有|投稿|ノート|通知|メッセージ|タイムライン|タスク|予定|検索|フォロー(?:解除|して)/.test(s)) return;
	if (/削除|消して|取り消|せず|やめ|しない|ないで|しなくて|変更せず|したら|だったら|禁止|じゃなく|ではなく|以外|@/.test(s)) return { kind: 'unsupported' };
	if (/プロフィール(?:画面)?を?開いて$/.test(s)) return;
	const edit = !/[?]|どうなる|教えて|見せて|今の|確認したい/.test(s) &&
		/変更|(?:に|く)し(?:て|たい|よう)|変えて|整え|編集|替え|デザインを開|カスタマイズ|設定して|戻して|非表示|表示して|隠して|一番上|先頭/.test(s);
	return { kind: 'hatadyProfile', list: !edit, verb: edit ? 'edit' : 'list', input: s };
}

// 本文を引用したコメントの削除などで、親の学習記録・作品自体を変更しない。
function interaction(raw: string, s: string, words: string[], now: Date): Intent {
	if (/しない|やめて|ないで|全て|すべて|全部|一括|以外|どちらか|または|まとめて|@/.test(s)) return { kind: 'unsupported' };
	const medium = /映画|視聴|鑑賞/.test(s) ? 'movie' : /ゲーム|プレイ|対戦/.test(s) ? 'game' : /作業の作品/.test(s) ? 'work' : undefined;
	const type = /セッション|視聴記録|鑑賞記録|プレイ記録|対戦記録|映画の記録|ゲームの記録/.test(s) ? 'session'
		: medium || /作品|コレクション/.test(s) ? 'work' : 'log';
	const remove = /削除|消して|取り消|取消|外し|解除/.test(s);
	const read = /見せ|みせ|表示|一覧|教えて|読んで|確認|件数|何件|何人|いくつ|内訳|誰が|誰から|リアクションの内容|[?？]/.test(s);
	const react = /リアクション|リアクト/.test(s);
	const reply = /返信|返事/.test(s);
	const verb = read ? 'list' : react ? 'react' : reply ? 'reply' : remove ? 'delete' : /修正|編集|変更|直して|書き直/.test(s) ? 'edit' : 'create';
	if (!read && /コメント(?:が|の)ある.*(?:削除|消し)|ごと削除|記録とコメント/.test(s)) return { kind: 'unsupported' };
	const firstIsBody = words.length === 1 && /(?:作品|録|映画|ゲーム|ログ)に[「『“"]/.test(raw) && verb === 'create';
	const match = firstIsBody ? undefined : words[0];
	const content = firstIsBody ? words : words.slice(1);
	const field = react && /コメント/.test(s) ? 'comment' : undefined;
	const reference = field || verb === 'edit' || verb === 'delete' || reply ? content[0] : undefined;
	const emoji = field ? content[1] : content[0];
	return {
		kind: 'hatadyComment', type, medium, verb, field, reference, match, list: read, by: /自分のコメント|私のコメント/.test(s) ? '@me' : undefined,
		option: read && react ? 'reactions' : undefined, countOnly: read && react && /件数|何件|何人|いくつ|内訳/.test(s),
		comment: verb === 'create' ? content[0] : verb === 'edit' || reply ? content[1] : undefined, on: !remove,
		input: react ? emoji || s.match(/:[\w+-]+:|\p{Extended_Pictographic}[^\sでをに]*/u)?.[0] : undefined,
		spoiler: /ネタバレ/.test(s) ? !/なし|解除/.test(s) : undefined, ...dateRange(s, now),
	};
}

// 全件用APIには条件を渡せない。送信者・種類・日付などがひとつでもあれば対象を広げない。
export function explicitReadAll(raw: string, app?: string) {
	const { text, balanced, words } = readInstruction(raw);
	if (!balanced || words.length) return false;
	const s = text.replace(/[\s。!]/gu, '');
	const match = /^(hatady|はたでぃ|ハタディ|hatafeed|はたふぃーど|ハタフィード)(?:の|で)?((?:すべて|全て|全部|全件)の)?(?:未読の?)?(?:通知|お知らせ)(?:を|は)?(全部|すべて|全て|全件|一括|まとめて)?(?:を|で)?(?:既読に(?:する|して|したい)|既読化(?:して|する)?|読んだことにして|既読を付けて)(?:ほしい|ください|下さい|もらえますか|お願い(?:します)?)?$/i.exec(s);
	if (!match || !(match[2] || match[3])) return false;
	return app === (/hatady|はたでぃ|ハタディ/i.test(match[1]) ? 'Hatady' : 'HataFeed');
}

export function serviceIntent(raw: string, d: Intent, now: Date): Intent | undefined {
	if (d.recent || ['noDM', 'blocked', 'note', 'help', 'export', 'add', 'findEmoji', 'settings', 'look', 'order', 'pin'].includes(d.kind)) return;
	const { plain, words, balanced } = readInstruction(raw);
	const s = plain.replace(/[\s。！!]/gu, '');
	if (!balanced || /投稿|ノート|タイムライン|設定|タスク|絵文字|イシューを(?:作成|追加)|通知を(?:オン|オフ|有効|無効)/.test(s)) return;
	const app = /hatafeed|はたふぃーど|ハタフィード/i.test(s) ? 'HataFeed' : /hatady|はたでぃ|ハタディ/i.test(s) ? 'Hatady' : '';
	if ((app === 'Hatady' || /勉強記録|学習記録|運動記録|鑑賞記録|視聴記録|プレイ記録|映画|ゲーム/.test(s)) &&
		/コメント|返信|リアクション|リアクト/.test(s) && !/通知|お知らせ|イシュー|hatafeed/i.test(s)) return interaction(raw, s, words, now);
	if (!app) return;
	const changing = !/しない|しなくて|しません|せず|やめ|いらない|禁止|不要|[?？]|方法|やり方|確認|見る|見せて|教えて|どうや|何件/.test(s);
	if (/通知|お知らせ/.test(s) && !/公開|申請|本文|作成|イシューに|に登録/.test(s)) {
		const all = /全部|すべて|全て|全件|一括|まとめて/.test(s);
		const read = changing && /(?:既読に|既読を付|読んだことに|既読化)/.test(s);
		const limit = Number(s.match(/(\d+)件/)?.[1]);
		if (/削除|消去|消して|消したい/.test(s)) {
			// 指定された条件を一つでも解釈できない場合は、通知全体の削除に広げない。
			const removal = /^(?:hatady|はたでぃ|ハタディ)(?:で|の)?(?:既読|未読)?(?:の)?(?:通知|お知らせ)(?:の|を|から)?(?:既読|未読)?(?:分)?(?:を|だけ)?(?:(?:最新|直近|新しい)?\d+件(?:のみ|だけ|を)?|全部|すべて|全て|一括|まとめて)?(?:を)?(?:削除(?:して|したい|する)?|消去(?:して|したい)?|消して|消したい)(?:ほしい|ください)?$/i;
			if (app !== 'Hatady' || !changing || words.length || !removal.test(s) || /既読.*未読|未読.*既読/.test(s) ||
				(Number.isFinite(limit) && (limit < 1 || limit > 100))) return { kind: 'unsupported' };
			return { kind: 'appNotification', app, verb: 'delete', all, limit: limit || undefined,
				status: /未読/.test(s) ? 'unread' : /既読/.test(s) ? 'read' : 'all' };
		}
		if (/未読に/.test(s)) return { kind: 'unsupported' };
		if (read && ((all && !explicitReadAll(raw, app)) || (Number.isFinite(limit) && (limit < 1 || limit > 100)))) return { kind: 'unsupported' };
		return { kind: 'appNotification', verb: read ? 'read' : 'list', list: !read, app, all,
			limit: limit || undefined, countOnly: /何件|件数|いくつ/.test(s), status: /未読/.test(s) ? 'unread' : !read && /既読/.test(s) ? 'read' : 'all', ...dateRange(s, now) };
	}
	if (app === 'HataFeed') {
		if (/(?:件数|集計|何件|統計|内訳)/.test(s) && /イシュー|issue|課題/i.test(s)) return { kind: 'issueStats', list: true, verb: 'list', query: words[0], by: /自分|私の/.test(s) ? 'me' : undefined, all: /終了|閉じた|クローズ|すべて|全て/.test(s) };
		return;
	}
	if (/フォロー|フォロワー/.test(s) && !/フォロワー(?:限定|のみ|に公開)/.test(s)) {
		const user = s.match(/@([a-zA-Z0-9_]+)(?:@([a-zA-Z0-9.-]+))?/);
		if (user?.[2]) return { kind: 'unsupported' };
		const followers = /フォロワー/.test(s);
		const remove = /外して|解除|取り消|削除|リムーブ/.test(s);
		const change = changing && (remove || /フォローして|をフォロー$|フォローする$/.test(s)) && !/一覧|リスト|人数|何人|している|中の/.test(s);
		const verb = change ? remove ? 'delete' : 'create' : 'list';
		if (change && /全員|すべて|全て|まとめて|一括/.test(s)) return { kind: 'unsupported' };
		return { kind: 'hatadyFollow', verb, list: !change, by: followers ? 'followers' : 'following', query: user?.[1] ?? words[0]?.replace(/^@/, '') };
	}
	if (/統計|集計|合計時間|何時間|何分|記録数|達成日数|連続記録|何日連続|連続何日|ストリーク|継続日数|記録の回数/.test(s) && !/作成|変更|追加|削除|修正|完了に/.test(s)) {
		return { kind: 'hatadyStats', verb: 'list', list: true, field: /連続|ストリーク|継続/.test(s) ? 'streaks' : undefined, ...dateRange(s, now) };
	}
	if (/(?:検索|探して|探す|探したい|横断|を調べて)/.test(s) && !/追加|して記録|編集|削除|登録/.test(s)) {
		const query = words[0] || s.replace(/^(?:hatady|はたでぃ|ハタディ)(?:で|から|の|内|を)?(?:記録|コレクション|すべて)?(?:で|から|の|を)?/i, '').replace(/(?:を|の|で|が含まれる)?(?:記録|本|作品)?(?:を|の)?(?:横断)?(?:検索|探して|探す|探したい|調べて).*$/, '');
		const field = /しおり|ブックマーク/.test(s) ? 'bookmarks' : /読書メモ/.test(s) ? 'bookMemos' : /作品|コレクション/.test(s) ? 'mediaWorks' : /本だけ|本から|書籍/.test(s) ? 'books' : undefined;
		return { kind: 'hatadySearch', verb: 'list', list: true, query, field, ...dateRange(s, now) };
	}
	return undefined;
}
