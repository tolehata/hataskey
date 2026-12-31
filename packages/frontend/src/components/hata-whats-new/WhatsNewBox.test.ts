/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import fs from 'node:fs';
import path from 'node:path';
import { createApp, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import WhatsNewBox from './WhatsNewBox.vue';
import type { App } from 'vue';
import type { Locale } from '../../../../../locales/index.js';
import { $i } from '@/i.js';
import { prefer } from '@/preferences.js';
import { HATA_WHATS_NEW } from '@/utility/hata-whats-new.js';

vi.mock('@/i18n.js', async () => {
	const { I18n } = await import('@@/js/i18n.js');
	const yaml = await import('js-yaml');
	return { i18n: new I18n<Locale>(yaml.load(fs.readFileSync(path.resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as Locale) };
});
vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { r: { animation: ref(false) } } };
});
vi.mock('@/store.js', async () => {
	const { ref } = await import('vue');
	return { store: { r: { darkMode: ref(false) } } };
});
vi.mock('@/i.js', () => ({ $i: { id: 'user', policies: { canUseHatabo: true } } }));
vi.mock('@/utility/sound.js', () => ({ bundledSoundUrl: (type: string) => `/${type}.wav` }));
const pushByPath = vi.hoisted(() => vi.fn());
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath } }));
vi.mock('@/components/MkModal.vue', async () => {
	const { defineComponent, h, onMounted } = await import('vue');
	return { default: defineComponent({
		emits: ['opened', 'closed'],
		setup(_, { slots, emit, expose }) {
			// eslint-disable-next-line id-denylist -- MkModal の公開メソッドと同じ名前
			expose({ close: () => emit('closed') });
			onMounted(() => emit('opened'));
			return () => h('div', slots.default?.());
		},
	}) };
});

let app: App | undefined;
let host: HTMLElement;
let frames: FrameRequestCallback[];
const closed = vi.fn(), guide = vi.fn();
const problems: unknown[] = [];

const flush = async () => { for (let i = 0; i < 10; i++) await nextTick(); };
const find = <T extends HTMLElement>(selector: string) => host.querySelector<T>(selector)!;
const button = (name: string) => [...host.querySelectorAll('button')].find(element => (element.getAttribute('aria-label') ?? element.textContent) === name)!;

/** 動きの時計を time ミリ秒まで進める */
async function advance(time: number) {
	vi.spyOn(performance, 'now').mockReturnValue(time);
	for (const frame of frames.splice(0)) frame(time);
	await flush();
}

async function mount(props: Record<string, unknown> = {}) {
	app = createApp(WhatsNewBox, { ...props, onClosed: closed, onGuide: guide });
	app.config.errorHandler = error => problems.push(error);
	app.config.warnHandler = warning => problems.push(warning);
	app.mount(host);
	await flush();
}

beforeEach(() => {
	vi.clearAllMocks();
	frames = [];
	problems.length = 0;
	prefer.r.animation.value = false;
	$i!.policies.canUseHatabo = true;
	vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
	vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
	vi.spyOn(performance, 'now').mockReturnValue(0);
	host = window.document.createElement('div');
	window.document.body.append(host);
});

afterEach(() => {
	app?.unmount();
	host.remove();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	expect(problems).toEqual([]);
});

