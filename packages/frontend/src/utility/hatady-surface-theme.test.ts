/* SPDX-License-Identifier: AGPL-3.0-only */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';

const prefs = vi.hoisted(() => ({ theme: null as unknown as { value: string } }));
vi.mock('@/utility/hatady-prefs.js', async () => {
	const { ref } = await import('vue');
	prefs.theme = ref('sakura');
	return { hatadyTheme: prefs.theme };
});

import { HATA_GOES_THEME } from '@/utility/hatagoes-context.js';
import type { HataGoesTheme } from '@/utility/hatagoes-context.js';
import { useHatadySurfaceTheme } from '@/utility/hatady-surface-theme.js';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

function mount(goes: HataGoesTheme | null) {
	const seen: string[] = [];
	const shell = ref(goes);
	const app = createApp(defineComponent({ setup: () => { const theme = useHatadySurfaceTheme(); return () => { seen.push(theme.value); return h('i'); }; } }));
	if (goes) app.provide(HATA_GOES_THEME, shell as never);
	app.mount(window.document.createElement('div'));
	cleanup = () => app.unmount();
	return { seen, shell };
}

// 旗鯖fork(2026-11-26 利用者の指摘)：Hatady の窓に旧テーマの配色が当たっていた
describe('Hatady の窓・面の配色', () => {
	test('HataGoes の PC（新しいデザイン）や HataFeed から開いたときは Hatask のテーマ、それ以外は保存されている Hatady のテーマ', async () => {
		expect(mount({ className: 'hatady-scope', hatadyTheme: 'look' }).seen.at(-1)).toBe('look');
		cleanup?.();
		// 陽性対照：スマホの Hatady（シェルが Hatady のテーマを渡す）とシェルの外は今までどおり
		const phone = mount({ className: 'hatady-scope', hatadyTheme: 'dark' });
		expect(phone.seen.at(-1)).toBe('sakura');
		cleanup?.();
		const outside = mount(null);
		expect(outside.seen.at(-1)).toBe('sakura');
		prefs.theme.value = 'latte';
		await nextTick();
		expect(outside.seen.at(-1)).toBe('latte');
	});

	test('窓と面は保存されている Hatady のテーマを自分で付け直さない', () => {
		const dir = resolve(process.cwd(), 'src/components');
		const files = readdirSync(dir).filter(name => /^(Hatady|Hy).*\.vue$/u.test(name));
		const direct = files.filter(name => /const theme = hatadyTheme;|hatadyTheme as theme/u.test(readFileSync(resolve(dir, name), 'utf8')));
		expect(direct).toEqual([]);
		// 陽性対照：差し替えた窓は新しい決め方を使っている
		const using = files.filter(name => readFileSync(resolve(dir, name), 'utf8').includes('useHatadySurfaceTheme()'));
		expect(using).toEqual(expect.arrayContaining(['HyDialog.vue', 'HatadyBookDetail.vue', 'HatadyMediaWorkDetail.vue', 'HatadyGoals.vue', 'HatadySearch.vue', 'HatadyNotifications.vue', 'HatadyProfile.vue', 'HatadyUserList.vue', 'HatadySubjectManager.vue', 'HatadyReactionDetails.vue']));
	});
});
