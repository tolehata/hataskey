/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// TODO: (可能な部分を)sharedに抽出して frontend-embed と共通化

import { ref, nextTick } from 'vue';
import tinycolor from 'tinycolor2';
import lightTheme from '@@/themes/_light.json5';
import darkTheme from '@@/themes/_dark.json5';
import JSON5 from 'json5';
import { version } from '@@/js/config.js';
import type { Ref } from 'vue';
import type { BundledTheme } from 'shiki/themes';
import { deepClone } from '@/utility/clone.js';
import { globalEvents } from '@/events.js';
import { miLocalStorage } from '@/local-storage.js';
import { $i } from '@/i.js';
import { prefer } from '@/preferences.js';
import { deepEqual } from '@/utility/deep-equal.js';
// 旗鯖fork(2026-12-19): Hataskey のテーマ（hataLook を持つテーマ）は、11 色から Misskey UI の色に読み替える
import { isHataTheme } from '@/theme/hata-theme.js';
import { hataMisskeyProps } from '@/theme/hata-misskey.js';
import type { HataTheme } from '@/theme/hata-theme.js';
import { themeMoved, themeMovedView } from '@/theme/theme-moved.js';
import { hataLookFromTheme, hataLookVars } from '@/utility/hata-look.js';
import { admitTheme, installThemeCode, listedThemes } from '@/theme/theme-entry.js';

export type Theme = {
	id: string;
	name: string;
	author: string;
	desc?: string;
	base?: 'dark' | 'light';
	kind?: 'dark' | 'light'; // legacy
	props: Record<string, string>;
	codeHighlighter?: {
		base: BundledTheme;
		overrides?: Record<string, any>;
	} | {
		base: '_none_';
		overrides: Record<string, any>;
	};
};

export const themeProps = Object.keys(lightTheme.props).filter(key => !key.startsWith('X'));

export const getBuiltinThemes = () => Promise.all(
	[
		'l-cherrypick',
		'l-rosepinedawn',
		'l-mirerado',
		'l-byeolvit-polaris',
		'l-scone-color',
		'l-stella-r2',
		'l-birdsite',
		'l-light',
		'l-coffee',
		'l-apricot',
		'l-rainy',
		'l-botanical',
		'l-vivid',
		'l-cherry',
		'l-sushi',
		'l-u0',
		// 旗鯖fork(2026-11-27): Hatask のテーマ「芽吹き」と同じ色（frontend-shared/themes/l-sprout.json5・d-firefly.json5）
		'l-sprout',

		'd-cherrypick',
		'd-rosepine',
		'd-rosepinemoon',
		'd-mirerado',
		'd-byeolvit-noctiluca',
		'd-scone-color',
		'd-stella-r2',
		'd-qdon',
		'd-birdsite',
		'd-dark',
		'd-persimmon',
		'd-astro',
		'd-future',
		'd-botanical',
		'd-green-lime',
		'd-green-orange',
		'd-cherry',
		'd-ice',
		'd-u0',
		'd-firefly',
	].map(name => import(`@@/themes/${name}.json5`).then(({ default: _default }): Theme => _default)),
);

export function getBuiltinThemesRef() {
	const builtinThemes = ref<Theme[]>([]);
	getBuiltinThemes().then(themes => builtinThemes.value = themes);
	return builtinThemes;
}

export function getThemesRef(): Ref<Theme[]> {
	return prefer.r.themes;
}

export async function addTheme(input: Theme): Promise<void> {
	if ($i == null) return;
	// 旗鯖fork(2026-12-19): 引き継いだアカウントでは Hataskey のテーマに変換してから入れる（theme-entry.ts）
	const theme = admitTheme(input);
	const builtinThemes = await getBuiltinThemes();
	if (builtinThemes.some(t => t.id === theme.id)) {
		throw new Error('builtin theme');
	}
	const themes = prefer.s.themes;
	if (themes.some(t => t.id === theme.id)) {
		throw new Error('already exists');
	}
	prefer.commit('themes', [...themes, theme]);
}

export async function removeTheme(theme: Theme): Promise<void> {
	if ($i == null) return;
	const themes = prefer.s.themes.filter(t => t.id !== theme.id);
	prefer.commit('themes', themes);
}

