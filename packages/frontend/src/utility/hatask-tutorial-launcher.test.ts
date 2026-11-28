/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(2026-11-28): Hatask の案内を開く係。
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { HataskTutorialKind } from './hatask-tutorial-content.js';

type Popup = { props: { kind: HataskTutorialKind; cancelSignal: AbortSignal; anchorElement?: HTMLElement }; events: { done: () => Promise<void>; closed: () => void }; dispose: ReturnType<typeof vi.fn> };
const fixtures = vi.hoisted(() => ({ load: vi.fn(), complete: vi.fn(), popup: vi.fn(), toast: vi.fn(), popups: { value: [] as unknown[] }, owner: { current: { id: 'alice', token: 'alice-token' } } }));
vi.mock('@/i.js', () => ({ get $i() { return fixtures.owner.current; } }));
vi.mock('@/os.js', () => ({ popup: fixtures.popup, popups: fixtures.popups, toast: fixtures.toast }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _hata: { _hatask: { _tutorial: { saveFailed: 'save-failed', openFailed: 'open-failed' } } } } } }));
vi.mock('@/utility/hatask-tutorial.js', () => ({ loadHataskTutorialKind: fixtures.load, completeHataskTutorial: fixtures.complete }));
vi.mock('@/components/HataskTutorial.vue', () => ({ default: { template: '<div/>' } }));
let launch: typeof import('./hatask-tutorial-launcher.js').showHataskTutorial;
let popup: Popup;
beforeEach(async () => {
	vi.resetModules();
	fixtures.owner.current = { id: 'alice', token: 'alice-token' };
	fixtures.popups.value = [];
	fixtures.load.mockReset().mockResolvedValue('initial'); fixtures.complete.mockReset().mockResolvedValue(undefined); fixtures.toast.mockReset();
	fixtures.popup.mockReset().mockImplementation((_component, props, events) => {
		popup = { props, events, dispose: vi.fn() }; return { dispose: popup.dispose };
	});
	launch = (await import('./hatask-tutorial-launcher.js')).showHataskTutorial;
});

