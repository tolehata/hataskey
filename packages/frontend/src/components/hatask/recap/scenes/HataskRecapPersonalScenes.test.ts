/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h } from 'vue';
import type { Component } from 'vue';
import HataskRecapFeatureMark from '../HataskRecapFeatureMark.vue';
import HataskRecapSceneMe from './HataskRecapSceneMe.vue';
import HataskRecapSceneMyEmoji from './HataskRecapSceneMyEmoji.vue';
import HataskRecapSceneFeatures from './HataskRecapSceneFeatures.vue';
import HataskRecapSceneFavorite from './HataskRecapSceneFavorite.vue';
import HataskRecapSceneTodo from './HataskRecapSceneTodo.vue';
import HataskRecapSceneMyFlowers from './HataskRecapSceneMyFlowers.vue';
import HataskRecapSceneLogin from './HataskRecapSceneLogin.vue';
import HataskRecapSceneHatady from './HataskRecapSceneHatady.vue';
import HataskRecapSceneTogether from './HataskRecapSceneTogether.vue';
import HataskRecapSceneTitle from './HataskRecapSceneTitle.vue';
import { HATASK_RECAP_SCENE_COMPONENTS, HATASK_RECAP_SCENE_TONES } from './index.js';
import type { HataskRecapSceneContext } from './index.js';
import { createHataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import type { HataskRecapResult, HataskRecapSceneId, HataskRecapTitleId } from '@/utility/hatask-recap.js';
import { i18n } from '@/i18n.js';
import { createTestHataskI18n } from '@/utility/hatask-test-i18n.js';

vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
// 絵文字の部品は、もとの絵文字の字を data-reaction に出すだけの物にする（本物は絵文字の表や設定を読む）
vi.mock('@/components/MkReactionIcon.vue', async () => {
	const { defineComponent, h: hh } = await import('vue');
	return { default: defineComponent({ props: ['reaction'], setup(props) { return () => hh('img', { 'data-reaction': props.reaction, alt: props.reaction }); } }) };
});

const months = [9800, 10400, 12100, 13800, 14900, 15300, 16600, 21400, 17200, 16100, 15400, 11183];
const hours = Array.from({ length: 24 }, (_, i) => i + 1);

/** h 時だけ大きい 24 個の数 */
function hoursWithPeak(peak: number): number[] {
	return Array.from({ length: 24 }, (_, i) => (i === peak ? 142 : 10 + i));
}

// 数字はどれも 0 でない Recap（Task 1 の試しと同じ形）
const full: HataskRecapResult = {
	year: 2026,
	createdAt: '2026-12-15T12:04:00.000Z',
	used: 1,
	personal: {
		version: 1,
		year: 2026,
		until: '2026-12-15T12:04:00.000Z',
		registeredAt: '2025-03-01T00:00:00.000Z',
		registeredThisYear: false,
		notes: { total: 1234, renotes: 20, replies: 30, months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 99, 12], hours: hoursWithPeak(21), weekend: 400 },
		reactions: { given: 50, top: { reaction: ':heart:', count: 9 }, received: 60 },
		utage: { succeeded: 7, failed: 4, blocked: 3 },
		features: [{ key: 'todo', days: 30 }],
		todosDone: 40,
		flowers: { harvested: 7, species: 3, drops: 11, dropsFestival: 2 },
		login: { days: 200, longestStreak: 30, countedDays: 300 },
		hatady: { minutes: 600, booksFinished: 4 },
		together: { issues: 5, issuesSolved: 2, emojiRequests: 3, emojiApproved: 1 },
		title: { id: 'night', value: 23 },
	},
	global: {
		version: 1,
		year: 2026,
		computedAt: '2026-12-15T12:00:00.000Z',
		until: '2026-12-15T12:00:00.000Z',
		notes: { total: 174183, months, hours },
		activePeak: { count: 142, at: '2026-08-24T13:00:00.000Z', hours: hoursWithPeak(22) },
		reactions: [{ reaction: '👍', count: 48210 }, { reaction: '🎉', count: 31877 }, { reaction: ':hata:', count: 29402 }],
		utage: { succeeded: 1204, failed: 3377 },
		flowers: { harvested: 12840, drops: 48920, festivalsBloomed: 4 },
		newcomers: 386,
	},
};

