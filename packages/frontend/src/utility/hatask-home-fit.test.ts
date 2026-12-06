/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref, shallowRef } from 'vue';
import { HATASK_HOME_RSS_MIN_ITEMS, hataskRssLimitCss, planHataskFlatColumns, planHataskRssLimit, useHataskHomeFit } from '@/utility/hatask-home-fit.js';

// ⚠️new URL(..., import.meta.url) は Vite が書き換えるので使わない（CLAUDE.md）。process.cwd() 基準
const read = (path: string) => readFileSync(resolve(process.cwd(), 'src', path), 'utf8');

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; vi.restoreAllMocks(); });

// 旗鯖fork(2026-11-26 利用者の指摘)
describe('Hatask の統合ホームの高さの手直し（計算）', () => {
	test('3列の段組み：短い段のいちばん下の箱にだけ、いちばん低い段の下の端まで足す（1px 控える）', () => {
		const extra = planHataskFlatColumns([
			{ left: 0, top: 0, bottom: 300 },
			{ left: 0, top: 314, bottom: 600 },
			{ left: 300.4, top: 0, bottom: 500 },
			{ left: 600, top: 0, bottom: 700 },
		]);
		expect(extra).toEqual([0, 99, 199, 0]);
	});

	test('段が1つ・箱が1つ・差がわずかなら足さない', () => {
		expect(planHataskFlatColumns([{ left: 0, top: 0, bottom: 300 }, { left: 0, top: 310, bottom: 600 }])).toEqual([0, 0]);
		expect(planHataskFlatColumns([{ left: 0, top: 0, bottom: 300 }])).toEqual([0]);
		expect(planHataskFlatColumns([{ left: 0, top: 0, bottom: 699 }, { left: 300, top: 0, bottom: 700 }])).toEqual([0, 0]);
	});

	test('RSS：はみ出しを記事の高さで割ったぶん下から減らす。はみ出していなければ減らさない。少なくとも3件は残す', () => {
		expect(planHataskRssLimit({ overflow: 0, itemHeight: 40, total: 15 })).toBeNull();
		expect(planHataskRssLimit({ overflow: 100, itemHeight: 40, total: 15 })).toBe(12);
		expect(planHataskRssLimit({ overflow: 2000, itemHeight: 40, total: 15 })).toBe(HATASK_HOME_RSS_MIN_ITEMS);
		expect(planHataskRssLimit({ overflow: 2000, itemHeight: 40, total: 2 })).toBe(2);
	});

	test('RSS の件数の CSS は、列の入れ物の中だけ・測っている間は効かない', () => {
		expect(hataskRssLimitCss(null)).toBe('');
		const css = hataskRssLimitCss(5);
		expect(css).toContain('[data-hatask-home-main]:not([data-rss-measure])');
		expect(css).toContain('[data-widget="rss"] [data-testid="mkw-rss"] a[href]:nth-of-type(n+6)');
		expect(css).toContain('display: none !important');
	});
});

