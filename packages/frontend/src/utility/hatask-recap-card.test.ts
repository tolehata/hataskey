/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import {
	HATASK_RECAP_CARD_SIZE,
	drawHataskRecapCard,
	hataskRecapCardModel,
	hataskRecapCardPalette,
	hataskRecapIsKyuTheme,
	renderHataskRecapCard,
} from './hatask-recap-card.js';
import type { HataskRecapCardContext, HataskRecapCardPalette } from './hatask-recap-card.js';
import type { HataskRecapResult } from './hatask-recap.js';

const full = {
	year: 2026,
	createdAt: '2026-12-15T12:04:00.000Z',
	used: 1,
	personal: {
		notes: { total: 1284 },
		reactions: { given: 50, top: { reaction: ':heart:', count: 9 }, received: 60 },
		features: [{ key: 'todo', days: 30 }, { key: 'meal', days: 10 }],
		flowers: { harvested: 7, species: 3, drops: 11, dropsFestival: 2 },
		login: { days: 312, longestStreak: 30, countedDays: 330 },
		title: { id: 'night', value: 23 },
	},
	global: {},
} as unknown as HataskRecapResult;

const labels = { notes: 'ノート', login: 'ログイン', title: '称号', notesUnit: '件', loginUnit: '日', titleName: '夜ふかし投稿家' };

const palette: HataskRecapCardPalette = {
	bg: '#101010', panel: '#202020', line: '#303030', text: '#ffffff', sub: '#cccccc', muted: '#888888',
	accent: '#ff8800', accentFill: '#ff8800', onAccent: '#000000',
};

function input(over: Record<string, unknown> = {}) {
	return { recap: full, serverName: 'はたすきー', host: 'hatasaba.example', userName: 'test', username: 'test', themeId: 'day' as const, labels, ...over };
}

type Log = { text: string; font: string }[];

// charWidth が関数なら (字, 今の font) から幅を返す。log には fillText した字とそのときの font を積む
function fakeContext(texts: string[], charWidth: number | ((text: string, font: string) => number) = 20, extra: Record<string, unknown> = {}, log: Log = []): HataskRecapCardContext {
	const noop = () => {};
	const ctx = {
		fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', textBaseline: 'alphabetic', globalAlpha: 1,
		fillRect: noop,
		fillText: (t: string) => { texts.push(t); log.push({ text: t, font: ctx.font }); },
		measureText: (t: string) => ({ width: typeof charWidth === 'function' ? charWidth(t, ctx.font) : t.length * charWidth }),
		beginPath: noop, roundRect: noop, arc: noop, fill: noop, stroke: noop, clip: noop, save: noop, restore: noop, drawImage: noop,
		createLinearGradient: () => ({ addColorStop: noop }),
		...extra,
	};
	return ctx as unknown as HataskRecapCardContext;
}

// 字の幅が font の px に比例する偽の測り方（1 字 = px の半分）
const proportional = (t: string, font: string) => t.length * Number(/(\d+)px/.exec(font)?.[1] ?? 0) * 0.5;

function drawLog(model: ReturnType<typeof hataskRecapCardModel>, width: number | ((t: string, f: string) => number) = 10): Log {
	const log: Log = [];
	drawHataskRecapCard(fakeContext([], width, {}, log), model, palette, { avatar: null, art: null });
	return log;
}

const fontOf = (log: Log, text: string) => log.find(l => l.text === text)?.font;

