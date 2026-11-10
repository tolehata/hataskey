/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { HatagoesRitual } from '@/utility/hatagoes-home-v3.js';

export const HATAGOES_HOME_WORKSPACE_HEIGHT = { roomy: 204, compact: 192 } as const;
const WORKSPACE_CLEARANCE = 16;

export type HatagoesHomeOverviewDaily = {
	greeting: string;
	date: string;
	time?: string;
	count: number | null;
	streak: number;
	known: boolean;
	status?: 'loading' | 'ready' | 'error';
};

export type HatagoesHomeOverviewRitual = {
	id: HatagoesRitual;
	label: string;
	summary: string;
	icon: string;
	done: boolean;
	path: string;
	order?: number;
};

export type HatagoesHomeOverviewCard = {
	id: string;
	label: string;
	summary: string;
	detail?: string;
	icon: string;
	path: string;
	order?: number;
	status?: 'loading' | 'ready' | 'error';
	unavailable?: boolean;
};

export type HatagoesHomeOverviewRow =
	| { id: string; daily: true; cards: [] }
	| { id: string; daily: false; cards: HatagoesHomeOverviewCard[] };

/** Pair neighboring destinations without changing their visible order. */
export function hatagoesHomeOverviewRows(daily: boolean, dailyOrder: number, rituals: readonly HatagoesHomeOverviewRitual[], cards: readonly HatagoesHomeOverviewCard[]): HatagoesHomeOverviewRow[] {
	const entries = [
		...(daily ? [{ id: 'daily', order: dailyOrder, daily: true as const }] : rituals.map(ritual => ({ ...ritual, daily: false as const }))),
		...cards.map(card => ({ ...card, daily: false as const })),
	].sort((left, right) => (left.order ?? 0) - (right.order ?? 0));
	const rows: HatagoesHomeOverviewRow[] = [];
	for (const entry of entries) {
		if (entry.daily) rows.push({ id: entry.id, daily: true, cards: [] });
		else {
			const previous = rows.at(-1);
			if (previous && !previous.daily && previous.cards.length === 1) previous.cards.push(entry);
			else rows.push({ id: entry.id, daily: false, cards: [entry] });
		}
	}
	return rows;
}

/** Minimum blocks are paired with the component's CSS, including 44px controls. */
export function hatagoesHomeOverviewLayout(width: number, height: number, rows: readonly HatagoesHomeOverviewRow[], recordCount = 2, hasWorkspace = false) {
	const desktop = width >= 960;
	const narrow = width < 640;
	const recordRowsHeight = recordCount === 0 ? 0 : narrow && recordCount > 1 ? 156 : 80;
	const hasDaily = rows.some(row => row.daily);
	const separateRecord = !hasDaily && rows.some(row => row.cards.some(card => ['mood', 'meal', 'todo', 'water', 'reading'].includes(card.id)));
	const candidates = [
		{ density: 'roomy', daily: 172 + recordRowsHeight, record: 18 + recordRowsHeight, card: 56, gap: 12, launcher: desktop ? 158 : 220 },
		{ density: 'compact', daily: 144 + recordRowsHeight, record: 18 + recordRowsHeight, card: 48, gap: 8, launcher: desktop ? 142 : 180 },
		{ density: 'short', daily: 120 + recordRowsHeight, record: 18 + recordRowsHeight, card: 46, gap: 6, launcher: desktop ? 140 : 92 },
	] as const;
	const required = (candidate: typeof candidates[number]) => candidate.launcher + (separateRecord ? candidate.record + candidate.gap : 0) + rows.reduce((total, row) => total + (row.daily ? candidate.daily : narrow && hasDaily ? row.cards.length * candidate.card + (row.cards.length - 1) * candidate.gap : candidate.card), 0) + rows.length * candidate.gap;
	const workspaceHeight = (candidate: typeof candidates[number]) => candidate.density === 'roomy' ? HATAGOES_HOME_WORKSPACE_HEIGHT.roomy : HATAGOES_HOME_WORKSPACE_HEIGHT.compact;
	const workspaceSpace = (candidate: typeof candidates[number]) => workspaceHeight(candidate) + (rows.length ? 1 : 2) * candidate.gap;
	const withWorkspace = desktop && hasWorkspace ? candidates.find(candidate => required(candidate) + workspaceSpace(candidate) + WORKSPACE_CLEARANCE <= height) : undefined;
	const selected = withWorkspace ?? candidates.find(candidate => required(candidate) <= height) ?? candidates[2];
	return {
		...selected,
		desktop,
		workspace: !!withWorkspace,
		workspaceCompact: selected.density !== 'roomy',
		workspaceHeight: withWorkspace ? workspaceHeight(selected) : 0,
		launcherLimit: desktop ? 12 : selected.density === 'short' ? 3 : 7,
		minimumHeight: required(selected) + (withWorkspace ? workspaceSpace(selected) : 0),
		// No card receives unused viewport height; short viewports retain scroll fallback.
		rows: [...rows.map(() => 'max-content'), ...(separateRecord ? ['max-content'] : [])].join(' '),
	};
}
