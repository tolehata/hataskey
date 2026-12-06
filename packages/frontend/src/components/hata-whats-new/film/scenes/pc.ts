/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey 14.0 のリリースフィルム。PC（1440×900）の実物の画面を写して描く。
// 座標は実物の画面から測った値（2026-11-27、/hatask・/hatask?view=/hatafeed・/hatask?view=/hatady）。中身は見本。
import { CONCERTO, rgbCss } from '../palette.js';
import { clamp01, fillShape, lerp, measure, roundRect, themeGradient } from '../kit.js';
import { ease } from '../timeline.js';
import { avatar, badge, bar, card, chip, heading, hoverRing, icon, iconButton, inner, label, near, pill } from './ui.js';
import type { FilmIcon } from '../kit.js';
import type { Rect } from '../layout.js';
import type { FilmState } from '../timeline.js';
import type { Kit } from './ui.js';
import { i18n } from '@/i18n.js';
const filmPcCopy = i18n.ts._hata._film._pc;
const filmPcCopyX = i18n.tsx._hata._film._pc;

type Point = { x: number; y: number };

/** カーソルの止まる場所（実物の座標）。番号は filmState の cursorPath。9（ログイン）は login.ts。 */
export const PC_TARGETS: Point[] = [
	{ x: 900, y: 620 }, { x: 907, y: 41 }, { x: 604, y: 42 }, { x: 1231, y: 40 }, { x: 31, y: 734 },
	{ x: 1008, y: 67 }, { x: 31, y: 94 }, { x: 74, y: 868 }, { x: 70, y: 821 },
];

const WEEK_EN = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function rise(k: Kit, a: number, draw: () => void): void {
	if (a <= 0) return;
	k.ctx.save(); k.ctx.globalAlpha *= a; k.ctx.translate(0, (1 - a) * 28); draw(); k.ctx.restore();
}

const stagger = (base: number, i: number, step = 0.035) => ease.out(clamp01((base - i * step) / 0.6));

// ─────────────────────────── 枠（左のサイドメニューのレールと、上の見出し）

const RAIL_ICONS: FilmIcon[] = ['home', 'search', 'bell', 'messages', 'speakerphone', 'cloud', 'star', 'flag', 'activity', 'wand', 'hash', 'userPlus'];

function rail(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	fillShape(ctx, { x: 0, y: 0, w: 64, h: 900 }, 0, look.rail);
	fillShape(ctx, { x: 12, y: 15, w: 40, h: 40 }, 12, themeGradient(ctx, 12, 52, 0, [[0, rgbCss(CONCERTO[2])], [1, look.accent]]));
	icon(k, 'layoutGrid', 32, 35, 20, '#fff');
	iconButton(k, 31, 94, 13, 'chevronRight', { fill: look.alpha('railInk', 0.1), ink: look.railInk, size: 14 });
	RAIL_ICONS.forEach((name, i) => {
		const y = 144 + i * 47.5;
		if (name === 'flag') {
			fillShape(ctx, { x: 15, y: y - 17, w: 34, h: 34 }, 17, look.alpha('accent2', 0.28));
			icon(k, 'flag', 32, y, 19, look.text);
			return;
		}
		icon(k, name, 32, y, 20, look.railInk);
	});
	ctx.beginPath(); ctx.arc(31, 734, 21, 0, Math.PI * 2);
	ctx.fillStyle = themeGradient(ctx, 10, 52, 0, [[0, '#F6B3C2'], [1, '#86B8F2']]); ctx.fill();
	icon(k, 'pencil', 31, 734, 19, '#fff');
	hoverRing(k, { x: 10, y: 713, w: 42, h: 42 }, near(s.cursorPath, 4), 21);
	fillShape(ctx, { x: 18, y: 768, w: 28, h: 22 }, 8, look.accent);
	icon(k, 'phone', 32, 779, 14, look.onAccent);
	icon(k, 'sidebar', 32, 812, 16, look.railInk);
	avatar(ctx, 32, 864, 15, 0, filmPcCopy.avatarInitial);
}

const TEXT_TABS: [string, FilmIcon, number, number][] = [['Hatask', 'flag', 533, 112], ['Apps', 'layoutGrid', 645, 94], ['Hatady', 'notes', 739, 108], ['HataFeed', 'speakerphone', 847, 120]];
const FEED_TABS: FilmIcon[] = ['message', 'map', 'mood', 'flask'];
const DADY_TABS: FilmIcon[] = ['books', 'list', 'user', 'shield'];

function header(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	const a = Math.min(2, Math.max(0, s.app));
	const textMode = clamp01(1 - a * 2.2);
	// ×
	if (textMode < 1) { ctx.save(); ctx.globalAlpha *= 1 - textMode; ctx.beginPath(); ctx.arc(113, 40, 20, 0, Math.PI * 2); ctx.lineWidth = 1.5; ctx.strokeStyle = look.alpha('muted', 0.5); ctx.stroke(); ctx.restore(); }
	icon(k, 'x', 113, 40, 22, look.text);
	// HataFeed の中ではプロジェクトの切り替え
	const feedOnly = clamp01(1 - Math.abs(a - 1) * 2);
	if (feedOnly > 0) {
		ctx.save(); ctx.globalAlpha *= feedOnly;
		fillShape(ctx, { x: 147, y: 20, w: 143, h: 44 }, 22, look.panel);
		icon(k, 'flag', 172, 42, 16, look.sub);
		label(k, 'Hataskey', 188, 42, { size: 14, font: 'brand' });
		icon(k, 'chevronDown', 272, 42, 13, look.muted);
		ctx.restore();
	}
	// タブ
	const tb: Rect = { x: 528, y: 14, w: 448, h: 54 };
	fillShape(ctx, tb, 27, look.panel);
	if (textMode > 0) {
		ctx.save(); ctx.globalAlpha *= textMode;
		fillShape(ctx, { x: 533, y: 19, w: 112, h: 44 }, 22, look.accent);
		for (const [name, ic, x, w] of TEXT_TABS) {
			const on = name === 'Hatask';
			const cw = measure(ctx, name, { size: 15, font: 'brand' }) + 24;
			const x0 = x + (w - cw) / 2;
			icon(k, ic, x0 + 9, 41, 17, on ? look.onAccent : look.sub);
			label(k, name, x0 + 24, 42, { size: 15, font: 'brand', color: on ? look.onAccent : look.text });
		}
		hoverRing(k, { x: 847, y: 19, w: 120, h: 44 }, near(s.cursorPath, 1), 22);
		ctx.restore();
	}
	const iconMode = 1 - textMode;
	if (iconMode > 0) {
		const dady = clamp01(a - 1);
		ctx.save(); ctx.globalAlpha *= iconMode;
		// 左の2つ：ほかのアプリ。区切りのあとに今のアプリと、その中のタブ
		const others: FilmIcon[][] = [['flag', 'notes'], ['flag', 'speakerphone']];
		for (const [i, set] of [[0, others[0]], [1, others[1]]] as const) {
			const w = i === 0 ? 1 - dady : dady;
			if (w <= 0) continue;
			ctx.save(); ctx.globalAlpha *= w;
			icon(k, set[0], 557, 42, 18, look.sub); icon(k, set[1], 604, 42, 18, look.sub);
			fillShape(ctx, { x: 627, y: 30, w: 1.5, h: 24 }, 1, look.alpha('muted', 0.4));
			icon(k, i === 0 ? 'speakerphone' : 'notes', 652, 42, 18, look.text);
			fillShape(ctx, { x: 683, y: 20, w: 99, h: 44 }, 22, look.accent);
			icon(k, 'home', 708, 42, 16, look.onAccent);
			label(k, filmPcCopy.home, 722, 42, { size: 13, color: look.onAccent });
			(i === 0 ? FEED_TABS : DADY_TABS).forEach((ic, j) => icon(k, ic, 806 + j * 46, 42, 18, look.sub));
			ctx.restore();
		}
		hoverRing(k, { x: 586, y: 24, w: 36, h: 36 }, near(s.cursorPath, 2), 18);
		ctx.restore();
	}
	// 右
	ctx.beginPath(); ctx.arc(1231, 40, 22, 0, Math.PI * 2); ctx.fillStyle = look.accent; ctx.fill();
	icon(k, 'plus', 1231, 40, 22, look.onAccent);
	hoverRing(k, { x: 1209, y: 18, w: 44, h: 44 }, near(s.cursorPath, 3), 22);
	icon(k, 'search', 1292, 40, 20, look.text);
	icon(k, 'bell', 1340, 40, 20, look.text);
	badge(k, 1351, 30, '1');
	icon(k, 'settings', 1388, 40, 20, look.text);
}

