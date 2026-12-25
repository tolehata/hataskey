/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import MagicString from 'magic-string';
import { assertNever } from '../utils.js';
import type { Locale, ILocale } from '../../../locales/index.js';
import type { TextModification } from '../locale-inliner.js';
import type { Logger } from '../logger.js';

export function applyWithLocale(
	sourceCode: MagicString,
	modifications: TextModification[],
	localeName: string,
	localeJson: Locale,
	fileLogger: Logger,
) {
	for (const modification of modifications) {
		switch (modification.type) {
			case 'delete':
				sourceCode.remove(modification.begin, modification.end);
				break;
			case 'insert':
				sourceCode.appendRight(modification.begin, modification.text);
				break;
			case 'replace':
				sourceCode.update(modification.begin, modification.end, modification.text);
				break;
			case 'localized': {
				const { value, end } = resolve(localeJson, modification);
				if (value == null) {
					fileLogger.warn(`Cannot find localization key ${modification.localizationKey.join('.')}`);
				}
				const text = value == null ? 'undefined' : JSON.stringify(value);
				// 旗鯖fork: 訳のまとまりは括弧で包む。`() => i18n.ts._foo` がブロックと読まれないように
				sourceCode.update(modification.begin, end, value != null && typeof value !== 'string' ? `(${text})` : text);
				break;
			}
			case 'parameterized-function': {
				const { value, end } = resolve(localeJson, modification);
				let replacement: string;
				if (value == null) {
					fileLogger.warn(`Cannot find localization key ${modification.localizationKey.join('.')}`);
					replacement = '(() => "")'; // placeholder for missing locale
				} else {
					replacement = formatFunction(value);
				}
				sourceCode.update(modification.begin, end, replacement);
				break;
			}
			case 'locale-name': {
				sourceCode.update(modification.begin, modification.end, modification.literal ? JSON.stringify(localeName) : localeName);
				break;
			}
			case 'locale-json': {
				// locale-json is inlined to place where initialize module-level variable which is executed only once.
				// In such case we can use JSON.parse to speed up the parsing script.
				// https://v8.dev/blog/cost-of-javascript-2019#json
				sourceCode.update(modification.begin, modification.end, `JSON.parse(${JSON.stringify(JSON.stringify(localeJson))})`);
				break;
			}
			default: {
				assertNever(modification);
			}
		}
	}
}

/** 旗鯖fork: 訳の節は、中にまた節があってもよい */
function formatFunction(format: string | ILocale): string {
	if (typeof format !== 'string') {
		return `({${Object.entries(format).map(([key, value]) => `${JSON.stringify(key)}:${formatFunction(value)}`).join(',')}})`;
	}
	const params = new Map<string, string>();
	const components: string[] = [];
	let lastIndex = 0;
	for (const match of format.matchAll(/\{(.+?)}/g)) {
		const [fullMatch, paramName] = match;
		if (lastIndex < match.index) {
			components.push(JSON.stringify(format.slice(lastIndex, match.index)));
		}
		// 旗鯖fork: 訳の中の名前は、`default` のように変数にできないこともある
		if (!params.has(paramName)) params.set(paramName, `p${params.size}`);
		components.push(params.get(paramName)!);
		lastIndex = match.index + fullMatch.length;
	}
	if (lastIndex < format.length) components.push(JSON.stringify(format.slice(lastIndex)));
	// 旗鯖fork: 数だけが並んでも足し算にならず、いつも文字列を返すように、字から始める
	if (!components[0]?.startsWith('"')) components.unshift('""');

	// we replace with `(({"name":p0,"count":p1})=>(p0+p1+"some"))`
	if (params.size === 0) return `(()=>${components.join('+')})`;
	const paramList = Array.from(params, ([name, local]) => `${JSON.stringify(name)}:${local}`).join(',');
	return `(({${paramList}})=>(${components.join('+')}))`;
}

/** 旗鯖fork: 鍵の途中で訳に着いたら、そこまでを置き換える（`i18n.ts.foo.length` の length は訳の鍵ではない） */
function resolve(localeJson: ILocale, modification: { end: number; localizationKey: string[]; keyEnds?: number[] }): { value: string | ILocale | null; end: number } {
	let current: string | ILocale = localeJson;
	for (const [index, key] of modification.localizationKey.entries()) {
		if (typeof current === 'string') {
			const end = modification.keyEnds?.[index - 1];
			return end == null ? { value: null, end: modification.end } : { value: current, end };
		}
		if (!Object.hasOwn(current, key)) return { value: null, end: modification.end };
		current = current[key];
	}
	return { value: current, end: modification.end };
}
