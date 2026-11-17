/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) } } }));
vi.mock('@/i.js', () => ({ $i: { id: 'me', bannerUrl: 'https://example.invalid/banner.webp' } }));
import HataLookPicker from './HataLookPicker.vue';
import HataLookWelcome from './HataLookWelcome.vue';
import type { HataLookTheme } from '@/utility/hata-look.js';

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
	test('eight cards, each painted with its own theme, one checked', async () => {
		const target = mountWith(() => h(HataLookPicker, { modelValue: 'yuki' }));
		await flush();
		const radios = [...target.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
		expect(radios.map(radio => radio.textContent?.replace(/\s+/g, ''))).toEqual(['Night夜', 'Day昼', 'Sumi墨', 'Yuki雪', 'Sakura桜', 'Koke苔', 'Noel聖夜', 'Hinata陽だまり']);
		expect(radios.filter(radio => radio.getAttribute('aria-checked') === 'true').map(radio => radio.dataset.theme)).toEqual(['yuki']);
		expect(radios.map(radio => radio.tabIndex)).toEqual([-1, -1, -1, 0, -1, -1, -1, -1]);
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
		expect(picked).toEqual(['noel', 'hinata', 'night']);
		target.querySelector<HTMLButtonElement>('[data-theme="night"]')!.click();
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
		expect(root.textContent).toContain('これまでのテーマは終わり、新しい8つのテーマに生まれ変わりました。お気に入りを、ひとつえらんでください。');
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
