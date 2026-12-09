/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import defaultDarkTheme from '@@/themes/d-cherrypick.json5';
import type { Theme } from '@/theme.js';
import { resolveThemeProps } from '@/theme.js';
import { globalEvents } from '@/events.js';
import { darkBaseVars } from './dark-base.js';

type Saved = {
	colorScheme: string | undefined;
	vars: Record<string, string>;
	colorSchemeStyle: string;
	themeColor: string | null;
};

function themeColorMeta(): Element | null {
	for (const tag of window.document.head.children) {
		if (tag.tagName === 'META' && tag.getAttribute('name') === 'theme-color') return tag;
	}
	return null;
}

/**
 * UI V を開いている間だけ、画面全体（html）に本物の既定の暗いテーマを当てて保つ。
 * 本物のポップアップ・ダイアログは body に出て html の変数で描かれるので、暗い景色の上でも読めるようにそろえる。
 * 当てるもの：--MI_THEME-* の全部・data-color-scheme・color-scheme・theme-color。
 * miLocalStorage・prefs・store には書かない（利用者のテーマは、ほかの UI と次の起動のためにそのまま残る）。
 * applyTheme が利用者のテーマを書き直したら（themeChanging）、その値を控え直して暗いテーマを当て直す。
 * 外す関数を返す。外すと、最後に控えた利用者の値に戻り、聞き手も外れる。
 */
export function applyDarkDocument(): () => void {
	const root = window.document.documentElement;
	const dark = darkBaseVars();
	const darkThemeColor = String(resolveThemeProps(defaultDarkTheme as Theme)['htmlThemeColor']);
	let saved: Saved = capture();
	let reapplying = false;
	let released = false;

	function capture(): Saved {
		return {
			colorScheme: root.dataset.colorScheme,
			vars: Object.fromEntries(Object.keys(dark).map(k => [k, root.style.getPropertyValue(k)])),
			colorSchemeStyle: root.style.getPropertyValue('color-scheme'),
			themeColor: themeColorMeta()?.getAttribute('content') ?? null,
		};
	}

	function writeDark() {
		root.dataset.colorScheme = 'dark';
		for (const [k, v] of Object.entries(dark)) root.style.setProperty(k, v);
		root.style.setProperty('color-scheme', 'dark');
		themeColorMeta()?.setAttribute('content', darkThemeColor);
	}

	function setOrRemove(name: string, value: string) {
		if (value === '') root.style.removeProperty(name);
		else root.style.setProperty(name, value);
	}

	function onThemeChanging() {
		// 自分で知らせ直したものは相手にしない（回り続けない）
		if (reapplying || released) return;
		// いま html にあるのは、applyTheme が書いたばかりの利用者の値
		saved = capture();
		writeDark();
		// 色を計算し直す聞き手が、暗い値で計算し直せるように
		reapplying = true;
		try {
			globalEvents.emit('themeChanging');
		} finally {
			reapplying = false;
		}
	}

	writeDark();
	globalEvents.on('themeChanging', onThemeChanging);

	return () => {
		if (released) return;
		released = true;
		globalEvents.off('themeChanging', onThemeChanging);
		if (saved.colorScheme === undefined) delete root.dataset.colorScheme;
		else root.dataset.colorScheme = saved.colorScheme;
		for (const [k, v] of Object.entries(saved.vars)) setOrRemove(k, v);
		setOrRemove('color-scheme', saved.colorSchemeStyle);
		if (saved.themeColor != null) themeColorMeta()?.setAttribute('content', saved.themeColor);
	};
}
