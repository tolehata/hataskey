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
	test('NEW LOOK for people from the previous version, in the chosen theme, and Start sends the choice', async () => {
		const started: string[] = [];
		const target = mountWith(() => h(HataLookWelcome, { migrating: true, initial: 'day', onStart: (theme: string) => started.push(theme) }));
		await flush();
		const root = target.querySelector<HTMLElement>('[role="dialog"]')!;
		expect(root.getAttribute('aria-modal')).toBe('true');
		expect(root.querySelector(`#${CSS.escape(root.getAttribute('aria-labelledby')!)}`)?.textContent).toBe('デザインが、新しくなりました。');
		expect(root.textContent).toContain('NEW LOOK');
		expect(root.textContent).toContain('これまでのテーマは終わり、新しい24のテーマに生まれ変わりました。お気に入りを、ひとつえらんでください。');
		expect(root.getAttribute('style')).toContain('--hl-bg: #F3F1EC');
		root.querySelector<HTMLButtonElement>('[data-theme="noel"]')!.click();
		await flush();
		expect(root.getAttribute('style')).toContain('--hl-bg: #1A0D10');
		[...root.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Start')!.click();
		expect(started).toEqual(['noel']);
		expect(root.textContent).toContain('テーマは、あとから設定でいつでも変えられます。');
	});

	test('Choose Your Theme for new people; focus starts on the chosen card', async () => {
		const target = mountWith(() => h(HataLookWelcome, { migrating: false, initial: 'night' }));
		await flush();
		expect(target.textContent).toContain('Choose Your Theme');
		expect(target.textContent).toContain('ようこそ。まずは、お気に入りのテーマをえらんでください。');
		expect(target.textContent).not.toContain('NEW LOOK');
		expect(window.document.activeElement?.getAttribute('data-theme')).toBe('night');
	});

	// 旗鯖fork(2026-12-02 利用者の指摘): デッキ UI では Hatask が窓（MkPageWindow）の中に開き、窓は os.claimZIndex('low') で前に出る。
	// 最初のテーマ選択が窓の裏に回ると、Start が窓に隠れて先へ進めない。窓を押して前に出し直しても、選び終えるまでは前に出たまま。
	test('in the deck UI it stays in front of the window Hatask opened in, even after the window is brought forward', async () => {
		const windowZ = claimZIndex('low');
		const target = mountWith(() => h(HataLookWelcome, { migrating: false, initial: 'night' }));
		await flush();
		const root = target.querySelector<HTMLElement>('[role="dialog"]')!;
		let raisedZ = windowZ;
		for (let i = 0; i < 50; i++) raisedZ = claimZIndex('low');
		expect(Number(root.style.zIndex)).toBeGreaterThan(raisedZ);
	});

	test('while saving everything waits, and an error is announced', async () => {
		const props = reactive({ migrating: true, initial: 'night' as HataLookTheme, saving: true, error: null as string | null });
		const target = mountWith(() => h(HataLookWelcome, props));
		await flush();
		const start = [...target.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.trim() === 'Saving')!;
		expect(start.disabled).toBe(true);
		expect(target.querySelector<HTMLButtonElement>('[data-theme="koke"]')!.disabled).toBe(true);
		props.saving = false;
		props.error = '保存できませんでした。もう一度お試しください。';
		await flush();
		expect(target.querySelector('[role="alert"]')?.textContent).toBe('保存できませんでした。もう一度お試しください。');
	});
});
