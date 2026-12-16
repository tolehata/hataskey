/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// HATaboで変更できる表示項目。自由入力を保存キーとして扱わない。
export const displayOptions = {
	showCopyVisibilityButtonInNoteFooter: /^(?:公開範囲|投稿範囲)(?:の|を)?コピー(?:する)?(?:ボタン)?$/,
	'postFormVisibilityBorder.enabled': /^(?:投稿フォーム|投稿欄|投稿ボックス)(?:の|を)?(?:公開範囲|投稿範囲)(?:ごと|別|に応じて|に応じた|で)(?:の|に)?(?:枠(?:の|線の)?)?(?:色分け|色|枠色)$/,
	showAvatarDecorations: /^(?:アバター|アイコン)(?:の)?(?:デコ|デコレーション|装飾)$/,
	showReactionsCount: /^(?:リアクション|リアクションの)(?:数|件数)$/,
	showReplyButtonInNoteFooter: /^(?:返信|リプライ)ボタン$/,
	showRenoteButtonInNoteFooter: /^(?:リノート|rn)ボタン$/,
	showClipButtonInNoteFooter: /^クリップボタン$/,
	showDoReactionButtonInNoteFooter: /^(?:リアクション|[+])ボタン$/,
	showSubNoteFooterButton: /^(?:サブノート|親ノート)の?アクション(?:ボタン)?$/,
	enableInfiniteScroll: /^無限スクロール$/,
	showReplyInNotification: /^通知(?:内|欄)?の?返信(?:内容|の本文)?$/,
	showGapBodyOfTheNote: /^ノート本文(?:の|とフッターの)余白$/,
	collapseLongNoteContent: /^(?:長いノート|長文(?:ノート)?)(?:の|を)?折りたたみ$/,
	collapseRenotes: /^リノート(?:の|を)?折りたたみ$/,
	collapseReplies: /^(?:返信|リプライ)(?:の|を)?折りたたみ$/,
	enableSeasonalScreenEffect: /^季節(?:の|ごとの)?(?:画面)?エフェクト$/,
	enablePullToRefresh: /^(?:ひっぱって|引っ張って|下に引いて)更新$/,
	showUnreadNotificationsCount: /^(?:未読通知の?数|通知の未読数)$/,
	animation: /^アニメーションを減らす$/,
};

export function displayIntent(raw) {
	const s = raw.replace(/^(?:hataskeyの|設定で|設定の|アプリ全体の|全体の)/, '').replace(/^(?:ノートの|タイムラインの|ノートのアクションの)(?!本文)/, '');
	const tail = s.match(/(?:って|を|は|が|の設定を|の設定は)?(?:今|いま|現在)?(非表示|隠す|隠して|オフ|off|無効|表示|オン|on|有効)(?:に|へ)?(?:して|しよう|する|変えて|変更して|設定して|なってる|なっている|なの|ですか|です|かな|か教えて|か確認して|か)?(?:ください|ほしい|くれる)?[?。!]*$/);
	const query = s.match(/(?:って|は|の設定を|の設定は|を)?(?:今|いま|現在)?(?:どうなってる|どうなっている|確認して|教えて|どっち|確認|表示されてる|有効か教えて)[?。!]*$/);
	const end = tail || query;
	if (!end) return;
	const subject = s.slice(0, end.index);
	const key = Object.keys(displayOptions).find(k => displayOptions[k].test(subject));
	if (!key) return;
	// 現在値の確認や言い切りだけでは設定を変えない。
	const read = query || /[?]|なってる|なっている|です|なの|かな|か(?:教えて|確認して)?[。!]*$/.test(end[0]) ||
		/^(?:って|は|が|の設定は|今|いま|現在)/.test(end[0]) && !/して|しよう|する|変えて|隠す|隠して/.test(end[0]);
	if (read) return { kind: 'displayOption', key, list: true, verb: 'list' };
	return { kind: 'displayOption', key, verb: 'configure', on: /^(?:表示|オン|on|有効)$/.test(tail[1]) };
}