describe('Hatask の統合ホームの高さの手直し（測って直す）', () => {
	function mountFit(build: (main: HTMLElement) => void, flat = true, onLayout?: () => void) {
		const main = shallowRef<HTMLElement | null>(null);
		const result: { rssLimit?: ReturnType<typeof useHataskHomeFit>['rssLimit'] } = {};
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp(defineComponent({
			setup() {
				const fit = useHataskHomeFit(main, { flat: ref(flat), rss: ref(true), onLayout });
				result.rssLimit = fit.rssLimit;
				return () => h('div', { ref: (el: unknown) => { main.value = el as HTMLElement | null; }, 'data-hatask-home-main': '' });
			},
		}));
		app.mount(target);
		build(main.value!);
		cleanup = () => { app.unmount(); target.remove(); };
		return { main: main.value!, result };
	}

	const rect = (left: number, top: number, bottom: number) => ({ left, top, bottom, right: left + 280, width: 280, height: bottom - top, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
	const frame = () => new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()));

	test('段組みのときは、短い段の最後のカードに min-height を付け、段組みでなければ外す', async () => {
		const sections: HTMLElement[] = [];
		const { main } = mountFit(el => {
			for (const [left, bottom] of [[0, 600], [300, 400], [600, 700]]) {
				const section = window.document.createElement('section');
				const card = window.document.createElement('div');
				section.append(card);
				Object.defineProperty(card, 'offsetHeight', { configurable: true, value: 200 });
				section.getBoundingClientRect = () => rect(left, 0, bottom);
				el.append(section);
				sections.push(section);
			}
		});
		let columns = true;
		const real = window.getComputedStyle.bind(window);
		vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => el === main ? ({ display: columns ? 'block' : 'grid', columnCount: columns ? '3' : 'auto', columnWidth: 'auto' } as CSSStyleDeclaration) : real(el));
		main.append(window.document.createComment('poke'));
		main.append(window.document.createElement('span'));
		await nextTick(); await frame(); await frame();
		expect(sections.map(section => (section.lastElementChild as HTMLElement).style.minHeight)).toEqual(['299px', '499px', '']);
		// 段組みでなくなったら外す
		columns = false;
		main.append(window.document.createElement('span'));
		await nextTick(); await frame(); await frame();
		expect(sections.map(section => (section.lastElementChild as HTMLElement).style.minHeight)).toEqual(['', '', '']);
	});

	// 裁定「カード単位で詰め直す」：まとまり（section）が display: contents のときは、カード1枚ずつを段の箱として測る
	test('まとまりが崩れているときは、カード単位で各段の最後のカードを伸ばす', async () => {
		const cards: HTMLElement[] = [];
		const { main } = mountFit(el => {
			// 段1：a（〜300）・b（〜620）、段2：c（〜700）、段3：d（〜640）。a と c は同じまとまり（段をまたいで流れている）
			const layout: Array<Array<[number, number, number]>> = [[[0, 0, 300], [300, 0, 700]], [[0, 314, 620], [600, 0, 640]]];
			for (const group of layout) {
				const section = window.document.createElement('section');
				for (const [left, top, bottom] of group) {
					const card = window.document.createElement('div');
					Object.defineProperty(card, 'offsetHeight', { configurable: true, value: bottom - top });
					card.getBoundingClientRect = () => rect(left, top, bottom);
					section.append(card);
					cards.push(card);
				}
				section.getBoundingClientRect = () => rect(0, 0, 0);
				el.append(section);
			}
		});
		const real = window.getComputedStyle.bind(window);
		vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
			if (el === main) return { display: 'block', columnCount: '3', columnWidth: 'auto' } as CSSStyleDeclaration;
			if (el.tagName === 'SECTION') return { display: 'contents' } as CSSStyleDeclaration;
			return real(el);
		});
		main.append(window.document.createElement('span'));
		await nextTick(); await frame(); await frame();
		// 段1の最後（b・高さ 306）に 79px、段3（d・高さ 640）に 59px。段2の c がいちばん低いので伸ばさない
		expect(cards.map(card => card.style.minHeight)).toEqual(['', '', '385px', '699px']);
	});

	// 2026-11-29：カードは差し込み口（display: contents の入れ物が2重）の中にある。その中をたどってカードを測る
	test('カードが display: contents の入れ物の中にあっても、カード単位で測る。測り直すたびに onLayout を呼ぶ', async () => {
		const cards: HTMLElement[] = [];
		const wrappers = new Set<Element>();
		const onLayout = vi.fn();
		const { main } = mountFit(el => {
			const layout: Array<Array<[number, number, number]>> = [[[0, 0, 300], [300, 0, 700]], [[0, 314, 620], [600, 0, 640]]];
			for (const group of layout) {
				const section = window.document.createElement('section');
				for (const [left, top, bottom] of group) {
					const slot = window.document.createElement('div');
					const body = window.document.createElement('div');
					const card = window.document.createElement('div');
					Object.defineProperty(card, 'offsetHeight', { configurable: true, value: bottom - top });
					card.getBoundingClientRect = () => rect(left, top, bottom);
					slot.getBoundingClientRect = () => rect(0, 0, 0);
					body.getBoundingClientRect = () => rect(0, 0, 0);
					body.append(card);
					slot.append(body);
					section.append(slot);
					wrappers.add(slot).add(body);
					cards.push(card);
				}
				section.getBoundingClientRect = () => rect(0, 0, 0);
				el.append(section);
			}
		}, true, onLayout);
		const real = window.getComputedStyle.bind(window);
		vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
			if (el === main) return { display: 'block', columnCount: '3', columnWidth: 'auto' } as CSSStyleDeclaration;
			if (el.tagName === 'SECTION' || wrappers.has(el)) return { display: 'contents' } as CSSStyleDeclaration;
			return real(el);
		});
		main.append(window.document.createElement('span'));
		await nextTick(); await frame(); await frame();
		expect(cards.map(card => card.style.minHeight)).toEqual(['', '', '385px', '699px']);
		expect(onLayout).toHaveBeenCalled();
	});

	test('RSS の列がはみ出すときは件数を決め、測る間だけ data-rss-measure を付ける', async () => {
		let measuring = false;
		const { main, result } = mountFit(el => {
			const section = window.document.createElement('section');
			section.innerHTML = '<div data-widget="rss"><div data-testid="mkw-rss">' + Array.from({ length: 10 }, (_, i) => `<a href="https://example.com/${i}">${i}</a>`).join('') + '</div></div>';
			Object.defineProperty(section, 'clientHeight', { configurable: true, get: () => 500 });
			Object.defineProperty(section, 'scrollHeight', { configurable: true, get: () => { measuring = el.hasAttribute('data-rss-measure'); return 620; } });
			section.querySelector('a')!.getBoundingClientRect = () => rect(0, 0, 40);
			el.append(section);
		}, false);
		main.append(window.document.createElement('span'));
		await nextTick(); await frame(); await frame();
		expect(measuring).toBe(true);
		expect(main.hasAttribute('data-rss-measure')).toBe(false);
		expect(result.rssLimit!.value).toBe(7);
	});
});

