/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { HatadyMediaKind, HatadyMediaWork } from '@/utility/hatady-media.js';
import type { HatadyFormValues } from '@/utility/hatady-form.js';
import { copy, detail, result } from './core.js';
import type { Cell } from './types.js';

type Draft =
	| { type: 'log'; kind: 'study' | 'exercise' | 'work'; bookId?: string }
	| { type: 'book'; editBook?: HatadyFormValues }
	| { type: 'media'; kind: HatadyMediaKind }
	| { type: 'session'; work: HatadyMediaWork }
	| { type: 'goal' | 'subject' };

// チャットでは入力案だけを用意する。下書きの選択・添付・公開範囲の確認・保存は通常のフォームに任せる。
export function hatadyForm(draft: Draft, initialValues: Record<string, unknown>, rows: [string, Cell | undefined | null][]) {
	return result(draft.type === 'goal' || draft.type === 'subject' ? copy.finishHatadyItem : copy.finishHatady, {
		table: detail(rows),
		form: {
			label: copy.hatadyForm,
			open: async (done, closed) => {
				const [os, { loadHatadyDisplay }] = await Promise.all([import('@/os.js'), import('@/utility/hatady-prefs.js')]);
				await loadHatadyDisplay();
				let handle: ReturnType<typeof os.popup>;
				const events = { done, closed: () => { handle.dispose(); closed(); } };
				switch (draft.type) {
					case 'log':
						handle = os.popup((await import('@/components/HatadyComposer.vue')).default,
							{ kind: draft.kind, initialBookId: draft.bookId, initialValues }, events);
						break;
					case 'book':
						handle = os.popup((await import('@/components/HatadyBookForm.vue')).default,
							{ editBook: draft.editBook, initialValues }, events);
						break;
					case 'media':
						handle = os.popup((await import('@/components/HatadyMediaWorkForm.vue')).default,
							{ kind: draft.kind, initialValues }, events);
						break;
					case 'session':
						handle = os.popup((await import('@/components/HatadyMediaSessionForm.vue')).default,
							{ work: draft.work, initialValues }, events);
						break;
					case 'goal':
						handle = os.popup((await import('@/components/HatadyGoalEditor.vue')).default, { initialValues }, events);
						break;
					case 'subject':
						handle = os.popup((await import('@/components/HatadySubjectEditor.vue')).default, { initialValues }, events);
						break;
				}
			},
		},
	});
}