/**
 * 旗鯖fork(UI V): テーマに、土台（base の _light / _dark）の値を混ぜてコンパイルする。
 * applyTheme が `--MI_THEME-*` に書く値と同じもの。DOM は読まない・書かない。
 */
export function resolveThemeProps(theme: Theme): Record<string, string> {
	// 旗鯖fork(2026-12-19): hataLook を持つテーマだけ読み替える。持たないテーマは下の今までの処理のまま
	if (isHataTheme(theme)) return hataMisskeyProps(theme);

	// Deep copy
	const _theme = deepClone(theme);

	if (_theme.base) {
		const base = [lightTheme, darkTheme].find(x => x.id === _theme.base);
		if (base) _theme.props = Object.assign({}, base.props, _theme.props);
	}

	return compile(_theme);
}

/**
 * 旗鯖fork(2026-12-19): 引き継いだアカウントで Hataskey のテーマを当てるときに、<html> に書く --hl-*（Hatask などの画面の配色）。
 * 引き継ぐ前の人には書かない（var(--hl-*, 既定) で描いている所の色が変わらないように）。引き継ぎの「画面全体で確認」の間は書く。
 */
function hlVarsFor(theme: Theme): Record<string, string> | null {
	if (!isHataTheme(theme) || !themeMovedView.value) return null;
	return hataVars(theme);
}

function hataVars(theme: HataTheme): Record<string, string> {
	return Object.fromEntries(Object.entries(hataLookVars(hataLookFromTheme(theme))).map(([k, v]) => [k, String(v)]));
}

const HL_KEYS = () => Object.keys(hataLookVars('night'));

const miThemeVars = (props: Record<string, string>) => Object.fromEntries(Object.entries(props).map(([k, v]) => [`--MI_THEME-${k}`, v.toString()]));

/**
 * 旗鯖fork(2026-12-19): テーマを当てると書く CSS の変数。--MI_THEME-* と、hl が真で Hataskey のテーマなら --hl-*。
 * テーマの見本の枠（settings-hub/sample-frame）が、枠の中だけに同じ変数を書くのに使う。
 */
export function themeCssVars(theme: Theme, opts: { hl: boolean }): Record<string, string> {
	return { ...miThemeVars(resolveThemeProps(theme)), ...(opts.hl && isHataTheme(theme) ? hataVars(theme) : {}) };
}

function applyThemeInternal(theme: Theme, persist: boolean, props: Record<string, string>, hlVars: Record<string, string> | null) {
	const colorScheme = theme.base === 'dark' ? 'dark' : 'light';

	window.document.documentElement.dataset.colorScheme = colorScheme;

	for (const tag of window.document.head.children) {
		if (tag.tagName === 'META' && tag.getAttribute('name') === 'theme-color') {
			tag.setAttribute('content', props['htmlThemeColor']);
			break;
		}
	}

	for (const [k, v] of Object.entries(miThemeVars(props))) {
		window.document.documentElement.style.setProperty(k, v);
	}

	window.document.documentElement.style.setProperty('color-scheme', colorScheme);

	// 旗鯖fork(2026-12-19): Hataskey の配色（--hl-*）。無いテーマに替えたら、前に書いた分を外す
	if (hlVars != null) {
		for (const [k, v] of Object.entries(hlVars)) window.document.documentElement.style.setProperty(k, v);
	} else {
		for (const k of HL_KEYS()) window.document.documentElement.style.removeProperty(k);
	}

	if (persist) {
		miLocalStorage.setItem('theme', JSON.stringify(props));
		miLocalStorage.setItem('themeId', theme.id);
		miLocalStorage.setItem('themeCachedVersion', version);
		miLocalStorage.setItem('colorScheme', colorScheme);
		// 旗鯖fork(2026-12-19): 起動の最初（boot.js）に書けるよう、アカウントごとに控える。試している間（引き継ぐ前）は控えない
		if ($i != null) keepHlVars($i.id, hlVars != null && themeMoved.value ? hlVars : null);
	}

	// 色計算など再度行えるようにクライアント全体に通知
	globalEvents.emit('themeChanging');
}

let timeout: number | null = null;
// 旗鯖fork(2026-12-19): 当てたかどうかは id ではなく、作った変数の中身で比べる（同じ id のテーマを上書き保存しても反映する）
const appliedKey = (propsJson: string | null, hlJson: string | null) => `${propsJson ?? ''}\n${hlJson ?? ''}`;

