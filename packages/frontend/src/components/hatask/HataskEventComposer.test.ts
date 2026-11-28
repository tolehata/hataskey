/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import HataskEventComposer from './HataskEventComposer.vue';
import type { HataskEventComposerDraft, HataskEventComposerLabels } from './hatask-event-composer.js';
import type { App } from 'vue';

// eslint-disable-next-line vue/one-component-per-file
vi.mock('@/components/HataskEmoji.vue', () => ({ default: defineComponent({ props: { emoji: { type: String, default: '' } }, setup: props => () => h('span', props.emoji) }) }));

const labels: HataskEventComposerLabels = {
	create: '予定を作成', edit: '予定を編集', titlePlaceholder: '予定のタイトル', dismiss: '閉じる', settings: '予定の設定',
	time: '日付と時刻', allDay: '終日', startDate: '開始日', endDate: '終了日', startTime: '開始', endTime: '終了', length: '予定の長さ', lengthHint: '予定の長さ（終了の時刻をこの長さに合わせる）',
	visibility: '公開範囲', private: '自分のみ', public: '公開', members: 'メンバー', privateHint: '自分だけ', publicHint: '誰でも', membersHint: '選んだ人', rsvp: '参加確認', rsvpHint: '返事をもらう',
	repeat: 'くり返し', repeatNone: 'くり返さない', daily: '毎日', weekly: '毎週', monthly: '毎月', yearly: '毎年', repeatPrivateOnly: 'くり返しは自分のみで', intervalDown: 'へらす', intervalUp: 'ふやす',
	interval: (frequency, interval) => `${interval}${frequency === 'weekly' ? '週' : '日'}ごと`,
	notify: '通知', notifyOff: '通知なし', notifyTiming: '通知のタイミング', moreTimings: count => `ほか${count}`,
	style: '絵文字と色', color: '色', emoji: '絵文字', templates: 'テンプレート', saveTemplate: 'テンプレートにする',
	submit: '足す', update: '更新', saving: '保存中', saved: '保存しました', failed: '保存できませんでした', minutes: count => `${count}分`, hours: count => `${count}時間`,
};

function must<T>(value: T | null | undefined, name: string): T {
	if (value == null) throw new Error(`missing: ${name}`);
	return value;
}

function draftOf(overrides: Partial<HataskEventComposerDraft> = {}): HataskEventComposerDraft {
	return { title: '', emoji: '⭐', color: '#e27d60', date: '2026-11-20', dateEnd: '2026-11-20', timeStart: '14:00', timeEnd: '15:00', allDay: false, visibility: 'private', rsvp: false, notify: true, notifyTimings: ['15分前', '30分前'], recurrence: { frequency: 'none', interval: 1 }, ...overrides };
}

const apps: { app: App<Element>; container: HTMLElement }[] = [];
afterEach(() => { for (const { app, container } of apps.splice(0)) { app.unmount(); container.remove(); } });

function mount(props: Record<string, unknown> = {}) {
	const handlers = { set: vi.fn(), date: vi.fn(), time: vi.fn(), length: vi.fn(), visibility: vi.fn(), timing: vi.fn(), title: vi.fn(), submit: vi.fn(), dismiss: vi.fn(), expanded: vi.fn(), saveTemplate: vi.fn() };
	const state = reactive<{ draft: HataskEventComposerDraft; [key: string]: unknown }>({ draft: draftOf(), ...props });
	const container = window.document.createElement('div');
	window.document.body.append(container);
	// eslint-disable-next-line vue/one-component-per-file
	const app = createApp(defineComponent({
		setup() {
			return () => h(HataskEventComposer, {
				labels, dateLabel: '11/20（金）', colors: ['#e27d60', '#85cdca'], emojis: ['⭐', '💼'], timings: ['15分前', '30分前', '1時間前', '1日前'], timingLabel: (value: string) => value,
				...state,
				onSet: handlers.set, onDate: handlers.date, onTime: handlers.time, onLength: handlers.length, onVisibility: handlers.visibility, onTiming: handlers.timing,
				onTitle: handlers.title, onSubmit: handlers.submit, onDismiss: handlers.dismiss, 'onUpdate:expanded': handlers.expanded, onSaveTemplate: handlers.saveTemplate,
			}, { members: () => h('div', { 'data-members-slot': '' }, 'members'), templates: () => h('div', { 'data-templates-slot': '' }, 'templates') });
		},
	}));
	app.mount(container);
	apps.push({ app, container });
	return { container, state, handlers };
}

const pills = (root: HTMLElement) => [...root.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="予定の設定"] > button')];
const button = (root: HTMLElement, text: string) => {
	const found = [...root.querySelectorAll<HTMLButtonElement>('button')].find(element => element.textContent.trim() === text || element.getAttribute('aria-label') === text);
	if (!found) throw new Error(`button not found: ${text}`);
	return found;
};

