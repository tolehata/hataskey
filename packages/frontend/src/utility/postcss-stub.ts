/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: postcss の代わり（vite.config.ts の alias で差し替える）。
// 画面で postcss を連れてくるのは sanitize-html だけで、使うのは「許した style 属性の中身を調べる」所だけ。
// sanitize-server-description.ts は style を許していないので、呼ばれない。
// 呼ばれたときは投げる。sanitize-html はそれを受けて style 属性ごと捨てるので、調べないまま通すことはない。

export function parse(): never {
	throw new Error('postcss is not bundled');
}

export default { parse };
