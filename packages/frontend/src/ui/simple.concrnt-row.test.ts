/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: CTL を開いている間だけ上部ナビバーを 2 段にし、TL の始まりを下げる組み込みを、SFC の木で確かめる
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

const filename = resolve(process.cwd(), 'src/ui/simple.vue');
const descriptor = parse(readFileSync(filename, 'utf8'), { filename }).descriptor;
if (!descriptor.template?.ast || !descriptor.scriptSetup) throw new Error('Missing simple UI SFC');
const setup = ts.createSourceFile('simple.ts', descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const style = descriptor.styles.map(block => block.content).join('\n');
type RootNode = NonNullable<NonNullable<typeof descriptor.template>['ast']>;
type ChildNode = RootNode['children'][number];
type ElementNode = Extract<ChildNode, { type: 1 }>;

const squash = (text: string | undefined) => text?.replace(/\s+/g, '') ?? '';

function attr(node: ElementNode, name: string): string | undefined {
	for (const item of node.props) {
		if (item.type === 6 && item.name === name) return item.value?.content ?? '';
		if (item.type === 7) {
			if ((name === 'v-if' && item.name === 'if') || (name === 'v-show' && item.name === 'show')) return item.exp?.type === 4 ? item.exp.content : undefined;
			if (item.name === 'bind' && item.arg?.type === 4 && item.arg.content === name) return item.exp?.type === 4 ? item.exp.content : undefined;
			if (item.name === 'on' && item.arg?.type === 4 && `@${item.arg.content}` === name) return item.exp?.type === 4 ? item.exp.content : undefined;
		}
	}
	return undefined;
}

function walk(root: RootNode | ElementNode, visit: (node: ElementNode, parent: RootNode | ElementNode) => void) {
	for (const child of root.children) {
		if (child.type !== 1) continue;
		visit(child, root);
		walk(child, visit);
	}
}

function findAll(predicate: (node: ElementNode) => boolean): ElementNode[] {
	const found: ElementNode[] = [];
	walk(descriptor.template!.ast!, node => { if (predicate(node)) found.push(node); });
	return found;
}

const byClass = (cls: string) => (node: ElementNode) => new RegExp(`\\$style\\.${cls}(?![A-Za-z0-9_])`).test(attr(node, 'class') ?? '');
const contains = (root: ElementNode, target: ElementNode) => { let found = false; walk(root, node => { if (node === target) found = true; }); return found; };

function initializer(name: string): string {
	for (const statement of setup.statements) {
		if (!ts.isVariableStatement(statement)) continue;
		for (const declaration of statement.declarationList.declarations) {
			if (ts.isIdentifier(declaration.name) && declaration.name.text === name) return declaration.initializer?.getText(setup) ?? '';
		}
	}
	throw new Error(`Missing ${name}`);
}

/** `.name { ... padding-top: X }` の X（最初の 1 つ）。 */
function paddingTop(selector: string): string {
	const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return style.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{[^}]*padding-top:\\s*([^;}]+)`))?.[1]?.trim() ?? '';
}

describe('CTL を開いている間の 2 段目', () => {
	it('2 段目は CTL を開いていて、ページやデッキを出していないときだけ', () => {
		const shown = squash(initializer('concrntRowShown'));
		for (const part of ['showCTL.value', 'isConcrntTab.value', '!isPageView.value', '!deckActive.value', '!highlightsOpen.value']) expect(shown).toContain(squash(part));
	});

	it('コンカレにつながっていない間は 2 段目を出さない（つなぐ案内などの画面はそのまま）', () => {
		expect(squash(initializer('concrntRowShown'))).toContain(squash("concrntState.status === 'connected'"));
	});

	it('保存した選びが一覧に無いときは、ホームのタブを選んだものとして渡す（一覧を読む前は選びのまま）', () => {
		const [row] = findAll(node => node.tag === 'ConcrntCtlRow');
		expect(attr(row, 'selected')).toBe('concrntRowSelected');
		expect(squash(initializer('concrntRowSelected'))).toBe(squash('computed(() => !concrntListState.uri || (concrntListState.ready && !concrntListState.items.some(list => list.uri === concrntListState.uri)) ? null : concrntListState.uri)'));
	});

	it('2 段目は 1 段目のタブと同じピルの中、タブのすぐ下に出る（1 段目と一緒に隠れる）', () => {
		const [nav] = findAll(byClass('topPillNav'));
		const [row] = findAll(node => node.tag === 'ConcrntCtlRow');
		expect(row).toBeTruthy();
		expect(attr(row, 'v-if')).toBe('concrntRowShown');
		expect(contains(nav, row)).toBe(true);
		expect(attr(nav, 'data-concrnt-row')).toBe('concrntRowShown');
		expect(attr(row, 'class')).toBe('$style.concrntRow');
		for (const name of ['lists', 'pins', 'selected', 'fresh', 'pendingCount', 'openPanel']) expect(attr(row, name)).toBeTruthy();
		expect(attr(row, '@select')).toBeTruthy();
		expect(attr(row, '@toggle')).toBeTruthy();
	});

	it('CTL の TL は、2 段目が出ている間だけ始まりを下げる（クラス名で確かめる）', () => {
		const [timeline] = findAll(node => node.tag === 'ConcrntTimeline');
		const container = findAll(node => node.children.some(child => child.type === 1 && child === timeline))[0];
		expect(attr(container, 'class') ?? '').toMatch(/\$style\.timelineContainer\b/);
		expect(squash(attr(container, 'class'))).toContain(squash('[$style.timelineContainerConcrntRow]: concrntRowShown'));
		const px = (value: string) => Number(value.match(/(\d+)px/)?.[1]);
		const base = px(paddingTop('.desktopLayout .timelineContainer'));
		const lowered = px(paddingTop('.desktopLayout .timelineContainerConcrntRow'));
		expect(base).toBe(56);
		expect(lowered).toBeGreaterThan(base + 40);
		expect(paddingTop('.timelineContainerConcrntRow')).toContain('env(safe-area-inset-top');
	});

	it('ナビバーの 2 段目があるので、TL の中のリスト選びと道具の列は出さない', () => {
		const [timeline] = findAll(node => node.tag === 'ConcrntTimeline');
		expect(timeline.props.some(item => item.type === 6 && item.name === 'listsInNavbar')).toBe(true);
	});

	it('リストを編集の板は 2 段目のリストのボタンで開き、閉じる知らせで閉じる', () => {
		const [editor] = findAll(node => node.tag === 'ConcrntListEditor');
		expect(editor).toBeTruthy();
		expect(squash(attr(editor, 'v-if'))).toContain(squash("concrntPanel === 'lists'"));
		expect(attr(editor, '@close')).toBeTruthy();
		expect(attr(editor, '@open')).toBeTruthy();
	});

	it('絵文字パックの板は 2 段目の絵文字のボタンで開き、リストの板と同じ所に出て、閉じる知らせで閉じる', () => {
		const [panel] = findAll(node => node.tag === 'ConcrntEmojiPackPanel');
		const [editor] = findAll(node => node.tag === 'ConcrntListEditor');
		expect(panel).toBeTruthy();
		const shown = squash(attr(panel, 'v-if'));
		expect(shown).toContain(squash("concrntPanel === 'emoji'"));
		expect(shown).toContain('concrntRowShown');
		// リストの板とは同時に出ない（Esc を両方が受けない）。
		expect(squash(attr(editor, 'v-if'))).not.toContain("'emoji'");
		expect(attr(panel, 'class')).toBe(attr(editor, 'class'));
		expect(squash(attr(panel, '@closed'))).toBe(squash('concrntPanel = null'));
	});

	it('1 段目の CTL の印は、つなぎ直している・取りに行っている間だけ点を出す', () => {
		const [ctl] = findAll(node => node.tag === 'button' && (attr(node, 'data-concrnt-active') ?? '') !== '');
		const dots = findAll(node => (attr(node, 'data-concrnt-realtime') ?? '') !== '' || node.props.some(item => item.type === 6 && item.name === 'data-concrnt-realtime'));
		expect(dots).toHaveLength(1);
		expect(contains(ctl, dots[0])).toBe(true);
		expect(squash(attr(dots[0], 'v-if'))).toBe(squash('concrntRealtimeDegraded'));
		expect(squash(initializer('concrntRealtimeDegraded'))).toBe(squash("computed(() => concrntState.realtime === 'reconnecting' || concrntState.realtime === 'polling')"));
	});
	it('探すは 2 段目の「探す」で開き、CTL の TL の場所（同じ入れ物）に出る。開いている間 TL は隠して止める', () => {
		const [explore] = findAll(node => node.tag === 'ConcrntExplore');
		const [timeline] = findAll(node => node.tag === 'ConcrntTimeline');
		expect(explore).toBeTruthy();
		const shown = squash(attr(explore, 'v-if'));
		expect(shown).toContain(squash("concrntPanel === 'explore'"));
		expect(shown).toContain('concrntRowShown');
		const container = findAll(node => node.children.some(child => child === timeline))[0];
		expect(container.children.some(child => child === explore)).toBe(true);
		expect(squash(attr(timeline, 'v-show'))).toContain(squash("concrntPanel !== 'explore'"));
		expect(squash(attr(timeline, 'active'))).toContain(squash("concrntPanel !== 'explore'"));
		for (const name of ['@close', '@openCommunity', '@editLists']) expect(attr(explore, name)).toBeTruthy();
		expect(squash(attr(explore, '@close'))).toBe(squash('concrntPanel = null'));
	});

	it('プロフィールからの探すの頼みは、CTL に移れなかったらその場で捨てる（あとで CTL を開いたときに出てこない）', () => {
		const source = squash(descriptor.scriptSetup!.content);
		const start = source.indexOf(squash('watch([concrntExploreRequest'));
		expect(start).toBeGreaterThanOrEqual(0);
		const body = source.slice(start, source.indexOf('});', start));
		// ページを見ている間（移る前）だけ待ち、移ったら先に頼みを消してから、出せるかを見る。
		expect(body).toContain(squash('if (!request || page) return;'));
		const cleared = body.indexOf(squash('concrntExploreRequest.value = null'));
		const gate = body.indexOf(squash('if (!concrntRowShown.value) return;'));
		expect(cleared).toBeGreaterThanOrEqual(0);
		expect(gate).toBeGreaterThan(cleared);
		expect(body.slice(0, cleared)).not.toContain(squash("switchTab('ctl'); return;"));
	});

	it('開いたコミュニティは CTL の TL に渡し、2 段目に仮のタブとして渡す', () => {
		const [timeline] = findAll(node => node.tag === 'ConcrntTimeline');
		const [row] = findAll(node => node.tag === 'ConcrntCtlRow');
		expect(squash(attr(timeline, 'communityUri'))).toContain('concrntCommunity');
		expect(attr(timeline, '@communitySearch')).toBeTruthy();
		expect(attr(row, 'community')).toBeTruthy();
		// CTL のタブを離れたら、仮のコミュニティは消える（ピン留めしていないので開いている間だけ）。
		expect(descriptor.scriptSetup!.content).toMatch(/watch\(isConcrntTab,[^\n]*concrntCommunity\.value = null/);
	});
});
