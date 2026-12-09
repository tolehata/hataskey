/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-02 利用者の指示): 画面の文言をソースに日本語で直書きしたら落ちるテスト。
// frontend/src の .ts・.vue と、UI V（ui/virtual）の移した .js（テストを除く）から、日本語（ひらがな・カタカナ・漢字）を含む文字列・テンプレートの文字を数え、
// 基準（hata-hardcoded-japanese.baseline.json）と比べる。コメントは数えない。
// 基準に載っているのは、わざと日本語のまま置いているもの（保存値・検索の別名・日本語の文を扱う処理・地震・津波など）だけ。
// 増えたら言語ファイル（locales/*.yml の _hata）へ移す。わざと日本語にするときだけ、理由を添えて基準を更新する：
//   HATA_UPDATE_JP_BASELINE=1 で このテストを実行すると、基準の数を今のソースに合わせて書き直す（理由は残る）。

import fs from 'node:fs';
import path from 'node:path';
import { parse as parseSfc } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import { describe, expect, test } from 'vitest';

type BaselineEntry = { count: number; reason: string };
type Baseline = Record<string, BaselineEntry>;

const SRC = path.resolve(__dirname, '..');
const BASELINE_FILE = path.join(__dirname, 'hata-hardcoded-japanese.baseline.json');
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const NEW_ENTRY_REASON = '要確認: わざと日本語にしている理由を書く';

// @vue/compiler-core の NodeTypes（読み込まずに数字で持つ）
const ELEMENT = 1, TEXT = 2, INTERPOLATION = 5, ATTRIBUTE = 6, DIRECTIVE = 7;

/** ui/virtual の下か（移した .js だけを数える） */
const isUiVirtual = (file: string): boolean => path.relative(SRC, file).split(path.sep).join('/').startsWith('ui/virtual/');

function listSources(dir: string, out: string[] = []): string[] {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
			listSources(full, out);
		} else if (/\.(?:ts|vue)$/.test(entry.name) && !/\.(?:test|spec)\.ts$|\.d\.ts$/.test(entry.name)) {
			out.push(full);
		} else if (/\.js$/.test(entry.name) && !/\.(?:test|spec)\.js$/.test(entry.name) && isUiVirtual(full)) {
			// UI V の移した .js（モック由来）。ほかの場所の .js は今までどおり数えない
			out.push(full);
		}
	}
	return out;
}

/** TS・JS のコード片の中で、日本語を含む文字列リテラル・テンプレートの文字の数 */
function countInCode(code: string, fileName: string): number {
	const source = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	let count = 0;
	const visit = (node: ts.Node): void => {
		if (
			ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
			|| ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)
		) {
			if (JAPANESE.test(node.text)) count++;
		}
		ts.forEachChild(node, visit);
	};
	visit(source);
	return count;
}

type TemplateNode = {
	type: number;
	content?: string | { content?: string };
	children?: TemplateNode[];
	props?: { type: number; value?: { content: string }; exp?: { content?: string } }[];
};

function countInTemplate(node: TemplateNode, fileName: string): number {
	let count = 0;
	if (node.type === TEXT && typeof node.content === 'string' && JAPANESE.test(node.content)) count++;
	if (node.type === INTERPOLATION && typeof node.content === 'object' && node.content.content) count += countInCode(`(${node.content.content})`, fileName);
	if (node.type === ELEMENT) {
		for (const prop of node.props ?? []) {
			if (prop.type === ATTRIBUTE && prop.value && JAPANESE.test(prop.value.content)) count++;
			if (prop.type === DIRECTIVE && prop.exp?.content) count += countInCode(`(${prop.exp.content})`, fileName);
		}
	}
	for (const child of node.children ?? []) count += countInTemplate(child, fileName);
	return count;
}

function countHardcodedJapanese(file: string, code: string): number {
	if (!file.endsWith('.vue')) return countInCode(code, file);
	const { descriptor } = parseSfc(code, { filename: file });
	let count = 0;
	if (descriptor.template?.ast) count += countInTemplate(descriptor.template.ast as unknown as TemplateNode, file);
	if (descriptor.script) count += countInCode(descriptor.script.content, file);
	if (descriptor.scriptSetup) count += countInCode(descriptor.scriptSetup.content, file);
	return count;
}

function scan(): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const file of listSources(SRC).sort()) {
		const count = countHardcodedJapanese(file, fs.readFileSync(file, 'utf8'));
		if (count > 0) counts[path.relative(SRC, file).split(path.sep).join('/')] = count;
	}
	return counts;
}

describe('hardcoded Japanese in frontend sources', () => {
	test('counts literals and template text but not comments', () => {
		expect(countHardcodedJapanese('a.ts', '// 日本語のコメント\nconst a = \'English\'; /* 日本語 */')).toBe(0);
		expect(countHardcodedJapanese('a.ts', 'const a = \'保存\'; const b = `件数 ${n}`;')).toBe(2);
		expect(countHardcodedJapanese('a.vue', '<template><!-- 日本語 --><p title="閉じる">保存{{ ok ? \'はい\' : i18n.ts.no }}</p></template>\n<script setup lang="ts">\nconst c = \'一覧\';\n</script>')).toBe(4);
	});

	test('counts the moved .js of UI V (ui/virtual) too, and only those', () => {
		const files = listSources(SRC).map(f => path.relative(SRC, f).split(path.sep).join('/'));
		expect(files).toContain('ui/virtual/world.js');
		expect(files).toContain('ui/virtual/logic/notify-filter.js');
		expect(files.filter(f => f.endsWith('.js') && !f.startsWith('ui/virtual/'))).toEqual([]);
		expect(countHardcodedJapanese('a.js', 'export const label = \'すべて\'; // 日本語のコメント')).toBe(1);
	});

	test('matches the baseline of intentional Japanese', () => {
		const counts = scan();
		const baseline: Baseline = fs.existsSync(BASELINE_FILE) ? JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')) : {};

		if (process.env.HATA_UPDATE_JP_BASELINE === '1') {
			const next: Baseline = {};
			for (const [file, count] of Object.entries(counts)) next[file] = { count, reason: baseline[file]?.reason ?? NEW_ENTRY_REASON };
			fs.writeFileSync(BASELINE_FILE, JSON.stringify(next, null, '\t') + '\n');
			return;
		}

		const problems: string[] = [];
		for (const [file, count] of Object.entries(counts)) {
			const allowed = baseline[file]?.count ?? 0;
			if (count > allowed) problems.push(`${file}: 日本語の直書きが ${count - allowed} 件増えました（${allowed} → ${count}）。文言は locales/*.yml の _hata へ移してください`);
			else if (count < allowed) problems.push(`${file}: 日本語の直書きが減りました（${allowed} → ${count}）。基準を HATA_UPDATE_JP_BASELINE=1 で更新してください`);
		}
		for (const file of Object.keys(baseline)) {
			if (!(file in counts)) problems.push(`${file}: 日本語の直書きがなくなりました。基準から外してください（HATA_UPDATE_JP_BASELINE=1）`);
		}
		for (const [file, entry] of Object.entries(baseline)) {
			if (!entry.reason.trim() || entry.reason === NEW_ENTRY_REASON) problems.push(`${file}: 基準に、日本語のまま置く理由が書かれていません`);
		}
		expect(problems).toEqual([]);
	}, 120_000);
});
