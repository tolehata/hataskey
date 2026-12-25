/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

type ManifestChunk = { file?: string | null; src?: string; css?: string[]; imports?: string[] };
export type ViteManifest = Record<string, ManifestChunk>;

export type FrontendPreload = {
	/** どの UI でも要る JS（scripts/ を除いた名前。言語ごとのフォルダーの下にある） */
	js: string[];
	/** UI ごとに足りない JS と CSS */
	ui: Record<string, { js: string[]; css: string[] }>;
};

const ENTRY = 'src/_boot_.ts';
const SCRIPTS = 'scripts/';

/** boot/main-boot.ts が UI の値から選ぶ部品 */
const UI_ROOTS: Record<string, string> = {
	simple: 'src/ui/simple.vue',
	hataskey3: 'src/ui/hataskey3.vue',
	code: 'src/ui/code.vue',
	deck: 'src/ui/deck.vue',
	default: 'src/ui/universal.vue',
	visitor: 'src/ui/visitor.vue',
	virtual: 'src/ui/virtual.vue',
};

/** key から静的な import をたどって届く塊 */
function reachable(manifest: ViteManifest, key: string): Set<string> {
	const seen = new Set<string>();
	const stack = [key];
	while (stack.length > 0) {
		const id = stack.pop()!;
		if (seen.has(id) || manifest[id] == null) continue;
		seen.add(id);
		stack.push(...(manifest[id].imports ?? []));
	}
	return seen;
}

function scripts(manifest: ViteManifest, ids: Iterable<string>): string[] {
	return Array.from(ids, id => manifest[id].file)
		.filter(file => file != null && file.startsWith(SCRIPTS) && file.endsWith('.js'))
		.map(file => file!.slice(SCRIPTS.length));
}

/** 旗鯖fork: 起動のはじめにまとめて頼むファイルを、build の manifest から調べる。manifest が無い（開発時）なら空 */
export function collectVitePreload(manifest: ViteManifest): FrontendPreload {
	const common = reachable(manifest, ENTRY);
	const commonCss = new Set(Array.from(common).flatMap(id => manifest[id].css ?? []));
	const ui: FrontendPreload['ui'] = {};
	for (const [name, root] of Object.entries(UI_ROOTS)) {
		const extra = Array.from(reachable(manifest, root)).filter(id => !common.has(id));
		if (extra.length === 0) continue;
		ui[name] = {
			js: scripts(manifest, extra),
			css: Array.from(new Set(extra.flatMap(id => manifest[id].css ?? []))).filter(css => !commonCss.has(css)),
		};
	}
	return { js: scripts(manifest, common), ui };
}

/** _boot_.ts が import() で待つアイコンの CSS（manifest には、frontend から見た元のファイルの場所で載る） */
const ICON_CSS = 'icons-subsetter/built/tabler-icons-frontend.css';

/**
 * 旗鯖fork: アイコンの CSS を HTML の link に出せるよう、build 後の名前を調べる。
 * 同じ link が HTML にあれば、Vite の import() は取りに行かずに先へ進む。見つからなければ空（frontend が今までどおり自分で読む）
 */
export function collectIconCss(manifest: ViteManifest): string[] {
	const css = new Set<string>();
	for (const [key, chunk] of Object.entries(manifest)) {
		if (!key.endsWith(ICON_CSS) && !chunk.src?.endsWith(ICON_CSS)) continue;
		for (const file of [chunk.file, ...(chunk.css ?? [])]) {
			if (file?.endsWith('.css')) css.add(file);
		}
	}
	return Array.from(css);
}
