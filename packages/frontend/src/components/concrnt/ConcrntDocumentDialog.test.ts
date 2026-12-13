/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 元の文書の窓の組み。「署名した鍵」の行で「本人の鍵としてひも付け済み」が折り返し、「付け済み」だけ次の行に落ちていた（V3）。

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const source = readFileSync(resolve(process.cwd(), 'src/components/concrnt/ConcrntDocumentDialog.vue'), 'utf8');

function rule(selector: string): string {
	const start = source.indexOf(`\n${selector} {`);
	expect(start, selector).toBeGreaterThan(-1);
	return source.slice(start, source.indexOf('\n}', start));
}

describe('元の文書の窓の組み', () => {
	test('鍵の印（ひも付け済み）はひとかたまりで折り返す', () => {
		expect(source).toMatch(/<span v-if="result.valid" :class="\$style.note">\{\{ copy.linked \}\}<\/span>/);
		const note = rule('.note');
		expect(note).toMatch(/display:\s*inline-block;/);
		// 行より長いときだけ中で折り返す（はみ出さない）。
		expect(note).toMatch(/max-width:\s*100%;/);
		expect(note).not.toMatch(/white-space:\s*nowrap/);
	});
});
