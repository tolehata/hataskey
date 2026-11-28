/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(2026-11-27 利用者の指示「このまま実装へ」): Hatady の設定を HataFeed の設定と同じ形にする（キャンバス HatadySettingsPC / HatadySettingsMobile）。
// Hatady 専用のテーマのカルーセル・保存・キャンセル・下書きの確認はなくし、テーマは Hatask のテーマの設定へ。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';

const fixtures = vi.hoisted(() => ({
	guide: vi.fn(), stopGuide: vi.fn(), popup: vi.fn(), push: vi.fn(), settings: vi.fn(), close: vi.fn(), save: vi.fn(),
	sync: true as boolean | undefined,
}));
vi.mock('@/i.js', () => ({ get $i() { return { id: 'me', policies: fixtures.sync === undefined ? {} : { canUseHatadySync: fixtures.sync } }; } }));
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});
vi.mock('@/utility/hatady-tutorial-launcher.js', () => ({ showHatadyTutorial: fixtures.guide }));
vi.mock('@/utility/hatagoes-popup.js', () => ({ useHataGoesPopup: () => fixtures.popup }));
vi.mock('@/utility/hatady-prefs.js', () => ({ hatadyTheme: { value: 'espresso' }, saveHatadyDisplay: fixtures.save }));
vi.mock('@/utility/hatafeed-scope.js', async () => {
	const { ref: r } = await import('vue');
	return { useHataFeedScope: () => ({ theme: r('day'), light: r(true), attrs: r({ 'data-hatady-theme': 'look', style: {} }) }) };
});
vi.mock('@/router.js', () => ({ useRouter: () => ({ pushByPath: fixtures.push }) }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) } } }));
vi.mock('@/components/HatadySubjectManager.vue', () => ({ default: { name: 'HatadySubjectManager', template: '<div/>' } }));
vi.mock('@/components/HatadyExportDialog.vue', () => ({ default: { name: 'HatadyExportDialog', template: '<div/>' } }));
vi.mock('@/components/MkWindow.vue', async () => {
	const { defineComponent } = await import('vue');
	return { default: defineComponent({ setup(_, { expose }) { expose({ close: fixtures.close }); }, template: '<section data-window><header><slot name="header"/><button aria-label="閉じる"/></header><slot/></section>' }) };
});
import HatadyDisplaySettings from './HatadyDisplaySettings.vue';
import source from './HatadyDisplaySettings.vue?raw';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';

const cleanups: Array<() => void> = [];
beforeEach(() => {
	fixtures.guide.mockReset().mockResolvedValue(fixtures.stopGuide); fixtures.stopGuide.mockReset();
	fixtures.popup.mockReset().mockReturnValue({ dispose: vi.fn() });
	fixtures.sync = true;
});
afterEach(() => { cleanups.splice(0).forEach(fn => fn()); fixtures.push.mockReset(); fixtures.settings.mockReset(); fixtures.close.mockReset(); fixtures.save.mockReset(); });

async function mount(embedded: boolean, shell = false) {
	const target = window.document.createElement('div'); window.document.body.append(target);
	const app = createApp({ render: () => h(HatadyDisplaySettings, { embedded }) });
	if (shell) app.provide(HATA_GOES_HOST, { active: ref(true), openSettings: fixtures.settings } as never);
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await nextTick();
	return target;
}

function buttons(root: ParentNode) { return [...root.querySelectorAll<HTMLButtonElement>('button')]; }

function button(root: ParentNode, text: string) { return buttons(root).find(item => item.textContent?.includes(text) || item.getAttribute('aria-label')?.includes(text)); }

