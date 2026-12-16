/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { displayIntent } from './display-options.js';
import { HATA_LOOK_NAMES, HATA_LOOK_FAMILIES, fallbackHataLook } from '@/utility/hata-look.js';
import { readInstruction } from './intents.js';

// 名前が指定された設定の解析に限る。投稿やアカウント情報にはアクセスしない。
const preferenceText = readInstruction;
const lookChoices = {
	items: HATA_LOOK_NAMES,
	families: HATA_LOOK_FAMILIES,
	fallback: { dark: fallbackHataLook(true), light: fallbackHataLook(false) },
};
const preferenceTypes = ['look', 'order', 'timelineOption', 'displayOption'];
const isPreference = (d) => preferenceTypes.includes(d?.kind);
const prefKey = (s) => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
const lookNames = new Map();
for (const [id, item] of Object.entries(lookChoices.items)) {
	for (const alias of [id, item.en, item.ja]) lookNames.set(prefKey(alias), id);
}
for (const [alias, mode] of [
	['ダーク', 'dark'],
	['暗く', 'dark'],
	['ライト', 'light'],
	['明るく', 'light'],
	['dark', 'dark'],
	['light', 'light'],
]) {
	lookNames.set(alias, lookChoices.fallback[mode]);
}
const preferenceAliases = {
	timelines: {
		home: ['ホーム', 'htl', 'home'],
		local: ['ローカル', 'ltl', 'local'],
		social: ['ソーシャル', 'stl', 'social'],
		bubble: ['バブル', 'bubble'],
		media: ['メディア', 'media'],
		global: ['グローバル', 'gtl', 'global'],
		trending: ['トレンド', 'trending', 'trend'],
		hatady: ['記録専用', 'hatady', 'ハタディ'],
	},
	menu: {
		search: ['検索'],
		notifications: ['通知'],
		chat: ['メッセージ', 'チャット'],
		drive: ['ドライブ'],
		favorites: ['お気に入り', 'スター'],
		announcements: ['お知らせ'],
		lists: ['リスト'],
		antennas: ['アンテナ'],
		channels: ['チャンネル'],
		explore: ['みつける', '見つける'],
		followRequests: ['フォローリクエスト', 'フォロー申請'],
		uiSetup: ['ui切り替え', 'uiの切り替え'],
		clips: ['クリップ'],
		gallery: ['ギャラリー'],
		hatagoes: ['hatask', 'はたすく', 'hatagoes'],
		hatady: ['hatady'],
		hatafeed: ['hatafeed'],
		more: ['もっと!', 'もっと'],
	},
};
const prefNames = new Map();
for (const [section, entries] of Object.entries(preferenceAliases)) {
	for (const [id, aliases] of Object.entries(entries)) for (const alias of aliases) prefNames.set(alias, { section, id });
}
const timelineWord = '(?:タイムライン|tl|タブ)';
const prefItem = new RegExp('(' + [...prefNames.keys()].sort((a, b) => b.length - a.length).join('|') + ')(?:の?' + timelineWord + ')?', 'g');
const prefOrdinals = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const positionNumber = (s) => (Number.isInteger(Number(s)) ? Number(s) : prefOrdinals.indexOf(s));

