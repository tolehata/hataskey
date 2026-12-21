/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { beforeEach, describe, expect, it } from 'vitest';
import { computed, ref, shallowRef } from 'vue';
import type { Ref } from 'vue';

// 旗鯖fork(2026-12-07 UI V): 同じ鍵の下書きを 2 つの投稿欄が使うとき（UI V の浮かぶ投稿欄と入力バー、送りの待ちで残る投稿欄と開き直した投稿欄）、
// 送れた方の後片付け（clear と deleteDraft）が、あとからほかの投稿欄が書いた下書きを消さない。
// 本物の投稿欄は重いので組み立てず、下書きの所（draftKey・draftStamp・saveDraft・deleteDraft・作ったときに戻す所）だけを取り出して動かす。
const source = readFileSync(resolve(process.cwd(), 'src/components/MkPostForm.vue'), 'utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/)![1];
const ast = ts.createSourceFile('MkPostForm.ts', source, ts.ScriptTarget.Latest, true);
const pick = (match: (node: ts.Node) => boolean) => {
	let found = '';
	const visit = (node: ts.Node) => {
		if (!found && match(node)) found = node.getText(ast);
		ts.forEachChild(node, visit);
	};
	visit(ast);
	expect(found).not.toBe('');
	return found;
};
const declares = (name: string) => (n: ts.Node) => ts.isVariableStatement(n) && n.declarationList.declarations.some(d => d.name.getText(ast) === name);
const code = [
	pick(declares('draftKey')),
	pick(declares('draftStamp')),
	pick(n => ts.isFunctionDeclaration(n) && n.name?.text === 'saveDraft'),
	pick(n => ts.isFunctionDeclaration(n) && n.name?.text === 'deleteDraft'),
].join('\n');
const restoreCode = pick(n => ts.isIfStatement(n) && n.expression.getText(ast).startsWith('props.restoreDraft !== false'));
const compiled = ts.transpileModule(`${code}\noutput = { saveDraft, deleteDraft, restore() {\n${restoreCode}\n} };`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const FIELDS = ['text', 'useCw', 'cw', 'disableRightClick', 'aiUsage', 'effectiveAiUsage', 'saveToDraft', 'visibility', 'localOnly', 'files', 'poll', 'event', 'quoteId', 'reactionAcceptance', 'scheduledAt', 'autoRenote', 'scheduledNoteDelete', 'deliveryTargets'];
const storage = new Map<string, string>();
const stored = () => JSON.parse(storage.get('drafts') ?? '{}') as Record<string, { stamp?: string; data: { text: string } }>;

/** 本物の投稿欄 1 つ分の下書きの所（ふつうのノートの鍵 note:me） */
function form(o: { restoreDraft?: boolean; instant?: boolean } = {}) {
	const refs = Object.fromEntries(FIELDS.map(k => [k, ref<unknown>(null)])) as Record<string, Ref<unknown>>;
	refs.text.value = '';
	const posting = ref(false);
	const context: Record<string, unknown> = {
		props: { restoreDraft: o.restoreDraft ?? true, instant: o.instant ?? false, mock: false },
		computed, $i: { id: 'me' }, posting,
		targetChannel: shallowRef(null), replyTargetNote: shallowRef(null), renoteTargetNote: shallowRef(null),
		miLocalStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => { storage.set(k, v); } },
		visibleRecipients: { userIds: ref([]), load: () => {} },
		parseAutoRenoteOptions: (v: unknown) => v ?? null,
		normalizeDeliveryTargets: (v: unknown) => v ?? null,
		...refs,
		output: undefined,
	};
	runInNewContext(compiled, context);
	const fns = context.output as { saveDraft(): void; deleteDraft(): void; restore(): void };
	// 作ったときに戻す（本物は onMounted の nextTick）
	fns.restore();
	/** 打つ（本物は打つたびに watch から saveDraft） */
	const type = (s: string) => {
		refs.text.value = s;
		fns.saveDraft();
	};
	return { text: refs.text, posting, type, ...fns };
}

beforeEach(() => storage.clear());

describe('post form draft ownership (a finished send deletes only its own draft)', () => {
	it('deletes its own draft after sending, as before (what it saved, or what it restored)', () => {
		const a = form();
		a.type('あいう');
		a.deleteDraft();
		expect(stored()).toEqual({});

		const b = form();
		b.type('かきく');
		const c = form();
		expect(c.text.value).toBe('かきく');
		c.deleteDraft();
		expect(stored()).toEqual({});
	});

	it('still deletes an older draft without a stamp (saved before this change)', () => {
		storage.set('drafts', JSON.stringify({ 'note:me': { updatedAt: new Date(), data: { text: 'まえの下書き' } } }));
		const a = form();
		expect(a.text.value).toBe('まえの下書き');
		a.deleteDraft();
		expect(stored()).toEqual({});
	});

	it('does not delete a draft another form wrote later under the same key (the new form keeps what the user typed)', () => {
		// 送りの待ちで残る投稿欄 old と、開き直した投稿欄 next（戻さずに作る）
		const old = form();
		old.type('送っている字');
		const next = form({ restoreDraft: false });
		expect(next.text.value).toBe('');
		next.type('次に書いている字');
		// old が送れた：送っている間（posting）に clear で字を空にし、次の間合いで deleteDraft
		old.posting.value = true;
		old.type('');
		old.deleteDraft();
		expect(stored()['note:me'].data.text).toBe('次に書いている字');
		// next が送れたら、自分の下書きは消える
		next.deleteDraft();
		expect(stored()).toEqual({});
	});

	it('does not write the draft while posting (the clear after a successful send must not overwrite another form)', () => {
		const other = form({ restoreDraft: false });
		other.type('ほかの字');
		const a = form({ restoreDraft: false });
		a.posting.value = true;
		a.type('');
		expect(stored()['note:me'].data.text).toBe('ほかの字');
		// 送り終えたら（posting が下りたら）今までどおり書く
		a.posting.value = false;
		a.type('また書く');
		expect(stored()['note:me'].data.text).toBe('また書く');
	});

	it('does not delete an older draft without a stamp after an instant form sends (it neither wrote nor restored one)', () => {
		// 12-07 より前に保存された下書き（印なし）。instant の投稿欄（Recap の共有など）は、戻しも書きもしない
		storage.set('drafts', JSON.stringify({ 'note:me': { updatedAt: new Date(), data: { text: 'まえの下書き' } } }));
		const a = form({ instant: true });
		expect(a.text.value).toBe('');
		a.deleteDraft();
		expect(stored()['note:me'].data.text).toBe('まえの下書き');
	});
});
