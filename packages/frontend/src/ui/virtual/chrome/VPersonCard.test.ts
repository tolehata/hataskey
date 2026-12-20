/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 人の小さなカード（VPersonCard。モック ui/people.js の openCard と、その CSS の .person-card）。
// 景色の椅子・左上の一覧の行を押すと開く。操作は文字でなく絵だけの 1 つのカプセル（プロフィール・ミュート／ミュートを解除・通報）。
// 操作を行うのはカードの層（VCardsLayer）。ここは押したことを知らせるだけ。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { personLook } from '../person-look.js';
import VPersonCard from './VPersonCard.vue';
import type { App } from 'vue';
import type { VPerson } from '../world-types.js';

const mocks = vi.hoisted(() => ({
	faces: [] as Array<{ id: string; size: number; image: unknown }>,
	loadAvatar: vi.fn(async (): Promise<HTMLImageElement | null> => null),
}));

vi.mock('../scene/presence.js', () => ({
	drawAvatar: (person: { id: string; image?: unknown }, size: number, canvas: HTMLCanvasElement) => {
		mocks.faces.push({ id: person.id, size, image: person.image ?? null });
		return canvas;
	},
}));
vi.mock('../data/avatar.js', () => ({ loadAvatarImage: mocks.loadAvatar }));
// 名前の Mfm は実物を使う。リンクから開くウィンドウと画面遷移はここで扱わない。
vi.mock('@/os.js', () => ({}));
vi.mock('@/router.js', () => ({}));
// 本文・名前の Mfm（本物）が描くカスタム絵文字の絵。本物の MkCustomEmoji は絵文字の控え・ミュートなどを読むので、渡された物を img にするだけの偽物にする
vi.mock('@/components/global/MkCustomEmoji.vue', async () => {
	const { defineComponent, h: el } = await import('vue');
	return { default: defineComponent({
		props: { name: String, url: String, host: String, normal: Boolean },
		setup: p => () => el('img', { src: p.url ?? `/emoji/${p.name}${p.host ? `@${p.host}` : ''}.webp`, alt: `:${p.name}:` }),
	}) };
});

const alice: VPerson = { id: 'u1', name: 'Alice', handle: '@alice', avatarUrl: 'https://example.test/a.webp', muted: false, ...personLook('u1') };

const emitted: Array<[string, ...unknown[]]> = [];
let app: App | undefined;
let host: HTMLElement;

function mount(o: { person?: VPerson; x?: number; y?: number; isMe?: boolean; below?: boolean; muted?: boolean; wrapName?: boolean } = {}) {
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp({
		render: () => h(VPersonCard, {
			person: o.person ?? alice,
			x: o.x ?? 300,
			y: o.y ?? 500,
			isMe: o.isMe ?? false,
			below: o.below ?? false,
			muted: o.muted ?? false,
			wrapName: o.wrapName,
			onProfile: () => emitted.push(['profile']),
			onMute: (on: boolean) => emitted.push(['mute', on]),
			onReport: () => emitted.push(['report']),
			onClose: (restore: boolean) => emitted.push(['close', restore]),
		}),
	});
	app.mount(host);
}

const card = () => host.querySelector<HTMLElement>(':scope > .person-card')!;
const buttons = () => [...card().querySelectorAll<HTMLButtonElement>(':scope > .acts > button')];
const flush = async () => { for (let i = 0; i < 4; i++) await nextTick(); };

beforeEach(() => {
	emitted.length = 0;
	mocks.faces.length = 0;
	mocks.loadAvatar.mockReset().mockResolvedValue(null);
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
});

