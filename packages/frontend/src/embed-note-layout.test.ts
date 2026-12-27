/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';

test('埋め込みのノートは、アイコンの右に名前と本文を並べる', () => {
	const source = readFileSync(resolve(process.cwd(), '../frontend-embed/src/components/EmNote.vue'), 'utf8');
	expect(source.match(/^\.article \{[^}]+/m)![0]).toMatch(/\n\tdisplay: flex;/);
	expect(source.match(/^\.main \{[^}]+/m)![0]).toContain('flex: 1;');
});

test('埋め込みのノートの操作の数は、この部品にあるクラスで絵の横に並べる', () => {
	const source = readFileSync(resolve(process.cwd(), '../frontend-embed/src/components/EmNote.vue'), 'utf8');
	const [template, style] = source.split('<style');
	const used = [...template.matchAll(/\$style\.(\w*[bB]uttonCount)/g)].map(match => match[1]);
	expect(used).toHaveLength(3);
	expect(used.filter(name => !new RegExp(`^\\.${name} \\{`, 'm').test(style))).toEqual([]);
});
