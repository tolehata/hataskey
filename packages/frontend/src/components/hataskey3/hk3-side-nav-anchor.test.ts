/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, it } from 'vitest';
import { computeSideNavAlignment } from './hk3-side-nav-anchor.js';

describe('computeSideNavAlignment', () => {
	it('scrolls down when the expanded item sits lower and the list can scroll that far', () => {
		expect(computeSideNavAlignment(0, 400, 190)).toEqual({ padTop: 0, padBottom: 0, scrollTop: 190 });
	});

	it('adds bottom space for the part the list cannot scroll', () => {
		expect(computeSideNavAlignment(0, 120, 190)).toEqual({ padTop: 0, padBottom: 70, scrollTop: 190 });
		expect(computeSideNavAlignment(0, 0, 50)).toEqual({ padTop: 0, padBottom: 50, scrollTop: 50 });
	});

	it('adds top space when the expanded item sits higher than the pointer', () => {
		expect(computeSideNavAlignment(0, 300, -80)).toEqual({ padTop: 80, padBottom: 0, scrollTop: 0 });
	});

	it('uses the current scroll first, then top space', () => {
		expect(computeSideNavAlignment(100, 300, -60)).toEqual({ padTop: 0, padBottom: 0, scrollTop: 40 });
		expect(computeSideNavAlignment(30, 300, -60)).toEqual({ padTop: 30, padBottom: 0, scrollTop: 0 });
	});

	it('leaves everything as is when already aligned', () => {
		expect(computeSideNavAlignment(0, 300, 0)).toEqual({ padTop: 0, padBottom: 0, scrollTop: 0 });
	});
});
