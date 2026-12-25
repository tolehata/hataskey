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
import { ref } from 'vue';
import type { Ref } from 'vue';
import { createHataskGrowingFlower, normalizeHataskGrowingFlower } from '@/utility/hatask-flower-growth.js';
import { createHataskPlannerApiStoragePort } from '@/utility/hatask-planner-api.js';
import { createHataskPlannerMigrationPlan, HATASK_PLANNER_COLLECTION_KEYS, HATASK_PLANNER_SCOPE, HATASK_PLANNER_SHADOW_KEY, migrateHataskPlannerStorage } from '@/utility/hatask-planner-storage.js';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));

// hatask.vue は重いので、最初の読み込みの文だけを取り出し、予定表の準備・移行は本物で動かす
const content = parse(readFileSync(resolve(process.cwd(), 'src/pages/hatask.vue'), 'utf8')).descriptor.scriptSetup!.content;
const page = ts.createSourceFile('hatask.ts', content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const functions = ['readRegistryValue', 'markRegistryRead', 'registryGet', 'registrySet', 'preparePlannerStorage', 'retryPlannerStorage', 'acceptLoadedHataskSettings', 'normalizeFlowerDate', 'stableHarvestedAt', 'normalizeLocalFlowerGallery', 'applyFlowerState', 'onHataskFlowerGrowth'].map(name => {
	const found = page.statements.find(statement => ts.isFunctionDeclaration(statement) && statement.name?.text === name);
	if (found == null) throw new Error(`Missing function: ${name}`);
	return found.getText(page);
}).join('\n');
const mounted = page.statements.map(statement => statement.getText(page)).find(text => text.startsWith('onMounted(') && text.includes('const earlyReads'))!;
const loadSource = mounted.slice(mounted.indexOf('const flowerBeforeLoad'), mounted.indexOf('dataLoaded.value = true;') + 'dataLoaded.value = true;'.length);
const EARLY_KEYS = ['moods', 'flower', 'gallery', 'settings', 'meals', 'mealTemplates'];

const noSuchKey = () => Object.assign(new Error('no such key'), { code: 'NO_SUCH_KEY' });
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const rawTodo = { id: 'todo-a', text: '牛乳', done: false, createdAt: '2026-08-01T00:00:00.000Z' };

/** 正規化済みの予定表と、それに合う移行の控え */
function migrated() {
	const plan = createHataskPlannerMigrationPlan({
		collections: {
			todos: { status: 'loaded', value: [rawTodo], revision: 'r0' },
			folders: { status: 'loaded', value: [], revision: 'r0' },
			events: { status: 'loaded', value: [], revision: 'r0' },
		},
		shadow: { status: 'missing' },
	});
	if (plan.status !== 'ready' || plan.data == null || plan.shadowWrite == null) throw new Error('Invalid planner fixture');
	return { todos: clone(plan.data.todos) as unknown[], shadow: clone(plan.shadowWrite) as unknown };
}

function setup(options: { todos?: unknown[]; registry?: Record<string, unknown> } = {}) {
	const base = migrated();
	const planner: Record<string, { value: unknown; revision: string }> = {
		todos: { value: options.todos ?? base.todos, revision: 'r1' }, folders: { value: [], revision: 'r1' }, events: { value: [], revision: 'r1' },
	};
	const registry = new Map<string, unknown>(Object.entries({
		[HATASK_PLANNER_SHADOW_KEY]: base.shadow,
		moods: [{ id: 'mood-a' }], meals: [{ id: 'meal-a' }], mealTemplates: [], gallery: [],
		settings: { theme: 'suri', custom: 'saved' },
		flower: { emoji: '🌷', name: '保存した花', startedAt: 1000, totalMinutes: 60, targetMinutes: 1200, lastGrowthAt: Date.now() },
		...options.registry,
	}));
	const gates = new Map<string, Promise<void>>();
	const failures = new Map<string, unknown>();
	const calls: { name: string; params: Record<string, unknown> }[] = [];

	/** その通信を、返す関数を呼ぶまで止める */
	function hold(name: string): () => void {
		let open = () => {};
		gates.set(name, new Promise(resolveGate => { open = () => { gates.delete(name); resolveGate(); }; }));
		return () => open();
	}

	const api = async (endpoint: string, params: Record<string, unknown>): Promise<unknown> => {
		const name = typeof params.key === 'string' ? `${endpoint}:${params.key}` : endpoint;
		calls.push({ name, params });
		// 答えは、着いた時点の値にする（待たせている間に書き換わっても、古い値が返る）
		const answer = respond(endpoint, params);
		answer.catch(() => {});
		await gates.get(name);
		if (failures.has(name)) throw failures.get(name);
		return answer;
	};

	async function respond(endpoint: string, params: Record<string, unknown>): Promise<unknown> {
		const key = params.key as string;
		switch (endpoint) {
			case 'hatask/planner/get':
				return { version: 1, collections: Object.fromEntries(Object.entries(planner).map(([name, item]) => [name, { exists: true, updatedAt: null, ...clone(item) }])) };
			case 'hatask/planner/commit-batch':
				for (const change of params.changes as { collection: string; expectedRevision: string; value: unknown }[]) {
					if (planner[change.collection].revision !== change.expectedRevision) throw Object.assign(new Error('conflict'), { code: 'HATASK_PLANNER_CONFLICT' });
					planner[change.collection] = { value: clone(change.value), revision: `${change.expectedRevision}+` };
				}
				return { collections: {} };
			case 'i/registry/get-detail':
				if (!registry.has(key)) throw noSuchKey();
				return { value: clone(registry.get(key)), updatedAt: 'now' };
			case 'i/registry/get':
				if (!registry.has(key)) throw noSuchKey();
				return clone(registry.get(key));
			case 'i/registry/set':
				registry.set(key, clone(params.value));
				return null;
			default: throw new Error(`Unexpected API: ${endpoint}`);
		}
	}

	const code = `let leftWhileLoading = false; let plannerMigrationReady = false;
	${functions}
	({
		load: async () => { ${loadSource} },
		leave: () => { leftWhileLoading = true; },
		isReady: () => plannerMigrationReady,
		retryPlannerStorage, registrySet, applyFlowerState, onHataskFlowerGrowth,
	});`;
	const refs = {
		dataLoaded: ref(false), settings: ref({ theme: 'initial' }) as Ref<Record<string, unknown>>,
		flower: ref(createHataskGrowingFlower({ emoji: '🌱', name: 'わかば' })), flowerState: ref(null), gallery: ref([]) as Ref<Record<string, unknown>[]>,
		todos: ref([]) as Ref<Record<string, unknown>[]>, folders: ref([]), events: ref([]),
		moodJournalRows: ref([]), mealJournalRows: ref([]), mealTemplates: ref([]), journalValidKeys: ref([]) as Ref<string[]>,
		plannerStorageState: ref('loading'), plannerStorageDetail: ref(''),
	};
	const loadedKeys = new Set<string>();
	const plannerRevisions: Record<string, unknown> = { todos: null, folders: null, events: null };
	const loadPlannerTemplates = vi.fn(async () => {});
	const state = runInNewContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText, {
		...refs, loadedKeys, plannerRevisions, loadPlannerTemplates,
		SCOPE: ['client', 'hatask'], HATASK_PLANNER_SCOPE, HATASK_MEAL_TEMPLATE_KEY: 'mealTemplates',
		isPlannerCollectionKey: (key: string) => (HATASK_PLANNER_COLLECTION_KEYS as readonly string[]).includes(key),
		misskeyApi: api, plannerStoragePort: createHataskPlannerApiStoragePort(api), migrateHataskPlannerStorage, normalizeHataskGrowingFlower,
		defaultFlower: createHataskGrowingFlower({ emoji: '🌼', name: '既定の花' }), defaultSettings: { theme: 'akatsuki', animations: true },
		settingsRefresher: { track: (writing: Promise<unknown>) => writing }, storePlannerRecoveryCopy: vi.fn(), loadSharedEvents: vi.fn(async () => {}),
		pageCopy: {}, plannerCopy: { readFailure: '読めない', conflict: '競合' }, props: { embedded: false }, hataGoesHost: null, console: { warn: vi.fn() }, Error,
	}) as {
		load: () => Promise<void>; leave: () => void; isReady: () => boolean; retryPlannerStorage: () => Promise<void>;
		registrySet: (key: string, value: unknown) => Promise<void>; applyFlowerState: (next: unknown) => void; onHataskFlowerGrowth: (event: unknown) => void;
	};
	const names = () => calls.map(call => call.name);
	const writes = () => names().filter(name => /registry\/set|commit|create-shadow/u.test(name));
	return { ...refs, ...state, loadedKeys, plannerRevisions, loadPlannerTemplates, planner, registry, failures, calls, names, writes, hold };
}

