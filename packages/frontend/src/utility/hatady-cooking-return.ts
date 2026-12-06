/* SPDX-License-Identifier: AGPL-3.0-only */

import { i18n } from '@/i18n.js';
const cookCopy = i18n.ts._hata._hatady._cookingReturn;
/** A completed cooking record can offer one return prompt at a time. */
export function createHatadyCookingReturnPrompt(
	confirm: (options: { type: 'question'; text: string; okText: string; cancelText: string }) => Promise<{ canceled: boolean }>,
	navigate: () => void,
): () => Promise<void> {
	let pending = false;
	return async () => {
		if (pending) return;
		pending = true;
		try {
			const { canceled } = await confirm({ type: 'question', text: cookCopy.goBackHatady, okText: cookCopy.backHatady, cancelText: cookCopy.stayHatask });
			if (!canceled) navigate();
		} finally {
			pending = false;
		}
	};
}
