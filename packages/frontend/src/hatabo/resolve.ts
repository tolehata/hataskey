/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { timelineOrderUi } from '@/utility/hataskey-timeline-order.js';
import { readHubMode } from '@/utility/open-app-settings.js';
import { ask, copy, result } from './core.js';
import { appHelp } from './examples.js';
import { appDiscovery, appIntent, appPreference, canFeed, launch } from './apps.js';
import { mascotIntent } from './mascot-intents.js';
import { driveIntent } from './drive-intents.js';
import { analysisIntent, contentIntent, crossSearchIntent } from './content-intents.js';
import { favoriteFolderIntent } from './favorite-intents.js';
import { feedbackQueryIntent, roadmapIntent } from './feedback-query-intents.js';
import { activityReportIntent } from './activity-report-intents.js';
import { scheduleIntent } from './schedule-intents.js';
import { profileIntent, serviceIntent, studioIntent } from './service-intents.js';
import { hataskIntent, mealJournalIntent, shoppingIntent } from './hatask-intents.js';
import { flowerIntent, flowers } from './flowers.js';
import { preferences, settings } from './settings.js';
import { activityIntent, hatady } from './hatady.js';
import { meals } from './meals.js';
import { agendaIntent, plannerIntent } from './planner-intents.js';
import { planner, plannerExtras } from './planner.js';
import { notes, notifications, posts, users } from './social.js';
import { dateRange } from './ja/bot-filters.js';
import { readInstruction } from './ja/intents.js';
import { settingIntent } from './ja/setting-intents.js';
import { feedIntent } from './ja/feed-intents.js';
import { i18n } from '@/i18n.js';
import type { Intent, Request, Resolution, Resolver } from './types.js';

export function enrichRequest(request: Request, now: Date): Request {
	const { raw, intent: d } = request;
	if (d.declined) return request;
	if (d.kind === 'help') {
		const intent = appDiscovery(raw);
		return intent ? { ...request, intent } : request;
	}
	if (!d.recent && !['blocked', 'noDM', 'note', 'cancelRecent'].includes(d.kind)) {
		const drive = driveIntent(raw);
		if (drive) return { ...request, intent: drive };
	}
	if (d.kind === 'export' && /検索|探し|を含む/.test(raw)) {
		const search = feedbackQueryIntent(raw);
		if (search?.kind === 'issueQuery' && search.query) return { ...request, intent: search };
	}
	if (!d.recent && !['blocked', 'noDM', 'note', 'cancelRecent', 'export', 'contentList'].includes(d.kind)) {
		const roadmap = roadmapIntent(raw);
		if (roadmap) return { ...request, intent: roadmap };
	}
	// 「ローカルを一番上に移動して」の移動先は画面ではなく、一覧内の位置。
	if (d.kind === 'order' && d.how) return request;
	if (d.kind === 'displayOption' || d.kind === 'issueQuery' || d.kind === 'contentList') return request;
	if (!d.recent && !['blocked', 'noDM', 'note', 'cancelRecent', 'export'].includes(d.kind)) {
		const shortcut = crossSearchIntent(raw) ?? studioIntent(raw) ?? profileIntent(raw) ?? analysisIntent(raw) ?? mascotIntent(raw) ?? appDiscovery(raw) ?? shoppingIntent(raw) ?? contentIntent(raw) ?? favoriteFolderIntent(raw) ?? appPreference(raw) ?? appIntent(raw) ?? feedbackQueryIntent(raw) ??
			mealJournalIntent(raw, now) ?? scheduleIntent(raw, now) ?? activityReportIntent(raw, now);
		if (shortcut) return { ...request, intent: shortcut };
	}
	const service = serviceIntent(raw, d, now);
	if (service) return { ...request, intent: service };
	const agenda = agendaIntent(raw, d, now);
	if (agenda) return { ...request, intent: agenda };
	const hatask = hataskIntent(raw, d, now);
	if (hatask) return { ...request, intent: hatask };
	// 「Hataskの花に水を」は予定の省略構文にも当たるため、予定やタスクの明示がなければ花を優先する。
	if (!d.recent && ['unknown', 'event', 'unsupported', 'chooseSearch', 'chat', 'chooseRecord'].includes(d.kind)) {
		const flower = flowerIntent(raw, now);
		if (flower) return { ...request, intent: flower };
	}
	if (!d.recent && ['log', 'unknown', 'chooseRecord', 'chooseSearch'].includes(d.kind)) {
		const activity = activityIntent(raw, now);
		if (activity) return { ...request, intent: activity };
	}
	const detailed = plannerIntent(raw, d, now);
	if (detailed) return { ...request, intent: { ...plannerExtras(readInstruction(raw).plain), ...detailed } };
	if (['issue', 'unknown', 'chooseSearch', 'unsupported'].includes(d.kind) ||
		d.kind === 'posts' && /(?:イシュー|issue|hatafeed)\s*(?:の)?\s*#\d/iu.test(readInstruction(raw).plain)) {
		const feed = feedIntent(raw, d);
		if (feed) return { ...request, intent: feed };
	}
	if (d.kind === 'posts' && d.filters?.scope === 'local' && !d.filters.host && !d.filters.who &&
		!/ノート|投稿|タイムライン|検索|探し|調べ|サーバー|ローカル|ホーム|TL/i.test(raw)) {
		// 「見せて」は投稿検索の汎用構文でもある。明示されたアプリの照会を優先する。
		const lookup = flowerIntent(raw, now) ?? activityIntent(raw, now);
		if (lookup?.verb === 'list') return { ...request, intent: lookup };
	}
	if (['unknown', 'chat', 'launch', 'chooseRecord', 'recap', 'session'].includes(d.kind)) {
		const match = flowerIntent(raw, now) ?? (d.kind === 'session' && (d.parentTitle || d.title || d.match) ? undefined : activityIntent(raw, now));
		if (match) return { raw, intent: match };
	}
	if (d.kind === 'event' || d.kind === 'task') {
		const { plain } = readInstruction(raw);
		const extra = plannerExtras(plain);
		return { ...request, intent: { ...extra, ...d } };
	}
	// 「すりガラス効果をオンにして」は、どのアプリの依頼にも当たらなかったときに、設定の名前として探す。
	// 項目の行き先は新しい設定画面の道筋なので、新しい画面を使っている人だけ（以前の画面では、設定のトップに戻されてしまう）
	if (readHubMode() && !d.recent && (d.kind === 'unknown' || d.kind === 'settings')) {
		const setting = settingIntent(raw);
		if (setting != null && (d.kind === 'unknown' || setting.on != null || setting.value != null)) return { ...request, intent: setting };
	}
	return request;
}

