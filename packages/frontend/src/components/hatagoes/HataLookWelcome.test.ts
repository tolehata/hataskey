/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) } } }));
vi.mock('@/i.js', () => ({ $i: { id: 'me', bannerUrl: 'https://example.invalid/banner.webp' } }));
// os.claimZIndex と同じ数え方（優先度ごとの土台から 100 ずつ上がる）
const zIndexes = vi.hoisted(() => ({ veryLow: 500000, low: 1000000, middle: 2000000, high: 3000000 }));
vi.mock('@/os.js', () => ({ claimZIndex: (priority: keyof typeof zIndexes = 'low') => (zIndexes[priority] += 100) }));
import HataLookPicker from './HataLookPicker.vue';
import HataLookWelcome from './HataLookWelcome.vue';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { HATA_LOOK_THEMES } from '@/utility/hata-look.js';
import { claimZIndex } from '@/os.js';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

async function flush() { for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); } }

function mountWith(render: () => ReturnType<typeof h>) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	return target;
}

describe('HataLookPicker', () => {
	beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 10, 20, 12)); });
	afterEach(() => { vi.useRealTimers(); });

	test('only the theme in season wears the pick tag', async () => {
		vi.setSystemTime(new Date(2026, 11, 12, 12));
		const target = mountWith(() => h(HataLookPicker, { modelValue: 'day' }));
		await flush();
		expect([...target.querySelectorAll('[data-season-pick]')].map(tag => tag.closest('[data-theme]')?.getAttribute('data-theme'))).toEqual(['holly']);
		expect(target.querySelector('[data-theme="holly"] [data-season-pick]')?.textContent).toBe('おすすめ');
	});

	test('no tag out of season', async () => {
		const target = mountWith(() => h(HataLookPicker, { modelValue: 'day' }));
		await flush();
		expect(target.querySelectorAll('[data-season-pick]')).toHaveLength(0);
	});

	// Hatask 統合の段階⑤：18種を系統ごとに並べる。2026-11-27：芽吹き（Sprout・Firefly）を足して20種・9系統。
	// 2026-12-02：ハタキュ（らくがき・よふかし）を足して22種・10系統。
	// 2026-12-12：季節にクリスマス（holly）・お正月（shogatsu）を足して24種。
	test('twenty-four cards in ten families, each painted with its own theme, one checked', async () => {
		const target = mountWith(() => h(HataLookPicker, { modelValue: 'yuki' }));
		await flush();
		const radios = [...target.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
		expect(radios.map(radio => radio.textContent?.replace(/\s+/g, ''))).toEqual([
			'Night夜', 'Day昼', 'Sumi墨', 'Yuki雪', 'Sakura桜', 'Koke苔', 'Noel聖夜', 'Hinata陽だまり', 'Christmasクリスマス', 'NewYearお正月',
			'Latteラテ', 'Espressoエスプレッソ', 'Sodaソーダ', 'Neonネオン', 'Paperペーパー', 'Slateスレート', 'Parchment羊皮紙', 'Walnutウォルナット', 'Nebula星雲', 'Opalオパール',
			'Sprout芽吹き', 'Firefly蛍', 'Rakugakiらくがき', 'Yofukashiよふかし',
		]);
		expect([...target.querySelectorAll('[role="group"]')].map(group => [group.getAttribute('aria-label'), group.querySelectorAll('[role="radio"]').length])).toEqual([
			['定番', 2], ['和', 4], ['季節', 4], ['コーヒー', 2], ['ポップ', 2], ['ライト', 2], ['アンティーク', 2], ['オーロラ', 2], ['芽吹き', 2], ['ハタキュ', 2],
		]);
		expect(radios.filter(radio => radio.getAttribute('aria-checked') === 'true').map(radio => radio.dataset.theme)).toEqual(['yuki']);
		expect(radios.map(radio => radio.tabIndex).filter(index => index === 0)).toHaveLength(1);
		expect(radios[3].tabIndex).toBe(0);
		// オーロラの見本にはにじみとグラデーション
		const nebula = target.querySelector<HTMLElement>('[data-theme="nebula"]')!.getAttribute('style') ?? '';
		expect(nebula).toContain('--c-bg-image: radial-gradient');
		expect(nebula).toContain('--c-fill: linear-gradient');
		expect(target.querySelector<HTMLElement>('[data-theme="night"]')!.getAttribute('style')).toContain('--c-bg-image: none');
		expect(radios[4].getAttribute('style')).toContain('--c-accent: #C2416A');
		expect(radios[0].getAttribute('style')).toContain('--c-bg: #0E1117');
		expect(target.querySelector('[role="radiogroup"]')?.getAttribute('aria-label')).toBe('テーマ');
	});

	test('a click or an arrow key chooses; disabled chooses nothing', async () => {
		const state = reactive({ value: 'night' as HataLookTheme, disabled: false });
		const picked: string[] = [];
		const target = mountWith(() => h(HataLookPicker, { modelValue: state.value, disabled: state.disabled, 'onUpdate:modelValue': (theme: HataLookTheme) => { picked.push(theme); state.value = theme; } }));
		await flush();
		target.querySelector<HTMLButtonElement>('[data-theme="noel"]')!.click();
		await flush();
		target.querySelector('[role="radiogroup"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
		await flush();
		target.querySelector('[role="radiogroup"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
		await flush();
		// 矢印キーは系統をまたいで次へ（陽だまりの次は、同じ季節のクリスマス）
		expect(picked).toEqual(['noel', 'hinata', 'holly']);
		target.querySelector<HTMLButtonElement>('[data-theme="holly"]')!.click();
		expect(picked).toHaveLength(3);
		state.disabled = true;
		await flush();
		target.querySelector<HTMLButtonElement>('[data-theme="day"]')!.click();
		expect(picked).toHaveLength(3);
	});
});

describe('HataLookWelcome', () => {
	const dialog = (target: HTMLElement) => target.querySelector<HTMLElement>('[role="dialog"]')!;
	const root = (target: HTMLElement) => dialog(target).parentElement!;
	const start = (target: HTMLElement) => [...target.querySelectorAll<HTMLButtonElement>('button')].find(button => ['Start', 'Saving'].includes(button.textContent?.trim() ?? ''))!;
	const press = (el: Element, key: string, shiftKey = false) => { const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }); el.dispatchEvent(event); return event; };

	test('the new-design wording for people from the previous version, in the chosen theme, and Start sends the choice', async () => {
		const started: string[] = [], previews: string[] = [];
		const target = mountWith(() => h(HataLookWelcome, { migrating: true, initial: 'day', onStart: (theme: string) => started.push(theme), onPreview: (theme: string) => previews.push(theme) }));
		await flush();
		const window_ = dialog(target);
		expect(window_.getAttribute('aria-modal')).toBe('true');
		expect(window_.querySelector(`#${CSS.escape(window_.getAttribute('aria-labelledby')!)}`)?.textContent).toBe('デザインが新しくなりました');
		expect(window_.querySelector(`#${CSS.escape(window_.getAttribute('aria-describedby')!)}`)?.textContent).toBe('新しい24種類のテーマから、使うテーマを選択してください。');
		expect(window_.textContent).toContain('テーマは、あとから設定でいつでも変更できます。');
		expect(root(target).getAttribute('style')).toContain('--hl-bg: #F3F1EC');
		window_.querySelector<HTMLButtonElement>('[data-theme="noel"]')!.click();
		await flush();
		expect(root(target).getAttribute('style')).toContain('--hl-bg: #1A0D10');
		expect(previews).toEqual(['day', 'noel']);
		expect(started).toEqual([]);
		start(target).click();
		expect(started).toEqual(['noel']);
	});

	test('Choose Your Theme for new people; focus starts on the chosen swatch', async () => {
		const target = mountWith(() => h(HataLookWelcome, { migrating: false, initial: 'night' }));
		await flush();
		expect(target.querySelector('h1')?.textContent).toBe('Choose Your Theme');
		expect(target.textContent).toContain('ようこそ。Hatask で使うテーマを選択してください。');
		expect(target.textContent).not.toContain('デザインが新しくなりました');
		expect(window.document.activeElement?.getAttribute('data-theme')).toBe('night');
	});

	test('every theme is on one list, families paired so that four columns fill up', async () => {
		const target = mountWith(() => h(HataLookWelcome, { migrating: false, initial: 'night' }));
		await flush();
		const ids = [...target.querySelectorAll<HTMLElement>('[role="radio"]')].map(radio => radio.dataset.theme);
		expect([...ids].sort()).toEqual([...HATA_LOOK_THEMES].sort());
		expect([...target.querySelectorAll('[data-family]')].map(family => family.getAttribute('data-family'))).toEqual(['basic', 'coffee', 'season', 'wa', 'pop', 'light', 'antique', 'aurora', 'sprout', 'hatakyu']);
		// 4 列の行を、2 種の系統 2 つか 4 種の系統 1 つで埋める（途中で空きができない）
		let filled = 0;
		for (const family of target.querySelectorAll('[data-family]')) {
			const width = family.hasAttribute('data-wide') ? 4 : 2;
			expect(filled % 4 + width).toBeLessThanOrEqual(4);
			filled += width;
		}
		expect(target.querySelector<HTMLElement>('[data-theme="nebula"]')!.getAttribute('style')).toContain('--c-fill: linear-gradient');
		expect(target.querySelector('[role="radiogroup"]')?.getAttribute('aria-labelledby')).toBe(target.querySelector('h1')!.id);
	});

	test('the theme in season wears the pick tag', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date(2026, 11, 25, 12));
		try {
			const target = mountWith(() => h(HataLookWelcome, { migrating: false, initial: 'night' }));
			await flush();
			expect([...target.querySelectorAll('[data-season-pick]')].map(tag => [tag.closest('[data-theme]')?.getAttribute('data-theme'), tag.textContent])).toEqual([['holly', 'おすすめ']]);
		} finally {
			vi.useRealTimers();
		}
	});

	test('arrow keys move through the swatches in the shown order and wrap around', async () => {
		const target = mountWith(() => h(HataLookWelcome, { migrating: false, initial: 'day' }));
		await flush();
		const moved: (string | null | undefined)[] = [];
		for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowLeft', 'ArrowLeft']) {
			press(window.document.activeElement!, key);
			await flush();
			moved.push(window.document.activeElement?.getAttribute('data-theme'));
		}
		expect(moved).toEqual(['latte', 'espresso', 'latte', 'day', 'night', 'yofukashi']);
		expect(target.querySelectorAll('[role="radio"][tabindex="0"]')).toHaveLength(1);
		expect(target.querySelector('[aria-checked="true"]')?.getAttribute('data-theme')).toBe('yofukashi');
	});

	test('only Start leaves the window: Escape and a press outside do nothing', async () => {
		const started = vi.fn();
		const target = mountWith(() => h(HataLookWelcome, { migrating: false, initial: 'night', onStart: started }));
		await flush();
		press(window.document.activeElement!, 'Escape');
		const scrim = target.querySelector<HTMLElement>('[data-look-scrim]')!;
		const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
		scrim.dispatchEvent(down);
		scrim.click();
		await flush();
		expect(down.defaultPrevented).toBe(true);
		expect(dialog(target)).not.toBeNull();
		expect(started).not.toHaveBeenCalled();
		expect(window.document.activeElement?.getAttribute('data-theme')).toBe('night');
	});

	test('Tab stays between the checked swatch and Start, the page behind is inert, and focus returns afterwards', async () => {
		const behind = window.document.createElement('button');
		window.document.body.append(behind);
		behind.focus();
		try {
			const target = mountWith(() => h(HataLookWelcome, { migrating: false, initial: 'night' }));
			await flush();
			expect(behind.inert).toBe(true);
			const checked = target.querySelector<HTMLElement>('[data-theme="night"]')!;
			expect(press(checked, 'Tab', true).defaultPrevented).toBe(true);
			expect(window.document.activeElement).toBe(start(target));
			press(start(target), 'Tab');
			expect(window.document.activeElement).toBe(checked);
			cleanup?.();
			cleanup = undefined;
			expect(behind.inert).toBe(false);
			expect(window.document.activeElement).toBe(behind);
		} finally {
			behind.remove();
		}
	});

	// 旗鯖fork(2026-12-02 利用者の指摘): デッキ UI では Hatask が窓（MkPageWindow）の中に開き、窓は os.claimZIndex('low') で前に出る。
	// 最初のテーマ選択が窓の裏に回ると、Start が窓に隠れて先へ進めない。窓を押して前に出し直しても、選び終えるまでは前に出たまま。
	test('in the deck UI it stays in front of the window Hatask opened in, even after the window is brought forward', async () => {
		const windowZ = claimZIndex('low');
		const target = mountWith(() => h(HataLookWelcome, { migrating: false, initial: 'night' }));
		await flush();
		let raisedZ = windowZ;
		for (let i = 0; i < 50; i++) raisedZ = claimZIndex('low');
		expect(Number(root(target).style.zIndex)).toBeGreaterThan(raisedZ);
	});

	test('while saving everything waits, and a failure is announced with Start focused again', async () => {
		const props = reactive({ migrating: true, initial: 'night' as HataLookTheme, saving: false, error: null as string | null });
		const target = mountWith(() => h(HataLookWelcome, props));
		await flush();
		start(target).focus();
		props.saving = true;
		await flush();
		expect(start(target).textContent?.trim()).toBe('Saving');
		expect(start(target).disabled).toBe(true);
		expect(target.querySelector<HTMLButtonElement>('[data-theme="koke"]')!.disabled).toBe(true);
		start(target).blur();
		props.saving = false;
		props.error = '保存できませんでした。もう一度お試しください。';
		await flush();
		expect(target.querySelector('[role="alert"]')?.textContent).toBe('保存できませんでした。もう一度お試しください。');
		expect(window.document.activeElement).toBe(start(target));
	});
});
