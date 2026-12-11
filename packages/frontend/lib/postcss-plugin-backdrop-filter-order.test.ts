/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import path from 'node:path';
import { transform } from 'lightningcss';
import { preprocessCSS, resolveConfig } from 'vite';
import type { ResolvedConfig, UserConfig } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';

const both = '.a{color:red;backdrop-filter:blur(24px) saturate(1.4);-webkit-backdrop-filter:blur(24px) saturate(1.4)}';

let config: UserConfig;
let resolved: ResolvedConfig;

beforeAll(async () => {
	const { getConfig } = await import('../vite.config.js');
	config = getConfig();
	resolved = await resolveConfig({ configFile: false, root: process.cwd(), css: config.css }, 'build', 'production');
});

/** vite.config の css の設定で、Vite の CSS の処理（postcss）を通す。 */
async function preprocess(css: string): Promise<string> {
	return (await preprocessCSS(css, path.resolve(process.cwd(), 'src/backdrop-filter-order.css'), resolved)).code;
}

// build.target（'chrome130'・'safari18.2' など）を、Vite と同じく lightningcss の targets（major << 16 | minor << 8）に直す。
function toLightningTargets(target: unknown): Record<string, number> {
	const targets: Record<string, number> = {};
	for (const t of Array.isArray(target) ? target : [target]) {
		const m = /^(chrome|edge|firefox|safari|ios|opera)(\d+)(?:\.(\d+))?/.exec(String(t));
		if (m) targets[m[1]] = (Number(m[2]) << 16) | (Number(m[3] ?? 0) << 8);
	}
	return targets;
}

/** build の CSS の圧縮（Vite の minifyCSS と同じく、css.lightningcss と build.target で lightningcss を通す）。 */
function minifyLikeBuild(css: string): string {
	const targets = toLightningTargets(config.build?.target);
	expect(Object.keys(targets).length).toBeGreaterThan(0);
	return transform({
		...config.css?.lightningcss,
		targets,
		filename: 'x.css',
		code: Buffer.from(css),
		minify: true,
	}).code.toString();
}

describe('postcss-plugin-backdrop-filter-order', () => {
	it('同じ規則の -webkit-backdrop-filter を、最初の backdrop-filter の前へ動かす', async () => {
		expect(await preprocess(both)).toBe('.a{color:red;-webkit-backdrop-filter:blur(24px) saturate(1.4);backdrop-filter:blur(24px) saturate(1.4)}');
		expect(await preprocess('.a{backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);color:red;-webkit-backdrop-filter:blur(8px)}'))
			.toBe('.a{-webkit-backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(4px);color:red}');
		expect(await preprocess('@media (min-width:1px){.a{backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}}'))
			.toBe('@media (min-width:1px){.a{-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}}');
	});

	it('もとから -webkit- が前の規則・片方だけの規則・入れ子の別の規則は触らない', async () => {
		for (const css of [
			'.a{-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}',
			'.a{backdrop-filter:blur(4px)}',
			'.a{-webkit-backdrop-filter:blur(4px)}',
			'.a{backdrop-filter:blur(4px);.b{-webkit-backdrop-filter:blur(4px)}}',
			'@supports (backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px)){.a{color:red}}',
		]) {
			expect(await preprocess(css)).toBe(css);
		}
	});

	it('build の圧縮のあとも backdrop-filter が残る', async () => {
		expect(minifyLikeBuild(await preprocess(both))).toBe('.a{color:red;backdrop-filter:blur(24px)saturate(1.4)}');
		// UI V の板の中で二重にぼかさないための上書き（ui/virtual/glass/glass-skin.scss）の形
		expect(minifyLikeBuild(await preprocess('.a{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}')))
			.toBe('.a{backdrop-filter:none!important}');
	});

	it('lightningcss はまだ、後ろの -webkit- だけを残す（落ちたら直った版なので、このプラグインを外せる）', () => {
		expect(minifyLikeBuild(both)).toBe('.a{color:red;-webkit-backdrop-filter:blur(24px)saturate(1.4)}');
	});
});
