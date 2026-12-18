/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { feedColor, feedName, isFeedUrl, mergeFeeds, splitFeeds } from './rss-feeds.js';
import type { Feed } from './rss-feeds.js';

const feed = (name: string, side = ''): Feed => ({ id: side + name, url: `https://${name}.example/feed`, name });
const urls = (feeds: readonly Feed[]) => feeds.map(({ url }) => url.slice(8, -13));

describe('まとめる', () => {
	test('UI S の順に続けてデッキを並べ、URL が同じなら 1 つにする', () => {
		const merged = mergeFeeds([feed('a', 'deck-'), feed('b', 'deck-')], [feed('c', 's-'), feed('a', 's-')]);
		expect(merged.map(({ id }) => id)).toEqual(['s-c', 's-a', 'deck-b']);
	});

	test('違うフィードが同じ id でも、一覧の id は重ならない', () => {
		const deck = [{ ...feed('a'), id: 'x' }];
		const s = [{ ...feed('b'), id: 'x' }];
		expect(new Set(mergeFeeds(deck, s).map(({ id }) => id)).size).toBe(2);
	});
});

describe('分ける', () => {
	const deck = ['a', 'b', 'c', 'd'].map(name => feed(name, 'deck-'));
	const s = ['e', 'f', 'g'].map(name => feed(name, 's-'));

	test('デッキ 4 件と UI S 3 件から 1 件消すと、残りの 6 件が元の側に残る', () => {
		const next = mergeFeeds(deck, s).filter(({ url }) => !url.includes('//b.'));
		expect(next).toHaveLength(6);
		const split = splitFeeds({ deck, s }, next);
		expect(split).toEqual({ deck: deck.filter(({ id }) => id !== 'deck-b'), s });
	});

	test('両方に入りきらなければ、変えた物と順番を、それぞれにある物だけに当てる', () => {
		const shared = { ...feed('a', 's-'), name: 'S での名前' };
		const before = { deck, s: [...s, shared] };
		const next = mergeFeeds(before.deck, before.s).map(other => urls([other])[0] === 'c' ? { ...other, name: '新しい名前', color: '#112233' } : other).toReversed();
		const split = splitFeeds(before, next);
		expect(urls(split.deck)).toEqual(['d', 'c', 'b', 'a']);
		expect(urls(split.s)).toEqual(['a', 'g', 'f', 'e']);
		expect(split.deck[1]).toEqual({ id: 'deck-c', url: deck[2].url, name: '新しい名前', color: '#112233' });
		// 変えていない物は、それぞれの名前と id のまま
		expect(split.deck[3]).toEqual(deck[0]);
		expect(split.s[0]).toEqual(shared);
	});

	test('両方にある物を消すと、両方から消える', () => {
		const before = { deck, s: [...s, feed('a', 's-')] };
		const split = splitFeeds(before, mergeFeeds(before.deck, before.s).filter(({ url }) => !url.includes('//a.')));
		expect([urls(split.deck), urls(split.s)]).toEqual([['b', 'c', 'd'], ['e', 'f', 'g']]);
	});

	test('同じ URL で名前と色が違う 2 件があり、別の 1 件の名前を変えても、両側の X は前のまま', () => {
		const x = { ...feed('x'), id: 'dx', name: 'ニュース', color: '#ff0000' };
		const sx = { ...feed('x'), id: 'sx', name: undefined, color: '#0000ff' };
		const before = { deck: [x, feed('y', 'deck-')], s: [sx, feed('y', 's-')] };
		const next = mergeFeeds(before.deck, before.s).map(other => urls([other])[0] === 'y' ? { ...other, name: '別の名前' } : other);
		const split = splitFeeds(before, next);
		expect(split.deck[0]).toEqual(x);
		expect(split.s[0]).toEqual(sx);
		expect(split.deck[1].name).toBe('別の名前');
		expect(split.s[1].name).toBe('別の名前');
	});

	test('見せる側に名前が無ければ、もう片方の名前を補う', () => {
		const merged = mergeFeeds([{ ...feed('x'), name: 'ニュース' }], [{ ...feed('x'), name: undefined }]);
		expect(merged[0].name).toBe('ニュース');
	});

	test('合わせて 3 件なら、足した物が両方に入る', () => {
		const before = { deck: [feed('a')], s: [feed('b')] };
		const split = splitFeeds(before, [...mergeFeeds(before.deck, before.s), feed('c')]);
		expect([urls(split.deck), urls(split.s)]).toEqual([['b', 'a', 'c'], ['b', 'a', 'c']]);
	});
});

test.each([
	['https://example.com/feed.xml', true],
	[' http://example.com/ ', true],
	['', false],
	['ftp://example.com/', false],
	['javascript:alert(1)', false],
	['https://user:pass@example.com/', false],
	['https://example.com/a b', false],
	[`https://example.com/${'a'.repeat(8192)}`, false],
])('フィードの URL: %.40s', (url, ok) => {
	expect(isFeedUrl(url)).toBe(ok);
});

test('名前は 100 字まで。空なら保存しない。色は #rrggbb だけ', () => {
	expect(feedName(` ${'あ'.repeat(120)} `)).toHaveLength(100);
	expect(feedName('  ')).toBeUndefined();
	expect([feedColor('#A1b2C3'), feedColor('red'), feedColor(undefined)]).toEqual(['#A1b2C3', '#4a9eff', '#4a9eff']);
});