describe('Hatask の案内の開き方', () => {
	test.each(['initial', 'update'] as const)('自動で %s を開き、完了は1回だけ記録する', async kind => {
		fixtures.load.mockResolvedValue(kind);
		const legacy = { tutorialDone: true };
		const onCompleted = vi.fn(), onClosed = vi.fn();
		await launch({ isActive: () => true, legacy, onCompleted, onClosed });
		expect(popup.props).toMatchObject({ kind });
		expect(fixtures.load).toHaveBeenCalledWith(legacy);
		await popup.events.done(); await popup.events.done();
		expect(fixtures.complete).toHaveBeenCalledOnce();
		expect(onCompleted).toHaveBeenCalledOnce();
		popup.events.closed(); popup.events.closed();
		expect(popup.dispose).toHaveBeenCalledOnce(); expect(onClosed).toHaveBeenCalledOnce();
	});
	test('旧い印を渡されなければ、空の印で判定する', async () => {
		await launch({ isActive: () => true });
		expect(fixtures.load).toHaveBeenCalledWith({});
	});
	test.each(['initial', 'update'] as const)('設定からの見直し（%s）は記録を読みも書きもせず、閉じたら onClosed を呼ぶ', async kind => {
		const anchor = window.document.createElement('button');
		const onCompleted = vi.fn(), onClosed = vi.fn();
		await launch({ replay: true, kind, isActive: () => true, anchorElement: anchor, onCompleted, onClosed });
		expect(popup.props).toMatchObject({ kind, anchorElement: anchor });
		await popup.events.done(); popup.events.closed();
		expect(fixtures.load).not.toHaveBeenCalled(); expect(fixtures.complete).not.toHaveBeenCalled();
		expect(onCompleted).not.toHaveBeenCalled(); expect(onClosed).toHaveBeenCalledOnce();
		await launch({ replay: true, kind, isActive: () => true });
		expect(fixtures.popup).toHaveBeenCalledTimes(2);
	});
	test('replay で kind を省くと使い方を開く', async () => {
		await launch({ replay: true, isActive: () => true });
		expect(popup.props.kind).toBe('initial');
	});
	test('完了せずに閉じたら記録せず、同じセッションでは自動で出し直さない。見直しは開ける', async () => {
		await launch({ isActive: () => true }); popup.events.closed();
		expect(await launch({ isActive: () => true })).toBeUndefined();
		expect(fixtures.complete).not.toHaveBeenCalled();
		await launch({ isActive: () => true, replay: true, kind: 'update' });
		expect(fixtures.popup).toHaveBeenCalledTimes(2);
	});
	test('読み込み中の二重の呼び出しと、アカウントの切り替えでは、開かず書かない', async () => {
		let resolve!: (kind: HataskTutorialKind) => void;
		fixtures.load.mockImplementation(() => new Promise(done => { resolve = done; }));
		const pending = launch({ isActive: () => true });
		expect(await launch({ isActive: () => true })).toBeUndefined();
		fixtures.owner.current = { id: 'bob', token: 'bob-token' }; resolve('initial'); await pending;
		expect(fixtures.popup).not.toHaveBeenCalled(); expect(fixtures.complete).not.toHaveBeenCalled();
	});
	test('ペインを離れたあとに読み込みが終わっても開かない。stop で止めた案内は記録しない', async () => {
		let resolve!: (kind: HataskTutorialKind) => void; let active = true;
		fixtures.load.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
		const pending = launch({ isActive: () => active }); active = false; resolve('initial'); await pending;
		expect(fixtures.popup).not.toHaveBeenCalled();
		active = true; const stop = await launch({ isActive: () => active }); stop?.();
		expect(popup.props.cancelSignal.aborted).toBe(true); await popup.events.done();
		expect(fixtures.complete).not.toHaveBeenCalled();
	});
	test('読み込みの失敗では自動で出さず、保存の失敗は知らせて onCompleted を呼ばない', async () => {
		fixtures.load.mockRejectedValueOnce(new Error('offline'));
		await launch({ isActive: () => true }); expect(fixtures.popup).not.toHaveBeenCalled();
		const onCompleted = vi.fn();
		await launch({ isActive: () => true, onCompleted });
		fixtures.complete.mockRejectedValueOnce(new Error('save failed')); await popup.events.done();
		expect(fixtures.toast).toHaveBeenCalledWith('save-failed');
		expect(onCompleted).not.toHaveBeenCalled();
	});
	test('見終えた人には開かない', async () => {
		fixtures.load.mockResolvedValue(null); await launch({ isActive: () => true });
		expect(fixtures.popup).not.toHaveBeenCalled();
	});
	test('遅い自動の案内は、先に開いた窓を覆わない。見直しは開く', async () => {
		let resolve!: (kind: HataskTutorialKind) => void;
		fixtures.load.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
		const pending = launch({ isActive: () => true });
		fixtures.popups.value = [{ name: 'draft-prompt' }]; resolve('initial'); await pending;
		expect(fixtures.popup).not.toHaveBeenCalled();
		await launch({ isActive: () => true, replay: true });
		expect(fixtures.popup).toHaveBeenCalledOnce();
	});
	// 2026-11-28 実機で見つけた：設定から Hatask の面へ戻った瞬間に自動の判定が走り、その読み込み中に届いた見直しが断られていた
	test('設定からの見直しは、読み込み中の自動の判定より優先する（自動の判定は開かず、記録もしない）', async () => {
		let resolve!: (kind: HataskTutorialKind) => void;
		fixtures.load.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
		const automatic = launch({ isActive: () => true });
		await launch({ isActive: () => true, replay: true, kind: 'update' });
		expect(fixtures.popup).toHaveBeenCalledOnce();
		expect(popup.props.kind).toBe('update');
		resolve('initial'); await automatic;
		expect(fixtures.popup).toHaveBeenCalledOnce();
		expect(fixtures.complete).not.toHaveBeenCalled();
	});
});
