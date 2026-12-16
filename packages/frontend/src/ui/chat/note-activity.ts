/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import type { Activity, ActivityLog } from './activity.js';

const copy = i18n.ts._hata._uiC;

export function createNoteActivity(log: ActivityLog, scope: string, latest: () => Activity | undefined) {
	let batch: { row: Activity; count: number } | undefined;
	const uploads = new Map<Activity, string[]>();

	function reaction(before: string | null | undefined, after: string) {
		const previous = batch?.row === latest() ? batch : undefined;
		const row = log.begin(scope, 'write', copy.reacting);
		return (success: boolean) => {
			if (!success) {
				log.complete(row, copy.writeFailed, 'failed');
				return;
			}
			const join = previous && previous.row.state === 'done' && latest() === row && row.start - previous.row.lastStep < 8000;
			const count = join ? previous.count + 1 : 1;
			log.complete(row, join ? i18n.tsx._hata._uiC.reactionsUpdated({ count: String(count) }) : copy.reacted);
			const change = before === after ? '− ' + after : before ? before + ' → ' + after : '+ ' + after;
			row.steps[0].text = copy.reacting + ' · ' + change.replaceAll('@.', '');
			if (join) {
				row.steps.unshift(...previous.row.steps);
				row.elapsed = (previous.row.elapsed ?? 0) + (row.elapsed ?? 0);
				log.remove(previous.row);
			}
			batch = { row, count };
		};
	}

	function attachment() {
		const row = log.begin(scope, 'upload', copy.uploading);
		return (ids: string[]) => {
			if (!ids.length) {
				log.remove(row);
				return;
			}
			log.complete(row, copy.uploaded);
			uploads.set(row, ids);
		};
	}

	// 同じ下書きで実際に送る添付だけをまとめる。入力していた時間は処理時間に含めない。
	function beginPost(waiting: boolean, submitted: string[] = []) {
		const row = log.begin(scope, waiting ? 'wait' : 'write', waiting ? copy.waiting : copy.writing);
		const remaining = new Set(submitted);
		const steps: Activity['steps'] = [];
		for (const [upload, ids] of [...uploads].reverse()) {
			const count = ids.filter(id => remaining.delete(id)).length;
			if (!count) continue;
			steps.unshift({ text: i18n.tsx._hata._uiC.attachmentCount({ count: String(count) }), icon: 'upload', ms: upload.elapsed ?? 0 });
			log.remove(upload);
		}
		uploads.clear();
		row.steps.push(...steps);
		row.start -= steps.reduce((sum, step) => sum + step.ms, 0);
		return row;
	}

	return { reaction, attachment, beginPost };
}
