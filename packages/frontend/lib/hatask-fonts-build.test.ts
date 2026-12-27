/* SPDX-License-Identifier: AGPL-3.0-only */
// @vitest-environment node
// 同梱の日本語の書体は、字の範囲ごとの塊に分けてある。範囲・ファイル・読み込みの 3 つが食い違うと、字が欠けるか、丸ごと読み直しになる
import fs from 'node:fs';
import path from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import * as sass from 'sass';
import { describe, expect, test } from 'vitest';

const root = process.cwd();
const fonts = path.resolve(root, 'assets/fonts');

type Face = { family: string; weight: string; file: string; codes: number[] | null };

function parseRange(range: string): number[] {
	return range.split(',').flatMap(part => {
		const [from, to] = part.trim().slice(2).split('-').map(hex => parseInt(hex, 16));
		return Array.from({ length: (to ?? from) - from + 1 }, (_, i) => from + i);
	});
}

function facesOf(file: string): Face[] {
	const css = sass.compile(path.resolve(root, 'src', file)).css;
	return Array.from(css.matchAll(/@font-face \{([^}]+)\}/gu), ([, body]) => {
		const value = (name: string) => new RegExp(`${name}: ([^;]+);`, 'u').exec(body)?.[1];
		const range = value('unicode-range');
		return {
			family: value('font-family')!.replace(/["']/gu, ''),
			weight: value('font-weight')!,
			file: /url\(["']?\/client-assets\/([^"')]+)/u.exec(body)![1],
			codes: range == null ? null : parseRange(range),
		};
	});
}

/** woff2 に入っている字 */
function charactersOf(file: string): Set<number> {
	const woff2 = fs.readFileSync(file);
	expect(woff2.toString('ascii', 0, 4)).toBe('wOF2');
	let at = 48;
	const length = () => {
		let value = 0;
		for (;;) {
			const byte = woff2[at++];
			value = value * 128 + (byte & 127);
			if (byte < 128) return value;
		}
	};
	let offset = 0;
	let cmapAt = -1;
	for (let i = 0; i < woff2.readUInt16BE(12); i++) {
		const flags = woff2[at++];
		const tag = flags & 63;
		if (tag === 63) at += 4;
		const original = length();
		// glyf(10)・loca(11) は、版 3 のほかは変形して入っている
		const transformed = tag === 10 || tag === 11 ? flags >> 6 !== 3 : flags >> 6 !== 0;
		if (tag === 0) cmapAt = offset;
		offset += transformed ? length() : original;
	}
	const cmap = brotliDecompressSync(woff2.subarray(at, at + woff2.readUInt32BE(20))).subarray(cmapAt);
	const codes = new Set<number>();
	for (let i = 0; i < cmap.readUInt16BE(2); i++) {
		const table = cmap.readUInt32BE(8 + i * 8);
		const format = cmap.readUInt16BE(table);
		if (format === 4) {
			const size = cmap.readUInt16BE(table + 6);
			for (let segment = 0; segment < size; segment += 2) {
				const end = cmap.readUInt16BE(table + 14 + segment);
				const start = cmap.readUInt16BE(table + 16 + size + segment);
				const delta = cmap.readUInt16BE(table + 16 + size * 2 + segment);
				const rangeAt = table + 16 + size * 3 + segment;
				const range = cmap.readUInt16BE(rangeAt);
				for (let code = start; code <= end && code < 0xffff; code++) {
					const glyph = range === 0 ? (code + delta) & 0xffff : cmap.readUInt16BE(rangeAt + range + (code - start) * 2);
					if (glyph !== 0) codes.add(code);
				}
			}
		} else if (format === 12) {
			for (let group = 0; group < cmap.readUInt32BE(table + 12); group++) {
				const entry = table + 16 + group * 12;
				for (let code = cmap.readUInt32BE(entry); code <= cmap.readUInt32BE(entry + 4); code++) codes.add(code);
			}
		}
	}
	return codes;
}

function sources(directory: string): string[] {
	return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
		const file = path.join(directory, entry.name);
		if (entry.isDirectory()) return sources(file);
		return /\.(?:vue|ts|css|scss)$/u.test(entry.name) && !entry.name.endsWith('.test.ts') ? [file] : [];
	});
}

describe('分けた日本語の書体', () => {
	const hatask = facesOf('components/hatask/hatask-fonts.scss');
	const split = Map.groupBy(hatask.filter(face => /^fonts\/(?:zkgn|zmg|shippori|zkga)/u.test(face.file)), face => `${face.family} ${face.weight}`);

	// 分ける前の日本語のファイルにあった字の数
	test.each([
		['Zen Kaku Gothic New 400', 6872], ['Zen Kaku Gothic New 500', 6872], ['Zen Kaku Gothic New 700', 6872, 'zkgn-jp-700'],
		['Zen Maru Gothic 700', 6875, 'zmg-jp-700'], ['Zen Maru Gothic 900', 6875],
		['Shippori Mincho B1 700', 6881], ['Shippori Mincho B1 800', 6881],
		['Zen Kaku Gothic Antique 700', 6872], ['Zen Kaku Gothic Antique 900', 6872],
	])('%s は、分ける前の字をすべて、ちょうど 1 つの範囲に持つ', (name, count, original) => {
		const faces = split.get(name)!;
		expect(faces).toHaveLength(71);
		const codes = faces.flatMap(face => face.codes!);
		expect(new Set(codes).size).toBe(codes.length);
		const covered = new Set<number>();
		for (const face of faces) {
			const inFile = charactersOf(path.resolve(root, 'assets', face.file));
			for (const code of face.codes!) if (inFile.has(code)) covered.add(code);
		}
		expect(covered.size).toBe(count);
		if (original) expect([...charactersOf(path.resolve(fonts, `${original}.woff2`))].filter(code => !covered.has(code))).toEqual([]);
	});

	test.each([
		'components/hatask/hatask-fonts.scss', 'components/hatady-fonts.scss', 'pages/welcome-peek/welcome-peek-fonts.scss',
		'pages/sponge-studio/studio.scss', 'components/hatakyu/hata-kyu-look.scss',
	])('%s が指すファイルはすべてある。CSS に埋め込まれる小さな物は無い', file => {
		const faces = facesOf(file);
		expect(faces.length).toBeGreaterThan(70);
		for (const face of faces) expect(fs.statSync(path.resolve(root, 'assets', face.file)).size, face.file).toBeGreaterThan(4096);
	});

	test('ハタキュの丸ゴシックは、日本語の字だけに当てる', () => {
		const faces = facesOf('components/hatakyu/hata-kyu-look.scss');
		expect(faces.every(face => face.family === 'HataKyu Maru')).toBe(true);
		for (const code of faces.flatMap(face => face.codes!)) {
			expect((code >= 0x3000 && code <= 0x30ff) || (code >= 0x3400 && code <= 0x9fff) || (code >= 0xff00 && code <= 0xffef), code.toString(16)).toBe(true);
		}
	});
});

describe('書体の宣言は 1 か所にまとめる', () => {
	const files = sources(path.resolve(root, 'src')).map(file => ({ name: path.relative(path.resolve(root, 'src'), file), text: fs.readFileSync(file, 'utf8') }));
	const importing = (pattern: RegExp) => files.filter(file => /\.(?:vue|ts)$/u.test(file.name) && pattern.test(file.text));

	test('hatask-fonts.scss は script で読む。<style> で読むと、部品ごとの CSS に写しが入る', () => {
		expect(files.filter(file => /@(?:use|import)[^;]*hatask-fonts|<style[^>]*hatask-fonts/u.test(file.text)).map(file => file.name)).toEqual([]);
		expect(importing(/^import '[^']*hatask-fonts\.scss';$/mu).length).toBeGreaterThan(10);
	});

	test('hatady-ui.css を読む部品は、書体の宣言もいっしょに読む', () => {
		const users = importing(/^import '[^']*(?:hatady-ui|hatafeed-ui|concrnt-ui)\.css';$/mu);
		expect(users.length).toBeGreaterThan(10);
		expect(users.filter(file => !file.text.includes("import '@/components/hatady-fonts.scss';") && !file.text.includes("import('@/components/hatady-fonts.scss')")).map(file => file.name)).toEqual([]);
	});

	test('無くなったファイルを指していない', () => {
		const paths = files.flatMap(file => Array.from(file.text.matchAll(/\/client-assets\/(fonts\/[\w./-]+\.woff2)/gu), match => match[1]));
		expect(paths.length).toBeGreaterThan(5);
		expect(paths.filter(file => !fs.existsSync(path.resolve(root, 'assets', file)))).toEqual([]);
	});
});
