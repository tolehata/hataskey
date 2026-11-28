/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';

const api = vi.hoisted(() => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => api);
import {
	defaultHataCarousel, HATA_CAROUSEL_AUDIENCE_NAMES, HATA_CAROUSEL_AUDIENCES, hataCarouselAudienceUsesUsers, hataCarouselConfigProblem, hataCarouselHasButton, hataCarouselShowing, hataCarouselTimeLabel,
	hataIsoFromLocalInput, hataLocalInputValue, loadHataCarousel, newHataCarouselSlide, normalizeHataCarousel, normalizeHataCarouselConfig,
} from './hata-carousel.js';
import type { HataCarouselAdminSlide } from './hata-carousel.js';

const raw = (fields: Record<string, unknown> = {}) => ({
	id: 'a', on: true, kind: 'info', kicker: 'INFORMATION', title: 'メンテナンスします。', button: 'くわしく', link: '/announcements',
	bg: 'solid', image: null, color: '#22304A', pos: 'left', blur: 0, start: null, end: null, audience: 'all', ...fields,
});

describe('carousel values', () => {
	test('broken values fall back so the window never breaks', () => {
		expect(normalizeHataCarousel(null)).toEqual(defaultHataCarousel());
		const result = normalizeHataCarousel({
			settings: { interval: 1, transition: 'zoom', dots: false },
			greeting: { bg: 'video', blur: 99, image: 'javascript:alert(1)' },
			slides: [raw({ link: 'javascript:alert(1)', color: 'red;x' }), raw(), raw({ id: 'b', title: '' }), raw({ id: 'c/../x' })],
		});
		expect(result.settings).toMatchObject({ interval: 3, transition: 'slide', dots: false });
		expect(result.greeting).toMatchObject({ bg: 'tree', blur: 24, image: null });
		expect(result.slides).toHaveLength(1);
		expect(result.slides[0]).toMatchObject({ id: 'a', link: '', color: '#22304A' });
		// 利用者向けの形には下書き・見せる人を残さない
		expect(result.slides[0]).not.toHaveProperty('on');
		expect(normalizeHataCarouselConfig({ slides: [raw({ on: false, audience: 'new' })] }).slides[0]).toMatchObject({ on: false, audience: 'new' });
	});

	test('shows a slide from its start until (not including) its end', () => {
		const s = normalizeHataCarousel({ slides: [raw({ start: '2026-11-15T00:00:00.000Z', end: '2026-11-20T04:00:00.000Z' })] }).slides;
		expect(hataCarouselShowing(s, new Date('2026-11-14T23:59:59.999Z'))).toHaveLength(0);
		expect(hataCarouselShowing(s, new Date('2026-11-15T00:00:00.000Z'))).toHaveLength(1);
		expect(hataCarouselShowing(s, new Date('2026-11-20T03:59:59.999Z'))).toHaveLength(1);
		expect(hataCarouselShowing(s, new Date('2026-11-20T04:00:00.000Z'))).toHaveLength(0);
	});

	test('a button needs words and a link', () => {
		expect(hataCarouselHasButton({ button: 'くわしく', link: '/a' })).toBe(true);
		expect(hataCarouselHasButton({ button: ' ', link: '/a' })).toBe(false);
		expect(hataCarouselHasButton({ button: 'くわしく', link: '' })).toBe(false);
	});

	test('loads through the home endpoint', async () => {
		api.misskeyApi.mockResolvedValueOnce({ settings: { interval: 5 }, greeting: {}, slides: [raw()] });
		const result = await loadHataCarousel();
		expect(api.misskeyApi).toHaveBeenCalledWith('hata/hatagoes/carousel/show', {});
		expect(result.settings.interval).toBe(5);
		expect(result.slides.map(s => s.id)).toEqual(['a']);
	});
});

