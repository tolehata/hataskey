/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// UI V の部品の土台（glass/v-base.scss）。モック index.html 39〜44 行の * { box-sizing: border-box; } と、字の大きさの基準（ブラウザの既定の 16px）・
// 行の高さ normal を、UI V の根の中の部品にだけ当てる。Tabler の絵の形（webfont 3.35.0 の CSS のまま：幅 auto・vertical-align: baseline・1em）は、
// アプリの決まり（style.scss の .ti の 1.28em）を UI V の部品の絵に当てないことで同じにする（部品が絵に決めた値がそのまま効く）。
// 本物の部品の入れ物（.v-real）から内側は、アプリの決まり（style.scss の html の 14px・1.35 と .ti の 1.28em）のまま。
// happy-dom は CSS で箱を組まないので、規則そのもの（値・詳細度）と、どの要素に当たるか（selectorMatches）を確かめる。

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as sass from 'sass';
import { realContentClass, vRootClass } from './index.js';

// テーマ（theme.ts）が読む os.js の先は、ここでは使わない（dark-base.test.ts と同じ）
vi.mock('@/os.js', () => ({ alert: vi.fn() }));

// vitest は packages/frontend で動く
const dir = `${resolve(process.cwd(), 'src/ui/virtual/glass')}/`;
const css = sass.compile(`${dir}v-base.scss`).css;

type Rule = { selector: string; decls: Record<string, string> };

/** あるはずの値（なければ、何がないかを言って落ちる） */
function must<T>(value: T | null | undefined, what: string): T {
	if (value == null) throw new Error(`見つからない: ${what}`);
	return value;
}

/** 書き出された CSS の規則（この土台は @media を持たない平らな CSS） */
function rulesOf(text: string): Rule[] {
	const out: Rule[] = [];
	const plain = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@charset[^;]*;/, '');
	for (const m of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		const decls: Record<string, string> = {};
		for (const d of m[2].split(';')) {
			const i = d.indexOf(':');
			if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
		}
		out.push({ selector: m[1].trim().replace(/\s+/g, ' '), decls });
	}
	return out;
}

/** 括弧の対の閉じ */
function closeOf(s: string, openAt: number): number {
	let d = 0;
	for (let i = openAt; i < s.length; i++) {
		if (s[i] === '(') d++;
		else if (s[i] === ')' && --d === 0) return i;
	}
	return s.length - 1;
}

/** 一番外の , で分ける */
function splitList(s: string): string[] {
	const out: string[] = [];
	let d = 0;
	let start = 0;
	for (let i = 0; i < s.length; i++) {
		if (s[i] === '(') d++;
		else if (s[i] === ')') d--;
		else if (s[i] === ',' && d === 0) {
			out.push(s.slice(start, i).trim());
			start = i + 1;
		}
	}
	out.push(s.slice(start).trim());
	return out;
}

type Spec = [number, number, number];
const cmp = (x: Spec, y: Spec) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];

