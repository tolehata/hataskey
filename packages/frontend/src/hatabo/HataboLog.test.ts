/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Locale } from '../../../../locales/index.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref, shallowRef } from 'vue';
import type { Line } from './conversation.js';

vi.mock('@/i18n.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	const { I18n } = await import('@@/js/i18n.js');
	return { i18n: new I18n(load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as Locale, true) };
});
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
// 中身の部品は、渡された物だけを字で出す
vi.mock('./AnswerCard.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['answer', 'busy'], setup: props => () => h('p', { 'data-answer': '' }, (props.answer as { text: string }).text) }) };
});
vi.mock('./FollowUp.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['question', 'multiple'], emits: ['answer', 'skip', 'stop'], setup: (props, { emit }) => () => h('form', { 'data-follow-up': '' }, [
		(props.question as { answer: { text: string } }).answer.text,
		h('button', { type: 'button', 'data-stop': '', onClick: () => emit('stop') }),
	]) }) };
});
vi.mock('@/ui/chat/ActivityLine.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/global/MkMfm.js', () => ({ default: { props: ['text', 'plain'], render(this: { text: string }) { return this.text; } } }));

const { copy } = await import('./core.js');
const HataboLog = (await import('./HataboLog.vue')).default;

function line(n: number): Line {
	return { key: 'k' + n, id: 'id' + n, createdAt: '', message: '依頼' + n, answers: [{ text: '答え' + n }], activity: { id: n } as unknown as Line['activity'], saved: true };
}

function conversation(lines: Line[]) {
	return {
		lines: shallowRef(lines),
		active: shallowRef<Line | null>(null),
		review: shallowRef<unknown>(null),
		waiting: shallowRef<unknown>(null),
		more: ref(false),
		send: vi.fn(async () => true),
	};
}

let root: HTMLElement;
let app: ReturnType<typeof createApp> | null = null;
const input = { focus: vi.fn(), stop: vi.fn(), fill: vi.fn(), canLeaveInput: () => true };

function mount(c: ReturnType<typeof conversation>, props: Record<string, unknown> = {}) {
	root = window.document.createElement('div');
	window.document.body.append(root);
	app = createApp({ render: () => h(HataboLog, { conversation: c as never, input, ...props }) });
	app.mount(root);
}

afterEach(() => {
	app?.unmount();
	app = null;
	root.remove();
	vi.clearAllMocks();
});

describe('HATabo の会話のログ', () => {
	test('renders the answer, the review and the follow-up', async () => {
		const c = conversation([line(1)]);
		mount(c);
		expect(root.querySelector('[data-answer]')!.textContent).toBe('答え1');
		expect(root.textContent).toContain('依頼1');

		const choose = vi.fn();
		c.active.value = c.lines.value[0];
		c.review.value = { change: { kind: 'setting.configure', answer: { text: '変更の確認' } }, remaining: 0, choose };
		await nextTick();
		const review = root.querySelector<HTMLElement>(`[role="group"][aria-label="${copy.review}"]`)!;
		expect(review.textContent).toContain('変更の確認');
		const approve = [...review.querySelectorAll('button')].find(b => b.textContent === copy.approve)!;
		approve.click();
		expect(input.focus).toHaveBeenCalled();
		expect(choose).toHaveBeenCalledWith('approve');

		c.active.value = null;
		c.review.value = null;
		c.waiting.value = { id: 'id1', question: { answer: { text: 'どれにしますか' } }, work: [{}] };
		await nextTick();
		expect(root.querySelector('[data-follow-up]')!.textContent).toContain('どれにしますか');
		root.querySelector<HTMLButtonElement>('[data-stop]')!.click();
		expect(input.stop).toHaveBeenCalled();
		expect(c.send).toHaveBeenCalledWith(copy.stopRequest);
	});

	test('compact keeps the latest turns', async () => {
		const c = conversation([1, 2, 3, 4, 5].map(line));
		c.more.value = true;
		mount(c, { compact: true });
		expect([...root.querySelectorAll('article')].map(a => a.querySelector('[data-answer]')!.textContent)).toEqual(['答え3', '答え4', '答え5']);
		expect(root.textContent).not.toContain(copy.older);
		// 評価や編集のボタンは、ページの側だけ
		expect(root.querySelector(`[aria-label="${copy.good}"]`)).toBeNull();
		expect(root.querySelector(`[aria-label="${copy.editing}"]`)).toBeNull();

		c.active.value = c.lines.value[4];
		c.review.value = { change: { kind: 'setting.configure', answer: { text: '変更の確認' } }, remaining: 0, choose: vi.fn() };
		await nextTick();
		expect(root.querySelector(`[role="group"][aria-label="${copy.review}"]`)).not.toBeNull();
	});

	test('only limits the log to the turns it accepts, before taking the latest ones', async () => {
		const c = conversation([1, 2, 3, 4, 5].map(line));
		mount(c, { compact: true, only: (l: Line) => l.key === 'k2' || l.key === 'k4' });
		expect([...root.querySelectorAll('article')].map(a => a.querySelector('[data-answer]')!.textContent)).toEqual(['答え2', '答え4']);
	});

	test('the log is kept out of the card look the frosted glass gives to every article', async () => {
		const { readFileSync } = await import('node:fs');
		const { resolve } = await import('node:path');
		mount(conversation([line(1)]), { compact: true });
		expect(root.querySelector('[data-hatabo-log]')).not.toBeNull();
		const note = readFileSync(resolve(process.cwd(), 'src/components/MkNote.vue'), 'utf8');
		const glass = [...note.matchAll(/^(html[^{]*\.hataGlassUi article:not\(:where\(([^)]*)\)\)) \{/gm)];
		expect(glass).toHaveLength(2);
		for (const [, , except] of glass) expect(except).toContain('[data-hatabo-log] *');
	});

	test('compact fills the width it is given, so the turns start at the left edge of the settings box', async () => {
		const { readFileSync } = await import('node:fs');
		const { resolve } = await import('node:path');
		const source = readFileSync(resolve(process.cwd(), 'src/hatabo/HataboLog.vue'), 'utf8');
		// ページでは中央に置くが（margin: 0 auto）、設定の欄の格子の中では、内容の幅に縮んで中央に寄ってしまう
		const compact = source.match(/^\.compact \{[^\n]*$/m)![0];
		expect(compact).toContain('margin: 0;');
		expect(compact).toContain('max-width: none;');
	});

	test('the page keeps loading older turns', async () => {
		const c = conversation([line(1)]);
		c.more.value = true;
		const older = vi.fn();
		mount(c, { onOlder: older });
		const button = [...root.querySelectorAll('button')].find(b => b.textContent?.includes(copy.older))!;
		button.click();
		expect(older).toHaveBeenCalled();
	});
});