describe('control panel helpers', () => {
	test('datetime-local values round-trip through the stored ISO string in local time', () => {
		const iso = hataIsoFromLocalInput('2026-11-20T04:00')!;
		expect(new Date(iso).getHours()).toBe(4);
		expect(hataLocalInputValue(iso)).toBe('2026-11-20T04:00');
		expect(hataIsoFromLocalInput('')).toBeNull();
		expect(hataLocalInputValue(null)).toBe('');
	});

	test('time labels drop the year only within this year', () => {
		const now = new Date(2026, 10, 16);
		expect(hataCarouselTimeLabel(new Date(2026, 10, 20, 4, 0).toISOString(), now)).toBe('11/20 04:00');
		expect(hataCarouselTimeLabel(new Date(2027, 0, 2, 9, 5).toISOString(), now)).toBe('2027/1/2 09:05');
	});

	test('a new slide starts hidden with an id no other slide has', () => {
		const existing: HataCarouselAdminSlide[] = [];
		for (let i = 0; i < 20; i++) existing.push(newHataCarouselSlide(existing));
		expect(new Set(existing.map(s => s.id)).size).toBe(20);
		expect(existing.every(s => /^[A-Za-z0-9_-]{1,32}$/.test(s.id) && s.on === false)).toBe(true);
	});

	test('problems the admin must fix before saving', () => {
		const config = normalizeHataCarouselConfig({ slides: [raw()] });
		expect(hataCarouselConfigProblem(config)).toBeNull();
		expect(hataCarouselConfigProblem({ ...config, slides: [{ ...config.slides[0], title: ' ' }] })).toBe('2枚目の見出しが空です');
		expect(hataCarouselConfigProblem({ ...config, slides: [{ ...config.slides[0], link: 'javascript:alert(1)' }] })).toContain('ボタンのリンク');
		expect(hataCarouselConfigProblem({ ...config, slides: [{ ...config.slides[0], start: '2026-11-20T00:00:00.000Z', end: '2026-11-19T00:00:00.000Z' }] })).toContain('見せおわり');
	});

	// 旗鯖fork(2026-11-29 利用者の指示): 見せる人の出し分け（新規・支援者・選んだ人たち、それぞれ「だけ」と「以外」）
	test('audiences and chosen users survive the control panel round trip, and never reach the visitor form', () => {
		expect(HATA_CAROUSEL_AUDIENCES).toEqual(['all', 'new', 'notNew', 'supporter', 'notSupporter', 'users', 'notUsers']);
		expect(Object.keys(HATA_CAROUSEL_AUDIENCE_NAMES)).toEqual([...HATA_CAROUSEL_AUDIENCES]);
		for (const audience of HATA_CAROUSEL_AUDIENCES) {
			expect(normalizeHataCarouselConfig({ slides: [raw({ audience, userIds: ['aoi', 'nagisa'] })] }).slides[0]).toMatchObject({ audience, userIds: ['aoi', 'nagisa'] });
		}
		// 古い保存値には人の一覧が無い。知らない見せる人は「全員」に、形の崩れた ID・重なりは捨てる
		expect(normalizeHataCarouselConfig({ slides: [raw()] }).slides[0].userIds).toEqual([]);
		expect(normalizeHataCarouselConfig({ slides: [raw({ audience: 'everyone', userIds: ['aoi', 'aoi', '../x', 5] })] }).slides[0]).toMatchObject({ audience: 'all', userIds: ['aoi'] });
		expect(normalizeHataCarousel({ slides: [raw({ audience: 'users', userIds: ['aoi'] })] }).slides[0]).not.toHaveProperty('userIds');
		expect(newHataCarouselSlide([])).toMatchObject({ audience: 'all', userIds: [] });
		expect([hataCarouselAudienceUsesUsers('users'), hataCarouselAudienceUsesUsers('notUsers'), hataCarouselAudienceUsesUsers('supporter')]).toEqual([true, true, false]);
	});

	test('"only the chosen users" needs at least one user before saving', () => {
		const config = normalizeHataCarouselConfig({ slides: [raw({ audience: 'users' })] });
		expect(hataCarouselConfigProblem(config)).toContain('1人も選ばれていません');
		expect(hataCarouselConfigProblem(normalizeHataCarouselConfig({ slides: [raw({ audience: 'users', userIds: ['aoi'] })] }))).toBeNull();
		// 「選んだ人たち以外」で誰も選んでいないのは、全員に見せるのと同じなので止めない
		expect(hataCarouselConfigProblem(normalizeHataCarouselConfig({ slides: [raw({ audience: 'notUsers' })] }))).toBeNull();
	});
});
