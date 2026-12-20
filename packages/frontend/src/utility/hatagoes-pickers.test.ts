/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent } from 'vue';
import { useHataGoesPickers } from './hatagoes-pickers.js';

const fixture = vi.hoisted(() => ({ launcher: vi.fn((_component: unknown, _props: unknown, _events: Record<string, (...args: unknown[]) => void>) => ({ dispose: vi.fn() })), legacyPopup: vi.fn(), selectUser: vi.fn(), chooseDriveFile: vi.fn() }));
vi.mock('@/os.js', () => ({ popup: fixture.legacyPopup, selectUser: fixture.selectUser }));
vi.mock('@/utility/hatagoes-popup.js', () => ({ useHataGoesPopup: () => legacy ? fixture.legacyPopup : fixture.launcher }));
vi.mock('@/utility/drive.js', () => ({ chooseDriveFile: fixture.chooseDriveFile }));
vi.mock('@/components/MkDriveFileSelectDialog.vue', () => ({ default: { render: () => null } }));

const cleanup: (() => void)[] = [];
let legacy = false;

function setupPickers() {
	let pickers!: ReturnType<typeof useHataGoesPickers>;
	const el = window.document.createElement('div');
	const app = createApp(defineComponent({ setup() { pickers = useHataGoesPickers(); return () => null; } }));
	app.mount(el);
	cleanup.push(() => app.unmount());
	return pickers;
}

afterEach(() => { cleanup.splice(0).forEach(fn => fn()); legacy = false; fixture.legacyPopup.mockReset(); fixture.launcher.mockClear(); fixture.selectUser.mockReset(); fixture.chooseDriveFile.mockReset(); });

describe('HataGoes pickers', () => {
	test.each([true, false])('中断したドライブは非同期の読込後に開かない (legacy %s)', async useLegacy => {
		legacy = useLegacy;
		fixture.legacyPopup.mockReturnValue({ dispose: vi.fn() });
		const request = new AbortController();
		const pending = setupPickers().selectDriveFiles({ signal: request.signal, returnFocusTo: window.document.createElement('button') });
		request.abort();
		await vi.dynamicImportSettled();
		expect(fixture.launcher).not.toHaveBeenCalled();
		expect(fixture.legacyPopup).not.toHaveBeenCalled();
		await expect(pending).resolves.toEqual([]);
	});

	test('ドライブの中断は閉じかけの選択も取り消し、別の選択には干渉しない', async () => {
		const request = new AbortController();
		const pickers = setupPickers();
		const pending = pickers.selectDriveFiles({ signal: request.signal, returnFocusTo: window.document.createElement('button') });
		await vi.waitFor(() => expect(fixture.launcher).toHaveBeenCalledOnce());
		const first = fixture.launcher.mock.calls[0][2];
		first.done([{ id: 'old' }]);
		const other = pickers.selectDriveFiles();
		await vi.waitFor(() => expect(fixture.launcher).toHaveBeenCalledTimes(2));
		request.abort();
		expect(fixture.launcher.mock.results[0].value.dispose).toHaveBeenCalledOnce();
		expect(fixture.launcher.mock.results[1].value.dispose).not.toHaveBeenCalled();
		await expect(pending).resolves.toEqual([]);
		first.closed();
		expect(fixture.launcher.mock.results[0].value.dispose).toHaveBeenCalledOnce();
		const second = fixture.launcher.mock.calls[1][2];
		second.done([{ id: 'new' }]);
		second.closed();
		await expect(other).resolves.toEqual([{ id: 'new' }]);
	});

	test.each([true, false])('only a picker returning focus waits for the dialog to close (legacy %s)', async (useLegacy) => {
		legacy = useLegacy;
		fixture.legacyPopup.mockReturnValue({ dispose: vi.fn() });
		const launch = useLegacy ? fixture.legacyPopup : fixture.launcher;
		const returnFocusTo = window.document.createElement('button');
		const selected = vi.fn();
		const pending = setupPickers().selectDriveFiles({ returnFocusTo }).then(selected);
		await vi.waitFor(() => expect(launch).toHaveBeenCalledOnce());
		const [, props, events] = launch.mock.calls[0];
		expect(props).toMatchObject({ returnFocusTo });
		const files = [{ id: 'picture' }];
		events.done(files);
		await Promise.resolve();
		await Promise.resolve();
		expect(selected).not.toHaveBeenCalled();
		events.closed();
		await pending;
		expect(selected).toHaveBeenCalledWith(files);
	});

	test('ordinary drive calls still use the original chooser without a return target', async () => {
		legacy = true;
		fixture.chooseDriveFile.mockResolvedValue([]);
		await setupPickers().selectDriveFiles({ multiple: true });
		expect(fixture.chooseDriveFile).toHaveBeenCalledWith({ multiple: true });
		expect(fixture.legacyPopup).not.toHaveBeenCalled();
	});

	test('embedded drive calls still resolve on done without a return target', async () => {
		const pending = setupPickers().selectDriveFiles();
		await vi.waitFor(() => expect(fixture.launcher).toHaveBeenCalledOnce());
		const events = fixture.launcher.mock.calls[0][2];
		events.done([{ id: 'picture' }]);
		await expect(pending).resolves.toEqual([{ id: 'picture' }]);
		events.closed();
	});

	test('user selection resolves cancellation when the owning shell closes', async () => {
		const pickers = setupPickers();
		const pending = pickers.selectUser({ includeSelf: false });
		expect(fixture.launcher).toHaveBeenCalledOnce();
		const events = fixture.launcher.mock.calls[0][2] as { closed: () => void };
		events.closed();
		await expect(pending).resolves.toBeUndefined();
	});

	test('drive selection resolves to no files after cancellation', async () => {
		const pickers = setupPickers();
		const pending = pickers.selectDriveFiles({ multiple: true });
		await vi.waitFor(() => expect(fixture.launcher).toHaveBeenCalledOnce());
		const [, props, events] = fixture.launcher.mock.calls[0] as [unknown, { multiple: boolean }, { closed: () => void }];
		expect(props.multiple).toBe(true);
		events.closed();
		await expect(pending).resolves.toEqual([]);
	});

	test('a closed owner after the asynchronous drive import cannot leave a pending selection', async () => {
		fixture.launcher.mockImplementationOnce((_component, _props, events) => {
			queueMicrotask(() => events.closed());
			return { dispose: vi.fn() };
		});
		const pending = setupPickers().selectDriveFiles();
		await expect(pending).resolves.toEqual([]);
		expect(fixture.launcher).toHaveBeenCalledOnce();
	});
});
