/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h } from 'vue';
import type { Component } from 'vue';
import HataskRecapSceneCover from './HataskRecapSceneCover.vue';
import HataskRecapSceneMonths from './HataskRecapSceneMonths.vue';
import HataskRecapSceneServerHours from './HataskRecapSceneServerHours.vue';
import HataskRecapSceneServerOnline from './HataskRecapSceneServerOnline.vue';
import HataskRecapSceneServerEmoji from './HataskRecapSceneServerEmoji.vue';
import HataskRecapSceneServerUtage from './HataskRecapSceneServerUtage.vue';
import HataskRecapSceneServerFlowers from './HataskRecapSceneServerFlowers.vue';
import HataskRecapSceneNewcomers from './HataskRecapSceneNewcomers.vue';
import { HATASK_RECAP_SCENE_COMPONENTS, HATASK_RECAP_SCENE_TONES } from './index.js';
import type { HataskRecapSceneContext } from './index.js';
import { hataskRecapPlaceCallout } from './hatask-recap-callout.js';
import { createHataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapScenes } from '@/utility/hatask-recap.js';
import type { HataskRecapResult, HataskRecapSceneId } from '@/utility/hatask-recap.js';
import { i18n } from '@/i18n.js';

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

// 人の少ないサーバー（Review Focus 4）：リアクションも記録も新しい仲間も無い
const tiny = {
	notes: { total: 0, months: Array(12).fill(0), hours: Array(24).fill(0) },
	activePeak: { count: 0, at: null, hours: Array(24).fill(0) },
	reactions: [],
	utage: { succeeded: 0, failed: 0 },
	flowers: { harvested: 0, drops: 0, festivalsBloomed: 0 },
	newcomers: 0,
} satisfies Partial<HataskRecapResult['global']>;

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

const S = i18n.ts._hata._hatask._recap._scenes;

/** ja-JP の訳の字から、文節の区切り（/）を抜いた字 */
function i18nText(key: keyof typeof S): string {
	return S[key].replaceAll('/', '');
}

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

const SERVER_SCENES: HataskRecapSceneId[] = ['cover', 'server-notes', 'server-hours', 'server-online', 'server-emoji', 'server-utage', 'server-flowers', 'newcomers'];

