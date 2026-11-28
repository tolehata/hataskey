/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey 14.0 のリリースフィルム。スマホ（375×812）の実物の画面を写して描く。
// 座標は実物の画面から測った値（2026-11-27）。中身は見本。
import { CONCERTO, rgbCss } from '../palette.js';
import { clamp01, fillShape, lerp, measure, roundRect, themeGradient } from '../kit.js';
import { ease } from '../timeline.js';
import { avatar, badge, bar, card, chip, heading, hoverRing, icon, inner, label, near, pill } from './ui.js';
import { sendButton } from './pc.js';
import type { FilmIcon } from '../kit.js';
import type { Rect } from '../layout.js';
import type { FilmState } from '../timeline.js';
import type { Kit } from './ui.js';

type Point = { x: number; y: number };

/**
 * タップする場所（実物の座標）。番号は filmState の cursorPath。9（ログイン）は login.ts。
 * 4 は本体の画面の鉛筆、6 は本体の画面の≡。3 と 4 の間で Hatask の×（MOBILE_CLOSE）を押す。
 */
export const MOBILE_TARGETS: Point[] = [
	{ x: 240, y: 600 }, { x: 330, y: 762 }, { x: 264, y: 762 }, { x: 343, y: 84 }, { x: 321, y: 776 },
	{ x: 320, y: 45 }, { x: 53, y: 776 }, { x: 80, y: 778 }, { x: 70, y: 730 },
];
export const MOBILE_CLOSE: Point = { x: 28, y: 30 };

const NOTE_TEXT = '今日もいい一日になりそう';
const rise = (k: Kit, a: number, draw: () => void) => { if (a <= 0) return; k.ctx.save(); k.ctx.globalAlpha *= a; k.ctx.translate(0, (1 - a) * 20); draw(); k.ctx.restore(); };
const stagger = (base: number, i: number, step = 0.06) => ease.out(clamp01((base - i * step) / 0.6));

function tile(k: Kit, r: Rect, en: string, ja: string, art: FilmIcon): void {
	card(k, r, 16, k.look.panel2);
	k.ctx.save(); k.ctx.globalAlpha *= 0.12; icon(k, art, r.x + r.w - 32, r.y + r.h - 28, 50, k.look.text); k.ctx.restore();
	label(k, en, r.x + 12, r.y + r.h - 42, { size: 8.5, color: k.look.muted, spacing: 0.6 });
	label(k, ja, r.x + 12, r.y + r.h - 20, { size: 12, maxWidth: r.w - 20 });
}

function segmented(k: Kit, left: [string, FilmIcon?], right: [string, FilmIcon?]): void {
	fillShape(k.ctx, { x: 16, y: 62, w: 343, h: 50 }, 25, k.look.panel);
	fillShape(k.ctx, { x: 21, y: 67, w: 167, h: 40 }, 20, k.look.accent);
	const draw = ([s, ic]: [string, FilmIcon?], cx: number, on: boolean) => {
		const w = measure(k.ctx, s, { size: 14, font: 'brand' }) + (ic ? 20 : 0);
		if (ic) icon(k, ic, cx - w / 2 + 7, 87, 14, on ? k.look.onAccent : k.look.text);
		label(k, s, cx - w / 2 + (ic ? 20 : 0), 88, { size: 14, font: ic ? 'gothic' : 'brand', color: on ? k.look.onAccent : k.look.text });
	};
	draw(left, 104, true);
	draw(right, 271, false);
}

// ─────────────────────────── 枠（上の見出しと、下のナビ）

