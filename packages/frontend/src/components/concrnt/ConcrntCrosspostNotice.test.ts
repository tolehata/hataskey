/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import type { ConcrntCrosspostPlan } from '@/utility/concrnt/crosspost.js';
import { mfmToConcrntCfm } from '@/utility/concrnt/crosspost.js';
import { i18n } from '@/i18n.js';

// 旗鯖fork: コンカレントへの同時投稿の注意と「コンカレントでの表示」。
const calls = vi.hoisted(() => ({ messages: [] as Array<Record<string, unknown>> }));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return { concrntState: reactive({ connection: { ccid: 'con1example' }, settings: { profile: 'main' }, profiles: [{ id: 'main', name: '旗茶', avatarUrl: undefined }] }) };
});
vi.mock('./ConcrntNote.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['message', 'embedded'], setup: p => () => { calls.messages.push(p.message); return h('div', { 'data-note': p.message.kind }, p.message.body); } }) };
});

const Notice = (await import('./ConcrntCrosspostNotice.vue')).default;
const copy = i18n.ts._hata._concrnt._crosspost;

const roots: HTMLElement[] = [];
afterEach(() => { roots.splice(0).forEach(root => root.remove()); calls.messages.length = 0; });

function mount(props: { plan: ConcrntCrosspostPlan; offline?: boolean; noDestination?: boolean }): HTMLElement {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	roots.push(root);
	createApp(defineComponent({ render: () => h(Notice, { offline: false, ...props }) })).mount(root);
	return root;
}

const send = (over: Partial<Extract<ConcrntCrosspostPlan, { send: true }>> = {}): ConcrntCrosspostPlan => ({ send: true, schema: 'mfm', body: 'こんにちは', images: [], warnings: [], ...over });

describe('ConcrntCrosspostNotice', () => {
	test('a skipped note says it will not be posted, with the reason', () => {
		const root = mount({ plan: { send: false, skip: 'cw' } });
		expect(root.querySelector('[data-concrnt-crosspost-skipped]')!.textContent).toBe('このノートはコンカレントに同時投稿しません');
		expect(root.querySelector('[data-concrnt-crosspost-reason]')!.textContent).toBe(i18n.ts._hata._concrnt._crosspost._skip.cw);
		expect(root.querySelector('[data-concrnt-crosspost-preview-button]')).toBeNull();
	});

	test('every skip reason has its own sentence', () => {
		for (const skip of ['cw', 'visibility', 'localOnly', 'scheduled', 'scheduledDelete', 'reply', 'quote', 'renote', 'channel'] as const) {
			const root = mount({ plan: { send: false, skip } });
			expect(root.querySelector('[data-concrnt-crosspost-reason]')!.textContent).toBe(i18n.ts._hata._concrnt._crosspost._skip[skip]);
		}
	});

	test('an empty form (only typing has not begun) shows nothing', () => {
		expect(mount({ plan: { send: false, skip: 'empty' } }).querySelector('[data-concrnt-crosspost-notice]')).toBeNull();
	});

	test('no destination is announced, also while the note itself would be sent', () => {
		const root = mount({ plan: send(), noDestination: true });
		expect(root.querySelector('[data-concrnt-crosspost-no-destination]')!.textContent).toBe('投稿先が選択されていません');
	});

	test('each warning has its own text; custom emoji show the shortcode example', () => {
		const root = mount({
			plan: send({
				warnings: [
					{ kind: 'customEmoji', count: 2, example: ':hata_sunrise:' },
					{ kind: 'poll' },
					{ kind: 'hataskeyOnlyFn', names: ['fade', 'clickable'] },
					{ kind: 'mention' },
					{ kind: 'nonImageFile', count: 1 },
					{ kind: 'mfmMotionDropped', names: ['tada'] },
				],
			}),
		});
		const lines = [...root.querySelectorAll('[data-concrnt-crosspost-warning]')].map(el => el.textContent);
		expect(lines).toHaveLength(6);
		expect(lines[0]).toContain(':hata_sunrise:');
		expect(lines[0]).toContain('2');
		expect(lines[2]).toContain('fade, clickable');
		expect(lines[4]).toContain('1');
		expect(lines[5]).toContain('tada');
		expect(new Set(lines).size).toBe(6);
	});

	test('offline says it will be sent after reconnecting', () => {
		const root = mount({ plan: send(), offline: true });
		expect(root.querySelector('[data-concrnt-crosspost-offline]')!.textContent).toBe('コンカレントに接続できません。接続後に送信します。');
		expect(mount({ plan: send(), offline: false }).querySelector('[data-concrnt-crosspost-offline]')).toBeNull();
	});

	test('the preview button opens the post as Concrnt shows it, and turns into a close button', async () => {
		const root = mount({ plan: send() });
		const button = root.querySelector<HTMLElement>('[data-concrnt-crosspost-preview-button]')!;
		expect(button.getAttribute('aria-label')).toBe('コンカレントでの表示');
		expect(button.querySelector('i')!.className).toBe('ti ti-eye');
		expect(root.querySelector('[data-concrnt-crosspost-preview]')).toBeNull();
		button.click();
		await nextTick();
		expect(root.querySelector('[data-concrnt-crosspost-preview]')).not.toBeNull();
		expect(button.querySelector('i')!.className).toBe('ti ti-x');
		expect(button.getAttribute('aria-label')).toBe(i18n.ts.close);
		button.click();
		await nextTick();
		expect(root.querySelector('[data-concrnt-crosspost-preview]')).toBeNull();
		expect(copy.previewOpen).toBe('コンカレントでの表示');
	});

	test('with images, the preview body is the MFM converted to CFM, as a media post with the images', async () => {
		const text = '**強い** ![x](https://example.com/a.png) #tag';
		const converted = mfmToConcrntCfm(text).body;
		const images = [{ id: 'f1', type: 'image/png', isSensitive: false, url: 'https://files.example/a.png', comment: 'ねこ' }];
		const root = mount({ plan: send({ schema: 'media', body: text, images }) });
		root.querySelector<HTMLElement>('[data-concrnt-crosspost-preview-button]')!.click();
		await nextTick();
		const message = calls.messages.at(-1)!;
		expect(message.kind).toBe('media');
		expect(message.schema).toBe('https://schema.concrnt.world/m/media.json');
		expect(message.body).toBe(converted);
		expect(message.body).not.toBe(text);
		expect(message.media).toEqual([{ url: 'https://files.example/a.png', type: 'image/png', alt: 'ねこ' }]);
		expect(message.authorName).toBe('旗茶');
	});

	test('without images, the preview is an mfm post with the text as it is', async () => {
		const root = mount({ plan: send({ body: '$[tada こんにちは]' }) });
		root.querySelector<HTMLElement>('[data-concrnt-crosspost-preview-button]')!.click();
		await nextTick();
		const message = calls.messages.at(-1)!;
		expect(message.kind).toBe('mfm');
		expect(message.schema).toBe('https://schema.concrnt.world/m/mfm.json');
		expect(message.body).toBe('$[tada こんにちは]');
	});
});
