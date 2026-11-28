/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import HatadyLookTimelineMobileBar from '@/components/hatady/HatadyLookTimelineMobileBar.vue';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

const NAMES = ['update:scope', 'update:kind', 'update:sinceDraft', 'update:untilDraft', 'update:jumpDraft', 'applyPeriod', 'clearPeriod', 'presetPeriod', 'jump'];

function mount() {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const events: [string, unknown[]][] = [];
	const props = reactive({ scope: 'recent', scopeOptions: [{ value: 'mine', label: '自分の記録' }, { value: 'recent', label: 'みんな' }, { value: 'following', label: 'フォロー中' }], kind: 'all', periodActive: false, periodText: '', periodError: '', sinceDraft: '', untilDraft: '', jumpDraft: '' });
	const listeners = Object.fromEntries(NAMES.map(name => [`on${name[0].toUpperCase()}${name.slice(1)}`, (...args: unknown[]) => events.push([name, args])]));
	const app = createApp({ render: () => h(HatadyLookTimelineMobileBar, { ...props, ...listeners }) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	return { target, props, events };
}

const labels = (scope: Element, selector: string) => Array.from(scope.querySelectorAll(selector), item => item.getAttribute('aria-label'));

// 旗鯖fork(2026-11-27 段階8g): スマホのタイムラインの上の段（キャンバス HatadyMobile の isTimeline）。左に期間・ジャンプ、まんなかに記録の範囲、右に活動の種類
describe('スマホのタイムラインの上の段', () => {
	test('並びは 期間・ジャンプ ｜ 記録の範囲（選んだものだけ名前）｜ 活動の種類。範囲を押すと知らせる', async () => {
		const { target, events } = mount();
		await nextTick();
		const row = target.querySelector('[data-tl-row]')!;
		expect(labels(row, ':scope > button, :scope > [role="radiogroup"] > button')).toEqual(['期間・ジャンプ', '自分の記録', 'みんな', 'フォロー中', '活動の種類：すべて']);
		const scopes = row.querySelector('[role="radiogroup"][aria-label="記録の範囲"]')!;
		expect(labels(scopes, '[aria-checked="true"]')).toEqual(['みんな']);
		expect(Array.from(scopes.querySelectorAll('[data-on="true"]'), item => item.textContent?.trim())).toEqual(['みんな']);
		scopes.querySelector<HTMLButtonElement>('[aria-label="自分の記録"]')!.click();
		expect(events.at(-1)).toEqual(['update:scope', ['mine']]);
	});

	test('活動の種類は下にチップで開き、選ぶと知らせて閉じる。期間を開くと種類は閉じる', async () => {
		const { target, props, events } = mount();
		await nextTick();
		const kindButton = () => target.querySelector<HTMLButtonElement>('[data-tl-row] > button:last-child')!;
		kindButton().click();
		await nextTick();
		expect(kindButton().getAttribute('aria-expanded')).toBe('true');
		const chips = target.querySelector('[role="radiogroup"][aria-label="活動の種類"]')!;
		expect(Array.from(chips.querySelectorAll('[role="radio"]'), item => item.textContent?.trim())).toEqual(['すべて', '学習', '映画', 'ゲーム', '運動', '作業', '料理']);
		chips.querySelector<HTMLButtonElement>('[role="radio"]:nth-child(3)')!.click();
		await nextTick();
		expect(events.at(-1)).toEqual(['update:kind', ['movie']]);
		expect(target.querySelector('[role="radiogroup"][aria-label="活動の種類"]')).toBeNull();
		props.kind = 'movie';
		await nextTick();
		expect(kindButton().getAttribute('aria-label')).toBe('活動の種類：映画');
		expect(kindButton().getAttribute('data-on')).toBe('true');
		kindButton().click();
		await nextTick();
		target.querySelector<HTMLButtonElement>('[aria-label="期間・ジャンプ"]')!.click();
		await nextTick();
		expect(target.querySelector('[role="radiogroup"][aria-label="活動の種類"]')).toBeNull();
		expect(target.querySelector('form[aria-label="記録の日付"]')).not.toBeNull();
	});

	test('期間のフォームは下に開き、適用で知らせて閉じる。期間を選んでいる間は札（×で解除）', async () => {
		const { target, props, events } = mount();
		await nextTick();
		target.querySelector<HTMLButtonElement>('[aria-label="期間・ジャンプ"]')!.click();
		await nextTick();
		const form = target.querySelector<HTMLFormElement>('form[aria-label="記録の日付"]')!;
		form.dispatchEvent(new Event('submit', { cancelable: true }));
		await nextTick();
		expect(events.at(-1)).toEqual(['applyPeriod', []]);
		expect(target.querySelector('form[aria-label="記録の日付"]')).toBeNull();
		props.periodActive = true;
		props.periodText = '11/1〜11/27';
		await nextTick();
		expect(target.querySelector('[data-tl-row] > button:first-child')?.getAttribute('data-on')).toBe('true');
		const chip = target.querySelector('[data-tl-period-chip]')!;
		expect(chip.textContent).toContain('11/1〜11/27');
		chip.querySelector<HTMLButtonElement>('button[aria-label="期間を解除"]')!.click();
		expect(events.at(-1)).toEqual(['clearPeriod', []]);
	});
});
