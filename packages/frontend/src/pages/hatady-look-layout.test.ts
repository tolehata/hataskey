/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

// 旗鯖fork(2026-11-26 段階8)：PC の新しいデザインの本文の寸法。テストの DOM は並べ方を計算しないので、決まりの文字で確かめる。
// 実機で見つけた2つ：根の高さを 100% にすると親に高さが無くて本文が 30px につぶれた／今の本文の最大幅 1280px が当たって左右に 29px ずつ寄った
describe('Hatady の PC の本文の寸法（キャンバス HatadyPC）', () => {
	const style = readFileSync(resolve(process.cwd(), 'src/pages/hatady.vue'), 'utf8').split('<style lang="scss" module>')[1] ?? '';
	const rule = (selector: string) => style.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')} \\{([^}]*)\\}`, 'u'))?.[1];

	test('根の高さは今までどおり 100cqh（PC の新しいデザインで 100% に上書きしない）', () => {
		// 陽性対照：今までの根の決まりは見つかる
		expect(rule('.root')).toContain('height: calc(100cqh - var(--MI-stickyTop, 0px));');
		const look = rule(".root[data-look-wide='true']");
		expect(look).toBeDefined();
		expect(look).not.toMatch(/(^|;|\s)height:/u);
	});

	test('本文は左右 28px の全幅（今の本文の最大幅 1280px と中央寄せは当てない）', () => {
		// 陽性対照：今の本文の最大幅の決まりは残っている（スマホとシェルの外の画面で使う）
		expect(rule('.main > :not([data-hy-page-leaf])')).toContain('max-width: 1280px;');
		expect(rule(".root[data-look-wide='true'] .main[data-look-tab] > :not([data-hy-page-leaf])")).toContain('max-width: none; margin-inline: 0;');
		expect(rule(".root[data-look-wide='true'] .main[data-look-tab]")).toContain('padding: 14px 28px');
	});

	// 利用者の指示（2026-11-26）：ホームの右の列（タイムライン）の下の端を、左の2列の下の端にそろえる
	test('ホームはひとつにスクロールし、右の列は左の中身で決まる行の高さいっぱい', () => {
		const home = readFileSync(resolve(process.cwd(), 'src/components/hatady/HatadyLookHome.vue'), 'utf8');
		const css = home.slice(home.indexOf('<style module>'));
		const homeRule = (selector: string) => css.split('\n').find(line => line.startsWith(`${selector} {`)) ?? '';
		expect(homeRule('.left')).not.toContain('overflow-y: auto');
		expect(homeRule('.home > :not(.left)')).toContain('height: 0; min-height: 100%;');
		expect(homeRule('.home')).toContain('flex: 1 0 auto;');
		expect(homeRule('.mid')).toContain('flex: 1 0 auto;');
		expect(homeRule('.midLeft > section:last-child')).toContain('flex: 1 0 auto;');
	});
});
