/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import type { ComputedRef } from 'vue';
import { createPostSendDelayController } from '@/utility/post-send-delay.js';

// 旗鯖fork(2026-12-07 UI V): 送っている途中か（busy）を外に見せる口。埋め込んだ側（UI V の浮かぶ投稿欄・入力バー）は、この間は投稿欄を外さない・作り直さない。
// 送りの待ち（数え）の間は posting がまだ立たず本文の欄も押せるが、外すと onUnmounted の postDelay.dispose() が送りを取り消すので、数えの間も busy にする。
const source = readFileSync(resolve(process.cwd(), 'src/components/MkPostForm.vue'), 'utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/)![1];
const ast = ts.createSourceFile('MkPostForm.ts', source, ts.ScriptTarget.Latest, true);

function findConst(name: string) {
	for (const node of ast.statements) {
		if (!ts.isVariableStatement(node)) continue;
		for (const d of node.declarationList.declarations) {
			if (ts.isIdentifier(d.name) && d.name.text === name) return d;
		}
	}
	return null;
}

const findFunction = (name: string) => ast.statements.find((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === name);

/** 本物の busy の式を、本物の送りの待ち（createPostSendDelayController）と状態の ref で動かす */
function realBusy() {
	const decl = findConst('busy');
	expect(decl?.initializer).toBeDefined();
	const state = {
		posting: ref(false),
		posted: ref(false),
		submitMotionState: ref('idle'),
		postDelay: createPostSendDelayController(),
		uploader: { uploading: ref(false) },
	};
	const context: Record<string, unknown> = { computed, ...state, result: null };
	runInNewContext(ts.transpileModule(`result = ${decl!.initializer!.getText(ast)};`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, context);
	return { ...state, busy: context.result as ComputedRef<boolean> };
}

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe('post form busy state (the embedder keeps the form mounted while it is true)', () => {
	it('is false while idle', () => {
		expect(realBusy().busy.value).toBe(false);
	});

	it('covers the send-delay countdown, while posting is still false (closing then would cancel the send)', async () => {
		const s = realBusy();
		// 本物の post() と同じ順：数えの印を出してから、送りの待ちに入る
		s.submitMotionState.value = 'countdown';
		const shouldSend = s.postDelay.begin(5);
		expect(s.postDelay.active.value).toBe(true);
		expect(s.posting.value).toBe(false);
		expect(s.busy.value).toBe(true);
		vi.advanceTimersByTime(2500);
		expect(s.busy.value).toBe(true);
		// 数えが終わった瞬間（postDelay.active が下りてから、同じ続きの中で posting が立つまで）も途切れない
		vi.advanceTimersByTime(2600);
		expect(s.postDelay.active.value).toBe(false);
		expect(s.busy.value).toBe(true);
		await expect(shouldSend).resolves.toBe(true);
		s.posting.value = true;
		s.submitMotionState.value = 'sending';
		expect(s.busy.value).toBe(true);
	});

	it('stays true through sending and the posted mark, and ends when posting ends', () => {
		const s = realBusy();
		s.posting.value = true;
		expect(s.busy.value).toBe(true);
		s.posted.value = true;
		s.submitMotionState.value = 'success';
		expect(s.busy.value).toBe(true);
		// 送れたあと：印を下ろしてから（clear）、次の間合いで posting を下ろす
		s.posted.value = false;
		s.submitMotionState.value = 'idle';
		expect(s.busy.value).toBe(true);
		s.posting.value = false;
		expect(s.busy.value).toBe(false);
	});

	it('ends when the countdown is cancelled with the real cancel control', async () => {
		const s = realBusy();
		s.submitMotionState.value = 'countdown';
		const shouldSend = s.postDelay.begin(5);
		expect(s.busy.value).toBe(true);
		s.postDelay.cancel();
		await expect(shouldSend).resolves.toBe(false);
		s.submitMotionState.value = 'idle';
		expect(s.busy.value).toBe(false);
	});

	it('covers uploading attachments (post() uploads them before the countdown; unmounting aborts them)', () => {
		const s = realBusy();
		s.uploader.uploading.value = true;
		expect(s.busy.value).toBe(true);
		s.uploader.uploading.value = false;
		expect(s.busy.value).toBe(false);
	});

	it('the real post flow sets the countdown mark before waiting and raises posting right after it (the busy formula relies on this order)', () => {
		const text = findFunction('post')!.getText(ast);
		const markAt = text.indexOf("submitMotionState.value = 'countdown'");
		const beginAt = text.indexOf('await postDelay.begin(');
		const postingAt = text.indexOf('posting.value = true');
		expect(markAt).toBeGreaterThan(-1);
		expect(beginAt).toBeGreaterThan(markAt);
		expect(postingAt).toBeGreaterThan(beginAt);
		// 数えの続きから posting が立つまでの間に、ほかの await を挟まない
		expect(text.slice(beginAt + 'await postDelay.begin('.length, postingAt)).not.toContain('await ');
		// 本文の欄が押せなくなるのは posting・posted の間だけ（数えの間は押せる。だから本文の欄では見分けられない）
		expect(readFileSync(resolve(process.cwd(), 'src/components/MkPostForm.vue'), 'utf8')).toContain(':disabled="posting || posted"');
	});

	it('is exposed to the embedder (defineExpose)', () => {
		let names: string[] = [];
		const visit = (node: ts.Node) => {
			if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'defineExpose') {
				const arg = node.arguments[0];
				if (arg && ts.isObjectLiteralExpression(arg)) names = arg.properties.map(p => p.name?.getText(ast) ?? '');
			}
			ts.forEachChild(node, visit);
		};
		visit(ast);
		expect(names).toContain('busy');
		// 今までの口はそのまま
		expect(names).toEqual(expect.arrayContaining(['clear', 'abortUploader', 'canClose']));
	});
});
