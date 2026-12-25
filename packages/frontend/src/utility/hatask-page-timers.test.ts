/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import { describe, expect, test, vi } from 'vitest';

// hatask.vue は読み込みが重いので、時計の休みに関わる文だけを取り出して動かす
const content = parse(readFileSync(resolve(process.cwd(), 'src/pages/hatask.vue'), 'utf8')).descriptor.scriptSetup!.content;
const page = ts.createSourceFile('hatask.ts', content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const statements = page.statements.map(statement => statement.getText(page)).filter(text => text.includes('hataskTimersIdle') || text.includes('setHataskTimersIdle'));

function setup(props: { embedded: boolean; paneActive: boolean }) {
	const hooks: Record<string, () => void> = {};
	let onPaneActive: (active: boolean) => void = () => {};
	const updateClock = vi.fn();
	// onMounted の中のタイマーも同じ旗を読むが、ここでは動かさない
	const source = statements.filter(text => !text.startsWith('onMounted(')).join('\n');
	const code = ts.transpileModule(`${source}\n({ idle: () => hataskTimersIdle });`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
	const state = runInNewContext(code, {
		props, updateClock,
		onDeactivated: (callback: () => void) => { hooks.deactivate = callback; },
		onActivated: (callback: () => void) => { hooks.activate = callback; },
		watch: (_source: unknown, callback: (active: boolean) => void) => { onPaneActive = callback; callback(props.paneActive); },
	}) as { idle: () => boolean };
	return { updateClock, idle: state.idle, activate: () => hooks.activate(), deactivate: () => hooks.deactivate(), setPaneActive: (active: boolean) => { props.paneActive = active; onPaneActive(active); } };
}

describe('Hatask の時計とひとことの休み', () => {
	test('離れている間は休み、戻ったら時計をすぐ合わせる', () => {
		const hatask = setup({ embedded: false, paneActive: false });
		hatask.activate();
		expect(hatask.idle()).toBe(false);
		expect(hatask.updateClock).not.toHaveBeenCalled();
		hatask.deactivate();
		expect(hatask.idle()).toBe(true);
		hatask.activate();
		expect(hatask.idle()).toBe(false);
		expect(hatask.updateClock).toHaveBeenCalledTimes(1);
	});

	test('外枠の中では、ペインが裏にある間も休む', () => {
		const hatask = setup({ embedded: true, paneActive: true });
		hatask.setPaneActive(false);
		expect(hatask.idle()).toBe(true);
		hatask.deactivate();
		hatask.activate();
		expect(hatask.idle()).toBe(true);
		hatask.setPaneActive(true);
		expect(hatask.idle()).toBe(false);
		expect(hatask.updateClock).toHaveBeenCalledTimes(1);
	});

	test('時計とひとことのタイマーは、休みの間は書き換えない', () => {
		expect(content).toContain('setInterval(() => { if (!hataskTimersIdle) updateClock(); }, 30000)');
		expect(content).toContain('setInterval(() => { if (!hataskTimersIdle) updateEyePhrase(); }, 10000)');
	});
});
