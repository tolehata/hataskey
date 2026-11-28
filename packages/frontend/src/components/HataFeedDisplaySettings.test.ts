/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
const fixtures = vi.hoisted(() => ({ guide: vi.fn(), stopGuide: vi.fn(), push: vi.fn(), settings: vi.fn(), close: vi.fn(), api: vi.fn(), form: vi.fn(), popup: vi.fn(), confirm: vi.fn(), staff: true, manage: false, available: true, failLoad: false, projects: [
	{ id: 'official', name: 'Hataskey', ownerId: null, isOfficial: true, suspended: false, description: '公式', genre: null, url: null, color: null },
	{ id: 'own', name: '自分のプロジェクト', ownerId: 'me', isOfficial: false, suspended: false, description: '説明', genre: 'ツール', url: 'https://example.test/repo', color: '#41b883' },
	{ id: 'other', name: '別のプロジェクト', ownerId: 'other', isOfficial: false, suspended: false, description: '', genre: null, url: null, color: null },
] }));
vi.mock('@/i.js', () => ({ $i: { id: 'me', get policies() { return { canManageCustomEmojis: fixtures.manage }; } }, get iAmModerator() { return fixtures.staff; } }));
vi.mock('@/utility/hatafeed-tutorial-launcher.js', () => ({ showHataFeedTutorial: fixtures.guide }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixtures.api }));
vi.mock('@/os.js', () => ({ form: fixtures.form, popup: fixtures.popup, confirm: fixtures.confirm, toast: vi.fn() }));
vi.mock('@/components/HataFeedExportWindow.vue', () => ({ default: { name: 'HataFeedExportWindow', template: '<div/>' } }));
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	const i18n = createTestHataskI18n();
	return { i18n };
});
vi.mock('@/utility/hatafeed-scope.js', async () => {
	const { ref } = await import('vue');
	return { useHataFeedScope: () => ({ theme: ref('day'), light: ref(true), attrs: ref({ 'data-hatady-theme': 'look', style: {} }) }) };
});
vi.mock('@/router.js', () => ({ useRouter: () => ({ pushByPath: fixtures.push }) }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) } } }));
vi.mock('@/components/MkWindow.vue', async () => {
	const { defineComponent } = await import('vue');
	return { default: defineComponent({ setup(_, { expose }) { expose({ close: fixtures.close }); }, template: '<section data-window><header><slot name="header"/><button aria-label="閉じる"/></header><slot/></section>' }) };
});
import HataFeedDisplaySettings from './HataFeedDisplaySettings.vue';
import source from './HataFeedDisplaySettings.vue?raw';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { hataFeedProjectId } from '@/utility/hatafeed-ui.js';
const cleanups: Array<() => void> = [];
beforeEach(() => {
	fixtures.guide.mockReset().mockResolvedValue(fixtures.stopGuide); fixtures.stopGuide.mockReset();
	fixtures.staff = true; fixtures.manage = false; fixtures.available = true; fixtures.failLoad = false;
	hataFeedProjectId.value = null;
	fixtures.form.mockReset().mockResolvedValue({ canceled: true });
	fixtures.confirm.mockReset().mockResolvedValue({ canceled: true });
	fixtures.popup.mockReset().mockReturnValue({ dispose: vi.fn() });
	fixtures.api.mockReset().mockImplementation(async (endpoint: string) => {
		if (endpoint.endsWith('/available')) return { available: fixtures.available, isStaff: fixtures.staff };
		if (endpoint.endsWith('/projects')) {
			if (fixtures.failLoad) throw new Error('load failed');
			return structuredClone(fixtures.projects);
		}
		return {};
	});
});
afterEach(() => { cleanups.splice(0).forEach(fn => fn()); fixtures.push.mockReset(); fixtures.settings.mockReset(); fixtures.close.mockReset(); });

async function mount(embedded: boolean, onProjectsChanged = vi.fn(), shell = false) {
	const target = window.document.createElement('div'); window.document.body.append(target);
	const app = createApp({ render: () => h(HataFeedDisplaySettings, { embedded, onProjectsChanged }) });
	if (shell) app.provide(HATA_GOES_HOST, { active: ref(true), openSettings: fixtures.settings } as never);
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await vi.waitFor(() => expect(target.querySelector('[aria-label="プロジェクト設定"] [role="status"]')).toBeNull());
	return target;
}

