/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { HATAGOES_CATALOG } from '@/utility/hatagoes-catalog.js';
import { launchExample, visible } from './apps.js';
import { copy } from './core.js';

export type ExampleTile = { icon: string; label: string; example: string; tags?: string };
const names = i18n.ts;
const mascot = names._hata._mascotSettings;
const canAnalyze = () => $i?.policies.canUseHatalyze || $i?.isModerator || $i?.isAdmin;

const collections: ExampleTile[] = [
	{ icon: 'device-tv', label: names.channel, example: copy.sampleChannel },
	{ icon: 'antenna', label: names.antennas, example: copy.sampleAntenna },
	{ icon: 'list', label: names.lists, example: copy.sampleList, tags: 'ユーザーリスト' },
	{ icon: 'paperclip', label: names.clips, example: copy.sampleClip },
	{ icon: 'file-text', label: names.pages, example: copy.samplePage },
	{ icon: 'player-play', label: 'Play', example: copy.samplePlay, tags: 'プレイ' },
	{ icon: 'photo', label: names.gallery, example: copy.sampleGallery },
];

export function appExamples(): ExampleTile[] {
	return [
		{ icon: 'search', label: copy.crossSearch, example: copy.sampleAcross, tags: 'HataGoes はたごーず はたごず 横断検索' },
		{ icon: 'database', label: names.drive, example: copy.sampleDriveUsage, tags: '空き容量 使用量' },
		...(canAnalyze() ? [
			{ icon: 'chart-arrows', label: 'HATAlyze', example: copy.sampleAnalysis, tags: 'はたらいず 感情分析 比較' },
		] : []),
		{ icon: 'bell-check', label: names.notifications, example: copy.sampleNoticeRead, tags: 'はたでぃ お知らせ' },
		{ icon: 'shopping-cart', label: copy.shopping, example: copy.sampleShopping, tags: 'Hatask はたすく 料理 レシピ 分量 材料 食材' },
		{ icon: 'user-edit', label: names._hata._hatady._profileDesign.title, example: copy.sampleProfileDesign, tags: 'はたでぃ カラー 配色 デザイン 余白' },
		{ icon: 'layout-sidebar', label: 'HataSideStudio', example: copy.sampleFindButton, tags: '左メニュー サイドメニュー レイアウト プロファイル はたさいどすたじお' },
		...collections,
		...($i?.policies.canUseMascot ? [
			{ icon: 'paw', label: mascot.settingsTitle, example: copy.sampleMascot, tags: 'はたマス ハタキュ' },
			{ icon: 'device-mobile', label: mascot.floatingMobile, example: copy.sampleMascotMobile, tags: 'はたマス ハタキュ' },
		] : []),
	];
}

export function appHelp(s: string): string[][] | undefined {
	if (/hatalyze|感情分析|ハタライズ|はたらいず/.test(s)) return canAnalyze() ? [
		[names._hata._emotionAnalysis.history, copy.sampleAnalysisHistory], [names._hata._emotionAnalysis.comparePrevious, copy.sampleAnalysis],
	] : [];
	if (/hatasidestudio|ハタサイドスタジオ/.test(s)) return [
		[names._hata._hataSideStudio._main.savedProfiles, copy.sampleLayouts], [names._hata._hataSideStudio._main.location, copy.sampleFindButton],
	];
	if (/ドライブ|どらいぶ|ファイル管理/.test(s)) return [
		[names.drive, copy.sampleDriveUsage],
	];
	if (/マスコット|はたマス|ハタキュ/.test(s)) return $i?.policies.canUseMascot ? [
		[mascot.settingsTitle, copy.sampleMascot], [mascot.floatingMobile, copy.sampleMascotMobile], [mascot.notificationDuration, copy.sampleMascotTime],
	] : [];
	if (/hatagoes|はたごーず|ハタゴーズ|横断検索|アプリを横断/.test(s)) return [
		[copy.crossSearch, copy.sampleAcross], [copy.foundApps, copy.sampleFindApp],
	];
	if (/チャンネル/.test(s)) return [[names.channel, copy.sampleChannel], [names.search, copy.sampleChannelSearch]];
	if (/アンテナ|ユーザーリスト|リスト|クリップ|ページ|ギャラリー|play|プレイ/.test(s) && !/タスク|買い物|レシピ|イシュー|hatady|hatafeed/.test(s)) {
		return collections.filter(t => t.example !== copy.sampleChannel).map(t => [t.label, t.example]);
	}
	return;
}

function normalize(text: string): string {
	return text.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 96));
}

export function filterExamples(tiles: ExampleTile[], search: string): ExampleTile[] {
	const terms = normalize(search).split(/\s+/).filter(Boolean);
	if (!terms.length) return tiles;
	const matches = (text: string) => {
		const content = normalize(text);
		return terms.every(term => content.includes(term));
	};
	const results = tiles.filter(tile => matches([tile.label, tile.example, tile.tags].join(' ')));
	const existing = new Set(tiles.map(tile => tile.example));
	// 通常の一覧には操作例だけを置き、検索中に限りアプリ名から起動例も探せるようにする。
	for (const entry of HATAGOES_CATALOG) {
		if (!visible(entry) || entry.id === 'hatask.mascot' && !$i?.policies.canUseMascot ||
			entry.id === 'hatask.emotion-analysis' && !canAnalyze()) continue;
		const example = launchExample(entry);
		if (existing.has(example) || !matches(example + ' ' + entry.app)) continue;
		results.push({ icon: entry.icon.replace(/^ti ti-/, ''), label: copy.exampleApp, example });
		existing.add(example);
	}
	return results;
}