// 旗鯖fork(2026-12-20): --hl-* の控えはアカウントごと（{ users: { [id]: vars } }）。アカウントを切り替えて戻っても、最初の 1 枚から同じ配色で描く。
// 前の形（{ userId, vars }。1 人分）も読む。端末で使うアカウントは多くないので、書いた順に新しい HL_KEPT_USERS 人分だけを残す
const HL_KEPT_USERS = 10;

function storedHlUsers(): Record<string, Record<string, string>> {
	try {
		const copy = JSON.parse(miLocalStorage.getItem('hataLookVars') ?? 'null') as { users?: unknown; userId?: unknown; vars?: unknown } | null;
		if (copy == null || typeof copy !== 'object') return {};
		if (copy.users != null && typeof copy.users === 'object' && !Array.isArray(copy.users)) return { ...copy.users as Record<string, Record<string, string>> };
		if (typeof copy.userId === 'string' && copy.vars != null && typeof copy.vars === 'object') return { [copy.userId]: copy.vars as Record<string, string> };
	} catch {
		// 壊れた控えは無いものとする
	}
	return {};
}

/** このアカウントの控えを書き換える。null なら、このアカウントの分だけを消す */
function keepHlVars(userId: string, vars: Record<string, string> | null): void {
	const users = storedHlUsers();
	delete users[userId];
	if (vars != null) users[userId] = vars;
	const ids = Object.keys(users);
	for (const id of ids.slice(0, Math.max(0, ids.length - HL_KEPT_USERS))) delete users[id];
	if (Object.keys(users).length > 0) miLocalStorage.setItem('hataLookVars', JSON.stringify({ users }));
	else miLocalStorage.removeItem('hataLookVars');
}

/** 前回に控えた --hl-*（今のアカウントのものだけ）を、appliedKey と同じ形の JSON で返す */
function storedHlJson(): string | null {
	const vars = $i != null ? storedHlUsers()[$i.id] : undefined;
	return vars != null ? JSON.stringify(vars) : null;
}

let currentThemeKey = appliedKey(miLocalStorage.getItem('theme'), storedHlJson());

export function applyTheme(theme: Theme, persist = true) {
	if (timeout) {
		window.clearTimeout(timeout);
		timeout = null;
	}

	const props = resolveThemeProps(theme);
	const hlVars = hlVarsFor(theme);
	const key = appliedKey(JSON.stringify(props), hlVars ? JSON.stringify(hlVars) : null);
	if (key === currentThemeKey && miLocalStorage.getItem('themeCachedVersion') === version) return;
	currentThemeKey = key;

	if (window.document.startViewTransition != null) {
		window.document.documentElement.classList.add('_themeChanging_');
		const transition = window.document.startViewTransition(async () => {
			applyThemeInternal(theme, persist, props, hlVars);
			await nextTick();
		});
		void transition.ready.catch(() => undefined);
		transition.finished.then(() => {
			window.document.documentElement.classList.remove('_themeChanging_');
			// 色計算など再度行えるようにクライアント全体に通知
			globalEvents.emit('themeChanged');
		});
	} else {
		applyThemeInternal(theme, persist, props, hlVars);
		// 色計算など再度行えるようにクライアント全体に通知
		globalEvents.emit('themeChanged');
	}
}

const MAX_THEME_REFERENCE_DEPTH = 8;

function getThemeReferenceColor(theme: Theme, key: string, stack: string[], depth: number): tinycolor.Instance {
	if (depth >= MAX_THEME_REFERENCE_DEPTH) {
		throw new Error('Theme reference limit exceeded');
	}

	if (stack.includes(key)) {
		throw new Error('Theme contains circular references');
	}

	const nextValue = theme.props[key];
	if (typeof nextValue !== 'string') {
		throw new Error(`Theme references missing property: ${key}`);
	}

	return getColor(theme, nextValue, [...stack, key], depth + 1);
}

