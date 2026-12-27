/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import { describe, expect, test, vi } from 'vitest';

// hatask.vue は重いので、確かめる関数と文だけを取り出して動かす
const page = ts.createSourceFile('hatask.ts', parse(readFileSync(`${process.cwd()}/src/pages/hatask.vue`, 'utf8')).descriptor.scriptSetup!.content, ts.ScriptTarget.Latest, true);
const statement = (find: (node: ts.Statement) => boolean): string => {
	const found = page.statements.find(find);
	if (!found) throw new Error('Missing statement');
	return found.getText(page);
};
const fn = (name: string) => statement(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
const variable = (name: string) => statement(node => ts.isVariableStatement(node) && node.declarationList.declarations.some(item => item.name.getText(page) === name));
const run = (source: string, bindings: Record<string, unknown>) => runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, bindings);
const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

describe('共有の予定の公開範囲の確かめ直し', () => {
	function fixture() {
		let now = 1000;
		const api = vi.fn(async (_endpoint: string): Promise<unknown[]> => []);
		const documentFixture = { visibilityState: 'visible' };
		const runtime = run(`let sharedEventRequest = 0;
			${variable('SHARED_EVENT_ACCESS_GAP_MS')} ${variable('sharedEventAccess')}
			${fn('loadSharedEvents')} ${fn('refreshSharedEventAccess')}
			({ loadSharedEvents, refreshSharedEventAccess, leave: () => { ++sharedEventRequest; } })`, {
			misskeyApi: api, performance: { now: () => now }, window: { document: documentFixture }, hataskPageActive: true, dataLoaded: { value: true },
			$i: { id: 'me' }, sharedEvents: { value: [] }, viewingEvent: { value: null }, allCalendarEvents: { value: [] }, closeEventDetail: vi.fn(),
			checkClosedRsvps: vi.fn(), reconcileOwnedEventIds: vi.fn(), processPublicEventOutbox: vi.fn(), console: { warn: vi.fn() },
		}) as { loadSharedEvents: () => Promise<boolean>; refreshSharedEventAccess: () => void; leave: () => void };
		return { ...runtime, api, document: documentFixture, wait: (ms: number) => { now += ms; }, lists: () => api.mock.calls.filter(([endpoint]) => endpoint === 'hatask/events/list').length };
	}

	test('visibilitychange と focus が続けて届いても 1 回だけ読み、60 秒ごとの確かめは残す', async () => {
		const f = fixture();
		f.refreshSharedEventAccess(); f.refreshSharedEventAccess();
		expect(f.lists()).toBe(1);
		await settle();
		f.refreshSharedEventAccess();
		expect(f.lists()).toBe(1);
		f.wait(60_000);
		f.refreshSharedEventAccess();
		expect(f.lists()).toBe(2);
	});

	test('予定や出欠を変えたあとの読み直しは間引かない', async () => {
		const f = fixture();
		f.refreshSharedEventAccess();
		await f.loadSharedEvents();
		await f.loadSharedEvents();
		expect(f.lists()).toBe(3);
	});

	test('画面を離れて無効になった読み込みや、失敗した読み込みのあとは、すぐ読み直す', async () => {
		const f = fixture();
		f.refreshSharedEventAccess();
		f.leave();
		f.refreshSharedEventAccess();
		expect(f.lists()).toBe(2);
		f.leave();
		f.api.mockRejectedValueOnce(new Error('offline'));
		f.refreshSharedEventAccess();
		await settle();
		f.refreshSharedEventAccess();
		expect(f.lists()).toBe(4);
	});

	test('見えていない間は読まない', () => {
		const f = fixture();
		f.document.visibilityState = 'hidden';
		f.refreshSharedEventAccess();
		expect(f.lists()).toBe(0);
	});
});

