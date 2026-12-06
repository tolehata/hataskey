/* SPDX-License-Identifier: AGPL-3.0-only */

import { i18n } from '@/i18n.js';

export type ConcrntConnectionPhase = 'server' | 'identity' | 'subkey' | 'registration' | 'profiles' | 'storage';
export type ConcrntInputIssue = 'export-format' | 'owner-id' | 'private-key' | 'domain' | 'domain-mismatch' | 'master-key' | 'key-derivation';

// 旗鯖fork(2026-12-02): 案内文は言語ファイルから読む。表示のたびに読むので、言語を切り替えても追従する。
const copy = () => i18n.ts._hata._concrnt._connection;
const copyX = () => i18n.tsx._hata._concrnt._connection;

const inputMessageKeys = {
	'export-format': 'inputExportFormat',
	'owner-id': 'inputOwnerId',
	'private-key': 'inputPrivateKey',
	domain: 'inputDomain',
	'domain-mismatch': 'inputDomainMismatch',
	'master-key': 'inputMasterKey',
	'key-derivation': 'inputKeyDerivation',
} as const satisfies Record<ConcrntInputIssue, string>;

const labelKeys = {
	server: 'labelServer', identity: 'labelIdentity', subkey: 'labelSubkey', registration: 'labelRegistration', profiles: 'labelProfiles', storage: 'labelStorage',
} as const satisfies Record<ConcrntConnectionPhase, string>;

function diagnostic(error: unknown) {
	const detail = error !== null && typeof error === 'object' ? error as { code?: unknown; status?: unknown; phase?: unknown; inputIssue?: unknown } : {};
	return {
		code: typeof detail.code === 'string' && ['auth', 'network', 'capability', 'invalid-input', 'aborted'].includes(detail.code) ? detail.code : undefined,
		status: typeof detail.status === 'number' && Number.isInteger(detail.status) && detail.status >= 400 && detail.status <= 599 ? detail.status : undefined,
		phase: typeof detail.phase === 'string' && Object.hasOwn(labelKeys, detail.phase) ? detail.phase as ConcrntConnectionPhase : undefined,
		inputIssue: typeof detail.inputIssue === 'string' && Object.hasOwn(inputMessageKeys, detail.inputIssue) ? detail.inputIssue as ConcrntInputIssue : undefined,
	};
}

export async function inConcrntConnectionPhase<T>(phase: ConcrntConnectionPhase, action: () => Promise<T>): Promise<T> {
	try {
		return await action();
	} catch (error) {
		const detail = diagnostic(error);
		throw Object.assign(new Error(formatConcrntConnectionError(error, phase)), { ...detail, phase: detail.phase ?? phase });
	}
}

/** Only fixed labels and an HTTP status are displayed; never expose a response body or credential. */
export function formatConcrntConnectionError(error: unknown, fallbackPhase?: ConcrntConnectionPhase): string {
	const detail = diagnostic(error);
	const phase = detail.phase ?? fallbackPhase;
	const status = detail.status;
	if (detail.code === 'aborted') return copy().aborted;
	if (phase === 'storage') return copy().storage;
	if (detail.code === 'invalid-input') return detail.inputIssue ? copy()[inputMessageKeys[detail.inputIssue]] : copy().invalidInput;
	if (phase === 'server') {
		if (status === 401 || status === 403) return copyX().serverDenied({ status });
		if (detail.code === 'capability') return copy().serverCapability;
		if (status) return copyX().serverStatus({ status });
		return copy().serverUnreachable;
	}
	const label = phase ? copy()[labelKeys[phase]] : copy().labelConnection;
	if (status === 401 || status === 403) return copyX().phaseDenied({ label, status });
	if (detail.code === 'auth') return copyX().phaseAuth({ label });
	if (detail.code === 'capability') return copyX().phaseCapability({ label });
	return status ? copyX().phaseFailedStatus({ label, status }) : copyX().phaseFailed({ label });
}
