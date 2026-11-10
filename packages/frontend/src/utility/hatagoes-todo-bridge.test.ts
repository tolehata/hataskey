/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import { describe, expect, test, vi } from 'vitest';

const filename = resolve(process.cwd(), 'src/pages/hatask.vue');
const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
if (!descriptor.scriptSetup) throw new Error('Missing Hatask setup script');
const script = ts.createSourceFile(`${filename}.ts`, descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const registration = script.statements.find(statement => ts.isVariableStatement(statement)
	&& statement.declarationList.declarations.some(declaration => ts.isIdentifier(declaration.name) && declaration.name.text === 'unregisterHataGoes'));
if (!registration) throw new Error('Missing HataGoes owner registration');
const methods: ts.MethodDeclaration[] = [];

function visit(node: ts.Node): void {
	if (ts.isMethodDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'toggleTodo') methods.push(node);
	ts.forEachChild(node, visit);
}

visit(registration);
if (methods.length !== 1) throw new Error('Expected one HataGoes ToDo bridge method');
const code = ts.transpileModule(`({ ${methods[0].getText(script)} }).toggleTodo;`, {
	compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;

function fixture(readOnly = false) {
	const undo = [{ id: 'todo-1', text: '手紙を出す' }];
	const writer = vi.fn(async (_id: string) => undo);
	const registerCompletedUndo = vi.fn();
	const action = runInNewContext(code, {
		waitForGoesOwner: async () => true,
		plannerReadOnly: { value: readOnly },
		plannerMigrationReady: true,
		loadedKeys: new Set(['todos', 'events']),
		todos: { value: [{ id: 'todo-1' }] },
		toggleTodo: writer,
		registerCompletedUndo,
	}) as (id: string) => Promise<void>;
	return { action, writer, registerCompletedUndo, undo };
}

describe('HataGoes ToDo bridge', () => {
	test('rejects a read-only planner despite loaded records, without writing or adding undo', async () => {
		const view = fixture(true);
		await expect(view.action('todo-1')).rejects.toThrow('Hatask planner is not ready');
		expect(view.writer).not.toHaveBeenCalled();
		expect(view.registerCompletedUndo).not.toHaveBeenCalled();
	});

	test('waits for the writer before reporting success and registering its undo entries', async () => {
		const view = fixture();
		let finish: ((entries: typeof view.undo) => void) | undefined;
		view.writer.mockImplementationOnce(() => new Promise(resolveEntries => { finish = resolveEntries; }));
		const saving = view.action('todo-1');
		await vi.waitFor(() => expect(view.writer).toHaveBeenCalledExactlyOnceWith('todo-1'));
		expect(view.registerCompletedUndo).not.toHaveBeenCalled();
		if (!finish) throw new Error('ToDo writer did not start');
		finish(view.undo);
		await expect(saving).resolves.toBeUndefined();
		expect(view.registerCompletedUndo).toHaveBeenCalledExactlyOnceWith(view.undo);
	});

	test('propagates a writer rejection so the shell cannot count it as successful usage', async () => {
		const view = fixture();
		const failure = new Error('Planner conflict');
		view.writer.mockRejectedValueOnce(failure);
		await expect(view.action('todo-1')).rejects.toBe(failure);
		expect(view.writer).toHaveBeenCalledExactlyOnceWith('todo-1');
		expect(view.registerCompletedUndo).not.toHaveBeenCalled();
	});
});
