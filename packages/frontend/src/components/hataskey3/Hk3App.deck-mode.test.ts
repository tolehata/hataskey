/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import { computed, effectScope, nextTick, ref, watch } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hk3DeckMode, setHk3DeckMode } from '@/utility/hatasaba-device-prefs.js';

// Hk3App.vue は部品が多いので、デッキ表示に関わる文だけを取り出して動かす（Hk3App.side-nav.test.ts と同じ）
const filename = 'src/components/hataskey3/Hk3App.vue';
const setup = ts.createSourceFile(`${filename}.ts`, parse(readFileSync(resolve(process.cwd(), filename), 'utf8'), { filename }).descriptor.scriptSetup!.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const names = ['deckMode', 'deckActive', 'switching', 'switchMode', 'composeWindowOpen'];
const statements = setup.statements.filter(statement => {
	if (ts.isFunctionDeclaration(statement)) return names.includes(statement.name?.text ?? '');
	if (ts.isVariableStatement(statement)) return statement.declarationList.declarations.some(item => ts.isIdentifier(item.name) && names.includes(item.name.text));
	return ts.isExpressionStatement(statement) && statement.getText(setup).startsWith('watch(deckMode');
});
const code = ts.transpileModule(`${statements.map(statement => statement.getText(setup)).join('\n')}\nreturn { deckActive, switchMode, composeWindowOpen };`, {
	compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;

const cleanups: (() => void)[] = [];

function mount({ home = true, width = 1600 } = {}) {
	const isHome = ref(home);
	const sidePageSession = ref(!home);
	const sidePage = { expanded: ref(!home) };
	const bindings = { ref, computed, watch, nextTick, hk3DeckMode, setHk3DeckMode, isHome, width: ref(width), DECK_MIN: 900, sidePageSession, sidePage, rootEl: ref(null), reduceMotion: () => true };
	const scope = effectScope();
	const state = scope.run(() => new Function(...Object.keys(bindings), code)(...Object.values(bindings))) as {
		deckActive: { value: boolean }; switchMode: (deck: boolean) => Promise<void>; composeWindowOpen: { value: boolean };
	};
	cleanups.push(() => scope.stop());
	return { ...state, isHome, sidePageSession, sidePage };
}

beforeEach(() => setHk3DeckMode(false));
afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	vi.restoreAllMocks();
	window.localStorage.clear();
});

describe('UI S のデッキ表示', () => {
	it('設定で変えると、開いている画面がデッキになり、戻すと投稿の窓も閉じる', async () => {
		const view = mount();
		expect(view.deckActive.value).toBe(false);
		setHk3DeckMode(true);
		expect(view.deckActive.value).toBe(true);
		expect(window.localStorage.getItem('hataskeyUi3DeckMode')).toBe('true');
		await nextTick();
		view.composeWindowOpen.value = true;
		setHk3DeckMode(false);
		await nextTick();
		expect(view.deckActive.value).toBe(false);
		expect(view.composeWindowOpen.value).toBe(false);
	});

	it('設定のページを横に並べているときにデッキにすると、並べた状態を解く', async () => {
		const view = mount({ home: false });
		setHk3DeckMode(true);
		await nextTick();
		expect([view.sidePageSession.value, view.sidePage.expanded.value]).toEqual([false, false]);
		const narrow = mount({ home: false, width: 400 });
		setHk3DeckMode(false);
		await nextTick();
		setHk3DeckMode(true);
		await nextTick();
		expect(narrow.sidePageSession.value).toBe(true);
	});

	it('画面のボタンで切り替えると、設定の値も変わる', async () => {
		const view = mount();
		await view.switchMode(true);
		expect(hk3DeckMode.value).toBe(true);
		expect(window.localStorage.getItem('hataskeyUi3DeckMode')).toBe('true');
		view.composeWindowOpen.value = true;
		await view.switchMode(false);
		expect(view.composeWindowOpen.value).toBe(false);
		expect(window.localStorage.getItem('hataskeyUi3DeckMode')).toBe('false');
	});
});
