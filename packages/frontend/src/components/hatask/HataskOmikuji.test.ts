/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import HataskOmikuji from './HataskOmikuji.vue';
import type { App } from 'vue';
import { omikujiSlip } from '@/utility/hatask-omikuji.js';

const mocks = vi.hoisted(() => ({ api: vi.fn(), post: vi.fn(), alert: vi.fn(), upload: vi.fn(), picture: vi.fn(), number: 7 }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/os.js', () => ({ post: mocks.post, alert: mocks.alert }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { uploadFolder: null }, r: { 'hataBranding.useHatakyu': { value: true } } } }));
vi.mock('@/utility/drive.js', () => ({ uploadFile: mocks.upload }));
vi.mock('@/utility/hatask-omikuji.js', async original => ({ ...await original<object>(), drawOmikuji: () => mocks.number }));
vi.mock('@/utility/hatask-omikuji-flag.js', async original => ({ ...await original<object>(), pictureOmikuji: mocks.picture }));
vi.mock('@/i18n.js', async () => {
	const { load } = await import('js-yaml');
	const words = load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as { _hata: { _hatask: { _omikuji: Record<string, unknown> } } };
	const phrases = Object.fromEntries(Object.entries(words._hata._hatask._omikuji).filter(([, value]) => typeof value === 'string').map(([key, value]) => [key, (args: Record<string, string>) => (value as string).replace(/\{(\w+)\}/g, (_, name: string) => String(args[name]))]));
	return { i18n: { ts: words, tsx: { _hata: { _hatask: { _omikuji: phrases } } } } };
});

type Stored = { v: 1; days: Record<string, { no: number; tied?: true; todo?: true }> };
const KYO = Array.from({ length: 100 }, (_, index) => index + 1).find(no => omikujiSlip(no).luck === 'kyo')!;
const mounted: { app: App<Element>; container: HTMLDivElement }[] = [];
let stored: Stored | null, failGet = false, failSet = false;

beforeEach(() => {
	vi.useFakeTimers({ now: new Date(2027, 0, 20, 12) });
	stored = null; failGet = false; failSet = false; mocks.number = 7;
	for (const mock of [mocks.api, mocks.post, mocks.alert, mocks.upload, mocks.picture]) mock.mockReset();
	mocks.api.mockImplementation(async (endpoint: string, params: { scope: string[]; key: string; value?: Stored }) => {
		expect(params).toMatchObject({ scope: ['client', 'hatask'], key: 'omikuji' });
		if (endpoint === 'i/registry/get') {
			if (failGet) throw new Error('offline');
			if (!stored) throw Object.assign(new Error('No such key'), { code: 'NO_SUCH_KEY' });
			return structuredClone(stored);
		}
		if (failSet) throw new Error('offline');
		stored = JSON.parse(JSON.stringify(params.value)) as Stored;
		return undefined;
	});
	mocks.picture.mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
	mocks.upload.mockReturnValue({ filePromise: Promise.resolve({ id: 'file' }) });
});
afterEach(() => {
	for (const item of mounted.splice(0)) { item.app.unmount(); item.container.remove(); }
	vi.clearAllTimers();
	vi.useRealTimers();
});

async function flush(): Promise<void> { for (let i = 0; i < 20; i++) await nextTick(); }

async function mount(addTodo: ((text: string) => Promise<void>) | null = null) {
	const props = reactive({ theme: 'look', mode: 'light' as const, animations: false, weekStart: 'sun' as const, addTodo });
	const app = createApp({ setup: () => () => h(HataskOmikuji, props) });
	const container = window.document.createElement('div');
	window.document.body.append(container);
	app.mount(container);
	mounted.push({ app, container });
	await flush();
	const named = (name: string) => container.querySelector<HTMLElement>(`[aria-label="${name}"]`);
	return { container, props, named, result: () => container.querySelector('[data-omikuji-result]'), grip: () => named('旗を揚げる')! };
}

async function pull(grip: Element, distance: number): Promise<void> {
	const fire = (type: string, y: number) => grip.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientY: y, button: 0, bubbles: true }));
	fire('pointerdown', 100); fire('pointermove', 100 + distance); fire('pointerup', 100 + distance);
	await flush();
}