type CtxPatch = Partial<Omit<HataskRecapSceneContext, 'recap'>> & {
	global?: Partial<HataskRecapResult['global']>;
	personal?: Partial<HataskRecapResult['personal']>;
};

/** fixture の full から場面の ctx を作る。global・personal は浅く差しかえる。 */
function ctxWith(patch: CtxPatch = {}): HataskRecapSceneContext {
	const { global, personal, ...rest } = patch;
	const year = rest.year ?? full.year;
	return {
		recap: { ...full, year, global: { ...full.global, ...global }, personal: { ...full.personal, ...personal } },
		year,
		serverName: 'はたすきー',
		userName: 'test',
		acct: '@test',
		avatarUrl: null,
		host: 'hatasaba.example',
		theme: 'day',
		reduced: false,
		...rest,
	};
}

const R = i18n.ts._hata._hatask._recap;

/** ja-JP の Recap の訳（_hata._hatask._recap からの点つなぎの道）の字から、文節の区切り（/）を抜いた字 */
function i18nText(path: string): string {
	const value = path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], R);
	if (typeof value !== 'string') throw new Error(`not a string: ${path}`);
	return value.replaceAll('/', '');
}

// backend の HATASK_RECAP_TITLE_IDS と同じ並び
const TITLE_IDS: HataskRecapTitleId[] = ['utage', 'flower', 'bookworm', 'study', 'todo', 'emoji', 'issue', 'explorer', 'attendance', 'reactor', 'popular', 'talker', 'spreader', 'weekend', 'night', 'morning', 'daytime', 'evening', 'newcomer', 'mypace'];

const PERSONAL_SCENES: HataskRecapSceneId[] = ['me', 'my-notes', 'my-emoji', 'features', 'favorite', 'todo', 'my-flowers', 'login', 'hatady', 'together', 'title'];

// happy-dom には Web Animations と SVG の長さが無いので、止めた偽物にする
const realAnimate = Element.prototype.animate;
const geometry = (window.SVGGeometryElement ?? window.SVGElement).prototype as unknown as Record<string, unknown>;
const realGeometry = { getTotalLength: geometry.getTotalLength, getPointAtLength: geometry.getPointAtLength };

const cleanups: (() => void)[] = [];
beforeEach(() => {
	Element.prototype.animate = function () {
		return { currentTime: 0, pause() {}, play() {}, cancel() {} } as unknown as Animation;
	};
	geometry.getTotalLength = () => 100;
	geometry.getPointAtLength = () => ({ x: 1, y: 2 });
});
afterEach(() => {
	cleanups.splice(0).forEach(fn => fn());
	Element.prototype.animate = realAnimate;
	Object.assign(geometry, realGeometry);
});

/** 場面の部品を { ctx, tl } で載せ、根の要素を返す。tl は本物の時計。 */
function mountScene(component: Component, ctx: HataskRecapSceneContext, o: { tl?: HataskRecapTimeline; props?: Record<string, unknown> } = {}): HTMLElement {
	const host = window.document.createElement('div');
	window.document.body.append(host);
	const tl = o.tl ?? createHataskRecapTimeline();
	const app = createApp({ render: () => h(component, { ctx, tl, ...o.props }) });
	app.mount(host);
	cleanups.push(() => {
		app.unmount();
		host.remove();
	});
	return host.firstElementChild as HTMLElement;
}

/** 載せて、動きを最後の形まで進める（数え上げの数が最後の数になる） */
function mountSettled(component: Component, ctx: HataskRecapSceneContext, props?: Record<string, unknown>): HTMLElement {
	const tl = createHataskRecapTimeline();
	const el = mountScene(component, ctx, { tl, props });
	tl.seek(tl.settle + 4000);
	return el;
}