describe('Hatady の設定（HataFeed の設定と同じ形）', () => {
	test.each([true, false])('embedded=%s は窓か設定の画面の中身かを選び、題は「Hatady の設定」', async embedded => {
		const target = await mount(embedded);
		expect(target.querySelector('[data-window]') != null).toBe(!embedded);
		expect(target.querySelector('[aria-label="閉じる"]') != null).toBe(!embedded);
		const title = embedded ? target.querySelector('h2') : target.querySelector('[data-window] > header');
		expect(title?.textContent).toContain('Hatady の設定');
		// 窓の題は窓の見出しが受け持つ（中に同じ題を重ねない）
		expect([...target.querySelectorAll('h2')].filter(item => item.textContent === 'Hatady の設定')).toHaveLength(embedded ? 1 : 0);
	});

	test('専用のテーマのカルーセル・保存・キャンセルはなく、何を押しても Hatady のテーマは保存しない', async () => {
		const target = await mount(false);
		expect(target.querySelector('[data-theme]')).toBeNull();
		expect(target.querySelector('[aria-label="前のテーマ"], [aria-label="次のテーマ"]')).toBeNull();
		expect(button(target, '保存')).toBeUndefined();
		expect(button(target, 'キャンセル')).toBeUndefined();
		expect(target.querySelector('input, select')).toBeNull();
		for (const item of buttons(target)) item.click();
		await nextTick();
		expect(fixtures.save).not.toHaveBeenCalled();
		expect(source).not.toContain('saveHatadyDisplay');
		expect(source).not.toContain('HatadyDraftPrompt');
	});

	test('テーマは Hatask のテーマを1行で見せ、外では Hatask の設定へ、シェルの中では窓を閉じて「テーマを選ぶ」へ', async () => {
		const outside = await mount(true);
		// 設定の画面に埋め込むときは、その画面の色
		expect(outside.querySelector('[data-embedded="true"]')?.getAttribute('data-hatady-theme')).toBe('hataskey');
		const rows = outside.querySelectorAll<HTMLButtonElement>('[data-hatagoes-setting="theme"] button');
		expect(rows).toHaveLength(1);
		expect(rows[0].textContent).toContain('昼');
		expect(rows[0].textContent).toContain('Hatask のテーマ');
		expect(rows[0].textContent).toContain('Hatask の設定');
		rows[0].click();
		expect(fixtures.push).toHaveBeenCalledWith('/hatask?view=settings');
		const inside = await mount(false, true);
		expect(inside.querySelector('[data-window]')?.getAttribute('data-hatady-theme')).toBe('look');
		inside.querySelector<HTMLButtonElement>('[data-hatagoes-setting="theme"] button')!.click();
		expect(fixtures.close).toHaveBeenCalledOnce();
		expect(fixtures.settings).toHaveBeenCalledWith('hatask', 'themePicker');
		expect(fixtures.push).toHaveBeenCalledOnce();
	});

	test('記録の操作は1行の帯で、短い名前・正式な名前は読み上げとツールチップ。押すと今と同じ窓を開く', async () => {
		const target = await mount(false);
		const group = target.querySelector<HTMLElement>('[data-hatagoes-setting="manage"] [role="group"][aria-label="記録の操作"]')!;
		expect(group.classList.contains('hf-band')).toBe(true);
		expect(buttons(group).map(item => item.textContent)).toEqual(['分野', '書き出し']);
		expect(buttons(group).map(item => [item.getAttribute('aria-label'), item.getAttribute('title')])).toEqual([['分野を管理', '分野を管理'], ['記録を書き出す', '記録を書き出す']]);
		expect(buttons(group).map(item => item.querySelector('i')?.className)).toEqual(['ti ti-palette', 'ti ti-download']);
		buttons(group)[0].click();
		await vi.waitFor(() => expect(fixtures.popup).toHaveBeenCalledTimes(1));
		buttons(group)[1].click();
		await vi.waitFor(() => expect(fixtures.popup).toHaveBeenCalledTimes(2));
		expect(fixtures.popup.mock.calls.map(call => call[0].name)).toEqual(['HatadySubjectManager', 'HatadyExportDialog']);
		expect(fixtures.close).not.toHaveBeenCalled();
	});

	test.each([true, false])('embedded=%s のチュートリアルは記録と同じ帯で、窓を閉じずに案内をもう一度見せる', async embedded => {
		const target = await mount(embedded);
		const tutorials = target.querySelector<HTMLElement>('[data-hatagoes-setting="tutorials"]')!;
		const band = tutorials.querySelector<HTMLElement>('.hf-band')!;
		expect(target.querySelector('[role="group"][aria-label="記録の操作"]')!.className).toBe(band.className);
		expect([...band.children].map(item => [item.querySelector('i')?.className, item.textContent, item.getAttribute('title')])).toEqual([
			['ti ti-book', '使い方', 'Hatadyの使い方'],
			['ti ti-sparkles', '新しいところ', '新しくなったHatady'],
		]);
		for (const [label, kind] of [['使い方', 'initial'], ['新しいところ', 'update']]) {
			const anchor = button(band, label)!;
			anchor.click(); await nextTick();
			expect(fixtures.guide).toHaveBeenLastCalledWith(expect.objectContaining({ kind, replay: true, anchorElement: anchor, popup: fixtures.popup }));
			expect(fixtures.guide.mock.lastCall![0].isActive()).toBe(true);
		}
		expect(fixtures.close).not.toHaveBeenCalled();
		cleanups.pop()!();
		expect(fixtures.guide.mock.lastCall![0].isActive()).toBe(false);
		expect(fixtures.stopGuide).toHaveBeenCalledOnce();
	});

	test.each([[true, true], [undefined, true], [false, false]] as const)('端末間の同期（ポリシー=%s）は知らせるだけの1行の札', async (policy, enabled) => {
		fixtures.sync = policy;
		const target = await mount(false);
		const sync = target.querySelector<HTMLElement>('[data-hatagoes-setting="sync"]')!;
		expect(sync.querySelector('h2')?.textContent).toBe('端末間の同期');
		expect(sync.querySelector('button, input')).toBeNull();
		expect(sync.querySelector('[data-sync-state]')?.getAttribute('data-sync-state')).toBe(enabled ? 'on' : 'off');
		if (enabled) {
			expect(sync.textContent).toContain('有効');
			expect(sync.textContent).toContain('全端末でデータを共有します');
			// テーマは Hatask のテーマになるので「テーマなどの表示設定」は出さない
			expect([...sync.querySelectorAll('li')].map(item => item.textContent?.trim())).toEqual(['学習ログ・タイムライン', '本棚・読書の進捗', 'プロフィール・得意／苦手／興味']);
		} else {
			expect(sync.textContent).toContain('無効');
			expect(sync.textContent).toContain('お使いのアカウントでは端末間共有が無効になっています');
			expect(sync.textContent).toContain('この端末にのみ保存されます。');
			expect(sync.querySelectorAll('li')).toHaveLength(0);
		}
	});

	test('節の並びは テーマ／記録／チュートリアル／端末間の同期。帯の形は共有の CSS に任せ、埋め込みは自然な高さ', async () => {
		const target = await mount(true);
		expect([...target.querySelectorAll('[data-hatagoes-setting]')].map(item => item.getAttribute('data-hatagoes-setting'))).toEqual(['theme', 'manage', 'tutorials', 'sync']);
		expect([...target.querySelectorAll('[data-hatagoes-setting] h2')].map(item => item.textContent)).toEqual(['テーマ', '記録', 'チュートリアル', '端末間の同期']);
		expect(target.querySelector('[data-settings-search-group-id="settings.group.hatady-display-settings"]')).not.toBeNull();
		expect(source).toContain('hatafeed-scope');
		expect(source).not.toMatch(/grid-auto-flow/u);
		expect(source).toContain('.surface[data-embedded=\'true\'] { height: auto; min-height: 0; overflow: visible;');
	});
});
