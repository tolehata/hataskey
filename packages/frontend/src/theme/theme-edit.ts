/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-19): 新しい設定画面のテーマのカスタマイズの、編集の状態と計算。DOM も prefer も使わない。
// 規則はモック（docs/superpowers/mocks/2026-12-16-settings-redesign/theme-tools.js の start・tokens・follow・paint・step・check・A.fix）と同じ。
// 関数はどれも新しいものを返し、渡されたものを書き換えない（元に戻す・やり直すで、前の状態をそのまま使うため）。

import { ref } from 'vue';
import type { Ref } from 'vue';
import type { Theme } from '@/theme.js';
import type { HataLookTokens } from '@/utility/hata-look.js';
import { contrast, mix, parseColor, readable, toHex } from './hata-color.js';
import type { Rgba } from './hata-color.js';
import { hataExtraColors } from './hata-misskey.js';
import { deriveHataTokens, HATA_EXTRA_KEYS, HATA_LOOK_TOKEN_KEYS, hataTokenProps, isHataTheme } from './hata-theme.js';
import type { HataExtraKey, HataLookPattern, HataTheme } from './hata-theme.js';
import { toMovedTheme } from './theme-admit.js';

export type EditKey = typeof HATA_LOOK_TOKEN_KEYS[number] | HataExtraKey;
export type EditFour = { bg: string; panel: string; text: string; accent: string };
const FOUR_KEYS = ['bg', 'panel', 'text', 'accent'] as const;

export type ThemeEdit = {
	/** もとにしたテーマの id */
	from: string;
	/** 上書きできる自分のテーマなら、その id。新しく作るなら null */
	id: string | null;
	name: string;
	desc: string;
	/** 背景・パネル・文字・アクセント。残りの色はこの 4 色から作る */
	four: EditFour;
	/** 自分で決めた色（4 色のほか）。無ければ自動 */
	manual: Partial<Record<EditKey, string>>;
	pattern: HataLookPattern;
	/** 4 色をまだ変えていない（元のテーマの色をそのまま使う） */
	pristine: boolean;
	/** もとにしたテーマ（Hataskey の形にしたもの） */
	source: HataTheme;
	/** テーマコードの欄に書いて、まだ反映していない中身 */
	codeDraft: string | null;
	/** 背景の明暗を入れ替えたときの、その前のパネルと文字（同じ明暗に戻したら戻す） */
	flipped: { light: boolean; panel: string; text: string } | null;
};

const WHITE: Rgba = [255, 255, 255, 1];
const BLACK: Rgba = [0, 0, 0, 1];
const col = (v: string): Rgba => parseColor(v) ?? BLACK;
const lum = (c: Rgba) => contrast(c, BLACK) * 0.05 - 0.05;

/** 明るい色か（相対輝度が 0.18 より上。モックの rgbLum） */
export function isLightColor(v: string): boolean {
	return lum(col(v)) > 0.18;
}

/**
 * 編集を始める。own なら id と名前をそのまま使う（上書きできる）。そうでなければ id は無く、名前は customName。
 * Misskey のテーマは、Hataskey の形に変換したものをもとにする。
 */
export function startEdit(source: Theme, opts: { own: boolean; fix: boolean; customName: string }): ThemeEdit {
	const src = isHataTheme(source) ? source : toMovedTheme(source, { fix: opts.fix });
	const t = src.hataLook.tokens;
	return {
		from: source.id,
		id: opts.own ? source.id : null,
		name: opts.own ? source.name : opts.customName,
		desc: source.desc ?? '',
		four: { bg: t.bg, panel: t.panel, text: t.text, accent: t.accent },
		manual: {},
		pattern: src.hataLook.pattern ?? 'none',
		pristine: true,
		source: src,
		codeDraft: null,
		flipped: null,
	};
}

const isFour = (k: EditKey): k is typeof FOUR_KEYS[number] => (FOUR_KEYS as readonly string[]).includes(k);
const isExtra = (k: EditKey): k is HataExtraKey => (HATA_EXTRA_KEYS as readonly string[]).includes(k);