// ─────────────────────────── Hatask

function calendarCard(k: Kit, r: Rect): void {
	const { ctx, look } = k;
	card(k, r);
	const now = new Date();
	label(k, MONTHS[now.getMonth()], r.x + 17, r.y + 28, { size: 16, font: 'brand' });
	icon(k, 'chevronLeft', r.x + r.w - 54, r.y + 28, 14, look.sub);
	icon(k, 'chevronRight', r.x + r.w - 26, r.y + 28, 14, look.sub);
	const cw = (r.w - 24) / 7;
	for (let d = 0; d < 7; d++) label(k, WEEK_EN[(d + 1) % 7], r.x + 12 + cw * (d + 0.5), r.y + 58, { size: 10, font: 'brand', color: look.muted, align: 'center' });
	const first = new Date(now.getFullYear(), now.getMonth(), 1);
	const offset = (first.getDay() + 6) % 7;
	for (let i = 0; i < 42; i++) {
		const date = new Date(now.getFullYear(), now.getMonth(), 1 - offset + i);
		const x = r.x + 12 + cw * (i % 7 + 0.5), y = r.y + 86 + Math.floor(i / 7) * 31;
		const inMonth = date.getMonth() === now.getMonth();
		const today = inMonth && date.getDate() === now.getDate();
		if (today) { ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fillStyle = look.accent; ctx.fill(); }
		label(k, String(date.getDate()), x, y + 0.5, { size: 11.5, font: 'brand', color: today ? look.onAccent : inMonth ? look.text : look.alpha('muted', 0.55), align: 'center' });
	}
}