describe('集めた花の同期', () => {
	const flower = (id: string, extra: Record<string, unknown> = {}) => ({ id, emoji: '🌷', name: id, hanakotoba: '', harvestedAt: '2026-08-01T00:00:00.000Z', ...extra });

	function sync(items: unknown[], api = vi.fn(async (_endpoint: string, _params: { flowers: { clientFlowerId: string }[] }) => ({}))) {
		const runtime = run(`${variable('FLOWER_SYNC_BATCH_SIZE')} ${fn('flowerSyncString')} ${fn('syncFlowerGallery')} ({ syncFlowerGallery })`, {
			gallery: { value: items }, misskeyApi: api, copy: { noFlowersYet: '花' }, stableHarvestedAt: (item: { harvestedAt: string }) => item.harvestedAt, console: { warn: vi.fn() },
		}) as { syncFlowerGallery: () => Promise<void> };
		return { api, done: runtime.syncFlowerGallery(), again: runtime.syncFlowerGallery, sent: () => api.mock.calls.flatMap(([, params]) => params.flowers.map(item => item.clientFlowerId)) };
	}

	test('サーバーが記録した花は送らず、それだけなら要求も出さない', async () => {
		const f = sync(Array.from({ length: 300 }, (_, i) => flower(`v${i}`, { v2: true })));
		await f.done;
		expect(f.api).not.toHaveBeenCalled();
	});

	test('以前の形式の花は、印の付け方が崩れていても、毎回すべて送る', async () => {
		const legacy = [...Array.from({ length: 101 }, (_, i) => flower(`old${i}`)), flower('odd', { v2: 'true' })];
		const f = sync([flower('v', { v2: true }), ...legacy]);
		await f.done;
		expect(f.api).toHaveBeenCalledTimes(2);
		expect(f.sent()).toEqual(legacy.map(item => item.id));
	});

	test('途中で失敗しても印を残さないので、次に開いたときに全部を送り直す', async () => {
		const api = vi.fn(async (_endpoint: string, _params: { flowers: { clientFlowerId: string }[] }) => ({}));
		api.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('offline'));
		const f = sync(Array.from({ length: 150 }, (_, i) => flower(`old${i}`)), api);
		await f.done;
		api.mockClear();
		await f.again();
		expect(f.sent()).toHaveLength(150);
	});
});

test('共有の予定は、花の読み込みと同期を待たずに読み始め、出欠と案内はその読み終わりを待つ', async () => {
	const mounted = page.statements.map(node => node.getText(page)).find(text => text.startsWith('onMounted(') && text.includes('const earlyReads'))!;
	const from = mounted.indexOf('dataLoaded.value = true;');
	const source = mounted.slice(from, mounted.indexOf('showHataskIntroduction();', from) + 'showHataskIntroduction();'.length);
	const steps: string[] = [];
	let openFlowers = () => {}, openEvents = () => {};
	const flowers = new Promise<void>(resolve => { openFlowers = resolve; });
	const events = new Promise<void>(resolve => { openEvents = resolve; });
	const done = (run(`let hataskIntroductionReady = false; (async () => { ${source} })`, {
		dataLoaded: { value: false }, flower: { value: {} }, gallery: { value: [] }, activeTab: { value: 'home' }, settings: { value: {} }, defaultSettings: {},
		seedHataskFlowerGrowth: () => {}, applyFlowerState: () => {}, getHataskFlowerState: () => flowers, syncHataskFlowerCount: async () => {}, loadCommunityFlowers: async () => {},
		syncFlowerGallery: async () => { steps.push('flowers'); }, loadSharedEvents: () => { steps.push('events'); return events; },
		checkClosedRsvps: () => { steps.push('rsvp'); }, showHataskIntroduction: () => { steps.push('introduction'); },
	}) as () => Promise<void>)();
	await settle();
	expect(steps).toEqual(['events']);
	openFlowers(); await settle();
	expect(steps).toEqual(['events', 'flowers']);
	openEvents(); await done;
	expect(steps).toEqual(['events', 'flowers', 'rsvp', 'introduction']);
});

test('HataFeed の未読は、隠れている間は取りに行かず、戻ったらすぐ 1 回読む', () => {
	const documentFixture = { hidden: true };
	const loadHfNotifs = vi.fn();
	const bindings: Record<string, unknown> = { window: { document: documentFixture }, loadHfNotifs, hfTimer: 1 };
	const runtime = run(`${fn('pollHfNotifs')} ${fn('onHfVisibilityChange')} ({ pollHfNotifs, onHfVisibilityChange })`, bindings) as { pollHfNotifs: () => void; onHfVisibilityChange: () => void };
	runtime.pollHfNotifs(); runtime.onHfVisibilityChange();
	expect(loadHfNotifs).not.toHaveBeenCalled();
	documentFixture.hidden = false;
	runtime.onHfVisibilityChange();
	expect(loadHfNotifs).toHaveBeenCalledTimes(1);
	// Hatask を離れて止めているときは、戻っても読まない
	bindings.hfTimer = null;
	runtime.onHfVisibilityChange();
	expect(loadHfNotifs).toHaveBeenCalledTimes(1);
});