/** 線の長さ（文字盤の線） */
function lineLength(l: Element): number {
	const n = (k: string) => Number(l.getAttribute(k));
	return Math.hypot(n('x2') - n('x1'), n('y2') - n('y1'));
}

/** 読み上げに出る字（aria-hidden="true" の中を除いた字） */
function readableText(node: Node): string {
	if (node.nodeType === 3) return node.textContent ?? '';
	if (node.nodeType === 1 && (node as Element).getAttribute('aria-hidden') === 'true') return '';
	return [...node.childNodes].map(readableText).join('');
}

describe('Hatask Recap のあなたの場面', () => {
	test('使った機能は上から 5 つに棒、残りは名前だけ', () => {
		const el = mountScene(HataskRecapSceneFeatures, ctxWith({ personal: { features: [
			{ key: 'todo', days: 182 }, { key: 'mood', days: 141 }, { key: 'hatady', days: 96 }, { key: 'garden', days: 74 }, { key: 'meal', days: 58 }, { key: 'cal', days: 33 }, { key: 'recipe', days: 12 },
		] } }));
		expect(el.querySelectorAll('.rc-feat')).toHaveLength(5);
		expect(el.querySelector('.rc-more')!.textContent).toBe('ほかに、カレンダー・レシピ');
	});

	test('もらったリアクションは数だけで、絵文字の並びは出さない', () => {
		const el = mountScene(HataskRecapSceneMyEmoji, ctxWith({ personal: { reactions: { given: 0, top: null, received: 5 } } }));
		expect(el.querySelector('.rc-stamp')).toBeNull();
		expect(el.querySelector('.rc-received .rc-row')).toBeNull();
		expect(el.querySelector('.rc-sr')!.textContent).toContain('5');
	});

	test('ToDo の行に字は無い', () => {
		const el = mountScene(HataskRecapSceneTodo, ctxWith({ personal: { todosDone: 3 } }));
		expect([...el.querySelectorAll('.rc-todo')].map(r => r.textContent!.trim())).toEqual(['', '', '', '', '']);
	});

	test('ログインの升目は数える日数の数で、ログインした日の数だけ埋まる', () => {
		const el = mountScene(HataskRecapSceneLogin, ctxWith({ personal: { login: { days: 40, longestStreak: 12, countedDays: 60 } } }));
		expect(el.querySelectorAll('.rc-year-grid i')).toHaveLength(60);
		expect(el.querySelectorAll('.rc-year-grid i[data-on]')).toHaveLength(40);
		expect(el.textContent).toContain('12');
	});

	test('いっしょに育てたは、0 のほうのカードを出さない', () => {
		const el = mountScene(HataskRecapSceneTogether, ctxWith({ personal: { together: { issues: 2, issuesSolved: 1, emojiRequests: 0, emojiApproved: 0 } } }));
		expect(el.querySelectorAll('.rc-ccard')).toHaveLength(1);
	});

	test('称号は 20 種どれも名前と一言が出て、一言に値が入る', () => {
		for (const id of TITLE_IDS) {
			const value = id === 'newcomer' || id === 'mypace' ? null : 7;
			const el = mountScene(HataskRecapSceneTitle, ctxWith({ personal: { title: { id, value } } }));
			expect(el.querySelector('.rc-name')!.textContent).toBe(i18nText(`_titles.${id}.name`));
			if (value !== null) expect(el.querySelector('.rc-why')!.textContent).toContain('7');
		}
	});

	test('Hatady の時間は分を時間に切り捨てる', () => {
		const el = mountScene(HataskRecapSceneHatady, ctxWith({ personal: { hatady: { minutes: 119, booksFinished: 0 } } }));
		expect(el.querySelector('.rc-sr')!.textContent).toContain('1');
		expect(el.querySelectorAll('.rc-shelf i')).toHaveLength(0);
		// 一文の全体と、最後の形の数で、分のまま（119）出ていないことを確かめる
		expect(el.querySelector('.rc-sr')!.textContent).toBe('Hatady で記録した時間は 1 時間。読み終えた本は 0 冊。');
		expect(mountSettled(HataskRecapSceneHatady, ctxWith({ personal: { hatady: { minutes: 119, booksFinished: 0 } } })).querySelector('.rc-num')!.textContent).toBe('1');
	});

	// ---- ここから下は、brief の試しのほかに足した確かめ ----

	test('あなたの場面は 11 の id がどれも本物の部品で、地・見出し・読み上げの一文がそろい、NaN などを出さない', () => {
		const ctx = ctxWith({ personal: { features: [{ key: 'todo', days: 30 }, { key: 'hatafeed', days: 3 }] } });
		for (const id of PERSONAL_SCENES) {
			const el = mountSettled(HATASK_RECAP_SCENE_COMPONENTS[id], ctx);
			expect(el.classList.contains('rc-scene'), id).toBe(true);
			expect(el.getAttribute('data-tone'), id).toBe(HATASK_RECAP_SCENE_TONES[id]);
			expect(el.querySelectorAll('[data-recap-heading]'), id).toHaveLength(1);
			expect(el.querySelector('.rc-sr')?.textContent?.trim(), id).toBeTruthy();
			expect(el.textContent, id).not.toMatch(/NaN|undefined|Infinity/);
			// 数え上げで動く数の行は読み上げに出さない（.rc-sr が同じことを言う）
			for (const row of el.querySelectorAll('.rc-numrow')) expect(row.getAttribute('aria-hidden'), id).toBe('true');
		}
	});

	test('あなたのノートは月ごとの場面を who = you で使う', () => {
		const el = mountSettled(HATASK_RECAP_SCENE_COMPONENTS['my-notes'], ctxWith());
		expect(el.querySelector('.rc-num')!.textContent).toBe('1,234');
		expect(el.querySelector('.rc-kicker .ti-user')).not.toBeNull();
		expect(el.textContent).toContain(i18nText('_scenes.myNotes'));
		expect(el.querySelector('img.rc-art')!.getAttribute('src')).toContain('computer-chat');
	});

	test('ここからは、アバターが無ければ ti-user の丸、あれば alt の無い画像。名前は字のまま出す', () => {
		const none = mountScene(HataskRecapSceneMe, ctxWith({ userName: '<b>x</b>' }));
		expect(none.querySelector('.rc-avatar .ti-user')).not.toBeNull();
		expect(none.querySelector('b')).toBeNull();
		expect(none.querySelector('.rc-name')!.textContent).toBe('<b>x</b>');
		expect(none.querySelector('.rc-acct')!.textContent).toBe('@test');
		expect(none.querySelector('.rc-sr')!.textContent).toBe('ここからは、<b>x</b>さんの 1 年。');
		const img = mountScene(HataskRecapSceneMe, ctxWith({ avatarUrl: 'https://hatasaba.example/avatar.webp' })).querySelector('.rc-avatar img')!;
		expect(img.getAttribute('src')).toBe('https://hatasaba.example/avatar.webp');
		expect(img.getAttribute('alt')).toBe('');
		expect(img.closest('[aria-hidden="true"]')).not.toBeNull();
	});

	test('いちばん使ったリアクションの判子は読み上げに出さず、大きな数はその絵文字を付けた回数で、一文が名前と数を読む', () => {
		const el = mountSettled(HataskRecapSceneMyEmoji, ctxWith());
		const icon = el.querySelector('.rc-stamp [data-reaction]')!;
		expect(icon.getAttribute('data-reaction')).toBe(':heart:');
		expect(icon.closest('[aria-hidden="true"]')).not.toBeNull();
		expect(el.querySelector('.rc-numrow .rc-num')!.textContent).toBe('9');
		expect(el.querySelector('.rc-recv')!.textContent).toBe('60');
		expect(el.querySelector('.rc-sr')!.textContent).toBe('あなたがいちばん使ったリアクションは heartで、9 回。付けたリアクションは全部で 50 回。もらったリアクションは 60 回。');
	});

	test('いちばん使ったリアクションが無ければ、判子を出さず、大きな数は付けた数', () => {
		const el = mountSettled(HataskRecapSceneMyEmoji, ctxWith({ personal: { reactions: { given: 3, top: null, received: 5 } } }));
		expect(el.querySelector('.rc-stamp')).toBeNull();
		expect(el.querySelector('.rc-numrow .rc-num')!.textContent).toBe('3');
		expect(el.querySelector('.rc-sr')!.textContent).toBe('あなたが付けたリアクションは 3 回。もらったリアクションは 5 回。');
	});

	test('ここからは、見出しと読み上げの一文が同じなので、2 度読ませない', () => {
		const el = mountSettled(HataskRecapSceneMe, ctxWith());
		const heading = el.querySelector('[data-recap-heading]')!;
		// 焦点を移す先の見出しは隠さず、見出しが読むのは一文だけ
		expect(heading.closest('[aria-hidden="true"]')).toBeNull();
		expect(readableText(heading)).toBe('ここからは、testさんの 1 年。');
		expect(readableText(el).split('ここからは、')).toHaveLength(2);
	});

	test('ここからは、acct は読み上げでも読める（一文には入っていないので隠さない）', () => {
		const el = mountScene(HataskRecapSceneMe, ctxWith());
		expect(el.querySelector('.rc-acct')!.closest('[aria-hidden="true"]')).toBeNull();
		expect(readableText(el)).toContain('@test');
	});

	test('ほかの機能の名前は、表示の言語のつなぎ字でつなぐ（en は「, 」）', () => {
		const ja = i18n.locale;
		i18n.locale = createTestHataskI18n('en-US').locale;
		cleanups.push(() => {
			i18n.locale = ja;
		});
		const el = mountScene(HataskRecapSceneFeatures, ctxWith({ personal: { features: [
			{ key: 'todo', days: 182 }, { key: 'mood', days: 141 }, { key: 'hatady', days: 96 }, { key: 'garden', days: 74 }, { key: 'meal', days: 58 }, { key: 'cal', days: 33 }, { key: 'recipe', days: 12 },
		] } }));
		expect(el.querySelector('.rc-more')!.textContent).toBe('Also, Calendar, Recipes');
	});

	test('使った機能の行は、名前と日数を読み上げで読め、隠すのは棒と絵だけ', () => {
		const el = mountSettled(HataskRecapSceneFeatures, ctxWith({ personal: { features: [
			{ key: 'todo', days: 182 }, { key: 'mood', days: 141 }, { key: 'hatady', days: 96 }, { key: 'garden', days: 74 }, { key: 'meal', days: 58 }, { key: 'cal', days: 33 }, { key: 'recipe', days: 12 },
		] } }));
		const rows = [...el.querySelectorAll('.rc-feat')];
		expect(rows.map(r => readableText(r))).toEqual(['ToDo182日', 'きもち141日', 'Hatady96日', 'おはな74日', 'ごはん58日']);
		for (const r of rows) {
			expect(r.closest('[aria-hidden="true"]')).toBeNull();
			expect(r.querySelector('.rc-fbar')!.getAttribute('aria-hidden')).toBe('true');
			expect(r.querySelector('.rc-ficon')!.getAttribute('aria-hidden')).toBe('true');
		}
		expect(readableText(el.querySelector('.rc-more')!)).toBe('ほかに、カレンダー・レシピ');
	});

	test('使った機能は 0 日の機能を数えず、注記は記録が始まった年だけ', () => {
		const el = mountSettled(HataskRecapSceneFeatures, ctxWith({ personal: { features: [{ key: 'todo', days: 5 }, { key: 'cal', days: 0 }] } }));
		expect(el.querySelectorAll('.rc-feat')).toHaveLength(1);
		expect(el.querySelector('.rc-more')).toBeNull();
		expect(el.querySelector('.rc-numrow .rc-num')!.textContent).toBe('1');
		expect(el.querySelector('.rc-fdays > span')!.textContent).toBe('5');
		expect(el.textContent).toContain(i18nText('_scenes.featuresNote'));
		expect(mountScene(HataskRecapSceneFeatures, ctxWith({ year: 2027 })).textContent).not.toContain(i18nText('_scenes.featuresNote'));
	});

	test('ToDo の注記は記録が始まった年だけで、数は片付けた数', () => {
		const el = mountSettled(HataskRecapSceneTodo, ctxWith({ personal: { todosDone: 318 } }));
		expect(el.querySelector('.rc-num')!.textContent).toBe('318');
		expect(el.textContent).toContain(i18nText('_scenes.todoNote'));
		expect(mountScene(HataskRecapSceneTodo, ctxWith({ year: 2027 })).textContent).not.toContain(i18nText('_scenes.todoNote'));
	});

	test('お気に入りの機能は、使った日がいちばん多い機能を大きく出す', () => {
		const el = mountScene(HataskRecapSceneFavorite, ctxWith({ personal: { features: [{ key: 'mood', days: 141 }, { key: 'todo', days: 30 }] } }));
		expect(el.querySelector('.rc-fav-name')!.textContent).toBe('きもち');
		expect(el.querySelector('.rc-fav-days b')!.textContent).toBe('141');
		expect(el.querySelector('.rc-fav-card [data-hata-feature="mood"]')).not.toBeNull();
		expect(el.querySelector('.rc-fav-card')!.getAttribute('aria-hidden')).toBe('true');
		expect(el.querySelector('.rc-sr')!.textContent).toBe('お気に入りの機能は きもちで、141 日 使いました。');
	});

	test('機能の絵は、Hatask の機能は HataFeatureIcon、Hatady と HataFeed は印のタイル', () => {
		const mark = (feature: string) => mountScene(HataskRecapFeatureMark, ctxWith(), { props: { feature } });
		const todo = mark('todo');
		expect(todo.classList.contains('rc-ficon')).toBe(true);
		expect(todo.querySelector('[data-hata-feature="todo"]')).not.toBeNull();
		for (const feature of ['hatady', 'hatafeed']) {
			const el = mark(feature);
			expect(el.classList.contains('mark'), feature).toBe(true);
			expect(el.querySelector('svg'), feature).not.toBeNull();
			expect(el.querySelector('[data-hata-feature]'), feature).toBeNull();
		}
	});

	test('咲かせた花の図鑑は 12 枚で、図鑑の種の数（多くても 10）だけ裏返す', () => {
		const el = mountSettled(HataskRecapSceneMyFlowers, ctxWith());
		expect(el.querySelectorAll('.rc-zukan .rc-zt')).toHaveLength(12);
		expect(el.querySelectorAll('.rc-zukan .rc-front')).toHaveLength(3);
		expect(el.querySelector('.rc-num')!.textContent).toBe('7');
		expect(el.querySelector('.rc-z')!.textContent).toBe('3');
		expect(el.querySelector('.rc-drops')!.textContent).toBe('11');
		expect(el.querySelector('.rc-dropsf')!.textContent).toBe('2');
		expect(el.querySelector('.rc-sr')!.textContent).toBe('あなたが咲かせた花は 7 輪で、図鑑は 3 種。注いだしずくは 11 しずくで、そのうち 2 しずくはみんなの花壇へ。');
		const many = mountScene(HataskRecapSceneMyFlowers, ctxWith({ personal: { flowers: { harvested: 40, species: 17, drops: 0, dropsFestival: 0 } } }));
		expect(many.querySelectorAll('.rc-zukan .rc-front')).toHaveLength(10);
		// みんなの花壇へのしずくが 0 なら、括弧の一言を出さない
		expect(many.querySelector('.rc-fsub')).toBeNull();
		expect(many.querySelector('.rc-sr')!.textContent).toBe('あなたが咲かせた花は 40 輪で、図鑑は 17 種。注いだしずくは 0 しずく。');
	});

	test('ログインの升目は多くても 366 個で、ログインした日の数が升目より多くてもはみ出さない', () => {
		const el = mountScene(HataskRecapSceneLogin, ctxWith({ personal: { login: { days: 400, longestStreak: 30, countedDays: 500 } } }));
		expect(el.querySelectorAll('.rc-year-grid i')).toHaveLength(366);
		expect(el.querySelectorAll('.rc-year-grid i[data-on]')).toHaveLength(366);
		expect(el.querySelector('.rc-sr')!.textContent).toBe('ログインした日は 400 日。最長で 30 日 連続。');
	});

	test('Hatady の棚の本は多くても 9 冊で、数は本当の冊数', () => {
		const el = mountSettled(HataskRecapSceneHatady, ctxWith({ personal: { hatady: { minutes: 600, booksFinished: 20 } } }));
		expect(el.querySelectorAll('.rc-shelf i')).toHaveLength(9);
		expect(el.querySelector('.rc-num')!.textContent).toBe('10');
		expect(el.querySelector('.rc-books')!.textContent).toBe('20');
	});

	test('いっしょに育てたは、両方あれば 2 枚で、読み上げはあるカードの分だけ', () => {
		const both = mountSettled(HataskRecapSceneTogether, ctxWith());
		expect(both.querySelectorAll('.rc-ccard')).toHaveLength(2);
		expect([...both.querySelectorAll('.rc-ccard .rc-num')].map(n => n.textContent)).toEqual(['5', '3']);
		expect(both.querySelector('.rc-sr')!.textContent).toBe('送ったイシューは 5 件で、そのうち 2 件が解決しました。申請した絵文字は 3 個で、そのうち 1 個が仲間入りしました。');
		const emoji = mountScene(HataskRecapSceneTogether, ctxWith({ personal: { together: { issues: 0, issuesSolved: 0, emojiRequests: 8, emojiApproved: 6 } } }));
		expect(emoji.querySelectorAll('.rc-ccard')).toHaveLength(1);
		expect(emoji.querySelector('.rc-ccard .ti-mood-plus')).not.toBeNull();
		expect(emoji.querySelector('.rc-sr')!.textContent).toBe('申請した絵文字は 8 個で、そのうち 6 個が仲間入りしました。');
	});

	test('知らない称号（新しい版のサーバー）でも落ちず、マイペースな旅人として出す', () => {
		const el = mountScene(HataskRecapSceneTitle, ctxWith({ personal: { title: { id: 'someday' as HataskRecapTitleId, value: 3 } } }));
		expect(el.querySelector('.rc-name')!.textContent).toBe(i18nText('_titles.mypace.name'));
		expect(el.querySelector('.rc-why')!.textContent).toBe(i18nText('_titles.mypace.why'));
		expect(el.querySelector('.rc-dial-icon .ti-route')).not.toBeNull();
	});

	test('称号の文字盤は 24 本で、いちばん多く書いた時の線だけがアクセント。ノートが 0 なら全部下限の長さ', () => {
		const el = mountScene(HataskRecapSceneTitle, ctxWith());
		const lines = [...el.querySelectorAll('.rc-dial line')];
		expect(lines).toHaveLength(24);
		expect(lines.findIndex(l => l.hasAttribute('data-max'))).toBe(21);
		expect(lineLength(lines[21])).toBeCloseTo(18, 2);
		expect(el.querySelector('.rc-dial-icon .ti-moon')).not.toBeNull();
		expect(el.querySelector('.rc-sr')!.textContent).toBe('testさんの称号は 夜ふかし投稿家。');
		const zero = mountScene(HataskRecapSceneTitle, ctxWith({ personal: { notes: { ...full.personal.notes, total: 0, hours: Array(24).fill(0) } } }));
		const zeroLines = [...zero.querySelectorAll('.rc-dial line')];
		expect(zeroLines.some(l => l.hasAttribute('data-max'))).toBe(false);
		for (const l of zeroLines) expect(lineLength(l)).toBeCloseTo(0.12 * 18, 2);
	});
});
