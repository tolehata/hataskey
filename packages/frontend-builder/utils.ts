/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type * as estree from 'estree';

/** 旗鯖fork: 圧縮の前に、訳を引いている所（i18n.ts.foo など）の `i18n` をこの名前に書き換えておく（rollup-plugin-mark-i18n.ts） */
export const I18N_MARKER = '__HATA_I18N__';

/** 旗鯖fork: `a.b`・`a['b']`・a[`b`] の b。実行するまで決まらないものは null */
export function staticPropertyName(node: estree.MemberExpression): string | null {
	const { property } = node;
	if (!node.computed) return property.type === 'Identifier' ? property.name : null;
	if (property.type === 'Literal') return typeof property.value === 'string' ? property.value : null;
	if (property.type === 'TemplateLiteral' && property.expressions.length === 0) return property.quasis[0].value.cooked ?? null;
	return null;
}

export function assertNever(x: never): never {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	throw new Error(`Unexpected type: ${(x as any)?.type ?? x}`);
}

export function assertType<T>(node: unknown): asserts node is T {
}