function help(raw: string): Resolution {
	const s = readInstruction(raw).plain.normalize('NFKC').toLowerCase();
	const recipe = i18n.ts._hata._hatask._recipe.title;
	const favorites = i18n.ts.favorites;
	const timelines = i18n.ts._hata._uiC.timelines;
	const canArrange = ['simple', 'hataskey3', 'code', 'virtual'].includes(timelineOrderUi || '');
	const timelineExamples = canArrange ? [[timelines, copy.sampleArrange], [timelines, copy.sampleOrder]] : [];
	const specific = appHelp(s);
	if (specific && !specific.length) return result(copy.notAllowed);
	let rows: string[][] = [];
	if (specific) {
		rows = specific;
	} else if (/ロードマップ|roadmap|絵文字.*(?:申請|リクエスト)|hatafeed|はたふぃーど|ハタフィード|イシュー/.test(s)) {
		if (!canFeed()) return result(copy.notAllowed);
		const emoji = [[copy.emojiLeft, copy.sampleQuota], [copy.emojiChanges, copy.sampleChanges], [copy.emojiRequest, copy.sampleEmoji]];
		const roadmap = [[i18n.ts._hata._hatafeed._lookRoadmap.roadmap, copy.sampleRoadmap], [i18n.ts._hata._hatafeed._lookRoadmap.nextUpdate, copy.sampleNextRelease]];
		rows = /ロードマップ|roadmap/.test(s) ? roadmap : /絵文字/.test(s) ? emoji : [...roadmap, [copy.issue, copy.sampleIssueSort], [copy.countLabel, copy.sampleIssueCount], [copy.create, copy.sampleIssue], ...emoji];
	} else if (/hatady|はたでぃ|ハタディ|学習|勉強|運動|本棚/.test(s)) {
		rows = [[copy.subject, copy.sampleSubjects], [copy.exercise, copy.sampleCompare], [copy.finishedBook, copy.sampleBooks],
			[copy.study, copy.sampleStudy], [copy.book, copy.bookExample], [i18n.ts.reaction, copy.sampleRecordReactions], [i18n.ts.notifications, copy.sampleNoticeRead],
			[i18n.ts.profile, copy.sampleProfile], [i18n.ts._hata._hatady._profileDesign.title, copy.sampleProfileDesign]];
	} else if (/お花|花壇|花図鑑|図鑑|雫|しずく|ガーデン/.test(s)) {
		rows = [[copy.flowers, copy.sampleBloom], [copy.catalog, copy.sampleHints], [copy.festival, copy.sampleFestival], [copy.drops, copy.sampleGarden]];
	} else if (/レシピ|買い物リスト|自炊|料理/.test(s)) {
		rows = [[recipe, copy.sampleRecipe], [copy.shopping, copy.sampleShopping], [copy.meal, copy.sampleCooking]];
	} else if (/お気に入り|お気にいり/.test(s)) {
		rows = [[favorites, copy.sampleFavoriteFolders], [copy.create, copy.sampleNewFolder]];
	} else if (/タイムライン|設定|表示|並び替え/.test(s)) {
		rows = [[i18n.ts._hata._copyVisibility.title, copy.sampleCopyButton], [i18n.ts.postForm, copy.sampleVisibility],
			[i18n.ts.settings, copy.sampleSettings], ...timelineExamples];
	} else if (/hatask(?!ey)|はたすく|ハタスク|予定|カレンダー|タスク|食事|レシピ/.test(s)) {
		rows = [[copy.scheduleSummary, copy.samplePlan], [copy.scheduleGaps, copy.sampleFree], [copy.scheduleClashes, copy.sampleClash],
			[copy.task, copy.sampleOverdue], [copy.sharedEvent, copy.sampleRsvp], [copy.event, copy.sampleCalendar], [copy.meal, copy.sampleMeal], [i18n.ts._hata._hatask._journal.mealTemplates, copy.sampleMealTemplates], [recipe, copy.sampleRecipe], [copy.shopping, copy.sampleShopping], [copy.flowers, copy.sampleBloom]];
	}
	const scoped = rows.length > 0;
	if (!scoped) rows = [
		['Hatask', copy.sampleTask, copy.sampleFree],
		[copy.flowers, copy.sampleBloom, copy.sampleHints],
		[recipe, copy.sampleRecipe, copy.sampleCooking],
		['Hatady', copy.sampleStudy, copy.sampleSubjects],
		...(canFeed() ? [['HataFeed', copy.sampleIssue, copy.sampleIssueSort], [copy.emojiRequest, copy.sampleQuota, copy.sampleEmoji]] : []),
		['Hataskey', copy.sampleSearch, copy.sampleNote],
		['HataSideStudio', copy.sampleLayouts, copy.sampleFindButton],
		[copy.crossSearch, copy.sampleAcross, copy.sampleChannelSearch],
		[favorites, copy.sampleFavoriteFolders, copy.sampleNewFolder],
		[i18n.ts.settings, copy.sampleSettings, canArrange ? copy.sampleArrange : copy.sampleCopyButton],
		[copy.exampleApp, copy.sampleQr, copy.sampleApp],
		[copy.exampleChat, copy.sampleChat, copy.sampleSmallTalk],
	];
	return result(copy.help, {
		table: { columns: scoped ? [copy.field, copy.exampleOne] : [copy.field, copy.exampleOne, copy.exampleTwo], rows },
		exampleRequests: true, suggestions: rows.flatMap(row => row.slice(1)),
	});
}

