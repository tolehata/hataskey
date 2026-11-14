/* SPDX-License-Identifier: AGPL-3.0-only */
import { ApiError } from '@/server/api/error.js';

export const emojiRequestTermsErrors = {
	termsRequired: {
		message: 'Read and accept the current emoji request terms before submitting.',
		code: 'EMOJI_REQUEST_TERMS_REQUIRED',
		id: 'c61f4085-99fd-4552-8ace-b6e74595ef39',
	},
} as const;

export function emojiRequestTermsSnapshot(currentUrl: string | null, accepted: boolean, acceptedUrl: string | null) {
	if (currentUrl != null && (!accepted || acceptedUrl !== currentUrl)) {
		throw new ApiError(emojiRequestTermsErrors.termsRequired);
	}
	return {
		termsRequired: currentUrl != null,
		termsUrl: currentUrl,
		termsAcceptedAt: currentUrl != null ? new Date() : null,
	};
}