function parseLook(s, plain, previous) {
	const continuing = previous?.kind === 'look' && (previous.awaiting || previous.committed);
	const explicit = /テーマ|配色|(?:ダーク|ライト)モード/.test(plain);
	if (!explicit && !continuing) return;
	if (/グローバル|トレンド|外部|リモート|gtl|global|trending|読み込|読んで|他のサーバー/.test(plain)) return;
	if (
		/設定(?:は|の場所|を探|どこ)|検索|探して|投稿|ノート|イシュー|タスク|タイトル|記録|ごはん|食べ|習慣|作成|しない|やめ|ないで|変えず|使わず|したくない/.test(
			plain,
		)
	) return;
	const raw = s
		.replace(/^(?:じゃあ|それなら|やっぱり|では|次は|さっきの)/, '')
		.replace(/^(?:今の|現在の)(?=.*(?:変更|変え|にして|切り替))/, '')
		.replace(/^(?:(?:hataskey|hatask|hatady|hatafeed|ui[cｃ]|画面|表示|アプリ|チャットボット|hatabo|ハタボ|はたぼ)(?:の|を)?)+/, '');
	// 名前の完全一致だけを使う。例の表示を頼まれてもその例を適用しない。
	if (/比較|見比べ|違い|プレビュー|見本|サンプル|見せ|みせ/.test(raw)) {
		const compare = raw
			.replace(/^(?:テーマ|配色)(?:の|は|を|:)?/, '')
			.replace(/(?:の?(?:テーマ|配色))?(?:の|を|で|が)?(?:比較|見比べ|違い|プレビュー|見本|サンプル|見せ|みせ).*$/, '')
			.split(/と|、|,|・|\/|か/)
			.map((label) => lookNames.get(label));
		if (compare.length && compare.every(Boolean)) return { kind: 'look', list: true, awaiting: true, preview: [...new Set(compare)] };
	}
	const change = /(?:変更|適用|切り替|切替|変え|かえ|設定して|設定する|にし|にする|にお願い|を使|がいい|でお願い|明るく|暗く)/.test(raw);
	const info =
		/今の|現在|見せ|みせ|何|どれ|どんな|種類|教えて|一覧|見たい|確認|比較|候補|おすすめ|ある[?]?|使ってる|どう|例を|方法|なると|したら|した場合|すると|できます|できる|かな|かも|または|以外|じゃなく|ではなく/.test(
			raw,
		);
	const name = raw
		.replace(/^(?:今の|現在の)?(?:テーマカラー|テーマ|配色|色)(?:を|は|の|:)?/, '')
		.replace(/^(?:変更|切り替え|変えて|設定)(?:して)?[:に]?/, '')
		.replace(
			/(?:に|を|で|が|へ)?(?:変更|設定|適用|切り替え|切替|切りかえ|変え|かえ|使って|お願い|したい|して|する|しよう|いい|にする|でいい|です|に)(?:して|する|て|たい|ます|します|にして)?(?:ください|ほしい|下さい|くれる|もらえる|くれ|よ|ね|です)?$/,
			'',
		)
		.replace(/(?:の?テーマ|モード|の?配色)(?:に|で|を)?$/, '')
		.replace(/(?:に|で|へ)$/, '');
	const target = lookNames.get(name);
	const exactFollow = previous?.kind === 'look' && previous.awaiting && !explicit && target && name === raw.replace(/(?:で|に|です)$/, '');
	if (target && !info && (change || exactFollow || (explicit && /(?:に|へ|で)$/.test(raw)))) {
		return { kind: 'look', verb: 'configure', value: target };
	}
	if (!explicit && !exactFollow) return;
	if (/(?:探す|探し|どこ|場所|設定画面)/.test(raw)) return;
	const family = lookChoices.families.find(
		(f) => f.id && raw.includes(f.label) && (f.label.length > 1 || /和風|和の|和系/.test(raw)) && !/ライトモード/.test(raw),
	);
	const mode = /暗い|暗め|ダーク/.test(raw) ? 'dark' : /明るい|明るめ|ライトモード/.test(raw) ? 'light' : null;
	const current = /今の|現在|使ってる|何色|何の|どれを|何を使|は何|って何/.test(raw) && !change && !/一覧|種類/.test(raw);
	return {
		kind: 'look',
		list: true,
		current,
		awaiting: !current,
		mode,
		family: family?.id,
		unknown: change && !target && !info && !!name && !/^(?:変更|変え|切り替え|かえ|設定)?(?:たい|て)?$/.test(name),
		all: /一覧|全て|すべて|全部|種類|比較|どんな/.test(raw),
	};
}