describe('HataskEventComposer', () => {
	test('shows four setting pills; the time pill has no date because the heading carries it', async () => {
		const { container, state } = mount();
		await nextTick();
		expect(pills(container).map(pill => pill.textContent.trim())).toEqual(['14:00–15:00', '自分のみ', 'くり返さない', '15分前 ほか1']);
		expect(container.textContent).toContain('予定を作成（11/20（金））');
		expect(pills(container)[0].getAttribute('aria-label')).toContain('11/20（金）');
		state.draft = draftOf({ allDay: true, dateEnd: '2026-11-22' });
		await nextTick();
		expect(pills(container)[0].textContent.trim()).toBe('〜11/22 終日');
		// 「タイトルを入れると足せます」のような説明は出さない
		expect(container.textContent).not.toContain('タイトルを入れる');
	});

	test('the time pill opens dates, all-day and the labelled length buttons, and reports changes', async () => {
		const { container, handlers } = mount();
		pills(container)[0].click();
		await nextTick();
		expect(container.querySelector('input[type="date"]')).not.toBeNull();
		expect(container.querySelector('[role="group"][aria-label^="予定の長さ"]')?.textContent).toContain('予定の長さ');
		button(container, '1時間').click();
		expect(handlers.length).toHaveBeenCalledWith(60);
		const [start] = container.querySelectorAll<HTMLInputElement>('input[type="time"]');
		start.value = '09:30';
		start.dispatchEvent(new Event('change'));
		expect(handlers.time).toHaveBeenCalledWith('start', '09:30');
		must(container.querySelector<HTMLButtonElement>('[role="switch"]'), 'all-day switch').click();
		expect(handlers.set).toHaveBeenCalledWith({ allDay: true });
		// 今日・明日・今週末などの日付ボタンは無い
		expect(container.textContent).not.toContain('今週末');
	});

	test('visibility shows the member picker and RSVP only when they apply', async () => {
		const { container, state, handlers } = mount();
		pills(container)[1].click();
		await nextTick();
		expect(container.querySelector('[data-members-slot]')).toBeNull();
		expect(container.textContent).not.toContain('参加確認');
		button(container, 'メンバー選んだ人').click();
		expect(handlers.visibility).toHaveBeenCalledWith('specified');
		state.draft = draftOf({ visibility: 'specified' });
		await nextTick();
		expect(container.querySelector('[data-members-slot]')).not.toBeNull();
		expect(container.textContent).toContain('参加確認');
	});

	test('repeat is limited to private events and the interval steps within range', async () => {
		const { container, state, handlers } = mount({ draft: draftOf({ visibility: 'public' }) });
		pills(container)[2].click();
		await nextTick();
		expect(container.textContent).toContain('くり返しは自分のみで');
		expect(button(container, '毎週').disabled).toBe(true);
		state.draft = draftOf({ recurrence: { frequency: 'weekly', interval: 1 } });
		await nextTick();
		expect(button(container, 'へらす').disabled).toBe(true);
		button(container, 'ふやす').click();
		expect(handlers.set).toHaveBeenCalledWith({ recurrence: { frequency: 'weekly', interval: 2 } });
	});

	test('notify timings toggle; submitting needs a title; Enter submits', async () => {
		const { container, state, handlers } = mount();
		pills(container)[3].click();
		await nextTick();
		button(container, '1日前').click();
		expect(handlers.timing).toHaveBeenCalledWith('1日前');
		const submit = button(container, '足す');
		expect(submit.getAttribute('aria-disabled')).toBe('true');
		submit.click();
		expect(handlers.submit).not.toHaveBeenCalled();
		state.draft = draftOf({ title: '打ち合わせ' });
		await nextTick();
		expect(submit.getAttribute('aria-disabled')).toBe('false');
		must(container.querySelector<HTMLInputElement>('input[type="text"]'), 'title').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
		expect(handlers.submit).toHaveBeenCalledTimes(1);
	});

	test('下部の閉じる操作がある間は見出しの×を省き、タイトル欄ではEscで閉じられる', async () => {
		const { container, state, handlers } = mount();
		const header = must(container.querySelector('header'), 'header');
		const dismissButton = () => header.querySelector('button[aria-label="閉じる"]');
		expect(dismissButton()).not.toBeNull();
		state.showDismissButton = false;
		await nextTick();
		expect(dismissButton()).toBeNull();
		must(header.querySelector('input'), 'title').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(handlers.dismiss).toHaveBeenCalledOnce();
	});

	test('collapsible: closed shows only the 予定を作成 pill; expanding and dismissing report it', async () => {
		const { container, state, handlers } = mount({ collapsible: true, expanded: false });
		await nextTick();
		const opener = must(container.querySelector<HTMLButtonElement>('[aria-expanded]'), 'opener');
		expect(opener.textContent.trim()).toBe('予定を作成');
		expect(opener.getAttribute('aria-label')).toBe('11/20（金） 予定を作成');
		expect(container.querySelector('[data-hatask-event-composer]')?.getAttribute('data-open')).toBe('false');
		opener.click();
		expect(handlers.expanded).toHaveBeenCalledWith(true);
		state.expanded = true;
		await nextTick();
		button(container, '閉じる').click();
		expect(handlers.expanded).toHaveBeenCalledWith(false);
		expect(handlers.dismiss).toHaveBeenCalledTimes(1);
	});
});
