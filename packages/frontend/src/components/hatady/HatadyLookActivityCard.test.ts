/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';

vi.mock('@@/js/locale.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	return { locale: load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) };
});
vi.mock('@/components/HatadyReactions.vue', async () => {
	const { h } = await import('vue');
	return { default: { props: ['target', 'reactions', 'myReaction'], setup: (props: { reactions: Record<string, number> }) => () => h('span', { 'data-reactions': JSON.stringify(props.reactions) }, [h('button', { type: 'button' }, '♡'), h('button', { type: 'button', 'aria-label': 'リアクションする' })]) } };
});
vi.mock('@/components/MkMediaList.vue', () => ({ default: { render: () => null } }));
const deletion = vi.hoisted(() => ({ confirm: vi.fn(async () => true) }));
vi.mock('@/utility/hatady-record-delete.js', () => ({ confirmHatadyRecordDeletion: deletion.confirm }));
vi.mock('@/utility/hatagoes-popup.js', () => ({ useHataGoesPopup: () => vi.fn() }));

import HatadyLookActivityCard from '@/components/hatady/HatadyLookActivityCard.vue';
import type { HatadyActivity } from '@/utility/hatady-media.js';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

async function settle() { for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); } }

const user = { id: 'u1', username: 'komachi', name: 'こまち', host: null, avatarUrl: null };
const study = (value: Record<string, unknown> = {}) => ({ id: 'a1', type: 'study', occurredAt: new Date(Date.now() - 5 * 60000).toISOString(), visibility: 'followers', isMine: false, user, study: { id: 'l1', kind: 'study', title: '英語の多読', body: 'わからない単語は3つだけ', subject: '英語', durationSeconds: 1800, tags: ['interest'], commentsCount: 2, reactions: [{ reaction: '❤', count: 4 }], book: { id: 'b1', title: 'やさしい英語の本' } }, ...value }) as unknown as HatadyActivity;

async function mount(activity: HatadyActivity, props: Record<string, unknown> = {}) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const events: [string, unknown[]][] = [];
	const listeners = Object.fromEntries(['openLog', 'openBook', 'openMedia', 'openProfile', 'edit', 'deleted', 'openSession', 'menu'].map(name => [`on${name[0].toUpperCase()}${name.slice(1)}`, (...args: unknown[]) => events.push([name, args])]));
	const app = createApp(defineComponent({ render: () => h(HatadyLookActivityCard, { activity, ...props, ...listeners }) }));
	app.component('MkAvatar', { render: () => h('img') });
	app.component('MkUserName', defineComponent({ props: { user: { type: Object, required: true } }, setup: p => () => h('span', (p.user as { name: string }).name) }));
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await settle();
	return { card: target.querySelector('article')!, events };
}

describe('Hatady の新しいデザインの活動カード（キャンバス HatadyPC の article）', () => {
	test('ほかの人の記録：書いた人・時刻・公開範囲 → 種類とタグ → 題・本文・分野と時間・本 → リアクション・返信・通報', async () => {
		const { card, events } = await mount(study());
		const head = card.querySelector('header')!;
		expect(head.querySelector('button')?.getAttribute('aria-label')).toBe('こまちのプロフィール');
		expect(head.querySelector('time')?.textContent).toBe('5分前');
		expect(head.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('フォロワー');
		expect(Array.from(card.querySelectorAll('[data-strong]'), chip => [chip.textContent, chip.getAttribute('data-strong')])).toEqual([['学習', 'true'], ['興味', 'false']]);
		expect(card.querySelector('h3')?.textContent).toBe('英語の多読');
		expect(card.querySelector('p')?.textContent).toBe('わからない単語は3つだけ');
		expect(card.textContent).toContain('英語');
		expect(card.textContent).toContain('30分');
		const footer = card.querySelector('footer')!;
		expect(footer.querySelector('[data-reactions]')?.getAttribute('data-reactions')).toBe('{"❤":4}');
		const buttons = Array.from(footer.querySelectorAll(':scope > button'), item => item.getAttribute('aria-label'));
		expect(buttons).toEqual(['記録と返信を開く（返信 2件）', '通報']);
		head.querySelector<HTMLButtonElement>('button')!.click();
		card.querySelector<HTMLButtonElement>('h3')!.closest('button')!.click();
		[...card.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent === 'やさしい英語の本')!.click();
		footer.querySelector<HTMLButtonElement>('button[aria-label="通報"]')!.click();
		expect(events.map(([name, args]) => [name, args[0]])).toEqual([['openProfile', 'u1'], ['openLog', 'l1'], ['openBook', 'b1'], ['menu', expect.objectContaining({ id: 'a1' })]]);
	});

	test('自分の記録の範囲：書いた人の代わりに種類、種類の札は出さない。自分の記録は編集と削除', async () => {
		const { card, events } = await mount(study({ isMine: true }), { showAuthor: false, showKindChip: false });
		expect(card.querySelector('header button')).toBeNull();
		expect(card.querySelector('header')?.textContent).toContain('学習');
		expect(Array.from(card.querySelectorAll('[data-strong]'), chip => chip.textContent)).toEqual(['興味']);
		const footer = card.querySelector('footer')!;
		expect(Array.from(footer.querySelectorAll(':scope > button'), item => item.getAttribute('aria-label'))).toEqual(['記録と返信を開く（返信 2件）', '記録を編集', '記録を削除']);
		footer.querySelector<HTMLButtonElement>('button[aria-label="記録を編集"]')!.click();
		footer.querySelector<HTMLButtonElement>('button[aria-label="記録を削除"]')!.click();
		await settle();
		expect(deletion.confirm).toHaveBeenCalledOnce();
		expect(events.map(([name]) => name)).toEqual(['edit', 'deleted']);
	});

	// 旗鯖fork(2026-11-26): Hataskey UI のすりガラスは article を上書きするので、そこでは div（role=article）で出す
	test('外側の要素：ふだんは article、tag="div" なら div に role="article"', async () => {
		const { card } = await mount(study());
		expect(card.getAttribute('role')).toBeNull();
		cleanup?.(); cleanup = undefined;
		const { card: none } = await mount(study(), { tag: 'div' });
		expect(none).toBeNull();
		const outer = window.document.body.querySelector('[role="article"]');
		expect(outer?.tagName).toBe('DIV');
		expect(outer?.querySelector('h3')?.textContent).toBe('英語の多読');
	});
});
