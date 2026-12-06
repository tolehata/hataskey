/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

// 旗鯖fork(2026-12-04): 窓 1000px（左の列 590px）の PC の並びで、やれることのタイルが 100px まで縮み、名前が1字ずつ縦に折れていた
// （「COLLECTI / ON」「活/動/を/記/録」）。軌跡の数字の見出しも「今…」に切れていた。
// テストの DOM は並べ方を計算しないので、決まりの文字を読み、そこから出る左の列の中の幅を、左の列の幅ごとに確かめる。
// 文字の幅は本物の画面（ja-JP、LINE Seed JP 15px 太字・Righteous 12px）で測った値。

const source = readFileSync(resolve(process.cwd(), 'src/components/hatady/HatadyLookHome.vue'), 'utf8');
const css = source.slice(source.indexOf('<style module>'));

/** 字下げの無い1行の決まり（このファイルは1つの決まりを1行に書く） */
function rule(selector: string): string {
	const line = css.split('\n').find(text => text.startsWith(`${selector} {`));
	if (line == null) throw new Error(`決まりが見つからない: ${selector}`);
	return line;
}

function px(text: string, name: string): number {
	const found = text.match(new RegExp(`(?:^|[;{\\s])${name}: (\\d+(?:\\.\\d+)?)px`, 'u'));
	if (found == null) throw new Error(`${name} が見つからない: ${text}`);
	return Number(found[1]);
}