const settle = () => new Promise(resolveTimer => { window.setTimeout(resolveTimer, 0); });

describe('Hatask の最初の読み込み', () => {
	test('予定表に関わらない 6 つは予定表の返事を待たずに読み始め、画面に入れるまで書き込みを許さない', async () => {
		const hatask = setup();
		const release = hatask.hold('hatask/planner/get');
		const loading = hatask.load();
		await settle();
		for (const key of EARLY_KEYS) expect(hatask.names()).toContain(`i/registry/get:${key}`);
		expect(hatask.names()).toContain('hatask/planner/get');
		expect([...hatask.loadedKeys]).toEqual([]);
		await expect(hatask.registrySet('settings', { theme: 'akatsuki' })).rejects.toThrow('before a successful read');
		await expect(hatask.registrySet('moods', [])).rejects.toThrow('before a successful read');

		release();
		await loading;
		expect(hatask.names().filter(name => name === 'hatask/planner/get')).toHaveLength(1);
		expect([...hatask.loadedKeys].sort()).toEqual([...EARLY_KEYS, 'todos', 'folders', 'events'].sort());
		expect(hatask.settings.value).toEqual({ theme: 'suri', custom: 'saved' });
		expect(hatask.flower.value).toMatchObject({ name: '保存した花' });
		expect(hatask.moodJournalRows.value).toEqual([{ id: 'mood-a' }]);
		expect(hatask.mealJournalRows.value).toEqual([{ id: 'meal-a' }]);
		expect(hatask.journalValidKeys.value).toEqual(['moods', 'meals', 'mealTemplates']);
		expect(hatask.todos.value).toMatchObject([{ id: 'todo-a', text: '牛乳' }]);
		expect(hatask.writes()).toEqual([]);
		expect(hatask.dataLoaded.value).toBe(true);
	});

	test('移行が書き込むときは、書いたあとの予定表と版を使い、ほかの記録には触らない', async () => {
		const hatask = setup({ todos: [rawTodo] });
		const before = clone([...hatask.registry]);
		await hatask.load();
		expect(hatask.isReady()).toBe(true);
		expect(hatask.writes()).toEqual(['hatask/planner/commit-batch']);
		expect(hatask.todos.value).toEqual(hatask.planner.todos.value);
		expect(hatask.todos.value).toMatchObject([{ id: 'todo-a', priority: 'none' }]);
		expect(hatask.plannerRevisions.todos).toBe('r1+');
		expect([...hatask.registry]).toEqual(before);
	});

	test('移行を止めたとき（値が壊れている）は予定表を出さず、ほかの記録は読める', async () => {
		const hatask = setup({ todos: [rawTodo, rawTodo] });
		await hatask.load();
		expect(hatask.isReady()).toBe(false);
		expect(hatask.plannerStorageState.value).toBe('blocked');
		expect(hatask.todos.value).toEqual([]);
		expect(hatask.loadPlannerTemplates).not.toHaveBeenCalled();
		expect(hatask.writes()).toEqual([]);
		expect(hatask.moodJournalRows.value).toEqual([{ id: 'mood-a' }]);
		expect(hatask.settings.value).toMatchObject({ custom: 'saved' });
		await expect(hatask.registrySet('todos', [])).rejects.toThrow('migration verification');
	});

	test('予定表を読めないときは、移行も書き込みもしない', async () => {
		const hatask = setup();
		hatask.failures.set('hatask/planner/get', new Error('offline'));
		await hatask.load();
		expect(hatask.isReady()).toBe(false);
		expect(hatask.plannerStorageState.value).toBe('blocked');
		expect(hatask.writes()).toEqual([]);
		expect(hatask.loadedKeys.has('todos')).toBe(false);
		expect(hatask.dataLoaded.value).toBe(true);
	});

	test('通信に失敗した記録だけ、書き込みを止めたままにする', async () => {
		const hatask = setup();
		for (const key of ['moods', 'settings', 'gallery']) hatask.failures.set(`i/registry/get:${key}`, new Error('offline'));
		await hatask.load();
		for (const key of ['moods', 'settings', 'gallery']) {
			expect(hatask.loadedKeys.has(key)).toBe(false);
			await expect(hatask.registrySet(key, [])).rejects.toThrow('before a successful read');
		}
		expect(hatask.settings.value).toEqual({ theme: 'initial' });
		expect(hatask.journalValidKeys.value).toEqual(['meals', 'mealTemplates']);
		expect(hatask.writes()).toEqual([]);
	});

	test('まだ無い記録は、既定値を入れて書き込みを許す', async () => {
		const hatask = setup();
		for (const key of EARLY_KEYS) hatask.registry.delete(key);
		await hatask.load();
		for (const key of EARLY_KEYS) expect(hatask.loadedKeys.has(key)).toBe(true);
		expect(hatask.settings.value).toEqual({ theme: 'akatsuki', animations: true });
		expect(hatask.flower.value).toMatchObject({ name: '既定の花' });
		expect(hatask.writes()).toEqual([]);
	});

	test('競合のあとの再試行は、控えではなく新しい予定表を 1 回だけ取り直す', async () => {
		const hatask = setup();
		await hatask.load();
		const [todo] = clone(hatask.planner.todos.value) as Record<string, unknown>[];
		hatask.planner.todos = { value: [{ ...todo, text: '別の端末で変えた' }], revision: 'r9' };
		hatask.calls.length = 0;
		await hatask.retryPlannerStorage();
		expect(hatask.names().filter(name => name === 'hatask/planner/get')).toHaveLength(1);
		expect(hatask.todos.value).toMatchObject([{ text: '別の端末で変えた' }]);
		expect(hatask.plannerRevisions.todos).toBe('r9');
		expect(hatask.isReady()).toBe(true);
		expect(hatask.writes()).toEqual([]);
	});

	test('待つ間に届いた花の成長・状態を、先に読んだ花で戻さない', async () => {
		const grown = setup();
		const releaseGrown = grown.hold('hatask/planner/get');
		const growing = grown.load();
		await settle();
		grown.onHataskFlowerGrowth({ detail: createHataskGrowingFlower({ emoji: '🌻', name: '育った花' }) });
		releaseGrown();
		await growing;
		expect(grown.flower.value).toMatchObject({ name: '育った花' });
		expect(grown.loadedKeys.has('flower')).toBe(true);

		const saved = { id: 'old', harvestedAt: '2026-08-01T00:00:00.000Z', date: '2026-08-01T00:00:00.000Z' };
		const updated = setup({ registry: { gallery: [saved, { ...saved, id: 'both' }] } });
		const releaseUpdated = updated.hold('hatask/planner/get');
		const updating = updated.load();
		await settle();
		updated.applyFlowerState({ flower: createHataskGrowingFlower({ emoji: '🌻', name: '届いた花' }), zukan: { entries: [{ id: 'both', name: '図鑑の花' }] } });
		releaseUpdated();
		await updating;
		expect(updated.flower.value).toMatchObject({ name: '届いた花' });
		expect(updated.gallery.value.map(item => [item.id, item.v2 === true])).toEqual([['both', true], ['old', false]]);
	});

	test('待つ間に設定が変わるか画面を離れたら、設定を読み直してから入れる', async () => {
		for (const change of ['changed', 'left'] as const) {
			const hatask = setup();
			const release = hatask.hold('hatask/planner/get');
			const loading = hatask.load();
			await settle();
			hatask.registry.set('settings', { theme: 'hatakyu', custom: 'newer' });
			if (change === 'changed') hatask.settings.value = { ...hatask.settings.value, theme: 'hatakyu' };
			else hatask.leave();
			release();
			await loading;
			expect(hatask.settings.value).toEqual({ theme: 'hatakyu', custom: 'newer' });
			expect(hatask.names().filter(name => name === 'i/registry/get:settings')).toHaveLength(2);
		}
	});

	test('設定の読み直しに失敗したら、設定の書き込みを止めたままにする', async () => {
		const hatask = setup();
		const release = hatask.hold('hatask/planner/get');
		const loading = hatask.load();
		await settle();
		hatask.failures.set('i/registry/get:settings', new Error('offline'));
		hatask.leave();
		release();
		await loading;
		expect(hatask.loadedKeys.has('settings')).toBe(false);
		expect(hatask.settings.value).toEqual({ theme: 'initial' });
	});

	test('図鑑の整え直しは、書く直前に読み直した値で行う', async () => {
		const hatask = setup({ registry: { gallery: [{ id: 'old', date: '2026/8/1' }] } });
		const release = hatask.hold('hatask/planner/get');
		const loading = hatask.load();
		await settle();
		hatask.registry.set('gallery', [{ id: 'old', date: '2026/8/1' }, { id: 'added', date: '2026/8/2' }]);
		release();
		await loading;
		expect((hatask.registry.get('gallery') as { id: string }[]).map(item => item.id)).toEqual(['old', 'added']);
		expect(hatask.gallery.value.map(item => item.id)).toEqual(['old', 'added']);
		expect(hatask.writes()).toEqual(['i/registry/set:gallery']);
	});

	test('図鑑の読み直しに失敗したら書かず、書き込みに失敗しても読み込みは終える', async () => {
		const unreadable = setup({ registry: { gallery: [{ id: 'old', date: '2026/8/1' }] } });
		const release = unreadable.hold('hatask/planner/get');
		const loading = unreadable.load();
		await settle();
		unreadable.failures.set('i/registry/get:gallery', new Error('offline'));
		release();
		await loading;
		expect(unreadable.writes()).toEqual([]);
		expect(unreadable.gallery.value.map(item => item.id)).toEqual(['old']);

		const unwritable = setup({ registry: { gallery: [{ id: 'old', date: '2026/8/1' }] } });
		unwritable.failures.set('i/registry/set:gallery', new Error('offline'));
		await unwritable.load();
		expect(unwritable.dataLoaded.value).toBe(true);
		expect(unwritable.settings.value).toMatchObject({ custom: 'saved' });
	});
});
