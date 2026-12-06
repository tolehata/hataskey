/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes 新ホームのデータ。読み込みは旧ホームと同じ関数（hatagoes-home / hatagoes-home-v3）を使い、
// 保存の仕組みには手を入れない。ここでは「読む」と「見せる形に直す」だけをする。

import { computed, reactive, ref } from 'vue';
import type { HatagoesHomeData, HatagoesHomeRow } from '@/utility/hatagoes-home.js';
import type { HatagoesDailySummary, HatagoesJournalV3 } from '@/utility/hatagoes-home-v3.js';
import type { HataHomeNotice } from '@/utility/hata-home-notices.js';
import type { HataCarousel } from '@/utility/hata-carousel.js';
import { loadHatagoesFlower, loadHatagoesIssues, loadHatagoesPlanner, loadHatagoesReading } from '@/utility/hatagoes-home.js';
import { loadHatagoesDaily, loadHatagoesJournalV3 } from '@/utility/hatagoes-home-v3.js';
import { loadHataHomeNotices, loadHataHomeUnread } from '@/utility/hata-home-notices.js';
import { loadHataCarousel } from '@/utility/hata-carousel.js';
import { i18n } from '@/i18n.js';
const moodDataCopy = i18n.ts._hata._hatask._homeData;
const moodDataCopyX = i18n.tsx._hata._hatask._homeData;

export type HataHomeStatus = 'loading' | 'ready' | 'error';
export type HataMoodLevel = 1 | 2 | 3 | 4 | 5;

export const HATA_MOODS: readonly { level: HataMoodLevel; label: string; mouth: string; color: string }[] = [
	{ level: 1, label: moodDataCopy.veryRough, mouth: 'M9 20c2.5-3.5 7.5-3.5 10 0', color: '#4A6FA5' },
	{ level: 2, label: moodDataCopy.rough, mouth: 'M10 19.5c2-2 6-2 8 0', color: '#7E9CC8' },
	{ level: 3, label: moodDataCopy.okay, mouth: 'M10 18.5h8', color: '#B9C0CC' },
	{ level: 4, label: moodDataCopy.good, mouth: 'M10 17.5c2 2 6 2 8 0', color: '#F0C48A' },
	{ level: 5, label: moodDataCopy.veryGood, mouth: 'M9 17c2.5 3.5 7.5 3.5 10 0', color: '#F29E5C' },
];

export const HATA_MEALS = [
	{ slot: 'breakfast', label: moodDataCopy.morning },
	{ slot: 'lunch', label: moodDataCopy.noon },
	{ slot: 'dinner', label: moodDataCopy.night },
] as const;

export function hataMood(level: unknown): (typeof HATA_MOODS)[number] | undefined {
	return HATA_MOODS.find(mood => mood.level === Number(level));
}

