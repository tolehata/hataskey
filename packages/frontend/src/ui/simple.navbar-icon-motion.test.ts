/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@vue/compiler-sfc';
import { describe, expect, it } from 'vitest';

const filename = 'src/ui/simple.vue';
const descriptor = parse(readFileSync(resolve(process.cwd(), filename), 'utf8'), { filename }).descriptor;
type Root = NonNullable<NonNullable<typeof descriptor.template>['ast']>;
type Child = Root['children'][number];
type Element = Extract<Child, { type: 1 }>;

function all(root: Root | Child, predicate: (node: Element) => boolean): Element[] {
	const found: Element[] = [];

	function visit(node: Root | Child) {
		if (node.type === 1 && predicate(node)) found.push(node);
		if ('children' in node && Array.isArray(node.children)) node.children.forEach(child => visit(child as Child));
	}

	visit(root);
	return found;
}

function prop(node: Element, name: string): string | undefined {
	const value = node.props.find(item => item.type === 6 ? item.name === name : item.name === 'bind' && item.arg?.type === 4 && item.arg.content === name);
	return value?.type === 6 ? value.value?.content : value?.exp?.type === 4 ? value.exp.content : undefined;
}

function click(node: Element): string | undefined {
	const value = node.props.find(item => item.type === 7 && item.name === 'on' && item.arg?.type === 4 && item.arg.content === 'click');
	return value?.type === 7 && value.exp?.type === 4 ? value.exp.content : undefined;
}

const root = descriptor.template!.ast!;
const hasClass = (node: Element, name: string) => prop(node, 'class')?.includes(`$style.${name}`) ?? false;
const areas = [
	...all(root, node => hasClass(node, 'topPillTabs')),
	...all(root, node => hasClass(node, 'bottomBar')),
];
const buttons = areas.flatMap(area => all(area, node => node.tag === 'button'));
const motionArgs = (node: Element) => /playNavbarIconMotion\(\$event, (.+?), (.+?)\);/.exec(click(node) ?? '');

describe('Hataskey UI の上下のナビバーのアイコンの動き', () => {
	it('上のタブと下のナビバーのボタンは、ナビバー用の動きを呼ぶ', () => {
		expect(areas.length).toBeGreaterThanOrEqual(3);
		for (const button of buttons) {
			// 検索のボタンは、虫眼鏡と × の入れ替わりがそのまま動きになるので、アイコンの動きを重ねない
			if (button.props.some(item => item.type === 6 && item.name === 'data-navbar-search-toggle')) continue;
			expect(click(button), prop(button, 'class')).not.toMatch(/playSimpleNavMotion/);
			expect(motionArgs(button), click(button)).not.toBeNull();
		}
	});

	it('選んでいるかの判定を、選んだボタンの丸と同じ式で渡す', () => {
		const expected: Record<string, string> = {
			highlights: 'highlightsOpen',
			'item.id': '!highlightsOpen && !isCollectionTimelinePage && tab === item.id',
			ohtl: "!highlightsOpen && !isCollectionTimelinePage && tab === 'ohtl'",
			oltl: "!highlightsOpen && !isCollectionTimelinePage && tab === 'oltl'",
			ctl: '!highlightsOpen && !isCollectionTimelinePage && isConcrntTab',
			channel: 'isChannelPage',
			home: 'isHomeTL', notifications: 'isNotifPage',
			hatagoes: 'isHataGoesPage && !isHataFeedPage', hatafeed: 'isHataFeedPage',
		};
		for (const [key, active] of Object.entries(expected)) {
			const button = buttons.find(node => (prop(node, 'data-top-tab') ?? prop(node, 'data-bottom-nav')) === key);
			expect(button, key).toBeDefined();
			expect(motionArgs(button!)?.[2], key).toBe(active);
		}
		const list = buttons.find(node => /openPreferredList\(\)/.test(click(node) ?? ''));
		const antenna = buttons.find(node => /openPreferredAntenna\(\)/.test(click(node) ?? ''));
		expect(motionArgs(list!)?.[2]).toBe('isListTimelinePage');
		expect(motionArgs(antenna!)?.[2]).toBe('isAntennaTimelinePage');
	});

	it('≡・投稿・ウィジェット・リストとアンテナの切り替えと設定は、選ぶボタンではないとして null を渡す', () => {
		const actions = buttons.filter(node => /simpleDrawerShowing = true|onPostClick\(\)|onExtPostClick\(\)|widgetsShowing = true|toggleTimelinePicker\(|openActiveCollectionSettings\(/.test(click(node) ?? ''));
		expect(actions.length).toBeGreaterThanOrEqual(9);
		for (const button of actions) expect(motionArgs(button)?.[2], click(button)).toBe('null');
	});

	it('外部 TL のバーの通知は、選ばれる印がないので選ぶ前として渡す', () => {
		const external = buttons.find(node => /goToExternalNotifications\(\)/.test(click(node) ?? ''));
		expect(motionArgs(external!)?.[2]).toBe('false');
	});
});
