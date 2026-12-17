/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { deepEqual } from '@/utility/deep-equal.js';

export function isSame(a: unknown, b: unknown): boolean {
	return deepEqual(a as Parameters<typeof deepEqual>[0], b as Parameters<typeof deepEqual>[1]);
}
