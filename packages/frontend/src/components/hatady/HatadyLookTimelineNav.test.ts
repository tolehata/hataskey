/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import HatadyLookNavRow from '@/components/hatady/HatadyLookNavRow.vue';
import HatadyLookTimelineNav from '@/components/hatady/HatadyLookTimelineNav.vue';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

async function settle() { for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); } }

async function mount() {
	const target = window.document.createElement('div');
	const pop = window.document.createElement('div');
	window.document.body.append(target, pop);
	const events: [string, unknown[]][] = [];
	const state = reactive({ open: true, kind: 'all', periodActive: false });
	const listeners = Object.fromEntries(['update:scope', 'update:kind', 'applyPeriod', 'clearPeriod', 'presetPeriod', 'jump'].map(name => [`on${name[0].toUpperCase()}${name.slice(1)}`, (...args: unknown[]) => events.push([name, args])]));
	const app = createApp({ render: () => h(HatadyLookNavRow, { open: state.open }, () => state.open ? [h(HatadyLookTimelineNav, { scope: 'recent', scopeOptions: [{ value: 'mine', label: '自分の記録' }, { value: 'recent', label: 'みんな' }, { value: 'following', label: 'フォロー中' }], kind: state.kind, periodActive: state.periodActive, periodText: '11月1日 〜 11月23日', periodError: '', sinceDraft: '', untilDraft: '', jumpDraft: '', popTarget: pop, ...listeners })] : []) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); pop.remove(); };
	await settle();
	return { target, pop, events, state };
}

describe('Hatady の PC のタイムラインのナビの2段目（キャンバス HatadyPC）', () => {
	test('左＝活動の種類、まんなか＝記録の範囲、右＝期間・ジャンプ。メニューはカプセルの下の置き場に開き、外を押すと閉じる', async () => {
		const { target, pop, events, state } = await mount();
		const row2 = target.firstElementChild as HTMLElement;
		expect(row2.getAttribute('data-open')).toBe('true');
		const buttons = Array.from(target.querySelectorAll('button'), item => item.getAttribute('aria-label'));
		expect(buttons).toEqual(['活動の種類：すべて', '自分の記録', 'みんな', 'フォロー中', '期間・ジャンプ']);
		expect(Array.from(target.querySelectorAll('[role="radio"][aria-checked="true"]'), item => item.getAttribute('aria-label'))).toEqual(['みんな']);
		// 選んだ範囲だけ名前が開く
		expect(Array.from(target.querySelectorAll('[data-on="true"]'), item => item.textContent)).toEqual(['みんな']);
		// 絞り込んでいないときは点がない（陽性対照は下）
		expect(target.querySelector('[class*=dot]')).toBeNull();
		const kindButton = target.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
		kindButton.click();
		await settle();
		expect(kindButton.getAttribute('aria-expanded')).toBe('true');
		const menu = pop.querySelector('[role="menu"]')!;
		expect(Array.from(menu.querySelectorAll('[role="menuitemradio"]'), item => item.textContent)).toEqual(['すべて', '学習', '映画', 'ゲーム', '運動', '作業', '料理']);
		[...menu.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].find(item => item.textContent === '運動')!.click();
		await settle();
		expect(pop.querySelector('[role="menu"]')).toBeNull();
		// 期間：右下に開く。外を押すと閉じる
		target.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click();
		await settle();
		expect(pop.querySelector('[role="dialog"][aria-label="期間・ジャンプ"]')).not.toBeNull();
		window.document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		await settle();
		expect(pop.querySelector('[role="dialog"]')).toBeNull();
		target.querySelector<HTMLButtonElement>('[role="radio"][aria-label="自分の記録"]')!.click();
		expect(events.map(([name, args]) => [name, args[0]])).toEqual([['update:kind', 'exercise'], ['update:scope', 'mine']]);
		// 絞り込み中はボタンの右上に点
		state.kind = 'exercise';
		state.periodActive = true;
		await settle();
		expect(target.querySelectorAll('[class*=dot]')).toHaveLength(2);
		expect(target.querySelector('button[aria-haspopup="menu"]')?.getAttribute('aria-label')).toBe('活動の種類：運動');
		expect(target.querySelector('button[aria-haspopup="dialog"]')?.getAttribute('aria-label')).toBe('期間・ジャンプ（11月1日 〜 11月23日）');
		// ほかのタブ（ホームなど）では入れ物が閉じる
		state.open = false;
		await settle();
		expect(row2.getAttribute('data-open')).toBe('false');
		expect(target.querySelector('button')).toBeNull();
	});
});
