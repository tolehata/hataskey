/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

// 旗鯖fork(2026-12-07 UI V): 連合なしの確認は、投稿欄を埋め込んだ側の口（confirmLocalOnly）があればそれを待ち、
// なければ今までどおり os.actions のダイアログで聞く。「今後表示しない」はどちらでも本物の neverShowLocalOnlyInfo に書く。
const source = readFileSync(resolve(process.cwd(), 'src/components/MkPostForm.vue'), 'utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/)![1];
const ast = ts.createSourceFile('MkPostForm.ts', source, ts.ScriptTarget.Latest, true);
const toggleSource = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'toggleLocalOnly')?.getText(ast) ?? '';

type Answer = { canceled: true; result: undefined } | { canceled: false; result: 'ok' | 'neverShow' | 'cancel' };

async function toggle(o: { localOnly?: boolean; neverShow?: boolean; hook?: () => Promise<Answer>; dialog?: Answer } = {}) {
	const storage = new Map<string, string>();
	if (o.neverShow) storage.set('neverShowLocalOnlyInfo', 'true');
	const actions = vi.fn(async (_opts: { title: string; text: string; actions: { value: string; text: string }[] }) => o.dialog ?? { canceled: true, result: undefined });
	const localOnly = ref(o.localOnly ?? false);
	const context = {
		props: { confirmLocalOnly: o.hook },
		targetChannel: ref(null),
		visibility: ref('public'),
		localOnly,
		miLocalStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => { storage.set(k, v); } },
		os: { actions },
		i18n: { ts: { disableFederationConfirm: 'title', disableFederationConfirmWarn: 'warn', disableFederationOk: 'ok', neverShow: 'never', cancel: 'cancel' } },
		prefer: { s: { rememberNoteVisibility: false } },
		store: { set: vi.fn() },
		output: undefined as unknown as Promise<void>,
	};
	expect(toggleSource).not.toBe('');
	runInNewContext(ts.transpileModule(`${toggleSource}\noutput = toggleLocalOnly();`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, context);
	await context.output;
	return { localOnly: localOnly.value, actions, storage };
}

describe('post form local-only confirm hook', () => {
	it('asks with the standard dialog when no hook is given (other UIs keep the current behaviour)', async () => {
		const result = await toggle({ dialog: { canceled: false, result: 'ok' } });
		expect(result.actions).toHaveBeenCalledOnce();
		const opts = result.actions.mock.calls[0][0];
		expect(opts.title).toBe('title');
		expect(opts.text).toBe('warn');
		expect(opts.actions.map(a => [a.value, a.text])).toEqual([['ok', 'ok'], ['neverShow', 'ok (never)'], ['cancel', 'cancel']]);
		expect(result.localOnly).toBe(true);
	});

	it('waits for the hook instead of the dialog', async () => {
		const hook = vi.fn(async (): Promise<Answer> => ({ canceled: false, result: 'ok' }));
		const result = await toggle({ hook });
		expect(hook).toHaveBeenCalledOnce();
		expect(result.actions).not.toHaveBeenCalled();
		expect(result.localOnly).toBe(true);
		expect(result.storage.has('neverShowLocalOnlyInfo')).toBe(false);
	});

	it('stores the real neverShowLocalOnlyInfo when the hook answers never show', async () => {
		const result = await toggle({ hook: async () => ({ canceled: false, result: 'neverShow' }) });
		expect(result.localOnly).toBe(true);
		expect(result.storage.get('neverShowLocalOnlyInfo')).toBe('true');
	});

	it('keeps federation when the hook is canceled', async () => {
		const result = await toggle({ hook: async () => ({ canceled: true, result: undefined }) });
		expect(result.localOnly).toBe(false);
		expect(result.storage.has('neverShowLocalOnlyInfo')).toBe(false);
	});

	it('does not ask when turning federation back on, or after never show', async () => {
		const hook = vi.fn(async (): Promise<Answer> => ({ canceled: false, result: 'ok' }));
		const off = await toggle({ hook, localOnly: true });
		expect(off.localOnly).toBe(false);
		const never = await toggle({ hook, neverShow: true });
		expect(never.localOnly).toBe(true);
		expect(hook).not.toHaveBeenCalled();
		expect(off.actions).not.toHaveBeenCalled();
		expect(never.actions).not.toHaveBeenCalled();
	});
});