describe('Hatask Recap の全体の場面', () => {
	test('1 時間にいた人数の場面は「同時」と書かず、記録が無ければ線の代わりに一言', () => {
		const el = mountScene(HataskRecapSceneServerOnline, ctxWith({ global: { activePeak: { count: 0, at: null, hours: Array(24).fill(0) } } }));
		expect(el.textContent).not.toContain('同時');
		expect(el.querySelector('.rc-line')).toBeNull();
		expect(el.textContent).toContain(i18nText('serverOnlineEmpty'));
	});

	test('いちばん人が多かった時刻は Asia/Tokyo で出す', () => {
		const el = mountScene(HataskRecapSceneServerOnline, ctxWith({ global: { activePeak: { count: 142, at: '2026-08-24T13:00:00.000Z', hours: hoursWithPeak(22) } } }));
		expect(el.querySelector('.rc-sr')!.textContent).toContain('142');
		expect(el.textContent).toContain('8月24日');
		expect(el.textContent).toContain('22');
		// 線は 24 点で、頂（22 時）に点
		expect(el.querySelector('.rc-line')).not.toBeNull();
		expect(el.querySelector('.rc-stroke')!.getAttribute('d')!.match(/[ML]/g)).toHaveLength(24);
		expect(el.querySelector<HTMLElement>('.rc-peak-dot')!.style.left).toBe(`${22 / 23 * 100}%`);
	});

	test('リアクションが 2 つしか無ければ台は 2 つ、0 なら一言', () => {
		expect(mountScene(HataskRecapSceneServerEmoji, ctxWith({ global: { reactions: [{ reaction: '👍', count: 3 }, { reaction: ':hata:', count: 1 }] } })).querySelectorAll('.rc-col')).toHaveLength(2);
		const empty = mountScene(HataskRecapSceneServerEmoji, ctxWith({ global: { reactions: [] } }));
		expect(empty.querySelectorAll('.rc-col')).toHaveLength(0);
		expect(empty.textContent).toContain(i18nText('serverEmojiEmpty'));
	});

	test('表彰台は 2 位・1 位・3 位の順に並び、数は最後に本当の数になる', () => {
		const el = mountSettled(HataskRecapSceneServerEmoji, ctxWith());
		expect([...el.querySelectorAll<HTMLElement>('.rc-col')].map(c => c.dataset.rank)).toEqual(['2', '1', '3']);
		expect([...el.querySelectorAll('.rc-col [data-reaction]')].map(e => e.getAttribute('data-reaction'))).toEqual(['🎉', '👍', ':hata:']);
		expect([...el.querySelectorAll('.rc-count')].map(e => e.textContent)).toEqual(['31,877', '48,210', '29,402']);
		expect(el.querySelector('.rc-sr')!.textContent).toContain('48,210');
	});

	test('表彰台の絵文字は読み上げに出さない（読み上げの一文だけが絵文字の名前を読む）', () => {
		const el = mountScene(HataskRecapSceneServerEmoji, ctxWith());
		const icons = [...el.querySelectorAll('[data-reaction]')];
		expect(icons).toHaveLength(3);
		for (const icon of icons) expect(icon.closest('[aria-hidden="true"]'), icon.getAttribute('data-reaction')!).not.toBeNull();
	});

	test('宴の注記は記録が始まった年だけ、本人の行は数があるときだけ', () => {
		expect(mountScene(HataskRecapSceneServerUtage, ctxWith({ year: 2026 })).textContent).toContain('6月10日');
		expect(mountScene(HataskRecapSceneServerUtage, ctxWith({ year: 2027 })).textContent).not.toContain('6月10日');
		expect(mountScene(HataskRecapSceneServerUtage, ctxWith({ personal: { utage: { succeeded: 0, failed: 0, blocked: 0 } } })).querySelector('.rc-mine')).toBeNull();
		expect(mountScene(HataskRecapSceneServerUtage, ctxWith({ personal: { utage: { succeeded: 0, failed: 0, blocked: 1 } } })).querySelector('.rc-mine')).not.toBeNull();
	});

	test('宴の割合は成功と失敗が 0 なら出さず、読み上げに阻止の数を混ぜない', () => {
		const el = mountScene(HataskRecapSceneServerUtage, ctxWith());
		expect(el.querySelector<HTMLElement>('.rc-ratio > i')!.style.getPropertyValue('--w')).toBe('26%');
		const sr = el.querySelector('.rc-sr')!.textContent!;
		expect(sr).toContain('1,204');
		expect(sr).toContain('3,377');
		expect(sr).not.toContain('undefined');
		expect(mountScene(HataskRecapSceneServerUtage, ctxWith({ global: { utage: { succeeded: 0, failed: 0 } } })).querySelector('.rc-ratio')).toBeNull();
	});

	test('花まつりの満開は点を 12 個まで描き、数と読み上げは本当の回数', () => {
		// 読み上げのほかの数（花・しずく）に 40 が混ざらない数にする
		const el = mountSettled(HataskRecapSceneServerFlowers, ctxWith({ global: { flowers: { harvested: 123, drops: 456, festivalsBloomed: 40 } } }));
		expect(el.querySelectorAll('.rc-dots i')).toHaveLength(12);
		expect(el.querySelector('.rc-fcount')!.textContent).toBe('40');
		expect(el.querySelector('.rc-sr')!.textContent).toContain('40');
	});

	test('新しい仲間が 0 なら人の絵は無く、数は +0', () => {
		const el = mountScene(HataskRecapSceneNewcomers, ctxWith({ global: { newcomers: 0 } }));
		expect(el.querySelectorAll('.rc-crowd i')).toHaveLength(0);
		expect(el.querySelector('.rc-sr')!.textContent).toContain('0');
	});

	test('新しい仲間の絵は多くても 22 人で、数は本当の数', () => {
		const many = mountSettled(HataskRecapSceneNewcomers, ctxWith({ global: { newcomers: 386 } }));
		expect(many.querySelectorAll('.rc-crowd i')).toHaveLength(22);
		expect(many.querySelector('.rc-num')!.textContent).toBe('+386');
		expect(mountScene(HataskRecapSceneNewcomers, ctxWith({ global: { newcomers: 5 } })).querySelectorAll('.rc-crowd i')).toHaveLength(5);
	});

	test('サーバー名と利用者名は字のまま出す（エスケープ）', () => {
		const el = mountScene(HataskRecapSceneCover, ctxWith({ serverName: '<b>x</b>', userName: '<i>y</i>' }));
		expect(el.querySelector('b, i:not(.ti)')).toBeNull();
		expect(el.textContent).toContain('<b>x</b>');
	});

	test('表紙の年は ctx.year の桁ごと', () => {
		const el = mountScene(HataskRecapSceneCover, ctxWith({ year: 2031 }));
		expect([...el.querySelectorAll('.rc-year > span')].map(d => d.textContent)).toEqual(['2', '0', '3', '1']);
		expect(el.querySelector('.rc-sr')!.textContent).toContain('2031');
	});

	test('みんなのノートは合計を数え、吹き出しはいちばん多い月に。全部 0 なら吹き出しを出さない', () => {
		const el = mountSettled(HATASK_RECAP_SCENE_COMPONENTS['server-notes'], ctxWith());
		expect(el.querySelector('.rc-num')!.textContent).toBe('174,183');
		const bars = [...el.querySelectorAll('.rc-bars12 > div')];
		expect(bars).toHaveLength(12);
		expect(bars.findIndex(b => b.hasAttribute('data-max'))).toBe(7);
		expect(el.querySelector('.rc-callout')!.textContent).toContain('8月');
		expect(el.querySelector('.rc-callout')!.textContent).toContain('21,400');
		expect(el.querySelector('.rc-sr')!.textContent).toContain('8月');
		const zero = mountScene(HATASK_RECAP_SCENE_COMPONENTS['server-notes'], ctxWith({ global: { notes: tiny.notes } }));
		expect(zero.querySelector('.rc-callout')).toBeNull();
		expect(zero.querySelector('[data-max]')).toBeNull();
	});

	test('月ごとのノートが全部 0 のときの読み上げは、訳の一文（切れ端を並べない）', () => {
		const zeroNotes = { total: 0, months: Array(12).fill(0), hours: Array(24).fill(0) };
		const server = mountScene(HATASK_RECAP_SCENE_COMPONENTS['server-notes'], ctxWith({ global: { notes: zeroNotes } }));
		expect(server.querySelector('.rc-sr')!.textContent).toBe('みんなで書いたノートは 0 件。');
		const you = mountScene(HataskRecapSceneMonths, ctxWith({ personal: { notes: { ...full.personal.notes, ...zeroNotes } } }), { props: { who: 'you' } });
		expect(you.querySelector('.rc-sr')!.textContent).toBe('あなたが書いたノートは 0 件。');
	});

	test('あなたのノート（who = you）は本人の数と上の札を使う', () => {
		const el = mountSettled(HataskRecapSceneMonths, ctxWith(), { who: 'you' });
		expect(el.querySelector('.rc-num')!.textContent).toBe('1,234');
		expect(el.querySelector('.rc-kicker .ti-user')).not.toBeNull();
		expect(el.querySelector('.rc-callout')!.textContent).toContain('11月');
		expect(el.textContent).toContain(i18nText('myNotes'));
	});

	test('にぎやかな時間の数はみんなのいちばん多い時、本人の吹き出しはノートがあるときだけ', () => {
		const el = mountSettled(HataskRecapSceneServerHours, ctxWith());
		expect(el.querySelector('.rc-num')!.textContent).toBe('23');
		expect(el.querySelector('.rc-hours > div:nth-child(24)')!.hasAttribute('data-max')).toBe(true);
		expect(el.querySelector('.rc-hours > div:nth-child(22)')!.hasAttribute('data-you')).toBe(true);
		expect(el.querySelector('.rc-callout')!.textContent).toContain('21 時台');
		expect(el.querySelector('.rc-sr')!.textContent).toContain('21');
		const none = mountScene(HataskRecapSceneServerHours, ctxWith({ personal: { notes: { ...full.personal.notes, total: 0, hours: Array(24).fill(0) } } }));
		expect(none.querySelector('.rc-callout')).toBeNull();
		expect(none.querySelector('[data-you]')).toBeNull();
		expect(none.querySelector('.rc-sr')!.textContent).not.toContain('test');
	});

	test('人の少ないサーバーでも全体の 8 つの場面はすべて出て、落ちずに空いた所を一言で埋める', () => {
		const ctx = ctxWith({ global: tiny, personal: { notes: { ...full.personal.notes, total: 0, months: Array(12).fill(0), hours: Array(24).fill(0) }, utage: { succeeded: 0, failed: 0, blocked: 0 } } });
		expect(hataskRecapScenes(ctx.recap)).toEqual(expect.arrayContaining(SERVER_SCENES));
		for (const id of SERVER_SCENES) {
			const el = mountSettled(HATASK_RECAP_SCENE_COMPONENTS[id], ctx);
			expect(el.classList.contains('rc-scene'), id).toBe(true);
			expect(el.getAttribute('data-tone'), id).toBe(HATASK_RECAP_SCENE_TONES[id]);
			expect(el.querySelectorAll('[data-recap-heading]'), id).toHaveLength(1);
			expect(el.querySelector('.rc-sr')?.textContent?.trim(), id).toBeTruthy();
			expect(el.textContent, id).not.toMatch(/NaN|undefined|Infinity/);
		}
	});

	test('吹き出しは指した棒の真上に置き、横にかかる高い棒があればその上に置く', () => {
		type Box = { offsetLeft: number; offsetTop: number; offsetWidth: number; offsetHeight: number; offsetParent: Box | null; style: CSSStyleDeclaration };
		const box = (x: number, y: number, w: number, hh: number, parent: Box | null): Box => ({ offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: hh, offsetParent: parent, style: window.document.createElement('div').style });
		const grow = box(0, 0, 300, 400, null);
		const low = box(100, 300, 20, 100, grow);
		const high = box(130, 200, 20, 200, grow);
		const far = box(260, 100, 20, 300, grow);
		const callout = box(0, 0, 80, 40, grow);
		const as = (b: Box) => b as unknown as HTMLElement;
		hataskRecapPlaceCallout(as(callout), as(low), as(grow), [low, high, far].map(as));
		// 真ん中（110）に合わせて左は 70、先は 40。横にかかる high（200）の上に置く
		expect(callout.style.left).toBe('70px');
		expect(callout.style.getPropertyValue('--tip')).toBe('40px');
		expect(callout.style.top).toBe(`${200 - 40 - 12}px`);
		// 右のはしでは箱からはみ出さない
		hataskRecapPlaceCallout(as(callout), as(far), as(grow), [far].map(as));
		expect(callout.style.left).toBe('220px');
	});
});
