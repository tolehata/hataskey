/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { requestId } from '@/utility/hata-request-id.js';
import { claimHataskFlowerSeed, getHataskFlowerState, harvestHataskFlower, pourHataskFlower, renameHataskFlower } from '@/utility/hatask-flower-v2.js';
import type { HataskFlowerState } from '@/utility/hatask-flower-v2.js';
import { getHataskFlowerImageSource } from '@/utility/hatask-flower-image.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { localizeFloraName, localizeHanakotoba } from '@/utility/hatask-flora.js';
import { yes } from './library.js';
import { dateRange } from './ja/bot-filters.js';
import { flowerWords } from './ja/flower-words.js';
import { readInstruction } from './ja/intents.js';
import { ask, contains, copy, day, detail, inRange, mutation, named, result } from './core.js';
import { invalidated, listing, report } from './records.js';
import type { Intent, Resolver } from './types.js';

const links = [{ label: 'Hatask · ' + copy.flowers, path: '/hatask?tab=garden' }];
const seasons = { spring: copy.spring, summer: copy.summer, autumn: copy.autumn, winter: copy.winter };
const ranges = { public: i18n.ts._visibility.public, followers: i18n.ts._visibility.followers, private: copy.private };

export function flowerIntent(raw: string, now: Date): Intent | undefined {
	const { plain, words, balanced } = readInstruction(raw);
	const s = flowerWords(plain);
	if (!balanced || !/(?:お?花(?:の|を|に|が|は|へ|って|畑|図鑑|壇|びら|言葉|園|だ|です|$)|お花|雫|しずく|水やり|開花|花が咲|おはな|図鑑|(?:春|夏|秋|冬)の種|季節の(?:タネ|たね|種)|花まつり|花祭り|じょうろ|ガーデン)/.test(s)) return;
	if (/設定|ノート|投稿|タスク|予定|イシュー|絵文字|ユーザー|メッセージ|検索範囲|(?:を|で)検索(?!して図鑑)|タイムライン|ホーム|ローカル|カレンダー|記録|アラーム|開いて|起動/.test(s)) return;
	if (/しない|やめ|いらない|不要|やらない|禁止|ないで|入れず|いれず|あげず|入れない|いれない|やめと|キャンセル|取り消|やらなくて|間違|やっぱり/.test(s)) return { kind: 'unsupported' };
	const season = /春/.test(s) ? 'spring' : /夏/.test(s) ? 'summer' : /秋/.test(s) ? 'autumn' : /冬/.test(s) ? 'winter' : undefined;
	const festival = /みんな|皆|イベント|まつり|祭り|フェス|季節の(?:雫|しずく)|花壇/.test(s);
	const changing = !/[?？]|どんな|いつ|どうや|方法|いくつ|確認|教えて|何個|できる|出来る|たら|するには|やり方|したいけど|したら|しました|やった|あげた(?!い)|もらった|受け取った|してみた|注いだ|入れた(?:よ|の|$)|いれた(?:よ|の|$)|入った|何粒|使った|どうすれば|ほうほう|見せ|みせ|状態|一覧|タイミング|どれくらい/.test(s);
	if (/削除|消して|リセット/.test(s) || /全て|すべて|一括|全部/.test(s) && /注|水やり|使って|収穫して/.test(s)) return { kind: 'unsupported' };
	if (/未発見|まだ(?:見つけ|集め|咲かせ|出会)|見つかっていない|未収集|図鑑.*ヒント/.test(s) && !/達成率|何種|いくつ/.test(s)) {
		return { kind: 'flower', verb: 'list', target: 'hints', value: season };
	}
	if (/種類(?:別|ごと|毎)|何回(?:咲かせ|収穫)|収穫(?:した数|回数)|いつ収穫|何輪/.test(s)) {
		return { kind: 'flower', verb: 'list', target: 'harvests', value: season, query: words[0], ...dateRange(s, now) };
	}
	if (!festival && /咲く|開花|満開|成長|育つ|咲かせ|収穫できる/.test(s) && /あと|何(?:分|時間|粒|個|滴)|いつ|必要|どのくらい|予想|見込み|どれぐらい|どれくらい/.test(s)) {
		return { kind: 'flower', verb: 'list', target: 'forecast' };
	}
	if (!festival && /雫/.test(s) && /あと|残り|今日/.test(s) && /もらえ|貰え|受け取|獲得でき|上限/.test(s)) {
		return { kind: 'flower', verb: 'list', target: 'earnable' };
	}
	if (/雫|しずく/.test(s) && /条件|入手|もらうには|もらえる|もらえない|貯め|ため方|増や|獲得方法|獲得でき/.test(s)) return { kind: 'flower', verb: 'list', target: 'dropHelp' };
	if (festival && /種|タネ|たね/.test(s)) return { kind: 'flower', verb: 'list', target: 'festival' };
	const give = /(?:雫|水)(?:を|も|の)?(?:[0-9一二三四五六七八九十]+(?:粒|回|つ|個|滴))?(?:入れ|いれ|足し|足す|たして|寄付|分け|渡し|使い|使う|あげ|あたえ|与え|お願い|投入|おねがい|どうぞ)/.test(s) ||
		/(?:入れ|いれ|足し|たして|寄付|投入|あげ|おねがい|お願い|使って|やって|撒いて)(?:て|る|たい|して|する|します|ください|くれる|ほしい|おいて|ね)*$/.test(s) && /雫|水/.test(s) ||
		festival && /花壇(?:に|へ)(?:も)?(?:雫|水)$/.test(s);
	if (changing && give && !/雫(?:を|が)?(?:入れると|使うと|入れたら|使ったら)|もし|もしも|やりかた|足りる|あれば/.test(s)) {
		if (/まとめて|残り(?:の|を)?全部|全部|すべて|全て|一括|(?:[02-9]|\d{2,}|二|三|四|五|六|七|八|九|十)(?:個|粒|回|つ|滴|雫)/.test(s)) return { kind: 'unsupported' };
		return { kind: 'flower', verb: 'pour', target: festival ? 'festival' : /自分|うち|私|僕|お?花/.test(s) ? 'self' : 'choose' };
	}
	if (changing && /(?:注|そそ)(?:いで|ぐ|ぎたい)|水(?:を)?(?:あげ|やって|やりして|やりをして|やりしたい|まいて|掛けて|かけて)|(?:雫|しずく)(?:を)?(?:あげ|使って|まいて)|水やり$/.test(s)) {
		if (/(?:[2-9]|\d{2,}|二|三|四|五|六|七|八|九|十)(?:個|粒|回|つ|滴)/.test(s)) return { kind: 'unsupported' };
		return { kind: 'flower', verb: 'pour', target: festival ? 'festival' : 'self' };
	}
	if (changing && /収穫(?:したい|して|する|をして|をお願い|しよう|$)|摘んで|図鑑に(?:追加|登録)/.test(s)) return { kind: 'flower', verb: 'harvest', title: words[0] };
	if (changing && /(?:種|タネ|たね).*(?:受け取|貰|もら|獲得|解放)/.test(s)) return { kind: 'flower', verb: 'seed', target: season };
	if (changing && /名前|名付け|ニックネーム|改名/.test(s) && /変更|変え|つけ|付け|改名|にして|名付け/.test(s)) {
		const onlyMatch = words.length === 1 && /[」』”"]の(?:名前|ニックネーム)/.test(raw);
		return { kind: 'flower', verb: 'rename', title: onlyMatch ? undefined : words.at(-1), match: words.length > 1 || onlyMatch ? words[0] : undefined };
	}
	if (/種|タネ|たね/.test(s) && !/種類/.test(s)) return { kind: 'flower', verb: 'list', target: 'seeds', value: season };
	if (/達成率|コンプリート|揃っ|未発見|集めた種類|あと何種|あと何個|残り何種/.test(s)) return { kind: 'flower', verb: 'list', target: 'progress', value: season };
	if (/公開範囲|公開に|非公開|フォロワー|自分だけ/.test(s)) {
		const visibility = /非公開|自分だけ/.test(s) ? 'private' : /フォロワー/.test(s) ? 'followers' : /公開に|全体公開/.test(s) ? 'public' : undefined;
		return { kind: 'flower', verb: 'visibility', visibility: changing ? visibility : undefined, awaiting: changing && /変更|変えて|切り替え/.test(s) };
	}
	const catalog = /図鑑|育てた|一覧|収穫した|アーカイブ|昔の|レア|コレクション/.test(s) || words.length > 0;
	return { kind: 'flower', verb: 'list', target: festival ? 'festival' : catalog ? 'catalog' : /雫|しずく/.test(s) ? 'drops' : 'self',
		query: words[0], value: season, field: /思い出|おもいで|終えたこと/.test(s) ? 'memory' : /レア/.test(s) ? 'rare' : undefined,
		by: /アーカイブ|昔の/.test(s) ? 'archive' : undefined };
}

function growth(state: HataskFlowerState) {
	const { flower, drops, store } = state;
	return detail([
		[copy.flowers, localizeFloraName(flower.name)], [copy.growth, Math.floor(flower.progress) + '%'],
		[copy.minutes, flower.totalMinutes + ' / ' + flower.targetMinutes],
		[copy.drops, drops + ' / ' + store], [copy.flowerMeaning, flower.hanakotoba && localizeHanakotoba(flower.hanakotoba)],
	]);
}

export const flowers: Resolver = async (d, ctx) => {
	if (d.verb === 'visibility') {
		const { myVisibility } = await misskeyApi('hatask/flowers/list', { page: 1, limit: 1 });
		const current = ranges[myVisibility];
		const visibility = d.visibility;
		if (visibility !== 'followers' && visibility !== 'public' && visibility !== 'private') {
			if (d.awaiting) return ask(copy.chooseAudience, undefined, Object.entries(ranges).map(([key, label]) => ({ label, patch: { visibility: key } })));
			return result(copy.flowers, { table: detail([[copy.audience, current]]), links });
		}
		if (visibility === myVisibility) return result(copy.noChanges);
		const views = report(copy.flowers, 'edit', copy.audience, [[copy.audience, current, ranges[visibility]]], links);
		return mutation('flower.visibility', { visibility }, views.preview, async () => {
			if ((await misskeyApi('hatask/flowers/list', { page: 1, limit: 1 })).myVisibility !== myVisibility) throw invalidated();
			await misskeyApi('hatask/flowers/visibility/update', { visibility });
			return { answer: views.answer };
		}, { confirm: true });
	}
	if (d.verb === 'pour' && d.target === 'choose') return ask(copy.chooseTarget, undefined, [
		{ label: copy.flowers, patch: { target: 'self' } }, { label: copy.festival, patch: { target: 'festival' } },
	]);
	const state = await getHataskFlowerState();
	const { flower, zukan, festival, drops } = state;
	const images = (rows: { name: string; speciesId?: string }[]) => rows.slice(0, 8).flatMap(row => {
		const url = getHataskFlowerImageSource(row);
		return url ? [{ url, name: row.name }] : [];
	});
	if (d.verb === 'pour') {
		if (drops < 1) return result(copy.noDrops, { links });
		const target = d.target === 'festival' ? 'festival' : 'self';
		if (target === 'festival' && festival.bloomedAt || target === 'self' && flower.progress >= 100) return result(copy.bloomed, { links });
		const title = target === 'festival' ? copy.festival : flower.name;
		const targetId = target === 'festival' ? festival.id : flower.id;
		return mutation('flower.pour', { target, targetId }, { text: title + ' · ' + copy.pour, table: detail([[copy.drops, drops + ' → ' + (drops - 1)]]) }, async () => {
			const current = await getHataskFlowerState();
			if (current.drops !== drops || (target === 'self'
				? current.flower.id !== targetId || current.flower.progress >= 100
				: current.festival.id !== targetId || current.festival.bloomedAt != null)) throw invalidated();
			const next = await pourHataskFlower(target, requestId(), target === 'festival' ? festival.id : undefined);
			return { id: targetId, answer: {
				text: title + ' · ' + copy.poured, links,
				table: target === 'self' ? growth(next) : detail([[copy.festival, next.festival.total + ' / ' + next.festival.goal], [copy.drops, next.drops]]),
			} };
		}, { confirm: true });
	}
	if (d.verb === 'harvest') {
		if (flower.progress < 100) return result(copy.notReady, { table: growth(state), links });
		if ((d.title?.length ?? 0) > 80) return ask(copy.nickname, 'title');
		return mutation('flower.harvest', { id: flower.id, title: d.title }, { text: flower.name + ' · ' + copy.harvest, images: images([flower]), table: detail([[copy.name, d.title]]) }, async () => {
			const next = await harvestHataskFlower(flower.id, d.title || '');
			return { id: flower.id, answer: { text: (next.entry?.nickname || flower.name) + ' · ' + copy.harvested, links, images: images([flower]) } };
		}, { confirm: true });
	}
	if (d.verb === 'seed') {
		if (!zukan.seedAvailable.length) return result(copy.noSeed, { links });
		if (d.target && !zukan.seedAvailable.some(s => s === d.target)) return result(copy.noSeed, { links });
		const target = zukan.seedAvailable.find(s => s === d.target);
		if (!target) return ask(copy.whichSeed, undefined, zukan.seedAvailable.map(s => ({ label: seasons[s], patch: { target: s } })));
		return mutation('flower.seed', { target }, { text: seasons[target] + ' · ' + copy.claimSeed }, async () => {
			await claimHataskFlowerSeed(target);
			return { id: target, answer: { text: seasons[target] + ' · ' + copy.seedClaimed, links } };
		}, { confirm: true });
	}
	if (d.verb === 'rename') {
		const id = named(zukan.entries.map(t => ({ id: t.id, name: t.nickname || t.name, label: [t.nickname || t.name, t.harvestedAt.slice(0, 10)].join(' · ') })), d);
		if (typeof id !== 'string') return id;
		const item = zukan.entries.find(t => t.id === id)!;
		const name = d.title;
		if (!name || [...name].length > 80) return ask(copy.nickname, 'title');
		if (item.nickname === name) return result(copy.noChanges);
		const views = report(copy.flowers, 'edit', item.name, [[copy.name, item.nickname || item.name, name]], links);
		return mutation('flower.rename', { id, name }, views.preview, async () => {
			const current = await getHataskFlowerState();
			if (current.zukan.entries.find(t => t.id === id)?.nickname !== item.nickname) throw invalidated();
			await renameHataskFlower(id, name);
			return { id, answer: views.answer };
		}, { confirm: true });
	}
	const z = i18n.ts._hata._hatask._flowerZukan;
	if (d.target === 'forecast') {
		const remaining = Math.max(0, Math.ceil(flower.targetMinutes - flower.totalMinutes));
		const perDrop = state.rules.pourMinutes;
		const expected = new Date((flower.lastGrowthAt || ctx.now.getTime()) + remaining * 60000);
		return result([localizeFloraName(flower.name), remaining ? copy.flowerForecast : copy.bloomed].join(' · '), {
			table: detail([
				[copy.flowerRemaining, remaining], [copy.flowerForecast, remaining ? expected.toLocaleString() : undefined],
				[copy.flowerDrops, perDrop > 0 ? Math.ceil(remaining / perDrop) : undefined], [copy.flowerHeld, drops], [copy.flowerPlus, perDrop],
			]), links, images: images([flower]),
		});
	}
	if (d.target === 'earnable') {
		const sources = { todo: 'ToDo', hatady: 'Hatady', login: i18n.ts.login };
		const rows = (Object.keys(sources) as (keyof typeof sources)[]).map(k => [
			sources[k], state.today[k], state.caps[k], Math.max(0, state.caps[k] - state.today[k]),
		]);
		const capacity = Math.max(0, state.store - drops);
		const left = Math.min(capacity, rows.reduce((sum, row) => sum + Number(row[3]), 0));
		return result([copy.flowerEarnable + ' ' + left, copy.flowerCapacity + ' ' + capacity].join(' · '), {
			links, table: { columns: [copy.field, copy.earned, copy.dailyLimit, copy.flowerEarnable], rows },
		});
	}
	if (d.target === 'hints') {
		const collected = new Set(zukan.entries.map(e => e.speciesId));
		const rows: string[][] = [];
		for (const season of Object.keys(seasons) as (keyof typeof seasons)[]) {
			if (d.value && d.value !== season) continue;
			const unseen = zukan.catalog.filter(t => t.season === season && !collected.has(t.id));
			if (!unseen.length) continue;
			// 図鑑と同様、未発見の名前・画像や、種待ちの季節の花言葉は出さない。
			if (!zukan.unlockedSeasons.includes(season)) rows.push([seasons[season], z.waitingForSeed]);
			else for (const t of unseen) rows.push([seasons[season], localizeHanakotoba(t.hanakotoba)]);
		}
		const hints = listing(copy.flowerHints, [z.season, copy.flowerMeaning], rows, links);
		if (rows.length > 20) hints.answer.text += '\n' + copy.firstRows;
		return hints;
	}
	if (d.target === 'harvests') {
		const totals = new Map<string, { name: string; count: number; latest: string }>();
		for (const t of zukan.entries) {
			const date = day(new Date(t.harvestedAt));
			if ((d.value && t.season !== d.value) || !inRange(date, d) || !contains([t.name, t.nickname, localizeFloraName(t.name)].join(' '), d.query)) continue;
			const group = totals.get(t.speciesId) ?? { name: localizeFloraName(t.name), count: 0, latest: date };
			group.count++;
			if (group.latest < date) group.latest = date;
			totals.set(t.speciesId, group);
		}
		const rows = [...totals.values()].sort((a, b) => b.count - a.count || b.latest.localeCompare(a.latest));
		return listing(copy.catalog, [copy.flowers, copy.countLabel, copy.flowerLatest], rows.map(t => [t.name, t.count, t.latest]), links);
	}
	if (d.target === 'seeds' || d.target === 'progress') {
		const rows = (Object.keys(seasons) as (keyof typeof seasons)[]).filter(k => !d.value || k === d.value).map(k => {
			const catalog = zukan.catalog.filter(t => t.season === k);
			const ids = new Set(zukan.entries.filter(t => t.season === k).map(t => t.speciesId));
			const count = catalog.filter(t => ids.has(t.id)).length;
			const seed = zukan.seedClaimed.includes(k) ? copy.seedHeld : zukan.seedAvailable.includes(k) ? z.claimSeed : zukan.unlockedSeasons.includes(k) ? copy.seasonOpen : z.waitingForSeed;
			return [seasons[k], count + ' / ' + catalog.length, seed, yes(zukan.rareSeeds.includes(k)) ?? copy.off];
		});
		return listing(copy.catalog, [z.season, copy.catalog, copy.flowerSeed, z.rare], rows, links);
	}
	if (d.target === 'catalog') {
		const source = d.by === 'archive' ? zukan.archivedEntries ?? [] : zukan.entries;
		const entries = source.filter(t => (!d.value || t.season === d.value) && (d.field !== 'rare' || t.rare) &&
			contains([t.name, localizeFloraName(t.name), t.nickname, t.hanakotoba].join(' '), d.query));
		const view = d.field === 'memory' ?
			listing(z.memories, [copy.flowers, copy.date, z.memories], entries.flatMap(t =>
				(t.memory || []).map(m => [t.nickname || localizeFloraName(t.name), t.harvestedAt.slice(0, 10), m])), links)
			: listing(copy.catalog, [copy.flowers, copy.name, copy.flowerMeaning, copy.date], entries.map(t =>
				[localizeFloraName(t.name), t.nickname || '—', localizeHanakotoba(t.hanakotoba || ''), t.harvestedAt.slice(0, 10)]), links);
		view.answer.images = images(entries);
		return view;
	}
	if (d.target === 'festival') {
		// 報酬の名前は開催情報から受け取る。季節をまたいでも旧イベント名で案内しない。
		const now = ctx.now.getTime();
		const boost = festival.boost;
		const active = boost && Date.parse(boost.startsAt) <= now && now < Date.parse(boost.endsAt);
		const open = !festival.bloomedAt && now < Date.parse(festival.endsAt);
		const remaining = Math.max(0, festival.goal - festival.total);
		const boostCopy = i18n.tsx._hata._hatask._flowerFestival;
		const detailText = boost && open && now < Date.parse(boost.endsAt) ? (active
			? boostCopy.boostActive({ multiplier: String(boost.multiplier), end: new Date(boost.endsAt).toLocaleString() })
			: boostCopy.boostScheduled({ multiplier: String(boost.multiplier), start: new Date(boost.startsAt).toLocaleString(), end: new Date(boost.endsAt).toLocaleString() })) : undefined;
		const reward = 'rewardFlower' in festival && typeof festival.rewardFlower === 'string' ? localizeFloraName(festival.rewardFlower) : undefined;
		return result([copy.festival, detailText].filter(Boolean).join('\n'), { table: detail([
			[z.season, seasons[festival.season]], [copy.growth, festival.total + ' / ' + festival.goal],
			[copy.flowerFestivalLeft, open ? Math.ceil(remaining / (active ? boost.multiplier : 1)) : undefined],
			[copy.end, new Date(festival.endsAt).toLocaleString()], [copy.drops, drops],
			[copy.status, festival.bloomedAt ? copy.bloomed : copy.pending], [copy.inFestival, yes(festival.participated)],
			[copy.flowerSeed, reward], [copy.seedHeld, yes(festival.seedReceived)],
			[i18n.ts.users, festival.recentParticipants.map(p => p.name || '@' + p.username).join(' · ')],
		]), links });
	}
	if (d.target === 'dropHelp') {
		const source = i18n.ts._hata._hatask._dropSources;
		const fmt = i18n.tsx._hata._hatask._dropSources;
		const rules = state.rules;
		return result(copy.dropRules, { table: detail([
			[source.todo, [fmt.todoAge({ minutes: String(rules.todoMinAgeMinutes) }),
				fmt.todoLength({ length: String(rules.todoMinLength) }), source.todoUnique, source.todoOnce, fmt.dailyCap({ count: String(state.caps.todo) })].join('\n')],
			['Hatady', [fmt.hatadyGap({ duration: fmt.seconds({ seconds: String(rules.hatadyGapSeconds) }) }), source.hatadyNewOnly, fmt.dailyCap({ count: String(state.caps.hatady) })].join('\n')],
			[source.login, fmt.dailyCap({ count: String(state.caps.login) })], [copy.drops, fmt.footer({ capacity: String(state.store) })],
		]), links });
	}
	if (d.field === 'memory') return listing(z.memories, [z.memories], flower.memory.map(t => [t]), links);
	if (d.target === 'drops') return result(copy.drops + ' · ' + drops + ' / ' + state.store, { table: {
		columns: [copy.field, copy.earned, copy.dailyLimit],
		rows: [['ToDo', state.today.todo, state.caps.todo], ['Hatady', state.today.hatady, state.caps.hatady], [i18n.ts.login, state.today.login, state.caps.login]],
	}, links });
	return result(copy.flowers, { table: growth(state), images: images([flower]), links });
};
