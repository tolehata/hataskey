/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): HataFeed の「イシューの管理」の画面の状態（PC・狭い窓・スマホで共通）。
// 3つの画面（イシュー／書き出し／プロジェクト）・選んだイシュー・お知らせ・削除の確認をまとめて持つ。

import { computed, ref, watch } from 'vue';
import type { Ref } from 'vue';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import { useHataFeedAdminExport } from '@/utility/hatafeed-admin-export.js';
import { useHataFeedAdminProjects } from '@/utility/hatafeed-admin-projects.js';
import { useHataFeedAdminToast, useHataFeedIssueAdmin } from '@/utility/hatafeed-issue-admin.js';

export type HataFeedAdminView = 'queue' | 'export' | 'projects';

export const HATAFEED_ADMIN_VIEWS: readonly { id: HataFeedAdminView; label: string; icon: HataFeedIconName }[] = [
	{ id: 'queue', label: 'イシュー', icon: 'issue' },
	{ id: 'export', label: '書き出し', icon: 'download' },
	{ id: 'projects', label: 'プロジェクト', icon: 'flag' },
];

export function useHataFeedAdminScreen(options: {
	projectId: Readonly<Ref<string | null>>;
	active: Readonly<Ref<boolean>>;
	autoSelect: Readonly<Ref<boolean>>;
	onChanged: () => void;
	onProjectsChanged: () => void;
	onProjectRemoved: () => void;
}) {
	const { toast, flash } = useHataFeedAdminToast();
	const view = ref<HataFeedAdminView>('queue');
	/** スマホ・狭い窓で、選んだイシューを開いているか */
	const detailOpen = ref(false);
	const confirming = ref<'issue' | 'project' | null>(null);

	const admin = useHataFeedIssueAdmin({ projectId: options.projectId, active: options.active, autoSelect: options.autoSelect, flash, onChanged: options.onChanged });
	const exporter = useHataFeedAdminExport({ projectId: options.projectId, flash });
	const projects = useHataFeedAdminProjects({ flash, onChanged: options.onProjectsChanged });

	const newCount = computed(() => admin.counts.new);
	const confirmTitle = computed(() => confirming.value === 'issue' ? `#${admin.issue?.number ?? ''} を削除しますか` : `${projects.draft?.name.trim() || 'このプロジェクト'} を削除しますか`);
	const confirmBody = computed(() => {
		if (confirming.value === 'issue') return 'コメントと添付もまとめて削除され、元に戻せません';
		const count = projects.draft ? projects.counts[projects.draft.id] : undefined;
		if (projects.draft?.isNew) return 'まだ保存していない内容は消えます';
		return count == null ? 'プロジェクトのイシューもまとめて削除され、元に戻せません' : `プロジェクトのイシュー ${count}件もまとめて削除され、元に戻せません`;
	});

	function setView(next: HataFeedAdminView): void {
		view.value = next;
		detailOpen.value = false;
		confirming.value = null;
	}

	function openIssue(id: string): void {
		view.value = 'queue';
		admin.selectedId = id;
		detailOpen.value = true;
	}

	async function runConfirmed(): Promise<void> {
		const target = confirming.value;
		const removed = target === 'issue' ? await admin.remove() : await projects.remove();
		if (confirming.value === target) confirming.value = null;
		if (!removed) return;
		if (target === 'issue') detailOpen.value = false;
		else options.onProjectRemoved();
	}

	/** 開いたとき。イシューを選んで開いたときは、その詳細まで出す。一覧と並べる画面では、それが「新着」になければ「すべて」にして、どれを見ているか分かるようにする。 */
	async function start(issueId: string | null): Promise<void> {
		if (issueId != null) openIssue(issueId);
		await admin.init();
		if (issueId == null || !options.autoSelect.value || admin.selectedId !== issueId || admin.filter !== 'new') return;
		if (!admin.rows.some(row => row.id === issueId)) admin.setFilter('all');
	}

	// 削除の確認を出しているあいだに選び直されたら、確認は取り下げる（別のものを消さない）
	watch([() => admin.selectedId, () => projects.selectedId], () => { confirming.value = null; });

	return { view, admin, exporter, projects, toast, newCount, confirming, confirmTitle, confirmBody, detailOpen, setView, openIssue, runConfirmed, start };
}