describe('今回の更新内容', () => {
	test('6つの箱とリリースノートを見せ、「わかった」で閉じる', async () => {
		await mount();
		expect([...host.querySelectorAll('[data-item]')].map(cell => cell.getAttribute('data-item'))).toEqual(['tower', 'flowers', 'talk', 'speed', 'sound', 'studio']);
		expect(find('h2').textContent).toBe('今回の更新内容');
		expect(window.document.activeElement).toBe(find('h2'));
		expect(find('footer a').getAttribute('href')).toBe(HATA_WHATS_NEW.releaseNotes);
		expect(host.querySelector('[data-cover]')).toBeNull();
		for (const image of host.querySelectorAll('img')) expect(fs.existsSync(path.join(process.cwd(), 'assets', image.getAttribute('src')!.replace('/client-assets/', '')))).toBe(true);
		button('わかった').click();
		expect(closed).toHaveBeenCalledTimes(1);
	});

	test('箱を開いて、Esc でも × でも戻り、元の箱にフォーカスを返す', async () => {
		await mount();
		for (const back of [() => button('閉じる').click(), () => find('[data-detail]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))]) {
			button('表示がより速くの詳細').click();
			await flush();
			expect(find('[data-detail] h3').textContent).toBe('表示がより速く');
			expect(window.document.activeElement).toBe(find('[data-detail] h3'));
			expect(button('表示がより速くの詳細').getAttribute('aria-expanded')).toBe('true');
			back();
			await flush();
			expect(host.querySelector('[data-detail]')).toBeNull();
			expect(window.document.activeElement).toBe(button('表示がより速くの詳細'));
		}
		expect(closed).not.toHaveBeenCalled();
	});

	test('開いた箱のボタンは、閉じてからその画面へ移る', async () => {
		await mount();
		button('つみつみハタキュの詳細').click();
		await flush();
		button('ゲームを開く').click();
		expect(closed).toHaveBeenCalledTimes(1);
		await vi.waitFor(() => expect(pushByPath).toHaveBeenCalledWith('/hatakyu-tower'));
	});

	test('HATabo を使えない人には、開くボタンを出さない', async () => {
		$i!.policies.canUseHatabo = false;
		await mount();
		button('HATabo としりとりの詳細').click();
		await flush();
		expect(find('[data-detail]').textContent).toContain('しりとり');
		expect(button('HATabo を開く')).toBeUndefined();
	});

	test('前の版の案内への入口は、頼まれたときだけ出す', async () => {
		await mount();
		expect(button('hata-14.2-Bambu の案内')).toBeUndefined();
		app!.unmount();
		await mount({ guide: true });
		button('hata-14.2-Bambu の案内').click();
		expect(guide).toHaveBeenCalledTimes(1);
	});
});

describe('新年のあいさつ', () => {
	test('表紙の言葉は、あいさつの1つだけにする', async () => {
		await mount({ newYear: 'cover' });
		expect(find('[data-cover] p').textContent).toBe('あけましておめでとうございます');
		expect(find('[data-cover]').textContent).toBe('あけましておめでとうございます更新内容を見る');
		expect(host.querySelector('[data-cover] [aria-label="Happy New Year"]')).toBeNull();
	});

	test('書き終わるまでボタンは押せず、水引をほどくと更新内容が開く', async () => {
		prefer.r.animation.value = true;
		await mount({ newYear: 'cover' });
		const open = button('更新内容を見る');
		expect(find('[data-cover] p').getAttribute('aria-label')).toBe('あけましておめでとうございます');
		expect(find('footer').hasAttribute('inert')).toBe(true);
		expect(open.disabled).toBe(true);
		await advance(3000);
		expect(host.querySelectorAll('path[data-kind="red"]').length).toBeGreaterThan(0);
		await advance(4700);
		expect(open.disabled).toBe(false);
		expect(window.document.activeElement).toBe(open);
		open.click();
		await flush();
		expect(host.querySelectorAll('[data-sheet]')).toHaveLength(7);
		await advance(4700 + 2500);
		expect(host.querySelector('[data-cover], [data-sheet]')).toBeNull();
		expect(find('footer').hasAttribute('inert')).toBe(false);
		expect(window.document.activeElement).toBe(find('h2'));
		expect(closed).not.toHaveBeenCalled();
	});

	test.each(['click', 'Escape'])('途中の %s は、閉じずに動きを最後まで飛ばす', async how => {
		prefer.r.animation.value = true;
		await mount({ newYear: 'cover' });
		await advance(500);
		if (how === 'click') find('[data-cover]').click();
		else find('[data-cover] p').dispatchEvent(new KeyboardEvent('keydown', { key: how, bubbles: true }));
		await advance(520);
		expect(button('更新内容を見る').disabled).toBe(false);
		expect(closed).not.toHaveBeenCalled();
	});

	test('更新内容を見終えた人には、あいさつだけを出して閉じる', async () => {
		await mount({ newYear: 'only' });
		expect(host.querySelector('[data-item], footer')).toBeNull();
		button('閉じる').click();
		expect(closed).toHaveBeenCalledTimes(1);
	});

	test('動きを止める設定では、書き終わった形をすぐ見せる', async () => {
		await mount({ newYear: 'cover' });
		expect(frames).toEqual([]);
		expect(button('更新内容を見る').disabled).toBe(false);
		button('更新内容を見る').click();
		await flush();
		expect(host.querySelector('[data-cover]')).toBeNull();
	});
});
