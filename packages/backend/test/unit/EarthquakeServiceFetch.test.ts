/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: P2PQuake が取れないとき、期限切れのキャッシュや空配列を「成功」として返さないことを確かめる。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EarthquakeService, EarthquakeSourceUnavailableError } from '@/core/EarthquakeService.js';

function createService() {
	const logger = { warn: vi.fn(), info: vi.fn(), error: vi.fn(), succ: vi.fn() };
	const loggerService = { getLogger: () => logger };
	const service = new EarthquakeService({} as never, {} as never, {} as never, loggerService as never);
	return { service, logger };
}

function okResponse(body: unknown) {
	return { ok: true, status: 200, json: async () => body } as Response;
}

describe('EarthquakeService の履歴取得', () => {
	const fetchMock = vi.fn();

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-11-15T00:00:00Z'));
		fetchMock.mockReset();
		vi.stubGlobal('fetch', fetchMock);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	test('取得できたらそのデータを返す', async () => {
		const { service } = createService();
		fetchMock.mockResolvedValueOnce(okResponse([{ id: 'a' }]));
		await expect(service.getRecent(20)).resolves.toEqual([{ id: 'a' }]);
	});

	test('30秒以内の再取得はキャッシュを返し、P2PQuake を叩かない', async () => {
		const { service } = createService();
		fetchMock.mockResolvedValueOnce(okResponse([{ id: 'a' }]));
		await service.getRecent(20);
		vi.setSystemTime(new Date('2026-11-15T00:00:20Z'));
		await expect(service.getRecent(20)).resolves.toEqual([{ id: 'a' }]);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	test('キャッシュの期限が切れた後に取得が失敗したら、古い値を返さずに失敗を伝える', async () => {
		const { service, logger } = createService();
		fetchMock.mockResolvedValueOnce(okResponse([{ id: 'old' }]));
		await service.getRecent(20);
		vi.setSystemTime(new Date('2026-11-15T00:01:00Z'));
		fetchMock.mockRejectedValueOnce(new Error('network down'));
		await expect(service.getRecent(20)).rejects.toBeInstanceOf(EarthquakeSourceUnavailableError);
		expect(logger.warn).toHaveBeenCalledTimes(1);
	});

	test('キャッシュが無いときに取得が失敗しても、空配列(＝地震なし)を返さない', async () => {
		const { service } = createService();
		fetchMock.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) } as Response);
		await expect(service.getRecentTsunami(10)).rejects.toBeInstanceOf(EarthquakeSourceUnavailableError);
	});

	test('同時に待っていた呼び出しも、同じ種類の失敗を受け取る', async () => {
		const { service, logger } = createService();
		let reject!: (err: Error) => void;
		fetchMock.mockReturnValueOnce(new Promise((_, r) => { reject = r; }));
		const first = service.getRecent(20);
		const second = service.getRecent(20);
		reject(new Error('timeout'));
		await expect(first).rejects.toBeInstanceOf(EarthquakeSourceUnavailableError);
		await expect(second).rejects.toBeInstanceOf(EarthquakeSourceUnavailableError);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(logger.warn).toHaveBeenCalledTimes(1);
	});

	test('失敗の後に取得できれば、また普通に返す', async () => {
		const { service } = createService();
		fetchMock.mockRejectedValueOnce(new Error('network down'));
		await expect(service.getRecent(20)).rejects.toBeInstanceOf(EarthquakeSourceUnavailableError);
		fetchMock.mockResolvedValueOnce(okResponse([{ id: 'new' }]));
		await expect(service.getRecent(20)).resolves.toEqual([{ id: 'new' }]);
	});
});