describe('hataskRecapCardModel', () => {
	test('画像の中身はノートとログインと称号の名前だけ', () => {
		const m = hataskRecapCardModel(input());
		expect(m.cells.map(c => [c.label, c.value, c.unit])).toEqual([['ノート', '1,284', '件'], ['ログイン', '312', '日']]);
		expect(m.hashtag).toBe('#はたすきーRecap');
		expect(m.fontsNote).toBe('Fonts: Righteous, Zen Kaku Gothic New（SIL OFL 1.1）');
		expect(m.serverLatin).toBe(false);
		expect(m.acct).toBe('@test');
		expect(m.year).toBe(2026);
		expect(m.headFont).toBe('Zen Kaku Gothic New');
	});
	test('ハタキュ系統のテーマでは Zen Maru Gothic を注釈に足す', () => {
		const m = hataskRecapCardModel(input({ serverName: 'Hataskey', host: 'h', themeId: 'yofukashi' }));
		expect([m.headFont, m.fontsNote, m.serverLatin]).toEqual(['Zen Maru Gothic', 'Fonts: Righteous, Zen Kaku Gothic New, Zen Maru Gothic（SIL OFL 1.1）', true]);
	});
	test('ハタキュ系統かどうかはテーマの族から決める', () => {
		expect(hataskRecapIsKyuTheme('rakugaki')).toBe(true);
		expect(hataskRecapIsKyuTheme('yofukashi')).toBe(true);
		expect(hataskRecapIsKyuTheme('day')).toBe(false);
	});
});

