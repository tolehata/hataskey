/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import { computed, ref } from 'vue';
import { describe, expect, test, vi } from 'vitest';
import type { ComputedRef, Ref } from 'vue';
import { i18n as realI18n } from '@/i18n.js';
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/hatagoes-home.js', () => ({ loadHatagoesPlanner: vi.fn(), loadHatagoesFlower: vi.fn(), loadHatagoesReading: vi.fn(), loadHatagoesIssues: vi.fn() }));
vi.mock('@/utility/hatagoes-home-v3.js', () => ({ loadHatagoesDaily: vi.fn(), loadHatagoesJournalV3: vi.fn() }));
vi.mock('@/utility/hata-home-notices.js', () => ({ loadHataHomeNotices: vi.fn(), loadHataHomeUnread: vi.fn() }));
vi.mock('@/utility/hata-carousel.js', () => ({ loadHataCarousel: vi.fn() }));

const filename = 'src/pages/hatask.vue';
const descriptor = parse(readFileSync(resolve(process.cwd(), filename), 'utf8'), { filename }).descriptor;
if (!descriptor.scriptSetup) throw new Error('Missing Hatask script setup');
const page = ts.createSourceFile(filename + '.ts', descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

function functionNode(name: string): ts.FunctionDeclaration & { body: ts.Block } {
	const node = page.statements.find(statement => ts.isFunctionDeclaration(statement) && statement.name?.text === name);
	if (!node || !ts.isFunctionDeclaration(node) || !node.body) throw new Error(`Missing function: ${name}`);
	return node as ts.FunctionDeclaration & { body: ts.Block };
}

function declaration(name: string, statements: ts.NodeArray<ts.Statement> = page.statements): string {
	for (const statement of statements) {
		if (!ts.isVariableStatement(statement)) continue;
		const node = statement.declarationList.declarations.find(item => ts.isIdentifier(item.name) && item.name.text === name);
		if (node) return `${statement.declarationList.flags & ts.NodeFlags.Const ? 'const' : 'let'} ${node.getText(page)};`;
	}
	throw new Error(`Missing variable: ${name}`);
}

function lifecycle(name: string): ts.Block {
	const statement = page.statements.find(node => ts.isExpressionStatement(node) && ts.isCallExpression(node.expression) && node.expression.expression.getText(page) === name && (name !== 'onMounted' || node.getText(page).includes('const defaultSettings')) && (name !== 'onUnmounted' || node.getText(page).includes('cleanupHataskState')));
	if (!statement || !ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) throw new Error(`Missing lifecycle: ${name}`);
	const callback = statement.expression.arguments.at(0);
	if (!callback || !ts.isArrowFunction(callback) || !ts.isBlock(callback.body)) throw new Error(`Missing lifecycle callback: ${name}`);
	return callback.body;
}

function paneActiveWatcher(): ts.Block {
	const statement = page.statements.find(node =>
		ts.isExpressionStatement(node) && ts.isCallExpression(node.expression) &&
		node.expression.expression.getText(page) === 'watch' &&
		node.expression.arguments[0]?.getText(page) === '() => props.paneActive',
	);
	if (!statement || !ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) throw new Error('Missing paneActive watcher');
	const callback = statement.expression.arguments[1];
	if (!callback || !ts.isArrowFunction(callback) || !ts.isBlock(callback.body)) throw new Error('Missing paneActive callback');
	return callback.body;
}

function statementMatching(statements: ts.NodeArray<ts.Statement>, pattern: RegExp): ts.Statement {
	const matches = statements.filter(statement => pattern.test(statement.getText(page)));
	if (matches.length !== 1) throw new Error(`Expected one source statement for ${pattern}, found ${matches.length}`);
	return matches[0];
}

const mountBody = lifecycle('onMounted');
const mountSettingsStatements = [
	declaration('defaultSettings', mountBody.statements),
	declaration('settingsBeforeLoad', mountBody.statements),
	declaration('earlyReads', mountBody.statements),
	statementMatching(mountBody.statements, /^const \[moodsRead, /u).getText(page),
	declaration('settingsRead', mountBody.statements),
	statementMatching(mountBody.statements, /^while \(settings\.value !== settingsBeforeLoad/u).getText(page),
	statementMatching(mountBody.statements, /^markRegistryRead\('settings', settingsRead\);$/u).getText(page),
	statementMatching(mountBody.statements, /^acceptLoadedHataskSettings\(settingsRead\.value\);$/u).getText(page),
	statementMatching(mountBody.statements, /^settings\.value = \{ \.\.\.defaultSettings,/u).getText(page),
	statementMatching(mountBody.statements, /^hataskIntroductionReady = true;/u).getText(page),
	statementMatching(mountBody.statements, /^showHataskIntroduction\(\);$/u).getText(page),
];

function sourceFunctions(removeReadGuard = false): string {
	return ['readRegistryValue', 'markRegistryRead', 'registrySet', 'saveSettings', 'acceptLoadedHataskSettings', 'showHataskIntroduction', 'openHataskGuide', 'openPendingGuideReplay', 'startTutFromTheme', 'skipTutorial', 'reopenTutorial', 'cleanupHataskState'].map(name => {
		const node = functionNode(name);
		if (!removeReadGuard || name !== 'showHataskIntroduction') return node.getText(page);
		const guard = node.body.statements[0];
		if (!ts.isIfStatement(guard) || !guard.expression.getText(page).includes('!loadedKeys.has(\'settings\')')) throw new Error('Missing read guard for positive control');
		// Remove the actual first guard to demonstrate that a failed read would otherwise open onboarding.
		const body = ts.factory.updateBlock(node.body, node.body.statements.filter(statement => statement !== guard));
		const mutant = ts.factory.updateFunctionDeclaration(node, node.modifiers, node.asteriskToken, node.name, node.typeParameters, node.parameters, node.type, body);
		return ts.createPrinter().printNode(ts.EmitHint.Unspecified, mutant, page);
	}).join('\n');
}

type Settings = Record<string, unknown>;
type State = {
	settings: Ref<Settings>;
	loadedKeys: Set<string>;
	showTutorial: Ref<boolean>;
	showTutTheme: Ref<boolean>;
	tutStep: Ref<number>;
	tutThemes: ComputedRef<Array<{ id: string }>>;
	hataskGuideOpen: Ref<boolean>;
	active: boolean;
	ready: boolean;
	loadFromMount: () => Promise<void>;
	activate: () => void;
	setPaneActive: (active: boolean) => void;
	deactivate: () => void;
	unmount: () => void;
	acceptLoadedHataskSettings: (value: unknown) => boolean;
	showHataskIntroduction: () => void;
	startTutFromTheme: () => void;
	skipTutorial: () => void;
	reopenTutorial: () => void;
};

function deferred<T>() {
	let succeed: (value: T) => void = () => { throw new Error('Deferred promise not initialized'); };
	let fail: (reason: unknown) => void = () => { throw new Error('Deferred promise not initialized'); };
	const promise = new Promise<T>((resolveValue, rejectValue) => { succeed = resolveValue; fail = rejectValue; });
	return { promise, succeed, fail };
}

function fixture(options: { settings?: unknown; removeReadGuard?: boolean; embedded?: boolean; paneActive?: boolean; newLook?: string | null; lookChosen?: boolean } = {}) {
	const saved = { theme: 'kisetsu', tutorialDone: true, v2Onboarded: true, animations: true, akatsukiNoticeShown: false, hatakyuNoticeShown: false, customPreference: { keep: ['saved'] } };
	const readSettings = vi.fn(async (): Promise<unknown> => Object.hasOwn(options, 'settings') ? options.settings : saved);
	const writeSettings = vi.fn(async (_value: unknown): Promise<void> => undefined);
	const misskeyApi = vi.fn(async (endpoint: string, params: { key: string; scope: string[]; value?: unknown }) => {
		if (endpoint === 'i/registry/get') return params.key === 'settings' ? readSettings() : undefined;
		if (endpoint === 'i/registry/set' && params.key === 'settings') return writeSettings(params.value);
		throw new Error(`Unexpected API: ${endpoint}/${params.key}`);
	});
	const popup = vi.fn();
	// 旗鯖fork(2026-11-28): 新デザインの案内（HyTutorial）を開く係。開いたら stop を返し、閉じたら onClosed を呼ぶ。
	const guidePopup = vi.fn();
	const guideStop = vi.fn();
	type GuideOptions = { isActive: () => boolean; replay?: boolean; kind?: string; legacy?: unknown; popup?: unknown; onCompleted?: () => void; onClosed?: () => void };
	const showHataskTutorial = vi.fn(async (_options: GuideOptions): Promise<(() => void) | undefined> => guideStop);
	const lookChosenRef = ref(options.lookChosen ?? true);
	const nextTick = vi.fn((callback: () => unknown) => Promise.resolve(callback()));
	const variables = ['SCOPE', 'loadedKeys', 'leftWhileLoading', 'settings', 'hataskPageActive', 'hataskIntroductionReady', 'showTutorial', 'showTutTheme', 'tutStep', 'tutThemes', 'hataskGuideOpen', 'stopHataskGuide', 'pendingGuideReplay'].map(name => declaration(name)).join('\n');
	// Execute the actual relevant mount/activation statements, leaving unrelated clocks, flowers and network subscriptions outside this fixture.
	const activation = [/^hataskPageActive = !props\.embedded \|\| props\.paneActive;/u, /^showHataskIntroduction\(\);$/u].map(pattern => statementMatching(lifecycle('onActivated').statements, pattern).getText(page)).join('\n');
	const paneActivation = paneActiveWatcher().getText(page);
	const code = `${variables}\n${sourceFunctions(options.removeReadGuard)}
	async function loadFromMount() { ${mountSettingsStatements.join('\n')} }
	function activate() { ${activation} }
	function setPaneActive(active) { props.paneActive = active; ${paneActivation} }
	function deactivate() { ${statementMatching(lifecycle('onDeactivated').statements, /^cleanupHataskState\(\);$/u).getText(page)} }
	function unmount() { ${statementMatching(lifecycle('onBeforeUnmount').statements, /^cleanupHataskState\(\);$/u).getText(page)} }
	({ settings, loadedKeys, showTutorial, showTutTheme, tutStep, tutThemes, hataskGuideOpen,
		get active() { return hataskPageActive; }, get ready() { return hataskIntroductionReady; },
		loadFromMount, activate, setPaneActive, deactivate, unmount, acceptLoadedHataskSettings, showHataskIntroduction, startTutFromTheme, skipTutorial, reopenTutorial });`;

	const compiled = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } });
	const documentFixture = { body: { dataset: {} }, querySelectorAll: () => [] };
	const state = runInNewContext(compiled.outputText, {
		props: { embedded: options.embedded ?? false, paneActive: options.paneActive ?? true },
		ref, computed, nextTick, misskeyApi,
		// 旗鯖fork: 新デザイン（HataGoes の中）かどうか。null なら旧チュートリアル。
		newHomeTheme: ref(options.newLook ?? null), showHataskTutorial, popup: guidePopup,
		// 旗鯖fork(2026-11-28): シェル。lookChosen が false のあいだは最初のテーマ選択が出ている
		hataGoesHost: options.lookChosen === undefined ? null : { lookChosen: lookChosenRef },
		isPlannerCollectionKey: () => false, defaultFlower: {}, HATASK_MEAL_TEMPLATE_KEY: 'meal-templates',
		copy: {},
		pageCopy: realI18n.ts._hata._hatask._page, pageCopyX: realI18n.tsx._hata._hatask._page,
		i18n: { ts: { _hata: { _hatask: { _settings: {} } } } },
		os: { popup },
		closeFlowerDetail: vi.fn(), closeFlowerCollection: vi.fn(), closeEventDetail: vi.fn(), closeBlankCalendarActions: vi.fn(), hatakMascotActive: ref(true), stopMascotCardRotation: vi.fn(),
		hfTimer: null, eqPollTimer: null, eqStream: null, showMobileNav: ref(true), navProtectionObserver: null, navVisibilityTimer: null,
		canAccessHataFeed: ref(false), refreshSharedEventAccess: vi.fn(), invalidateCommunityFlowers: vi.fn(),
		useStream: () => ({ state: 'connected', on: vi.fn(), off: vi.fn() }),
		streamConnected: ref(false), onEqEvent: vi.fn(), onEqStreamConn: vi.fn(), onEqStreamDisc: vi.fn(), startEqPoll: vi.fn(),
		['document']: documentFixture,
		window: { document: documentFixture },
	}, { timeout: 1000 }) as State;

	return { state, readSettings, writeSettings, misskeyApi, popup, guidePopup, guideStop, showHataskTutorial, lookChosenRef };
}

describe('Hataskの初回導入と設定読込', () => {
	// 旗鯖fork(2026-11-28): 新デザイン（HataGoes の中）では、旧チュートリアル（テーマ選択と照らす案内）の代わりに HyTutorial の案内を出す。
	// 使い方か新しいところかの判定は launcher（hatask-tutorial.ts）。ここでは読み込んだ設定を旧い印として渡すことを確かめる。
	const settle = async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); };

	test('新デザインでは、読み込んだ設定を旧い印として渡して案内を開き、旧チュートリアルは出さない', async () => {
		const current = fixture({ settings: { theme: 'akatsuki', tutorialDone: true, newLookTourDone: true }, newLook: 'night' });
		await current.state.loadFromMount(); await settle();
		expect(current.showHataskTutorial).toHaveBeenCalledOnce();
		const options = current.showHataskTutorial.mock.calls[0][0];
		expect(options).toMatchObject({ legacy: { tutorialDone: true, newLookTourDone: true }, popup: current.guidePopup });
		expect(options.replay).toBeUndefined();
		expect(options.isActive()).toBe(true);
		expect(current.state.hataskGuideOpen.value).toBe(true);
		expect(current.state.showTutTheme.value).toBe(false);
		expect(current.state.showTutorial.value).toBe(false);
		// 閉じたら開いている印を下げる
		options.onClosed?.();
		expect(current.state.hataskGuideOpen.value).toBe(false);
	});

	test('新デザインでは、案内が開いているあいだは二重に開かない。見終えた人（launcher が開かない）には印を立てない', async () => {
		const current = fixture({ settings: { theme: 'akatsuki', tutorialDone: false }, newLook: 'night' });
		await current.state.loadFromMount(); await settle();
		current.state.showHataskIntroduction(); await settle();
		expect(current.showHataskTutorial).toHaveBeenCalledOnce();
		const seen = fixture({ settings: { theme: 'akatsuki', tutorialDone: true }, newLook: 'night' });
		seen.showHataskTutorial.mockResolvedValue(undefined);
		await seen.state.loadFromMount(); await settle();
		expect(seen.state.hataskGuideOpen.value).toBe(false);
	});

	test('新デザインでは、完了したら旧チュートリアルの印も立てて保存する（済みなら書かない）', async () => {
		const fresh = fixture({ settings: { theme: 'akatsuki', tutorialDone: false }, newLook: 'night' });
		await fresh.state.loadFromMount(); await settle();
		fresh.showHataskTutorial.mock.calls[0][0].onCompleted?.(); await settle();
		expect(fresh.state.settings.value.tutorialDone).toBe(true);
		expect(fresh.writeSettings).toHaveBeenCalledOnce();
		const done = fixture({ settings: { theme: 'akatsuki', tutorialDone: true }, newLook: 'night' });
		await done.state.loadFromMount(); await settle();
		done.showHataskTutorial.mock.calls[0][0].onCompleted?.(); await settle();
		expect(done.writeSettings).not.toHaveBeenCalled();
	});

	test.each([[undefined, 'initial'], ['initial', 'initial'], ['update', 'update']] as const)('新デザインでは、設定からの再表示（%s）は %s を見直しとして開く', async (kind, expected) => {
		const current = fixture({ settings: { theme: 'akatsuki', tutorialDone: true }, newLook: 'night' });
		current.showHataskTutorial.mockResolvedValueOnce(undefined);
		await current.state.loadFromMount(); await settle();
		(current.state.reopenTutorial as (kind?: string) => void)(kind); await settle();
		expect(current.showHataskTutorial).toHaveBeenCalledTimes(2);
		expect(current.showHataskTutorial.mock.calls[1][0]).toMatchObject({ replay: true, kind: expected });
		expect(current.state.showTutTheme.value).toBe(false);
	});

	test('新デザインでは、シェルが Hatask の面へ切り替える途中に頼まれた見直しは、面が見えてから開く', async () => {
		const current = fixture({ settings: { theme: 'akatsuki', tutorialDone: true }, newLook: 'night', embedded: true, paneActive: false });
		await current.state.loadFromMount(); await settle();
		(current.state.reopenTutorial as (kind?: string) => void)('update'); await settle();
		expect(current.showHataskTutorial).not.toHaveBeenCalled();
		current.showHataskTutorial.mockResolvedValueOnce(current.guideStop);
		current.state.setPaneActive(true); await settle();
		expect(current.showHataskTutorial.mock.calls[0][0]).toMatchObject({ replay: true, kind: 'update' });
		// 1回きり：もう一度見えても、また開かない
		current.state.setPaneActive(false); current.state.setPaneActive(true); await settle();
		expect(current.showHataskTutorial.mock.calls.filter(([options]) => options.replay)).toHaveLength(1);
	});

	test('新デザインでは、最初のテーマ選択が出ているあいだは案内を重ねず、選び終えてから出す', async () => {
		const current = fixture({ settings: { theme: 'akatsuki', tutorialDone: false }, newLook: 'night', lookChosen: false });
		await current.state.loadFromMount(); await settle();
		expect(current.showHataskTutorial).not.toHaveBeenCalled();
		// 選び終えたら、watch がもう一度呼ぶ（ここでは同じ関数を呼んで確かめる）
		current.lookChosenRef.value = true;
		current.state.showHataskIntroduction(); await settle();
		expect(current.showHataskTutorial).toHaveBeenCalledOnce();
		// その watch が本当にあること
		expect(page.text).toMatch(/watch\(\(\) => hataGoesHost\?\.lookChosen\?\.value, chosen => \{ if \(chosen\) showHataskIntroduction\(\); \}\);/u);
	});

	test('窓が開く前に閉じた（シェルがすぐ閉じた）ときは、開いている印を立てたままにしない', async () => {
		const current = fixture({ settings: { theme: 'akatsuki', tutorialDone: false }, newLook: 'night' });
		current.showHataskTutorial.mockImplementationOnce(async options => { options.onClosed?.(); return current.guideStop; });
		await current.state.loadFromMount(); await settle();
		expect(current.showHataskTutorial).toHaveBeenCalledOnce();
		expect(current.state.hataskGuideOpen.value).toBe(false);
	});

	test('新デザインでは、Hatask を離れたら開いている案内を止める', async () => {
		const current = fixture({ settings: { theme: 'akatsuki', tutorialDone: false }, newLook: 'night', embedded: true, paneActive: true });
		await current.state.loadFromMount(); await settle();
		expect(current.state.hataskGuideOpen.value).toBe(true);
		current.state.setPaneActive(false);
		expect(current.guideStop).toHaveBeenCalledOnce();
		expect(current.showHataskTutorial.mock.calls[0][0].isActive()).toBe(false);
	});

	test('旧い画面（新デザインの外）では、新しい案内を開かない', async () => {
		const current = fixture({ settings: { theme: 'akatsuki', tutorialDone: false } });
		await current.state.loadFromMount(); await settle();
		expect(current.showHataskTutorial).not.toHaveBeenCalled();
		expect(current.state.showTutTheme.value).toBe(true);
	});
	test('HataGoesで非表示のまま先読みした未完了案内は、初めてペインを開いた時に始まる', async () => {
		const current = fixture({ settings: { theme: 'akatsuki', tutorialDone: false }, embedded: true, paneActive: false });
		await current.state.loadFromMount();
		expect(current.state.ready).toBe(true);
		expect(current.state.showTutTheme.value).toBe(false);
		current.state.setPaneActive(true);
		expect(current.state.showTutTheme.value).toBe(true);
		expect(current.state.showTutorial.value).toBe(false);
		current.state.setPaneActive(false);
		current.state.setPaneActive(true);
		expect(current.state.showTutTheme.value).toBe(true);
		current.state.startTutFromTheme();
		current.state.tutStep.value = 3;
		current.state.setPaneActive(false);
		current.state.setPaneActive(true);
		expect(current.state.showTutorial.value).toBe(true);
		expect(current.state.tutStep.value).toBe(3);
		expect(current.writeSettings).not.toHaveBeenCalled();
	});

	test('HataGoesで先読みした完了済み案内は、ペインを開いても表示しない', async () => {
		const current = fixture({ settings: { theme: 'akatsuki', tutorialDone: true }, embedded: true, paneActive: false });
		await current.state.loadFromMount();
		current.state.setPaneActive(true);
		expect(current.state.showTutTheme.value).toBe(false);
		expect(current.state.showTutorial.value).toBe(false);
		expect(current.writeSettings).not.toHaveBeenCalled();
	});

	test('埋め込みの非表示ペインは再活性化しても導入画面を開かない', async () => {
		const current = fixture({ settings: { theme: 'akatsuki', tutorialDone: false }, embedded: true, paneActive: false });
		await current.state.loadFromMount();
		current.state.deactivate();
		current.state.activate();
		expect(current.state.active).toBe(false);
		expect(current.state.showTutorial.value).toBe(false);
	});

	test('旧版の案内を未読でも、既存利用者には再訪・再読込で告知せず保存済みテーマを保持する', async () => {
		const themes = ['akatsuki', 'koke', 'kisetsu', 'kashin', 'suri', 'hatakyu', 'halloween'];
		for (const theme of themes) {
			for (const oldFlags of [{}, { v2Onboarded: false, akatsukiNoticeShown: false, hatakyuNoticeShown: false }]) {
				const saved = { theme, tutorialDone: true, customPreference: { keep: ['saved'] }, ...oldFlags };
				const current = fixture({ settings: saved });
				current.state.showHataskIntroduction();
				await current.state.loadFromMount();
				current.state.deactivate();
				current.state.activate();
				await current.state.loadFromMount();
				expect(current.state.settings.value).toMatchObject(saved);
				expect(current.state.tutThemes.value.map(item => item.id)).toEqual(themes);
				expect(current.state.showTutTheme.value).toBe(false);
				expect(current.state.showTutorial.value).toBe(false);
				expect(current.popup).not.toHaveBeenCalled();
				expect(current.writeSettings).not.toHaveBeenCalled();
			}
		}
	});

	test('通信失敗の既定値を成功扱いせず、初回導入と保存を止める（陽性対照付き）', async () => {
		for (const removeReadGuard of [true, false]) {
			const current = fixture({ removeReadGuard });
			current.readSettings.mockRejectedValue(new Error('offline'));
			await current.state.loadFromMount();
			expect(current.state.loadedKeys.has('settings')).toBe(false);
			expect(current.state.showTutTheme.value).toBe(removeReadGuard);
			expect(current.popup).not.toHaveBeenCalled();
			expect(current.writeSettings).not.toHaveBeenCalled();
		}
	});

	test.each([null, undefined, [], 'broken', 1, false].map(value => ({ value })))('不正な読込値 $value はsettingsを置換せず書込み権限を取り消す', ({ value }) => {
		const { state, writeSettings } = fixture();
		const before = state.settings.value;
		state.loadedKeys.add('settings');
		expect(state.acceptLoadedHataskSettings(value)).toBe(false);
		expect(state.settings.value).toBe(before);
		expect(state.loadedKeys.has('settings')).toBe(false);
		expect(writeSettings).not.toHaveBeenCalled();
	});

	test.each([null, []].map(settings => ({ settings })))('読込成功印がない値を拒否し、実際の読み取りから$settingsを受けても導入を出さない', async ({ settings }) => {
		const current = fixture({ settings });
		expect(current.state.acceptLoadedHataskSettings({ theme: 'suri' })).toBe(false);
		await current.state.loadFromMount();
		expect(current.state.loadedKeys.has('settings')).toBe(false);
		expect(current.state.showTutTheme.value).toBe(false);
		expect(current.popup).not.toHaveBeenCalled();
		expect(current.writeSettings).not.toHaveBeenCalled();
	});

	test('NO_SUCH_KEYは新規利用の正常な既定値としてテーマ選択だけを出す', async () => {
		const current = fixture();
		current.readSettings.mockRejectedValue({ code: 'NO_SUCH_KEY' });
		await current.state.loadFromMount();
		expect(current.state.loadedKeys.has('settings')).toBe(true);
		expect(current.state.settings.value.theme).toBe('akatsuki');
		expect(current.state.showTutTheme.value).toBe(true);
		expect(current.state.showTutorial.value).toBe(false);
		expect(current.popup).not.toHaveBeenCalled();
		expect(current.writeSettings).not.toHaveBeenCalled();
	});

	test('初回のテーマ選択から本編へ進み、スキップ後も既存テーマと保存内容を保持する', async () => {
		const current = fixture({ settings: { theme: 'hatakyu', tutorialDone: false, customPreference: { keep: ['saved'] } } });
		await current.state.loadFromMount();
		expect(current.state.showTutTheme.value).toBe(true);
		current.state.startTutFromTheme();
		expect(current.state.showTutorial.value).toBe(true);
		expect(current.state.showTutTheme.value).toBe(false);
		current.state.tutStep.value = 3;
		current.state.showHataskIntroduction();
		expect(current.state.tutStep.value).toBe(3);
		expect(current.state.showTutTheme.value).toBe(false);
		current.state.skipTutorial();
		expect(current.state.showTutorial.value).toBe(false);
		expect(current.state.settings.value).toMatchObject({ theme: 'hatakyu', tutorialDone: true, customPreference: { keep: ['saved'] } });
		expect(current.writeSettings).toHaveBeenCalledWith(current.state.settings.value);
		current.state.deactivate();
		current.state.activate();
		expect(current.state.showTutTheme.value).toBe(false);
		expect(current.popup).not.toHaveBeenCalled();
	});

	test('既存利用者は設定から明示的にチュートリアルを再表示できる', async () => {
		const current = fixture();
		await current.state.loadFromMount();
		const before = { ...current.state.settings.value };
		current.state.reopenTutorial();
		expect(current.state.showTutTheme.value).toBe(true);
		current.state.startTutFromTheme();
		expect(current.state.showTutTheme.value).toBe(false);
		expect(current.state.showTutorial.value).toBe(true);
		expect(current.state.tutStep.value).toBe(0);
		expect(current.state.settings.value).toEqual(before);
		expect(current.writeSettings).not.toHaveBeenCalled();
	});

	test('設定読込中に離脱した場合は初回導入も復帰まで待つ', async () => {
		const current = fixture();
		const read = deferred<Settings>();
		current.readSettings.mockReturnValueOnce(read.promise);
		const loading = current.state.loadFromMount();
		current.state.deactivate();
		read.succeed({ theme: 'suri', tutorialDone: false });
		await loading;
		expect(current.state.ready).toBe(true);
		expect(current.state.active).toBe(false);
		expect(current.state.showTutTheme.value).toBe(false);
		current.state.activate();
		expect(current.state.showTutTheme.value).toBe(true);
		expect(current.state.settings.value.theme).toBe('suri');
		expect(current.popup).not.toHaveBeenCalled();
		current.state.unmount();
		expect(current.state.active).toBe(false);
		expect(current.writeSettings).not.toHaveBeenCalled();
	});
});