function selectedProjectName(target: HTMLElement) {
	const select = target.querySelector<HTMLSelectElement>('[aria-label="対象のプロジェクト"]')!;
	return select.options[select.selectedIndex]?.textContent;
}

function button(target: HTMLElement, text: string) { return [...target.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent?.includes(text) || item.getAttribute('aria-label')?.includes(text)); }

async function selectProject(target: HTMLElement, id: string) {
	const select = target.querySelector<HTMLSelectElement>('[aria-label="対象のプロジェクト"]')!;
	select.value = id; select.dispatchEvent(new Event('change')); await nextTick();
}

describe('HataFeed display settings', () => {
	test.each([true, false])('embedded=%s chooses the correct shell and close controls', async embedded => {
		const target = await mount(embedded);
		expect(target.querySelector('[data-window]') != null).toBe(!embedded);
		expect(target.querySelector('[aria-label="閉じる"]') != null).toBe(!embedded);
		const close = [...target.querySelectorAll('button')].find(button => button.textContent === '閉じる');
		expect(close).toBeUndefined();
		expect(button(target, 'エクスポート')).toBeDefined();
		expect(button(target, 'プロジェクトを編集')).toBeDefined();
		expect(fixtures.close).not.toHaveBeenCalled();
	});

	test.each([true, false])('カスタム絵文字の管理の権限（%s）を案内に渡す', async manage => {
		fixtures.manage = manage;
		const target = await mount(false);
		button(target, '使い方')!.click(); await nextTick();
		expect(fixtures.guide.mock.lastCall![0].canManage).toBe(manage);
	});

	test.each([true, false])('embedded=%s replays both guides without closing settings or persisting completion', async embedded => {
		const target = await mount(embedded);
		for (const [label, kind] of [['使い方', 'initial'], ['新しいところ', 'update']]) {
			const anchor = button(target, label)!;
			anchor.click(); await nextTick();
			expect(fixtures.guide).toHaveBeenLastCalledWith(expect.objectContaining({ kind, replay: true, isStaff: true, anchorElement: anchor }));
			expect(fixtures.guide.mock.lastCall![0].isActive()).toBe(true);
		}
		expect(fixtures.close).not.toHaveBeenCalled();
		expect(fixtures.api.mock.calls.every(([endpoint]) => endpoint.endsWith('/available') || endpoint.endsWith('/projects'))).toBe(true);
		cleanups.pop()!();
		expect(fixtures.guide.mock.lastCall![0].isActive()).toBe(false);
		expect(fixtures.stopGuide).toHaveBeenCalledOnce();
	});

	test.each(['official', 'own'])('exports the selected project %s from settings without immediately exporting data', async id => {
		const target = await mount(true); await selectProject(target, id);
		button(target, 'エクスポート')!.click();
		await vi.waitFor(() => expect(fixtures.popup).toHaveBeenCalledOnce());
		expect(fixtures.popup.mock.calls[0][0].name).toBe('HataFeedExportWindow');
		expect(fixtures.popup.mock.calls[0][1]).toEqual({ projectId: id, projectName: id === 'official' ? 'Hataskey' : '自分のプロジェクト' });
		expect(fixtures.api.mock.calls.every(([endpoint]) => endpoint.endsWith('/available') || endpoint.endsWith('/projects'))).toBe(true);
	});

	test.each(['official', 'own'])('edits project %s with existing values and refreshes the selected name', async id => {
		const changed = vi.fn(); const target = await mount(false, changed); await selectProject(target, id);
		const project = fixtures.projects.find(item => item.id === id)!;
		const updated = { name: '変更した名前', genre: '新しいジャンル', description: '変更した説明', url: '', color: '' };
		fixtures.form.mockResolvedValueOnce({ canceled: false, result: updated });
		fixtures.api.mockImplementation(async (endpoint: string) => endpoint.endsWith('/projects') ? fixtures.projects.map(item => item.id === project.id ? { ...item, ...updated } : item) : {});
		button(target, 'プロジェクトを編集')!.click();
		await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
		expect(fixtures.form.mock.calls[0][1].name.default).toBe(project.name);
		expect(fixtures.form.mock.calls[0][1].url.default).toBe(project.url ?? '');
		expect(fixtures.api).toHaveBeenCalledWith('hata/feedback/projects/update', { projectId: project.id, ...updated, color: null, url: null });
		expect(selectedProjectName(target)).toBe('変更した名前');
		expect(fixtures.close).not.toHaveBeenCalled();
	});

	test('canceling a project edit does not save or emit a change', async () => {
		const changed = vi.fn(); const target = await mount(false, changed);
		button(target, 'プロジェクトを編集')!.click(); await nextTick(); await nextTick();
		expect(fixtures.form).toHaveBeenCalledOnce();
		expect(fixtures.api).not.toHaveBeenCalledWith('hata/feedback/projects/update', expect.anything());
		expect(changed).not.toHaveBeenCalled();
	});

	test('削除を確認すると初期プロジェクトを削除し、残りの実在プロジェクトへ切り替える', async () => {
		const changed = vi.fn();
		const target = await mount(true, changed);
		fixtures.confirm.mockResolvedValueOnce({ canceled: false });
		fixtures.api.mockImplementation(async (endpoint: string) => endpoint.endsWith('/projects') ? fixtures.projects.slice(1) : {});
		const remove = button(target, 'プロジェクトを削除');
		expect(remove).toBeDefined();
		remove!.click();
		await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
		expect(fixtures.confirm.mock.calls[0][0].text).toContain('イシュー・会話');
		expect(fixtures.api).toHaveBeenCalledWith('hata/feedback/projects/delete', { projectId: 'official' });
		expect(selectedProjectName(target)).toBe('自分のプロジェクト');
		expect(target.querySelector('option[value="official"]')).toBeNull();
	});

	test('failed edits keep the selected project and allow retry', async () => {
		const changed = vi.fn(); const target = await mount(true, changed); await selectProject(target, 'own');
		fixtures.form.mockResolvedValueOnce({ canceled: false, result: { name: '失敗する変更' } });
		fixtures.api.mockRejectedValueOnce(new Error('update rejected'));
		button(target, 'プロジェクトを編集')!.click();
		await vi.waitFor(() => expect(target.querySelector('[role="alert"]')?.textContent).toContain('更新できませんでした'));
		expect(button(target, 'プロジェクトを編集')!.disabled).toBe(false);
		expect(selectedProjectName(target)).toBe('自分のプロジェクト');
		expect(changed).not.toHaveBeenCalled();
	});

	// 利用者の指示（2026-11-25）：プロジェクトの操作は1行。短い名前を見せ、正式な名前は読み上げとツールチップ
	test('puts the project actions on one line with short labels', async () => {
		const target = await mount(true);
		const group = target.querySelector<HTMLElement>('[role="group"][aria-label="プロジェクトの操作"]')!;
		expect([...group.querySelectorAll('button')].map(item => item.textContent)).toEqual(['書き出し', '編集', '追加', '停止', '削除']);
		for (const item of group.querySelectorAll('button')) expect(item.getAttribute('aria-label')?.length).toBeGreaterThan(item.textContent!.length);
		expect([...group.querySelectorAll('[data-danger]')].map(item => item.textContent)).toEqual(['削除']);
	});

	// 利用者の指示（2026-11-25）：チュートリアルも、上のプロジェクトの操作と同じ帯にする
	test.each([true, false])('embedded=%s shows the tutorials in the same one-line band as the project actions', async embedded => {
		const target = await mount(embedded);
		const tutorials = target.querySelector<HTMLElement>('[data-hatagoes-setting="tutorials"]')!;
		const band = tutorials.querySelector<HTMLElement>('.hf-band')!;
		expect(target.querySelector('[role="group"][aria-label="プロジェクトの操作"]')!.className).toBe(band.className);
		expect([...tutorials.querySelectorAll('button')].every(item => item.parentElement === band)).toBe(true);
		expect([...band.children].map(item => [item.className, item.querySelector('i')?.className, item.textContent, item.getAttribute('title')])).toEqual([
			['', 'ti ti-book', '使い方', 'HataFeedの使い方'],
			['', 'ti ti-sparkles', '新しいところ', '新しくなったHataFeed'],
		]);
		expect(target.querySelector('.ti-chevron-right')?.closest('[data-hatagoes-setting]')?.getAttribute('data-hatagoes-setting')).toBe('theme');
		// 帯の形は共有の CSS に1つだけ。各部品には持たない
		const css = readFileSync(resolve(process.cwd(), 'src/components/hatafeed-ui.css'), 'utf8');
		expect(css).toMatch(/\n\.hatafeed-scope \.hf-band \{[^}]*grid-auto-flow: column; grid-auto-columns: minmax\(0, 1fr\);/u);
		expect(css).toMatch(/\n\.hatafeed-scope \.hf-band > button \{[^}]*min-height: 64px;[^}]*white-space: nowrap;/u);
		for (const name of ['HataFeedProjectSettings', 'HataFeedDisplaySettings']) {
			const text = readFileSync(resolve(process.cwd(), `src/components/${name}.vue`), 'utf8');
			expect(text).not.toMatch(/grid-auto-flow|flex-wrap/u);
		}
	});

	test('non-staff can export only their project and cannot manage projects', async () => {
		fixtures.staff = false; const target = await mount(true);
		for (const id of ['official', 'other', 'own']) {
			await selectProject(target, id);
			expect(!!button(target, 'エクスポート')).toBe(id === 'own');
			expect(button(target, 'プロジェクトを編集')).toBeUndefined();
			expect(target.querySelector('.ti-plus')).toBeNull();
		}
	});

	test('access denial does not fetch projects; failed loading can be retried', async () => {
		fixtures.available = false; const denied = await mount(true);
		expect(denied.querySelector('select')).toBeNull();
		expect(fixtures.api).not.toHaveBeenCalledWith('hata/feedback/projects', expect.anything());
		fixtures.available = true; fixtures.failLoad = true; const target = await mount(false);
		expect(target.querySelector('[role="alert"]')?.textContent).toContain('読み込めませんでした');
		fixtures.failLoad = false; button(target, '再読み込み')!.click();
		await vi.waitFor(() => expect(target.querySelector('select')).not.toBeNull());
	});
	test('HataFeed 専用のテーマと若葉は無く、Hatask のテーマの設定を開く（シェルの中では窓を閉じてシェルの設定へ）', async () => {
		const outside = await mount(true);
		// 設定の画面に埋め込むときは、その画面の色
		expect(outside.querySelector('[data-embedded="true"]')?.getAttribute('data-hatady-theme')).toBe('hataskey');
		expect(outside.querySelector('input[type="checkbox"]')).toBeNull();
		expect(outside.querySelector('[data-hatagoes-setting="leaves"]')).toBeNull();
		const row = outside.querySelector<HTMLButtonElement>('[data-hatagoes-setting="theme"] button')!;
		expect(row.textContent).toContain('昼');
		expect(outside.querySelectorAll('[data-hatagoes-setting="theme"] button')).toHaveLength(1);
		row.click();
		expect(fixtures.push).toHaveBeenCalledWith('/hatask?view=settings');
		const inside = await mount(false, vi.fn(), true);
		expect(inside.querySelector('[data-window]')?.getAttribute('data-hatady-theme')).toBe('look');
		inside.querySelector<HTMLButtonElement>('[data-hatagoes-setting="theme"] button')!.click();
		expect(fixtures.close).toHaveBeenCalledOnce();
		// 旗鯖fork(2026-11-26 利用者の指示): 設定の画面の先頭ではなく、テーマを選ぶ窓まで一度に開く
		expect(fixtures.settings).toHaveBeenCalledWith('hatask', 'themePicker');
		expect(fixtures.push).toHaveBeenCalledOnce();
	});
	test('embedded content has natural height and vertical touch scroll is not intercepted', () => {
		expect(source).toContain('.surface[data-embedded=\'true\'] { height: auto; min-height: 0; overflow: visible;');
		expect(source).not.toContain('@wheel');
	});
});