/** padding の左右（上 右 下 左 の書き方をすべて受ける） */
function paddingX(text: string): { left: number; right: number } {
	const found = text.match(/(?:^|[;{\s])padding: ([^;]+);/u);
	if (found == null) throw new Error(`padding が見つからない: ${text}`);
	const sides = found[1].trim().split(/\s+/u).map(value => Number.parseFloat(value));
	const right = sides[1] ?? sides[0];
	return { left: sides[3] ?? right, right };
}

/** 左の列の入れ物で切り替える決まり（狭いほど後ろに書き、後ろが勝つ） */
const blocks = [...css.matchAll(/@container hatady-look-left \(max-width: (\d+)px\) \{\n([\s\S]*?)\n\}/gu)].map(found => ({ max: Number(found[1]), body: found[2] }));

const mid = rule('.mid');
const midColumns = mid.match(/grid-template-columns: minmax\((\d+)px, ([\d.]+)fr\) minmax\(0, ([\d.]+)fr\)/u);
const canPad = paddingX(rule('.canCard'));
/** カードとタイルの枠線（左右に1本ずつ） */
const cardBorder = px(rule('.card'), 'border');
const tilePad = paddingX(rule('.can'));
const tileBorder = px(rule('.can'), 'border');
const tileGap = px(rule('.canGrid'), 'gap');
const goWidth = px(rule('.canGo'), 'width');
const labelGap = px(rule('.canLabel'), 'gap');
const trailPad = paddingX(rule('.trailRow'));
const trailLabel = px(rule('.trailLabel'), 'width');
const trailHeadGap = px(rule('.trailHead'), 'gap');
const statGap = px(rule('.trailStats'), 'gap');

/** 測った文字の幅（px） */
const WIDEST_EN = 82.1; // COLLECTION
const LABEL_TWO_LINES = 60; // 本・作品を追加 の前半「本・作品」。これより狭いと3行以上に折れる
const LABEL_ONE_LINE = 89.6; // 記録をさがす（本・作品を追加 のほかでいちばん長い名前）
const WIDEST_STAT = 72; // 今月の記録日（1行・はみ出すと … で切れる）
/** やったことの列の最小（種類のピル・題名・返信とリアクションの数が並ぶ幅） */
const DONE_MIN = 320;

type Fit = { stacked: boolean; canColumn: number; doneColumn: number; tiles: number; arrow: boolean; trailStacked: boolean };

/** 左の列の幅 left のときの、やれること・軌跡の列の幅と、タイルの並べ方 */
function fit(left: number): Fit {
	const active = blocks.filter(block => left <= block.max);
	const last = (pattern: RegExp) => active.filter(block => pattern.test(block.body)).at(-1)?.body;
	const stacked = active.some(block => /\.mid \{ grid-template-columns: minmax\(0, 1fr\); \}/u.test(block.body));
	const gap = px(mid, 'gap');
	const [min, canFr, doneFr] = midColumns == null ? [0, 0.95, 1.25] : [Number(midColumns[1]), Number(midColumns[2]), Number(midColumns[3])];
	const canColumn = stacked ? left : Math.max(min, (left - gap) * canFr / (canFr + doneFr));
	const doneColumn = stacked ? left : left - gap - canColumn;
	const grid = last(/\.canGrid \{/u)?.match(/\.canGrid \{ grid-template-columns: ([^;]+);/u)?.[1] ?? 'repeat(2, minmax(0, 1fr))';
	const tiles = grid === 'minmax(0, 1fr)' ? 1 : Number(grid.match(/^repeat\((\d+),/u)?.[1]);
	const arrow = !active.some(block => /\.canGo \{ display: none; \}/u.test(block.body));
	const trailStacked = active.some(block => /\.trailHead \{ flex-direction: column;/u.test(block.body));
	return { stacked, canColumn, doneColumn, tiles, arrow, trailStacked };
}

function tileWidths(left: number): { content: number; label: number } {
	const f = fit(left);
	const tile = (f.canColumn - cardBorder * 2 - canPad.left - canPad.right - tileGap * (f.tiles - 1)) / f.tiles;
	const content = tile - tileBorder * 2 - tilePad.left - tilePad.right;
	return { content, label: f.arrow ? content - goWidth - labelGap : content };
}

function statWidth(left: number): number {
	const f = fit(left);
	const row = f.canColumn - cardBorder * 2 - canPad.left - canPad.right - trailPad.left - trailPad.right;
	const stats = f.trailStacked ? row : row - trailLabel - trailHeadGap;
	return (stats - statGap * 2) / 3;
}

/** PC の並びで左の列がとりうる幅（窓 851px 未満はスマホの並び。デッキの全画面の窓はそれより狭くなることがある） */
const LEFTS = Array.from({ length: 1600 - 300 + 1 }, (_, index) => 300 + index);

describe('Hatady のホーム（PC）の左の列は、どの幅でも字が1字ずつ折れない', () => {
	test('陽性対照：決まりの文字を読めている', () => {
		expect(midColumns).not.toBeNull();
		expect([canPad.left, canPad.right, cardBorder, tilePad.left, tilePad.right, tileBorder, tileGap, goWidth, labelGap, trailPad.left, trailLabel, trailHeadGap, statGap]).not.toContain(Number.NaN);
		expect(blocks.length).toBeGreaterThan(0);
		// キャンバス（窓 1440px・左の列 965px）は今までどおり：まん中の2列・タイルは1段に2枚・矢印あり
		expect(fit(965)).toMatchObject({ stacked: false, tiles: 2, arrow: true, trailStacked: false });
		expect(fit(965).canColumn).toBeCloseTo((965 - 14) * 0.95 / 2.2, 1);
	});

	test('窓 1000px（左の列 590px）では、やれること → 軌跡 → やったこと を1列に積み、タイルは1段に3枚', () => {
		expect(fit(590)).toMatchObject({ stacked: true, tiles: 3, arrow: true });
		// 本物の画面で 177px のタイル：記録をさがす までは1行、本・作品を追加（105px）だけ2行
		expect(tileWidths(590).label).toBeGreaterThanOrEqual(LABEL_ONE_LINE);
	});

	test('タイルの段の高さはそろえる（名前が2行のタイルがある段だけ高くしない）', () => {
		expect(rule('.canGrid')).toContain('grid-auto-rows: minmax(92px, 1fr);');
	});

	test('やれることのタイル：英字の見出しは1行、名前は2行まで', () => {
		const bad = LEFTS.filter(left => { const { content, label } = tileWidths(left); return content < WIDEST_EN || label < LABEL_TWO_LINES; });
		expect(bad).toEqual([]);
	});

	test('軌跡の数字の見出し（今月の記録日）が切れない', () => {
		expect(LEFTS.filter(left => statWidth(left) < WIDEST_STAT)).toEqual([]);
	});

	test('まん中の2列のときは、本・作品を追加 のほかの名前は1行に入る', () => {
		expect(LEFTS.filter(left => !fit(left).stacked && tileWidths(left).label < LABEL_ONE_LINE)).toEqual([]);
	});

	test('まん中の2列のときは、やったことの列も細くしすぎない', () => {
		expect(LEFTS.filter(left => !fit(left).stacked && fit(left).doneColumn < DONE_MIN)).toEqual([]);
	});

	test('入れ物は PC の左の列だけ（スマホは左の列が display: contents で並べ替えるので、入れ物にしない）', () => {
		expect(rule('.home[data-layout=\'desktop\'] > .left')).toContain('container: hatady-look-left / inline-size;');
		expect(rule('.left')).not.toContain('container');
		expect(rule('.home[data-layout=\'mobile\'] :is(.left, .mid, .midLeft)')).toContain('display: contents;');
	});
});