/** ToDo の期限。今日は「Today」、それ以外は「11/20」。期限なしは空。 */
export function hataDueLabel(due: string | undefined, today: string): string {
	if (!due || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return '';
	if (due === today) return 'Today';
	const [, month, day] = due.split('-').map(Number);
	return `${month}/${day}`;
}

const STEP_NAMES = [moodDataCopy.received, moodDataCopy.checked, moodDataCopy.progress, moodDataCopy.done] as const;

/** イシューの状態を4段（受付・確認・対応・完了）のどこまで進んだかにする。 */
export function hataIssueReached(status: string | undefined): 1 | 2 | 3 | 4 {
	switch (status) {
		case 'planned': case 'unknown': case 'nextFixPlanned': return 2;
		case 'inProgress': case 'nextFixConfirmed': case 'monitoring': return 3;
		case 'resolved': case 'closed': case 'wontfix': return 4;
		default: return 1;
	}
}

export type HataIssueView = { id: string; no: string; status: string; kind: string; title: string; path: string; reached: 1 | 2 | 3 | 4; stepsLabel: string };

/** 旧ホームの行（detail が「#8 · 受付中 · 不具合」）を、番号・状態・種類に分けて見せる。 */
export function hataIssueView(row: HatagoesHomeRow): HataIssueView {
	const [no = '', status = '', kind = ''] = (row.detail ?? '').split(' · ');
	const reached = hataIssueReached(row.status);
	return { id: row.id, no, status, kind, title: row.title, path: row.path, reached, stepsLabel: moodDataCopyX.progress2({ p: STEP_NAMES[reached - 1] }) };
}

type Source<T> = { status: HataHomeStatus; data: T };

/**
 * 新ホームが読むもの。`active` の間だけ読み、`refresh()` で全部を読み直す。
 * 先に始めた読み込みが後から終わっても、新しい結果を上書きしない。
 */
export function useHataHomeData() {
	const daily = reactive<Source<HatagoesDailySummary | null>>({ status: 'loading', data: null });
	const journal = reactive<Source<HatagoesJournalV3 | null>>({ status: 'loading', data: null });
	const planner = reactive<Source<{ schedule: HatagoesHomeData; todo: HatagoesHomeData } | null>>({ status: 'loading', data: null });
	const flower = reactive<Source<HatagoesHomeData | null>>({ status: 'loading', data: null });
	const reading = reactive<Source<HatagoesHomeData | null>>({ status: 'loading', data: null });
	const issues = reactive<Source<HatagoesHomeData | null>>({ status: 'loading', data: null });
	const notices = reactive<Source<HataHomeNotice[]>>({ status: 'loading', data: [] });
	// 今日の窓。読めないあいだ・失敗したときは、あいさつだけの窓（既定の見た目）になる。
	const carousel = reactive<Source<HataCarousel | null>>({ status: 'loading', data: null });
	const unread = ref<number | null>(null);
	const wateredDay = ref<string | null>(null);
	const versions: Record<string, number> = {};

	async function run<T>(name: string, target: Source<T>, load: () => Promise<T>): Promise<void> {
		const version = (versions[name] ?? 0) + 1;
		versions[name] = version;
		target.status = 'loading';
		try {
			const data = await load();
			if (versions[name] !== version) return;
			target.data = data;
			target.status = 'ready';
		} catch {
			if (versions[name] === version) target.status = 'error';
		}
	}

	const loaders = {
		// 水やりの判定は daily の集計に依存するので、daily のあとで花を読む（旧ホームと同じ順）。
		daily: async () => { await run('daily', daily, loadHatagoesDaily); await run('flower', flower, loadHatagoesFlower); },
		journal: () => run('journal', journal, () => loadHatagoesJournalV3()),
		planner: () => run('planner', planner, () => loadHatagoesPlanner()),
		reading: () => run('reading', reading, loadHatagoesReading),
		issues: () => run('issues', issues, loadHatagoesIssues),
		carousel: () => run('carousel', carousel, loadHataCarousel),
		notices: async () => {
			await Promise.all([
				run('notices', notices, () => loadHataHomeNotices(3)),
				loadHataHomeUnread().then(count => { unread.value = count; }, () => { /* 件数が取れないときは丸囲みを出さない */ }),
			]);
		},
	};

	function refresh(): Promise<unknown> {
		return Promise.all(Object.values(loaders).map(load => load()));
	}

	const today = computed(() => daily.data?.today ?? journal.data?.today ?? '');
	const dailyToday = computed(() => daily.data?.days.find(day => day.date === daily.data?.today));
	const waterDone = computed(() => daily.status === 'ready' && !!daily.data?.today && (dailyToday.value?.completed.includes('water') === true || wateredDay.value === daily.data.today));
	const canWater = computed(() => daily.status === 'ready' && dailyToday.value?.known === true && !waterDone.value && flower.data?.flower?.canWater === true);

	function markWatered(day: string): void { wateredDay.value = day; }

	return { daily, journal, planner, flower, reading, issues, notices, carousel, unread, today, waterDone, canWater, loaders, refresh, markWatered };
}
