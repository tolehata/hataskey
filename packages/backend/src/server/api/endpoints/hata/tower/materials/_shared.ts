/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { HataTowerMaterialError } from '@/core/HataTowerMaterialService.js';
import { ApiError } from '../../../../error.js';

export const materialErrors = {
	consentRequired: {
		message: 'You must agree to the terms first.',
		code: 'CONSENT_REQUIRED',
		id: 'bbce60b8-83d1-4535-858e-8c11732c7bbd',
	},
	limitExceeded: {
		message: 'You cannot add any more materials.',
		code: 'LIMIT_EXCEEDED',
		id: 'dedd7ac2-9667-4528-8a25-efa44b616489',
	},
	invalidFile: {
		message: 'The file cannot be used.',
		code: 'INVALID_FILE',
		id: '5ed0c3bf-6eb3-4b62-a3b2-1acc3a178434',
	},
	tooSmall: {
		message: 'The picture is too small or too thin.',
		code: 'TOO_SMALL',
		id: 'da6b40f1-9700-4f9f-90b5-caf34bc3cfc2',
	},
	notFound: {
		message: 'No such material.',
		code: 'NOT_FOUND',
		id: '4e0d5427-43c1-4ee1-a1c0-188210763943',
	},
	alreadyReported: {
		message: 'You have already reported the material.',
		code: 'ALREADY_REPORTED',
		id: '64a51199-d7e0-44e9-9fdf-6c3e6e0d08c3',
	},
} as const;

export function toApiError(err: unknown): unknown {
	return err instanceof HataTowerMaterialError ? new ApiError(materialErrors[err.reason]) : err;
}