describe('drawHataskRecapCard', () => {
	test('描いた字に、絵文字も機能の項目も入らない', () => {
		const texts: string[] = [];
		drawHataskRecapCard(fakeContext(texts), hataskRecapCardModel(input()), palette, { avatar: null, art: null });
		expect(texts).toEqual(expect.arrayContaining(['はたすきー', ' Recap', '2026', 'test', '@test', 'ノート', '1,284', '件', 'ログイン', '312', '日', '称号', '夜ふかし投稿家', 'hatasaba.example', '#はたすきーRecap', 'Fonts: Righteous, Zen Kaku Gothic New（SIL OFL 1.1）']));
		const joined = texts.join('\n');
		for (const word of ['ToDo', 'しずく', '花', 'きもち', 'ごはん', full.personal.reactions.top!.reaction]) expect(joined).not.toContain(word);
	});
	test('長いサーバー名は「…」で切る', () => {
		const texts: string[] = [];
		drawHataskRecapCard(fakeContext(texts, 30), hataskRecapCardModel(input({ serverName: 'あ'.repeat(40), host: 'h' })), palette, { avatar: null, art: null });
		expect(texts[0].endsWith('…')).toBe(true);
		expect(texts[0].length).toBeLessThan(40);
	});
	test('長い利用者名と acct は、上限の幅に収め、「…」で切る', () => {
		const long = hataskRecapCardModel(input({ userName: 'あ'.repeat(40), username: 'u'.repeat(40) }));
		const log = drawLog(long, 20);
		const user = log.find(l => l.text.startsWith('あ'))!;
		const acct = log.find(l => l.text.startsWith('@u'))!;
		expect(user.text.endsWith('…')).toBe(true);
		expect(acct.text.endsWith('…')).toBe(true);
		// 1 字 20px の偽の測り方で、どちらも 400px 以内（切らなければ 800px）
		expect(user.text.length * 20).toBeLessThanOrEqual(400);
		expect(acct.text.length * 20).toBeLessThanOrEqual(400);
		// 収まる名前はそのまま
		const short = drawLog(hataskRecapCardModel(input()), 10);
		expect(short.some(l => l.text === 'test')).toBe(true);
		expect(short.some(l => l.text === '@test')).toBe(true);
	});
	test('アバターがあれば丸の中に描き、無ければ描かない', () => {
		const calls: unknown[][] = [];
		const extra = { drawImage: (...a: unknown[]) => { calls.push(a); } };
		const avatar = {} as CanvasImageSource;
		drawHataskRecapCard(fakeContext([], 20, extra), hataskRecapCardModel(input()), palette, { avatar, art: null });
		expect(calls).toEqual([[avatar, 868, 104, 128, 128]]);
		calls.length = 0;
		drawHataskRecapCard(fakeContext([], 20, extra), hataskRecapCardModel(input()), palette, { avatar: null, art: null });
		expect(calls).toEqual([]);
	});
	test('数が枠に収まるなら 172px、収まらないときは 4px ずつ小さくし、下限は 64px', () => {
		const fit = hataskRecapCardModel(input());
		expect(fontOf(drawLog(fit), '1,284')).toBe('400 172px Righteous');
		// 幅 = 2.5 x size、単位 20、間 14 で 352 以下になる最初の 4px 刻み = 124
		expect(fontOf(drawLog(fit, proportional), '1,284')).toBe('400 124px Righteous');
		const huge = hataskRecapCardModel(input());
		huge.cells[0].value = '9'.repeat(40);
		expect(fontOf(drawLog(huge, proportional), huge.cells[0].value)).toBe('400 64px Righteous');
	});
	test('称号の名前は収まるなら 88px、広ければ 2px ずつ小さくし、下限は 48px', () => {
		const head = '"Zen Kaku Gothic New"';
		expect(fontOf(drawLog(hataskRecapCardModel(input()), proportional), '夜ふかし投稿家')).toBe(`700 88px ${head}`);
		const wide = hataskRecapCardModel(input({ labels: { ...labels, titleName: 'あ'.repeat(20) } }));
		// 幅 = 10 x size が 534 以下になる最初の 2px 刻み = 52
		expect(fontOf(drawLog(wide, proportional), 'あ'.repeat(20))).toBe(`700 52px ${head}`);
		const huge = hataskRecapCardModel(input({ labels: { ...labels, titleName: 'あ'.repeat(60) } }));
		expect(fontOf(drawLog(huge, proportional), 'あ'.repeat(60))).toBe(`700 48px ${head}`);
	});
	test('ハタキュ系統のテーマでは見出し系の字を Zen Maru Gothic で描き、ハッシュタグは 700', () => {
		const log = drawLog(hataskRecapCardModel(input({ themeId: 'yofukashi' })));
		const maru = '"Zen Maru Gothic"';
		expect(fontOf(log, 'はたすきー')).toBe(`700 42px ${maru}`);
		expect(fontOf(log, 'test')).toBe(`700 40px ${maru}`);
		expect(fontOf(log, '件')).toBe(`700 40px ${maru}`);
		expect(fontOf(log, '夜ふかし投稿家')).toBe(`700 88px ${maru}`);
		expect(fontOf(log, '#はたすきーRecap')).toBe(`700 28px ${maru}`);
		// 本文の字は変わらない
		expect(fontOf(log, '@test')).toBe('500 28px "Zen Kaku Gothic New"');
	});
	test('それ以外のテーマでは Zen Kaku Gothic New で描き、ハッシュタグは 500', () => {
		const log = drawLog(hataskRecapCardModel(input({ themeId: 'day' })));
		const kaku = '"Zen Kaku Gothic New"';
		expect(fontOf(log, 'はたすきー')).toBe(`700 42px ${kaku}`);
		expect(fontOf(log, 'test')).toBe(`700 40px ${kaku}`);
		expect(fontOf(log, '件')).toBe(`700 40px ${kaku}`);
		expect(fontOf(log, '夜ふかし投稿家')).toBe(`700 88px ${kaku}`);
		expect(fontOf(log, '#はたすきーRecap')).toBe(`500 28px ${kaku}`);
	});
	test('英数字のサーバー名は Righteous、日本語を含むなら見出しの字体で描く', () => {
		expect(fontOf(drawLog(hataskRecapCardModel(input({ serverName: 'Hataskey' }))), 'Hataskey')).toBe('400 46px Righteous');
		expect(fontOf(drawLog(hataskRecapCardModel(input({ serverName: 'はたすきー' }))), 'はたすきー')).toBe('700 42px "Zen Kaku Gothic New"');
	});
});

describe('hataskRecapCardPalette', () => {
	test('--hl-* を読み、accent-fill が無ければ accent を使う', () => {
		const el = window.document.createElement('div');
		el.style.setProperty('--hl-bg', ' #111 ');
		el.style.setProperty('--hl-accent', '#f80');
		window.document.body.appendChild(el);
		const p = hataskRecapCardPalette(el);
		el.remove();
		expect(p.bg).toBe('#111');
		expect(p.accentFill).toBe('#f80');
	});
});