function header(k: Kit, s: FilmState): void {
	const { look } = k;
	icon(k, 'x', 28, 30, 22, look.text);
	const a = Math.min(2, Math.max(0, s.app));
	const names: [string, FilmIcon][] = [['Hatask', 'flag'], ['HataFeed', 'speakerphone'], ['Hatady', 'notes']];
	names.forEach(([name, ic], i) => {
		const on = clamp01(1 - Math.abs(a - i) * 2);
		if (on <= 0) return;
		k.ctx.save(); k.ctx.globalAlpha *= on;
		const w = measure(k.ctx, name, { size: 19, font: 'brand' }) + 22;
		const x = i === 2 ? 52 : 228 - w;
		icon(k, ic, x + 9, 30, 17, look.text);
		label(k, name, x + 22, 31, { size: 19, font: 'brand' });
		if (i === 2) {
			icon(k, 'search', 243, 30, 19, look.text); icon(k, 'dots', 290, 30, 19, look.text); avatar(k.ctx, 343, 30, 15, 0, 'あ');
		} else {
			icon(k, 'search', 255, 30, 19, look.text); icon(k, 'bell', 300, 30, 19, look.text); badge(k, 310, 21, '1'); icon(k, 'settings', 343, 30, 19, look.text);
		}
		k.ctx.restore();
	});
}

function nav(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	card(k, { x: 12, y: 732, w: 351, h: 70 }, 28);
	const a = Math.min(2, Math.max(0, s.app));
	const slot = [0, 4, 3];
	const i = Math.min(1, Math.floor(a));
	const active = lerp(slot[i], slot[i + 1], a - i);
	const items: [string, FilmIcon, number][] = [['Today', 'flag', 36], ['Apps', 'layoutGrid', 90], ['', 'plus', 187], ['Hatady', 'notes', 264], ['HataFeed', 'speakerphone', 330]];
	items.forEach(([name, ic, x], j) => {
		if (j === 2) {
			ctx.beginPath(); ctx.arc(x, 767, 26, 0, Math.PI * 2); ctx.fillStyle = look.accent; ctx.fill();
			icon(k, 'plus', x, 767, 24, look.onAccent);
			return;
		}
		const on = clamp01(1 - Math.abs(active - j));
		const color = on > 0.5 ? look.accent : look.sub;
		icon(k, ic, x, 757, 19, color);
		label(k, name, x, 784, { size: 10, font: 'brand', color, align: 'center' });
	});
}

// ─────────────────────────── Hatask（Today）