/** 選択子 1 つの詳細度 [id, class, type]。:where(…) は 0、:not(…)・:is(…) は中のいちばん高いもの（Selectors Level 4） */
function specificity(sel: string): Spec {
	const spec: Spec = [0, 0, 0];
	let rest = '';
	for (let i = 0; i < sel.length; i++) {
		const m = /^:(where|not|is)\(/.exec(sel.slice(i));
		if (m) {
			const openAt = i + m[0].length - 1;
			const closeAt = closeOf(sel, openAt);
			if (m[1] !== 'where') {
				const best = must(splitList(sel.slice(openAt + 1, closeAt)).map(specificity).sort(cmp).at(-1), sel);
				for (let k = 0; k < 3; k++) spec[k] += best[k];
			}
			rest += ' ';
			i = closeAt;
			continue;
		}
		rest += sel[i];
	}
	spec[0] += (rest.match(/#[\w-]+/g) ?? []).length;
	spec[1] += (rest.match(/\.[\w-]+|\[[^\]]*\]|(?<!:):(?!:)[\w-]+/g) ?? []).length;
	spec[2] += (rest.match(/::[\w-]+/g) ?? []).length + (rest.match(/(?:^|[\s>+~])[a-zA-Z][\w-]*/g) ?? []).length;
	return spec;
}

/** 空白（子孫の組み合わせ）で分ける（括弧の中は分けない） */
function splitCompounds(s: string): string[] {
	const out: string[] = [];
	let d = 0;
	let cur = '';
	for (const ch of s.trim()) {
		if (ch === '(') d++;
		else if (ch === ')') d--;
		if (/\s/.test(ch) && d === 0) {
			if (cur) out.push(cur);
			cur = '';
		} else cur += ch;
	}
	if (cur) out.push(cur);
	return out;
}

/** 複合の選択子 1 つ（型・*・.class・:where()・:is()・:not() の並び）が要素に当たるか */
function matchCompound(el: Element, compound: string): boolean {
	for (let i = 0; i < compound.length;) {
		const rest = compound.slice(i);
		const fn = /^:(where|is|not)\(/.exec(rest);
		if (fn) {
			const openAt = i + fn[0].length - 1;
			const closeAt = closeOf(compound, openAt);
			const inner = selectorMatches(el, compound.slice(openAt + 1, closeAt));
			if (fn[1] === 'not' ? inner : !inner) return false;
			i = closeAt + 1;
			continue;
		}
		const cls = /^\.([\w-]+)/.exec(rest);
		if (cls) {
			if (!el.classList.contains(cls[1])) return false;
			i += cls[0].length;
			continue;
		}
		const type = /^([a-zA-Z][\w-]*|\*)/.exec(rest);
		if (type) {
			if (type[1] !== '*' && el.localName !== type[1].toLowerCase()) return false;
			i += type[0].length;
			continue;
		}
		throw new Error(`この試しでは解けない選択子: ${compound}`);
	}
	return true;
}

/**
 * 選択子（, の並び）が要素に当たるか。happy-dom の matches は :where()・:not() の中の子孫の組み合わせ（.v-real * など）を解けないので、
 * この土台が使う形（子孫の空白・型・*・.class・:where()・:is()・:not()）だけを自分で解く。子孫は近い先祖から順に当てる
 */
function selectorMatches(el: Element, selector: string): boolean {
	return splitList(selector).some(complex => {
		const compounds = splitCompounds(complex);
		if (!matchCompound(el, compounds[compounds.length - 1])) return false;
		let left = compounds.length - 1;
		for (let node = el.parentElement; node && left > 0; node = node.parentElement) {
			if (matchCompound(node, compounds[left - 1])) left--;
		}
		return left === 0;
	});
}

/** その値を持つ規則（1 つだけのはず） */
function ruleWith(prop: string, value: string): Rule {
	const found = rulesOf(css).filter(r => r.decls[prop] === value);
	expect(found, `${prop}: ${value}`).toHaveLength(1);
	return found[0];
}

// 当たり方を確かめる DOM：UI V の根の中の部品・本物の部品の入れ物とその中・根の外（共通の層）
let tree: HTMLElement | null = null;

function build() {
	tree = window.document.createElement('div');
	tree.innerHTML = [
		`<div class="${vRootClass}" id="root">`,
		'  <div id="mine"><span id="mine2"></span><i class="ti ti-x" id="mineIcon"></i></div>',
		`  <div class="${realContentClass}" id="real"><div id="real2"><span id="real3"></span><i class="ti ti-x" id="realIcon"></i></div></div>`,
		'</div>',
		'<div id="outside"><i class="ti ti-x" id="outsideIcon"></i></div>',
	].join('');
	window.document.body.append(tree);
	const root = tree;
	return (id: string) => must(root.querySelector<HTMLElement>(`#${id}`), id);
}

afterEach(() => {
	tree?.remove();
	tree = null;
});

describe('UI V の部品の土台（v-base.scss）', () => {
	test('根と本物の部品の入れ物の class は glass/index.ts の名前で、土台の CSS は glass/index.ts が読む', () => {
		expect(vRootClass).toBe('v-root');
		expect(realContentClass).toBe('v-real');
		expect(readFileSync(`${dir}index.ts`, 'utf8')).toMatch(/^import '\.\/v-base\.scss';$/m);
	});

	test('UI V の根に、モックと同じ字の大きさの基準 16px と行の高さ normal（詳細度 0。部品の CSS が決めた値が勝つ）', () => {
		const rule = ruleWith('font-size', '16px');
		expect(rule.selector).toBe(':where(.v-root)');
		expect(rule.decls['line-height']).toBe('normal');
		expect(specificity(rule.selector)).toEqual([0, 0, 0]);
	});

	test('border-box は根とその中の UI V の部品（前と後ろの疑似要素も）に当て、本物の部品の入れ物とその中には当てない', () => {
		const rule = ruleWith('box-sizing', 'border-box');
		const parts = splitList(rule.selector);
		expect(parts.map(p => p.replace(/^:where\(.*\)/, ''))).toEqual(['', '::before', '::after']);
		// 詳細度は 0（疑似要素の分だけ）。部品の CSS が決めた box-sizing が勝つ
		expect(parts.map(specificity)).toEqual([[0, 0, 0], [0, 0, 1], [0, 0, 1]]);
		const byId = build();
		const base = parts[0];
		for (const id of ['root', 'mine', 'mine2', 'mineIcon']) expect(selectorMatches(byId(id), base), id).toBe(true);
		for (const id of ['real', 'real2', 'real3', 'realIcon', 'outside']) expect(selectorMatches(byId(id), base), id).toBe(false);
	});

	test('本物の部品の入れ物は、字の大きさと行の高さをアプリの決まり（style.scss の html の 1rem・1.35）に戻す（根の 16px・normal を受け継がない）', () => {
		const rule = ruleWith('font-size', '1rem');
		expect(rule.decls['line-height']).toBe('1.35');
		expect(specificity(rule.selector)).toEqual([0, 0, 0]);
		const byId = build();
		expect(selectorMatches(byId('real'), rule.selector)).toBe(true);
		for (const id of ['root', 'mine', 'real2', 'outside']) expect(selectorMatches(byId(id), rule.selector), id).toBe(false);
	});
});

describe('Tabler の絵（.ti）の形（style.scss の .ti と、UI V の部品の絵）', () => {
	// アプリの決まり（style.scss の .ti）だけを取り出して書き出す（HataskSupport.test.ts と同じ切り方）
	const styleSource = readFileSync(resolve(process.cwd(), 'src/style.scss'), 'utf8');
	const appIconCss = sass.compileString(styleSource.slice(styleSource.indexOf('\n.ti {'), styleSource.indexOf('\n.ti-fw {'))).css;
	/** 部品の CSS（<style module>）の、選択子がちょうど sel の規則の中身 */
	const partRule = (file: string, sel: string) => {
		const source = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome', file), 'utf8');
		return must(rulesOf(source.slice(source.indexOf('<style'))).find(r => r.selector === sel), `${file} ${sel}`);
	};
	/** 絵の形にかかわる値 */
	const ICON_PROPS = ['width', 'height', 'vertical-align', 'font-size'];

	test('アプリの .ti（幅 1.28em・-12%・::before 128%）は、根の外と本物の部品の中の絵にだけ当たる。詳細度は前と同じ (0,1,0)・(0,1,1)', () => {
		const rules = rulesOf(appIconCss);
		const icon = must(rules.find(r => r.decls.width === '1.28em'), 'width: 1.28em');
		expect(icon.decls['vertical-align']).toBe('-12%');
		const before = must(rules.find(r => r.decls['font-size'] === '128%'), 'font-size: 128%');
		const parts = splitList(icon.selector);
		expect(splitList(before.selector)).toEqual(parts.map(p => `${p}::before`));
		// 当たる所では、ほかの規則との勝ち負けが前と変わらない
		expect(parts.map(specificity)).toEqual(parts.map(() => [0, 1, 0]));
		expect(splitList(before.selector).map(specificity)).toEqual(parts.map(() => [0, 1, 1]));
		const byId = build();
		for (const id of ['outsideIcon', 'realIcon']) expect(selectorMatches(byId(id), icon.selector), id).toBe(true);
		// UI V の部品の絵は、モックと同じく Tabler の CSS のまま（幅 auto・baseline・1em）
		expect(selectorMatches(byId('mineIcon'), icon.selector)).toBe(false);
	});

	test('UI V の部品の絵に、アプリと土台の規則は形の値を決めない。部品が絵に 1 つの class で決めた値（サイドメニューの .sm-icon・2F の鍵の丸 .ev-lock）がそのまま効く', () => {
		const byId = build();
		const mine = byId('mineIcon');
		// 部品の絵に当たって形の値を決める、アプリ（style.scss の .ti）と土台（v-base.scss）の規則の詳細度
		const rivals: Spec[] = [];
		for (const rule of [...rulesOf(appIconCss), ...rulesOf(css)]) {
			if (!ICON_PROPS.some(p => p in rule.decls)) continue;
			for (const part of splitList(rule.selector)) {
				if (selectorMatches(mine, part.replace(/::(before|after)$/, ''))) rivals.push(specificity(part));
			}
		}
		const sideIcon = partRule('VSideMenu.vue', '.sm-icon');
		expect(sideIcon.decls.width).toBe('22px');
		const lock = partRule('VElevatorPanel.vue', '.ev-lock');
		expect([lock.decls.width, lock.decls.height]).toEqual(['20px', '20px']);
		// 部品の 1 つの class（0,1,0）にも、.cap-text .ti などの (0,2,0) にも、読み込みの順によらず負ける
		for (const s of rivals) {
			expect(cmp(s, specificity('.sm-icon')), String(s)).toBeLessThan(0);
			expect(cmp(s, [0, 2, 0]), String(s)).toBeLessThan(0);
		}
		expect(specificity('.ev-lock')).toEqual([0, 1, 0]);
	});
});
