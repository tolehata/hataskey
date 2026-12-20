/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: テーマの変換に使う色の計算。DOM は使わない。
// 式はモック（docs/superpowers/mocks/2026-12-16-settings-redesign/theme-convert.js の「色」の節）と同じ。
// 色は [r, g, b, a]（r・g・b は 0〜255 の小数を含む数、a は 0〜1）で持つ。

export type Rgba = readonly [number, number, number, number];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

const WORDS: Record<string, Rgba> = {
	white: [255, 255, 255, 1],
	black: [0, 0, 0, 1],
	transparent: [0, 0, 0, 0],
};

/** 色の文字を読む。読めなければ null。 */
export function parseColor(input: string): Rgba | null {
	const s = String(input).trim();
	let m = s.match(/^#([0-9a-f]{3,8})$/i);
	if (m) {
		let h = m[1];
		if (h.length < 5) h = [...h].map(c => c + c).join('');
		if (h.length !== 6 && h.length !== 8) return null;
		const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
		return [r, g, b, h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1];
	}
	m = s.match(/^rgba?\(([^)]+)\)$/i);
	if (m) {
		const a = m[1].split(/[\s,/]+/).filter(Boolean).map(x => x.endsWith('%') ? parseFloat(x) / 100 : parseFloat(x));
		return a.length < 3 || a.some(Number.isNaN) ? null : [a[0], a[1], a[2], a[3] ?? 1];
	}
	m = s.match(/^hsla?\(([^)]+)\)$/i);
	if (m) {
		const a = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
		return a.length < 3 || a.some(Number.isNaN) ? null : fromHsl([a[0], a[1] / 100, a[2] / 100, a[3] ?? 1]);
	}
	return WORDS[s.toLowerCase()] ?? null;
}

/** 小文字の #rrggbb（透明度は落とす）。 */
export function toHex(c: Rgba): string {
	return `#${c.slice(0, 3).map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
}

/** 不透明なら hex、そうでなければ rgba(r,g,b,a)（a は小数 3 桁まで）。 */
export function toCss(c: Rgba): string {
	return c[3] < 1 ? `rgba(${c.slice(0, 3).map(v => Math.round(v)).join(',')},${+c[3].toFixed(3)})` : toHex(c);
}

/** [色相 0〜360, 彩度 0〜1, 明度 0〜1, a] */
export function toHsl([r0, g0, b0, a]: Rgba): Rgba {
	const r = r0 / 255, g = g0 / 255, b = b0 / 255;
	const M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m;
	if (!d) return [0, 0, l, a];
	const s = l > 0.5 ? d / (2 - M - m) : d / (M + m);
	const h = M === r ? (g - b) / d + (g < b ? 6 : 0) : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
	return [60 * h, s, l, a];
}

export function fromHsl([h0, s, l, a = 1]: readonly [number, number, number, number?]): Rgba {
	const h = ((h0 % 360) + 360) % 360;
	const f = (n: number) => {
		const k = (n + h / 30) % 12;
		return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
	};
	return [f(0), f(8), f(4), a];
}

const lin = (v0: number) => {
	const v = v0 / 255;
	return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const gam = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** OKLab の [L, a, b]（透明度は見ない）。 */
export function toLab(c: Rgba): [number, number, number] {
	const [r, g, b] = [lin(c[0]), lin(c[1]), lin(c[2])];
	const L = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const M = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const S = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		0.2104542553 * L + 0.793617785 * M - 0.0040720468 * S,
		1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S,
		0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S,
	];
}

/** OKLab から不透明な色へ。 */
export function fromLab([l, a, b]: readonly [number, number, number]): Rgba {
	const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const [r, g, bl] = [
		4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
		-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
		-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
	].map(v => clamp(gam(Math.max(0, v)), 0, 255));
	return [r, g, bl, 1];
}

const lum = (c: Rgba) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);

/** WCAG のコントラスト比（透明度は見ない。重ねてから測る）。 */
export function contrast(a: Rgba, b: Rgba): number {
	const x = lum(a), y = lum(b);
	return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** top を under に重ねた不透明な色。 */
export function over(top: Rgba, under: Rgba): Rgba {
	const t = top[3];
	return [top[0] * t + under[0] * (1 - t), top[1] * t + under[1] * (1 - t), top[2] * t + under[2] * (1 - t), 1];
}

/** OKLab で a から b へ t だけ寄せる（結果は不透明）。 */
export function mix(a: Rgba, b: Rgba, t: number): Rgba {
	const x = toLab(a), y = toLab(b);
	return fromLab([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

/** OKLab での距離。 */
export function labDistance(a: Rgba, b: Rgba): number {
	const x = toLab(a), y = toLab(b);
	return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

const round3 = (x: Rgba): Rgba => [Math.round(x[0]), Math.round(x[1]), Math.round(x[2]), x[3]];

/**
 * 色みを保ったまま明るさだけを動かして、すべての地の上で min 以上のコントラストにする。
 * 最初の地が暗ければ明るく、明るければ暗くする（100 段）。もとから読めれば同じ値（同じ参照）を返す。
 */
export function readable(c: Rgba, grounds: readonly Rgba[], min = 4.5): Rgba {
	const ok = (x: Rgba) => grounds.every(g => contrast(round3(x), g) >= min);
	if (ok(c)) return c;
	const [l, a, b] = toLab(c);
	const dark = lum(grounds[0]) < 0.18;
	for (let i = 1; i <= 100; i++) {
		const L = dark ? l + (1 - l) * i / 100 : l * (1 - i / 100);
		const k = dark ? 1 - i / 130 : 1;
		const x = fromLab([L, a * k, b * k]);
		if (ok(x)) return x;
	}
	return dark ? [255, 255, 255, 1] : [0, 0, 0, 1];
}