/** いま編集している配色（11 色と、Misskey UI の 7 色） */
export function editedTokens(e: ThemeEdit): { tokens: HataLookTokens; extra: Record<HataExtraKey, string> } {
	const src = e.source;
	const srcTokens = src.hataLook.tokens;
	const srcExtra = hataExtraColors(src);
	let tokens: HataLookTokens;
	let extra: Record<HataExtraKey, string>;
	// 4 色が元のテーマと同じなら、元の色をそのまま使う（変えてから戻したときも、元と同じ中身になる）
	if (e.pristine || FOUR_KEYS.every(k => e.four[k] === srcTokens[k])) {
		tokens = { ...srcTokens };
		extra = { ...srcExtra };
	} else {
		tokens = { ...deriveHataTokens(e.four, { light: isLightColor(e.four.bg), fix: false }), ...e.four };
		const G = [col(tokens.panel), col(tokens.bg)];
		extra = Object.fromEntries(HATA_EXTRA_KEYS.map(k => {
			// アクセントに合わせていた色（リンク・メンション）は、新しいアクセントに合わせる
			const v = (k === 'link' || k === 'mention') && srcExtra[k] === srcTokens.accent ? tokens.accent : srcExtra[k];
			return [k, toHex(readable(col(v), G))];
		})) as Record<HataExtraKey, string>;
	}
	for (const [k, v] of Object.entries(e.manual) as [EditKey, string][]) {
		if (isExtra(k)) extra[k] = v;
		else if (!isFour(k)) tokens[k] = v;
	}
	return { tokens, extra };
}

/** 背景の明暗が入れ替わったら、パネルと文字も合わせる。前と同じ明暗に戻れば、そのときの色に戻す（モックの follow） */
function follow(prev: ThemeEdit, four: EditFour): Pick<ThemeEdit, 'four' | 'flipped'> {
	const l = isLightColor(four.bg);
	const was = isLightColor(prev.four.bg);
	if (l === was) return { four, flipped: prev.flipped };
	if (prev.flipped != null && prev.flipped.light === l) {
		return { four: { ...four, panel: prev.flipped.panel, text: prev.flipped.text }, flipped: null };
	}
	const flipped = { light: was, panel: prev.four.panel, text: prev.four.text };
	if (isLightColor(four.panel) === l) return { four, flipped };
	const next = l
		? { ...four, panel: '#ffffff', text: '#26282e' }
		: { ...four, panel: toHex(mix(col(four.bg), WHITE, 0.06)), text: '#ecedf1' };
	return { four: next, flipped };
}

/** 1 つの色を塗る */
export function paint(e: ThemeEdit, key: EditKey, color: string): ThemeEdit {
	if (isFour(key)) {
		const four = { ...e.four, [key]: color };
		return { ...e, pristine: false, ...(key === 'bg' ? follow(e, four) : { four }) };
	}
	return { ...e, manual: { ...e.manual, [key]: color } };
}

/** 自分で決めた色をやめて、自動の色に戻す（4 色は自動にならない） */
export function resetToAuto(e: ThemeEdit, key: EditKey): ThemeEdit {
	if (!Object.hasOwn(e.manual, key)) return e;
	const manual = { ...e.manual };
	delete manual[key];
	return { ...e, manual };
}

export type ReadabilityCheck = { key: 'text' | 'sub' | 'muted' | 'accent' | 'onAccent'; ratio: number };

/** 読みやすさ（モックの check）。4.5 未満は読みにくい */
export function readabilityChecks(t: HataLookTokens): ReadabilityCheck[] {
	const r = (a: string, ...gs: string[]) => Math.min(...gs.map(g => contrast(col(a), col(g))));
	return [
		{ key: 'text', ratio: r(t.text, t.bg, t.panel) },
		{ key: 'sub', ratio: r(t.sub, t.panel) },
		{ key: 'muted', ratio: r(t.muted, t.panel) },
		{ key: 'accent', ratio: r(t.accent, t.bg, t.panel) },
		{ key: 'onAccent', ratio: r(t.onAccent, t.accent) },
	];
}

/** 読みにくい色を読めるようにする（モックの A.fix） */
export function fixReadability(e0: ThemeEdit): ThemeEdit {
	let e = e0;
	const light = isLightColor(e.four.bg);
	if (isLightColor(e.four.panel) !== light) {
		e = { ...e, pristine: false, four: { ...e.four, panel: light ? '#ffffff' : toHex(mix(col(e.four.bg), WHITE, 0.06)) } };
	}
	for (const k of ['text', 'accent', 'sub', 'muted', 'onAccent'] as const) {
		const t = editedTokens(e).tokens;
		const gs = (k === 'onAccent' ? [t.accent] : [t.panel, t.bg, t.panel2]).map(col);
		const c = col(t[k]);
		const n = readable(c, gs);
		if (n === c) continue;
		const v = k === 'onAccent' && contrast(n, gs[0]) < 4.5
			? (contrast(BLACK, gs[0]) > 4.5 ? '#000000' : '#ffffff')
			: toHex(n);
		e = paint(e, k, v);
	}
	return e;
}

export type EditHistory = {
	/** 変える前の状態を積む。積むとやり直しは消える */
	push(e: ThemeEdit): void;
	undo(current: ThemeEdit): ThemeEdit | null;
	redo(current: ThemeEdit): ThemeEdit | null;
	/** ドラッグの始まり。end までの push は最初の 1 回だけ積む */
	begin(): void;
	end(): void;
	clear(): void;
	canUndo: Ref<boolean>;
	canRedo: Ref<boolean>;
};