describe('並びとクラス名（モックの openCard）', () => {
	test('ガラスの板に、顔（128 で描く）・名前・ハンドル・操作のカプセル', () => {
		mount();
		const c = card();
		expect([...c.classList]).toEqual(expect.arrayContaining(['person-card', 'glass']));
		expect(c.getAttribute('role')).toBe('dialog');
		expect(c.getAttribute('aria-label')).toBe('Alice のカード');
		expect([...c.children].map(e => `${e.tagName}.${[...e.classList].filter(n => !n.startsWith('_')).join('.')}`)).toEqual(['CANVAS.', 'DIV.name', 'DIV.handle', 'DIV.acts']);
		expect(c.querySelector(':scope > .name')!.textContent).toBe('Alice');
		expect(c.querySelector(':scope > .handle')!.textContent).toBe('@alice');
		expect(mocks.faces).toContainEqual({ id: 'u1', size: 128, image: null });
		const acts = c.querySelector<HTMLElement>(':scope > .acts')!;
		expect(acts.getAttribute('role')).toBe('group');
		expect(acts.getAttribute('aria-label')).toBe('Alice への操作');
	});

	test('操作は絵だけのボタンを細い仕切りで並べる（プロフィール・ミュート・通報）。名前は aria-label と title', () => {
		mount();
		const acts = card().querySelector<HTMLElement>(':scope > .acts')!;
		expect([...acts.children].map(e => `${e.tagName}.${[...e.classList].filter(n => !n.startsWith('_')).join('.')}`)).toEqual([
			'BUTTON.glass-btn.icon-btn', 'SPAN.acts-sep', 'BUTTON.glass-btn.icon-btn', 'SPAN.acts-sep', 'BUTTON.glass-btn.icon-btn',
		]);
		expect(buttons().map(b => [b.type, b.getAttribute('aria-label'), b.title, b.textContent, b.querySelector('i')!.className, b.querySelector('i')!.getAttribute('aria-hidden')])).toEqual([
			['button', 'プロフィール', 'プロフィール', '', 'ti ti-user', 'true'],
			['button', 'ミュート', 'ミュート', '', 'ti ti-eye-off', 'true'],
			['button', '通報', '通報', '', 'ti ti-exclamation-circle', 'true'],
		]);
	});

	test('ミュートしている人は「ミュートを解除」（ti-eye）', () => {
		mount({ muted: true });
		expect(buttons()[1].getAttribute('aria-label')).toBe('ミュートを解除');
		expect(buttons()[1].querySelector('i')!.className).toBe('ti ti-eye');
	});

	test('自分のカードはプロフィールだけ（仕切りもない）', () => {
		mount({ isMe: true });
		expect(card().querySelectorAll('.acts-sep')).toHaveLength(0);
		expect(buttons().map(b => b.getAttribute('aria-label'))).toEqual(['プロフィール']);
	});

	test('顔の絵：付いてきた絵があればそれで描き、なければ読んで描き直す', async () => {
		const img = { name: 'img' } as unknown as HTMLImageElement;
		mount({ person: { ...alice, image: img } });
		expect(mocks.faces.at(-1)).toEqual({ id: 'u1', size: 128, image: img });
		expect(mocks.loadAvatar).not.toHaveBeenCalled();
		app!.unmount();
		host.remove();
		mocks.loadAvatar.mockResolvedValue(img);
		mount();
		expect(mocks.loadAvatar).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1' }));
		await flush();
		expect(mocks.faces.at(-1)).toEqual({ id: 'u1', size: 128, image: img });
	});
});

describe('置き場所とフォーカス（モックの openCard・panelFocus）', () => {
	test('点の上に開く（真ん中の下が点）。画面の端から 16px は空ける', () => {
		mount({ x: 300, y: 500 });
		expect(card().style.position).toBe('absolute');
		expect(card().style.left).toBe(`${Math.min(window.innerWidth - 246, Math.max(16, 300 - 115))}px`);
		expect(card().style.top).toBe(`${Math.min(window.innerHeight - 260, Math.max(16, 500 - 250))}px`);
		app!.unmount();
		host.remove();
		mount({ x: 0, y: 0 });
		expect(card().style.left).toBe('16px');
		expect(card().style.top).toBe('16px');
	});

	test('below なら点の下に開く（左上の一覧の行から）', () => {
		mount({ x: 200, y: 120, below: true });
		expect(card().style.top).toBe(`${Math.min(window.innerHeight - 260, Math.max(16, 120 + 8))}px`);
	});

	test('開いたら、はじめの操作（プロフィール）にフォーカスを移す', () => {
		mount();
		expect(window.document.activeElement).toBe(buttons()[0]);
	});
});

describe('操作と閉じる', () => {
	test('押すと、何を押したかを知らせる（ミュートは次の状態）', () => {
		mount();
		for (const b of buttons()) b.click();
		expect(emitted).toEqual([['profile'], ['mute', true], ['report']]);
		app!.unmount();
		host.remove();
		emitted.length = 0;
		mount({ muted: true });
		buttons()[1].click();
		expect(emitted).toEqual([['mute', false]]);
	});

	test('カードの中の Esc は、窓まで届けずに、フォーカスを戻す閉じ方を知らせる', () => {
		mount();
		const seen = vi.fn();
		window.addEventListener('keydown', seen);
		buttons()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		window.removeEventListener('keydown', seen);
		expect(emitted).toEqual([['close', true]]);
		expect(seen).not.toHaveBeenCalled();
	});
});

describe('名前は本物の MFM（Mfm の plain）で描く', () => {
	test('HATARIAでは名前の全文を折り返し、空欄ならユーザー名を見せる', () => {
		const name = 'とても長い名前'.repeat(8);
		mount({ person: { ...alice, name }, wrapName: true });
		expect(card().querySelector('.name')!.textContent).toBe(name);
		expect(card().querySelector<HTMLElement>('.name > *')!.style.whiteSpace).toBe('pre-wrap');
		expect(buttons()).toHaveLength(3);
		app!.unmount();
		host.remove();
		mount({ person: { ...alice, name: ' ', handle: '@alice@remote.example' }, wrapName: true });
		expect(card().querySelector('.name')!.textContent).toBe('alice');
		expect(card().getAttribute('aria-label')).toBe('alice のカード');
	});

	test('名前のカスタム絵文字は絵にする（ほかのサーバーの人は、その人のサーバーの絵文字）', () => {
		mount({ person: { ...alice, name: 'Alice :wave:', handle: '@alice@remote.example' } });
		const name = card().querySelector<HTMLElement>(':scope > .name')!;
		expect(name.textContent!.trim()).toBe('Alice');
		expect(name.querySelector('img')!.getAttribute('src')).toBe('/emoji/wave@remote.example.webp');
		app!.unmount();
		host.remove();
		mount({ person: { ...alice, name: 'Alice :wave:' } });
		expect(card().querySelector(':scope > .name img')!.getAttribute('src')).toBe('/emoji/wave.webp');
	});
});
