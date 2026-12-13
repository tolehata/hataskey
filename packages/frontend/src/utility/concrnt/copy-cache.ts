/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 写しの有無（hata/concrnt/copies/show）の短い控え。メニューの項目だけが使う。
// 成功した答えだけを覚え、アカウントごとに分ける。写しが作られた・消した・残したときは忘れる。
import type * as Misskey from 'cherrypick-js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';

type Copy = Misskey.entities.HataConcrntCopiesShowResponse;
const CACHE_MS = 30 * 1000;
const cache = new Map<string, { at: number; copy: Promise<Copy | null> }>();

const keyOf = (noteId: string) => `${$i?.id ?? ''}:${noteId}`;

/** noteId を渡せばそのノート（どのアカウントの分も）、渡さなければ全部を忘れる。 */
export function forgetConcrntCopy(noteId?: string): void {
	if (noteId == null) { cache.clear(); return; }
	for (const key of [...cache.keys()]) if (key.endsWith(`:${noteId}`)) cache.delete(key);
}

/** ノートの写しの対応。無ければ null。取れなかったときも null（控えない）。fresh なら控えを使わず取り直す。 */
export function findConcrntCopy(noteId: string, options: { fresh?: boolean } = {}): Promise<Copy | null> {
	const key = keyOf(noteId);
	const cached = cache.get(key);
	if (!options.fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.copy;
	const entry = { at: Date.now(), copy: Promise.resolve() as unknown as Promise<Copy | null> };
	entry.copy = Promise.resolve(misskeyApi('hata/concrnt/copies/show', { noteId })).then(result => result ?? null, () => {
		if (cache.get(key) === entry) cache.delete(key);
		return null;
	});
	cache.set(key, entry);
	return entry.copy;
}
