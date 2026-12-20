/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { LinkedTimeline } from './layout-model.js';
import { prefer } from '@/preferences.js';
import { concrntState } from '@/utility/concrnt/runtime.js';
import { getExternalAccount } from '@/utility/external-api.js';

export function linkedTimelineEnabled(id: LinkedTimeline): boolean {
	if (!prefer.r['hataConsent.externalTl'].value) return false;
	if (id === 'ctl') return !!concrntState.connection && concrntState.settings.enabled;
	return !!getExternalAccount() && prefer.r[id === 'ohtl' ? 'external.enableOHTL' : 'external.enableOLTL'].value;
}
