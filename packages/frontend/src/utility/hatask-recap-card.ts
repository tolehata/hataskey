/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hatask Recap の共有の画像（1080x1350）を描く道具。
// 描く中身を決める純粋な関数（hataskRecapCardModel）と、canvas に描く関数（drawHataskRecapCard）に分ける。
// 画像に入れるのはノートとログインの数、称号の名前だけ（絵文字・機能の項目・気分・食事は入れない）。

import { HATA_LOOK_FAMILIES } from '@/utility/hata-look.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { hataskRecapHashtag } from '@/utility/hatask-recap.js';
import type { HataskRecapResult } from '@/utility/hatask-recap.js';
import number from '@/filters/number.js';

export const HATASK_RECAP_CARD_SIZE = { width: 1080, height: 1350 } as const;

type HeadFont = 'Zen Kaku Gothic New' | 'Zen Maru Gothic';

export type HataskRecapCardModel = {
	serverName: string;
	serverLatin: boolean;
	year: number;
	userName: string;
	acct: string;
	cells: { label: string; value: string; unit: string }[];
	titleLabel: string;
	titleName: string;
	host: string;
	hashtag: string;
	headFont: HeadFont;
	fonts: string[];
	fontsNote: string;
};

export type HataskRecapCardPalette = {
	bg: string;
	panel: string;
	line: string;
	text: string;
	sub: string;
	muted: string;
	accent: string;
	accentFill: string;
	onAccent: string;
};

export type HataskRecapCardContext = Pick<CanvasRenderingContext2D, 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'font' | 'textAlign' | 'textBaseline' | 'globalAlpha' | 'fillRect' | 'fillText' | 'measureText' | 'beginPath' | 'roundRect' | 'arc' | 'fill' | 'stroke' | 'clip' | 'save' | 'restore' | 'drawImage' | 'createLinearGradient'>;

/** ハタキュ系統のテーマ（見出しを Zen Maru Gothic で描く）か。 */
export function hataskRecapIsKyuTheme(theme: HataLookTheme): boolean {
	return HATA_LOOK_FAMILIES.find(f => f.id === 'hatakyu')?.themes.includes(theme) ?? false;
}

export function hataskRecapCardModel(input: {
	recap: HataskRecapResult;
	serverName: string;
	host: string;
	userName: string;
	username: string;
	themeId: HataLookTheme;
	labels: { notes: string; login: string; title: string; notesUnit: string; loginUnit: string; titleName: string };
}): HataskRecapCardModel {
	const { recap, labels } = input;
	const kyu = hataskRecapIsKyuTheme(input.themeId);
	const fonts = ['Righteous', 'Zen Kaku Gothic New', ...(kyu ? ['Zen Maru Gothic'] : [])];
	return {
		serverName: input.serverName,
		serverLatin: /^[\x20-\x7e]+$/.test(input.serverName),
		year: recap.year,
		userName: input.userName,
		acct: `@${input.username}`,
		cells: [
			{ label: labels.notes, value: number(recap.personal.notes.total), unit: labels.notesUnit },
			{ label: labels.login, value: number(recap.personal.login.days), unit: labels.loginUnit },
		],
		titleLabel: labels.title,
		titleName: labels.titleName,
		host: input.host,
		hashtag: hataskRecapHashtag(input.serverName),
		headFont: kyu ? 'Zen Maru Gothic' : 'Zen Kaku Gothic New',
		fonts,
		fontsNote: `Fonts: ${fonts.join(', ')}（SIL OFL 1.1）`,
	};
}

