/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';

const timeline = vi.hoisted(() => ({ reload: vi.fn(async () => {}), mounts: [] as string[] }));
const composer = vi.hoisted(() => ({ adopt: vi.fn(() => true), focus: vi.fn() }));
vi.mock('@/components/hataskey3/Hk3DeckTimeline.vue', async () => {
	const { defineComponent: define, h: hh, onMounted } = await import('vue');
	return { default: define({ props: ['src'], setup(props, { expose }) { expose({ reload: timeline.reload }); onMounted(() => { timeline.mounts.push(props.src as string); }); return () => hh('div', { 'data-deck-timeline': props.src }); } }) };
});
vi.mock('@/components/hataskey3/Hk3Composer.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['compact', 'deck', 'menuPlacement', 'draftId'], emits: ['posted'], setup(props, { expose, emit }) { expose({ adopt: composer.adopt, focus: composer.focus }); return () => hh('button', { 'data-composer': props.draftId, onClick: () => emit('posted') }); } }) };
});
import HatagoesTimelineCard from './HatagoesTimelineCard.vue';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; timeline.reload.mockClear(); timeline.mounts.length = 0; composer.adopt.mockClear(); composer.focus.mockClear(); });

function mount(layout: 'desktop' | 'mobile' = 'desktop') {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const navigate = vi.fn();
	let card!: InstanceType<typeof HatagoesTimelineCard>;
	const app = createApp(defineComponent({ render: () => h(HatagoesTimelineCard, { layout, onNavigate: navigate, ref: (el: unknown) => { if (el) card = el as InstanceType<typeof HatagoesTimelineCard>; } }) }));
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	return { target, navigate, card: () => card };
}

describe('HataGoes timeline card', () => {
	test('switches between the four timelines', async () => {
		const { target } = mount();
		const kinds = target.querySelectorAll<HTMLButtonElement>('[aria-label="タイムラインの種類"] button');
		expect([...kinds].map(el => el.getAttribute('aria-label'))).toEqual(['ホーム', 'ローカル', 'ソーシャル', 'グローバル']);
		expect(target.querySelector('[data-deck-timeline]')?.getAttribute('data-deck-timeline')).toBe('home');
		kinds[2].click();
		await nextTick();
		expect(target.querySelector('[data-deck-timeline]')?.getAttribute('data-deck-timeline')).toBe('social');
		expect(kinds[2].getAttribute('aria-pressed')).toBe('true');
		expect(timeline.mounts).toEqual(['home', 'social']);
	});

	test('refresh reloads the shown timeline', async () => {
		const { target } = mount();
		target.querySelector<HTMLButtonElement>('[aria-label="タイムラインを更新"]')!.click();
		await nextTick();
		expect(timeline.reload).toHaveBeenCalledTimes(1);
	});

	test('PC: the + opens the UI S composer in place, and posting closes it', async () => {
		const { target } = mount();
		const plus = target.querySelector<HTMLButtonElement>('[aria-label="投稿する"]')!;
		const collapse = target.querySelector('[data-composer]')!.closest('[inert]') as HTMLElement | null;
		expect(collapse).not.toBeNull();
		plus.click();
		await nextTick(); await nextTick();
		expect(plus.getAttribute('aria-expanded')).toBe('true');
		expect(target.querySelector('[data-composer]')!.closest('[inert]')).toBeNull();
		expect(composer.focus).toHaveBeenCalled();
		target.querySelector<HTMLButtonElement>('[data-composer]')!.click();
		await nextTick();
		expect(plus.getAttribute('aria-expanded')).toBe('false');
	});

	// 利用者の指摘（2026-11-17）：PC の見出しで切り替えがはみ出さないよう、＋は右端に置く。
	test('PC: the + sits at the right end of the head after the timeline kinds', async () => {
		const { target } = mount();
		const head = target.querySelector<HTMLElement>('h2')!.parentElement!;
		const last = head.lastElementChild!;
		expect(last.getAttribute('aria-label')).toBe('投稿する');
		expect(last.previousElementSibling?.getAttribute('aria-label')).toBe('タイムラインの種類');
	});

	// 旗鯖fork: 段階6.5。シェルの見出しの「投稿する」から開く。開いたままもう一度呼んでも閉じない。
	test('openCompose from the shell header opens the composer and keeps it open', async () => {
		const { target, card } = mount();
		const plus = target.querySelector<HTMLButtonElement>('[aria-label="投稿する"]')!;
		card().openCompose();
		await nextTick(); await nextTick();
		expect(plus.getAttribute('aria-expanded')).toBe('true');
		expect(composer.focus).toHaveBeenCalledOnce();
		card().openCompose();
		await nextTick(); await nextTick();
		expect(plus.getAttribute('aria-expanded')).toBe('true');
	});

	test('a reply handed over opens the composer; a refused one stays closed', async () => {
		const { target, card } = mount();
		const plus = target.querySelector<HTMLButtonElement>('[aria-label="投稿する"]')!;
		composer.adopt.mockReturnValueOnce(false);
		expect(card().adopt({ reply: { id: 'n' } as never })).toBe(false);
		await nextTick();
		expect(plus.getAttribute('aria-expanded')).toBe('false');
		expect(card().adopt({ reply: { id: 'n' } as never })).toBe(true);
		await nextTick();
		expect(plus.getAttribute('aria-expanded')).toBe('true');
	});

	test('Open Timeline goes to the main timeline', () => {
		const { target, navigate } = mount();
		[...target.querySelectorAll('button')].find(el => el.textContent === 'Open Timeline')!.click();
		expect(navigate).toHaveBeenCalledWith('/');
	});

	test('phone: no title, no inline composer, no Open Timeline (the + at the bottom posts)', () => {
		const { target } = mount('mobile');
		expect(target.querySelector('h2')).toBeNull();
		expect(target.querySelector('[aria-label="投稿する"]')).toBeNull();
		expect(target.querySelector('[data-composer]')).toBeNull();
		expect(target.textContent).not.toContain('Open Timeline');
		expect(target.querySelector('[data-deck-timeline]')).not.toBeNull();
	});
});