// 文全体で判定する。取得を禁止したタイムラインでも並べ替えでは名前を使えるが、読み取りは許可しない。
function parsePlacement(s, previous) {
	const again = previous?.kind === 'order' && previous.awaiting;
	if (s.includes('@')) return;
	const scoped = /^(?:hataskey)?ui(?:c|コード)(?:の|で)?/.test(s);
	s = s.replace(/^(?:hataskey)?ui(?:c|コード)(?:の|で)?/, '');
	const uiOption = s.match(/^(右(?:側)?の?ウィジェット|自動取得の?(?:進み具合|進捗|表示)|(?:入力欄の?)?(?:依頼|入力)の?例|アニメーション|モーション)(?:を|は|の表示を)?(有効|無効|オン|オフ|表示|非表示|隠して)(?:に|して|にして|に変更|に変更して)?$/);
	if (uiOption && (scoped || /自動取得の|入力欄の/.test(s))) {
		const field = /ウィジェット/.test(s) ? 'showWidgets' : /自動取得/.test(s) ? 'showProgress' : /例/.test(s) ? 'showExamples' : 'motion';
		return { kind: 'timelineOption', verb: 'configure', section: 'layout', field, on: !/無効|オフ|非表示|隠して/.test(uiOption[2]) };
	}
	s = s.replace(/^(?:画面の?)?左サイド/, 'サイド').replace(/^(タイムライン|tl)の?一覧/, 'タイムラインの並び順');
	if (
		/^(?:グローバル|トレンド|global|trending|gtl)/.test(s) &&
		/リノート|ファイル|センシティブ|画像/.test(s) &&
		!/設定|オン|オフ|非表示/.test(s)
	) return;
	const section = /左(?:上の機能|メニュー)|サイド(?:バー|メニュー)|メニュー|機能の並び/.test(s) ? 'menu' : 'timelines';
	const named = /タイムライン|tl|左メニュー|サイドバー|サイドメニュー|左上の機能|メニュー|タブ/.test(s);
	if (
		!named &&
		!again &&
		!/先頭|一番[上下]|最後|末尾|最[上下]部|番目|番に|の(?:すぐ)?[上下前後次]|入れ[替換]|並[びべ]|ピン|固定|[→>]|の順|[上下]に移動|を[上下]に|位置|移動|1番上|1番下|[つ個段こ][上下]|上げて|下げて|画像付|ファイル付|リノート|センシティブ|投稿フォーム|返信|リプライ|bot|ボット|ローカル限定|ローカルのみ|非表示/.test(
			s,
		)
	) return;
	if (
		/しない|しなくて|変えず|ないで|やめて|ではなく|以外|だったら|したら|方法|できる|できま|外部|リモート|読み|読ん|検索して|投稿を|の投稿(?!フォーム)|のノート|リノートして|話題|の内容/.test(
			s,
		)
	) return;
	const items = [];
	let action = s.replace(/ローカル(?:限定|のみ|だけ)/g, '自サーバー限定').replace(/hatady(?:の)?(?:tl|タイムライン)/g, '記録専用')
		.replace(/^(?:画面の?)?(?:左)?(?:サイド)?(?:メニュー|バー)から/, '')
		.replace(/^(?:では|じゃあ|やっぱり|次は|まず|いまの|今の|現在の)/, '')
		.replace(
			/サイドメニュー|サイドバー|左メニュー|左上の機能|メニュー|タイムラインの?(?:タブ|一覧|メニュー)|(?:タイムライン|(?<![a-z])tl)(?=を|の並|の順|の配置|の表示順|の設定|:|$)/g,
			'',
		)
		.replace(prefItem, (_, name) => {
			items.push(prefNames.get(name));
			return '@';
		})
		.replace(/タイムライン|タブ/g, '')
		.replace(/^(?:の|を|で|は|に|:|、)+/, '')
		.replace(
			/(?:してください|して下さい|ください|下さい|してほしい|お願い(?:します)?|してくれる|したいです|したい|にしたい|してね|ほしい|くれる|ってください|です)$/,
			'',
		);
	const key = items[0]?.section || (previous?.section && again && previous.section) || section;
	const ids = items.map((i) => i.id);
	if (items.some((i) => i.section !== key)) return;
	if (!ids.length && again && previous.item && /^(?:先頭|一番|[上下]|最後|末尾|\d+番|最[上下]|[一二三四五六七八九十]番)/.test(action)) {
		ids.push(previous.item);
		action = '@を' + action;
	}
	const [item, target] = ids;
	const order = (how, extra = {}) => ({ kind: 'order', verb: 'configure', section: key, how, item, ...extra });
	const list = (awaiting = false) => ({ kind: 'order', list: true, section: key, awaiting, item });
	if (!ids.length) {
		if (!named && !again) return;
		if (
			/^(?:(?:(?:表示|並び)?順(?:番|序)?|並び|並び順)を?)?(?:逆順|逆|反対)(?:に|にして|にする|に変えて|に並べて|に並べ替えて|に並び替えて)?$/.test(
				action,
			)
		) return order('reverse');
		if (
			/^(?:(?:表示|並び)?順(?:番|序)?|並び|配置|並び順|並べ方)(?:は|を|の)?(?:見せて|みせて|教えて|知りたい|確認して|確認|表示して|どうなってる|どうなっている|見たい)?$/.test(
				action,
			)
		) return list();
		if (
			/^(?:(?:表示|並び)?順(?:番|序)?(?:を)?(?:変え|変更|かえ)|並[びべ](?:替|換|か)え|並び順を変更|順番の変更|順番を入れ替え)(?:を|が|て|する|して|たい)?$/.test(
				action,
			)
		) return list(true);
		return;
	}
	if (
		ids.length === 1 &&
		/^@(?:を|の)?(?:上に)?(?:ピン(?:留め|止め|どめ)?|固定)(?:に)?(?:する|して|し|て|を?解除(?:して)?|を?外して|から外して)?$/.test(action) &&
		!s.includes('一覧')
	) {
		return { kind: 'unsupported' };
	}
	if (ids.length === 1 && (named || scoped)) {
		const toggle = action.match(/^@(?:を|の表示を|の表示は|は)?(?:サイドに|メニューに)?(非表示|表示|オン|オフ|有効|無効|隠して|外して|戻して)(?:に|して|にして|に戻して|に変更|に変更して|する|にする)?$/);
		if (toggle && (!['global', 'trending'].includes(item) || /メニュー|サイド|タブ|表示を|非表示|オフ|オン/.test(s))) {
			return { kind: 'timelineOption', verb: 'configure', section: key, item, field: 'visible', on: !/非表示|オフ|無効|隠して|外して/.test(toggle[1]) };
		}
	}
	if (ids.length === 1 && key === 'timelines') {
		if (/^@(?:の|を|で|は)?自サーバー限定(?:に|にして|で|に戻して|に変更|に変更して|にする)$/.test(action)) {
			return { kind: 'timelineOption', verb: 'configure', section: key, item, field: 'localOnly', on: true };
		}
		const filter = action.match(/^@(?:の|を|で|は)?(返信|リプライ|リプ|bot|ボット|自サーバー限定)(?:を|は|の表示を|も)?(表示|非表示|隠して|含めて|含める|除外|除いて|除く|オン|オフ|有効|無効|解除|のみ|だけ)(?:に|して|にして|に変更|に変更して|する|にする)?$/);
		if (filter) {
			const field = /bot|ボット/.test(filter[1]) ? 'hideBots' : /限定/.test(filter[1]) ? 'localOnly' : 'withReplies';
			const show = !/非表示|オフ|無効|解除|隠して|除外|除いて|除く/.test(filter[2]);
			return { kind: 'timelineOption', verb: 'configure', section: key, item, field, on: field === 'hideBots' ? !show : show };
		}
	}
	if (ids.length === 1 && key === 'timelines') {
		const m = action.match(
			/^@(?:の|を|で)?(リノート|rn|ファイル付き(?:のみ|だけ)?|画像付き(?:のみ|だけ)?|センシティブ(?:なファイル|な投稿|なノート)?|投稿フォーム)(?:を上に(?=表示)|を|は|のみ|だけ)?(表示|表示する|含める|見せて|オフ|オン|隠して|非表示|除く|下|下部|上|上部|下に移動|上に移動|解除|絞って|に絞って)?(?:に|にして|にする|して|する|してね|に変更して|に戻して)?$/,
		);
		if (m && m[2] !== '見せて' && (m[2] || /(?:だけ|のみ)に(?:して|する)?$/.test(action))) {
			const field = /リノート|rn/.test(m[1])
				? 'withRenotes'
				: m[1] === '投稿フォーム'
					? 'formTop'
					: /^センシティブ/.test(m[1])
						? 'withSensitive'
						: 'onlyFiles';
			if (field === 'formTop' && !/[上下]|オフ|オン/.test(action)) return;
			return { kind: 'timelineOption', verb: 'configure', section: key, item, field, on: !/非表示|オフ|解除|隠して|除く|下/.test(action) };
		}
	}
	action = action
		.replace(/^(?:表示)?(?:順番|順序|並び順|並び|順|配置)(?:を|は|:)?/, '')
		.replace(/^(?:並[びべ][替換か]え|入れ[替換か]え)(?:て|る|:)?/, '')
		.replace(
			/(?:に)?(?:変更する|変更して|変更|移動させて|移動する|移動して|移動|持ってきて|持って来て|もってきて|持っていって|置いて|ずらして|動かして|並べて|並[びべ][替換か]え(?:て|る|して)?|入れて|変えて|して|する|し|にしたい)$/,
			'',
		)
		.replace(/(?:に|へ|を)$/, '');
	if (ids.length === 1) {
		if (
			/^@(?:の順番|の位置|の並び順|の場所)?(?:を)?(?:変えたい|変えて|移動|並び替え)?$/.test(action) &&
			/順番|位置|並び|並べ|移動|上げ|下げ/.test(s)
		) return list(true);
		if (/^@(?:を|は|が|から)?(?:いちばん上|一番上|1番上|最初|先頭|一番前|一番はじめ|最上部|トップ|最上段|先頭に固定)$/.test(action)) return order('first');
		if (/^@(?:を|は|が)?(?:いちばん下|一番下|1番下|最後|末尾|一番後ろ|一番最後|最下部|最下段)$/.test(action)) return order('last');
		const pos = action.match(/^@(?:を|は|が)?(?:上から)?([〇一二三四五六七八九十]|\d+)(?:番目?|つめ|位)$/);
		if (pos) return order('index', { position: positionNumber(pos[1]) });
		const offset = action.match(/^@(?:を|は)?(?:([一二三四五六七八九十]|\d+)(?:つ|段|個|こ)?)?(上|下)(?:げて|げる)?$/);
		if (offset) return order('offset', { step: (offset[2] === '上' ? -1 : 1) * (offset[1] ? positionNumber(offset[1]) : 1) });
		if (/^(?:先頭|一番上|1番目|最初)(?:は|に)@$/.test(action)) return order('first');
	}
	if (ids.length === 2) {
		if (/^@(?:と|を|⇔|↔|、|,)@(?:の位置|の順番|の順序|の場所|の並び順)?(?:を)?(?:入れ[替換か]え|交換|逆)(?:して|て|る|する)?$/.test(action)) return order('swap', { target });
		const rel = action.match(/^@(?:を|は|が)?@(?:の|より)(?:すぐ|一つ|ひとつ|直)?(上|下|前|後ろ?|次|あと|手前)$/);
		if (rel) return order(/^(?:上|前|手前)$/.test(rel[1]) ? 'before' : 'after', { target });
		const reversed = action.match(/^@の(?:すぐ|直)?(上|下|前|後ろ?|次)に@$/);
		if (reversed) return order(/上|前/.test(reversed[1]) ? 'before' : 'after', { item: target, target: item });
	}
	if (
		ids.length > 1 &&
		/^@(?:(?:→|、|,|>|・|と|から)?@)+(?:の?(?:順番|順|並び|順序)(?:で)?|で)?$/.test(action) &&
		(again || /→|>|順|並[びべ]|[、,].*にして/.test(s))
	) return order('sequence', { ids });
}

