/*
 * SPDX-FileCopyrightText: noridev and cherrypick-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { generateKeyPairSync, sign } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { FastifyRequest } from 'fastify';
import { ActivityPubAccessControlService } from '@/core/ActivityPubAccessControlService.js';
import { DI } from '@/di-symbols.js';
import { UtilityService } from '@/core/UtilityService.js';
import { LoggerService } from '@/core/LoggerService.js';

describe('ActivityPubAccessControlService', () => {
	let service: ActivityPubAccessControlService;
	const lookup = vi.fn();
	let mockInstancesRepository: any;
	let mockUtilityService: any;
	let mockLoggerService: any;
	let mockConfig: any;
	let mockMeta: any;

	test.each(['include', 'exclude'])('rejects unsigned %s reads even with a matching User-Agent', async mode => {
		const request = { headers: { host: 'test.example.com', 'user-agent': 'Misskey/1.0 (https://allowed.example/)' } } as unknown as FastifyRequest;
		expect(await service.checkNoteAccess({ deliveryTargets: { mode, hosts: ['allowed.example'] } } as never, request)).toBe(false);
	});

	test('uses the verified signer for both modes and checks a collection signature only once', async () => {
		const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
		const host = 'test.example.com';
		const date = new Date().toUTCString();
		const url = '/notes/123';
		const signature = sign('sha256', Buffer.from(`(request-target): get ${url}\nhost: ${host}\ndate: ${date}`), privateKey).toString('base64');
		const headers = {
			host, date, 'user-agent': 'Misskey/1.0 (https://other.example/)',
			signature: `keyId="https://allowed.example/actor#main-key",algorithm="rsa-sha256",headers="(request-target) host date",signature="${signature}"`,
		};
		const request = { headers, raw: { method: 'GET', url, headers } } as unknown as FastifyRequest;
		lookup.mockResolvedValue({
			user: { host: 'allowed.example' }, key: { keyPem: publicKey.export({ format: 'pem', type: 'spki' }) },
		});
		const note = (mode: string, ...hosts: string[]) => ({ deliveryTargets: { mode, hosts } }) as never;
		expect(await service.checkNoteAccess(note('include', 'allowed.example'), request)).toBe(true);
		expect(await service.checkNoteAccess(note('include', 'other.example'), request)).toBe(false);
		expect(await service.checkNoteAccess(note('exclude', 'allowed.example'), request)).toBe(false);
		expect(await service.checkNoteAccess(note('exclude', 'other.example'), request)).toBe(true);
		expect(lookup).toHaveBeenCalledOnce();
	});

	beforeEach(async () => {
		mockInstancesRepository = {
			findOneBy: vi.fn(),
		};

		mockUtilityService = {
			toPuny: vi.fn((host: string) => host.toLowerCase()),
			isBlockedHost: vi.fn(() => false),
			isSilencedHost: vi.fn(() => false),
		};

		mockLoggerService = {
			getLogger: vi.fn(() => ({
				info: vi.fn(),
				debug: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			})),
		};

		mockConfig = {
			host: 'test.example.com',
		};

		mockMeta = {
			blockedHosts: [],
			silencedHosts: [],
		};

		const module: TestingModule = await Test.createTestingModule({
			providers: [
				ActivityPubAccessControlService,
				{ provide: 'ApDbResolverService', useValue: { getAuthUserFromKeyId: lookup } },
				{ provide: DI.config, useValue: mockConfig },
				{ provide: DI.meta, useValue: mockMeta },
				{ provide: DI.instancesRepository, useValue: mockInstancesRepository },
				{ provide: UtilityService, useValue: mockUtilityService },
				{ provide: LoggerService, useValue: mockLoggerService },
			],
		}).compile();

		service = module.get<ActivityPubAccessControlService>(ActivityPubAccessControlService);
	});

	test('should be defined', () => {
		expect(service).toBeDefined();
	});

	test('should allow access when no User-Agent is provided', async () => {
		const mockRequest = {
			headers: {},
		} as FastifyRequest;

		const result = await service.checkAccess(mockRequest);
		expect(result).toBeNull();
	});

	test('should allow access from non-ActivityPub clients', async () => {
		const mockRequest = {
			headers: {
				'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
			},
		} as FastifyRequest;

		const result = await service.checkAccess(mockRequest);
		expect(result).toBeNull();
	});

	test('should detect Mastodon User-Agent and check restrictions', async () => {
		const mockRequest = {
			headers: {
				'user-agent': 'http.rb/5.3.0 (Mastodon/4.2.0; +https://mastodon.example.com/)',
			},
		} as FastifyRequest;

		mockInstancesRepository.findOneBy.mockResolvedValue(null);

		const result = await service.checkAccess(mockRequest);
		expect(result).toBeNull();
	});

	test('should block access from blocked hosts', async () => {
		const mockRequest = {
			headers: {
				'user-agent': 'http.rb/5.3.0 (Mastodon/4.2.0; +https://blocked.example.com/)',
			},
		} as FastifyRequest;

		mockUtilityService.isBlockedHost.mockReturnValue(true);

		const result = await service.checkAccess(mockRequest);
		expect(result).toEqual({
			blocked: true,
			reason: 'blocked',
			host: 'blocked.example.com',
		});
	});

	test('should block access from silenced hosts', async () => {
		const mockRequest = {
			headers: {
				'user-agent': 'http.rb/5.3.0 (Mastodon/4.2.0; +https://silenced.example.com/)',
			},
		} as FastifyRequest;

		mockUtilityService.isSilencedHost.mockReturnValue(true);
		mockInstancesRepository.findOneBy.mockResolvedValue({ quarantineLimited: false });

		const result = await service.checkAccess(mockRequest);
		expect(result).toEqual({
			blocked: true,
			reason: 'silenced',
			host: 'silenced.example.com',
		});
	});

	test('should block access from quarantined hosts', async () => {
		const mockRequest = {
			headers: {
				'user-agent': 'http.rb/5.3.0 (Mastodon/4.2.0; +https://quarantined.example.com/)',
			},
		} as FastifyRequest;

		mockInstancesRepository.findOneBy.mockResolvedValue({ quarantineLimited: true });

		const result = await service.checkAccess(mockRequest);
		expect(result).toEqual({
			blocked: true,
			reason: 'quarantined',
			host: 'quarantined.example.com',
		});
	});

	test('should detect Misskey User-Agent', async () => {
		const mockRequest = {
			headers: {
				'user-agent': 'Misskey/13.0.0 (https://misskey.example.com/)',
			},
		} as FastifyRequest;

		mockInstancesRepository.findOneBy.mockResolvedValue(null);

		const result = await service.checkAccess(mockRequest);
		expect(result).toBeNull();
	});

	test('should detect Pleroma User-Agent', async () => {
		const mockRequest = {
			headers: {
				'user-agent': 'Pleroma 2.5.0; https://pleroma.example.com <team@pleroma.example.com>',
			},
		} as FastifyRequest;

		mockInstancesRepository.findOneBy.mockResolvedValue(null);

		const result = await service.checkAccess(mockRequest);
		expect(result).toBeNull();
	});

	test('should ignore requests from own instance', async () => {
		const mockRequest = {
			headers: {
				'user-agent': 'Misskey/13.0.0 (https://test.example.com/)',
			},
		} as FastifyRequest;

		const result = await service.checkAccess(mockRequest);
		expect(result).toBeNull();
	});
});
