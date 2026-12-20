/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const spongeErrors = {
	forbidden: { id: 'a81833cb-933b-4c42-97a1-73810ec4bb99', code: 'SPONGE_FORBIDDEN', message: 'Operation not allowed.', kind: 'permission' },
	missing: { id: '8676ea4d-924b-4772-9527-65b75785e385', code: 'SPONGE_NOT_FOUND', message: 'Work not found.', httpStatusCode: 404 },
	invalid: { id: 'c1edb84e-643b-43ab-bde6-6ca00fab4630', code: 'SPONGE_INVALID', message: 'Invalid input.' },
	mold: { id: '52f180cb-8403-4f11-aea7-5cf45916f737', code: 'SPONGE_INVALID_MOLD', message: 'Invalid mold.' },
	viewOnly: { id: '26dccc4e-726a-4801-bafa-3ba876f4a1f1', code: 'SPONGE_VIEW_ONLY', message: 'View only.', kind: 'permission' },
	conflict: { id: '4e7b1ee9-ba17-4756-980d-9bf9207719d4', code: 'SPONGE_CONFLICT', message: 'Work changed.', httpStatusCode: 409 },
	state: { id: 'b238ea13-7f9c-49d9-a0d1-ede642fdf263', code: 'SPONGE_INVALID_STATE', message: 'Action unavailable.' },
} as const;

export const SPONGE_ACCESS = ['view', 'play'] as const;
export const SPONGE_STATUSES = ['public', 'hidden', 'withdrawn', 'deleted'] as const;
export const SPONGE_ACTIONS = ['hide', 'restore', 'delete', 'dismiss'] as const;
export const SPONGE_EVENTS = ['report', 'withdraw', ...SPONGE_ACTIONS] as const;
export type SpongeAccess = typeof SPONGE_ACCESS[number];
export type SpongeStatus = typeof SPONGE_STATUSES[number];
export type SpongeAction = typeof SPONGE_ACTIONS[number];
export type SpongeEvent = typeof SPONGE_EVENTS[number];
export type SpongeMold = { width: number; height: number; data: string };
export type SpongeImage = { width: number; height: number; rgba: string };
export type SpongeFrame = SpongeImage & { vertices: string; indices: string };