/** 元に戻す・やり直す（モックの step。積むのは limit 個まで） */
export function createEditHistory(limit = 60): EditHistory {
	const past: ThemeEdit[] = [];
	const future: ThemeEdit[] = [];
	const canUndo = ref(false);
	const canRedo = ref(false);
	let dragging = false;
	let pushedInDrag = false;
	const sync = () => {
		canUndo.value = past.length > 0;
		canRedo.value = future.length > 0;
	};
	return {
		push(e) {
			if (dragging && pushedInDrag) return;
			if (dragging) pushedInDrag = true;
			past.push(e);
			if (past.length > limit) past.shift();
			future.length = 0;
			sync();
		},
		undo(current) {
			const x = past.pop();
			if (x == null) return null;
			future.push(current);
			sync();
			return x;
		},
		redo(current) {
			const x = future.pop();
			if (x == null) return null;
			past.push(current);
			sync();
			return x;
		},
		begin() {
			dragging = true;
			pushedInDrag = false;
		},
		end() {
			dragging = false;
			pushedInDrag = false;
		},
		clear() {
			past.length = 0;
			future.length = 0;
			sync();
		},
		canUndo,
		canRedo,
	};
}

const content = (e: ThemeEdit) => JSON.stringify([e.name, e.desc, e.pattern, editedTokens(e)]);

/** 保存していない変更があるか。名前・説明・まだ反映していないテーマコードも数える。最初と同じ中身に戻したら false */
export function isEditDirty(initial: ThemeEdit, e: ThemeEdit): boolean {
	if (e.codeDraft != null) return true;
	return content(initial) !== content(e);
}

/** 保存するテーマにする。元のテーマの props の鍵とコードの色分けは残す */
export function buildEditedTheme(e: ThemeEdit, meta: { id: string; author: string }): HataTheme {
	const { tokens, extra } = editedTokens(e);
	const src = e.source;
	const out: HataTheme = {
		id: meta.id,
		name: e.name,
		author: meta.author,
		base: isLightColor(tokens.bg) ? 'light' : 'dark',
		props: { ...(src.props ?? {}), ...hataTokenProps(tokens), ...extra },
		hataLook: { version: 1, look: null, pattern: e.pattern, tokens },
	};
	if (e.desc !== '') out.desc = e.desc;
	if (src.codeHighlighter != null) out.codeHighlighter = src.codeHighlighter;
	return out;
}

/**
 * 色の選び手の見本の色。[ライトの地の組, ダークの地の組]。背景はテーマエディタ（theme-editor.vue）の 16 色のまま、
 * アクセントと文字はその色みを地の上で読める明るさにした物（設定画面のモックと同じ）。
 */
export const EDITOR_SWATCHES = {
	bg: [['#f5f5f5', '#f0eee9', '#e9eff0', '#f0e9ee', '#dce2e0', '#e2e0dc', '#d5dbe0', '#dad5d5'], ['#2b2b2b', '#362e29', '#303629', '#293436', '#2e2936', '#252722', '#212525', '#191919']],
	accent: [['#b3452b', '#9a5b00', '#557a0c', '#0d7a61', '#176f92', '#4a55d6', '#7a2bb0', '#c0305f'], ['#f08a72', '#f2b24c', '#b4dc5c', '#5fd6bb', '#66c4e4', '#9aa4ff', '#c08cf0', '#f58cb0']],
	text: [['#3a3a3a', '#5a3f3f', '#50462f', '#2f4a33', '#2e4a4b', '#3a3c5c', '#573f51', '#1c1f26'], ['#dadada', '#e4d1d1', '#e0d5c0', '#d1e4d4', '#d1e3e4', '#d1d2e4', '#e4d1e0', '#f5f5f5']],
} as const satisfies Record<string, readonly [readonly string[], readonly string[]]>;

/** その色に出す見本の色。地の明暗（light）で組を替え、アクセントの上の字は地と逆の組にする */
export function editorSwatches(key: EditKey, light: boolean): string[] {
	if (key === 'bg') return [...EDITOR_SWATCHES.bg[light ? 0 : 1]];
	if (key === 'panel' || key === 'panel2') return light ? ['#ffffff', ...EDITOR_SWATCHES.bg[0].slice(0, 7)] : [...EDITOR_SWATCHES.bg[1]];
	const group = key === 'text' || key === 'sub' || key === 'muted' || key === 'onAccent' ? EDITOR_SWATCHES.text : EDITOR_SWATCHES.accent;
	return [...group[light === (key !== 'onAccent') ? 0 : 1]];
}
