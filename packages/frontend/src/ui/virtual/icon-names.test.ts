/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// UI V が名前だけで組み立てて使う Tabler の絵が、字形の抜き出し（packages/icons-subsetter）に拾われているかを見張る。
// 抜き出す側は packages/frontend/src/**/*.{ts,vue,js} の中の `ti-名前` という字だけを拾う。
// 名前を 'aperture' のように ti- なしで書いて ti ti-${名前} と組み立てると、どこにも ti-aperture と書かれていなければ、
// 本物の web では字形が入らず、絵が空白になる。ここで「使う名前」を集め、全部が「拾われる絵」に入っていることを確かめる。
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { CAPSULE_TIMELINES } from './logic/capsule-timeline.js';
import { NOTIFY_TABS } from './logic/notify-filter.js';
import { addItemsFor } from './logic/add-menu.js';
import { timelineTabs } from './logic/timeline-kinds.js';
import { pullPrompt } from './logic/pull-refresh.js';
import { defaultSideProfile } from './logic/side-studio.js';
import { PAGE_KINDS } from './logic/page-ring.js';

const SRC = resolve(process.cwd(), 'src');
const UIV = resolve(SRC, 'ui/virtual');

const isTest = (file: string) => /\.test\.(ts|js)$/.test(file);

/**
 * 名前を組み立てる所のファイルの中の字を拾うとき、絵ではないのに Tabler に同じ名前があるだけの字（クラス名・イベント名・種類の名前など）。
 * ここに無い字で、Tabler にある名前が絵の名前として使われていれば、拾われる絵に入っているかを確かめる
 */
const NOT_ICONS = new Set([
	'ti-glass', 'ti-pick', 'ti-label', 'ti-function', 'ti-wheel', 'ti-focus', 'ti-frame', 'ti-details',
	'ti-switch', 'ti-report', 'ti-separator', 'ti-pill', 'ti-click',
]);

function walk(dir: string, out: string[] = []): string[] {
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) walk(path, out);
		else if (/\.(ts|vue|js)$/.test(name)) out.push(path);
	}
	return out;
}

/** Tabler の字形の CSS から、定義済みのクラス名を読み出す（SettingsDestinationIcons.test.ts と同じ読み方） */
function tablerIconNames(): Set<string> {
	const root = resolve(process.cwd(), '../../node_modules/.pnpm');
	const pkg = readdirSync(root).find(name => name.startsWith('@tabler+icons-webfont@'));
	if (pkg == null) throw new Error('tabler icons webfont package not found');
	const css = readFileSync(resolve(root, pkg, 'node_modules/@tabler/icons-webfont/dist/tabler-icons.css'), 'utf8');
	return new Set([...css.matchAll(/\.(ti-[a-z0-9-]+):{1,2}before/gu)].map(match => match[1]));
}

/** 抜き出す側と同じ決まりで「拾われる絵」を集める（実在する名前だけが字形に入る） */
function pickedIcons(tabler: Set<string>): Set<string> {
	const picked = new Set<string>();
	// 抜き出す側は試しのファイルも読むが、試しの中の字で守られた気にならないよう、ここでは試しを除いて数える
	for (const file of walk(SRC).filter(f => !isTest(f))) {
		for (const m of readFileSync(file, 'utf8').matchAll(/ti-[a-z0-9-]+/g)) {
			if (tabler.has(m[0])) picked.add(m[0]);
		}
	}
	return picked;
}

const plain = (name: string) => `ti-${name.replace(/^ti ti-/, '').replace(/^ti-/, '')}`;

/** UI V が使う絵の名前（ti-名前の形）。出どころごとに集める */
function usedIcons(tabler: Set<string>): Map<string, Set<string>> {
	const used = new Map<string, Set<string>>();
	const add = (name: unknown, from: string) => {
		if (typeof name !== 'string' || name === '') return;
		const key = plain(name);
		if (NOT_ICONS.has(key)) return;
		const set = used.get(key) ?? new Set<string>();
		set.add(from);
		used.set(key, set);
	};

	// 移した logic の表：import して取る
	for (const t of CAPSULE_TIMELINES) add(t.icon, 'logic/capsule-timeline');
	for (const t of NOTIFY_TABS) add(t.icon, 'logic/notify-filter');
	for (const kind of Object.keys(PAGE_KINDS)) for (const i of addItemsFor(kind)) add(i.icon, 'logic/add-menu');
	for (const t of timelineTabs()) add(t.icon, 'logic/timeline-kinds');
	for (const phase of ['pull', 'ready', 'refreshing']) add(pullPrompt(phase).icon, 'logic/pull-refresh');
	for (const node of defaultSideProfile().nodes as Array<{ icon?: string; children?: Array<{ icon?: string }> }>) {
		for (const child of node.children ?? [node]) add(child.icon, 'logic/side-studio');
	}

	const files = walk(UIV).concat(resolve(SRC, 'ui/virtual.vue')).filter(f => !isTest(f) && !f.endsWith('icon-names.ts'));
	for (const file of files) {
		const text = readFileSync(file, 'utf8');
		const rel = file.slice(SRC.length + 1);
		// icon: '名前'・iconButton('名前', …)
		for (const m of text.matchAll(/\bicon\s*:\s*(['"])([a-z][a-z0-9-]*|ti ti-[a-z0-9-]+)\1/g)) add(m[2], rel);
		for (const m of text.matchAll(/\biconButton\(\s*'([a-z][a-z0-9-]*)'/g)) add(m[1], rel);
		// 名前を組み立てる所（ti-${…}）や、絵を受ける部品（VMenuBand・VMenuToggle・iconMap）を持つファイルの、実在する名前の字
		if (/ti-\$\{|VMenuBand|VMenuToggle|iconMap|icons\??:/.test(text)) {
			for (const m of text.matchAll(/(['"`])([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\1/g)) {
				if (tabler.has(`ti-${m[2]}`)) add(m[2], rel);
			}
		}
	}
	return used;
}

describe('UI V が名前だけで組み立てる絵は、字形の抜き出しに拾われる', () => {
	const tabler = tablerIconNames();
	const used = usedIcons(tabler);
	const picked = pickedIcons(tabler);

	test('集めた名前は、Tabler に本当にある名前だけである（ない名前は空白になる）', () => {
		expect(used.size).toBeGreaterThan(40);
		const unknown = [...used.entries()].filter(([name]) => !tabler.has(name)).map(([name, from]) => `${name} (${[...from].join(', ')})`);
		expect(unknown).toEqual([]);
	});

	test('設定の画質の絵（aperture・shadow・plant）を含め、使う名前が全部拾われる', () => {
		for (const name of ['ti-aperture', 'ti-shadow', 'ti-plant']) expect(used.has(name), name).toBe(true);
		const missing = [...used.entries()].filter(([name]) => !picked.has(name)).map(([name, from]) => `${name} (${[...from].join(', ')})`);
		expect(missing).toEqual([]);
	});
});
