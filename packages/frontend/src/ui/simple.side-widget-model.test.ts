/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import { computed, ref } from 'vue';
import { describe, expect, test } from 'vitest';

// simple.vue は読み込みが重いので、ウィジェットに渡す値を作る文だけを取り出して動かす
const content = parse(readFileSync(resolve(process.cwd(), 'src/ui/simple.vue'), 'utf8')).descriptor.scriptSetup!.content;
const page = ts.createSourceFile('simple.ts', content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const names = ['studioWidgetNativeName', 'studioWidgetData', 'createStudioWidgetView', 'studioWidgetView', 'studioWidgetModel', 'studioWidgetRenderKey'];
const source = page.statements.filter(statement =>
	(ts.isFunctionDeclaration(statement) && names.includes(statement.name?.text ?? '')) ||
	(ts.isVariableStatement(statement) && statement.declarationList.declarations.some(item => item.name.getText(page) === 'studioWidgetViews')),
).map(statement => statement.getText(page)).join('\n');

type Widget = { type: 'widget'; id: string; kind: string; size: string; data?: Record<string, unknown>; sizeSettings: Record<string, { data?: Record<string, unknown> }> };
const widget = (id: string, kind = 'memo'): Widget => ({ type: 'widget', id, kind, size: 'small', data: { text: id }, sizeSettings: { small: {}, normal: {}, large: {} } });

function setup() {
	const nodes = ref<(Widget | { type: 'group'; id: string; children: Widget[] })[]>([widget('a'), { type: 'group', id: 'g', children: [widget('b', 'serverMetric')] }]);
	const code = ts.transpileModule(`${source}\nreturn { model: studioWidgetModel, renderKey: studioWidgetRenderKey };`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
	const api = new Function('computed', 'studioExpandedNodes', code)(computed, nodes) as { model: (item: Widget) => { id: string; name: string; data: Record<string, unknown> }; renderKey: (item: Widget) => string };
	return { ...api, nodes, first: () => nodes.value[0] as Widget, child: () => (nodes.value[1] as { children: Widget[] }).children[0] };
}

describe('左メニューのウィジェットに渡す値', () => {
	test('設定が変わらない限り、描き直しても同じ物を渡す', () => {
		const side = setup();
		expect(side.model(side.first())).toEqual({ id: 'a', name: 'memo', data: { text: 'a' } });
		expect(side.model(side.first())).toBe(side.model(side.first()));
		expect(side.model(side.child())).toBe(side.model(side.child()));
		expect(side.model(side.child()).data).toEqual({ text: 'b', view: 3 });
		expect(side.renderKey(side.first())).toBe('a:small:{"text":"a"}');
	});

	test('設定が変わったら、値も key も作り直す', () => {
		const side = setup();
		const before = side.model(side.first());
		const key = side.renderKey(side.first());
		side.first().data = { text: 'changed' };
		expect(side.model(side.first())).not.toBe(before);
		expect(side.model(side.first()).data).toEqual({ text: 'changed' });
		expect(side.renderKey(side.first())).not.toBe(key);
	});
});
