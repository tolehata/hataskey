/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

// 旗鯖fork(2026-12-13 利用者の指摘「hataskの正月、クリスマステーマがただ色を変えただけで全然季節感がありません」):
// 季節テーマのあしらい（hata-season-look.scss）の決まりと、部品に付けた印の配線を、元の文を読んで確かめる。
// ⚠️new URL(..., import.meta.url) は Vite が書き換えるので使わない（CLAUDE.md）。process.cwd() 基準
const read = (path: string) => readFileSync(resolve(process.cwd(), 'src', path), 'utf8');

type Rule = { selector: string; body: string; media: string | null };
type Sheet = { rules: Rule[]; keyframes: string[]; uses: string[] };

/** 入れ子にしない scss を、規則・@keyframes の名前・@use に分ける */
function parseSheet(source: string): Sheet {
	const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
	const sheet: Sheet = { rules: [], keyframes: [], uses: [] };
	const block = (from: number): number => {
		let depth = 0;
		for (let i = from; i < text.length; i++) {
			if (text[i] === '{') depth++;
			else if (text[i] === '}' && --depth === 0) return i;
		}
		throw new Error('Unclosed block');
	};
	const walk = (start: number, end: number, media: string | null): void => {
		let i = start;
		while (i < end) {
			const brace = text.indexOf('{', i);
			const semi = text.indexOf(';', i);
			if (brace < 0 || brace >= end) {
				const rest = text.slice(i, end).trim();
				if (rest.startsWith('@use')) sheet.uses.push(rest);
				else if (rest !== '') throw new Error(`Stray text: ${rest}`);
				return;
			}
			if (semi >= 0 && semi < brace) {
				const statement = text.slice(i, semi).trim();
				if (!statement.startsWith('@use')) throw new Error(`Stray statement: ${statement}`);
				sheet.uses.push(statement);
				i = semi + 1;
				continue;
			}
			const prelude = text.slice(i, brace).trim();
			const close = block(brace);
			if (prelude.startsWith('@keyframes')) sheet.keyframes.push(prelude.replace('@keyframes', '').trim());
			else if (prelude.startsWith('@media') || prelude.startsWith('@container')) walk(brace + 1, close, prelude);
			else if (!prelude.startsWith('@font-face')) {
				const body = text.slice(brace + 1, close);
				if (body.includes('{')) throw new Error(`Nested rule: ${prelude}`);
				sheet.rules.push({ selector: prelude, body, media });
			}
			i = close + 1;
		}
	};
	walk(0, text.length, null);
	return sheet;
}

/** 括弧の外の , で選択子を分ける（:is(a, b) の中は分けない） */
function splitSelector(selector: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let current = '';
	for (const char of selector) {
		if (char === '(') depth++;
		if (char === ')') depth--;
		if (char === ',' && depth === 0) {
			parts.push(current.trim());
			current = '';
		} else current += char;
	}
	parts.push(current.trim());
	return parts.filter(part => part !== '');
}

