/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 旧デッキの CTL の列にも、リストのタブ（ConcrntDeckColumn）を置く組み込みを SFC の木で確かめる
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@vue/compiler-sfc';
import { describe, expect, it } from 'vitest';

const filename = resolve(process.cwd(), 'src/ui/deck/tl-column.vue');
const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
const script = descriptor.scriptSetup?.content ?? '';
type Node = NonNullable<NonNullable<typeof descriptor.template>['ast']>['children'][number];

function find(tag: string): Extract<Node, { type: 1 }>[] {
	const found: Extract<Node, { type: 1 }>[] = [];
	const visit = (node: Node) => { if (node.type !== 1) return; if (node.tag === tag) found.push(node); node.children.forEach(visit); };
	descriptor.template!.ast!.children.forEach(visit);
	return found;
}

describe('旧デッキの CTL の列', () => {
	it('CTL の列は、タブつきの ConcrntDeckColumn を列の id つきで出す（ConcrntTimeline を直には出さない）', () => {
		expect(find('ConcrntTimeline')).toHaveLength(0);
		const [column] = find('ConcrntDeckColumn');
		expect(column.props.map(prop => prop.type === 7 ? `:${prop.arg?.type === 4 ? prop.arg.content : ''}=${prop.exp?.type === 4 ? prop.exp.content : ''}` : `${prop.name}`)).toEqual(expect.arrayContaining([
			':columnId=column.id', ':active=column.active !== false',
		]));
		expect(script).toContain("import('@/components/concrnt/ConcrntDeckColumn.vue')");
	});
});