describe('renderHataskRecapCard', () => {
	const real = {
		createElement: window.document.createElement.bind(window.document),
		fonts: (window.document as any).fonts,
	};
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		(window.document as any).fonts = real.fonts;
	});

	function setup(avatarLoads: boolean) {
		const canvases: { drawn: unknown[]; blob: Blob | null }[] = [];
		(window.document as any).fonts = { load: vi.fn(async () => []) };
		vi.spyOn(window.document, 'createElement').mockImplementation(((tag: string) => {
			if (tag !== 'canvas') return real.createElement(tag);
			const rec = { drawn: [] as unknown[], blob: null as Blob | null };
			canvases.push(rec);
			const ctx = fakeContext([], 20, { drawImage: (img: unknown) => { rec.drawn.push(img); } });
			return {
				width: 0, height: 0,
				getContext: () => ctx,
				// アバターを描いた canvas は汚れていて、toBlob が投げる
				toBlob: (cb: (b: Blob | null) => void) => {
					if (rec.drawn.some(d => (d as { tag?: string }).tag === 'avatar')) throw new DOMException('tainted', 'SecurityError');
					cb(new Blob(['png'], { type: 'image/png' }));
				},
			};
		}) as typeof window.document.createElement);
		vi.stubGlobal('Image', class {
			tag = '';
			crossOrigin = '';
			onload: (() => void) | null = null;
			onerror: (() => void) | null = null;
			width = 100;
			height = 100;
			set src(v: string) {
				this.tag = v.includes('avatar') ? 'avatar' : 'art';
				queueMicrotask(() => (this.tag === 'avatar' && !avatarLoads ? this.onerror : this.onload)?.());
			}
		});
		return canvases;
	}

	test('1080x1350 の PNG の Blob を返す', async () => {
		const canvases = setup(true);
		const blob = await renderHataskRecapCard(hataskRecapCardModel(input()), palette, { avatarUrl: null, artUrl: 'art.png' });
		expect(blob.type).toBe('image/png');
		expect(canvases).toHaveLength(1);
		expect(HATASK_RECAP_CARD_SIZE).toEqual({ width: 1080, height: 1350 });
	});

	test('書体は、描く字をすべて渡して読む（範囲ごとに分かれているため）', async () => {
		setup(true);
		const drawn: string[] = [];
		const model = hataskRecapCardModel(input());
		drawHataskRecapCard(fakeContext([], 20, { fillText: (text: string) => { drawn.push(text); } }), model, palette, { avatar: null, art: null });
		await renderHataskRecapCard(model, palette, { avatarUrl: null, artUrl: 'art.png' });
		const loads = vi.mocked((window.document as any).fonts.load).mock.calls as [string, string][];
		expect(drawn.length).toBeGreaterThan(8);
		expect(loads).toHaveLength(4);
		for (const [, glyphs] of loads) {
			for (const char of drawn.filter(text => text !== String(model.year)).join('')) expect(glyphs).toContain(char);
		}
	});

	test('アバターで canvas が汚れて toBlob が投げても、アバター抜きで画像ができる', async () => {
		const canvases = setup(true);
		const blob = await renderHataskRecapCard(hataskRecapCardModel(input()), palette, { avatarUrl: 'https://other.example/avatar.png', artUrl: 'art.png' });
		expect(blob.type).toBe('image/png');
		expect(canvases).toHaveLength(2);
		expect(canvases[0].drawn.some(d => (d as { tag: string }).tag === 'avatar')).toBe(true);
		expect(canvases[1].drawn.some(d => (d as { tag: string }).tag === 'avatar')).toBe(false);
	});

	test('アバターが読めなければ描かずに画像ができる', async () => {
		const canvases = setup(false);
		await renderHataskRecapCard(hataskRecapCardModel(input()), palette, { avatarUrl: 'https://other.example/avatar.png', artUrl: 'art.png' });
		expect(canvases).toHaveLength(1);
		expect(canvases[0].drawn.every(d => (d as { tag: string }).tag !== 'avatar')).toBe(true);
	});
});
