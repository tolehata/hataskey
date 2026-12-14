/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import type { ConcrntCrosspostPlan } from '@/utility/concrnt/crosspost.js';
import { mfmToConcrntCfm, planConcrntCrosspost } from '@/utility/concrnt/crosspost.js';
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

	test('with images, the preview body is the body that is sent (already CFM from the plan, not converted twice), as a media post with the images', async () => {
		const text = '**強い** ![x](https://example.com/a.png) #tag $[tada **や**った]';
		const images = [
			{ id: 'f1', type: 'image/png', isSensitive: false, url: 'https://files.example/a.png', comment: 'ねこ' },
			{ id: 'f2', type: 'image/jpeg', isSensitive: true, url: 'https://files.example/b.jpg', comment: null },
		];
		// 本物の plan（画像付きは本文を CFM に置き換え済み）を使う。
		const plan = planConcrntCrosspost({ text, cw: null, visibility: 'public', localOnly: false, scheduledAt: null, scheduledDelete: false, replyId: null, renoteId: null, quoteId: null, channelId: null, hasPoll: false, files: images }, new Set());
		expect(plan.send && plan.body).toBe(mfmToConcrntCfm(text).body);
		const root = mount({ plan });
		root.querySelector<HTMLElement>('[data-concrnt-crosspost-preview-button]')!.click();
		await nextTick();
		const message = calls.messages.at(-1)!;
		expect(message.kind).toBe('media');
		expect(message.schema).toBe('https://schema.concrnt.world/m/media.json');
		expect(message.body).toBe(plan.send ? plan.body : null);
		// センシティブな画像は、送るときと同じく warn を付けて隠して見せる。
		expect(message.media).toEqual([
			{ url: 'https://files.example/a.png', type: 'image/png', alt: 'ねこ' },
			{ url: 'https://files.example/b.jpg', type: 'image/jpeg', alt: undefined, flag: 'warn' },
		]);
		expect(message.authorName).toBe('旗茶');
	});

	test('the preview does not convert the media body again (the plan body is what is sent)', async () => {
		// 置き換えずに残る字の並び。もう一度 mfmToConcrntCfm に通すと、fn の印が落ちて別の字になる。
		const body = '$[tada x]';
		expect(mfmToConcrntCfm(body).body).not.toBe(body);
		const root = mount({ plan: send({ schema: 'media', body, images: [{ id: 'f1', type: 'image/png', isSensitive: false, url: 'https://files.example/a.png', comment: null }] }) });
		root.querySelector<HTMLElement>('[data-concrnt-crosspost-preview-button]')!.click();
		await nextTick();
		expect(calls.messages.at(-1)!.body).toBe(body);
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

	test('the preview time stays at the moment it was opened while the text is edited (no future time such as "in 6 seconds")', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		try {
			vi.setSystemTime(new Date('2026-12-14T03:00:00.000Z'));
			const plan = ref<ConcrntCrosspostPlan>(send({ body: 'あ' }));
			const root = window.document.createElement('div');
			window.document.body.append(root);
			roots.push(root);
			createApp(defineComponent({ render: () => h(Notice, { offline: false, plan: plan.value }) })).mount(root);
			root.querySelector<HTMLElement>('[data-concrnt-crosspost-preview-button]')!.click();
			await nextTick();
			expect(calls.messages.at(-1)!.createdAt).toBe('2026-12-14T03:00:00.000Z');

			vi.setSystemTime(new Date('2026-12-14T03:00:06.000Z'));
			plan.value = send({ body: 'あい' });
			await nextTick();
			expect(calls.messages.at(-1)!.body).toBe('あい');
			expect(calls.messages.at(-1)!.createdAt).toBe('2026-12-14T03:00:00.000Z');

			// 閉じて開き直すと、その時刻になる。
			const button = root.querySelector<HTMLElement>('[data-concrnt-crosspost-preview-button]')!;
			button.click();
			await nextTick();
			button.click();
			await nextTick();
			expect(calls.messages.at(-1)!.createdAt).toBe('2026-12-14T03:00:06.000Z');
		} finally {
			vi.useRealTimers();
		}
	});
});
