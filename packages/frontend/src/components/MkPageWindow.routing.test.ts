/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as ts from 'typescript';
import { describe, expect, test, vi } from 'vitest';
import { hatagoesInternalPath, hatagoesUrl } from '@/utility/hatagoes-navigation.js';

/** 窓のルーターを作るところだけを、実物のソースから取り出して動かす */
function windowRouter() {
	const source = readFileSync(resolve(process.cwd(), 'src/components/MkPageWindow.vue'), 'utf8');
	const from = source.indexOf('const windowRouter = createRouter(');
	const to = source.indexOf('const pageMetadata');
	if (from < 0 || to < from) throw new Error('Missing the window router');
	const code = ts.transpileModule(source.slice(from, to), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
	const push = vi.fn();
	const replace = vi.fn();
	const router = new Function('createRouter', 'props', 'hatagoesInternalPath', `${code}\nreturn windowRouter;`)(() => ({ pushByPath: push, replaceByPath: replace }), { initialPath: '/' }, hatagoesInternalPath) as { pushByPath: (path: string, flag?: string) => void; replaceByPath: (path: string) => void };
	return { router, push, replace };
}

describe('ページの窓のルーター', () => {
	test('窓の中のリンクから HataFeed・Hatask へ移るときも、統合した Hatask（シェル）で開く', () => {
		const { router, push, replace } = windowRouter();
		router.pushByPath('/hatafeed/abc', 'forcePage');
		router.replaceByPath('/hatask');
		expect(push).toHaveBeenLastCalledWith(hatagoesUrl('/hatafeed/abc'), 'forcePage');
		expect(replace).toHaveBeenLastCalledWith('/hatagoes');
		// 陽性対照：ほかの住所はそのまま
		router.pushByPath('/my/drive');
		router.replaceByPath(hatagoesUrl('/hatafeed'));
		expect(push).toHaveBeenLastCalledWith('/my/drive', undefined);
		expect(replace).toHaveBeenLastCalledWith(hatagoesUrl('/hatafeed'));
	});
});
