/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import { computed, effectScope, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { useHatagoesBarCollapse } from '@/utility/hatagoes-bar-collapse.js';

const filename = 'src/components/hataskey3/Hk3App.vue';
const descriptor = parse(readFileSync(resolve(process.cwd(), filename), 'utf8'), { filename }).descriptor;
const setup = ts.createSourceFile(`${filename}.ts`, descriptor.scriptSetup!.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const names = ['path', 'isHataGoesPage', 'showRightPane', 'isHome', 'deckActive', 'rightPaneCollapsed', 'desktopColumns', 'railEdgeInset'];
const statements = setup.statements.filter(statement => ts.isVariableStatement(statement)
	&& statement.declarationList.declarations.some(declaration => ts.isIdentifier(declaration.name) && names.includes(declaration.name.text)));
const code = ts.transpileModule(`${statements.map(statement => statement.getText(setup)).join('\n')}\nreturn { isHataGoesPage, showRightPane, rightPaneCollapsed, desktopColumns, railEdgeInset };`, {
	compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;

describe('UI3 HataGoes desktop layout', () => {
	it('shows collapsed sidebars on HataGoes and restores the normal right pane after leaving', () => {
		const route = ref({ path: '/' });
		const saved = ref(false);
		const save = vi.fn((value: boolean) => { saved.value = value; });
		const bindings = {
			computed,
			useHatagoesBarCollapse,
			savedRightWidgetsCollapsed: saved,
			setRightWidgetsCollapsed: save,
			mainRouter: { currentRoute: route },
			width: ref(1440),
			RIGHT_PANE_MIN: 1200,
			DECK_MIN: 1200,
			deckMode: ref(false),
		};
		const scope = effectScope();
		const state = scope.run(() => new Function(...Object.keys(bindings), code)(...Object.values(bindings))) as {
			isHataGoesPage: ReturnType<typeof computed<boolean>>;
			showRightPane: ReturnType<typeof computed<boolean>>;
			rightPaneCollapsed: ReturnType<typeof ref<boolean>>;
			desktopColumns: ReturnType<typeof computed<string>>;
			railEdgeInset: ReturnType<typeof computed<string>>;
		};
		expect(state.desktopColumns.value).toBe('64px minmax(0, 1fr) 320px');
		route.value = { path: '/hatagoes' };
		expect(state.isHataGoesPage.value).toBe(true);
		expect(state.showRightPane.value).toBe(true);
		expect(state.desktopColumns.value).toBe('64px minmax(0, 1fr) 0px');
		state.rightPaneCollapsed.value = false;
		expect(state.desktopColumns.value).toBe('64px minmax(0, 1fr) 320px');
		state.rightPaneCollapsed.value = true;
		route.value = { path: '/hatask' };
		expect(state.showRightPane.value).toBe(true);
		expect(state.desktopColumns.value).toBe('64px minmax(0, 1fr) 320px');

		expect(save).not.toHaveBeenCalled();
		expect(state.railEdgeInset.value).toBe('0px');
		// HataGoes の外での開閉は、Hataskey UI と同じ端末の設定に残す。
		state.rightPaneCollapsed.value = true;
		expect(save).toHaveBeenCalledExactlyOnceWith(true);
		expect(state.railEdgeInset.value).toBe('24px');
		expect(state.desktopColumns.value).toBe('64px minmax(0, 1fr) 0px');

		const template = descriptor.template!.content;
		expect(template).not.toContain('v-if="!isHataGoesPage" data-hata-collapse-part');
		expect(template).toContain('<Hk3RightPane v-if="showRightPane" collapsible :collapsed="rightPaneCollapsed"');
		expect(template).toContain(':mode="isHataGoesPage ? \'full\' : workspaceMode"');
		scope.stop();
	});
});