/** 規則の宣言の値（同じ名前が何度あっても全部） */
function values(body: string, property: string): string[] {
	return [...body.matchAll(new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+)`, 'g'))].map(match => match[1].trim());
}

/** <template> の中の開きタグ。引用符の中の > （=> など）では切らない */
function openingTags(source: string): string[] {
	const template = source.slice(source.indexOf('<template>'), source.indexOf('<script'));
	const tags: string[] = [];
	for (let i = 0; i < template.length; i++) {
		if (template[i] !== '<' || !/[a-zA-Z]/.test(template[i + 1] ?? '')) continue;
		let quoted = false;
		let j = i + 1;
		for (; j < template.length; j++) {
			if (template[j] === '"') quoted = !quoted;
			else if (template[j] === '>' && !quoted) break;
		}
		tags.push(template.slice(i, j + 1));
		i = j;
	}
	return tags;
}

const tagsWith = (source: string, pattern: RegExp) => openingTags(source).filter(tag => pattern.test(tag));

/** シェルの根の印（[data-season] か [data-season='…']）から始まるか。[data-season-heading] や [data-seasonal] は根ではない */
const scoped = (part: string) => /^\[data-season(?:=(['"])[^'"]*\1)?\]/.test(part);

type Specificity = [number, number, number];
const compareSpecificity = (a: Specificity, b: Specificity) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** 選択子 1 つの詳細度。:is・:not・:has は中のいちばん強いもの、:where は 0 */
function specificity(selector: string): Specificity {
	const total: Specificity = [0, 0, 0];
	let rest = selector.replace(/:(is|not|has|where)\(((?:[^()]|\([^()]*\))*)\)/g, (_, name: string, inner: string) => {
		if (name !== 'where') {
			const best = splitSelector(inner).map(specificity).sort(compareSpecificity).at(-1) ?? [0, 0, 0];
			for (let i = 0; i < 3; i++) total[i] += best[i];
		}
		return ' ';
	});
	rest = rest.replace(/\[[^\]]*\]/g, () => { total[1]++; return ' '; });
	rest = rest.replace(/::[\w-]+/g, () => { total[2]++; return ' '; });
	rest = rest.replace(/#[\w-]+/g, () => { total[0]++; return ' '; });
	rest = rest.replace(/[.:][\w-]+/g, () => { total[1]++; return ' '; });
	total[2] += rest.match(/(?:^|[\s>+~])[a-zA-Z][\w-]*/g)?.length ?? 0;
	return total;
}

/** 選択子の最後の複合（実際に色や動きが付く要素） */
const target = (part: string) => part.split(/\s*[\s>+~]\s*/).filter(Boolean).at(-1) ?? '';

const sheet = parseSheet(read('components/hataseason/hata-season-look.scss'));

describe('season look sheet', () => {
	// 見直しで見つかった：前は「[data-season で始まるか」だけを見ていたので、[data-season-heading] h2 のように根の外へ漏れる規則も通っていた
	test('scope check and specificity helpers', () => {
		expect(scoped('[data-season] a')).toBe(true);
		expect(scoped("[data-season='holly'] a")).toBe(true);
		expect(scoped("[data-season][data-narrow='true'] .x::before")).toBe(true);
		expect(scoped('[data-season-heading] h2')).toBe(false);
		expect(scoped('[data-seasonal] a')).toBe(false);
		expect(scoped('.x [data-season] a')).toBe(false);
		expect(specificity("[data-season='holly'][data-motion='true'] [data-season-loading]")).toEqual([0, 3, 0]);
		expect(specificity('[data-season] [data-season-loading]')).toEqual([0, 2, 0]);
		expect(specificity("[data-season] :is([data-season-count]:not([data-season-count='fill']), .a h3)::before")).toEqual([0, 3, 1]);
		expect(specificity(':where(.a) b')).toEqual([0, 0, 1]);
		expect(target("[data-season='holly'][data-motion='true'] [data-season-loading]")).toBe('[data-season-loading]');
	});

	test('every rule is scoped', () => {
		expect(sheet.rules.length).toBeGreaterThan(10);
		for (const rule of sheet.rules) {
			for (const part of splitSelector(rule.selector)) expect(scoped(part), part).toBe(true);
		}
		// Hatask を開く前でも明朝が読めるように、シェルが字の面を読み込む
		expect(read('pages/hatagoes.vue')).toContain("import '@/components/hatask/hatask-fonts.scss';");
	});

	test('no glow', () => {
		for (const rule of sheet.rules) {
			for (const value of values(rule.body, 'text-shadow')) expect(value, rule.selector).toBe('none');
			for (const value of values(rule.body, 'box-shadow')) expect(value, rule.selector).toBe('none');
			expect(rule.body, rule.selector).not.toContain('drop-shadow');
			expect(rule.body, rule.selector).not.toMatch(/background-clip\s*:\s*text/);
		}
	});

	test('motion obeys the setting', () => {
		const moving = sheet.rules.filter(rule => [...values(rule.body, 'animation'), ...values(rule.body, 'animation-name')].some(value => value !== 'none'));
		expect(moving.length).toBeGreaterThan(0);
		for (const rule of moving) {
			for (const part of splitSelector(rule.selector)) expect(part, part).toContain("[data-motion='true']");
		}
		const reduced = sheet.rules.filter(rule => rule.media?.includes('prefers-reduced-motion: reduce'));
		expect(reduced.some(rule => values(rule.body, 'animation').some(value => value.startsWith('none')))).toBe(true);
		expect(sheet.keyframes.length).toBeGreaterThan(0);
		for (const name of sheet.keyframes) expect(name.startsWith('hs-'), name).toBe(true);
	});

	// 見直しで見つかった：「動きを減らす」の規則（0,2,0）が、揺らす規則（0,3,0）より弱く、端末の設定で止まらなかった
	test('reduced motion beats every moving rule', () => {
		const reduced = sheet.rules.filter(rule => rule.media?.includes('prefers-reduced-motion: reduce') && values(rule.body, 'animation').some(value => value.startsWith('none')));
		const moving = sheet.rules.filter(rule => rule.media == null && values(rule.body, 'animation').some(value => value !== 'none'));
		expect(moving.length).toBeGreaterThan(0);
		for (const rule of moving) {
			for (const part of splitSelector(rule.selector)) {
				const stops = reduced.some(stop => sheet.rules.indexOf(stop) > sheet.rules.indexOf(rule) && splitSelector(stop.selector).some(stopPart =>
					target(stopPart) === target(part) && compareSpecificity(specificity(stopPart), specificity(part)) >= 0));
				expect(stops, part).toBe(true);
			}
		}
	});

	// Review Focus 5：金の枠を outline で描くので、キーボードで選んだときの輪を消さない
	test('frames keep the focus ring', () => {
		const outlined = sheet.rules.filter(rule => values(rule.body, 'outline').length > 0);
		expect(outlined.length).toBeGreaterThan(0);
		for (const rule of outlined) {
			for (const part of splitSelector(rule.selector)) expect(part, part).toContain(':not(:focus-visible)');
		}
	});

	// Review Focus 4：狭い幅では帯の飾りを減らし、右下の枝は出さない
	test('narrow screens', () => {
		// 狭い幅の帯は綱と、左の結び 1 つだけ（玉は吊るさない）
		const narrowGarland = sheet.rules.filter(rule => rule.selector.includes("[data-narrow='true']") && rule.selector.includes('[data-season-garland]'));
		expect(narrowGarland.length).toBe(1);
		expect(narrowGarland[0].body).toContain('var(--hs-garland)');
		expect(narrowGarland[0].body).not.toContain('--hs-garland-ball');
		const phone = sheet.rules.filter(rule => rule.media?.includes('max-width: 640px'));
		expect(phone.some(rule => rule.selector.includes('.htk-akatsuki-layout') && rule.selector.includes('::before') && values(rule.body, 'display').includes('none'))).toBe(true);
		// 見直しで見つかった：シェルは入れ物の幅 850px 以下でスマホの並び（下にドックと作成のボタン）になるので、641〜850px の縦のタブレットでも枝を消す
		const narrowShell = sheet.rules.filter(rule => rule.media == null && splitSelector(rule.selector).every(part => part.startsWith("[data-season][data-narrow='true'] .htk-akatsuki-layout") && part.endsWith('::before')));
		expect(narrowShell.some(rule => values(rule.body, 'display').includes('none'))).toBe(true);
	});

	// 見直しで見つかった：塗りの件数（未読の数）は、テーマの色の地に白い字。クリスマスで字だけ赤にすると、緑の地に赤で読めなかった（1.01:1）
	test('filled counts keep their own colours', () => {
		let filled = 0;
		for (const path of ['components/hatask/HataskNewHome.vue', 'components/hatask/HataskHomeExtra.vue']) {
			const source = read(path);
			const style = source.slice(source.indexOf('<style'));
			const fillClasses = [...style.matchAll(/\.(circ\w*)\s*\{([^}]*)\}/g)].filter(match => /background\s*:\s*var\(--hl-accent\)/.test(match[2])).map(match => match[1]);
			for (const name of fillClasses) {
				for (const tag of tagsWith(source, new RegExp(`\\$style\\.${name}\\b`))) {
					filled++;
					expect(tag, tag).toContain('data-season-count="fill"');
				}
			}
		}
		expect(filled).toBeGreaterThan(0);
		const red = sheet.rules.filter(rule => values(rule.body, 'color').includes('#B3262E'));
		expect(red.length).toBeGreaterThan(0);
		for (const rule of red) {
			for (const part of splitSelector(rule.selector)) {
				if (part.includes('[data-season-count]')) expect(part, part).toContain("[data-season-count]:not([data-season-count='fill'])");
			}
		}
	});

	// 画面で見つけた：スマホの幅では、右の結びが虫めがねと鐘の絵の後ろに掛かった。結びは左の空きに 1 つだけ置く
	test('narrow garland keeps one knot', () => {
		const narrow = sheet.rules.filter(rule => rule.selector.includes("[data-narrow='true']") && rule.selector.includes('[data-season-garland]'));
		expect(narrow.length).toBe(1);
		const image = values(narrow[0].body, 'background-image');
		expect(image.length).toBe(1);
		expect(image[0].match(/var\(--hs-garland-knot\)/g)?.length).toBe(1);
		expect(values(narrow[0].body, 'background-position')).toEqual(['25% 0, 0 0']);
	});

	// 見直しで見つかった：広い帯の玉（お正月は結び）を帯の繰り返しや割合の位置に描くと、幅によって透けた絵のボタンの後ろに入った。
	// 左右の絵のボタンと真ん中のピルの間の空き（data-season-hang）の真ん中に吊るし、空きが狭いときは出さない
	test('garland ornaments hang only in the free space', () => {
		const wide = sheet.rules.filter(rule => rule.media == null && rule.selector.includes('[data-season-garland]') && !rule.selector.includes("[data-narrow='true']") && values(rule.body, 'background-image').length > 0);
		expect(wide.length).toBeGreaterThan(0);
		for (const rule of wide) expect(values(rule.body, 'background-image'), rule.selector).toEqual(['var(--hs-garland)']);
		const hang = sheet.rules.filter(rule => rule.media == null && splitSelector(rule.selector).some(part => target(part) === '[data-season-hang]'));
		expect(hang.length).toBe(1);
		expect(values(hang[0].body, 'container')).toEqual(['hs-hang / inline-size']);
		expect(values(hang[0].body, 'flex')).toEqual(['1 1 0']);
		expect(values(hang[0].body, 'min-width')).toEqual(['0']);
		expect(values(hang[0].body, 'position')).toEqual(['relative']);
		// 絵（content）は、空きが足りるときだけ
		const drawn = sheet.rules.filter(rule => rule.selector.includes('[data-season-hang') && rule.selector.includes('::before') && values(rule.body, 'content').length > 0);
		expect(drawn.length).toBeGreaterThan(0);
		for (const rule of drawn) expect(rule.media ?? '', rule.selector).toMatch(/^@container hs-hang \(min-width: \d+px\)$/);
		const images = sheet.rules.filter(rule => rule.selector.includes('[data-season-hang') && values(rule.body, 'background-image').length > 0).flatMap(rule => values(rule.body, 'background-image')).join(' ');
		for (const name of ['--hs-garland-ball-start', '--hs-garland-ball-end', '--hs-garland-knot']) expect(images).toContain(`var(${name})`);
	});

	// 画面で見つけた：5 列を画面の高さに収めた PC では、列がはみ出しを隠すので結び目の上と右が欠けた。
	// 段組み（縦の短い画面・幅 960 未満）では列がほどけて（display: contents）、結び目が窓から離れた画面の右端に縦長に出た
	test('knot stays where its column can hold it', () => {
		const shown = sheet.rules.filter(rule => rule.selector.includes('[data-season-knot]') && values(rule.body, 'display').some(value => value !== 'none'));
		expect(shown.length).toBe(2);
		for (const rule of shown) {
			expect(rule.media, rule.selector).toBe('@container htn (min-width: 960px)');
			for (const part of splitSelector(rule.selector)) expect(part, part).toContain('[data-fit]');
			for (const property of ['top', 'right']) {
				const value = values(rule.body, property);
				expect(value.length, `${rule.selector} ${property}`).toBe(1);
				expect(Number.parseFloat(value[0]), `${rule.selector} ${property}`).toBeGreaterThanOrEqual(0);
			}
		}
	});
});

describe('season look wiring', () => {
	// Review Focus 2：シェルの外（古い Hatask・お知らせの色のとき）では季節を出さない
	test('shell wiring', () => {
		const source = read('pages/hatagoes.vue');
		expect(source).toContain("import '@/components/hataseason/hata-season-look.scss';");
		expect(source).toContain(':data-season=');
		const season = source.match(/const season = computed\(\(\) => ([^\n]+)\);/)?.[1];
		expect(season).toContain('lookShell.value && !noticeThemed.value');
		expect(source).toContain('hataSeasonVars(');
		const header = tagsWith(source, /\$style\.lookHeader\b/);
		expect(header.length).toBe(1);
		expect(header[0]).toContain('data-season-garland');
		const title = tagsWith(source, /^<h2\b[^]*\$style\.panelTitle\b/);
		expect(title.length).toBe(1);
		expect(title[0]).toContain('data-season-heading');
	});

	test('garland ornaments sit inside the left and right groups', () => {
		const source = read('pages/hatagoes.vue');
		const tags = openingTags(source);
		const at = (pattern: RegExp) => tags.findIndex(tag => pattern.test(tag));
		const start = tags.filter(tag => tag.includes('data-season-hang="start"'));
		const end = tags.filter(tag => tag.includes('data-season-hang="end"'));
		expect(start.length).toBe(1);
		expect(end.length).toBe(1);
		for (const tag of [...start, ...end]) {
			expect(tag, tag).toMatch(/^<span\b/);
			expect(tag, tag).toContain('aria-hidden="true"');
			// 季節のときだけ。狭い幅の見出しは並びが違うので置かない
			expect(tag, tag).toMatch(/v-if="[^"]*\bseason\b[^"]*!narrowShell/);
		}
		const left = at(/\$style\.lookLeft\b/);
		const center = at(/\$style\.lookCenter\b/);
		const right = at(/\$style\.lookRight\b/);
		expect(left).toBeGreaterThanOrEqual(0);
		expect(left).toBeLessThan(tags.indexOf(start[0]));
		expect(tags.indexOf(start[0])).toBeLessThan(center);
		// 右は先頭（絵のボタンの左の空き）
		expect(tags.indexOf(end[0])).toBe(right + 1);
	});

	// 見直しで見つかった：板の題名（.panelTitle）は Righteous を !important で決めているので、お正月の明朝の規則が効かなかった
	test('the New Year panel title is set in Mincho', () => {
		const source = read('pages/hatagoes.vue');
		const style = source.slice(source.indexOf('<style'));
		const rules = [...style.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({ selector: match[1].replace(/\/\*[\s\S]*?\*\//g, '').trim(), body: match[2] }));
		const override = rules.filter(rule => splitSelector(rule.selector).some(part => /^\.shell\[data-season='shogatsu'\]\s.*\.panelTitle$/.test(part)));
		expect(override.length).toBe(1);
		expect(values(override[0].body, 'font-family')).toEqual(["'Shippori Mincho B1', serif !important"]);
		expect(values(override[0].body, 'font-weight')).toEqual(['800 !important']);
		// 元の Righteous の規則よりあと（同じ !important どうしは詳細度で勝つが、念のため順も後ろ）
		const base = rules.findIndex(rule => rule.selector === '.panelTitle');
		expect(base).toBeGreaterThanOrEqual(0);
		expect(rules.indexOf(override[0])).toBeGreaterThan(base);
	});

	test('home hooks', () => {
		for (const path of ['components/hatask/HataskNewHome.vue', 'components/hatask/HataskHomeExtra.vue']) {
			const source = read(path);
			const titles = tagsWith(source, /\$style\.title\b/).filter(tag => !/\$style\.muted\b/.test(tag));
			expect(titles.length, path).toBeGreaterThan(0);
			for (const tag of titles) expect(tag, tag).toContain('data-season-heading');
			const counts = tagsWith(source, /\$style\.circ\b/);
			expect(counts.length, path).toBeGreaterThan(0);
			for (const tag of counts) expect(tag, tag).toContain('data-season-count');
		}
	});

	test('planner hooks', () => {
		const source = read('components/hatask/HataskTodoPlanner.vue');
		for (const pattern of [/\$style\.desktopRail\b/, /\$style\.content\b/]) {
			const tags = tagsWith(source, pattern);
			expect(tags.length).toBeGreaterThan(0);
			for (const tag of tags) expect(tag, tag).toContain('data-season-card');
		}
		const checks = tagsWith(source, /\$style\.checkVisual\b/);
		expect(checks.length).toBeGreaterThan(0);
		for (const tag of checks) expect(tag, tag).toContain('data-season-check');
		const tags = openingTags(source);
		const header = tags.findIndex(tag => /\$style\.contentHeader\b/.test(tag));
		expect(header).toBeGreaterThan(-1);
		const heading = tags.slice(header + 1).find(tag => tag.startsWith('<h2'));
		expect(heading).toContain('data-season-heading="plain"');
		expect(source).not.toContain('data-kyu-');
	});

	test('empty and loading hooks', () => {
		const icons = tagsWith(read('components/hatask/HataskHomeEmpty.vue'), /\$style\.icon\b/);
		expect(icons.length).toBe(1);
		expect(icons[0]).toContain('data-home-empty-icon');
		const containers = tagsWith(read('components/global/MkLoading.vue'), /\$style\.container\b/);
		expect(containers.length).toBe(1);
		expect(containers[0]).toContain('data-season-loading');
	});

	// 見直しで見つかった：5 列を画面の高さに収めたホームでは、空のときの犬を 36px に縮めるのに、季節の絵（リース・鏡餅）は 64×70px のままで列からはみ出しかけた
	test('empty art follows the compact home', () => {
		const source = read('components/hatask/HataskNewHome.vue');
		const dog = [...source.matchAll(/\.grow :global\(\[data-home-empty\] > span:first-child\) \{ width: (\d+)px; height: (\d+)px;/g)];
		const art = [...source.matchAll(/\.grow :global\(\[data-home-empty\]\)::before \{ width: (\d+)px; height: (\d+)px; \}/g)];
		expect(dog.length).toBe(1);
		expect(art.length).toBe(1);
		// 犬と同じ塊（同じ @container・@media の中）で、すぐあと
		expect(art[0].index! - dog[0].index!).toBeGreaterThan(0);
		// 間にあるのは犬の規則の { } だけ（塊を閉じていない）
		expect(source.slice(dog[0].index!, art[0].index!).match(/[{}]/g)).toEqual(['{', '}']);
		expect(Number(art[0][2])).toBe(Number(dog[0][2]));
		const base = sheet.rules.find(rule => rule.selector === '[data-season] [data-home-empty]::before');
		expect(base).toBeDefined();
		const ratio = Number.parseFloat(values(base!.body, 'width')[0]) / Number.parseFloat(values(base!.body, 'height')[0]);
		expect(Number(art[0][1]) / Number(art[0][2])).toBeCloseTo(ratio, 1);
	});

	// 利用者の指摘「タイムラインのカラムが幅が狭いと背景側に表示がはみ出してしまう」：細い列では見出しの前の模様が場所を取り、
	// Focus の歯車や月送りの矢印がカードの外（背景）へ押し出され、Notifications の題が ALL に重なっていた。字やボタンより先に模様が縮む
	test('heading mark gives up its room first', () => {
		const marks = sheet.rules.filter(rule => rule.media == null && rule.selector.includes('[data-season-heading]:not') && rule.selector.endsWith('::before'));
		const base = marks.find(rule => rule.selector.startsWith('[data-season] '));
		const shogatsu = marks.find(rule => rule.selector.startsWith("[data-season='shogatsu'] "));
		expect(base).toBeDefined();
		expect(shogatsu).toBeDefined();
		// 字との間（6px）も箱に含めて、箱ごと縮む（外の余白は縮まない）
		expect(values(base!.body, 'flex')).toEqual(['0 1 auto']);
		expect(values(base!.body, 'min-width')).toEqual(['0']);
		expect(values(base!.body, 'width')).toEqual(['26px']);
		expect(values(base!.body, 'margin-right')).toEqual([]);
		expect(base!.body).toMatch(/background: var\(--hs-motif\) left center \/ contain no-repeat;/);
		expect(values(shogatsu!.body, 'width')).toEqual(['20px']);
	});

	// 5 列を画面の高さに収めたホームで列が細い（1240px 未満）ときは、見出しの模様をまとめてやめる
	// （縮みきった点が残らないように。どれか 1 つだけ消えると崩れて見える）
	test('narrow five-column home drops the heading marks', () => {
		const source = read('components/hatask/HataskNewHome.vue');
		const start = source.indexOf('@container htn (min-width: 960px) and (max-width: 1239px) {');
		expect(start).toBeGreaterThan(0);
		const block = source.slice(start, source.indexOf('\n}', start));
		expect(block).toContain(".root[data-fit] .main[data-cols='5'] :global([data-season-heading])::before { display: none; }");
	});
});
