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

// 旗鯖fork(2026-12-07 UI V): 送れたあと、posted に作った投稿を載せ、標準の知らせ（返信しました・引用しました・編集しました）は
// 埋め込んだ側が suppressPostedToast で止めていなければ今までどおり出す。
const source = readFileSync(resolve(process.cwd(), 'src/components/MkPostForm.vue'), 'utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/)![1];
const ast = ts.createSourceFile('MkPostForm.ts', source, ts.ScriptTarget.Latest, true);
const findFunction = (name: string) => ast.statements.find((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === name);
const announceSource = findFunction('announcePosted')?.getText(ast) ?? '';

type Note = { id: string };

function announce(o: { suppress?: boolean; updateMode?: boolean; reply?: Note | null; renote?: Note | null; created?: Note | null } = {}) {
	const emit = vi.fn();
	const toast = vi.fn();
	const context = {
		props: { suppressPostedToast: o.suppress, updateMode: o.updateMode ?? false },
		emit,
		os: { toast },
		i18n: { ts: { noteEdited: 'edited', replied: 'replied', quoted: 'quoted' } },
		replyTargetNote: ref(o.reply ?? null),
		renoteTargetNote: ref(o.renote ?? null),
		createdNote: o.created ?? null,
	};
	expect(announceSource).not.toBe('');
	runInNewContext(ts.transpileModule(`${announceSource}\nannouncePosted(createdNote);`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, context);
	return { emit, toast };
}

describe('post form posted signal and toast', () => {
	it('shows the standard toast as today when the prop is not given', () => {
		expect(announce({ reply: { id: 'r' } }).toast.mock.calls).toEqual([['replied', 'reply']]);
		expect(announce({ renote: { id: 'q' } }).toast.mock.calls).toEqual([['quoted', 'quote']]);
		expect(announce({ updateMode: true }).toast.mock.calls).toEqual([['edited', 'edited']]);
		expect(announce().toast).not.toHaveBeenCalled();
	});

	it('does not show the standard toast when suppressPostedToast is set (the embedder announces it)', () => {
		expect(announce({ suppress: true, reply: { id: 'r' } }).toast).not.toHaveBeenCalled();
		expect(announce({ suppress: true, renote: { id: 'q' } }).toast).not.toHaveBeenCalled();
		expect(announce({ suppress: true, updateMode: true }).toast).not.toHaveBeenCalled();
	});

	it('emits posted with the created note, with or without the prop', () => {
		const note = { id: 'n1' };
		expect(announce({ created: note }).emit.mock.calls).toEqual([['posted', note]]);
		expect(announce({ suppress: true, created: note }).emit.mock.calls).toEqual([['posted', note]]);
		expect(announce().emit.mock.calls).toEqual([['posted', null]]);
	});

	it('the post flow hands the created note to announcePosted after notePosted', () => {
		const post = findFunction('post');
		expect(post).toBeDefined();
		const text = post!.getText(ast);
		const notePostedAt = text.indexOf("globalEvents.emit('notePosted', createdNote)");
		const announceAt = text.indexOf('announcePosted(createdNote)');
		expect(notePostedAt).toBeGreaterThan(-1);
		expect(announceAt).toBeGreaterThan(notePostedAt);
		// 送れたときの標準の知らせは announcePosted の中だけで出す（止める口を通らない知らせを残さない）
		expect(text).not.toContain("os.toast(i18n.ts.replied, 'reply')");
		expect(text).not.toContain("os.toast(i18n.ts.quoted, 'quote')");
	});
});