function preferenceIntent(raw, previous) {
	const { balanced, plain, words } = preferenceText(raw);
	if (!balanced) return;
	if (!plain.trim()) {
		if (previous?.kind === 'look' && previous.awaiting && words.length === 1) {
			const value = lookNames.get(prefKey(words[0]));
			if (value) return { kind: 'look', verb: 'configure', value };
		}
		return;
	}
	const display = !words.length && displayIntent(prefKey(raw));
	if (display) return display;
	const normalized = prefKey(raw)
		.replace(/[「」『』“”"]/gu, '')
		.replace(/[!。?、,.]+$/gu, '');
	const look = parseLook(normalized, prefKey(plain), previous);
	if (look) return look;
	const scope = normalized.match(/^(?:hataskeyui([csv]?)|ui([csv]))(?:の|で|は|にある|:)?/);
	const otherUi = scope && (scope[1] ?? scope[2]) !== 'c';
	const input = otherUi ? normalized.slice(scope[0].length) : normalized;
	// 句読点を除いても、設定や順番の質問を変更依頼に変えない。
	const question = prefKey(raw).includes('?') || /(?:ですか|かな|なの|か教えて|か確認して|なってる|なっている)$/.test(input) ||
		/(?:って|は|が)(?:今|いま|現在)?(?:有効|無効|オン|オフ|非表示|表示)(?:か|です)?$/.test(input);
	const subject = question ? input.replace(/(?:ですか|かな|なの|か教えて|か確認して|になってる|になっている|か|です)$/, '')
		.replace(/(?:って|は|が)(?:今|いま|現在)?(?=有効|無効|オン|オフ|非表示|表示)/, 'は') : input;
	let placement = parsePlacement(subject, previous);
	if (otherUi && (placement?.kind === 'timelineOption' || placement?.section === 'menu')) return { kind: 'unsupported' };
	if (question && placement?.kind === 'timelineOption') {
		const { kind, section, item, field } = placement;
		return { kind, section, item, field, list: true, verb: 'list' };
	}
	if (question && placement?.kind === 'order') placement = { kind: 'order', section: placement.section, list: true };
	if (placement?.kind !== 'order' || placement.section === 'menu') return placement;
	const target = scope ? ({ c: 'code', s: 'hataskey3', v: 'virtual', '': 'simple' })[scope[1] ?? scope[2]] :
		previous?.kind === 'order' && previous.awaiting ? previous.orderTarget : undefined;
	return target ? { ...placement, orderTarget: target } : placement;
}

// 指定された項目を先頭に移し、残りの順序を保つ。
function arrangeItems(before, d) {
	const { item, target, how } = d;
	if (how === 'reverse') return before.toReversed();
	if (!before.includes(item) || (target && !before.includes(target)) || item === target) return null;
	if (how === 'sequence') {
		if (new Set(d.ids).size !== d.ids.length || d.ids.some((id) => !before.includes(id))) return null;
		return [...d.ids, ...before.filter((id) => !d.ids.includes(id))];
	}
	if (how === 'swap' && target) return before.map((id) => (id === item ? target : id === target ? item : id));
	const next = before.filter((id) => id !== item);
	const index = {
		first: 0,
		last: next.length,
		index: d.position - 1,
		offset: before.indexOf(item) + d.step,
		before: next.indexOf(target),
		after: next.indexOf(target) + 1,
	}[how];
	if (!Number.isInteger(index) || index < 0 || index > next.length) return null;
	next.splice(index, 0, item);
	return next;
}

export { preferenceIntent, isPreference, arrangeItems };
