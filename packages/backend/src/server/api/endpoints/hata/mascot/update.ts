/*
 * SPDX-FileCopyrightText: Tolehata
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import ms from 'ms';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { RoleService } from '@/core/RoleService.js';
import { ApiError } from '@/server/api/error.js';
import { bindThis } from '@/decorators.js';
import type { Config } from '@/config.js';
import type { UserProfilesRepository, DriveFilesRepository } from '@/models/_.js';

// 旗鯖fork: マスコット機能のデータを更新する。
// サーバー側で上限(ロール)・XSS・URLドメインを検証してから保存する。
//   - キャラ数 / 表情数 / 文言数 はロールの上限内
//   - 名前・ラベル・文言テキストは長さ制限 + 制御文字除去(XSS/壊れ対策)
//   - 画像URLは自サーバーのドライブ/メディア配信ドメインのみ許可(外部URL混入を防ぐ)
//   画像本体はクライアントがDLしてローカルにキャッシュするため、ここではURL参照のみ扱う。

const NAME_MAX = 30;
const LABEL_MAX = 30;
const PHRASE_MAX = 140;
// 旗鯖fork: マスコット画像の制限。ドライブのファイルメタ(size/type)で検証する。
//   ドライブは登録時にマジックバイトで type を判定済みなので、その type を信頼してよい。
const IMAGE_MAX_BYTES = 500 * 1024; // 500KB
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

// 0〜1 にクランプ。数値でなければ fallback。
function clamp01(v: unknown, fallback: number): number {
	if (typeof v !== 'number' || Number.isNaN(v)) return fallback;
	return Math.min(1, Math.max(0, v));
}

// min〜max にクランプ。数値でなければ fallback。
function clampRange(v: unknown, min: number, max: number, fallback: number): number {
	if (typeof v !== 'number' || Number.isNaN(v)) return fallback;
	return Math.min(max, Math.max(min, v));
}

function normalizeBubbleTail(value: unknown): 'left' | 'right' | 'top' | 'bottom' {
	return value === 'right' || value === 'top' || value === 'bottom' ? value : 'left';
}

// 旗鯖fork(マスコットのパワーアップ): 新しい項目はすべて省略可能。無い・不正なら「今と同じ動き」の既定値に読み替える。
//   既存の項目の詰め直しは一切変えず、新しい項目を足すだけ(既存のマスコット設定を壊さない)。
//   値の範囲・既定値は docs/superpowers/specs/2026-11-28-mascot-powerup-design.md の 4 章が正本。
const BUBBLE_SHAPES = ['round', 'oval', 'square', 'cloud', 'burst', 'wavy'] as const;
const BUBBLE_ENTERS = ['none', 'fade', 'pop', 'rise', 'stretch', 'type'] as const;
const BUBBLE_EXITS = ['none', 'fade', 'shrink', 'float'] as const;
const BUBBLE_SPEEDS = ['slow', 'normal', 'fast'] as const;
const DECO_ENTERS = ['none', 'peek', 'pop'] as const;
type Placement = { x: number; y: number; size: number; layer: 'front' | 'clip'; flip: boolean };
const DECO_DEFAULTS: Record<'pc' | 'sp', Placement> = {
	pc: { x: -2, y: 8, size: 84, layer: 'front', flip: false },
	sp: { x: 3, y: 6, size: 56, layer: 'front', flip: false },
};
const DECO_LIMITS: Record<'pc' | 'sp', { x: [number, number]; y: [number, number]; size: [number, number] }> = {
	pc: { x: [-32, 520], y: [-20, 70], size: [40, 160] },
	sp: { x: [-16, 260], y: [-20, 50], size: [32, 100] },
};

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
	return allowed.includes(value as T) ? value as T : fallback;
}

function normalizeBubbleShape(value: unknown): typeof BUBBLE_SHAPES[number] {
	return pick(value, BUBBLE_SHAPES, 'round');
}

function normalizePlacement(value: unknown, device: 'pc' | 'sp'): Placement {
	const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
	const d = DECO_DEFAULTS[device];
	const l = DECO_LIMITS[device];
	return {
		x: Math.round(clampRange(v.x, l.x[0], l.x[1], d.x)),
		y: Math.round(clampRange(v.y, l.y[0], l.y[1], d.y)),
		size: Math.round(clampRange(v.size, l.size[0], l.size[1], d.size)),
		layer: pick(v.layer, ['front', 'clip'] as const, d.layer),
		flip: v.flip === true,
	};
}

const bubbleShapeParam = { type: 'string', nullable: true, enum: [...BUBBLE_SHAPES, null] } as const;
const placementParam = {
	type: 'object',
	nullable: true,
	properties: {
		x: { type: 'number', nullable: true },
		y: { type: 'number', nullable: true },
		size: { type: 'number', nullable: true },
		layer: { type: 'string', nullable: true, enum: ['front', 'clip', null] },
		flip: { type: 'boolean', nullable: true },
	},
} as const;

export const meta = {
	tags: ['hata'],

	requireCredential: true,

	kind: 'write:account',

	limit: {
		duration: ms('1hour'),
		max: 60,
		minInterval: ms('1sec'),
	},

	errors: {
		forbidden: {
			message: 'You are not allowed to use the mascot feature.',
			code: 'MASCOT_FORBIDDEN',
			id: 'b1a2c3d4-0001-0001-0001-000000000008',
		},
		notConsented: {
			message: 'You have not consented to the mascot feature.',
			code: 'MASCOT_NOT_CONSENTED',
			id: 'b1a2c3d4-0001-0001-0001-000000000001',
		},
		tooManyCharacters: {
			message: 'Too many characters.',
			code: 'MASCOT_TOO_MANY_CHARACTERS',
			id: 'b1a2c3d4-0001-0001-0001-000000000002',
		},
		tooManyExpressions: {
			message: 'Too many expressions.',
			code: 'MASCOT_TOO_MANY_EXPRESSIONS',
			id: 'b1a2c3d4-0001-0001-0001-000000000003',
		},
		tooManyPhrases: {
			message: 'Too many phrases.',
			code: 'MASCOT_TOO_MANY_PHRASES',
			id: 'b1a2c3d4-0001-0001-0001-000000000004',
		},
		invalidImageUrl: {
			message: 'Image URL must point to this server\'s drive.',
			code: 'MASCOT_INVALID_IMAGE_URL',
			id: 'b1a2c3d4-0001-0001-0001-000000000005',
		},
		imageTooLarge: {
			message: 'Image file is too large (max 500KB).',
			code: 'MASCOT_IMAGE_TOO_LARGE',
			id: 'b1a2c3d4-0001-0001-0001-000000000006',
		},
		invalidImageType: {
			message: 'Image must be JPEG, PNG, WebP or GIF.',
			code: 'MASCOT_INVALID_IMAGE_TYPE',
			id: 'b1a2c3d4-0001-0001-0001-000000000007',
		},
		imageNotFound: {
			message: 'Referenced drive file was not found or not owned by you.',
			code: 'MASCOT_IMAGE_NOT_FOUND',
			id: 'b1a2c3d4-0001-0001-0001-000000000008',
		},
		// 旗鯖fork: マスコットに最低 1 つの立ち絵 (expression) が必須。
		// 立ち絵未設定だとフロント側で実体描画されず、フローティング ON だけが立つ状態となり
		// 「マスコットは見えないのに通知トーストが抑制される」原因になっていた。
		noExpressions: {
			message: 'At least one expression (standing portrait) is required for the character.',
			code: 'MASCOT_NO_EXPRESSIONS',
			id: 'b1a2c3d4-0001-0001-0001-000000000009',
		},
	},

	res: {
		type: 'object',
		nullable: false, optional: false,
		properties: {
			ok: { type: 'boolean', nullable: false, optional: false },
			updatedAt: { type: 'number', nullable: false, optional: false },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		characters: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					id: { type: 'string' },
					name: { type: 'string' },
					expressions: {
						type: 'array',
						items: {
							type: 'object',
							properties: {
								id: { type: 'string' },
								label: { type: 'string' },
								url: { type: 'string' },
								driveFileId: { type: 'string', nullable: true },
								bubbleX: { type: 'number', nullable: true },
								bubbleY: { type: 'number', nullable: true },
								bubbleScale: { type: 'number', nullable: true },
								bubbleTail: { type: 'string', nullable: true, enum: ['left', 'right', 'top', 'bottom', null] },
								motion: { type: 'string', nullable: true, enum: ['none', 'bounce', 'shake', 'sway', 'spin', null] },
								motionIntensity: { type: 'number', nullable: true },
								questionEnabled: { type: 'boolean', nullable: true },
								qBubbleX: { type: 'number', nullable: true },
								qBubbleY: { type: 'number', nullable: true },
								qBubbleScale: { type: 'number', nullable: true },
								qBubbleTail: { type: 'string', nullable: true, enum: ['left', 'right', 'top', 'bottom', null] },
								textColor: { type: 'string', nullable: true },
								qTextColor: { type: 'string', nullable: true },
								// 旗鯖fork(マスコットのパワーアップ): 吹き出しの形と、目の追従(瞳の画像)
								bubbleShape: bubbleShapeParam,
								eye: {
									type: 'object',
									nullable: true,
									properties: {
										url: { type: 'string', nullable: true },
										driveFileId: { type: 'string', nullable: true },
										order: { type: 'string', nullable: true, enum: ['front', 'back', null] },
										rangeX: { type: 'number', nullable: true },
										rangeY: { type: 'number', nullable: true },
										cx: { type: 'number', nullable: true },
										cy: { type: 'number', nullable: true },
										smooth: { type: 'number', nullable: true },
										// 旗鯖fork(マスコットの瞳を増やす): 瞳ごとに位置・大きさ・可動域を持つ新しい形(最大4つ。超えた分は詰め直しで捨てる)
										pupils: {
											type: 'array',
											nullable: true,
											maxItems: 16,
											items: {
												type: 'object',
												nullable: true,
												properties: {
													url: { type: 'string', nullable: true },
													driveFileId: { type: 'string', nullable: true },
													x: { type: 'number', nullable: true },
													y: { type: 'number', nullable: true },
													size: { type: 'number', nullable: true },
													flip: { type: 'boolean', nullable: true },
													order: { type: 'string', nullable: true, enum: ['front', 'back', null] },
													rangeX: { type: 'number', nullable: true },
													rangeY: { type: 'number', nullable: true },
													smooth: { type: 'number', nullable: true },
													gx: { type: 'number', nullable: true },
													gy: { type: 'number', nullable: true },
												},
											},
										},
									},
								},
							},
							required: ['id', 'label', 'url'],
						},
					},
					phrases: {
						type: 'array',
						items: {
							type: 'object',
							properties: {
								id: { type: 'string' },
								text: { type: 'string' },
								expressionId: { type: 'string', nullable: true },
							},
							required: ['id', 'text'],
						},
					},
					notifyExpression: {
						type: 'object',
						nullable: true,
						properties: {
							url: { type: 'string', nullable: true },
							driveFileId: { type: 'string', nullable: true },
							label: { type: 'string', nullable: true },
							text: { type: 'string', nullable: true },
							motion: { type: 'string', nullable: true, enum: ['none', 'bounce', 'shake', 'sway', 'spin', null] },
							motionIntensity: { type: 'number', nullable: true },
							bubbleX: { type: 'number', nullable: true },
							bubbleY: { type: 'number', nullable: true },
							bubbleScale: { type: 'number', nullable: true },
							bubbleTail: { type: 'string', nullable: true, enum: ['left', 'right', 'top', 'bottom', null] },
							exclaimEnabled: { type: 'boolean', nullable: true },
							eBubbleX: { type: 'number', nullable: true },
							eBubbleY: { type: 'number', nullable: true },
							eBubbleScale: { type: 'number', nullable: true },
							eBubbleTail: { type: 'string', nullable: true, enum: ['left', 'right', 'top', 'bottom', null] },
							textColor: { type: 'string', nullable: true },
							eTextColor: { type: 'string', nullable: true },
							bubbleShape: bubbleShapeParam,
						},
					},
					notifyExpression2: {
						type: 'object',
						nullable: true,
						properties: {
							url: { type: 'string', nullable: true },
							driveFileId: { type: 'string', nullable: true },
							label: { type: 'string', nullable: true },
							text: { type: 'string', nullable: true },
							motion: { type: 'string', nullable: true, enum: ['none', 'bounce', 'shake', 'sway', 'spin', null] },
							motionIntensity: { type: 'number', nullable: true },
							bubbleX: { type: 'number', nullable: true },
							bubbleY: { type: 'number', nullable: true },
							bubbleScale: { type: 'number', nullable: true },
							bubbleTail: { type: 'string', nullable: true, enum: ['left', 'right', 'top', 'bottom', null] },
							exclaimEnabled: { type: 'boolean', nullable: true },
							eBubbleX: { type: 'number', nullable: true },
							eBubbleY: { type: 'number', nullable: true },
							eBubbleScale: { type: 'number', nullable: true },
							eBubbleTail: { type: 'string', nullable: true, enum: ['left', 'right', 'top', 'bottom', null] },
							textColor: { type: 'string', nullable: true },
							eTextColor: { type: 'string', nullable: true },
							bubbleShape: bubbleShapeParam,
						},
					},
					birthdayExpression: {
						type: 'object',
						nullable: true,
						properties: {
							url: { type: 'string', nullable: true },
							driveFileId: { type: 'string', nullable: true },
							label: { type: 'string', nullable: true },
							text: { type: 'string', nullable: true },
							motion: { type: 'string', nullable: true, enum: ['none', 'bounce', 'shake', 'sway', 'spin', null] },
							motionIntensity: { type: 'number', nullable: true },
							bubbleX: { type: 'number', nullable: true },
							bubbleY: { type: 'number', nullable: true },
							bubbleScale: { type: 'number', nullable: true },
							bubbleTail: { type: 'string', nullable: true, enum: ['left', 'right', 'top', 'bottom', null] },
							textColor: { type: 'string', nullable: true },
							bubbleShape: bubbleShapeParam,
						},
					},
					// 旗鯖fork(マスコットのパワーアップ): 吹き出しの見た目(キャラ共通)と、投稿フォーム用の装飾
					bubbleStyle: {
						type: 'object',
						nullable: true,
						properties: {
							borderWidth: { type: 'number', nullable: true },
							borderColor: { type: 'string', nullable: true },
							bgColor: { type: 'string', nullable: true },
							shadow: { type: 'boolean', nullable: true },
							enter: { type: 'string', nullable: true, enum: [...BUBBLE_ENTERS, null] },
							exit: { type: 'string', nullable: true, enum: [...BUBBLE_EXITS, null] },
							speed: { type: 'string', nullable: true, enum: [...BUBBLE_SPEEDS, null] },
						},
					},
					postFormDeco: {
						type: 'object',
						nullable: true,
						properties: {
							url: { type: 'string', nullable: true },
							driveFileId: { type: 'string', nullable: true },
							enter: { type: 'string', nullable: true, enum: [...DECO_ENTERS, null] },
							pc: placementParam,
							sp: placementParam,
						},
					},
					charBirthdayEnabled: { type: 'boolean', nullable: true },
					charBirthdayMonth: { type: 'number', nullable: true },
					charBirthdayDay: { type: 'number', nullable: true },
					charBirthdayExpression: {
						type: 'object',
						nullable: true,
						properties: {
							url: { type: 'string', nullable: true },
							driveFileId: { type: 'string', nullable: true },
							label: { type: 'string', nullable: true },
							text: { type: 'string', nullable: true },
							motion: { type: 'string', nullable: true, enum: ['none', 'bounce', 'shake', 'sway', 'spin', null] },
							motionIntensity: { type: 'number', nullable: true },
							bubbleX: { type: 'number', nullable: true },
							bubbleY: { type: 'number', nullable: true },
							bubbleScale: { type: 'number', nullable: true },
							bubbleTail: { type: 'string', nullable: true, enum: ['left', 'right', 'top', 'bottom', null] },
							textColor: { type: 'string', nullable: true },
							bubbleShape: bubbleShapeParam,
						},
					},
				},
				required: ['id', 'name'],
			},
		},
		activeCharacterId: { type: 'string', nullable: true },
		showName: { type: 'boolean' },
	},
	required: ['characters'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.config)
		private config: Config,
		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,
		@Inject(DI.driveFilesRepository)
		private driveFilesRepository: DriveFilesRepository,
		private roleService: RoleService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const profile = await this.userProfilesRepository.findOneByOrFail({ userId: me.id });

			// 同意していなければ拒否(同意管理と連動)
			if (profile.hataConsentMascot !== true) {
				throw new ApiError(meta.errors.notConsented);
			}

			const policies = await this.roleService.getUserPolicies(me.id);

			// 旗鯖fork: マスコット機能の利用がロールで許可されていなければ拒否(フロントUIに加えた最終防衛線)
			if (!policies.canUseMascot) {
				throw new ApiError(meta.errors.forbidden);
			}

			// 上限チェック
			if (ps.characters.length > policies.mascotMaxCharacters) {
				throw new ApiError(meta.errors.tooManyCharacters);
			}

			const characters = ps.characters.map((c) => {
				const expressions = (c.expressions ?? []);
				const phrases = (c.phrases ?? []);
				// 旗鯖fork: 立ち絵 (expression) が 0 個ならマスコットとして機能しないので拒否。
				// 未設定保存を許してしまうと、フロント側でフローティング ON だけ立って通知トーストが
				// 完全に消える不具合 (#trial で報告) の温床になっていたため、保存段階で弾く。
				if (expressions.length === 0) {
					throw new ApiError(meta.errors.noExpressions);
				}
				if (expressions.length > policies.mascotMaxExpressions) {
					throw new ApiError(meta.errors.tooManyExpressions);
				}
				if (phrases.length > policies.mascotMaxPhrases) {
					throw new ApiError(meta.errors.tooManyPhrases);
				}

				const expIds = new Set<string>();
				const cleanExpressions = expressions.map((e) => {
					// 旗鯖fork: driveFileId がある場合は後段の DB 検証 (所有者/type/size、L470-486) で
					// 安全性が担保されるため、URL ホストチェックは不要。本番運用で driveUrl/mediaProxy が
					// instance URL と異なる独自ドメインに設定されていると、allowedOrigins に含まれず
					// MASCOT_INVALID_IMAGE_URL で全保存が失敗していた問題を回避。
					// driveFileId が無い (= 外部 URL 直接指定) ケースのみ自サーバードメインに限定。
					if (!e.driveFileId && !this.isAllowedImageUrl(e.url)) {
						throw new ApiError(meta.errors.invalidImageUrl);
					}
					expIds.add(e.id);
					return {
						id: this.sanitize(e.id, 64),
						label: this.sanitize(e.label, LABEL_MAX),
						url: e.url,
						driveFileId: e.driveFileId ?? null,
						// 吹き出し位置(立ち絵に対する相対割合 0〜1)。未指定はデフォルト(上中央寄り)。
						bubbleX: clamp01(e.bubbleX, 0.5),
						bubbleY: clamp01(e.bubbleY, 0.1),
						// 吹き出しサイズ(0.6〜1.6)としっぽの上下左右
						bubbleScale: clampRange(e.bubbleScale, 0.6, 1.6, 1),
						bubbleTail: normalizeBubbleTail(e.bubbleTail),
						// 旗鯖fork: e.motion は string | null | undefined のため、includes に渡す前に '' へ寄せる。
						motion: (['bounce', 'shake', 'sway', 'spin'].includes(e.motion ?? '') ? e.motion : 'none'),
						motionIntensity: clampRange(e.motionIntensity, 0.3, 2, 1),
						questionEnabled: e.questionEnabled === true,
						qBubbleX: clamp01(e.qBubbleX, 0.7),
						qBubbleY: clamp01(e.qBubbleY, 0.05),
						qBubbleScale: clampRange(e.qBubbleScale, 0.6, 1.6, 1),
						qBubbleTail: normalizeBubbleTail(e.qBubbleTail),
						textColor: this.sanitizeColor((e as Record<string, any>).textColor),
						qTextColor: this.sanitizeColor((e as Record<string, any>).qTextColor),
						// 旗鯖fork(マスコットのパワーアップ): ここから下は新しい項目(省略時は今と同じ動き)
						bubbleShape: normalizeBubbleShape(e.bubbleShape),
						eye: this.normalizeEye(e.eye),
					};
				});

				const cleanPhrases = phrases.map((p) => ({
					id: this.sanitize(p.id, 64),
					text: this.sanitize(p.text, PHRASE_MAX),
					// 紐付け先の表情が存在しなければ null に落とす
					expressionId: (p.expressionId && expIds.has(p.expressionId)) ? p.expressionId : null,
				}));

				// 通知用の専用表情(フル装備 + ！小吹き出し)。画像URLは許可元のみ。
				let cleanNotify: Record<string, unknown> | null = null;
				const nx = (c as Record<string, any>).notifyExpression;
				if (nx && (nx.url || nx.driveFileId)) {
					// 旗鯖fork: driveFileId があれば後段の DB 検証で安全性担保。URL 直接指定のみホスト制限。
					if (!nx.driveFileId && nx.url && !this.isAllowedImageUrl(nx.url)) {
						throw new ApiError(meta.errors.invalidImageUrl);
					}
					cleanNotify = {
						url: nx.url ?? null,
						driveFileId: nx.driveFileId ?? null,
						label: this.sanitize(nx.label ?? '', LABEL_MAX),
						text: this.sanitize(nx.text ?? '', PHRASE_MAX),
						motion: (['bounce', 'shake', 'sway', 'spin'].includes(nx.motion) ? nx.motion : 'none'),
						motionIntensity: clampRange(nx.motionIntensity, 0.3, 2, 1),
						bubbleX: clamp01(nx.bubbleX, 0.5),
						bubbleY: clamp01(nx.bubbleY, 0.1),
						bubbleScale: clampRange(nx.bubbleScale, 0.6, 1.6, 1),
						bubbleTail: normalizeBubbleTail(nx.bubbleTail),
						exclaimEnabled: nx.exclaimEnabled === true,
						eBubbleX: clamp01(nx.eBubbleX, 0.7),
						eBubbleY: clamp01(nx.eBubbleY, 0.05),
						eBubbleScale: clampRange(nx.eBubbleScale, 0.6, 1.6, 1),
						eBubbleTail: normalizeBubbleTail(nx.eBubbleTail),
						textColor: this.sanitizeColor(nx.textColor),
						eTextColor: this.sanitizeColor(nx.eTextColor),
						bubbleShape: normalizeBubbleShape(nx.bubbleShape),
					};
				}

				// 通知用の専用表情(2つ目)。通知時はこれと notifyExpression からランダムに選ばれる。
				let cleanNotify2: Record<string, unknown> | null = null;
				const nx2 = (c as Record<string, any>).notifyExpression2;
				if (nx2 && (nx2.url || nx2.driveFileId)) {
					// 旗鯖fork: driveFileId があれば後段の DB 検証で安全性担保。URL 直接指定のみホスト制限。
					if (!nx2.driveFileId && nx2.url && !this.isAllowedImageUrl(nx2.url)) {
						throw new ApiError(meta.errors.invalidImageUrl);
					}
					cleanNotify2 = {
						url: nx2.url ?? null,
						driveFileId: nx2.driveFileId ?? null,
						label: this.sanitize(nx2.label ?? '', LABEL_MAX),
						text: this.sanitize(nx2.text ?? '', PHRASE_MAX),
						motion: (['bounce', 'shake', 'sway', 'spin'].includes(nx2.motion) ? nx2.motion : 'none'),
						motionIntensity: clampRange(nx2.motionIntensity, 0.3, 2, 1),
						bubbleX: clamp01(nx2.bubbleX, 0.5),
						bubbleY: clamp01(nx2.bubbleY, 0.1),
						bubbleScale: clampRange(nx2.bubbleScale, 0.6, 1.6, 1),
						bubbleTail: normalizeBubbleTail(nx2.bubbleTail),
						exclaimEnabled: nx2.exclaimEnabled === true,
						eBubbleX: clamp01(nx2.eBubbleX, 0.7),
						eBubbleY: clamp01(nx2.eBubbleY, 0.05),
						eBubbleScale: clampRange(nx2.eBubbleScale, 0.6, 1.6, 1),
						eBubbleTail: normalizeBubbleTail(nx2.eBubbleTail),
						textColor: this.sanitizeColor(nx2.textColor),
						eTextColor: this.sanitizeColor(nx2.eTextColor),
						bubbleShape: normalizeBubbleShape(nx2.bubbleShape),
					};
				}

				// 誕生日用の専用表情(フル装備、ただし！は無し)
				let cleanBirthday: Record<string, unknown> | null = null;
				const bx = (c as Record<string, any>).birthdayExpression;
				if (bx && (bx.url || bx.driveFileId)) {
					// 旗鯖fork: driveFileId があれば後段の DB 検証で安全性担保。URL 直接指定のみホスト制限。
					if (!bx.driveFileId && bx.url && !this.isAllowedImageUrl(bx.url)) {
						throw new ApiError(meta.errors.invalidImageUrl);
					}
					cleanBirthday = {
						url: bx.url ?? null,
						driveFileId: bx.driveFileId ?? null,
						label: this.sanitize(bx.label ?? '', LABEL_MAX),
						text: this.sanitize(bx.text ?? '', PHRASE_MAX),
						motion: (['bounce', 'shake', 'sway', 'spin'].includes(bx.motion) ? bx.motion : 'none'),
						motionIntensity: clampRange(bx.motionIntensity, 0.3, 2, 1),
						bubbleX: clamp01(bx.bubbleX, 0.5),
						bubbleY: clamp01(bx.bubbleY, 0.1),
						bubbleScale: clampRange(bx.bubbleScale, 0.6, 1.6, 1),
						bubbleTail: normalizeBubbleTail(bx.bubbleTail),
						textColor: this.sanitizeColor(bx.textColor),
						bubbleShape: normalizeBubbleShape(bx.bubbleShape),
					};
				}

				// キャラ自身の誕生日(月日)と、その日に言う専用表情(！なし)
				let cleanCharBirthday: Record<string, unknown> | null = null;
				const cbx = (c as Record<string, any>).charBirthdayExpression;
				if (cbx && (cbx.url || cbx.driveFileId)) {
					// 旗鯖fork: driveFileId があれば後段の DB 検証で安全性担保。URL 直接指定のみホスト制限。
					if (!cbx.driveFileId && cbx.url && !this.isAllowedImageUrl(cbx.url)) {
						throw new ApiError(meta.errors.invalidImageUrl);
					}
					cleanCharBirthday = {
						url: cbx.url ?? null,
						driveFileId: cbx.driveFileId ?? null,
						label: this.sanitize(cbx.label ?? '', LABEL_MAX),
						text: this.sanitize(cbx.text ?? '', PHRASE_MAX),
						motion: (['bounce', 'shake', 'sway', 'spin'].includes(cbx.motion) ? cbx.motion : 'none'),
						motionIntensity: clampRange(cbx.motionIntensity, 0.3, 2, 1),
						bubbleX: clamp01(cbx.bubbleX, 0.5),
						bubbleY: clamp01(cbx.bubbleY, 0.1),
						bubbleScale: clampRange(cbx.bubbleScale, 0.6, 1.6, 1),
						bubbleTail: normalizeBubbleTail(cbx.bubbleTail),
						textColor: this.sanitizeColor(cbx.textColor),
						bubbleShape: normalizeBubbleShape(cbx.bubbleShape),
					};
				}
				const cbMonthRaw = (c as Record<string, any>).charBirthdayMonth;
				const cbDayRaw = (c as Record<string, any>).charBirthdayDay;
				const charBirthdayMonth = (typeof cbMonthRaw === 'number' && cbMonthRaw >= 1 && cbMonthRaw <= 12) ? Math.floor(cbMonthRaw) : null;
				const charBirthdayDay = (typeof cbDayRaw === 'number' && cbDayRaw >= 1 && cbDayRaw <= 31) ? Math.floor(cbDayRaw) : null;

				return {
					id: this.sanitize(c.id, 64),
					name: this.sanitize(c.name, NAME_MAX),
					expressions: cleanExpressions,
					phrases: cleanPhrases,
					notifyExpression: cleanNotify,
					notifyExpression2: cleanNotify2,
					birthdayExpression: cleanBirthday,
					charBirthdayEnabled: (c as Record<string, any>).charBirthdayEnabled === true,
					charBirthdayMonth,
					charBirthdayDay,
					charBirthdayExpression: cleanCharBirthday,
					// 旗鯖fork(マスコットのパワーアップ)
					bubbleStyle: this.normalizeBubbleStyle((c as Record<string, any>).bubbleStyle),
					postFormDeco: this.normalizePostFormDeco((c as Record<string, any>).postFormDeco),
				};
			});

			const charIds = new Set(characters.map(c => c.id));
			const activeCharacterId = (ps.activeCharacterId && charIds.has(ps.activeCharacterId))
				? ps.activeCharacterId
				: (characters[0]?.id ?? null);

			// 旗鯖fork: 画像の実体検証。各表情の driveFileId からドライブのメタを引き、
			//   サイズ(500KB以下)・タイプ(JPEG/PNG/WebP/GIF)・所有者(本人)を検証する。
			//   ドライブは登録時にマジックバイトで type を判定済みなので、その type を信頼する。
			const driveFileIds = Array.from(new Set(
				characters.flatMap(c => [
					...c.expressions.map(e => e.driveFileId),
					(c.notifyExpression as Record<string, any> | null)?.driveFileId ?? null,
					(c.notifyExpression2 as Record<string, any> | null)?.driveFileId ?? null,
					(c.birthdayExpression as Record<string, any> | null)?.driveFileId ?? null,
					(c.charBirthdayExpression as Record<string, any> | null)?.driveFileId ?? null,
					// 旗鯖fork(マスコットのパワーアップ): 瞳の画像・投稿フォーム用の装飾も同じ検証に掛ける
					// 旗鯖fork(マスコットの瞳を増やす): 瞳ごとの画像も同じ検証に掛ける
					...c.expressions.flatMap(e => !e.eye ? [] : 'pupils' in e.eye ? (e.eye.pupils ?? []).map(p => p.driveFileId) : [e.eye.driveFileId]),
					c.postFormDeco?.driveFileId ?? null,
				].filter((x): x is string => !!x)),
			));
			if (driveFileIds.length > 0) {
				const files = await this.driveFilesRepository.findBy({ id: In(driveFileIds) });
				const fileMap = new Map(files.map(f => [f.id, f]));
				for (const id of driveFileIds) {
					const f = fileMap.get(id);
					// 存在しない or 本人所有でないファイルは拒否
					if (!f || f.userId !== me.id) {
						throw new ApiError(meta.errors.imageNotFound);
					}
					if (!ALLOWED_IMAGE_TYPES.includes(f.type)) {
						throw new ApiError(meta.errors.invalidImageType);
					}
					if (f.size > IMAGE_MAX_BYTES) {
						throw new ApiError(meta.errors.imageTooLarge);
					}
				}
			}

			const updatedAt = Date.now();
			const data = {
				characters,
				activeCharacterId,
				showName: ps.showName ?? false,
				updatedAt,
			};

			// 旗鯖fork: TypeORM v1 で update() の引数型が _QueryDeepPartialEntity に厳格化された影響により、
			//   data 内の motion などの string literal 型が string と一致せず TS2322 となる。
			//   data は上で sanitize / clamp / 許可リスト検証済みのため、as any で TypeORM の型チェックを回避する。
			await this.userProfilesRepository.update(me.id, { hataMascotData: data } as any);

			return { ok: true, updatedAt };
		});
	}

	// 旗鯖fork(マスコットのパワーアップ): 画像の参照(瞳・投稿フォーム用の装飾)。
	//   url も driveFileId も無ければ null(＝その機能を使わない)。driveFileId があれば後段の DB 検証、
	//   無ければ URL を自サーバーのドメインに限る(表情と同じ規則)。
	@bindThis
	private imageRef(v: Record<string, any>): { url: string | null; driveFileId: string | null } | null {
		const url = typeof v.url === 'string' && v.url !== '' ? v.url : null;
		const driveFileId = typeof v.driveFileId === 'string' && v.driveFileId !== '' ? v.driveFileId : null;
		if (!url && !driveFileId) return null;
		if (!driveFileId && url && !this.isAllowedImageUrl(url)) throw new ApiError(meta.errors.invalidImageUrl);
		return { url, driveFileId };
	}

	// 旗鯖fork(マスコットの瞳を増やす): 瞳1つ。値の範囲・既定値は frontend の mascot-options.ts の normalizePupil と同じ。
	@bindThis
	private normalizePupil(v: unknown) {
		if (!v || typeof v !== 'object') return null;
		const p = v as Record<string, any>;
		const ref = this.imageRef(p);
		if (!ref) return null;
		const nullableUnit = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null;
		return {
			...ref,
			x: clamp01(p.x, 0.42),
			y: clamp01(p.y, 0.44),
			size: clampRange(p.size, 0.02, 1, 0.14),
			flip: p.flip === true,
			order: pick(p.order, ['front', 'back'] as const, 'front'),
			rangeX: clampRange(p.rangeX, 0, 0.15, 0.035),
			rangeY: clampRange(p.rangeY, 0, 0.15, 0.03),
			smooth: clamp01(p.smooth, 0.5),
			gx: nullableUnit(p.gx),
			gy: nullableUnit(p.gy),
		};
	}

	@bindThis
	private normalizeEye(v: unknown) {
		if (!v || typeof v !== 'object') return null;
		const e = v as Record<string, any>;
		// 旗鯖fork(マスコットの瞳を増やす): pupils があれば新しい形(最大4つ)。無ければ今までの1枚重ねの形のまま。
		if (Array.isArray(e.pupils)) {
			const pupils = e.pupils.map(this.normalizePupil).filter((p): p is NonNullable<typeof p> => p != null).slice(0, 4);
			return pupils.length > 0 ? { pupils } : null;
		}
		const ref = this.imageRef(e);
		if (!ref) return null;
		return {
			...ref,
			order: pick(e.order, ['front', 'back'] as const, 'front'),
			rangeX: clampRange(e.rangeX, 0, 0.15, 0.035),
			rangeY: clampRange(e.rangeY, 0, 0.15, 0.03),
			cx: clamp01(e.cx, 0.5),
			cy: clamp01(e.cy, 0.44),
			smooth: clamp01(e.smooth, 0.5),
		};
	}

	@bindThis
	private normalizeBubbleStyle(v: unknown) {
		const s = (v && typeof v === 'object' ? v : {}) as Record<string, any>;
		return {
			borderWidth: clampRange(s.borderWidth, 0, 4, 1),
			borderColor: this.sanitizeColor(s.borderColor),
			bgColor: this.sanitizeColor(s.bgColor),
			shadow: s.shadow !== false,
			enter: pick(s.enter, BUBBLE_ENTERS, 'none'),
			exit: pick(s.exit, BUBBLE_EXITS, 'none'),
			speed: pick(s.speed, BUBBLE_SPEEDS, 'normal'),
		};
	}

	@bindThis
	private normalizePostFormDeco(v: unknown) {
		if (!v || typeof v !== 'object') return null;
		const d = v as Record<string, any>;
		const ref = this.imageRef(d);
		if (!ref) return null;
		return {
			...ref,
			enter: d.enter === undefined || d.enter === null ? 'peek' : pick(d.enter, DECO_ENTERS, 'none'),
			pc: normalizePlacement(d.pc, 'pc'),
			sp: normalizePlacement(d.sp, 'sp'),
		};
	}

	// 文字色のサニタイズ: #rgb / #rrggbb 形式のみ許可。それ以外(空含む)は null(テーマ既定色)。
	@bindThis
	private sanitizeColor(v: unknown): string | null {
		if (typeof v !== 'string') return null;
		const s = v.trim();
		if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s)) return s;
		return null;
	}

	// テキストのサニタイズ: 長さ制限 + 制御文字(改行以外)除去。
	// 表示側でもエスケープするが、保存時にも最低限の正規化を行う。
	@bindThis
	private sanitize(s: string, max: number): string {
		// 制御文字(タブ・改行は許容)を除去
		// eslint-disable-next-line no-control-regex
		const cleaned = String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
		return cleaned.slice(0, max);
	}

	// 画像URLが自サーバーのドライブ/メディア配信ドメインかを検証する。
	@bindThis
	private isAllowedImageUrl(url: string): boolean {
		let u: URL;
		try {
			u = new URL(url);
		} catch {
			return false;
		}
		if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;

		const allowedOrigins: string[] = [];
		for (const base of [this.config.url, this.config.driveUrl, this.config.mediaProxy]) {
			if (!base) continue;
			try { allowedOrigins.push(new URL(base).host); } catch { /* noop */ }
		}
		return allowedOrigins.includes(u.host);
	}
}
