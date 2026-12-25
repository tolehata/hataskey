/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { MiNote } from '@/models/Note.js';

/** 画面に渡す本文。題名の付いた連合先のノート（イベントなど）には、題名と元の URL を添える */
export function getNoteDisplayText(note: Pick<MiNote, 'name' | 'text' | 'url' | 'uri'>): string | null {
	const url = note.url ?? note.uri;
	if (!note.name || url == null) return note.text;
	return `【${note.name}】\n${(note.text ?? '').trim()}\n\n${url}`;
}
