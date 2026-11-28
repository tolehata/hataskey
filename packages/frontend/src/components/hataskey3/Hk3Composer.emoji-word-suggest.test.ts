/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';

vi.mock('@/custom-emojis.js', async () => {
	const { shallowRef } = await import('vue');
	return { customEmojis: shallowRef([{ name: 'nemui', aliases: ['ねむい'], category: null, url: '' }]) };
});
vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { r: { 'emojiWordSuggest.mutedWords': ref([]) }, commit: () => {} } };
});
vi.mock('@/store.js', () => ({ store: { s: { recentlyUsedEmojis: [] }, set: () => {} } }));

const { useEmojiWordSuggest } = await import('@/composables/use-emoji-word-suggest.js');

const sfc = readFileSync(resolve(process.cwd(), 'src/components/hataskey3/Hk3Composer.vue'), 'utf8');
const template = sfc.match(/<template>([\s\S]*)<\/template>/)![1];

const cleanup: (() => void)[] = [];
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup.splice(0).forEach(run => run()); vi.useRealTimers(); });

/** Hk3Composer の textarea と同じく、Ctrl+Enter（@keydown.ctrl.enter）で送信する投稿欄に提案を付けたもの */
function mountCtrlEnter() {
	const submit = vi.fn();
	const text = ref('');
	const taRef = ref<HTMLTextAreaElement | null>(null);
	const app = createApp(defineComponent({
		setup() {
			useEmojiWordSuggest({ textarea: taRef, text, enabled: ref(true) });
			return () => h('textarea', {
				ref: taRef,
				value: text.value,
				onInput: (ev: Event) => { text.value = (ev.target as HTMLTextAreaElement).value; },
				onKeydown: (ev: KeyboardEvent) => { if (ev.ctrlKey && ev.key === 'Enter') { ev.preventDefault(); submit(); } },
			});
		},
	}));
	const root = window.document.createElement('div');
	window.document.body.append(root);
	app.mount(root);
	cleanup.push(() => { app.unmount(); root.remove(); });
	return { ta: root.querySelector('textarea')!, text, submit };
}

async function confirm(ta: HTMLTextAreaElement, value: string) {
	ta.dispatchEvent(new CompositionEvent('compositionstart'));
	ta.value = value;
	ta.setSelectionRange(value.length, value.length);
	ta.dispatchEvent(new InputEvent('input', { isComposing: true }));
	ta.dispatchEvent(new CompositionEvent('compositionend'));
	await vi.advanceTimersByTimeAsync(1);
}

const key = (ta: HTMLTextAreaElement, k: string, init: KeyboardEventInit = {}) => ta.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }));

describe('UI S の投稿欄で言葉から絵文字を提案する', () => {
	test('menuPlacement="down"（Hatask のタイムライン）でも候補は投稿欄の上', () => {
		const hosts = template.match(/<MkEmojiWordSuggestHost\b[^>]*\/>/g) ?? [];
		expect(hosts).toHaveLength(1);
		// 向きは menuPlacement に連動させない（帯はいつも投稿欄の上。MkEmojiWordSuggest が上にしか出さない）
		expect(hosts[0]).toContain('placement="strip"');
		expect(hosts[0]).not.toMatch(/menuPlacement|data-menu/);
		expect(hosts[0]).toContain('v-model:text="draftText"');
		expect(hosts[0]).toContain(':textarea="inputEl"');
		expect(sfc).toContain("import MkEmojiWordSuggestHost from '@/components/MkEmojiWordSuggestHost.vue';");
	});

	test('deck かつ幅 360px 以下なら compact の帯', () => {
		// 帯の基準は入力欄を包む pill。幅の判定は MkEmojiWordSuggestHost（幅 360px 以下で compact）が行う
		const host = template.match(/<MkEmojiWordSuggestHost\b[^>]*\/>/)![0];
		expect(host).toContain(':stripAnchor="pillEl"');
		const pillOpen = template.indexOf('ref="pillEl"');
		const pillRowStart = template.indexOf('<div :class="$style.row">', pillOpen);
		expect(template.indexOf('<MkEmojiWordSuggestHost')).toBeGreaterThan(template.indexOf('ref="inputEl"'));
		expect(template.indexOf('<MkEmojiWordSuggestHost')).toBeLessThan(pillRowStart);
	});

	test('選択中の Enter で Ctrl+Enter の送信が走らない／選んでいないときの Ctrl+Enter は送信する', async () => {
		expect(template).toContain('@keydown.ctrl.enter.prevent="submit"');
		const view = mountCtrlEnter();
		await confirm(view.ta, '今日はねむい');
		key(view.ta, 'Tab');
		key(view.ta, 'Enter');
		await nextTick();
		expect(view.submit).not.toHaveBeenCalled();
		expect(view.text.value).toBe('今日は:nemui:');
		await confirm(view.ta, '明日もねむい');
		key(view.ta, 'Enter', { ctrlKey: true });
		expect(view.submit).toHaveBeenCalledOnce();
	});
});
