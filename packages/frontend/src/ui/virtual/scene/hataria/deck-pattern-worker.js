/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { deckPatterns } from './deck-patterns.js';

// 都市を組み立てている間に並行して計算する。完了した素材から、転送時に複製せず渡す。
for (const [key, paint] of Object.entries(deckPatterns)) {
	const pattern = paint();
	self.postMessage({ key, pattern }, [pattern.pigments.buffer, pattern.normals.buffer]);
}
self.close();