function dateCard(k: Kit, r: Rect, s: FilmState): void {
	const { ctx, look } = k;
	ctx.save();
	roundRect(ctx, r, 22); ctx.clip();
	const sky = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
	sky.addColorStop(0, '#9CC8F5'); sky.addColorStop(0.6, '#CFE9A8'); sky.addColorStop(1, '#7DBB54');
	ctx.fillStyle = sky; ctx.fillRect(r.x, r.y, r.w, r.h);
	for (const [y, c] of [[0.62, 'rgba(96,170,80,0.7)'], [0.74, 'rgba(70,140,70,0.75)']] as const) {
		ctx.beginPath(); ctx.moveTo(r.x, r.y + r.h);
		for (let i = 0; i <= 8; i++) ctx.lineTo(r.x + r.w * i / 8, r.y + r.h * y + Math.sin(i * 1.3 + y * 9) * 8);
		ctx.lineTo(r.x + r.w, r.y + r.h); ctx.closePath(); ctx.fillStyle = c; ctx.fill();
	}
	const shade = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
	shade.addColorStop(0, 'rgba(10,20,40,0.35)'); shade.addColorStop(0.5, 'rgba(10,20,40,0)'); shade.addColorStop(1, 'rgba(10,20,40,0.3)');
	ctx.fillStyle = shade; ctx.fillRect(r.x, r.y, r.w, r.h);
	ctx.restore();
	const now = new Date();
	const md = `${now.getMonth() + 1}.${now.getDate()}`;
	label(k, md, r.x + 17, r.y + 33, { size: 30, font: 'brand', color: '#fff' });
	label(k, ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][now.getDay()], r.x + 23 + measure(ctx, md, { size: 30, font: 'brand' }), r.y + 39, { size: 11, font: 'brand', color: '#fff' });
	label(k, `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, r.x + 18, r.y + 62, { size: 12, font: 'brand', color: '#fff' });
	avatar(ctx, r.x + r.w - 26, r.y + 26, 15, 0, filmPcCopy.avatarInitial);
	const n: Rect = { x: r.x + 10, y: r.y + 104, w: r.w - 20, h: 50 };
	fillShape(ctx, n, 12, look.alpha('panel2', 0.92));
	label(k, 'Next Task', n.x + 12, n.y + 15, { size: 10, font: 'brand' });
	label(k, filmPcCopy.nextEvent, n.x + 12, n.y + 34, { size: 11, color: look.sub });
	const dog = (s.camX / 6) * 3;
	icon(k, 'dog', n.x + 120 + dog, n.y + 33, 15, look.sub);
	ctx.beginPath(); ctx.arc(n.x + n.w - 22, n.y + 25, 14, 0, Math.PI * 2); ctx.fillStyle = look.alpha('accent', 0.2); ctx.fill();
	icon(k, 'plus', n.x + n.w - 22, n.y + 25, 14, look.accent);
}

function quickApps(k: Kit, r: Rect): void {
	card(k, r);
	const items: [string, FilmIcon][] = [[filmPcCopy.calendar, 'calendar'], ['ToDo', 'squareCheck'], [filmPcCopy.meals, 'bowl'], [filmPcCopy.mood, 'mood'], [filmPcCopy.flowers, 'flower']];
	const cw = (r.w - 16) / 5;
	items.forEach(([name, ic], i) => {
		const x = r.x + 8 + cw * (i + 0.5);
		fillShape(k.ctx, { x: x - 17, y: r.y + 14, w: 34, h: 34 }, 10, k.look.accentSoft);
		icon(k, ic, x, r.y + 31, 19, k.look.accent);
		label(k, name, x, r.y + 64, { size: 9.5, color: k.look.sub, align: 'center' });
	});
}

function weekCard(k: Kit, r: Rect): void {
	card(k, r);
	heading(k, r, 'This Week');
	const cells: [string, string, string][] = [['3', filmPcCopy.unitItems, filmPcCopy.events], ['2 / 4', '', 'ToDo'], ['5', filmPcCopy.unitDays, filmPcCopy.mood], ['2', filmPcCopy.unitTimes, filmPcCopy.meals]];
	cells.forEach(([n, unit, name], i) => {
		const c: Rect = { x: r.x + 12 + (i % 2) * 118, y: r.y + 48 + Math.floor(i / 2) * 42, w: 112, h: 36 };
		inner(k, c, 10);
		label(k, n, c.x + 12, c.y + 18, { size: 16, font: 'brand' });
		const nw = measure(k.ctx, n, { size: 16, font: 'brand' });
		label(k, unit, c.x + 15 + nw, c.y + 20, { size: 9, color: k.look.sub });
		label(k, name, c.x + c.w - 10, c.y + 19, { size: 9, color: k.look.muted, align: 'right' });
	});
}

function frequentCard(k: Kit, r: Rect): void {
	card(k, r);
	heading(k, r, 'Frequent', { all: true });
	const ics: FilmIcon[] = ['flag', 'notes', 'speakerphone', 'calendar', 'squareCheck'];
	ics.forEach((ic, i) => {
		const x = r.x + 18 + i * 46;
		fillShape(k.ctx, { x, y: r.y + 48, w: 36, h: 36 }, 10, k.look.accentSoft);
		icon(k, ic, x + 18, r.y + 66, 19, k.look.accent);
	});
}

function planCard(k: Kit, r: Rect): void {
	card(k, r);
	heading(k, r, 'Today\'s Plan', { count: 2, plus: true });
	for (let i = 0; i < 2; i++) {
		const y = r.y + 58 + i * 26;
		label(k, `${String(10 + i).padStart(2, '0')}:00`, r.x + 16, y, { size: 10, font: 'brand', color: k.look.muted });
		fillShape(k.ctx, { x: r.x + 58, y, w: r.w - 74, h: 1 }, 0, k.look.alpha('muted', 0.25));
	}
	fillShape(k.ctx, { x: r.x + 62, y: r.y + 62, w: r.w - 80, h: 30 }, 8, k.look.accent2Soft);
	fillShape(k.ctx, { x: r.x + 62, y: r.y + 62, w: 4, h: 30 }, 2, k.look.accent2);
	label(k, filmPcCopy.designChat, r.x + 74, r.y + 77, { size: 11 });
}

function focusCard(k: Kit, r: Rect, s: FilmState): void {
	const { ctx, look } = k;
	card(k, r);
	const cx = r.x + 46, cy = r.y + 51;
	ctx.beginPath(); ctx.arc(cx, cy, 34, 0, Math.PI * 2); ctx.lineWidth = 4; ctx.strokeStyle = look.alpha('muted', 0.3); ctx.stroke();
	ctx.beginPath(); ctx.arc(cx, cy, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * s.focus); ctx.strokeStyle = look.accent; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt';
	const secs = Math.round(1500 * (1 - s.focus));
	label(k, `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`, cx, cy + 1, { size: 16, font: 'brand', align: 'center' });
	label(k, 'Focus', r.x + 130, r.y + 24, { size: 15, font: 'brand', align: 'center' });
	icon(k, 'settings', r.x + r.w - 22, r.y + 24, 15, look.sub);
	fillShape(ctx, { x: r.x + 92, y: r.y + 41, w: 80, h: 26 }, 13, look.panel2);
	fillShape(ctx, { x: r.x + 94, y: r.y + 43, w: 38, h: 22 }, 11, look.alpha('accent', 0.22));
	label(k, filmPcCopy.focus, r.x + 113, r.y + 54, { size: 10, align: 'center' });
	label(k, filmPcCopy.break, r.x + 152, r.y + 54, { size: 10, color: look.muted, align: 'center' });
	pill(k, { x: r.x + 107, y: r.y + 107, w: 133, h: 40 }, 'Start', { size: 14 });
}

function onlineCard(k: Kit, r: Rect): void {
	card(k, r);
	k.ctx.beginPath(); k.ctx.arc(r.x + 34, r.y + 33, 17, 0, Math.PI * 2); k.ctx.fillStyle = k.look.panel2; k.ctx.fill();
	icon(k, 'users', r.x + 34, r.y + 33, 17, k.look.sub);
	k.ctx.beginPath(); k.ctx.arc(r.x + 46, r.y + 45, 4, 0, Math.PI * 2); k.ctx.fillStyle = k.look.accent2; k.ctx.fill();
	label(k, '12', r.x + 62, r.y + 26, { size: 18, font: 'brand' });
	label(k, filmPcCopy.online, r.x + 62, r.y + 47, { size: 11, color: k.look.sub });
}

const RSS = [filmPcCopy.news1, filmPcCopy.news2, filmPcCopy.news3, filmPcCopy.news4, filmPcCopy.news5, filmPcCopy.news6, filmPcCopy.news7, filmPcCopy.news8, filmPcCopy.news9, filmPcCopy.news10, filmPcCopy.news11, filmPcCopy.news12];

function rssCard(k: Kit, r: Rect): void {
	card(k, r);
	icon(k, 'rss', r.x + 24, r.y + 24, 15, k.look.sub);
	label(k, 'RSS', r.x + 40, r.y + 24, { size: 14, font: 'brand' });
	icon(k, 'settings', r.x + r.w - 22, r.y + 24, 15, k.look.sub);
	RSS.forEach((t, i) => label(k, t, r.x + 16, r.y + 60 + i * 30.5, { size: 11.5, maxWidth: r.w - 30 }));
}

const TODOS = [filmPcCopy.todo1, filmPcCopy.todo2, filmPcCopy.todo3, filmPcCopy.todo4];

function todoCard(k: Kit, r: Rect, s: FilmState): void {
	const { ctx, look } = k;
	card(k, r);
	heading(k, r, 'Hatask ToDo', { count: s.todoDone >= 0.5 ? 3 : 4, all: true });
	fillShape(ctx, { x: r.x + 17, y: r.y + 45, w: 169, h: 42 }, 12, look.inner);
	label(k, filmPcCopy.addTodo, r.x + 31, r.y + 66, { size: 12, color: look.muted });
	fillShape(ctx, { x: r.x + 194, y: r.y + 45, w: 42, h: 42 }, 12, look.accent);
	icon(k, 'plus', r.x + 215, r.y + 66, 20, look.onAccent);
	let x = r.x + 17;
	x += chip(k, x, r.y + 112, filmPcCopyX.allCount({ p: s.todoDone >= 0.5 ? 3 : 4 }), { fill: 'transparent', ink: look.text, size: 11 }) + 6;
	roundRect(ctx, { x: r.x + 17, y: r.y + 102, w: x - r.x - 23, h: 20 }, 10); ctx.lineWidth = 1.5; ctx.strokeStyle = look.text; ctx.stroke();
	chip(k, x, r.y + 112, filmPcCopy.life, { fill: look.panel2, ink: look.sub, size: 11 });
	TODOS.forEach((t, i) => {
		const y = r.y + 156 + i * 52;
		const done = i === 0 ? s.todoDone : 0;
		inner(k, { x: r.x + 12, y: y - 22, w: r.w - 24, h: 44 }, 12);
		ctx.beginPath(); ctx.arc(r.x + 34, y, 9, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = look.muted; ctx.stroke();
		if (done > 0) {
			ctx.save(); ctx.globalAlpha *= done;
			ctx.beginPath(); ctx.arc(r.x + 34, y, 9.5 * (0.6 + 0.4 * done), 0, Math.PI * 2); ctx.fillStyle = look.accent; ctx.fill();
			icon(k, 'check', r.x + 34, y, 12, look.onAccent);
			ctx.restore();
		}
		ctx.save(); ctx.globalAlpha *= 1 - 0.5 * done;
		label(k, t, r.x + 52, y, { size: 12, maxWidth: r.w - 80 });
		if (done > 0) fillShape(ctx, { x: r.x + 52, y: y - 0.75, w: measure(ctx, t, { size: 12 }) * done, h: 1.5 }, 1, look.sub);
		ctx.restore();
	});
	const c = clamp01((s.todoDone - 0.5) * 2);
	if (c > 0) {
		ctx.save(); ctx.globalAlpha *= c;
		const w = chip(k, r.x + 17, r.y + r.h - 28, filmPcCopy.oneCompleted, { fill: look.accent2Soft, ink: look.text, size: 11 });
		label(k, filmPcCopy.restore, r.x + 25 + w, r.y + r.h - 28, { size: 11, color: look.accent });
		ctx.restore();
	}
}

function feedMini(k: Kit, r: Rect): void {
	card(k, r);
	heading(k, r, 'HataFeed', { count: 2, all: true, plus: true });
	[['#8', filmPcCopy.statusOpen, filmPcCopy.request, filmPcCopy.issue1, 0.3], ['#7', filmPcCopy.statusResolved, filmPcCopy.question, filmPcCopy.issue2, 1]].forEach(([n, st, kind, title, p], i) => {
		const y = r.y + 62 + i * 66;
		label(k, n as string, r.x + 16, y, { size: 10, font: 'brand', color: k.look.muted });
		const w = chip(k, r.x + 36, y, st as string, { size: 10 });
		label(k, kind as string, r.x + 44 + w, y, { size: 10, color: k.look.sub });
		label(k, title as string, r.x + 16, y + 21, { size: 11.5, maxWidth: r.w - 30 });
		for (let j = 0; j < 4; j++) fillShape(k.ctx, { x: r.x + 16 + j * 56, y: y + 36, w: 50, h: 4 }, 2, j < (p as number) * 4 ? k.look.accent : k.look.alpha('muted', 0.25));
	});
}

function supportCard(k: Kit, r: Rect): void {
	card(k, r);
	heading(k, r, 'Server Support');
	icon(k, 'discord', r.x + 26, r.y + 66, 20, k.look.sub);
	icon(k, 'handHeart', r.x + 62, r.y + 66, 20, k.look.sub);
	pill(k, { x: r.x + r.w - 96, y: r.y + 52, w: 80, h: 28 }, filmPcCopy.perks, { outline: true, size: 11 });
}

function loginDaysCard(k: Kit, r: Rect): void {
	card(k, r);
	k.ctx.beginPath(); k.ctx.arc(r.x + 32, r.y + 34, 17, 0, Math.PI * 2); k.ctx.fillStyle = k.look.accentSoft; k.ctx.fill();
	icon(k, 'trophy', r.x + 32, r.y + 34, 17, k.look.accent);
	label(k, '128', r.x + 60, r.y + 24, { size: 20, font: 'brand' });
	label(k, filmPcCopy.loginStreak, r.x + 60, r.y + 46, { size: 10.5, color: k.look.sub, maxWidth: r.w - 76 });
	bar(k, r.x + 60, r.y + 62, r.w - 80, 5, 0.62);
}

function feelingCard(k: Kit, r: Rect): void {
	const { ctx, look } = k;
	card(k, r);
	heading(k, r, 'Now Feeling');
	icon(k, 'chevronRight', r.x + r.w - 22, r.y + 24, 15, look.sub);
	for (let i = 0; i < 5; i++) {
		const x = r.x + 24 + i * 50, y = r.y + 64;
		inner(k, { x: x - 18, y: y - 18, w: 36, h: 36 }, 10);
		icon(k, 'mood', x + 1, y, 20, i === 3 ? look.accent : look.sub);
	}
	fillShape(ctx, { x: r.x + 12, y: r.y + 98, w: r.w - 24, h: 34 }, 10, look.inner);
	label(k, filmPcCopy.moodNote, r.x + 24, r.y + 115, { size: 11, color: look.muted });
	[i18n.ts._hata._film._pc.weekSat, i18n.ts._hata._film._pc.weekSun, i18n.ts._hata._film._pc.weekMon, i18n.ts._hata._film._pc.weekTue, i18n.ts._hata._film._pc.weekWed, i18n.ts._hata._film._pc.weekThu, i18n.ts._hata._film._pc.today].forEach((d, i) => {
		const x = r.x + 26 + i * 33;
		const h = [10, 18, 8, 14, 20, 12, 16][i];
		fillShape(ctx, { x: x - 11, y: r.y + 182 - h, w: 22, h }, 4, i === 6 ? look.accent2 : look.alpha('accent', 0.35));
		label(k, d, x, r.y + 198, { size: 9, color: look.muted, align: 'center' });
	});
}

function flowerArt(k: Kit, cx: number, cy: number, r: number, sway: number): void {
	const { ctx } = k;
	ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = k.look.panel2; ctx.fill();
	ctx.lineWidth = 2; ctx.strokeStyle = k.look.alpha('accent', 0.4); ctx.stroke();
	ctx.beginPath(); ctx.moveTo(cx, cy + r * 0.7); ctx.quadraticCurveTo(cx - 4, cy, cx + sway * 3, cy - r * 0.35);
	ctx.lineWidth = 2.5; ctx.strokeStyle = '#5FAF6E'; ctx.stroke();
	for (const dir of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + dir * 9, cy + r * 0.2, 9, 4, dir * 0.6, 0, Math.PI * 2); ctx.fillStyle = '#8FD19E'; ctx.fill(); }
	for (let i = 0; i < 5; i++) {
		const a = i / 5 * Math.PI * 2;
		ctx.beginPath(); ctx.ellipse(cx + sway * 3 + Math.cos(a) * 8, cy - r * 0.35 + Math.sin(a) * 8, 7, 4.5, a, 0, Math.PI * 2);
		ctx.fillStyle = '#7C8CF0'; ctx.fill();
	}
}

function flowersCard(k: Kit, r: Rect, s: FilmState): void {
	card(k, r);
	flowerArt(k, r.x + 60, r.y + 70, 38, s.camX / 6);
	label(k, 'Flowers', r.x + 112, r.y + 28, { size: 14, font: 'brand' });
	label(k, '62%', r.x + r.w - 16, r.y + 28, { size: 11, font: 'brand', color: k.look.accent, align: 'right' });
	label(k, filmPcCopy.flowerName, r.x + 112, r.y + 54, { size: 13 });
	pill(k, { x: r.x + 112, y: r.y + 86, w: 120, h: 32 }, 'Water', { outline: true, lead: 'droplet', size: 12 });
}

function quakeCard(k: Kit, r: Rect): void {
	card(k, r, 16);
	fillShape(k.ctx, { x: r.x + 12, y: r.y + 14, w: 26, h: 26 }, 7, k.look.panel2);
	label(k, '0', r.x + 25, r.y + 27, { size: 12, font: 'brand', align: 'center' });
	label(k, '地震・津波 ・ 09:12', r.x + 48, r.y + 19, { size: 9.5, color: k.look.muted });
	label(k, '大きな揺れはありません', r.x + 48, r.y + 37, { size: 11.5 });
	icon(k, 'chevronRight', r.x + r.w - 20, r.y + 27, 14, k.look.muted);
}

function mealCard(k: Kit, r: Rect): void {
	card(k, r);
	heading(k, r, 'Meal', { count: 1, plus: true });
	label(k, '/ 3', r.x + r.w - 48, r.y + 24, { size: 12, font: 'brand', color: k.look.muted, align: 'right' });
	inner(k, { x: r.x + 12, y: r.y + 48, w: r.w - 24, h: 40 }, 12);
	icon(k, 'bowl', r.x + 32, r.y + 68, 18, k.look.accent);
	label(k, filmPcCopy.mealLog, r.x + 50, r.y + 68, { size: 11.5 });
	label(k, filmPcCopy.twoMore, r.x + r.w / 2, r.y + 116, { size: 11, color: k.look.muted, align: 'center' });
}

function dadyMini(k: Kit, r: Rect): void {
	card(k, r);
	heading(k, r, 'Hatady', { plus: true });
	fillShape(k.ctx, { x: r.x + 16, y: r.y + 50, w: 34, h: 46 }, 6, themeGradient(k.ctx, r.x + 16, r.x + 50, 0, [[0, rgbCss(CONCERTO[3])], [1, k.look.accent]]));
	label(k, filmPcCopy.bookTitle, r.x + 62, r.y + 64, { size: 12 });
	label(k, 'P.168', r.x + 62, r.y + 84, { size: 10, font: 'brand', color: k.look.muted });
}

const NOTICES: [string, string, string][] = [[filmPcCopy.hataskFlowers, filmPcCopy.flowerBloomed, filmPcCopy.ago2h], ['Hatask', filmPcCopy.rsvp, filmPcCopy.ago5h], ['HataFeed', filmPcCopy.issueLiked, filmPcCopy.ago1d]];

function noticeCard(k: Kit, r: Rect): void {
	card(k, r);
	heading(k, r, 'Notifications', { count: 1, all: true });
	NOTICES.forEach(([t, b, time], i) => {
		const y = r.y + 64 + i * 48;
		k.ctx.beginPath(); k.ctx.arc(r.x + 30, y, 14, 0, Math.PI * 2); k.ctx.fillStyle = k.look.panel2; k.ctx.fill();
		label(k, 'H', r.x + 30, y + 0.5, { size: 12, font: 'brand', align: 'center' });
		label(k, t, r.x + 52, y - 8, { size: 11, maxWidth: r.w - 110 });
		label(k, b, r.x + 52, y + 9, { size: 9.5, color: k.look.sub, maxWidth: r.w - 110 });
		label(k, time, r.x + r.w - 14, y - 8, { size: 9.5, color: k.look.muted, align: 'right' });
		if (i < 2) fillShape(k.ctx, { x: r.x + 14, y: y + 23, w: r.w - 28, h: 1 }, 0, k.look.alpha('muted', 0.2));
	});
}

const TL: [string, string, number, string][] = [['なぎさ', 'nagisa', 4, filmPcCopy.post1], ['みなと', 'minato', 2, filmPcCopy.post2], ['こまち', 'komachi', 3, filmPcCopy.post3], ['ゆずき', 'yuzuki', 5, filmPcCopy.post4]];

function timelineCard(k: Kit, r: Rect): void {
	const { ctx, look } = k;
	card(k, r);
	avatar(ctx, r.x + 26, r.y + 26, 13, 0, filmPcCopy.avatarInitial);
	fillShape(ctx, { x: r.x + 50, y: r.y + 12, w: 52, h: 28 }, 14, look.panel2);
	icon(k, 'home', r.x + 66, r.y + 26, 14, look.text); icon(k, 'chevronDown', r.x + 86, r.y + 26, 11, look.sub);
	icon(k, 'refresh', r.x + r.w - 62, r.y + 26, 15, look.sub);
	k.ctx.beginPath(); k.ctx.arc(r.x + r.w - 26, r.y + 26, 13, 0, Math.PI * 2); k.ctx.fillStyle = look.panel2; k.ctx.fill();
	icon(k, 'plus', r.x + r.w - 26, r.y + 26, 15, look.sub);
	TL.forEach(([name, handle, seed, body], i) => {
		const y = r.y + 60 + i * 118;
		avatar(ctx, r.x + 28, y + 14, 14, seed, name[0]);
		label(k, name, r.x + 50, y + 8, { size: 11.5 });
		label(k, `@${handle}`, r.x + 54 + measure(ctx, name, { size: 11.5 }), y + 8, { size: 9.5, color: look.muted });
		label(k, filmPcCopyX.agoHours({ p: 1 + i * 2 }), r.x + r.w - 14, y + 8, { size: 9.5, color: look.muted, align: 'right' });
		label(k, body, r.x + 50, y + 34, { size: 11.5, maxWidth: r.w - 64 });
		chip(k, r.x + 50, y + 62, `${2 + i}`, { fill: look.panel2, ink: look.sub, lead: 'heart', size: 10 });
		(['reply', 'repeat', 'quote', 'dots'] as FilmIcon[]).forEach((ic, j) => icon(k, ic, r.x + 58 + j * 44, y + 90, 14, look.muted));
		if (i < 3) fillShape(ctx, { x: r.x + 12, y: y + 108, w: r.w - 24, h: 1 }, 0, look.alpha('muted', 0.18));
	});
	label(k, 'Open Timeline', r.x + r.w / 2, r.y + r.h - 22, { size: 12, font: 'brand', color: look.sub, align: 'center' });
}

export function drawPcHatask(k: Kit, s: FilmState): void {
	const C = [93, 360, 626, 893, 1159], W = 253;
	const cards: [number, () => void][] = [
		[0, () => dateCard(k, { x: C[0], y: 90, w: W, h: 166 }, s)],
		[0, () => planCard(k, { x: C[1], y: 90, w: W, h: 113 })],
		[0, () => todoCard(k, { x: C[2], y: 90, w: W, h: 478 }, s)],
		[0, () => loginDaysCard(k, { x: C[3], y: 90, w: W, h: 84 })],
		[0, () => noticeCard(k, { x: C[4], y: 90, w: W, h: 212 })],
		[1, () => quickApps(k, { x: C[0], y: 264, w: W, h: 83 })],
		[1, () => focusCard(k, { x: C[1], y: 211, w: W, h: 158 }, s)],
		[1, () => feelingCard(k, { x: C[3], y: 182, w: W, h: 216 })],
		[1, () => timelineCard(k, { x: C[4], y: 310, w: W, h: 574 })],
		[2, () => calendarCard(k, { x: C[0], y: 355, w: W, h: 275 })],
		[2, () => onlineCard(k, { x: C[1], y: 377, w: W, h: 66 })],
		[2, () => flowersCard(k, { x: C[3], y: 406, w: W, h: 139 }, s)],
		[3, () => rssCard(k, { x: C[1], y: 455, w: W, h: 429 })],
		[3, () => quakeCard(k, { x: C[3], y: 553, w: W, h: 55 })],
		[3, () => feedMini(k, { x: C[2], y: 576, w: W, h: 202 })],
		[4, () => mealCard(k, { x: C[3], y: 616, w: W, h: 149 })],
		[4, () => weekCard(k, { x: C[0], y: 638, w: W, h: 140 })],
		[5, () => dadyMini(k, { x: C[3], y: 772, w: W, h: 112 })],
		[5, () => supportCard(k, { x: C[2], y: 786, w: W, h: 98 })],
		[5, () => frequentCard(k, { x: C[0], y: 786, w: W, h: 98 })],
	];
	cards.forEach(([row, draw]) => rise(k, stagger(s.hataskIn, row, 0.07), draw));
}

// ─────────────────────────── HataFeed

function tile(k: Kit, r: Rect, en: string, ja: string, art: FilmIcon): void {
	card(k, r, 18, k.look.panel2);
	k.ctx.save(); k.ctx.globalAlpha *= 0.12; icon(k, art, r.x + r.w - 40, r.y + r.h - 34, 64, k.look.text); k.ctx.restore();
	label(k, en, r.x + 14, r.y + 24, { size: 9, color: k.look.muted, spacing: 0.8 });
	label(k, ja, r.x + 14, r.y + 56, { size: 13, maxWidth: r.w - 24 });
}

const FEED_ISSUES: [string, string, string, number, number][] = [[filmPcCopy.statusOpen, filmPcCopy.issue1Full, filmPcCopy.issueMeta42, 3, 8], [filmPcCopy.statusInProgress, filmPcCopy.issue41, filmPcCopy.issueMeta41, 2, 5], [filmPcCopy.statusResolved, filmPcCopy.issue2, filmPcCopy.issueMeta38, 1, 4], [filmPcCopy.statusOpen, filmPcCopy.issue37, filmPcCopy.issueMeta37, 0, 3]];
const FEED_ACTIVITY: [FilmIcon, string, string, string][] = [['eye', filmPcCopy.emojiHeld, filmPcCopy.emojiRequest, filmPcCopy.ago2h], ['circleCheck', filmPcCopy.assigned, filmPcCopy.issue1Full, filmPcCopy.ago3d], ['message', filmPcCopy.newIssues, filmPcCopy.bookshelfFilters, filmPcCopy.ago4d], ['mood', filmPcCopy.emojiRequests, filmPcCopy.emoji, filmPcCopy.ago4d], ['circleCheck', filmPcCopy.emojiAdded1, filmPcCopy.emojiRequest, filmPcCopy.ago5d], ['message', filmPcCopy.commented, filmPcCopy.bookshelfFilters, filmPcCopy.ago1w], ['circleCheck', filmPcCopy.emojiAdded2, filmPcCopy.emojiRequest, filmPcCopy.ago2w]];

export function drawPcFeed(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	const a = (i: number) => stagger(s.feedIn, i, 0.08);
	rise(k, a(0), () => {
		const r = { x: 93, y: 100, w: 955, h: 154 };
		card(k, r, 22);
		heading(k, r, filmPcCopy.needsAction, { count: 2, lead: 'listDetails' });
		const items: [Rect, string, string, string, FilmIcon][] = [[{ x: 112, y: 161, w: 454, h: 76 }, filmPcCopy.emojiHeld, filmPcCopy.noReason, filmPcCopy.check, 'eye'], [{ x: 576, y: 161, w: 454, h: 76 }, filmPcCopy.emojiReviewCount, filmPcCopy.newEmoji, filmPcCopy.review, 'shield']];
		items.forEach(([it, t, b, btn, ic], i) => {
			fillShape(ctx, it, 16, look.accentSoft);
			roundRect(ctx, it, 16); ctx.lineWidth = 1; ctx.strokeStyle = look.alpha('accent', 0.35); ctx.stroke();
			fillShape(ctx, { x: it.x + 14, y: it.y + 18, w: 40, h: 40 }, 12, look.panel);
			icon(k, i === 0 ? 'mood' : 'shield', it.x + 34, it.y + 38, 20, i === 0 ? rgbCss(CONCERTO[1]) : look.sub);
			label(k, t, it.x + 66, it.y + 30, { size: 13 });
			label(k, b, it.x + 66, it.y + 52, { size: 10.5, color: look.sub });
			const pulse = i === 1 ? s.feedTerms : 0;
			pill(k, { x: it.x + it.w - 86, y: it.y + 22, w: 72, h: 32 }, btn, { lead: ic, size: 11.5 });
			hoverRing(k, { x: it.x + it.w - 86, y: it.y + 22, w: 72, h: 32 }, pulse * (1 - clamp01((s.feedTerms - 0.6) * 2.5)), 16);
		});
	});
	rise(k, a(1), () => {
		const r = { x: 93, y: 268, w: 406, h: 377 };
		card(k, r, 22);
		heading(k, r, filmPcCopy.actions, { lead: 'sparkles' });
		const tiles: [string, string, FilmIcon][] = [['NEW ISSUE', filmPcCopy.createIssue, 'message'], ['ISSUES', filmPcCopy.viewIssues, 'list'], ['ADD EMOJI', filmPcCopy.addEmoji, 'mood'], ['CUSTOM EMOJI', filmPcCopy.emojiPortal, 'category'], ['ROADMAP', filmPcCopy.roadmap, 'map'], ['BETA', filmPcCopy.beta, 'flask']];
		tiles.forEach(([en, ja, art], i) => tile(k, { x: i % 2 ? 301 : 112, y: 327 + Math.floor(i / 2) * 104, w: 179, h: 94 }, en, ja, art));
	});
	rise(k, a(2), () => {
		const r = { x: 93, y: 659, w: 406, h: 241 };
		card(k, r, 22);
		heading(k, r, filmPcCopy.trail, { lead: 'chart' });
		const rows: [string, FilmIcon, [string, string][], number][] = [[filmPcCopy.emoji, 'mood', [[filmPcCopy.requested, '6'], [filmPcCopy.approved, '4'], [filmPcCopy.rejected, '0']], 0.66], [filmPcCopy.issues, 'message', [[filmPcCopy.created, '3'], [filmPcCopy.statusResolved, '1'], [filmPcCopy.unresolved, '2']], 0.33]];
		rows.forEach(([name, ic, cells, p], i) => {
			const it = { x: 112, y: 718 + i * 87, w: 368, h: 80 };
			inner(k, it, 16);
			icon(k, ic, it.x + 18, it.y + 28, 15, look.sub);
			label(k, name, it.x + 32, it.y + 28, { size: 11.5 });
			cells.forEach(([lab, n], j) => {
				const x = it.x + 110 + j * 84;
				label(k, n, x, it.y + 24, { size: 17, font: 'brand', color: j === 1 ? look.accent : look.text });
				label(k, filmPcCopy.unitItems, x + 4 + measure(ctx, n, { size: 17, font: 'brand' }), it.y + 27, { size: 9, color: look.sub });
				label(k, lab, x, it.y + 44, { size: 9, color: look.muted });
			});
			bar(k, it.x + 16, it.y + 62, it.w - 32, 4, p);
		});
	});
	rise(k, a(3), () => {
		const r = { x: 513, y: 268, w: 535, h: 632 };
		card(k, r, 22);
		heading(k, r, filmPcCopy.issues, { count: 4, lead: 'message' });
		pill(k, { x: r.x + r.w - 88, y: r.y + 12, w: 72, h: 28 }, filmPcCopy.all, { outline: true, size: 11 });
		FEED_ISSUES.forEach(([st, title, meta, comments, likes], i) => {
			const y = r.y + 82 + i * 64;
			const voted = i === 0 ? s.feedVote : 0;
			fillShape(ctx, { x: r.x + 14, y: y - 22, w: r.w - 28, h: 54 }, 12, i === 0 ? look.alpha('accent', 0.08 + 0.08 * voted) : 'transparent');
			const w = chip(k, r.x + 26, y - 4, st, { size: 10, lead: 'circleCheck' });
			label(k, title, r.x + 34 + w, y - 4, { size: 12.5, maxWidth: 300 });
			label(k, meta, r.x + 34 + w, y + 15, { size: 9.5, color: look.muted });
			icon(k, 'message', r.x + r.w - 92, y + 4, 13, look.sub);
			label(k, String(comments), r.x + r.w - 80, y + 4, { size: 11, font: 'brand' });
			const pop = 1 + 0.35 * Math.sin(Math.PI * clamp01(voted));
			ctx.save(); ctx.translate(r.x + r.w - 52, y + 4); ctx.scale(pop, pop);
			icon(k, 'heart', 0, 0, 13, voted > 0.5 ? rgbCss(CONCERTO[0]) : look.sub);
			ctx.restore();
			label(k, String(likes + (voted >= 0.5 ? 1 : 0)), r.x + r.w - 40, y + 4, { size: 11, font: 'brand' });
		});
	});
	rise(k, a(4), () => {
		const r = { x: 1072, y: 100, w: 340, h: 800 };
		card(k, r, 22);
		heading(k, r, filmPcCopy.activity, { count: 1, lead: 'activity' });
		icon(k, 'checks', r.x + r.w - 54, r.y + 24, 15, look.sub); icon(k, 'chevronRight', r.x + r.w - 24, r.y + 24, 14, look.sub);
		FEED_ACTIVITY.forEach(([ic, t, sub, time], i) => {
			const y = r.y + 76 + i * 72;
			k.ctx.beginPath(); k.ctx.arc(r.x + 30, y, 13, 0, Math.PI * 2); k.ctx.fillStyle = look.panel2; k.ctx.fill();
			icon(k, ic, r.x + 30, y, 13, look.sub);
			label(k, t, r.x + 54, y - 7, { size: 11.5, maxWidth: r.w - 120 });
			label(k, sub, r.x + 54, y + 12, { size: 9.5, color: look.muted, maxWidth: r.w - 120 });
			label(k, time, r.x + r.w - 16, y - 7, { size: 9.5, color: look.muted, align: 'right' });
			if (i < FEED_ACTIVITY.length - 1) fillShape(ctx, { x: r.x + 16, y: y + 32, w: r.w - 32, h: 1 }, 0, look.alpha('muted', 0.18));
		});
	});
}

// ─────────────────────────── Hatady

const DONE: [string, string, string, number, number][] = [[filmPcCopy.study, filmPcCopy.words30, filmPcCopy.today, 0, 2], [filmPcCopy.reading, filmPcCopy.reading48, filmPcCopy.today, 1, 3], [filmPcCopy.games, filmPcCopy.puzzle, filmPcCopy.yesterday, 0, 1], [filmPcCopy.study, filmPcCopy.math, filmPcCopy.yesterday, 2, 0], [filmPcCopy.exercise, filmPcCopy.jog, filmPcCopy.date25, 0, 4], [filmPcCopy.work, filmPcCopy.lineArt, filmPcCopy.date24, 1, 2], [filmPcCopy.reading, filmPcCopy.finishedBook, filmPcCopy.date23, 3, 5], [filmPcCopy.cooking, filmPcCopy.omurice, filmPcCopy.date22, 0, 2]];

export function drawPcDady(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	const a = (i: number) => stagger(s.dadyIn, i, 0.08);
	rise(k, a(0), () => {
		const r = { x: 93, y: 91, w: 965, h: 158 };
		card(k, r, 22);
		heading(k, r, filmPcCopy.recordStatus, { count: 5, lead: 'calendar' });
		pill(k, { x: 947, y: 108, w: 92, h: 30 }, filmPcCopy.threeMore, { outline: true, size: 11 });
		const rows: [Rect, FilmIcon, string, string, string][] = [[{ x: 112, y: 156, w: 459, h: 76 }, 'pencil', filmPcCopy.noRecordToday, filmPcCopy.shortRecord, filmPcCopy.record], [{ x: 581, y: 156, w: 459, h: 76 }, 'book', filmPcCopy.readingNow, filmPcCopy.pages, filmPcCopy.logProgress]];
		rows.forEach(([it, ic, t, b, btn]) => {
			inner(k, it, 16);
			fillShape(ctx, { x: it.x + 14, y: it.y + 18, w: 40, h: 40 }, 12, look.panel);
			icon(k, ic, it.x + 34, it.y + 38, 19, look.sub);
			label(k, t, it.x + 66, it.y + 30, { size: 13 });
			label(k, b, it.x + 66, it.y + 52, { size: 10.5, color: look.sub });
			const bw = measure(ctx, btn, { size: 11.5 }) + 40;
			pill(k, { x: it.x + it.w - bw - 14, y: it.y + 19, w: bw, h: 38 }, btn, { lead: 'plus', size: 11.5 });
		});
	});
	rise(k, a(1), () => {
		const r = { x: 93, y: 268, w: 411, h: 370 };
		card(k, r, 22);
		heading(k, r, filmPcCopy.actions, { lead: 'sparkles' });
		const tiles: [string, string, FilmIcon][] = [['RECORD', filmPcCopy.recordActivity, 'pencil'], ['COLLECTION', filmPcCopy.addWork, 'books'], ['TASK', filmPcCopy.addTask, 'briefcase'], ['GOAL', filmPcCopy.setGoal, 'target'], ['STATS', filmPcCopy.stats, 'chart'], ['SEARCH', filmPcCopy.findRecords, 'search']];
		tiles.forEach(([en, ja, art], i) => tile(k, { x: i % 2 ? 303 : 112, y: 327 + Math.floor(i / 2) * 102, w: 181, h: 92 }, en, ja, art));
	});
	rise(k, a(2), () => {
		const r = { x: 93, y: 653, w: 411, h: 344 };
		card(k, r, 22);
		heading(k, r, filmPcCopy.trail, { lead: 'chart' });
		const grow = s.dadyGrid;
		const rows: [string, FilmIcon, [string, number, string][], number][] = [[filmPcCopy.records, 'pencil', [[filmPcCopy.daysThisMonth, 12, filmPcCopy.unitDays], [filmPcCopy.streak, 5, filmPcCopy.unitDays], [filmPcCopy.total, 18, filmPcCopy.unitHours]], 0.7], [filmPcCopy.books, 'book', [[filmPcCopy.booksReading, 3, filmPcCopy.unitBooks], [filmPcCopy.booksFinished, 8, filmPcCopy.unitBooks], [filmPcCopy.booksToRead, 2, filmPcCopy.unitBooks]], 0.55]];
		rows.forEach(([name, ic, cells, p], i) => {
			const it = { x: 112, y: 712 + i * 86, w: 373, h: 78 };
			inner(k, it, 16);
			icon(k, ic, it.x + 18, it.y + 26, 15, look.sub);
			label(k, name, it.x + 32, it.y + 26, { size: 11.5 });
			cells.forEach(([lab, n, unit], j) => {
				const x = it.x + 96 + j * 92;
				const v = String(Math.round(n * grow));
				label(k, v, x, it.y + 22, { size: 17, font: 'brand' });
				label(k, unit, x + 4 + measure(ctx, v, { size: 17, font: 'brand' }), it.y + 25, { size: 9, color: look.sub });
				label(k, lab, x, it.y + 42, { size: 9, color: look.muted });
			});
			bar(k, it.x + 16, it.y + 60, it.w - 32, 4, p * s.dadyBars, look.accent2);
		});
	});
	rise(k, a(3), () => {
		const r = { x: 518, y: 271, w: 540, h: 728 };
		card(k, r, 22);
		heading(k, r, filmPcCopy.whatIDid, { lead: 'clock' });
		pill(k, { x: r.x + r.w - 88, y: r.y + 12, w: 72, h: 28 }, filmPcCopy.all, { outline: true, size: 11 });
		DONE.forEach(([kind, title, date, c, h], i) => {
			const y = r.y + 76 + i * 69;
			chip(k, r.x + 18, y, kind, { size: 10, lead: kind === filmPcCopy.reading ? 'book' : kind === filmPcCopy.games ? 'gamepad' : 'notes' });
			label(k, title, r.x + 92, y - 8, { size: 12.5, maxWidth: 300 });
			label(k, date, r.x + 92, y + 12, { size: 9.5, color: look.muted });
			icon(k, 'message', r.x + r.w - 90, y, 12, look.sub); label(k, String(c), r.x + r.w - 78, y, { size: 10.5, font: 'brand' });
			icon(k, 'heart', r.x + r.w - 50, y, 12, look.sub); label(k, String(h), r.x + r.w - 38, y, { size: 10.5, font: 'brand' });
			if (i < DONE.length - 1) fillShape(ctx, { x: r.x + 16, y: y + 33, w: r.w - 32, h: 1 }, 0, look.alpha('muted', 0.18));
		});
	});
	rise(k, a(4), () => {
		const r = { x: 1072, y: 100, w: 340, h: 900 };
		card(k, r, 22);
		heading(k, r, filmPcCopy.timeline, { lead: 'list' });
		icon(k, 'calendar', r.x + r.w - 62, r.y + 24, 15, look.sub); icon(k, 'books', r.x + r.w - 28, r.y + 24, 15, look.sub);
		fillShape(ctx, { x: 1089, y: 165, w: 310, h: 48 }, 24, look.panel2);
		fillShape(ctx, { x: 1093, y: 169, w: 182, h: 40 }, 20, look.accent);
		icon(k, 'user', 1150, 189, 15, look.onAccent); label(k, filmPcCopy.myRecords, 1162, 189, { size: 12, color: look.onAccent });
		(['users', 'userCheck', 'shield'] as FilmIcon[]).forEach((ic, i) => icon(k, ic, 1300 + i * 34, 189, 15, look.sub));
		[[223, filmPcCopy.study, filmPcCopy.words30, filmPcCopy.english, 216], [447, filmPcCopy.reading, filmPcCopy.bookTitle, filmPcCopy.pages48, 300]].forEach(([y, kind, title, sub, h]) => {
			const it = { x: 1089, y: y as number, w: 306, h: h as number };
			card(k, it, 18, look.panel);
			chip(k, it.x + 14, it.y + 22, kind as string, { size: 10, lead: 'book' });
			label(k, filmPcCopy.date27, it.x + it.w - 14, it.y + 22, { size: 9.5, color: look.muted, align: 'right' });
			label(k, title as string, it.x + 14, it.y + 56, { size: 14 });
			label(k, sub as string, it.x + 14, it.y + 80, { size: 10.5, color: look.sub });
			if ((h as number) > 250) fillShape(ctx, { x: it.x + 14, y: it.y + 100, w: it.w - 28, h: 150 }, 10, themeGradient(ctx, it.x, it.x + it.w, 0, [[0, rgbCss(CONCERTO[3])], [0.5, rgbCss(CONCERTO[2])], [1, look.accent]]));
			(['moodPlus', 'message', 'pencil'] as FilmIcon[]).forEach((ic, j) => icon(k, ic, it.x + 24 + j * 40, it.y + it.h - 22, 14, look.sub));
		});
	});
}

/** Hatady の＋で開く「今日は、何をした？」 */
export function drawPcPicker(k: Kit, s: FilmState): void {
	const p = s.dadyPick;
	if (p <= 0) return;
	const { ctx, look } = k;
	ctx.save();
	ctx.fillStyle = `rgba(6,12,24,${0.4 * p})`;
	ctx.fillRect(64, 0, 1376, 900);
	ctx.globalAlpha *= p;
	const sc = 0.94 + 0.06 * p;
	ctx.translate(721, 450); ctx.scale(sc, sc); ctx.translate(-721, -450);
	const r = { x: 380, y: 236, w: 682, h: 429 };
	card(k, r, 22);
	label(k, filmPcCopy.whatToday, r.x + 24, r.y + 40, { size: 15 });
	icon(k, 'x', r.x + r.w - 32, r.y + 40, 20, look.sub);
	fillShape(ctx, { x: r.x, y: r.y + 76, w: r.w, h: 1 }, 0, look.alpha('muted', 0.2));
	const opts: [string, string, FilmIcon][] = [[filmPcCopy.kindStudy, filmPcCopy.kindStudyNote, 'book'], [filmPcCopy.kindMovie, filmPcCopy.kindMovieNote, 'movie'], [filmPcCopy.games, filmPcCopy.kindGameNote, 'gamepad'], [filmPcCopy.exercise, filmPcCopy.kindExerciseNote, 'run'], [filmPcCopy.work, filmPcCopy.kindWorkNote, 'briefcase'], [filmPcCopy.cooking, filmPcCopy.kindCookingNote, 'chef']];
	opts.forEach(([t, b, ic], i) => {
		const it = { x: r.x + 24 + (i % 2) * 324, y: r.y + 100 + Math.floor(i / 2) * 106, w: 310, h: 92 };
		roundRect(ctx, it, 18); ctx.lineWidth = 1.2; ctx.strokeStyle = look.alpha('muted', 0.35); ctx.stroke();
		fillShape(ctx, { x: it.x + 16, y: it.y + 28, w: 36, h: 36 }, 10, look.panel2);
		icon(k, ic, it.x + 34, it.y + 46, 19, look.accent);
		label(k, t, it.x + 66, it.y + 36, { size: 13 });
		label(k, b, it.x + 66, it.y + 58, { size: 10.5, color: look.sub });
	});
	ctx.restore();
}

// ─────────────────────────── ノートの投稿フォーム（送信ボタンが「↑」に）

const NOTE_TEXT = filmPcCopy.goodDay;

export function postGeometry(): { r: Rect; send: Point; text: Point } {
	return { r: { x: 400, y: 32, w: 640, h: 274 }, send: { x: 1008, y: 67 }, text: { x: 432, y: 116 } };
}

export function sendButton(k: Kit, s: FilmState, at: Point, h: number): void {
	const { ctx, look } = k;
	const m = s.arrowMorph;
	const w = lerp(h * 2.6, h * 1.62, m);
	const r = { x: at.x + h * 0.81 - w, y: at.y - h / 2, w, h };
	const cx = r.x + w / 2;
	ctx.save();
	const squash = 1 - 0.1 * s.arrowPress;
	ctx.translate(cx, at.y); ctx.scale(squash, squash); ctx.translate(-cx, -at.y);
	fillShape(ctx, r, h / 2, look.accent);
	const old = (1 - m) ** 2;
	if (old > 0) { ctx.save(); ctx.globalAlpha *= old; icon(k, 'send', r.x + h * 0.55, at.y, h * 0.48, look.onAccent); label(k, filmPcCopy.note, r.x + h * 0.95, at.y + 0.5, { size: h * 0.4, color: look.onAccent }); ctx.restore(); }
	if (m > 0) { ctx.save(); ctx.globalAlpha *= m; icon(k, 'arrowUp', cx, at.y, h * 0.62, look.onAccent); ctx.restore(); }
	ctx.restore();
	const halo = m * (1 - clamp01(s.noteFly * 2));
	if (halo > 0) {
		ctx.save(); ctx.globalAlpha *= 0.65 * halo;
		roundRect(ctx, { x: r.x - 5, y: r.y - 5, w: r.w + 10, h: r.h + 10 }, (h + 10) / 2);
		ctx.lineWidth = 2.5; ctx.strokeStyle = look.accent2; ctx.stroke();
		ctx.restore();
	}
	const q = clamp01(s.noteFly * 3);
	if (q > 0 && q < 1) {
		ctx.save(); ctx.globalAlpha *= 0.5 * (1 - q);
		ctx.beginPath(); ctx.arc(cx, at.y, h / 2 + 50 * q, 0, Math.PI * 2);
		ctx.lineWidth = 2.5; ctx.strokeStyle = look.accent; ctx.stroke();
		ctx.restore();
	}
}

export function drawPcPost(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	const shown = s.composeOpen;
	const g = postGeometry();
	if (shown > 0) {
		ctx.save();
		ctx.fillStyle = `rgba(6,12,24,${0.42 * shown})`;
		ctx.fillRect(0, 0, 1440, 900);
		ctx.globalAlpha *= Math.min(1, shown * 1.3);
		ctx.translate(0, (1 - shown) * -24);
		const r = g.r;
		card(k, r, 18);
		icon(k, 'x', r.x + 40, r.y + 35, 18, look.sub);
		avatar(ctx, r.x + 78, r.y + 35, 14, 0, filmPcCopy.avatarInitial);
		icon(k, 'world', r.x + 438, r.y + 35, 14, look.sub);
		label(k, filmPcCopy.public, r.x + 452, r.y + 35, { size: 11.5, color: look.sub });
		icon(k, 'pencil', r.x + 500 + 16, r.y + 35, 15, look.sub);
		icon(k, 'dots', r.x + 538 + 10, r.y + 35, 15, look.sub);
		const typed = NOTE_TEXT.slice(0, Math.round(NOTE_TEXT.length * s.composeType));
		if (typed) label(k, typed, g.text.x, g.text.y, { size: 17 });
		else label(k, filmPcCopy.placeholder, g.text.x, g.text.y, { size: 15, color: look.muted });
		if (s.arrowMorph < 1 && typed) fillShape(ctx, { x: g.text.x + measure(ctx, typed, { size: 17 }) + 3, y: g.text.y - 11, w: 2, h: 22 }, 1, look.alpha('accent', 1 - s.arrowMorph));
		(['photo', 'paperclip', 'listDetails', 'eyeOff', 'hash', 'at', 'mood', 'calendar'] as string[]).forEach((ic, i) => {
			const name = (ic === 'at' ? 'users' : ic) as FilmIcon;
			icon(k, name, r.x + 38 + i * 46, r.y + 234, 16, look.muted);
		});
		sendButton(k, s, g.send, 32);
		ctx.restore();
	}
	const f = s.noteFly;
	if (f > 0 && f < 1) {
		const w = 300, h = 74;
		const sx = g.text.x - 8, sy = g.text.y - 30;
		const x = lerp(sx, 900, f) + Math.sin(Math.PI * f) * 60, y = lerp(sy, -140, f);
		const trail = ctx.createLinearGradient(sx + w / 2, sy + h / 2, x + w / 2, y + h / 2);
		trail.addColorStop(0, look.alpha('accent2', 0)); trail.addColorStop(1, look.alpha('accent', 0.6 * (1 - f)));
		ctx.beginPath(); ctx.moveTo(sx + w / 2, sy + h / 2); ctx.quadraticCurveTo(lerp(sx, x, 0.5) + w / 2 + 40, lerp(sy, y, 0.5) + h / 2, x + w / 2, y + h / 2);
		ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.strokeStyle = trail; ctx.stroke(); ctx.lineCap = 'butt';
		ctx.save();
		ctx.globalAlpha *= 1 - clamp01((f - 0.72) / 0.28);
		const sc = lerp(1, 0.75, f);
		ctx.translate(x + w / 2, y + h / 2); ctx.scale(sc, sc); ctx.translate(-(x + w / 2), -(y + h / 2));
		card(k, { x, y, w, h }, 16);
		avatar(ctx, x + 30, y + h / 2, 15, 0, filmPcCopy.avatarInitial);
		label(k, 'あおい', x + 54, y + 24, { size: 11.5 });
		label(k, NOTE_TEXT, x + 54, y + 48, { size: 13 });
		ctx.restore();
	}
}

// ─────────────────────────── サイドメニューを広げて、アカウントのメニューからログアウト

export function drawPcMenu(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	const shown = s.menuOpen;
	if (shown <= 0) return;
	const w = lerp(64, 220, shown);
	ctx.save();
	ctx.fillStyle = `rgba(6,12,24,${0.25 * shown})`;
	ctx.fillRect(w, 0, 1440 - w, 900);
	ctx.shadowColor = 'rgba(6,12,24,0.25)'; ctx.shadowBlur = 30;
	fillShape(ctx, { x: 0, y: 0, w, h: 900 }, 0, look.rail);
	ctx.shadowColor = 'transparent';
	roundRect(ctx, { x: 0, y: 0, w, h: 900 }, 0); ctx.clip();
	const a = clamp01((shown - 0.4) / 0.6);
	ctx.globalAlpha *= a;
	fillShape(ctx, { x: 12, y: 15, w: 40, h: 40 }, 12, themeGradient(ctx, 12, 52, 0, [[0, rgbCss(CONCERTO[2])], [1, look.accent]]));
	icon(k, 'layoutGrid', 32, 35, 20, '#fff');
	label(k, filmPcCopy.thisIs, 62, 27, { size: 8.5, color: look.railInk });
	label(k, 'Hataskey', 62, 44, { size: 14, font: 'brand' });
	icon(k, 'adjustments', 152, 38, 16, look.railInk); icon(k, 'chevronLeft', 190, 38, 16, look.railInk);
	const section = (y: number, title: string, items: [string, FilmIcon, boolean?][]) => {
		label(k, title, 20, y, { size: 9.5, color: look.railInk });
		items.forEach(([name, ic, on], i) => {
			const x = 20 + (i % 2) * 98, yy = y + 16 + Math.floor(i / 2) * 60;
			if (on) fillShape(ctx, { x, y: yy, w: 92, h: 56 }, 10, look.alpha('accent2', 0.25));
			icon(k, ic, x + 46, yy + 20, 18, look.railInk);
			label(k, name, x + 46, yy + 42, { size: 9.5, color: look.railInk, align: 'center' });
		});
	};
	section(92, filmPcCopy.groupBasic, [[filmPcCopy.timeline, 'home'], [filmPcCopy.search, 'search'], [filmPcCopy.notifications, 'bell'], [filmPcCopy.messages, 'messages'], [filmPcCopy.announcements, 'speakerphone'], [filmPcCopy.drive, 'cloud'], [filmPcCopy.favorites, 'star']]);
	section(352, filmPcCopy.groupHata, [['Hatask', 'flag', true], ['地震・津波情報', 'activity']]);
	section(450, filmPcCopy.groupDiscover, [[filmPcCopy.switchUi, 'wand'], [filmPcCopy.explore, 'hash'], [filmPcCopy.followRequests, 'userPlus'], [filmPcCopy.channels, 'tv']]);
	label(k, filmPcCopy.more, 20, 610, { size: 9.5, color: look.railInk });
	fillShape(ctx, { x: 12, y: 714, w: 196, h: 40 }, 20, themeGradient(ctx, 12, 208, 0, [[0, '#F6B3C2'], [1, '#86B8F2']]));
	icon(k, 'pencil', 92, 734, 16, '#fff'); label(k, filmPcCopy.note, 106, 734, { size: 12, color: '#fff' });
	const accountHover = near(s.cursorPath, 7);
	fillShape(ctx, { x: 10, y: 846, w: 200, h: 44 }, 12, look.alpha('railInk', 0.06 + 0.1 * accountHover));
	avatar(ctx, 34, 868, 14, 0, filmPcCopy.avatarInitial);
	label(k, '@aoi', 56, 868, { size: 11.5, color: look.railInk });
	ctx.restore();
	// アカウントのメニュー
	const m = s.accountMenu;
	if (m <= 0) return;
	ctx.save();
	ctx.globalAlpha *= m;
	ctx.translate(0, (1 - m) * 10);
	const pr = { x: 8, y: 693, w: 198, h: 150 };
	ctx.shadowColor = 'rgba(6,12,24,0.3)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
	fillShape(ctx, pr, 14, look.panel);
	ctx.shadowColor = 'transparent';
	const rows: [string, FilmIcon | null, boolean][] = [[filmPcCopy.profile, null, false], [filmPcCopy.addAccount, 'plus', false], [filmPcCopy.manageAccounts, 'users', false], [filmPcCopy.signOut, 'logout', true]];
	rows.forEach(([name, ic, danger], i) => {
		const y = pr.y + 20 + i * 36;
		if (danger) {
			const hover = near(s.cursorPath, 8);
			fillShape(ctx, { x: pr.x + 6, y: y - 15, w: pr.w - 12, h: 30 }, 9, look.alpha('danger', 0.1 * hover + 0.22 * s.logoutPress));
		}
		if (ic) icon(k, ic, pr.x + 22, y, 14, danger ? look.danger : look.sub);
		else avatar(ctx, pr.x + 22, y, 8, 0, filmPcCopy.avatarInitial);
		label(k, name, pr.x + 40, y, { size: 11.5, color: danger ? look.danger : look.text });
		if (i === 1) icon(k, 'chevronRight', pr.x + pr.w - 18, y, 12, look.muted);
	});
	ctx.restore();
}

/** 画面の枠（レールと見出し）と、今のアプリの中身 */
export function drawPcFrame(k: Kit, s: FilmState, content: (app: number) => void): void {
	fillShape(k.ctx, { x: 0, y: 0, w: 1440, h: 900 }, 0, k.look.bg);
	content(s.app);
	rail(k, s);
	header(k, s);
}