describe('Hatask の統合ホームの手直し（組み込み）', () => {
	test('統合ホームは列の入れ物を測る部品につなぎ、RSS の件数の CSS を出す', () => {
		const source = read('components/hatask/HataskNewHome.vue');
		expect(source).toMatch(/<div v-else ref="mainEl"[^>]*data-hatask-home-main>/);
		expect(source).toContain('<component :is="\'style\'" v-if="rssLimitCss" data-hatask-rss-limit>{{ rssLimitCss }}</component>');
		// 2026-11-29：測り直すたびに、入りきらないカードを隣の列へ送るかも決める
		expect(source).toContain('useHataskHomeFit(mainEl, { flat: homeFitActive, rss: homeFitActive, onLayout: measureOverflow })');
		expect(source).toContain('const homeFitActive = computed(() => shellHome.value && !editing.value);');
	});

	test('3列（段組み）のときは、並べ替え中でなければまとまりを崩してカード1枚ずつ流す', () => {
		const source = read('components/hatask/HataskNewHome.vue');
		const block = source.slice(source.indexOf('@container htn (max-width: 959px) {'));
		const end = block.indexOf('\n}');
		const rules = block.slice(0, end);
		expect(rules).toContain(".main[data-cols='5']:not([data-editing]) > .col { display: contents; }");
		// 2026-11-29：カードは差し込み口（.slotBody）の中にもある
		expect(rules).toContain(".main[data-cols='5']:not([data-editing]) > .col > *, .main[data-cols='5']:not([data-editing]) .slotBody > * { break-inside: avoid; margin-bottom: 14px; }");
	});

	test('きもちの札は列が狭いと絵だけ（名前は title と aria-label に残す）。PC の Frequent は名前を出さない', () => {
		const source = read('components/hatask/HataskNewHome.vue');
		expect(source).toContain('container: hatask-moods / inline-size;');
		expect(source).toMatch(/@container hatask-moods \(max-width: 339px\) \{\s*\.mood span \{ display: none; \}/);
		expect(source).toMatch(/@container hatask-moods \(max-width: 369px\) \{\s*\.root\[data-layout='mobile'\] \.mood span \{ display: none; \}/);
		expect(source.match(/:aria-label="homeCopyX\.recordMoodAs\(\{ label: mood\.label \}\)" :title="mood\.label"/g)).toHaveLength(2);
		expect(source).toContain(".root[data-layout='desktop'] .frequentGrid .tileLabel { display: none; }");
		expect(source.match(/:class="\[\$style\.quickTile, \$style\.press\]" :aria-label="app\.label" :title="app\.label" @click="host\?\.openLauncherScreen/g)).toHaveLength(2);
	});
});
