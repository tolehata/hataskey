/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
import { defaultHataSupportColumn, hataAppsExtrasProblem, hataAppsTextLines, hataCommunityIcon, newHataAppsSlide, normalizeHataAppsExtras } from './hata-apps-carousel.js';

describe('Apps carousel and the home support column (Hatask integration step 4)', () => {
	test('reads broken values safely and keeps only known apps and outside links', () => {
		expect(normalizeHataAppsExtras(null)).toEqual({ apps: [], support: defaultHataSupportColumn() });
		const extras = normalizeHataAppsExtras({
			apps: [
				{ id: 'r', app: 'hatask.recipe', text: '今夜のごはん。', color: 'green', shape: 'circle' },
				{ id: 'x', app: 'unknown', text: 'x', color: 'green', shape: 'circle' },
				{ id: 'r', app: 'hatask.todo', text: 'dup', color: 'green', shape: 'circle' },
				{ id: 'q', app: 'hatask.mood', text: 'きもち。', color: 'pink', shape: 'star' },
			],
			support: { visible: true, community: [{ label: 'Discord', url: 'https://discord.gg/a' }, { label: 'local', url: '/announcements' }, { label: 'js', url: 'javascript:alert(1)' }] },
		});
		expect(extras.apps.map(slide => [slide.id, slide.color, slide.shape])).toEqual([['r', 'green', 'circle'], ['q', 'green', 'circle']]);
		expect(extras.support).toEqual({ visible: true, community: [{ label: 'Discord', url: 'https://discord.gg/a' }], showStatus: true, benefitsButton: true });
	});

	test('breaks the intro text after 、 and 。 like the canvas', () => {
		expect(hataAppsTextLines('今夜のごはん、みんなのレシピから。')).toEqual(['今夜のごはん、', 'みんなのレシピから。']);
		expect(hataAppsTextLines('ひとこと')).toEqual(['ひとこと']);
	});

	test('picks a brand icon for known community sites and a globe otherwise', () => {
		expect(hataCommunityIcon('https://discord.gg/abc')).toBe('ti ti-brand-discord');
		expect(hataCommunityIcon('https://example.fanbox.cc/')).toBe('ti ti-heart-handshake');
		expect(hataCommunityIcon('https://example.org/')).toBe('ti ti-world');
		expect(hataCommunityIcon('not a url')).toBe('ti ti-world');
	});

	test('checks what the server would refuse before saving', () => {
		const ok = { apps: [newHataAppsSlide([])], support: { ...defaultHataSupportColumn(), community: [{ label: 'Discord', url: 'https://discord.gg/a' }] } };
		expect(hataAppsExtrasProblem(ok)).toBeNull();
		expect(newHataAppsSlide([{ id: 'app1' }, { id: 'app2' }]).id).toBe('app3');
		expect(hataAppsExtrasProblem({ ...ok, apps: [{ ...ok.apps[0], text: ' ' }] })).toBe('紹介文が空のスライドがあります。');
		expect(hataAppsExtrasProblem({ ...ok, support: { ...ok.support, community: [{ label: '', url: 'https://discord.gg/a' }] } })).toBe('コミュニティの名前が空です。');
		expect(hataAppsExtrasProblem({ ...ok, support: { ...ok.support, community: [{ label: 'x', url: '/local' }] } })).toBe('コミュニティのアドレスは http(s) で始まるものにしてください。');
	});
});