function record(d: Intent, now: Date) {
	const range = dateRange(d.input || '', now);
	return ask(copy.whichRecord, undefined, [
		[copy.event, 'event'], [copy.task, 'task'], [copy.meal, 'meal'], [copy.mood, 'mood'], [copy.study, 'log'], [copy.book, 'book'], [copy.collection, 'media'],
	].map(([label, kind]) => ({ label, patch: { ...range, kind, list: true, verb: 'list' } })));
}

export const resolveRequest: Resolver = async (d, ctx) => {
	if (d.kind === 'blocked') return result(copy.restricted);
	if (d.kind === 'noDM') return result(copy.noDM);
	if (d.recent || d.kind === 'cancelRecent') {
		const choices = ctx.recent ?? [];
		if (choices.length > 1 && d.reference !== 'selectedUndo') {
			const options = choices.filter(r => r.effect.undo && r.effect.id).map(r => ({
				label: [r.intent.date, r.intent.time, r.intent.title || r.intent.match || r.effect.answer.text].filter(Boolean).join(' · '),
				patch: { targetId: r.effect.id, reference: 'selectedUndo' },
			}));
			return options.length ? ask(copy.chooseTarget, undefined, options) : result(copy.noUndo);
		}
		const item = choices.find(r => !d.targetId || d.targetId === r.effect.id);
		if (!item?.effect.undo || d.recent === 'event' && item.intent.kind !== 'event') return result(copy.noUndo);
		return await item.effect.undo();
	}
	if (d.invalid || d.from && d.to && d.from > d.to) return result(copy.invalid);
	switch (d.kind) {
		case 'help': return help(d.topic || ctx.raw);
		case 'tooMany': return result(copy.tooMany);
		case 'unsupported': return d.declined ? result(copy.skipped) : d.app === 'drive' ? result(copy.driveLimited) : result(copy.unsupported, { suggestions: [copy.sampleHelp] });
		case 'chooseRecord': return record(d, ctx.now);
		case 'chooseSearch':
			return ask(copy.whichSearch, undefined, [
				{ label: i18n.ts.notes, patch: { kind: 'posts', filters: { query: d.query } } },
				{ label: i18n.ts.users, patch: { kind: 'users' } },
				{ label: i18n.ts.settings, patch: { kind: 'settings' } },
				{ label: i18n.ts.customEmojis, patch: { kind: 'findEmoji' } },
			]);
		case 'taskNames': return ask(i18n.tsx._hata._hatabo.taskNames({ count: String(d.count) }), 'input', undefined, 'textarea');
		case 'template': return (await import('./planner-templates.js')).templates(d, ctx);
		case 'schedule': case 'folder': case 'subtask': case 'task': case 'event': return planner(d, ctx);
		case 'flower': return flowers(d, ctx);
		case 'gardens': case 'ranking': case 'sharedEvent': return (await import('./hatask.js')).hatask(d, ctx);
		case 'recipe': case 'cooking': return (await import('./recipes.js')).recipes(d, ctx);
		case 'meal': return meals(d, ctx);
		case 'mood': case 'launch': case 'recap': return launch(d, ctx);
		case 'users': return users(d, ctx);
		case 'posts': return posts(d, ctx);
		case 'notifications': return notifications(d, ctx);
		case 'hatadyComment': return (await import('./hatady-comments.js')).hatadyComments(d, ctx);
		case 'appNotification': return (await import('./service-notices.js')).appNotifications(d, ctx);
		case 'sideStudio': return (await import('./side-studio.js')).studio(d, ctx);
		case 'hatadyProfile': return (await import('./hatady-profile.js')).hatadyProfile(d, ctx);
		case 'analysis': return (await import('./analysis.js')).analysis(d, ctx);
		case 'mascot': return (await import('./mascot.js')).mascot(d, ctx);
		case 'driveUsage': return (await import('./drive.js')).driveUsage(d, ctx);
		case 'contentList':
			if (d.app === 'roadmap') {
				if (!canFeed()) return result(copy.notAllowed);
				return (await import('./feed.js')).feed(d, ctx);
			}
			if (d.app === 'across') return (await import('./cross-search.js')).crossSearch(d, ctx);
			return (await import('./content-list.js')).contentList(d, ctx);
		case 'favoriteFolder': return (await import('./favorite-folders.js')).favoriteFolders(d, ctx);
		case 'activityReport': return (await import('./activity-report.js')).activityReport(d, ctx);
		case 'hatadyStats': case 'hatadySearch': case 'hatadyFollow': case 'issueStats': return (await import('./insights.js')).insights(d, ctx);
		case 'note': return notes(d, ctx);
		case 'appPins': return (await import('./app-pins.js')).appPins(d, ctx);
		case 'settings': return settings(d, ctx);
		case 'setting': return (await import('./setting-defs.js')).resolveSetting(d, ctx);
		case 'displayOption': case 'look': case 'order': case 'timelineOption': return preferences(d, ctx);
		case 'book': case 'session': case 'log': case 'media': case 'memo': case 'bookmark': case 'subject': case 'goal': case 'study':
			return hatady(d, ctx);
		case 'issueQuery': case 'issue': case 'project': case 'feedback': case 'request':
			if (!canFeed()) return result(copy.notAllowed);
			return (await import('./feed.js')).feed(d, ctx);
		case 'add': case 'findEmoji': return (await import('./emoji.js')).emojis(d, ctx);
		case 'export': {
			const { transfer, transferIntent } = await import('./transfers.js');
			return transfer(transferIntent(ctx.raw, d), ctx);
		}
		default: return result(copy.unknown, { exampleRequests: true, suggestions: [copy.sampleHelp, copy.sampleTask, copy.sampleChat] });
	}
};