describe('HataskOmikuji', () => {
	test('引く前は場面と暦だけで、説明の文を置かない', async () => {
		const view = await mount();
		expect(view.result()).toBeNull();
		expect(view.container.querySelector('p')).toBeNull();
		expect(view.container.querySelector('.ti-chevrons-down')).not.toBeNull();
		expect(view.grip().getAttribute('aria-disabled')).toBe('false');
		expect(view.named('今日の旗')?.textContent).toBe('20');
	});

	test('取っ手を押すと旗が揚がり、結果が出て、番号だけを保存する', async () => {
		const view = await mount();
		await pull(view.grip(), 0);
		const slip = omikujiSlip(7);
		expect(view.result()?.textContent).toContain('第7番');
		expect(stored).toEqual({ v: 1, days: { '2027-01-20': { no: 7 } } });
		expect(view.container.querySelector('[data-day="2027-01-20"]')?.getAttribute('aria-pressed')).toBe('true');
		expect(view.container.querySelector('.ti-chevrons-down')).toBeNull();
		expect(view.container.querySelectorAll('dl dt [aria-hidden]')).toHaveLength(4);
		expect(slip.no).toBe(7);
		// もう一度引いても変わらない
		mocks.number = 8;
		await pull(view.container.querySelector('[role="button"]')!, 150);
		expect(stored?.days['2027-01-20'].no).toBe(7);
	});

	test('キーボードでも揚げられる', async () => {
		const view = await mount();
		view.grip().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		await flush();
		expect(view.result()).not.toBeNull();
	});

	test('今日の分をすでに引いていれば、揚がった旗と結果から始まる', async () => {
		stored = { v: 1, days: { '2027-01-20': { no: 12 } } };
		const view = await mount();
		expect(view.result()?.textContent).toContain('第12番');
		expect(mocks.api.mock.calls.every(([endpoint]) => endpoint === 'i/registry/get')).toBe(true);
	});

	test('ほかの端末で先に引いた今日の結果と、過去の記録を消さない', async () => {
		const view = await mount();
		stored = { v: 1, days: { '2027-01-19': { no: 3 }, '2027-01-20': { no: 55 } } };
		await pull(view.grip(), 0);
		expect(stored).toEqual({ v: 1, days: { '2027-01-19': { no: 3 }, '2027-01-20': { no: 55 } } });
		expect(view.result()?.textContent).toContain('第55番');
	});

	test('読み込めないうちは引けず、絵のボタンで読み直せる', async () => {
		failGet = true;
		const view = await mount();
		await pull(view.grip(), 150);
		expect(view.result()).toBeNull();
		failGet = false;
		view.named('再読み込み')!.click();
		await flush();
		await pull(view.grip(), 0);
		expect(stored?.days['2027-01-20'].no).toBe(7);
	});

	test('保存できなければ、もう一度保存するボタンを出す', async () => {
		const view = await mount();
		failSet = true;
		await pull(view.grip(), 0);
		expect(stored).toBeNull();
		failSet = false;
		view.named('もう一度保存')!.click();
		await flush();
		expect(stored).toEqual({ v: 1, days: { '2027-01-20': { no: 7 } } });
		expect(view.named('もう一度保存')).toBeNull();
	});

	test('凶だけ旗を結べて、広げ直せる', async () => {
		mocks.number = KYO;
		const view = await mount();
		await pull(view.grip(), 0);
		view.named('旗を結ぶ')!.click();
		await flush();
		expect(stored?.days['2027-01-20']).toEqual({ no: KYO, tied: true });
		expect(view.container.querySelector('[data-day="2027-01-20"]')?.getAttribute('data-rolled')).toBe('true');
		view.named('旗を広げる')!.click();
		await flush();
		expect(stored?.days['2027-01-20']).toEqual({ no: KYO });
	});

	test('今日のひとつは一度だけ ToDo に足せ、失敗したら印を付けない', async () => {
		const addTodo = vi.fn<(text: string) => Promise<void>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue();
		const view = await mount(addTodo);
		await pull(view.grip(), 0);
		view.named('ToDoに追加')!.click();
		await flush();
		expect(stored?.days['2027-01-20'].todo).toBeUndefined();
		view.named('ToDoに追加')!.click();
		await flush();
		expect(addTodo).toHaveBeenCalledTimes(2);
		expect(stored?.days['2027-01-20'].todo).toBe(true);
		expect((view.named('ToDoに追加済み') as HTMLButtonElement).disabled).toBe(true);
	});

	test('暦の旗で過去の結果を見て、今日に戻れる。前の月へは記録があるときだけ', async () => {
		stored = { v: 1, days: { '2026-12-30': { no: 9 }, '2027-01-05': { no: 21 } } };
		const view = await mount();
		view.container.querySelector<HTMLElement>('[data-day="2027-01-05"]')!.click();
		await flush();
		expect(view.result()?.textContent).toContain('第21番');
		expect(view.named('ノートに書く')).toBeNull();
		expect(view.named('ToDoに追加')).toBeNull();
		view.container.querySelector<HTMLElement>('[data-omikuji-result] [aria-label="今日の旗"]')!.click();
		await flush();
		expect(view.result()).toBeNull();
		view.named('前の月')!.click();
		await flush();
		expect(view.container.querySelector('[data-day="2026-12-30"]')).not.toBeNull();
		expect((view.named('前の月') as HTMLButtonElement).disabled).toBe(true);
	});

	test('投稿欄に、運勢の文と旗の画像を入れて開く', async () => {
		const view = await mount();
		await pull(view.grip(), 0);
		view.named('ノートに書く')!.click();
		await flush();
		expect(mocks.upload).toHaveBeenCalledWith(expect.any(Blob), { name: 'omikuji-2027-01-20.png', folderId: null });
		expect(mocks.post).toHaveBeenCalledWith({ initialText: expect.stringContaining('今日のおみくじは'), initialFiles: [{ id: 'file' }], instant: true });
	});

	test('日付が変わったら、また引ける', async () => {
		stored = { v: 1, days: { '2027-01-20': { no: 12 } } };
		const view = await mount();
		vi.setSystemTime(new Date(2027, 0, 21, 0, 0, 5));
		vi.advanceTimersByTime(30_000);
		await flush();
		expect(view.result()).toBeNull();
		expect(view.named('今日の旗')?.textContent).toBe('21');
		await pull(view.grip(), 0);
		expect(stored).toEqual({ v: 1, days: { '2027-01-20': { no: 12 }, '2027-01-21': { no: 7 } } });
	});
});