/** `linear-gradient(角度, 色 [位置], 色 [位置], 色)` を canvas のグラデーションにする。読めなければ色のまま。 */
function fillFrom(ctx: HataskRecapCardContext, value: string, x: number, y: number, w: number, h: number): string | CanvasGradient {
	const m = /linear-gradient\(([\d.]+)deg,\s*(#[0-9a-f]{3,8})(?:\s+[\d.]+%)?,\s*(#[0-9a-f]{3,8})(?:\s+([\d.]+)%)?,\s*(#[0-9a-f]{3,8})/i.exec(value);
	if (!m) return value.trim();
	const a = (Number(m[1]) - 90) * Math.PI / 180;
	const cx = x + w / 2;
	const cy = y + h / 2;
	const half = Math.abs(w / 2 * Math.cos(a)) + Math.abs(h / 2 * Math.sin(a));
	const g = ctx.createLinearGradient(cx - Math.cos(a) * half, cy - Math.sin(a) * half, cx + Math.cos(a) * half, cy + Math.sin(a) * half);
	g.addColorStop(0, m[2]);
	g.addColorStop(Number(m[4] ?? 50) / 100, m[3]);
	g.addColorStop(1, m[5]);
	return g;
}

// 利用者名と acct（右端 x=992 から左へ伸ばす）の幅の上限。年の「2026」（Righteous 214px。x=78 から、右端はおよそ x=560 まで）と重ならないよう、
// 右端から 400px（左端は x=592）に収める。年の右端との間に 30px ほどの余白が残る。
const USER_TEXT_MAX_WIDTH = 400;

/** 今の font で maxWidth に収まらない字は、末尾を削って「…」で閉じる（サーバー名・利用者名・acct で同じ縮め方）。 */
function fitText(ctx: HataskRecapCardContext, text: string, maxWidth: number): string {
	let fit = text;
	while (ctx.measureText(fit).width > maxWidth && fit.length > 1) fit = fit.slice(0, -1);
	return fit !== text ? `${fit.slice(0, -1)}…` : text;
}

/** モックの renderCard と同じ座標・字の大きさ・縮め方で描く。 */
export function drawHataskRecapCard(
	ctx: HataskRecapCardContext,
	model: HataskRecapCardModel,
	palette: HataskRecapCardPalette,
	images: { avatar: CanvasImageSource | null; art: CanvasImageSource | null },
): void {
	const { width: W, height: H } = HATASK_RECAP_CARD_SIZE;
	const head = `"${model.headFont}"`;
	const body = '"Zen Kaku Gothic New"';

	ctx.fillStyle = palette.bg;
	ctx.fillRect(0, 0, W, H);
	ctx.textBaseline = 'alphabetic';
	ctx.textAlign = 'left';

	// 見出し：「{サーバー名} Recap」。サーバー名が英数字だけなら Righteous、それ以外は見出しの字体
	ctx.fillStyle = palette.accent;
	ctx.font = model.serverLatin ? '400 46px Righteous' : `700 42px ${head}`;
	const name = fitText(ctx, model.serverName, 560);
	ctx.fillText(name, 88, 132);
	const nameWidth = ctx.measureText(name).width;
	ctx.font = '400 46px Righteous';
	ctx.fillText(' Recap', 88 + nameWidth, 132);
	ctx.fillStyle = palette.text;
	ctx.font = '400 214px Righteous';
	ctx.fillText(String(model.year), 78, 322);

	// 本人：アバターが無いときはパネルの色の丸だけ
	ctx.save();
	ctx.beginPath();
	ctx.arc(932, 168, 64, 0, Math.PI * 2);
	ctx.fillStyle = palette.panel;
	ctx.fill();
	ctx.clip();
	if (images.avatar) ctx.drawImage(images.avatar, 868, 104, 128, 128);
	ctx.restore();
	ctx.lineWidth = 6;
	ctx.strokeStyle = palette.panel;
	ctx.beginPath();
	ctx.arc(932, 168, 67, 0, Math.PI * 2);
	ctx.stroke();
	ctx.textAlign = 'right';
	ctx.fillStyle = palette.text;
	ctx.font = `700 40px ${head}`;
	ctx.fillText(fitText(ctx, model.userName, USER_TEXT_MAX_WIDTH), 992, 286);
	ctx.fillStyle = palette.sub;
	ctx.font = `500 28px ${body}`;
	ctx.fillText(fitText(ctx, model.acct, USER_TEXT_MAX_WIDTH), 992, 324);
	ctx.textAlign = 'left';

	// 数字のタイル 2 つ（ノートとログイン）
	const TY = 372;
	const TH = 360;
	model.cells.forEach((cell, i) => {
		const x = 88 + i * 464;
		const y = TY;
		const w = 440;
		ctx.beginPath();
		ctx.roundRect(x, y, w, TH, 44);
		ctx.fillStyle = palette.panel;
		ctx.fill();
		ctx.lineWidth = 2;
		ctx.strokeStyle = palette.line;
		ctx.stroke();
		ctx.fillStyle = palette.sub;
		ctx.font = `700 32px ${body}`;
		ctx.fillText(cell.label, x + 44, y + 78);
		// 数と単位が枠に収まらないときは、数の字を小さくする
		ctx.font = `700 40px ${head}`;
		const unitWidth = ctx.measureText(cell.unit).width;
		let size = 172;
		for (;;) {
			ctx.font = `400 ${size}px Righteous`;
			if (ctx.measureText(cell.value).width + 14 + unitWidth <= w - 88 || size <= 64) break;
			size -= 4;
		}
		ctx.fillStyle = palette.text;
		ctx.fillText(cell.value, x + 40, y + TH - 54);
		const valueWidth = ctx.measureText(cell.value).width;
		ctx.fillStyle = palette.sub;
		ctx.font = `700 40px ${head}`;
		ctx.fillText(cell.unit, x + 40 + valueWidth + 14, y + TH - 60);
	});

	// 称号の帯：字は左で上下の真ん中、ハタキュは右下。字がハタキュに掛かるときは字を小さくする
	const BY = TY + TH + 32;
	const BB = 1148;
	const BH = BB - BY;
	const mid = BY + BH / 2;
	ctx.beginPath();
	ctx.roundRect(88, BY, 904, BH, 48);
	ctx.fillStyle = fillFrom(ctx, palette.accentFill || palette.accent, 88, BY, 904, BH);
	ctx.fill();
	const aw = 290;
	const artX = 992 - aw - 10;
	ctx.fillStyle = palette.onAccent;
	ctx.globalAlpha = 0.85;
	ctx.font = `700 32px ${body}`;
	ctx.fillText(model.titleLabel, 136, mid - 32);
	ctx.globalAlpha = 1;
	let ts = 88;
	for (;;) {
		ctx.font = `700 ${ts}px ${head}`;
		if (ctx.measureText(model.titleName).width <= artX - 130 - 28 || ts <= 48) break;
		ts -= 2;
	}
	ctx.fillText(model.titleName, 130, mid + 64);
	if (images.art) {
		const src = images.art as { width: number; height: number };
		const ah = src.height / src.width * aw;
		ctx.drawImage(images.art, artX, BB - ah + 26, aw, ah);
	}

	// 下：サーバーの住所とハッシュタグ
	ctx.fillStyle = palette.line;
	ctx.fillRect(88, 1192, 904, 2);
	ctx.fillStyle = palette.text;
	ctx.font = `700 28px ${body}`;
	ctx.fillText(model.host, 88, 1244);
	ctx.textAlign = 'right';
	ctx.fillStyle = palette.muted;
	ctx.font = `${model.headFont === 'Zen Maru Gothic' ? 700 : 500} 28px ${head}`;
	ctx.fillText(model.hashtag, 992, 1244);
	ctx.textAlign = 'left';

	// 注釈：画像に使った字体（SIL OFL 1.1）。ハタキュの絵の権利は、Recap では書かない
	ctx.fillStyle = palette.muted;
	ctx.font = `500 19px ${body}`;
	ctx.fillText(model.fontsNote, 88, 1294);
}

function loadImage(src: string | null, crossOrigin: boolean): Promise<HTMLImageElement | null> {
	if (!src) return Promise.resolve(null);
	return new Promise((resolve) => {
		const img = new Image();
		if (crossOrigin) img.crossOrigin = 'anonymous';
		img.onload = () => resolve(img);
		img.onerror = () => resolve(null);
		img.src = src;
	});
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
	return new Promise((resolve, reject) => {
		// 汚れた canvas では toBlob が同期で投げる
		try {
			canvas.toBlob((blob) => {
				if (blob) resolve(blob);
				else reject(new Error('toBlob returned null'));
			}, 'image/png');
		} catch (err) {
			reject(err);
		}
	});
}

function paint(model: HataskRecapCardModel, palette: HataskRecapCardPalette, images: { avatar: CanvasImageSource | null; art: CanvasImageSource | null }): HTMLCanvasElement {
	const canvas = window.document.createElement('canvas');
	canvas.width = HATASK_RECAP_CARD_SIZE.width;
	canvas.height = HATASK_RECAP_CARD_SIZE.height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('canvas 2d is not available');
	drawHataskRecapCard(ctx, model, palette, images);
	return canvas;
}

/** 字体と絵を読み、描いて PNG の Blob にする。アバターで canvas が汚れたら、アバター抜きで描き直す。 */
export async function renderHataskRecapCard(
	model: HataskRecapCardModel,
	palette: HataskRecapCardPalette,
	sources: { avatarUrl: string | null; artUrl: string },
): Promise<Blob> {
	const head = `"${model.headFont}"`;
	// 書体は字の範囲ごとに分かれている。描く字を渡さないと、その字の塊を読まない（…は長い名前を縮めたとき）
	const glyphs = [model.serverName, model.userName, model.acct, model.titleLabel, model.titleName, model.host, model.hashtag, model.fontsNote,
		...model.cells.flatMap(cell => [cell.label, cell.value, cell.unit]), '… Recap'].join('');
	await Promise.all([
		window.document.fonts.load('400 80px Righteous', glyphs),
		window.document.fonts.load(`700 40px ${head}`, glyphs),
		window.document.fonts.load('700 40px "Zen Kaku Gothic New"', glyphs),
		window.document.fonts.load('500 30px "Zen Kaku Gothic New"', glyphs),
	]);
	const [avatar, art] = await Promise.all([loadImage(sources.avatarUrl, true), loadImage(sources.artUrl, false)]);
	try {
		return await toBlob(paint(model, palette, { avatar, art }));
	} catch (err) {
		if (!avatar) throw err;
		return await toBlob(paint(model, palette, { avatar: null, art }));
	}
}

/** 要素に当たっているテーマの色（--hl-*）を読む。 */
export function hataskRecapCardPalette(el: Element): HataskRecapCardPalette {
	const s = getComputedStyle(el);
	const v = (k: string) => s.getPropertyValue(k).trim();
	return {
		bg: v('--hl-bg'),
		panel: v('--hl-panel'),
		line: v('--hl-line'),
		text: v('--hl-text'),
		sub: v('--hl-sub'),
		muted: v('--hl-muted'),
		accent: v('--hl-accent'),
		accentFill: v('--hl-accent-fill') || v('--hl-accent'),
		onAccent: v('--hl-on-accent'),
	};
}
