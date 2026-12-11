/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { CSSOptions } from 'vite';

// postcss の型は、Vite が使う版から取る。frontend から読める postcss（ルートの 8.5.23）の型は
// Vite の postcss（8.5.30）の型と別物で、css.postcss.plugins に渡せないため。
type PostcssOptions = Exclude<NonNullable<CSSOptions['postcss']>, string>;
// postcssPlugin を持つのは Plugin と古い形の OldPlugin。OldPlugin は関数なので外す。
type PostcssPlugin = Exclude<Extract<NonNullable<PostcssOptions['plugins']>[number], { postcssPlugin: string }>, (...args: never[]) => unknown>;
type Root = Parameters<NonNullable<PostcssPlugin['OnceExit']>>[0];
type Declaration = Parameters<Parameters<Root['walkDecls']>[0]>[0];
type ChildNode = NonNullable<ReturnType<Declaration['prev']>>;

function isUnprefixed(node: ChildNode): node is Declaration {
	return node.type === 'decl' && node.prop.toLowerCase() === 'backdrop-filter';
}

/**
 * 同じ宣言の並びに `backdrop-filter` と `-webkit-backdrop-filter` があるとき、`-webkit-` の方を前へ並べ替える。
 *
 * build の CSS の圧縮（lightningcss 1.33.0）は、2 つを同じ性質の別名として扱い、後に書いた方だけを残す
 * （lightningcss の issue #695）。`backdrop-filter` → `-webkit-backdrop-filter` の順に書くと `-webkit-` だけが残り、
 * `-webkit-backdrop-filter` を読まない Chromium（Chrome・Edge・Android）と Firefox ではぼかしが効かない。
 * `-webkit-` を前にすれば `backdrop-filter` が残る（build.target の Safari 18.2 も接頭辞なしで読む）。
 * 直し（lightningcss の PR #1259）が入った版に上げたら、このプラグインは外してよい。試しの「まだ落とす」が知らせる。
 */
export function postcssBackdropFilterOrder(): PostcssPlugin {
	return {
		postcssPlugin: 'hata-backdrop-filter-order',
		OnceExit(root) {
			const moves: [webkit: Declaration, firstUnprefixed: Declaration][] = [];
			root.walkDecls(/^-webkit-backdrop-filter$/i, (webkit) => {
				let firstUnprefixed: Declaration | undefined;
				for (let node = webkit.prev(); node != null; node = node.prev()) {
					if (isUnprefixed(node)) firstUnprefixed = node;
				}
				if (firstUnprefixed != null) moves.push([webkit, firstUnprefixed]);
			});
			// 歩きながら並べ替えると歩く順がずれるので、集めてから動かす。`-webkit-` どうしの順はそのまま。
			for (const [webkit, firstUnprefixed] of moves) {
				firstUnprefixed.before(webkit);
			}
		},
	};
}
