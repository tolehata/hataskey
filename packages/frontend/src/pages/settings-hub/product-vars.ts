/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import tinycolor from 'tinycolor2';
import type { HataLookInput } from '@/utility/hata-look.js';
import { hataLookControlVars, toHataLook } from '@/utility/hata-look.js';

/** 読むための字に要る明暗差 */
const READABLE = 4.5;

function alpha(color: string, a: number): string {
	return tinycolor(color).setAlpha(a).toRgbString();
}

/** 不透明な ground に、透ける color を重ねた色 */
function over(color: string, ground: string): string {
	const { a, ...rgb } = tinycolor(color).toRgb();
	return tinycolor.mix(ground, rgb, a * 100).toHexString();
}

/** どの地の上でも読めるように、色相を保って明るさだけを動かす。足りていれば、そのまま */
function readable(color: string, grounds: readonly string[]): string {
	const { h, s, l } = tinycolor(color).toHsl();
	const step = tinycolor(grounds[0]).getLuminance() < .18 ? .01 : -.01;
	for (let i = 0; i <= 100; i++) {
		const next = i === 0 ? tinycolor(color).toHexString() : tinycolor({ h, s, l: Math.min(1, Math.max(0, l + step * i)) }).toHexString();
		if (grounds.every(ground => tinycolor.readability(next, ground) >= READABLE)) return next;
	}
	return step > 0 ? '#ffffff' : '#000000';
}

type ProductVars = Record<`--MI_THEME-${string}`, string>;

// 読める明るさを探すのは軽くないので、テーマごとに 1 回だけにする。組み込みの id はその id で、ほかの配色は色の中身で覚える
const made = new Map<string, ProductVars>();
const MADE_LIMIT = 64;

/**
 * 設定画面のテーマを、製品の部品が読む --MI_THEME-* にする。パネルの中身にだけ付ける。
 * 1 つでも欠けると、そこだけ外側のテーマの色になるので、土台のテーマ（_light・_dark）の物はすべて決める
 */
export function hubProductVars(theme: HataLookInput): ProductVars {
	const look = toHataLook(theme);
	const key = typeof theme === 'string' ? theme : JSON.stringify([look.light, look.tokens]);
	const vars = made.get(key) ?? makeVars(theme);
	if (!made.has(key) && made.size >= MADE_LIMIT) made.clear();
	made.set(key, vars);
	return vars;
}

function makeVars(theme: HataLookInput): ProductVars {
	const t = toHataLook(theme).tokens;
	const light = toHataLook(theme).light;
	const hover = alpha(t.text, .1);
	const surfaces = [t.panel, t.bg];
	// 薄い地の上にも字を置く部品がある
	const grounds = [...surfaces, t.panel2, ...[t.accentSoft, hover].flatMap(color => surfaces.map(ground => over(color, ground)))];
	const accent = readable(t.accent, grounds);
	const warn = readable('#ecb637', surfaces);
	const renote = readable('#229e82', surfaces);
	const infoBg = tinycolor.mix(t.panel, accent, light ? 10 : 16).toHexString();
	const infoWarnBg = tinycolor.mix(t.panel, warn, light ? 12 : 16).toHexString();
	const link = readable(accent, [...surfaces, infoBg, infoWarnBg]);

	const colors = {
		accent,
		// hataLookControlVars は、同じアクセントの 2 色にする
		buttonGradateA: accent,
		buttonGradateB: accent,
		accentLighten: readable(tinycolor(accent).lighten(5).toHexString(), [t.onAccent]),
		accentDarken: readable(tinycolor(accent).darken(5).toHexString(), [t.onAccent]),
		focus: alpha(accent, .3),
		indicator: accent,

		bg: t.bg,
		pageHeaderBg: t.bg,
		messageBg: t.bg,
		chatReadBg: t.bg,
		htmlThemeColor: t.bg,
		deckBg: tinycolor(t.bg).darken(light ? 3 : 2).toHexString(),
		panel: t.panel,
		popup: t.panel,
		panelHeaderBg: t.panel,
		navBg: t.panel,
		header: alpha(t.panel, .7),
		windowHeader: alpha(t.panel, .85),
		panelHighlight: t.panel2,

		fg: t.text,
		fgOnPanel: t.text,
		navFg: t.text,
		panelHeaderFg: t.text,
		pageHeaderFg: t.text,
		dateLabelFg: t.text,
		nameHover: t.text,
		fgTransparent: t.sub,
		fgMuted: t.muted,
		fgTransparentWeak: t.muted,
		fgOnWhite: readable(t.accent, ['#ffffff']),

		divider: t.line,
		panelHeaderDivider: t.line,
		panelBorder: `solid 1px ${t.line}`,
		inputBorder: t.line2,
		inputBorderHover: t.muted,
		shadow: `rgba(0, 0, 0, ${light ? .1 : .3})`,
		modalBg: `rgba(0, 0, 0, ${light ? .3 : .5})`,
		modalBgX2: 'rgba(0, 0, 0, 0.9)',
		scrollbarHandle: alpha(t.text, .2),
		scrollbarHandleHover: alpha(t.text, .4),

		navActive: accent,
		navIndicator: accent,
		folderHeaderBg: alpha(t.text, .05),
		folderHeaderHoverBg: hover,
		switchBg: alpha(t.text, .15),
		switchOffBg: alpha(t.text, light ? .3 : .2),
		switchOffFg: light ? t.panel : t.text,
		switchOnBg: accent,
		switchOnFg: t.onAccent,

		link,
		mention: link,
		mentionMe: link,
		hashtag: readable('#ff9156', surfaces),
		renote,
		renoteHover: renote,
		love: readable('#dd2e44', surfaces),
		// 赤い地に白い字を置く部品もあるので、字として読める所より明るくしない
		error: readable('#ec4137', grounds),
		warn,
		success: readable('#86b300', grounds),
		infoBg,
		infoFg: readable(t.text, [infoBg]),
		infoWarnBg,
		infoWarnFg: readable(t.text, [infoWarnBg]),

		badge: readable(light ? '#ffbcdc' : '#afd2ff', surfaces),
		patron: readable('#a3faff', surfaces),
		codeString: readable(light ? '#b98710' : '#ffb675', surfaces),
		codeNumber: readable(light ? '#0fbbbb' : '#cfff9e', surfaces),
		codeBoolean: readable(light ? '#62b70c' : '#c59eff', surfaces),
		cherry: light ? 'rgb(255, 188, 220)' : 'rgb(255, 207, 230)',
		pick: light ? 'rgb(177, 211, 255)' : 'rgb(185, 216, 255)',
		pickLighten: light ? 'rgb(228, 240, 255)' : 'rgb(236, 245, 255)',
	};

	return {
		...hataLookControlVars(theme),
		...Object.fromEntries(Object.entries(colors).map(([name, color]) => [`--MI_THEME-${name}`, color])),
	};
}
