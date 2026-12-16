/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readInstruction } from './intents.js';
import { dateRange } from './bot-filters.js';

// 引用内は名前や本文として扱う。照会と変更、作品と個々の記録を切り分ける。
function libraryIntent(raw, now) {
	const read = readInstruction;
	const { words: names, plain } = read(raw);
	const s = plain.trim();
	const first = names[0] || '',
		second = names[1] || '';
	const range = dateRange;
	const { from, to, invalid } = range(s.replace(/(?:星|★)\s*\d+(?:\.5)?/gu, ''), now);
	const medium = /映画|映像|鑑賞/.test(s) ? '映画' : /ゲーム|プレイ|対戦/.test(s) ? 'ゲーム' : /作業/.test(s) ? '作業' : '';
	const played = /(?:視聴|鑑賞|プレイ|対戦)(?:した|しました|してた|を記録)|(?:分|時間半?)(?:間)?(?:観た|見た|遊んだ|やった)/.test(s);
	const session = !/上映時間|作品の長さ|収録時間|プレイ予定/.test(s) && (played ||
		/鑑賞記録|視聴記録|プレイ記録|対戦記録|作業記録|プレイログ|鑑賞ログ|(?:映画|ゲーム|作業).*?(?:時間|分|を記録|の記録)|セッション/.test(s));
	const collect = /コレクション|作品|メディア/.test(s) || !!medium;
	const word = /しおり|栞/.test(s) ? 'bookmark' : /内容メモ|本のメモ|読書メモ|(?:本|書籍|読書|ページ|頁).*?メモ/.test(s) ? 'memo' : '';
	const object = /学習|勉強|読書記録/.test(s)
		? 'log'
		: word ||
			(/本棚|書籍|読書|本の一覧/.test(s)
				? 'book'
				: session
					? 'session'
					: collect
						? 'media'
						: /タスク|todo/i.test(s)
							? 'task'
							: /ごはん|ご飯|食事/.test(s)
								? 'meal'
								: /予定|カレンダー/.test(s)
									? 'event'
									: /教科|科目/.test(s)
										? 'subject'
										: /目標/.test(s)
											? 'goal'
											: /イシュー|hatafeed/i.test(s)
												? 'issue'
												: '');
	const inspect = /一覧|見せ|教えて|表示|確認|検索|何分|何時間|記録を見|いつ|方法|できる|[?？]/.test(s);
	const create = /作成|追加|作って|保存|登録|入れて|付けて|つけて|を記録|記録して|(?:分|時間|時間半)記録/.test(s) ||
		!inspect && (played || word === 'memo' && /(?:と|を|に)メモ(?:して|する|したい|$)/.test(s));
	const edit = /編集|名前を|修正|変更|訂正|切り替え|更新|リネーム|に変え|お気に入りに|おすすめに|評価を|別名を|カテゴリを/.test(s) ||
		!inspect && !create && /お気に入り|おすすめ|(?:ネタバレ|視聴中|プレイ中|保留|中断|クリア|鑑賞済み|字幕|吹替|吹き替え|公開|非公開|フォロワー(?:限定)?|点|星|時間|分)にして|をクリアした/.test(s);
	const remove = /削除|消して|消去/.test(s);
	const open = /開いて|起動|呼び出|開きたい|ひらいて|使いたい|へ移動|へ行きたい|を開く/.test(s);
	if (/書き出|エクスポート|ダウンロード|バックアップ|JSONで保存|TXTで保存/i.test(s) && !/設定|ノート|投稿|個人情報/.test(s)) {
		if (/気持ち|気分|きもち/.test(s)) return { kind: 'mood', list: true };
		if (/管理者|モデレーター|閲覧履歴|相談記録|監査/.test(s)) return { kind: 'unsupported' };
		const transcript = /hatabo|ハタボ|はたぼ|チャットボット|会話(?:の)?(?:ログ|記録|履歴)|この会話/i.test(s);
		return {
			kind: 'export',
			target: transcript ? 'hatabo' : object || (/hatask(?!ey)/i.test(s) ? 'planner' : 'hatady'),
			medium,
			from,
			to,
			invalid,
			format: /テキスト|txt/i.test(s) || (object === 'log' && !/json/i.test(s)) ? 'txt' : 'json',
		};
	}
	if (/絵文字|emoji/i.test(s) && !/設定|申請|リクエスト/.test(s)) {
		const codes = [...raw.matchAll(/:([a-z0-9_]+):/gi)].map((m) => m[1]);
		const match = (codes[0] || first || '').replace(/^:|:$/g, '');
		if (edit || remove) {
			return {
				kind: 'add',
				verb: remove ? 'delete' : 'edit',
				match,
				title: (codes[1] || second || (codes.length && !/別名|カテゴリ|ライセンス/.test(s) ? first : '') || '').replace(/^:|:$/g, ''),
			};
		}
		if (!create && /検索|探|一覧|教えて|見せ|調べ|どんな|ある|確認/.test(s)) {
			const query =
				match ||
				s.replace(/カスタム|絵文字|emoji|検索|探して|確認|調べて|を見せて|一覧|教えて|して/gi, '').replace(/^[\s:のをに]+|[\s:のをに]+$/gu, '');
			return { kind: 'findEmoji', query };
		}
	}
	if (
		!edit &&
		!remove &&
		!create &&
		(open ||
			(/表示して/.test(s) && !first && !from && !to && !/今日|明日|明後日|来週|昨日|曜日/.test(s)) ||
			/^(?:hatask|hatady|hatafeed|ドライブ|アプリ一覧)$/i.test(s))
	) {
		const app = /アプリ一覧/.test(s)
			? 'all'
			: /検索画面/.test(s)
				? 'search'
				: /ドライブ/.test(s)
					? 'drive'
					: /リキャップ|recap/i.test(s)
						? 'recap'
						: /絵文字/.test(s)
							? 'emoji'
							: /きもち|気分|気持ち/.test(s)
								? 'mood'
								: object ||
									(/hatask(?!ey)|はたすく/i.test(s) ? 'event' : /hatady|はたでぃ/i.test(s) ? 'book' : /hatafeed/i.test(s) ? 'issue' : '');
		if (app) return app === 'mood' ? { kind: 'mood' } : { kind: 'launch', app };
	}
	if (!collect && !word && !session) return null;
	if (/設定|ノート|投稿|イシュー|予定|タスク|目標/.test(s)) return null;
	if (!['media', 'session', 'bookmark', 'memo'].includes(object)) return null;
	if (remove && /全て|全部|一括|すべて|全件/.test(s)) return { kind: 'unsupported' };
	const verb = /復元|削除を取り消|削除を戻/.test(s) ? 'restore' : remove ? 'delete' : edit ? 'edit' : create ? 'create' : 'list';
	if (verb !== 'list' && /しない|やめて|ないで|せず|以外|取り消さない/.test(s)) return { kind: 'unsupported' };
	const result = { kind: object, verb, list: verb === 'list', medium, from, to, invalidDate: invalid };
	if (verb === 'create') result.title = first;
	else result.match = first;
	if (verb === 'edit' && second) result.title = second;
	if (/お気に入り/.test(s)) result.favorite = !/解除|外す|外し|やめ/.test(s);
	if (/おすすめ(?!度)/.test(s)) result.recommend = !/解除|外す|外し|やめ/.test(s);
	if (/非公開|自分のみ/.test(s)) result.visibility = 'private';
	else if (/フォロワー/.test(s)) result.visibility = 'followers';
	else if (/公開(?:に|で)/.test(s)) result.visibility = 'public';
	if (object === 'media') {
		const score = s.match(/(\d{1,2})点/);
		if (score) result.rating = Number(score[1]);
		const stars = s.match(/(?:星|★)\s*(\d+(?:\.5)?)/u);
		if (stars) result.rating = Number(stars[1]) * 2;
		if (/鑑賞済み|クリア|完了/.test(s)) result.status = '完了';
		if (verb === 'create' && second && !/感想|原題|レビュー|プラットフォーム|ジャンル|開発|販売|発売|あらすじ|見どころ|言語|公式/i.test(s)) result.creator = second;
	} else if (object === 'session') {
		const duration = Number(s.match(/(\d+)時間/)?.[1] || 0) * 60 + Number(s.match(/(\d+)分/)?.[1] || 0);
		if (duration) result.minutes = duration + (/時間半/.test(s) ? 30 : 0);
		if (from) result.date = from;
		if (/対戦/.test(s)) result.sessionType = '対戦';
		else if (/pve|対コンピュータ/i.test(s)) result.sessionType = 'pve';
		else if (/ローグライク/.test(s)) result.sessionType = 'roguelike';
		if (verb === 'create' && second) result.description = second;
	} else {
		const page = s.match(/(\d+)(?:ページ|頁)/);
		if (page) result.page = Number(page[1]);
		if (verb === 'create') {
			result.parentTitle = first;
			result.title = second || '';
		} else if (second && /[」』”"](?:の|に)(?:しおり|栞|内容メモ|読書メモ|本のメモ)/.test(raw)) {
			result.parentTitle = first;
			result.match = second;
			result.title = names[2] || '';
		}
	}
	return result;
}

export { libraryIntent };