function todayWindow(k: Kit, s: FilmState): void {
	const { ctx } = k;
	const r = { x: 16, y: 130, w: 343, h: 255 };
	ctx.save();
	roundRect(ctx, r, 18); ctx.clip();
	const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
	g.addColorStop(0, '#9CC8F5'); g.addColorStop(0.55, '#D6EDB0'); g.addColorStop(1, '#6FAE52');
	ctx.fillStyle = g; ctx.fillRect(r.x, r.y, r.w, r.h);
	for (const [y, c] of [[0.66, 'rgba(96,170,80,0.75)'], [0.8, 'rgba(70,140,70,0.8)']] as const) {
		ctx.beginPath(); ctx.moveTo(r.x, r.y + r.h);
		for (let i = 0; i <= 8; i++) ctx.lineTo(r.x + r.w * i / 8, r.y + r.h * y + Math.sin(i * 1.4 + y * 7) * 7);
		ctx.lineTo(r.x + r.w, r.y + r.h); ctx.closePath(); ctx.fillStyle = c; ctx.fill();
	}
	// 季節の木（輪郭だけ）
	const sway = s.camX / 6;
	ctx.beginPath(); ctx.moveTo(r.x + 200, r.y + 222); ctx.lineTo(r.x + 204, r.y + 150); ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(70,60,50,0.7)'; ctx.stroke();
	for (let i = 0; i < 7; i++) {
		const a = i / 7 * Math.PI * 2;
		ctx.beginPath(); ctx.arc(r.x + 204 + Math.cos(a) * 34 + sway * 2, r.y + 120 + Math.sin(a) * 22, 26, 0, Math.PI * 2);
		ctx.fillStyle = `rgba(${i % 2 ? '143,209,158' : '181,232,83'},0.55)`; ctx.fill();
	}
	const shade = ctx.createLinearGradient(r.x, 0, r.x + r.w, 0);
	shade.addColorStop(0, 'rgba(10,20,40,0.38)'); shade.addColorStop(0.6, 'rgba(10,20,40,0)');
	ctx.fillStyle = shade; ctx.fillRect(r.x, r.y, r.w, r.h);
	ctx.restore();
	fillShape(ctx, { x: 168, y: 148, w: 18, h: 6 }, 3, 'rgba(255,255,255,0.9)');
	ctx.beginPath(); ctx.arc(194, 151, 3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill();
	const now = new Date();
	label(k, `${now.getMonth() + 1}月${now.getDate()}日 ${'日月火水木金土'[now.getDay()]}曜日`, 37, 234, { size: 11, color: '#fff' });
	label(k, 'こんにちは、', 36, 264, { size: 24, font: 'maru', color: '#fff' });
	label(k, 'あおいさん', 36, 296, { size: 24, font: 'maru', color: '#fff' });
	ctx.beginPath(); ctx.arc(312, 260, 24, 0, Math.PI * 2); ctx.fillStyle = '#F3D9A8'; ctx.fill();
	icon(k, 'flower', 312, 260, 22, '#C2416A');
}

function quickApps(k: Kit, r: Rect): void {
	card(k, r, 18);
	const items: [string, FilmIcon][] = [['カレンダー', 'calendar'], ['ToDo', 'squareCheck'], ['ごはん', 'bowl'], ['きもち', 'mood'], ['おはな', 'flower']];
	items.forEach(([name, ic], i) => {
		const x = r.x + 20 + i * 66 + 13;
		fillShape(k.ctx, { x: x - 22, y: r.y + 14, w: 44, h: 44 }, 13, k.look.accentSoft);
		icon(k, ic, x, r.y + 36, 22, k.look.accent);
		label(k, name, x, r.y + 74, { size: 9.5, color: k.look.sub, align: 'center' });
	});
}

function drawHatask(k: Kit, s: FilmState): void {
	segmented(k, ['Today'], ['Timeline']);
	rise(k, stagger(s.hataskIn, 0), () => todayWindow(k, s));
	rise(k, stagger(s.hataskIn, 1), () => quickApps(k, { x: 16, y: 397, w: 343, h: 92 }));
	rise(k, stagger(s.hataskIn, 2), () => {
		const r = { x: 16, y: 501, w: 343, h: 66 };
		card(k, r, 20);
		k.ctx.beginPath(); k.ctx.arc(51, 534, 20, 0, Math.PI * 2); k.ctx.fillStyle = k.look.accentSoft; k.ctx.fill();
		icon(k, 'trophy', 51, 534, 19, k.look.accent);
		label(k, '128', 82, 524, { size: 20, font: 'brand' });
		label(k, '日ログイン ・ サーバー内3位', 120, 525, { size: 11, color: k.look.sub });
		bar(k, 82, 546, 260, 5, 0.62);
	});
	rise(k, stagger(s.hataskIn, 3), () => {
		const r = { x: 16, y: 579, w: 343, h: 55 };
		card(k, r, 16);
		fillShape(k.ctx, { x: 28, y: 593, w: 26, h: 26 }, 7, k.look.panel2);
		label(k, '0', 41, 606, { size: 12, font: 'brand', align: 'center' });
		label(k, '地震・津波 ・ 09:12', 66, 597, { size: 9.5, color: k.look.muted });
		label(k, '大きな揺れはありません', 66, 615, { size: 12 });
		icon(k, 'chevronRight', 340, 606, 14, k.look.muted);
	});
	rise(k, stagger(s.hataskIn, 4), () => {
		const r = { x: 16, y: 646, w: 343, h: 146 };
		card(k, r, 18);
		heading(k, r, 'Weekly Feeling', { size: 16 });
		icon(k, 'chevronRight', 338, 670, 15, k.look.sub);
		for (let i = 0; i < 7; i++) { k.ctx.beginPath(); k.ctx.arc(46 + i * 47, 712, 16, 0, Math.PI * 2); k.ctx.fillStyle = i === 3 ? k.look.accentSoft : k.look.panel2; k.ctx.fill(); icon(k, 'mood', 46 + i * 47, 712, 17, i === 3 ? k.look.accent : k.look.muted); }
	});
}

// ─────────────────────────── HataFeed

function drawFeed(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	segmented(k, ['イシュー', 'message'], ['絵文字', 'mood']);
	rise(k, stagger(s.feedIn, 0), () => {
		const r = { x: 16, y: 122, w: 343, h: 112 };
		fillShape(ctx, r, 18, look.accentSoft);
		roundRect(ctx, r, 18); ctx.lineWidth = 1; ctx.strokeStyle = look.alpha('accent', 0.4); ctx.stroke();
		icon(k, 'flag', 38, 145, 14, look.accent);
		label(k, 'アクションが必要です', 52, 145, { size: 12.5 });
		[[':hata_yay: が保留に…', '確認', 'eye'], ['絵文字の審査 1件', '審査', 'shield']].forEach(([t, btn, ic], i) => {
			const y = 178 + i * 36;
			fillShape(ctx, { x: 28, y: y - 13, w: 26, h: 26 }, 8, look.panel);
			icon(k, i === 0 ? 'mood' : 'shield', 41, y, 14, i === 0 ? rgbCss(CONCERTO[1]) : look.sub);
			label(k, t, 64, y, { size: 11.5, maxWidth: 190 });
			pill(k, { x: 286, y: y - 13, w: 62, h: 26 }, btn, { lead: ic as FilmIcon, size: 10.5 });
		});
	});
	rise(k, stagger(s.feedIn, 1), () => {
		icon(k, 'sparkles', 26, 262, 14, look.accent);
		label(k, 'やれること', 40, 262, { size: 14 });
		([['NEW ISSUE', 'イシューを作成', 'message'], ['ISSUES', 'イシューを見る', 'list'], ['ROADMAP', 'ロードマップを確認', 'map'], ['BETA', 'ベータ機能を試用', 'flask']] as [string, string, FilmIcon][]).forEach(([en, ja, art], i) => tile(k, { x: i % 2 ? 193 : 16, y: 282 + Math.floor(i / 2) * 96, w: 166, h: 86 }, en, ja, art));
	});
	rise(k, stagger(s.feedIn, 2), () => {
		icon(k, 'user', 26, 498, 14, look.accent);
		label(k, 'やったこと', 40, 498, { size: 14 });
		k.ctx.beginPath(); k.ctx.arc(116, 498, 9, 0, Math.PI * 2); k.ctx.lineWidth = 1.5; k.ctx.strokeStyle = look.muted; k.ctx.stroke();
		label(k, '3', 116, 498.5, { size: 10, font: 'brand', align: 'center' });
		[['小さな画面でも、予定を見やすく', '受付中', 8], ['本棚の絞り込み条件を覚えてほしい', '対応中', 5], ['イシュー検索を使いやすく', '解決済み', 4]].forEach(([t, st, likes], i) => {
			const r = { x: 16, y: 518 + i * 66, w: 343, h: 58 };
			const voted = i === 0 ? s.feedVote : 0;
			card(k, r, 14);
			label(k, t as string, 30, r.y + 20, { size: 12.5, maxWidth: 250 });
			chip(k, 30, r.y + 41, st as string, { size: 9.5, lead: 'circleCheck' });
			const pop = 1 + 0.35 * Math.sin(Math.PI * clamp01(voted));
			ctx.save(); ctx.translate(310, r.y + 29); ctx.scale(pop, pop); icon(k, 'heart', 0, 0, 14, voted > 0.5 ? rgbCss(CONCERTO[0]) : look.sub); ctx.restore();
			label(k, String((likes as number) + (voted >= 0.5 ? 1 : 0)), 326, r.y + 29, { size: 11, font: 'brand' });
		});
	});
}

// ─────────────────────────── Hatady

function drawDady(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	fillShape(ctx, { x: 16, y: 62, w: 150, h: 44 }, 22, look.accent);
	icon(k, 'notes', 62, 84, 15, look.onAccent); label(k, '記録', 76, 84, { size: 13, color: look.onAccent });
	icon(k, 'books', 196, 84, 17, look.sub); icon(k, 'list', 232, 84, 17, look.sub);
	ctx.beginPath(); ctx.arc(298, 84, 20, 0, Math.PI * 2); ctx.fillStyle = look.panel; ctx.fill();
	icon(k, 'bell', 298, 84, 17, look.sub);
	ctx.beginPath(); ctx.arc(343, 84, 20, 0, Math.PI * 2); ctx.fillStyle = look.accent; ctx.fill();
	icon(k, 'plus', 343, 84, 20, look.onAccent);
	hoverRing(k, { x: 323, y: 64, w: 40, h: 40 }, near(s.cursorPath, 3), 20);
	rise(k, stagger(s.dadyIn, 0), () => {
		const r = { x: 16, y: 120, w: 343, h: 190 };
		card(k, r, 18);
		heading(k, r, '記録状況', { count: 5, lead: 'calendar', size: 14 });
		pill(k, { x: 262, y: 132, w: 82, h: 26 }, 'あと3件', { outline: true, size: 10.5 });
		[['pencil', '今日の記録はまだです', '短い記録も、今日のひとつに', '記録'], ['book', '『星の地図』を読書中', '168 / 230ページ', '続き']].forEach(([ic, t, b, btn], i) => {
			const it = { x: 28, y: 166 + i * 70, w: 319, h: 60 };
			inner(k, it, 14);
			fillShape(ctx, { x: it.x + 10, y: it.y + 14, w: 32, h: 32 }, 10, look.panel);
			icon(k, ic as FilmIcon, it.x + 26, it.y + 30, 16, look.sub);
			label(k, t, it.x + 52, it.y + 22, { size: 12, maxWidth: 190 });
			label(k, b, it.x + 52, it.y + 41, { size: 9.5, color: look.sub, maxWidth: 190 });
			pill(k, { x: it.x + it.w - 76, y: it.y + 14, w: 66, h: 32 }, btn, { lead: 'plus', size: 11 });
		});
	});
	rise(k, stagger(s.dadyIn, 1), () => {
		const r = { x: 16, y: 322, w: 343, h: 200 };
		card(k, r, 18);
		heading(k, r, 'やれること', { lead: 'sparkles', size: 14 });
		([['RECORD', '活動を記録', 'pencil'], ['COLLECTION', '本・作品を追加', 'books'], ['TASK', '作業を登録', 'briefcase'], ['GOAL', '目標を立てる', 'target']] as [string, string, FilmIcon][]).forEach(([en, ja, art], i) => tile(k, { x: i % 2 ? 191 : 28, y: 360 + Math.floor(i / 2) * 78, w: 156, h: 70 }, en, ja, art));
	});
	rise(k, stagger(s.dadyIn, 2), () => {
		const r = { x: 16, y: 534, w: 343, h: 250 };
		card(k, r, 18);
		heading(k, r, 'やったこと', { lead: 'clock', size: 14 });
		pill(k, { x: 262, y: 546, w: 82, h: 26 }, 'すべて見る', { outline: true, size: 10 });
		[['学習', '英単語 30語', '今日'], ['読書', '『星の地図』 48ページ', '今日'], ['ゲーム', 'パズルを1面', '昨日']].forEach(([kind, t, d], i) => {
			const y = 600 + i * 52;
			chip(k, 30, y, kind, { size: 9.5, lead: 'book' });
			label(k, t, 96, y - 7, { size: 12, maxWidth: 220 });
			label(k, d, 96, y + 11, { size: 9.5, color: look.muted });
			label(k, `${Math.round(s.dadyBars * (i + 2))}`, 330, y, { size: 10.5, font: 'brand', color: look.sub });
		});
	});
}

/** Hatady の＋で開く「今日は、何をした？」（実物は全画面のページ。右から入る） */
export function drawMobilePicker(k: Kit, s: FilmState): void {
	const p = s.dadyPick;
	if (p <= 0) return;
	const { ctx, look } = k;
	ctx.save();
	ctx.translate((1 - ease.out(p)) * 375, 0);
	fillShape(ctx, { x: 0, y: 0, w: 375, h: 812 }, 0, look.bg);
	icon(k, 'chevronLeft', 26, 32, 20, look.text);
	label(k, '今日は、何をした？', 50, 32, { size: 17 });
	icon(k, 'x', 349, 32, 20, look.text);
	([['勉強・読書', '学んだこと、読んだ本', 'book'], ['映画', '観た作品と感想', 'movie'], ['ゲーム', '遊んだ時間やできごと', 'gamepad'], ['運動', '運動の種類と時間', 'run'], ['作業', '同じ作業に、日々の記録を', 'briefcase'], ['料理', 'Hataskで作った料理を記録', 'chef']] as [string, string, FilmIcon][]).forEach(([t, b, ic], i) => {
		const it = { x: 16 + (i % 2) * 175, y: 80 + Math.floor(i / 2) * 108, w: 168, h: 98 };
		roundRect(ctx, it, 18); ctx.lineWidth = 1.2; ctx.strokeStyle = look.alpha('muted', 0.35); ctx.stroke();
		fillShape(ctx, { x: it.x + 12, y: it.y + 18, w: 34, h: 34 }, 10, look.panel2);
		icon(k, ic, it.x + 29, it.y + 35, 18, look.accent);
		label(k, t, it.x + 56, it.y + 28, { size: 12.5 });
		label(k, b, it.x + 56, it.y + 50, { size: 9.5, color: look.sub, maxWidth: it.w - 64 });
	});
	ctx.restore();
}

// ─────────────────────────── 本体の画面（Hatask を閉じた後。投稿とログアウトはここから）

const MAIN_NOTES: [string, string, number, string, string][] = [
	['なぎさ', 'nagisa', 4, '新しいテーマ、オーロラにしてみた', '1時間'],
	['みなと', 'minato', 2, 'Focusで25分だけ集中する', '3時間'],
	['こまち', 'komachi', 3, '今日のごはんはオムライス', '5時間'],
	['ゆずき', 'yuzuki', 5, '読書会を予定に入れた', '6時間'],
	['しのぶ', 'shinobu', 6, 'ハイライトで話題の流れを追ってる', '8時間'],
];

function mainNote(k: Kit, y: number, name: string, handle: string, seed: number, body: string, time: string): void {
	const { ctx, look } = k;
	card(k, { x: 8, y, w: 359, h: 128 }, 18);
	avatar(ctx, 40, y + 32, 22, seed, name[0]);
	label(k, name, 72, y + 22, { size: 13 });
	label(k, `@${handle}`, 76 + measure(ctx, name, { size: 13 }), y + 22, { size: 11, color: look.muted });
	label(k, time, 355, y + 22, { size: 11, color: look.muted, align: 'right' });
	label(k, body, 72, y + 52, { size: 13.5, maxWidth: 280 });
	(['reply', 'repeat', 'moodPlus', 'quote', 'dots'] as FilmIcon[]).forEach((ic, i) => icon(k, ic, 80 + i * 34, y + 104, 15, look.muted));
}

/** 本体の画面（タイムライン）。投稿したノートは一番上に入ってくる */
function drawMobileMain(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	fillShape(ctx, { x: 0, y: 0, w: 375, h: 812 }, 0, look.bg);
	const posted = clamp01((s.noteFly - 0.55) / 0.45);
	const shift = ease.inOut(posted) * 140;
	ctx.save();
	ctx.translate(0, shift);
	MAIN_NOTES.forEach(([name, handle, seed, body, time], i) => mainNote(k, 76 + i * 140, name, handle, seed, body, time));
	ctx.restore();
	if (posted > 0) {
		ctx.save(); ctx.globalAlpha *= posted; ctx.translate(0, (1 - posted) * -20);
		mainNote(k, 76, 'あおい', 'aoi', 0, NOTE_TEXT, 'たった今');
		ctx.restore();
	}
	// 上のタブ
	fillShape(ctx, { x: 16, y: 12, w: 343, h: 50 }, 25, look.alpha('panel2', 0.92));
	fillShape(ctx, { x: 22, y: 18, w: 84, h: 38 }, 19, look.accentSoft);
	icon(k, 'home', 40, 37, 16, look.accent); label(k, 'ホーム', 54, 37, { size: 12.5, color: look.accent });
	(['planet', 'antenna', 'flame', 'sparkles', 'book'] as FilmIcon[]).forEach((ic, i) => icon(k, ic, 130 + i * 46, 37, 17, look.sub));
	// 下のバー（≡・まん中のまとまり・鉛筆）
	const glassBtn = (cx: number, ic: FilmIcon) => { ctx.beginPath(); ctx.arc(cx, 776, 23, 0, Math.PI * 2); ctx.fillStyle = look.alpha('panel', 0.94); ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = look.line; ctx.stroke(); icon(k, ic, cx, 776, 19, look.text); };
	glassBtn(53, 'menu');
	hoverRing(k, { x: 30, y: 753, w: 46, h: 46 }, near(s.cursorPath, 6), 23);
	fillShape(ctx, { x: 88, y: 752, w: 200, h: 48 }, 24, look.alpha('panel', 0.94));
	icon(k, 'search', 115, 776, 18, look.sub);
	ctx.beginPath(); ctx.arc(164, 776, 19, 0, Math.PI * 2); ctx.fillStyle = look.accentSoft; ctx.fill();
	icon(k, 'home', 164, 776, 18, look.accent);
	icon(k, 'bell', 211, 776, 18, look.sub); badge(k, 222, 764, '3');
	fillShape(ctx, { x: 247, y: 764, w: 24, h: 24 }, 7, rgbCss(CONCERTO[0]));
	icon(k, 'flag', 259, 776, 14, '#fff');
	glassBtn(321, 'pencil');
	hoverRing(k, { x: 298, y: 753, w: 46, h: 46 }, near(s.cursorPath, 4), 23);
}

// ─────────────────────────── ノートの投稿フォーム（実物は上のカード。送信ボタンが「↑」に）

export function drawMobileCompose(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	const shown = s.composeOpen;
	if (shown <= 0) return;
	ctx.save();
	ctx.fillStyle = `rgba(6,12,24,${0.38 * shown})`; ctx.fillRect(0, 0, 375, 812);
	ctx.globalAlpha *= Math.min(1, shown * 1.4);
	ctx.translate(0, (1 - shown) * -30);
	card(k, { x: 16, y: 16, w: 343, h: 274 }, 20);
	icon(k, 'x', 49, 45, 18, look.sub);
	avatar(ctx, 86, 45, 14, 0, 'あ');
	icon(k, 'world', 210, 45, 16, look.sub); icon(k, 'rocket', 242, 45, 16, look.sub); icon(k, 'dots', 275, 45, 16, look.sub);
	const typed = NOTE_TEXT.slice(0, Math.round(NOTE_TEXT.length * s.composeType));
	if (typed) label(k, typed, 32, 94, { size: 15 });
	else label(k, '[パブリック] 何をお考えですか？', 32, 94, { size: 14, color: look.muted });
	if (s.arrowMorph < 1 && typed) fillShape(ctx, { x: 34 + measure(ctx, typed, { size: 15 }), y: 84, w: 2, h: 20 }, 1, look.alpha('accent', 1 - s.arrowMorph));
	(['photo', 'cloud', 'chart', 'eyeOff', 'hash', 'users', 'calendar'] as FilmIcon[]).forEach((ic, i) => icon(k, ic, 49 + i * 46.5, 216, 17, look.muted));
	(['notes', 'mood'] as FilmIcon[]).forEach((ic, i) => icon(k, ic, 49 + i * 46.5, 260, 17, look.muted));
	sendButton(k, s, { x: 320, y: 45 }, 34);
	ctx.restore();
}
// ─────────────────────────── 左から引き出すサイドメニューと、アカウントのメニュー

export function drawMobileMenu(k: Kit, s: FilmState): void {
	const { ctx, look } = k;
	const shown = s.menuOpen;
	if (shown <= 0) return;
	const x0 = lerp(-260, 0, ease.out(shown));
	ctx.save();
	ctx.fillStyle = `rgba(6,12,24,${0.35 * shown})`; ctx.fillRect(0, 0, 375, 812);
	ctx.translate(x0, 0);
	ctx.shadowColor = 'rgba(6,12,24,0.3)'; ctx.shadowBlur = 24;
	fillShape(ctx, { x: 0, y: 0, w: 250, h: 812 }, 0, look.rail);
	ctx.shadowColor = 'transparent';
	fillShape(ctx, { x: 14, y: 18, w: 40, h: 40 }, 12, themeGradient(ctx, 14, 54, 0, [[0, rgbCss(CONCERTO[2])], [1, look.accent]]));
	icon(k, 'layoutGrid', 34, 38, 20, '#fff');
	label(k, 'ここは', 64, 30, { size: 8.5, color: look.railInk });
	label(k, 'Hataskey', 64, 47, { size: 14, font: 'brand' });
	icon(k, 'adjustments', 224, 38, 16, look.railInk);
	const section = (y: number, title: string, items: [string, FilmIcon, boolean?][]) => {
		label(k, title, 30, y, { size: 9.5, color: look.railInk });
		items.forEach(([name, ic, on], i) => {
			const x = 30 + (i % 2) * 98, yy = y + 14 + Math.floor(i / 2) * 63;
			if (on) fillShape(ctx, { x, y: yy, w: 92, h: 58 }, 10, look.alpha('accent2', 0.25));
			icon(k, ic, x + 46, yy + 21, 18, look.railInk);
			label(k, name, x + 46, yy + 44, { size: 9.5, color: look.railInk, align: 'center' });
		});
	};
	section(102, '基本機能', [['タイムライン', 'home'], ['検索', 'search'], ['通知', 'bell'], ['メッセージ', 'messages'], ['お知らせ', 'speakerphone'], ['ドライブ', 'cloud'], ['お気に入り', 'star']]);
	section(393, 'Hataskey独自', [['Hatask', 'flag', true], ['地震・津波情報', 'activity']]);
	section(505, '発見・交流', [['UI切り替え', 'wand'], ['みつける', 'hash'], ['フォロー申請', 'userPlus'], ['チャンネル', 'tv']]);
	fillShape(ctx, { x: 12, y: 706, w: 226, h: 40 }, 20, themeGradient(ctx, 12, 238, 0, [[0, '#F6B3C2'], [1, '#86B8F2']]));
	icon(k, 'pencil', 108, 726, 15, '#fff'); label(k, 'ノート', 122, 726, { size: 12, color: '#fff' });
	fillShape(ctx, { x: 12, y: 756, w: 226, h: 44 }, 12, look.alpha('railInk', 0.06 + 0.1 * near(s.cursorPath, 7)));
	avatar(ctx, 36, 778, 14, 0, 'あ');
	label(k, '@aoi', 58, 778, { size: 11.5, color: look.railInk });
	ctx.restore();
	const m = s.accountMenu;
	if (m <= 0) return;
	ctx.save();
	ctx.globalAlpha *= m;
	ctx.translate(0, (1 - m) * 10);
	const pr = { x: 10, y: 602, w: 214, h: 150 };
	ctx.shadowColor = 'rgba(6,12,24,0.3)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8;
	fillShape(ctx, pr, 14, look.panel);
	ctx.shadowColor = 'transparent';
	([['プロフィール', null, false], ['アカウントを追加', 'plus', false], ['アカウントを管理', 'users', false], ['ログアウト', 'logout', true]] as [string, FilmIcon | null, boolean][]).forEach(([name, ic, danger], i) => {
		const y = pr.y + 20 + i * 36;
		if (danger) fillShape(ctx, { x: pr.x + 6, y: y - 15, w: pr.w - 12, h: 30 }, 9, look.alpha('danger', 0.1 * near(s.cursorPath, 8) + 0.22 * s.logoutPress));
		if (ic) icon(k, ic, pr.x + 22, y, 14, danger ? look.danger : look.sub);
		else avatar(ctx, pr.x + 22, y, 8, 0, 'あ');
		label(k, name, pr.x + 40, y, { size: 12, color: danger ? look.danger : look.text });
	});
	ctx.restore();
}

export const MOBILE_APPS = [drawHatask, drawFeed, drawDady] as const;

/** 画面の枠（見出しと下のナビ）と、今のアプリの中身。×を押すと Hatask が下へ閉じて本体の画面が出る */
export function drawMobileFrame(k: Kit, s: FilmState, content: (app: number) => void): void {
	if (s.mainUi > 0) drawMobileMain(k, s);
	if (s.mainUi >= 1) return;
	const { ctx } = k;
	ctx.save();
	ctx.globalAlpha *= 1 - s.mainUi;
	ctx.translate(0, ease.inOut(s.mainUi) * 60);
	fillShape(ctx, { x: 0, y: 0, w: 375, h: 812 }, 0, k.look.bg);
	content(s.app);
	header(k, s);
	nav(k, s);
	ctx.restore();
}
