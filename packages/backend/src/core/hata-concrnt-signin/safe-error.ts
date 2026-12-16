/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 想定外の例外を、値を含めずにログへ残すための道具。
// QueryFailedError は parameters に ccid と表示名を持ち、ほかの例外も文に ID Token の断片を含みうるので、例外をそのままログに渡さない。

/** store.ts の hideWriteError が作る、原因の符号だけの文 */
const REDIS_WRITE_ERROR = /^failed to write to Redis(?: \([A-Za-z ]+\))?$/;

/** stack から、呼び出しの場所の行だけを取る。文は複数行のことがあるので、文を除いたあとの行だけを見る */
function frames(error: Error): string | null {
	const { message, stack } = error;
	if (typeof stack !== 'string') return null;
	const at = message === '' ? 0 : stack.indexOf(message);
	if (at < 0) return null;
	return stack.slice(at + message.length).split('\n').filter(line => /^\s+at /.test(line)).join('\n') || null;
}

/** ログに残してよい内容：例外の種類・符号・呼び出しの場所 */
export function describeErrorSafely(error: unknown): Record<string, string> {
	if (!(error instanceof Error)) return { 'error.type': typeof error };
	const { code, driverError } = error as { code?: unknown; driverError?: { code?: unknown } };
	// QueryFailedError の符号は SQLSTATE
	const label = driverError?.code ?? code;
	const stack = frames(error);
	return {
		'error.type': /^[A-Za-z]{1,60}$/.test(error.name) ? error.name : 'Error',
		...(typeof label === 'string' && /^[A-Z0-9_]{1,40}$/.test(label) ? { 'error.code': label } : {}),
		...(REDIS_WRITE_ERROR.test(error.message) ? { 'error.reason': error.message } : {}),
		...(stack != null ? { 'error.stack': stack } : {}),
	};
}
