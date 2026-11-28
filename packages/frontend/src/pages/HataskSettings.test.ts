/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { createApp, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import HataskSettings from './HataskSettings.vue';
import type { App } from 'vue';

vi.mock('@/i18n.js', async () => {
	const { readFileSync: readLocaleFile } = await import('node:fs');
	const { resolve: resolveLocalePath } = await import('node:path');
	const { load } = await import('js-yaml');
	const locale = load(readLocaleFile(resolveLocalePath(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as { _hata: { _hatask: Record<string, Record<string, string>> } };
	const format = (strings: Record<string, string>) => new Proxy({}, { get: (_target, key) => (params: Record<string, string>) => strings[String(key)].replace(/\{(\w+)\}/gu, (_match, name: string) => params[name]) });
	return { i18n: { ts: locale, tsx: { _hata: { _hatask: { _moodReview: format(locale._hata._hatask._moodReview), _settings: format(locale._hata._hatask._settings), _planner: format(locale._hata._hatask._planner), _records: format(locale._hata._hatask._records) } } } } };
});
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/router.js', async () => {
	const { ref } = await import('vue');
	return { useRouter: () => ({ push: vi.fn(), currentRoute: ref({ path: '/hatask' }) }) };
});
vi.mock('@/os.js', () => ({ toast: vi.fn() }));
vi.mock('@/components/MkModalWindow.vue', async () => {
	const { defineComponent, h: render } = await import('vue');
	return { default: defineComponent({ props: { panelClass: String, panelTheme: String, panelMode: String }, setup: (props, { slots, expose }) => { expose({ close: vi.fn() }); return () => render('div', { 'data-test-window': 'modal', 'data-panel-theme': props.panelTheme, 'data-panel-mode': props.panelMode, class: props.panelClass }, slots.default?.()); } }) };
});
vi.mock('@/components/SettingsEmbeddedWindow.vue', async () => {
	const { defineComponent, h: render } = await import('vue');
	return { default: defineComponent({ props: { panelClass: String, panelTheme: String, panelMode: String }, setup: (props, { slots, expose }) => { expose({ close: vi.fn() }); return () => render('div', { 'data-test-window': 'embedded', 'data-panel-theme': props.panelTheme, 'data-panel-mode': props.panelMode, class: props.panelClass }, slots.default?.()); } }) };
});
vi.mock('@/components/MkButton.vue', async () => {
	const { defineComponent, h: render } = await import('vue');
	return { default: defineComponent({ setup: (_props, { slots }) => () => render('button', slots.default?.()) }) };
});

import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const copy = i18n.ts._hata._hatask._settings;
const mounted: Array<{ app: App<Element>; container: HTMLDivElement }> = [];
let readSettings: () => Promise<unknown>;
let writeSettings: (value: unknown) => Promise<unknown>;

async function flush(): Promise<void> { await Promise.resolve(); await nextTick(); await Promise.resolve(); await nextTick(); }

function textButton(container: HTMLElement, text: string): HTMLButtonElement {
	const button = [...container.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent?.trim() === text);
	if (!button) throw new Error(`Missing button: ${text}`);
	return button;
}

async function mountSettings(embedded = true, initialSection?: string) {
	const changed = vi.fn();
	const container = window.document.createElement('div'); window.document.body.append(container);
	const app = createApp({ render: () => h(HataskSettings, { embedded, initialSection, onChanged: changed }) });
	app.mount(container); mounted.push({ app, container });
	await flush();
	return { container, changed };
}

function writes() { return vi.mocked(misskeyApi).mock.calls.filter(([endpoint]) => endpoint === 'i/registry/set'); }

beforeEach(() => {
	vi.clearAllMocks();
	readSettings = async () => { throw Object.assign(new Error('Settings do not exist'), { code: 'NO_SUCH_KEY' }); };
	writeSettings = async () => undefined;
	vi.mocked(misskeyApi).mockImplementation((async (endpoint: string, params: Record<string, unknown>) => {
		if (endpoint === 'i/registry/get') return readSettings();
		if (endpoint === 'i/registry/set') return writeSettings(params.value);
		if (endpoint === 'hatask/planner/get') throw new Error('Planner backup is unavailable in this test');
		throw new Error(`Unexpected endpoint: ${endpoint}`);
	}) as typeof misskeyApi);
});
afterEach(() => { for (const { app, container } of mounted.splice(0)) { app.unmount(); container.remove(); } });

/** 旗鯖fork(統合 2026-11-18): 旧テーマ・明暗スイッチを外したので、保存の安全性は「動き」のスイッチで確かめる。 */
function animationSwitch(container: HTMLElement): HTMLButtonElement {
	const button = container.querySelector<HTMLButtonElement>(`button[role="switch"][aria-label="${copy.animationMotion}"]`);
	if (!button) throw new Error('Missing animation switch');
	return button;
}

test('記録後のふりかえりは既定で有効で、設定を開き直しても保存した選択を使う', async () => {
	let saved: unknown = { moodRemind: true };
	readSettings = async () => saved;
	writeSettings = async value => { saved = value; };
	const selector = '[data-hatagoes-setting="moodReview"] button[role="switch"]';
	const first = await mountSettings();
	const toggle = first.container.querySelector<HTMLButtonElement>(selector)!;
	expect(toggle.getAttribute('aria-checked')).toBe('true');
	toggle.click();
	await flush();
	expect(first.changed).toHaveBeenCalledWith(expect.objectContaining({ moodReviewAfterSave: false, moodRemind: true }));
	const reopened = await mountSettings();
	const restored = reopened.container.querySelector<HTMLButtonElement>(selector)!;
	expect(restored.getAttribute('aria-checked')).toBe('false');
	restored.click();
	await flush();
	expect(saved).toMatchObject({ moodReviewAfterSave: true, moodRemind: true });
});

test('きもちの点数表示の既定値と保存した切り替えを見本にも反映する', async () => {
	readSettings = async () => ({ moodRemind: true });
	const { container, changed } = await mountSettings();
	const button = container.querySelector<HTMLButtonElement>(`[aria-label="${i18n.ts._hata._hatask._moodReview.scores}"]`)!;
	expect(button.getAttribute('aria-checked')).toBe('true');
	expect(container.querySelector('[data-mood-palette]')?.textContent).toContain('3.3');
	button.click();
	await flush();
	expect(button.getAttribute('aria-checked')).toBe('false');
	expect(container.querySelector('[data-mood-palette]')?.textContent).not.toContain('3.3');
	expect(changed).toHaveBeenCalledWith(expect.objectContaining({ showMoodScores: false, moodRemind: true }));
});

describe('予定とToDoの通知', () => {
	const card = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-hatagoes-setting="planReminder"]')!;
	const toggle = (container: HTMLElement, label = copy.todoReminderToggle) => card(container).querySelector<HTMLButtonElement>(`button[role="switch"][aria-label="${label}"]`)!;

	test('ToDoの通知は初期オフで、切り替えを保存し、ほかの設定を保つ', async () => {
		let saved: unknown = { weekStart: 'sun', moodRemindTimeZone: 'Asia/Tokyo' };
		readSettings = async () => saved;
		writeSettings = async value => { saved = value; };
		const { container } = await mountSettings();
		expect(toggle(container).getAttribute('aria-checked')).toBe('false');
		expect(toggle(container).getAttribute('aria-label')).toBe(copy.todoReminderToggle);
		toggle(container).click();
		await flush();
		expect(saved).toMatchObject({ weekStart: 'sun', moodRemindTimeZone: 'Asia/Tokyo', todoRemind: true });
		const reopened = await mountSettings();
		expect(toggle(reopened.container).getAttribute('aria-checked')).toBe('true');
		toggle(reopened.container).click();
		await flush();
		expect(saved).toMatchObject({ todoRemind: false });
	});

	test('参加する共有予定の通知は初期オンで、オフにした選択を保つ', async () => {
		let saved: unknown = { weekStart: 'sun' };
		readSettings = async () => saved;
		writeSettings = async value => { saved = value; };
		const { container } = await mountSettings();
		expect(toggle(container, copy.rsvpReminderToggle).getAttribute('aria-checked')).toBe('true');
		toggle(container, copy.rsvpReminderToggle).click();
		await flush();
		expect(saved).toMatchObject({ weekStart: 'sun', rsvpRemind: false });
		const reopened = await mountSettings();
		expect(toggle(reopened.container, copy.rsvpReminderToggle).getAttribute('aria-checked')).toBe('false');
		toggle(reopened.container, copy.rsvpReminderToggle).click();
		await flush();
		expect(saved).toMatchObject({ rsvpRemind: true });
	});

	test('きもちのリマインドがオフでも、時刻の基準と端末に合わせる操作を出す', async () => {
		readSettings = async () => ({ moodRemind: false, moodRemindTimeZone: 'America/New_York' });
		const { container } = await mountSettings();
		expect(card(container).textContent).toContain('America/New_York');
		const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
		expect(device).not.toBe('America/New_York');
		textButton(card(container), copy.moodReminderUseDeviceTimeZone).click();
		await flush();
		expect(writes()[0][1]).toMatchObject({ value: { moodRemindTimeZone: device, moodRemind: false } });
		expect(card(container).textContent).not.toContain(copy.moodReminderUseDeviceTimeZone);
	});
});

describe('旧テーマ選択と明暗スイッチの撤去', () => {
	test.each([true, false])('embedded=%sでも旧テーマ・明暗の欄を出さず、保存済みの値を書き換えない', async embedded => {
		const saved = { theme: 'koke', autoTheme: false, darkMode: true, weekStart: 'sun', custom: { keep: 'data' } };
		readSettings = async () => saved;
		const { container, changed } = await mountSettings(embedded);
		// 陽性対照: 設定は読み込めていて、ほかの欄は出ている（検出器が生きている）
		expect(container.querySelector('[data-hatagoes-setting="calendar"]')).not.toBeNull();
		expect(animationSwitch(container).getAttribute('aria-checked')).toBe('true');
		expect(container.querySelector('[data-hatagoes-setting="theme"], [data-hatagoes-setting="appearance"], [data-theme-carousel], [data-theme-card]')).toBeNull();
		expect(container.querySelector(`[role="switch"][aria-label="${copy.darkMode}"]`)).toBeNull();
		expect(container.querySelector(`[role="switch"][aria-label="${copy.autoAppearanceTheme}"], [role="switch"][aria-label="${copy.autoAppearance}"]`)).toBeNull();
		expect(container.textContent).not.toContain(copy.designTheme);
		expect(writes()).toHaveLength(0);
		expect(changed).not.toHaveBeenCalled();
		expect(saved).toEqual({ theme: 'koke', autoTheme: false, darkMode: true, weekStart: 'sun', custom: { keep: 'data' } });
	});

	test('窓の配色は保存済みのテーマのまま、明暗は本体のダークモードに合わせる', async () => {
		const { store } = await import('@/store.js');
		readSettings = async () => ({ theme: 'koke', autoTheme: false, darkMode: !store.r.darkMode.value });
		const { container } = await mountSettings(false);
		const panel = container.querySelector('[data-test-window="modal"]');
		expect(panel?.className).toMatch(/settingsWindow/u);
		expect(panel?.getAttribute('data-panel-theme')).toBe('koke');
		expect(panel?.getAttribute('data-panel-mode')).toBe(store.r.darkMode.value ? 'dark' : 'light');
	});

	test('ほかの設定を保存しても旧テーマ・明暗の保存値を保つ', async () => {
		const saved = { theme: 'hatakyu', autoTheme: false, darkMode: true, animations: true, custom: { keep: 'data' } };
		readSettings = async () => saved;
		const { container, changed } = await mountSettings();
		animationSwitch(container).click(); await flush();
		expect(writes()).toHaveLength(1);
		expect(writes()[0][1]).toMatchObject({ key: 'settings', scope: ['client', 'hatask'], value: { ...saved, animations: false } });
		expect(changed).toHaveBeenCalledWith(expect.objectContaining({ ...saved, animations: false }));
	});
});

describe('Hatask の設定画面の一節（inline）', () => {
	async function mountInline(props: { initialSection?: string; revealNonce?: number }) {
		const changed = vi.fn();
		const state = reactive({ ...props });
		const container = window.document.createElement('div'); window.document.body.append(container);
		const app = createApp({ render: () => h(HataskSettings, { inline: true, initialSection: state.initialSection, revealNonce: state.revealNonce, onChanged: changed }) });
		app.mount(container); mounted.push({ app, container });
		await flush();
		return { container, changed, state };
	}

	test('窓を持たず、旧テーマの配色属性を付けずに外側の色を受け継ぐ', async () => {
		readSettings = async () => ({ theme: 'suri', autoTheme: false, darkMode: true });
		const { container } = await mountInline({});
		expect(container.querySelector('[data-test-window]')).toBeNull();
		const root = container.querySelector<HTMLElement>('[data-inline]');
		expect(root).not.toBeNull();
		expect(root?.hasAttribute('data-hatask-theme')).toBe(false);
		expect(root?.hasAttribute('data-hatask-mode')).toBe(false);
		expect(container.querySelector('[data-hatagoes-setting="calendar"]')).not.toBeNull();
	});

	test('指定した項目へ移り、同じ項目でも revealNonce を増やすともう一度移る', async () => {
		readSettings = async () => ({ theme: 'akatsuki' });
		const { container, state } = await mountInline({ initialSection: 'calendar', revealNonce: 1 });
		await flush();
		const calendar = container.querySelector<HTMLElement>('[data-hatagoes-setting="calendar"]');
		expect(calendar).not.toBeNull();
		expect(window.document.activeElement).toBe(calendar);
		calendar?.blur();
		expect(window.document.activeElement).not.toBe(calendar); // 陽性対照: いったん外れている
		state.revealNonce = 2; await flush(); await flush();
		expect(window.document.activeElement).toBe(calendar);
	});

	test('保存すると changed で新しい値を知らせる', async () => {
		readSettings = async () => ({ theme: 'akatsuki', animations: true });
		const { container, changed } = await mountInline({});
		animationSwitch(container).click(); await flush();
		expect(writes()).toHaveLength(1);
		expect(changed).toHaveBeenCalledWith(expect.objectContaining({ animations: false }));
	});
});

describe('Hatask settings persistence safety', () => {
	test('保存済みの起動時表示が有効でも設定欄を出さない', async () => {
		readSettings = async () => ({ openOnStart: true });
		const { container, changed } = await mountSettings();
		expect(container.querySelector('[data-hatagoes-setting="startup"]')).toBeNull();
		expect(container.querySelector('[role="switch"][aria-label="アプリ起動時にHataskを表示"]')).toBeNull();
		expect(writes()).toHaveLength(0);
		expect(changed).not.toHaveBeenCalled();
	});

	test.each([{ value: null }, { value: [] }, { value: 'invalid' }])('does not enable or overwrite malformed settings: $value', async ({ value }) => {
		readSettings = async () => value;
		const { container, changed } = await mountSettings();
		expect(container.querySelector('[role="alert"]')?.textContent).toBe(i18n.ts._hata._hatask._planner.readFailure);
		expect(container.querySelector('[data-akatsuki-navigation]')).toBeNull();
		expect(container.querySelectorAll('select, [role="switch"]')).toHaveLength(0);
		expect(writes()).toHaveLength(0);
		expect(changed).not.toHaveBeenCalled();
	});

	test('a read failure stays locked until an explicit successful retry', async () => {
		readSettings = async () => { throw Object.assign(new Error('Settings could not be loaded'), { code: 'INTERNAL_ERROR' }); };
		const { container } = await mountSettings();
		expect(container.querySelector('[role="alert"]')).not.toBeNull();
		expect(container.querySelectorAll('[role="switch"]')).toHaveLength(0);
		expect(writes()).toHaveLength(0);
		readSettings = async () => ({ animations: false });
		textButton(container, i18n.ts._hata._hatask._planner.retry).click(); await flush();
		expect(animationSwitch(container).getAttribute('aria-checked')).toBe('false');
		expect(writes()).toHaveLength(0);
	});

	test('pending and failed writes never emit an unsaved value or accept concurrent writes', async () => {
		readSettings = async () => ({ animations: true });
		let rejectSave: (error: Error) => void = () => { throw new Error('Save did not start'); };
		writeSettings = () => new Promise((_resolve, reject) => { rejectSave = reject; });
		const { container, changed } = await mountSettings();
		animationSwitch(container).click(); await flush();
		expect(writes()).toHaveLength(1); // Positive control: the API write actually began.
		expect(changed).not.toHaveBeenCalled();
		expect(animationSwitch(container).getAttribute('aria-checked')).toBe('true');
		expect([...container.querySelectorAll<HTMLButtonElement>('button[role="switch"]')].every(button => button.disabled)).toBe(true);
		animationSwitch(container).click(); await flush();
		expect(writes()).toHaveLength(1);
		rejectSave(new Error('Offline')); await flush();
		expect(container.querySelector('[role="alert"]')?.textContent).toBe(copy.saveFailure);
		expect(changed).not.toHaveBeenCalled();
		expect(animationSwitch(container).getAttribute('aria-checked')).toBe('true');
		writeSettings = async () => undefined;
		animationSwitch(container).click(); await flush();
		expect(writes()).toHaveLength(2);
		expect(changed).toHaveBeenCalledTimes(1);
		expect(animationSwitch(container).getAttribute('aria-checked')).toBe('false');
	});
});

describe('削除したスマホ下部タブ設定', () => {
	test.each([true, false])('embedded=%sで旧設定値があっても欄を表示せず、自動保存しない', async embedded => {
		const saved = {
			theme: 'akatsuki', akatsukiMobileTabs: ['apps', 'hataskapps', 'home', 'cal'],
			akatsukiShortcut: 'meal', custom: { keep: 'data' },
		};
		readSettings = async () => saved;
		const { container, changed } = await mountSettings(embedded);
		expect(container.querySelector('[data-test-window]')?.getAttribute('data-test-window')).toBe(embedded ? 'embedded' : 'modal');
		expect(container.querySelector('[data-hatagoes-setting="animation"]')).not.toBeNull();
		expect(container.querySelector('[data-hatagoes-setting="calendar"]')).not.toBeNull();
		expect(container.querySelector('[data-hatagoes-setting="navigation"], [data-akatsuki-navigation], [data-ak-slot], [data-ak-menu]')).toBeNull();
		expect(container.textContent).not.toContain('スマホの下部タブ');
		expect(writes()).toHaveLength(0);
		expect(changed).not.toHaveBeenCalled();
		// Reading a legacy setting must not mutate the object returned by the API.
		expect(saved.akatsukiMobileTabs).toEqual(['apps', 'hataskapps', 'home', 'cal']);
	});

	test('別の設定を保存しても旧ナビ値を保つ', async () => {
		const saved = {
			theme: 'akatsuki', akatsukiMobileTabs: ['apps', 'hataskapps', 'home', 'cal'],
			akatsukiShortcut: 'meal', custom: { keep: 'data' },
		};
		readSettings = async () => saved;
		const { container, changed } = await mountSettings();
		animationSwitch(container).click(); await flush();
		expect(writes()).toHaveLength(1);
		expect(writes()[0][1]).toMatchObject({ key: 'settings', scope: ['client', 'hatask'], value: { ...saved, animations: false } });
		expect(changed).toHaveBeenCalledWith(expect.objectContaining({ ...saved, animations: false }));
		expect(container.querySelector('[data-akatsuki-navigation]')).toBeNull();
	});
});

// 旗鯖fork(2026-11-26 キャンバス HataskExportReminder*): 書き出しのお知らせ
describe('書き出しの定期的なお知らせ', () => {
	const reminderSwitch = (container: HTMLElement) => container.querySelector<HTMLButtonElement>('[data-hatask-export-reminder] button[role="switch"]')!;

	test('「定期的なお知らせをやめる」を選んだ人は、設定でいつでも戻せる', async () => {
		readSettings = async () => ({ firstSeenAt: '2026-10-01T00:00:00.000Z', off: true });
		const { container } = await mountSettings();
		expect(reminderSwitch(container).getAttribute('aria-checked')).toBe('false');
		reminderSwitch(container).click(); await flush();
		expect(writes().at(-1)?.[1]).toMatchObject({ scope: ['client', 'hatask'], key: 'exportReminder', value: { off: false, firstSeenAt: '2026-10-01T00:00:00.000Z' } });
		await vi.waitFor(() => expect(reminderSwitch(container).getAttribute('aria-checked')).toBe('true'));
	});

	test('記録を書き出したら、最後の書き出しを残す（次のお知らせは30日後）', async () => {
		const file = { format: 'hatask-records-export', version: 1, exportedAt: '2026-11-26T03:00:00.000Z', data: { moods: [], meals: [], flowers: [] } };
		const base = vi.mocked(misskeyApi).getMockImplementation()!;
		vi.mocked(misskeyApi).mockImplementation((async (endpoint: string, params: Record<string, unknown>) => endpoint === 'hatask/records/export' ? file : base(endpoint as never, params as never)) as typeof misskeyApi);
		const createObjectURL = vi.fn(() => 'blob:hatask');
		Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
		vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
		const { container } = await mountSettings();
		textButton(container, i18n.ts._hata._hatask._records.export).click();
		await vi.waitFor(() => expect(writes().some(([, params]) => (params as { key?: string }).key === 'exportReminder')).toBe(true));
		expect(createObjectURL).toHaveBeenCalledTimes(1);
		const saved = writes().find(([, params]) => (params as { key?: string }).key === 'exportReminder')![1] as { value: { lastExportAt: string | null } };
		expect(saved.value.lastExportAt).not.toBeNull();
	});
});
