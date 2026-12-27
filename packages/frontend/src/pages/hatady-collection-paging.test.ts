/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { computed, nextTick, ref, watch } from 'vue';
import type { HatadySharedCollectionPage, HatadySharedCollectionQuery } from '@/utility/hatady-collection.js';

type Pending = { query: HatadySharedCollectionQuery; cursor?: string; resolve: (page: HatadySharedCollectionPage) => void; reject: (error: Error) => void };

/** hatady.vue のコレクションの読み込みの部分だけを取り出して動かす */
function setup() {
	const source = readFileSync(resolve(process.cwd(), 'src/pages/hatady.vue'), 'utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/)![1];
	const ast = ts.createSourceFile('hatady.ts', source, ts.ScriptTarget.Latest, true);
	const functions = ['collectionStatusCount', 'setCollectionKind', 'pickCollectionStatus', 'setCollectionScope', 'loadCollection', 'sharedCollectionQuery', 'loadSharedCollection', 'mergeCollectionWorks', 'loadMoreCollection', 'reloadChangedCollection', 'removeCollectionWork'];
	const variables = ['collectionShared', 'collectionAllCount'];
	const picked: string[] = [], found = new Set<string>();
	for (const node of ast.statements) {
		if (ts.isFunctionDeclaration(node) && node.name && functions.includes(node.name.text)) { picked.push(node.getText(ast)); found.add(node.name.text); }
		if (ts.isVariableStatement(node) && node.declarationList.declarations.some(item => variables.includes(item.name.getText(ast)))) { picked.push(node.getText(ast)); found.add(node.declarationList.declarations[0].name.getText(ast)); }
		if (ts.isExpressionStatement(node) && /^watch\((?:\[collectionStatus,|collectionQuery,)/u.test(node.getText(ast))) { picked.push(node.getText(ast)); found.add('watch' + node.pos); }
	}
	if (found.size !== functions.length + variables.length + 2) throw new Error(`Missing: ${[...found].join()}`);
	const calls: Pending[] = [], mine = vi.fn(async () => [{ id: 'own', kind: 'book', status: 'reading' }]);
	const context = {
		computed, ref, watch, window, JSON, Object, Map, String,
		$i: { id: 'viewer' }, versatileLang: 'ja-JP', mediaCopy: { loadFailed: '読み込めませんでした' },
		activeTab: ref('collection'), collectionKind: ref('all'), collectionScope: ref('recent'), collectionStatus: ref(''), collectionSort: ref('updatedAt'), sortAsc: ref(false),
		favoritesOnly: ref(false), recommendedOnly: ref(false), collectionQuery: ref(''), mediaFiltersApplied: ref({}), mediaFiltersDraft: ref({}), emptyMediaFilters: () => ({}),
		collectionWorks: ref<{ id: string; kind: string; status: string }[]>([]), collectionLoading: ref(false), collectionError: ref(''),
		collectionKinds: [], scopeOptions: ref([]), preparePageMotion: vi.fn(), remember: vi.fn(),
		loadHatadyCollection: mine,
		loadHatadySharedCollectionPage: (query: HatadySharedCollectionQuery, _viewer: string, cursor?: string) => new Promise<HatadySharedCollectionPage>((ok, reject) => { calls.push({ query, cursor, resolve: ok, reject }); }),
		out: {} as Record<string, any>,
	};
	const code = `let collectionRequest = 0, collectionRequestQuery = '', collectionRequestedKey = '', collectionShownKey = '', collectionPageQuery, collectionSearchTimer;\n${picked.join('\n')}\nout = { ${functions.join()}, collectionAllCount, collectionCursor, collectionTotal, collectionStatusCounts, collectionSwitching, collectionLoadingMore, collectionMoreError };`;
	runInNewContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
	return { ...context, ...context.out, calls, mine } as typeof context & Record<string, any> & { calls: Pending[]; mine: typeof mine };
}

const items = (from: number, count: number) => Array.from({ length: count }, (_, index) => ({ id: `b${from + index}`, kind: 'book', status: 'reading' })) as unknown as HatadySharedCollectionPage['works'];
const flush = async () => { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); } };
let page: ReturnType<typeof setup>;
const ids = () => page.collectionWorks.value.map(work => work.id);

describe('Hatady のコレクションの「みんな」「フォロー中」', () => {
	beforeEach(async () => {
		vi.useRealTimers();
		page = setup();
		void page.loadCollection();
		page.calls[0].resolve({ works: items(0, 100), nextCursor: 'c1', total: 250, statusCounts: { reading: 250, want: 50 } });
		await flush();
	});

	test('100 件だけ読み、続きは頼まれたときに 1 ページずつ足す。重なった物は 1 つにする', async () => {
		expect(page.calls).toHaveLength(1);
		expect([ids().length, page.collectionTotal.value, page.collectionAllCount.value, page.collectionStatusCount('want'), page.collectionStatusCount('finished')]).toEqual([100, 250, 300, 50, 0]);
		void page.loadMoreCollection();
		void page.loadMoreCollection();
		expect(page.calls).toHaveLength(2);
		expect(page.calls[1]).toMatchObject({ cursor: 'c1', query: page.calls[0].query });
		page.calls[1].resolve({ works: items(99, 100), nextCursor: null });
		await flush();
		expect(ids()).toEqual(items(0, 199).map(work => work.id));
		expect([page.collectionCursor.value, page.collectionTotal.value]).toEqual([null, 250]);
	});

	test('続きの失敗では一覧と印を残し、もう一度頼める', async () => {
		void page.loadMoreCollection();
		page.calls[1].reject(new Error('offline'));
		await flush();
		expect([ids().length, page.collectionMoreError.value, page.collectionError.value, page.collectionCursor.value]).toEqual([100, '読み込めませんでした', '', 'c1']);
		void page.loadMoreCollection();
		expect(page.calls[2].cursor).toBe('c1');
	});

	test('並び順や状態を変えると最初から読み直し、前の条件の続きは混ぜない', async () => {
		void page.loadMoreCollection();
		page.collectionSort.value = 'title';
		await flush();
		expect(page.calls).toHaveLength(3);
		expect(page.calls[2]).toMatchObject({ query: { sort: 'title' } });
		expect(page.calls[2].cursor).toBeUndefined();
		expect([page.collectionSwitching.value, ids().length]).toEqual([true, 100]);
		page.calls[1].resolve({ works: items(100, 100), nextCursor: 'old' });
		await flush();
		expect(ids()).toHaveLength(100);
		page.calls[2].resolve({ works: items(500, 2), nextCursor: null, total: 2, statusCounts: { reading: 250 } });
		await flush();
		expect([ids(), page.collectionSwitching.value, page.collectionCursor.value]).toEqual([['b500', 'b501'], false, null]);
	});

	test('条件を変えたあとの失敗では、前の条件の一覧と件数を残さない', async () => {
		page.favoritesOnly.value = true;
		await flush();
		page.calls[1].reject(new Error('offline'));
		await flush();
		expect([ids(), page.collectionTotal.value, page.collectionCursor.value, page.collectionError.value]).toEqual([[], null, null, '読み込めませんでした']);
	});

	test('種類と状態を同時に選んでも、要求は 1 回だけ', async () => {
		page.pickCollectionStatus('book', 'reading');
		await flush();
		expect(page.calls).toHaveLength(2);
		expect(page.calls[1].query).toMatchObject({ kind: 'book', status: 'reading' });
		expect([ids(), page.collectionTotal.value, page.collectionAllCount.value]).toEqual([[], null, null]);
	});

	test('検索は、入力が止まってから 1 回だけ読む', async () => {
		vi.useFakeTimers();
		for (const text of ['と', 'とう', '統計']) { page.collectionQuery.value = text; await nextTick(); vi.advanceTimersByTime(200); }
		expect(page.calls).toHaveLength(1);
		vi.advanceTimersByTime(100);
		expect(page.calls.map(call => call.query.query)).toEqual(['', '統計']);
	});

	test('記録を保存したあとの読み直しでは、開いていた件数まで読んでから差し替える', async () => {
		void page.loadMoreCollection();
		page.calls[1].resolve({ works: items(100, 100), nextCursor: 'c2' });
		await flush();
		void page.loadCollection();
		page.calls[2].resolve({ works: items(1, 100), nextCursor: 'd1', total: 249, statusCounts: { reading: 249 } });
		await flush();
		expect(ids()[0]).toBe('b0');
		expect(page.calls[3].cursor).toBe('d1');
		page.calls[3].resolve({ works: items(101, 100), nextCursor: 'd2' });
		await flush();
		expect([ids().length, ids()[0], page.collectionCursor.value, page.collectionTotal.value]).toEqual([200, 'b1', 'd2', 249]);
	});

	test('削除した物は一覧と件数から除く', () => {
		page.removeCollectionWork('b0');
		expect([ids().includes('b0'), page.collectionTotal.value, page.collectionStatusCount('reading')]).toEqual([false, 249, 249]);
	});

	test('自分の記録は今までどおり全件を読み、条件を変えても読み直さない', async () => {
		page.setCollectionScope('mine');
		await flush();
		page.collectionSort.value = 'title';
		page.collectionStatus.value = 'reading';
		await flush();
		expect([page.mine.mock.calls.length, page.calls.length, ids(), page.collectionAllCount.value]).toEqual([1, 1, ['own'], 1]);
	});
});