function getColor(theme: Theme, val: string, stack: string[] = [], depth = 0): tinycolor.Instance {
	if (val[0] === '@') { // ref (prop)
		return getThemeReferenceColor(theme, val.substring(1), stack, depth);
	} else if (val[0] === '$') { // ref (const)
		return getThemeReferenceColor(theme, val, stack, depth);
	} else if (val[0] === ':') { // func
		if (depth >= MAX_THEME_REFERENCE_DEPTH) {
			throw new Error('Theme reference limit exceeded');
		}

		const parts = val.split('<');
		const funcTxt = parts.shift();
		const argTxt = parts.shift();

		if (funcTxt && argTxt) {
			const func = funcTxt.substring(1);
			const arg = parseFloat(argTxt);
			const color = getColor(theme, parts.join('<'), stack, depth + 1);

			switch (func) {
				case 'darken': return color.darken(arg);
				case 'lighten': return color.lighten(arg);
				case 'alpha': return color.setAlpha(arg);
				case 'hue': return color.spin(arg);
				case 'saturate': return color.saturate(arg);
			}
		}
	}

	// other case
	return tinycolor(val);
}

export function compile(theme: Theme): Record<string, string> {
	const props = {};

	for (const [k, v] of Object.entries(theme.props)) {
		if (k.startsWith('$')) continue; // ignore const

		props[k] = v.startsWith('"') ? v.replace(/^"\s*/, '') : genValue(getColor(theme, v));
	}

	return props;
}

/**
 * 旗鯖fork(2026-12-19): テーマの変換（theme/hata-theme.ts）が読むための compile。土台（base の _light / _dark）を混ぜたうえで、
 * 1 つの鍵の失敗（参照先が無い・循環・色でない値）で全体を落とさず、その鍵だけを飛ばす。読めた鍵の値は resolveThemeProps と同じ。
 */
export function compileSafe(theme: Theme): Record<string, string> {
	const _theme = deepClone(theme);
	const base = [lightTheme, darkTheme].find(x => x.id === (_theme.base ?? _theme.kind));
	_theme.props = Object.assign({}, base?.props ?? {}, _theme.props ?? {});

	const props: Record<string, string> = {};
	for (const [k, v] of Object.entries(_theme.props)) {
		if (k.startsWith('$') || typeof v !== 'string') continue;
		if (v.startsWith('"')) {
			props[k] = v.replace(/^"\s*/, '');
			continue;
		}
		try {
			const c = getColor(_theme, v);
			if (c.isValid()) props[k] = genValue(c);
		} catch {
			// 読めない鍵は飛ばす（変換の側が土台から補う）
		}
	}
	return props;
}

function genValue(c: tinycolor.Instance): string {
	return c.toRgbString();
}

export function validateTheme(theme: Record<string, any>): boolean {
	if (theme.id == null || typeof theme.id !== 'string') return false;
	if (theme.name == null || typeof theme.name !== 'string') return false;
	if (theme.base == null || !['light', 'dark'].includes(theme.base)) return false;
	if (theme.props == null || typeof theme.props !== 'object') return false;
	return true;
}

export function parseThemeCode(code: string): Theme {
	let theme;

	try {
		theme = JSON5.parse(code);
	} catch (err) {
		throw new Error('Failed to parse theme json');
	}
	if (!validateTheme(theme)) {
		throw new Error('This theme is invaild');
	}
	// 旗鯖fork: 自動統合で非表示になったテーマの再追加を妨げない
	if (listedThemes(prefer.s.themes).some(t => t.id === theme.id)) {
		throw new Error('This theme is already installed');
	}

	return theme;
}

export function previewTheme(code: string): void {
	const theme = parseThemeCode(code);
	if (theme) previewEditingTheme(theme); // 旗鯖fork(2026-12-19): 引き継いだアカウントでは、入れたあとと同じ変換した形で見せる
}

// 旗鯖fork(2026-12-19): 保存せずに当てて見せる（テーマのコードの試し・テーマエディタ）。引き継いだアカウントでは、保存したあとと同じ変換した形で見せる
export function previewEditingTheme(theme: Theme): void {
	applyTheme(admitTheme(theme), false);
}

export async function installTheme(code: string): Promise<void> {
	// 旗鯖fork(2026-12-19): 入れる処理は theme-entry.ts の 1 か所にまとめる（引き継いだアカウントでは変換して、同じ id は置き換える）
	if ($i == null) return;
	await installThemeCode(code);
}

export function clearAppliedThemeCache() {
	miLocalStorage.removeItem('theme');
	miLocalStorage.removeItem('themeId');
	miLocalStorage.removeItem('themeCachedVersion');
	miLocalStorage.removeItem('hataLookVars'); // 旗鯖fork(2026-12-19)
}
