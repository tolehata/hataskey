/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Intent, Link, Resolver } from './types.js';
import { copy, normalized, result } from './core.js';
import { menuAliases, settingsAliases } from './ja/app-names.js';
import { readInstruction } from './ja/intents.js';
import { featureLink, visible, canFeed } from '@/utility/hata-feature-link.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { HATAGOES_CATALOG } from '@/utility/hatagoes-catalog.js';
import type { HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';
import { listing } from './records.js';

const aliases: Record<string, string> = {
	event: 'hatask.cal', task: 'hatask.todo', meal: 'hatask.meal', mood: 'hatask.mood', flower: 'hatask.garden', recap: 'hatask.recap',
	issue: 'hatafeed.issues', emoji: 'hatafeed.emoji', feedback: 'hatafeed.home',
	study: 'hatady.home', log: 'hatady.records', book: 'hatady.collection', session: 'hatady.records', media: 'hatady.collection',
	memo: 'hatady.collection', bookmark: 'hatady.collection', subject: 'hatady.profile', goal: 'hatady.home',
};
// Hatask App と Hataskey App に実在する画面。旧ランチャーの非表示設定はピン留め候補だけに適用する。
const catalog = i18n.ts._hata._hatask._akatsukiApps;
type Guide = readonly [string, string, RegExp];
const appGuides: Record<string, Guide[]> = {
	'hatask.apps': [
		['hatask.cal', catalog.appCalDescription, /予定|スケジュール|出欠|カレンダー|イベント/],
		['hatask.todo', catalog.appTodoDescription, /タスク|締め?切|期限|やること|やる事|todo/],
		['hatask.mood', catalog.appMoodDescription, /気分|気持ち|きもち|メンタル/],
		['hatask.meal', catalog.appMealDescription, /食事|ごはん|ご飯|食べた|朝食|昼食|夕食/],
		['hatask.recipe', catalog.appRecipeDescription, /料理|レシピ|作り方|献立|調理/],
		['hatask.garden', catalog.appGardenDescription, /花|はなを育|しずく|雫|ガーデン/],
		['hatask.ranking', catalog.appRankingDescription, /順位|ランキング|何位/],
		['hatask.omikuji', catalog.appOmikujiDescription, /おみくじ|御神籤|占い|運勢/],
		['hatask.appearance', catalog.appAppearanceDescription, /テーマ|外観|見た目|ダークモード/],
	],
	'hatask.tools': [
		['hatafeed.home', catalog.appFeedDescription, /イシュー|不具合|バグ|要望|改善案|絵文字申請|絵文字を申請|フィードバック|ベータ|hatafeed/],
		['hatady.home', catalog.appHatadyDescription, /本棚|読書|映画|作品|読んだ本|本を読|勉強|学習|運動|ゲーム[のを]?記録|プレイ(?:時間|記録)|hatady/],
		['hatask.emotion-analysis', catalog.appAnalyzeDescription, /感情|言葉の特徴|hatalyze/],
		['hatask.side-studio', catalog.appStudioDescription, /サイド(?:バー|メニュー)|左(?:側)?(?:の)?メニュー|ウィジェット|hatasidestudio/],
		['hatask.earthquake', catalog.appEarthquakeDescription, /地震|震度|津波/],
		['hatask.mascot', catalog.appMascotDescription, /マスコット|ハタキュ/],
		['hatask.games', catalog.appGamesDescription, /遊べる|遊びたい|ゲーム(?![のを]?(?:記録|プレイ(?:時間|記録)))|リバーシ/],
		['hatask.whats-new', catalog.appWhatsNewDescription, /更新情報|新着情報|新機能|リリース|変更点/],
		['hatask.settings', catalog.appHataskeySettingsDescription, /独自設定|hataskey(?:の)?設定|はたすきー(?:の)?設定/],
	],
};
const directories: Record<string, string[]> = {
	'hatady.home': ['hatady.records', 'hatady.collection', 'hatady.profile', 'hatady.settings', 'hatady.moderation'],
	'hatafeed.home': ['hatafeed.issues', 'hatafeed.roadmap', 'hatafeed.emoji', 'hatafeed.beta', 'hatafeed.display-settings'],
	'hatask.games': ['hatask.reversi', 'hatask.bubble-game', 'hatask.hatakyu-tower', 'hatask.clicker'],
};
const matchers: [RegExp, string][] = [
	[/^(?:hataskey|はたすきー)(?:独自の?|の)?(?:app|アプリ)(?:一覧)?$/, 'hatask.tools'],
	[/^(?:hatask|はたすく)(?:の)?(?:app|アプリ)(?:一覧)?$/, 'hatask.apps'],
	[/^(?:hataskey|はたすきー)(?:の)?(?:独自)?設定$/, 'hatask.settings'],
	[/^(?:hatask|はたすく)(?:の)?(?:見た目|外観|設定|表示設定|テーマ設定)$/, 'hatask.appearance'],
	[/^(?:hatady|はたでぃ)(?:の)?(?:設定|表示設定)$/, 'hatady.settings'],
	[/^(?:hatafeed|はたふぃーど)(?:の)?(?:設定|表示設定)$/, 'hatafeed.display-settings'],
	[/^(?:hatady|はたでぃ)(?:の)?(?:記録|活動|記録一覧)$/, 'hatady.records'],
	[/^(?:hatady|はたでぃ)(?:の)?(?:プロフィール|自分|じぶん|マイページ)$/, 'hatady.profile'],
	[/^(?:(?:hatady|はたでぃ)の?)?(?:コレクション|本棚)$/, 'hatady.collection'],
	[/^(?:hatask|はたすく|きょう|今日のホーム)$/, 'hatask.today'], [/^(?:hatady|はたでぃ)$/, 'hatady.home'],
	[/^(?:hatafeed|はたふぃーど)$/, 'hatafeed.home'], [/^(?:ハタゴーズ|hatagoes|アプリ一覧)$/, 'all'],
	[/^(?:カレンダー|予定表|スケジュール|予定)$/, 'hatask.cal'], [/^(?:todo|やること|タスク)(?:一覧|リスト)?$/, 'hatask.todo'],
	[/^(?:気分|気持ち)(?:の記録)?$/, 'hatask.mood'], [/^(?:ご飯|ごはん|食事)(?:の記録)?$/, 'hatask.meal'],
	[/^(?:お花|花|ガーデン|お?花図鑑|お花のお世話)$/, 'hatask.garden'], [/^(?:レシピ|献立)$/, 'hatask.recipe'],
	[/^(?:支援(?:のご案内|情報)?|サポート|寄付)$/, 'hatask.support'], [/^(?:地震|地震情報|地震・津波情報)$/, 'hatask.earthquake'],
	[/^(?:マスコット|はたマス)$/, 'hatask.mascot'], [/^(?:リバーシ|オセロ)$/, 'hatask.reversi'],
	[/^(?:つみつみハタキュ|ハタキュタワー)$/, 'hatask.hatakyu-tower'],
	[/^(?:ゲーム|ゲーム一覧)$/, 'hatask.games'], [/^(?:バブルゲーム|bubblegame)$/, 'hatask.bubble-game'],
	[/^(?:クリッカー|clicker)$/, 'hatask.clicker'], [/^(?:サイドスタジオ|サイドメニューの編集|hatasidestudio)$/, 'hatask.side-studio'],
	[/^ランキング$/, 'hatask.ranking'], [/^(?:おみくじ|御神籤|占い|(?:今日の)?運勢)$/, 'hatask.omikuji'], [/^(?:hatalyze|感情分析)$/, 'hatask.emotion-analysis'],
	[/^(?:ギャラリー|gallery)$/, 'hatask.gallery'], [/^ロードマップ$/, 'hatafeed.roadmap'], [/^(?:ベータ|β版|ベータ版)$/, 'hatafeed.beta'],
	[/^(?:イシュー|issue)(?:一覧)?$/, 'hatafeed.issues'], [/^(?:カスタム)?絵文字(?:の申請|申請)?$/, 'hatafeed.emoji'],
	[/^(?:(?:自分|わたし|私|僕|ぼく|マイ)(?:の)?)?(?:(?:プロフィール|プロフ|アカウント|id)(?:の|を|が)?(?:共有|シェア|紹介|交換)?(?:する)?(?:用|用の|ための|ために)?(?:の)?)?(?:qr(?:コード|code)?|二次元(?:バー)?コード|2次元(?:バー)?コード)$/, 'hatask.qr'], [/^(?:スクラッチパッド|scratchpad)$/, 'hatask.scratchpad'],
	[/^(?:apiコンソール|apiconsole)$/, 'hatask.api-console'], [/^(?:ページ|pages)$/, 'hatask.pages'], [/^play$/, 'hatask.play'],
	[/^(?:みんなの花壇|皆の花壇|花壇|花まつり|季節の雫|お花の図鑑|ガーデニング|おはな)$/, 'hatask.garden'],
	[/^(?:やることリスト|タスク管理|タスク表|やる事|やることメモ)$/, 'hatask.todo'],
	[/^(?:天災|津波情報|防災|地震速報|地震と津波の情報)$/, 'hatask.earthquake'],
	[/^(?:気分の記録|きもち|気持ちの記録|きもちの記録|感情の記録)$/, 'hatask.mood'],
	[/^(?:ごはんのきろく|食事記録|ご飯のきろく|食べたもの|食事履歴|ごはん記録)$/, 'hatask.meal'],
	[/^(?:料理|お料理|献立表|レシピ帳|レシピ一覧)$/, 'hatask.recipe'],
	[/^(?:学習記録|勉強記録|運動記録|記録の一覧|活動記録|視聴記録|プレイ記録)$/, 'hatady.records'],
	[/^(?:絵文字の申請画面|絵文字申請フォーム|絵文字の管理ポータル)$/, 'hatafeed.emoji'],
	[/^(?:フィードバック|不具合報告|要望|イシュー管理)$/, 'hatafeed.issues'],
	[/^(?:サイドバーの編集|サイドメニュー編集|サイドバー編集|サイドメニューの設定)$/, 'hatask.side-studio'],
	[/^(?:新着情報|新しいところ|更新情報|新機能|whatsnew|what'snew)$/, 'hatask.whats-new'],
];

export function screenId(input: string) {
	const name = normalized(input).replace(/[\s!。]/gu, '');
	const direct = (s: string) => Object.hasOwn(aliases, s) ? aliases[s] : HATAGOES_CATALOG.find(t => t.id === s)?.id ?? matchers.find(([pattern]) => pattern.test(s))?.[1] ??
		HATAGOES_CATALOG.find(t => normalized(t.label).replace(/\s+/gu, '') === s)?.id;
	return direct(name) ?? direct(name.replace(/^(?:hataskey|はたすきー|hatask|はたすく|hatafeed)(?:app|アプリ)?(?:で|の|から|に)?/, ''));
}

export function appPreference(raw: string): Intent | undefined {
	const { plain, balanced, words } = readInstruction(raw);
	const s = normalized(plain).replace(/[\s。!]/gu, '');
	if (!balanced || words.length > 1 || /やめ|ないで|しない|ではなく|以外|サイド|タイムライン|左メニュー|ノート|投稿|一括|全部|全て|すべて/.test(s)) return;
	if (/^(?:(?:hatabo|ハタボ|チャットボット)の?)?(?:動作)?モード(?:を|は|の変更|変更|って|$|[?？])/.test(s) || /^(?:(?:hatabo|ハタボ|チャットボット)を)?(?:承認|自動)モード(?:に|へ)/.test(s)) {
		const mode = /承認/.test(s) ? 'approval' : /自動/.test(s) ? 'auto' : undefined;
		if (mode && /変更|にして|切り替|にする|使って|設定して/.test(s) && !/[?？]|やり方|方法/.test(s)) return { kind: 'botMode', mode };
		return { kind: 'botMode', list: true };
	}
	if (!/hatagoes|hatask(?!ey)|はたすく|ハタゴーズ|アプリのピン/.test(s) || !/ピン(?:留め|止め)?|固定|タブ.+(?:番目|移動|追加|外し)/.test(s)) return;
	const section = /アプリの?ピン|appの?ピン|アプリ一覧の/.test(s) ? 'appPins' : /hatagoes|ハタゴーズ/.test(s) ? 'pins' :
		/スマホ|スマートフォン|モバイル|携帯/.test(s) ? 'hataskPins' : /パソコン|デスクトップ|pc/.test(s) ? 'hataskPinsDesktop' : undefined;
	if (/見せ|みせ|一覧を|何が|確認|教えて|表示|[?？]|ピン留め一覧/.test(s)) return { kind: 'appPins', list: true, section };
	const position = s.match(/([0-9]+)番目/)?.[1];
	const query = words[0] ?? s.replace(/(?:アプリ|app)の?ピン(?:留め|止め)?(?:に|へ|から)/g, '').replace(/(?:hatagoes|hatask|はたすく|ハタゴーズ|スマホ|スマートフォン|モバイル|携帯|パソコン|デスクトップ|pc|アプリ一覧|アプリ|タブ)(?:の|から|で|に|へ)?/g, '')
		.replace(/(?:の|を|に|から)?(?:ピン|固定|[0-9]+番目|外して|追加して).*$/, '').replace(/[をのに]$/, '');
	const on = !/外して|解除|取り消|取消|削除|消して/.test(s);
	return { kind: 'appPins', section, query, position: position ? Number(position) : undefined, on };
}

const openRequest = /(?:を|に|へ)?(?:開いて|起動して|開く|起動|立ち上げて|呼び出して|開きたい|ひらいて|使いたい|移動して|行きたい|行って|飛んで|連れていって|立ち上げたい|開けて)(?:もらえる|もらえますか|いただけますか|くれる|くれますか|ください|下さい|(?:ほしい|欲しい)(?:です)?|くれ|お願い|ね|よ|ですか|です)?[?？]*$/;

function nameKey(raw: string) {
	return normalized(raw).replace(/[\s!?？。！・]/gu, '').replace(/^(?:ちょっと|じゃあ|お願い|それなら|まずは|えっと|ねえ)[、,]?/, '');
}

function profileQr(raw: string) {
	const s = nameKey(raw).replace(/(?:を|が|に)?(?:みせて|見せて|出して|教えて|表示して|見たい|ほしい|欲しい|もらえる|ちょうだい|出せる|表示|発行して|生成して|作って|くれる|ください|使いたい)(?:ください|ほしい|くれる|もらえる|ね|よ)?$/, '');
	return screenId(s) === 'hatask.qr';
}

export function appDiscovery(raw: string): Intent | undefined {
	const { plain, words, balanced } = readInstruction(raw);
	if (!balanced || words.length || !/アプリ/.test(plain)) return;
	const s = nameKey(plain);
	if (/ないで|しない|やめ|以外|禁止|開かず|せず|じゃなく|ではなく|メッセージ|dm|チャット|グローバル|トレンド|投稿|ノート|タイムライン|外部|[/:\\@]/.test(s)) return;
	const open = openRequest.test(s);
	const target = open ? s.replace(openRequest, '') : s.replace(/(?:を|が|って|は)?(?:どれ|どこ|ある|ありますか|教えて|探して|見せて|検索して|知りたい|おすすめ|紹介して)(?:ください|かな|ですか)?$/, '');
	if (!target.endsWith('アプリ') || !open && s === target) return;
	const query = target.slice(0, -3);
	if (!query || !/(?:できる|する|れる|遊べる|遊びたい|探せる|分かる|わかる|分かりやすい|見たい|に向いた|に使える|ための|用の|したい|に合う|に便利な)$/.test(query)) return;
	return { kind: 'launch', action: 'discover', query, on: open };
}

// アプリの説明と遷移先を同じ順で保持し、使えない候補は名前も説明も返さない。
async function guide(d: Intent, directory?: Link) {
	const sources = d.app ? appGuides[d.app] : Object.values(appGuides).flat();
	const rows: string[][] = [];
	const links: Link[] = [];
	for (const [id, description, pattern] of sources) {
		if (d.query && !pattern.test(d.query)) continue;
		const link = await appLink(id);
		if (!link) continue;
		rows.push([link.label, description]);
		links.push(link);
	}
	if (!links.length) return result(copy.noMatch, { links: directory ? [directory] : [] });
	if (d.on && links.length === 1) return result(links[0].label + ' · ' + copy.openInApp, { links, autoOpen: true });
	if (directory) links.push(directory);
	return result(directory?.label ?? copy.foundApps, {
		table: { columns: [copy.name, i18n.ts.description], rows }, linkedRows: true, links,
	});
}

// 「依頼の例」の起動文は各言語のカタログと同じ表示名で完全一致させる。権限は起動候補を作る時点で再確認する。
export function launchExample(screen: HatagoesCatalogEntry): string {
	return screen.id === 'hatask.cal' ? copy.sampleApp : i18n.tsx._hata._hatask._akatsukiApps.openApp({ app: screen.label });
}

const launchByExample = new Map(HATAGOES_CATALOG.map(entry => [launchExample(entry), entry.id]));

export function appIntent(raw: string): Intent | undefined {
	const appId = launchByExample.get(raw.trim());
	if (appId) return { kind: 'launch', app: appId, action: 'open' };
	const { plain, balanced, words } = readInstruction(raw);
	if (!balanced || words.length > 1 || /やめ|しない|開かない|ないで|たら|方法|やり方|場合|(?:では|じゃ)なく|禁止|せず|キャンセル|ストップ/.test(plain)) return;
	const phrase = nameKey(plain);
	if (!words.length && profileQr(raw)) return { kind: 'launch', app: 'hatask.qr', action: 'qr' };
	if (openRequest.test(phrase) && !/投稿|ノート|削除|を作成|を追加|を送信|を編集|設定して/.test(phrase)) {
		const prefix = phrase.replace(openRequest, '').replace(/^(?:アプリ|機能)[:：]/, '');
		if (words.length && !/^(?:という|の)?(?:アプリ|機能|画面)?$/.test(prefix)) return;
		const name = nameKey(words[0] || prefix);
		const query = name.replace(/(?:という|の)?(?:アプリ|機能|ページ|画面|ツール)$/, '') || name;
		if (query && query.length <= 64 && !/^(?:https?:|[./])|[/\\@]|(?:^|[^a-z])dm(?:$|[^a-z])|チャット|メッセージ|管理者|ノート|投稿|外部|タイムライン|グローバル|トレンド/.test(query)) {
			const app = screenId(words[0] || prefix) ?? screenId(query);
			return { kind: 'launch', app, query, action: 'open' };
		}
	}
	if (words.length || /しない|ないで|やめ|投稿|ノート|作成|削除|追加|設定して|調べて|したら/.test(plain)) return;
	const s = normalized(plain).replace(/[\s!。]/gu, '');
	const catalog = /(?:app|アプリ|ゲーム|hatady|hatafeed|hatagoes)(?:一覧|の一覧|の中身|には何がある|に何がある|で何ができる|に何があるの|って何|でできること)(?:の|ですか)?[?？]?$/.test(s);
	const open = /(?:を|に|へ)?(?:開いて|起動して|起動|呼び出して|開きたい|ひらいて|使いたい|移動して|開く|に行きたい|に行って)(?:ください|ほしい|ね|よ)?$/;
	const name = s.replace(open, '').replace(/(?:を|が)?(?:見せて|表示して|ほしい|で分析して|を変更して|を変更)$/, '')
		.replace(/(?:の一覧|の中身|には何がある|に何がある|で何ができる|に何があるの|って何|でできること)(?:の|ですか)?[?？]?$/, '');
	const app = screenId(name);
	if (!app || name.length > 48) return;
	if (!(open.test(s) || catalog || /^hatask(?:ey)?(?:app|アプリ)?$|^hatady$|^hatafeed$|^hatagoes$|^はたすきー独自のアプリ一覧$/.test(s) ||
		['hatask.qr', 'hatask.whats-new', 'hatask.appearance', 'hatask.emotion-analysis', 'hatask.tools', 'hatask.apps', 'all'].includes(app))) return;
	return { kind: 'launch', app, list: catalog };
}

export async function appLink(app: string): Promise<Link | undefined> {
	if (app === 'drive') return { label: i18n.ts.drive, path: '/my/drive' };
	if (app === 'search') return { label: i18n.ts.search, path: '/search' };
	if (app === 'all') return { label: 'HataGoes', path: '/hatagoes' };
	const id = aliases[app] ?? app;
	const screen: HatagoesCatalogEntry | undefined = HATAGOES_CATALOG.find(t => t.id === id);
	if (!screen) return;
	const account = $i?.id;
	const available = () => !!account && account === $i?.id && !!visible(screen);
	const link = await featureLink(screen);
	return link && available() ? { ...link, available } : undefined;
}

export { visible, canFeed };

// 文字列を URL として扱わず、実際のカタログと表示可能なサイドメニューから探す。
async function findScreen(query: string) {
	const { navbarItemDef } = await import('@/navbar.js');
	const exact: Link[] = [];
	const candidates = new Map<string, Link>();
	const include = (link: Link, names: string[]) => {
		const labels = [link.label, ...names].map(nameKey);
		if (labels.includes(query)) exact.push(link);
		else if (query.length >= 2 && labels.some(t => t.includes(query))) candidates.set(link.path ?? link.label, link);
	};
	for (const [key, names] of Object.entries(menuAliases)) {
		const entry = navbarItemDef[key as keyof typeof navbarItemDef];
		if (entry && (!('show' in entry) || entry.show !== false) && 'to' in entry && typeof entry.to === 'string') {
			include({ label: entry.title, path: entry.to }, names);
		}
	}
	include({ label: i18n.ts.settings, path: '/settings' }, settingsAliases);
	for (const entry of HATAGOES_CATALOG) {
		if (!visible(entry) || ![entry.label, entry.id].some(name => nameKey(name).includes(query))) continue;
		const link = await appLink(entry.id);
		if (link) include(link, [entry.id]);
	}
	return exact.length ? exact : [...candidates.values()].slice(0, 8);
}

export const launch: Resolver = async (d, ctx) => {
	if (d.action === 'discover') return await guide(d);
	if (d.action === 'open' && d.query && !d.app) {
		ctx.phase(copy.searching, true);
		const links = await findScreen(d.query);
		if (links.length === 1) return result(links[0].label + ' · ' + copy.openInApp, { links, autoOpen: true });
		if (links.length) return result(copy.chooseTarget, { links });
		if (/設定/.test(d.query)) return (await import('./settings.js')).settings({ kind: 'settings', query: d.query.replace(/の?設定$/, '') }, ctx);
		return result(copy.noMatch, { links: [{ label: 'HataGoes', path: '/hatagoes?view=search' }] });
	}
	const app = d.app ?? d.kind;
	const link = await appLink(app);
	if (!link) return result(copy.unavailable);
	const links = [link];
	if (d.action === 'qr' && app === 'hatask.qr') return result(i18n.ts._hata._hatask._cardMaker.profileQrCode, { profileQr: true, links });
	if (d.action === 'open') return result(link.label + ' · ' + copy.openInApp, { links, autoOpen: true });
	if (app === 'all') {
		for (const name of ['hatask.apps', 'hatask.tools', 'hatady.home', 'hatafeed.home']) {
			const extra = await appLink(name);
			if (extra) links.push(extra);
		}
	}
	if (Object.hasOwn(appGuides, app)) return await guide(d, link);
	const directory = directories[app];
	if (directory && (d.list || app === 'hatask.games')) {
		for (const name of directory) {
			const extra = await appLink(name);
			if (extra) links.push(extra);
		}
		return listing(link.label, ['#', copy.name], links.slice(1).map((t, i) => [i + 1, t.label]), links);
	}
	return result(app === 'mood' ? copy.moodPage : copy.openInApp, { links });
};
