/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import RE2 from 're2';
import * as mfm from 'mfm-js';
import { Inject, Injectable } from '@nestjs/common';
import ms from 'ms';
import { extractCustomEmojisFromMfm, extractCustomEmojisFromProfileFields } from '@/misc/extract-custom-emojis-from-mfm.js';
import { extractHashtags } from '@/misc/extract-hashtags.js';
import * as Acct from '@/misc/acct.js';
import type { UsersRepository, DriveFilesRepository, MiMeta, UserProfilesRepository, PagesRepository } from '@/models/_.js';
import type { MiLocalUser, MiUser } from '@/models/User.js';
import { birthdaySchema, descriptionSchema, fieldNameSchema, fieldValueSchema, followedMessageSchema, locationSchema, nameSchema } from '@/models/User.js';
import { MAX_USER_EMOJIS } from '@/const.js';
import type { MiUserProfile } from '@/models/UserProfile.js';
import { normalizeTag } from '@/misc/normalize-tag.js';
import { langmap } from '@/misc/langmap.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { UserFollowingService } from '@/core/UserFollowingService.js';
import { AccountUpdateService } from '@/core/AccountUpdateService.js';
import { UtilityService } from '@/core/UtilityService.js';
import { HashtagService } from '@/core/HashtagService.js';
import { DI } from '@/di-symbols.js';
import { RolePolicies, RoleService } from '@/core/RoleService.js';
import { CacheService } from '@/core/CacheService.js';
import { RemoteUserResolveService } from '@/core/RemoteUserResolveService.js';
import { DriveFileEntityService } from '@/core/entities/DriveFileEntityService.js';
import { HttpRequestService } from '@/core/HttpRequestService.js';
import type { Config } from '@/config.js';
import { AvatarDecorationService } from '@/core/AvatarDecorationService.js';
import { notificationRecieveConfig } from '@/models/json-schema/user.js';
import { noteCharmSettingsSchema, validateNoteCharmUpdate } from '@/misc/note-charm.js';
import { AchievementService } from '@/core/AchievementService.js';
// 旗鯖fork: ほかのサーバーに見える列が変わったときだけ ActivityPub Update を送る
import { hasFederatedChange } from '@/misc/profile-federation.js';
import { parseUntrustedHtml } from '@/misc/parse-untrusted-html.js';
import { ApiLoggerService } from '../../ApiLoggerService.js';
import { ApiError } from '../../error.js';
import { RateLimiterService } from '../../RateLimiterService.js';

// 旗鯖fork: ほかのサーバーへ通信する更新（Update の配信・移行元の問い合わせ・リンクの確認）だけを、別に 1 時間 20 回までにする
export const FEDERATED_PROFILE_UPDATE_RATE_LIMIT = { key: 'i/update:federated', duration: ms('1hour'), max: 20 } as const;

export const meta = {
	tags: ['account'],

	requireCredential: true,

	kind: 'write:account',

	// 旗鯖fork: 通信しない更新（ミュートなど）は 120 回まで。通信する更新は FEDERATED_PROFILE_UPDATE_RATE_LIMIT で 20 回に絞る
	limit: {
		duration: ms('1hour'),
		max: 120,
	},

	errors: {
		noSuchAvatar: {
			message: 'No such avatar file.',
			code: 'NO_SUCH_AVATAR',
			id: '539f3a45-f215-4f81-a9a8-31293640207f',
		},

		noSuchBanner: {
			message: 'No such banner file.',
			code: 'NO_SUCH_BANNER',
			id: '0d8f5629-f210-41c2-9433-735831a58595',
		},

		avatarNotAnImage: {
			message: 'The file specified as an avatar is not an image.',
			code: 'AVATAR_NOT_AN_IMAGE',
			id: 'f419f9f8-2f4d-46b1-9fb4-49d3a2fd7191',
		},

		bannerNotAnImage: {
			message: 'The file specified as a banner is not an image.',
			code: 'BANNER_NOT_AN_IMAGE',
			id: '75aedb19-2afd-4e6d-87fc-67941256fa60',
		},

		avatarIsSensitive: {
			message: 'The file specified as an avatar is marked as sensitive.',
			code: 'AVATAR_IS_SENSITIVE',
			id: '71bb5e53-4742-4609-b465-36081e131208',
		},

		bannerIsSensitive: {
			message: 'The file specified as a banner is marked as sensitive.',
			code: 'BANNER_IS_SENSITIVE',
			id: 'e148b34c-9f33-4300-93e0-7817008fb366',
		},

		noSuchPage: {
			message: 'No such page.',
			code: 'NO_SUCH_PAGE',
			id: '8e01b590-7eb9-431b-a239-860e086c408e',
		},

		invalidRegexp: {
			message: 'Invalid Regular Expression.',
			code: 'INVALID_REGEXP',
			id: '0d786918-10df-41cd-8f33-8dec7d9a89a5',
		},

		tooManyMutedWords: {
			message: 'Too many muted words.',
			code: 'TOO_MANY_MUTED_WORDS',
			id: '010665b1-a211-42d2-bc64-8f6609d79785',
		},

		noSuchUser: {
			message: 'No such user.',
			code: 'NO_SUCH_USER',
			id: 'fcd2eef9-a9b2-4c4f-8624-038099e90aa5',
		},

		uriNull: {
			message: 'User ActivityPup URI is null.',
			code: 'URI_NULL',
			id: 'bf326f31-d430-4f97-9933-5d61e4d48a23',
		},

		forbiddenToSetYourself: {
			message: 'You can\'t set yourself as your own alias.',
			code: 'FORBIDDEN_TO_SET_YOURSELF',
			id: '25c90186-4ab0-49c8-9bba-a1fa6c202ba4',
		},

		invalidNoteCharmFile: {
			message: 'The note charm must use your non-sensitive PNG, WebP or JPEG file up to 5 MiB.',
			code: 'INVALID_NOTE_CHARM_FILE',
			id: '934b07a3-0bb3-49cc-954e-7d7505ff394b',
		},

		noteCharmNotConsented: {
			message: 'You must agree to the note charm terms before using this feature.',
			code: 'NOTE_CHARM_NOT_CONSENTED',
			id: '017f8d7c-d8f0-4bbb-ae6c-35a5a41547b2',
		},

		restrictedByRole: {
			message: 'This feature is restricted by your role.',
			code: 'RESTRICTED_BY_ROLE',
			id: '8feff0ba-5ab5-585b-31f4-4df816663fad',
		},

		nameContainsProhibitedWords: {
			message: 'Your new name contains prohibited words.',
			code: 'YOUR_NAME_CONTAINS_PROHIBITED_WORDS',
			id: '0b3f9f6a-2f4d-4b1f-9fb4-49d3a2fd7191',
			httpStatusCode: 422,
		},
	},

	res: {
		type: 'object',
		optional: false, nullable: false,
		ref: 'MeDetailed',
	},
} as const;

const muteWords = { type: 'array', items: { oneOf: [
	{ type: 'array', items: { type: 'string' } },
	{ type: 'string' },
] } } as const;

/** 上限は30日程度にしておく */
const FOLLOW_APPROVAL_MAX_SECONDS = 30 * 24 * 60 * 60;

export const paramDef = {
	type: 'object',
	properties: {
		name: { ...nameSchema, nullable: true },
		description: { ...descriptionSchema, nullable: true },
		followedMessage: { ...followedMessageSchema, nullable: true },
		location: { ...locationSchema, nullable: true },
		birthday: { ...birthdaySchema, nullable: true },
		lang: { type: 'string', enum: [null, ...Object.keys(langmap)] as string[], nullable: true },
		noteCharm: noteCharmSettingsSchema,
		avatarId: { type: 'string', format: 'misskey:id', nullable: true },
		avatarDecorations: { type: 'array', maxItems: 16, items: {
			type: 'object',
			properties: {
				id: { type: 'string', format: 'misskey:id' },
				angle: { type: 'number', nullable: true, maximum: 0.5, minimum: -0.5 },
				flipH: { type: 'boolean', nullable: true },
				offsetX: { type: 'number', nullable: true, maximum: 0.25, minimum: -0.25 },
				offsetY: { type: 'number', nullable: true, maximum: 0.25, minimum: -0.25 },
				scale: { type: 'number', nullable: true, maximum: 1.5, minimum: 0.5 },
				opacity: { type: 'number', nullable: true, maximum: 1, minimum: 0.1 },
			},
			required: ['id'],
		} },
		bannerId: { type: 'string', format: 'misskey:id', nullable: true },
		fields: {
			type: 'array',
			minItems: 0,
			maxItems: 16,
			items: {
				type: 'object',
				properties: {
					name: fieldNameSchema,
					value: fieldValueSchema,
				},
				required: ['name', 'value'],
			},
		},
		isLocked: { type: 'boolean' },
		isExplorable: { type: 'boolean' },
		hideOnlineStatus: { type: 'boolean' },
		publicReactions: { type: 'boolean' },
		showUtageSuccessCount: { type: 'boolean' },
		showUtageInterruptionCount: { type: 'boolean' },
		showHataskFlowerCount: { type: 'boolean' },
		hataskFlowerCount: { type: 'integer', minimum: 0, maximum: 1000000 },
		carefulBot: { type: 'boolean' },
		autoAcceptFollowed: { type: 'boolean' },
		followApprovalLocalSeconds: { type: 'integer', nullable: true, minimum: 0, maximum: FOLLOW_APPROVAL_MAX_SECONDS },
		followApprovalRemoteSeconds: { type: 'integer', nullable: true, minimum: 0, maximum: FOLLOW_APPROVAL_MAX_SECONDS },
		noCrawle: { type: 'boolean' },
		preventAiLearning: { type: 'boolean' },
		requireSigninToViewContents: { type: 'boolean' },
		makeNotesFollowersOnlyBefore: { type: 'integer', nullable: true },
		makeNotesHiddenBefore: { type: 'integer', nullable: true },
		isBot: { type: 'boolean' },
		isCat: { type: 'boolean' },
		injectFeaturedNote: { type: 'boolean' },
		receiveAnnouncementEmail: { type: 'boolean' },
		alwaysMarkNsfw: { type: 'boolean' },
		autoSensitive: { type: 'boolean' },
		followingVisibility: { type: 'string', enum: ['public', 'followers', 'private'] },
		followersVisibility: { type: 'string', enum: ['public', 'followers', 'private'] },
		chatScope: { type: 'string', enum: ['everyone', 'followers', 'following', 'mutual', 'none'] },
		pinnedPageId: { type: 'string', format: 'misskey:id', nullable: true },
		mutedWords: muteWords,
		hardMutedWords: muteWords,
		mutedInstances: { type: 'array', items: {
			type: 'string',
		} },
		notificationRecieveConfig: {
			type: 'object',
			nullable: false,
			properties: {
				note: notificationRecieveConfig,
				follow: notificationRecieveConfig,
				mention: notificationRecieveConfig,
				reply: notificationRecieveConfig,
				renote: notificationRecieveConfig,
				quote: notificationRecieveConfig,
				reaction: notificationRecieveConfig,
				pollEnded: notificationRecieveConfig,
				scheduledNotePosted: notificationRecieveConfig,
				scheduledNotePostFailed: notificationRecieveConfig,
				receiveFollowRequest: notificationRecieveConfig,
				followRequestAccepted: notificationRecieveConfig,
				groupInvited: notificationRecieveConfig,
				roleAssigned: notificationRecieveConfig,
				chatRoomInvitationReceived: notificationRecieveConfig,
				achievementEarned: notificationRecieveConfig,
				app: notificationRecieveConfig,
				hataFeed: notificationRecieveConfig,
				hatady: notificationRecieveConfig,
				hataskFlowerReady: notificationRecieveConfig,
				hataskFlowerBloomed: notificationRecieveConfig,
				hataskZukanUpdated: notificationRecieveConfig,
				hataskFestivalBloomed: notificationRecieveConfig,
				test: notificationRecieveConfig,
			},
		},
		emailNotificationTypes: { type: 'array', items: {
			type: 'string',
		} },
		alsoKnownAs: {
			type: 'array',
			maxItems: 10,
			uniqueItems: true,
			items: { type: 'string' },
		},
		setFederationAvatarShape: { type: 'boolean', nullable: true },
		isSquareAvatars: { type: 'boolean', nullable: true },
	},
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.meta)
		private instanceMeta: MiMeta,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		@Inject(DI.driveFilesRepository)
		private driveFilesRepository: DriveFilesRepository,

		@Inject(DI.pagesRepository)
		private pagesRepository: PagesRepository,

		private userEntityService: UserEntityService,
		private driveFileEntityService: DriveFileEntityService,
		private globalEventService: GlobalEventService,
		private userFollowingService: UserFollowingService,
		private accountUpdateService: AccountUpdateService,
		private remoteUserResolveService: RemoteUserResolveService,
		private apiLoggerService: ApiLoggerService,
		private hashtagService: HashtagService,
		private roleService: RoleService,
		private cacheService: CacheService,
		private httpRequestService: HttpRequestService,
		private avatarDecorationService: AvatarDecorationService,
		private utilityService: UtilityService,
		private achievementService: AchievementService,
		// 旗鯖fork: 通信する更新の回数の制限に使う
		private rateLimiterService: RateLimiterService,
	) {
		super(meta, paramDef, async (ps, _user, token, flashToken) => {
			const user = await this.usersRepository.findOneByOrFail({ id: _user.id }) as MiLocalUser;
			const isSecure = token == null && flashToken == null;

			const updates = {} as Partial<MiUser>;
			const profileUpdates = {} as Partial<MiUserProfile>;

			const profile = await this.userProfilesRepository.findOneByOrFail({ userId: user.id });
			let policies: RolePolicies | null = null;

			// 旗鯖fork: 外と通信する更新を 1 回の呼び出しで 1 回だけ数える。越えたら、何も書く前に 429 を返す
			let federatedCounted = false;
			const countFederatedUpdate = async () => {
				if (federatedCounted) return;
				federatedCounted = true;
				policies ??= await this.roleService.getUserPolicies(user.id);
				if (policies.rateLimitFactor <= 0) return;
				const rateLimit = await this.rateLimiterService.limit(FEDERATED_PROFILE_UPDATE_RATE_LIMIT, user.id, policies.rateLimitFactor);
				if (rateLimit != null) {
					throw new ApiError({
						message: 'Rate limit exceeded. Please try again later.',
						code: 'RATE_LIMIT_EXCEEDED',
						id: 'd5826d14-3982-4d2e-8011-b9e9f02499ef',
						httpStatusCode: 429,
					}, rateLimit.info);
				}
			};

			if (ps.name !== undefined) {
				if (ps.name === null) {
					updates.name = null;
				} else {
					const trimmedName = ps.name.trim();
					updates.name = trimmedName === '' ? null : trimmedName;
				}
			}
			if (ps.description !== undefined) profileUpdates.description = ps.description;
			if (ps.followedMessage !== undefined) profileUpdates.followedMessage = ps.followedMessage;
			if (ps.lang !== undefined) profileUpdates.lang = ps.lang;
			if (ps.location !== undefined) profileUpdates.location = ps.location;
			if (ps.birthday !== undefined) profileUpdates.birthday = ps.birthday;
			if (ps.followingVisibility !== undefined) profileUpdates.followingVisibility = ps.followingVisibility;
			if (ps.followersVisibility !== undefined) profileUpdates.followersVisibility = ps.followersVisibility;
			if (ps.chatScope !== undefined) updates.chatScope = ps.chatScope;

			function checkMuteWordCount(mutedWords: (string[] | string)[], limit: number) {
				// TODO: ちゃんと数える
				const length = JSON.stringify(mutedWords).length;
				if (length > limit) {
					throw new ApiError(meta.errors.tooManyMutedWords);
				}
			}

			function validateMuteWordRegex(mutedWords: (string[] | string)[]) {
				for (const mutedWord of mutedWords) {
					if (typeof mutedWord !== 'string') continue;

					const regexp = mutedWord.match(/^\/(.+)\/(.*)$/);
					if (!regexp) throw new ApiError(meta.errors.invalidRegexp);

					try {
						new RE2(regexp[1], regexp[2]);
					} catch (err) {
						throw new ApiError(meta.errors.invalidRegexp);
					}
				}
			}

			if (ps.mutedWords !== undefined) {
				policies ??= await this.roleService.getUserPolicies(user.id);
				checkMuteWordCount(ps.mutedWords, policies.wordMuteLimit);
				validateMuteWordRegex(ps.mutedWords);

				profileUpdates.mutedWords = ps.mutedWords;
				profileUpdates.enableWordMute = ps.mutedWords.length > 0;
			}
			if (ps.hardMutedWords !== undefined) {
				policies ??= await this.roleService.getUserPolicies(user.id);
				checkMuteWordCount(ps.hardMutedWords, policies.wordMuteLimit);
				validateMuteWordRegex(ps.hardMutedWords);
				profileUpdates.hardMutedWords = ps.hardMutedWords;
			}
			if (ps.mutedInstances !== undefined) profileUpdates.mutedInstances = ps.mutedInstances;
			if (ps.notificationRecieveConfig !== undefined) profileUpdates.notificationRecieveConfig = ps.notificationRecieveConfig;
			if (typeof ps.isLocked === 'boolean') updates.isLocked = ps.isLocked;
			if (typeof ps.isExplorable === 'boolean') updates.isExplorable = ps.isExplorable;
			if (typeof ps.hideOnlineStatus === 'boolean') updates.hideOnlineStatus = ps.hideOnlineStatus;
			if (typeof ps.publicReactions === 'boolean') profileUpdates.publicReactions = ps.publicReactions;
			if (typeof ps.showUtageSuccessCount === 'boolean') profileUpdates.showUtageSuccessCount = ps.showUtageSuccessCount;
			if (typeof ps.showUtageInterruptionCount === 'boolean') profileUpdates.showUtageInterruptionCount = ps.showUtageInterruptionCount;
			if (typeof ps.showHataskFlowerCount === 'boolean') profileUpdates.showHataskFlowerCount = ps.showHataskFlowerCount;
			if (typeof ps.hataskFlowerCount === 'number') profileUpdates.hataskFlowerCount = ps.hataskFlowerCount;
			if (typeof ps.isBot === 'boolean') updates.isBot = ps.isBot;
			if (typeof ps.carefulBot === 'boolean') profileUpdates.carefulBot = ps.carefulBot;
			if (typeof ps.autoAcceptFollowed === 'boolean') profileUpdates.autoAcceptFollowed = ps.autoAcceptFollowed;
			if (ps.followApprovalLocalSeconds !== undefined) profileUpdates.followApprovalLocalSeconds = ps.followApprovalLocalSeconds;
			if (ps.followApprovalRemoteSeconds !== undefined) profileUpdates.followApprovalRemoteSeconds = ps.followApprovalRemoteSeconds;
			if (typeof ps.noCrawle === 'boolean') profileUpdates.noCrawle = ps.noCrawle;
			if (typeof ps.preventAiLearning === 'boolean') profileUpdates.preventAiLearning = ps.preventAiLearning;
			if (typeof ps.requireSigninToViewContents === 'boolean') updates.requireSigninToViewContents = ps.requireSigninToViewContents;
			if ((typeof ps.makeNotesFollowersOnlyBefore === 'number') || (ps.makeNotesFollowersOnlyBefore === null)) updates.makeNotesFollowersOnlyBefore = ps.makeNotesFollowersOnlyBefore;
			if ((typeof ps.makeNotesHiddenBefore === 'number') || (ps.makeNotesHiddenBefore === null)) updates.makeNotesHiddenBefore = ps.makeNotesHiddenBefore;
			if (typeof ps.isCat === 'boolean') updates.isCat = ps.isCat;
			if (typeof ps.injectFeaturedNote === 'boolean') profileUpdates.injectFeaturedNote = ps.injectFeaturedNote;
			if (typeof ps.receiveAnnouncementEmail === 'boolean') profileUpdates.receiveAnnouncementEmail = ps.receiveAnnouncementEmail;
			if (typeof ps.alwaysMarkNsfw === 'boolean') {
				policies ??= await this.roleService.getUserPolicies(user.id);
				if (policies.alwaysMarkNsfw) throw new ApiError(meta.errors.restrictedByRole);
				profileUpdates.alwaysMarkNsfw = ps.alwaysMarkNsfw;
			}
			if (typeof ps.autoSensitive === 'boolean') profileUpdates.autoSensitive = ps.autoSensitive;
			if (ps.emailNotificationTypes !== undefined) profileUpdates.emailNotificationTypes = ps.emailNotificationTypes;

			if (ps.noteCharm !== undefined) {
				if (ps.noteCharm !== null) {
					if (profile.hataConsentNoteCharm !== true) throw new ApiError(meta.errors.noteCharmNotConsented);
					policies ??= await this.roleService.getUserPolicies(user.id);
					if (!policies.canUseNoteCharm) throw new ApiError(meta.errors.restrictedByRole);
					const file = await this.driveFilesRepository.findOneBy({ id: ps.noteCharm.fileId });
					const error = validateNoteCharmUpdate(ps.noteCharm, policies.canUseNoteCharm, user.id, file);
					if (error) throw new ApiError(meta.errors[error]);
				}
				updates.noteCharm = ps.noteCharm;
			}

			if (ps.avatarId) {
				policies ??= await this.roleService.getUserPolicies(user.id);
				if (!policies.canUpdateBioMedia) throw new ApiError(meta.errors.restrictedByRole);

				const avatar = await this.driveFilesRepository.findOneBy({ id: ps.avatarId });

				if (avatar == null || avatar.userId !== user.id) throw new ApiError(meta.errors.noSuchAvatar);
				if (!avatar.type.startsWith('image/')) throw new ApiError(meta.errors.avatarNotAnImage);
				if (avatar.isSensitive) throw new ApiError(meta.errors.avatarIsSensitive);

				updates.avatarId = avatar.id;
				updates.avatarUrl = this.driveFileEntityService.getPublicUrl(avatar, 'avatar');
				updates.avatarBlurhash = avatar.blurhash;
			} else if (ps.avatarId === null) {
				updates.avatarId = null;
				updates.avatarUrl = null;
				updates.avatarBlurhash = null;
			}

			if (ps.bannerId) {
				policies ??= await this.roleService.getUserPolicies(user.id);
				if (!policies.canUpdateBioMedia) throw new ApiError(meta.errors.restrictedByRole);

				const banner = await this.driveFilesRepository.findOneBy({ id: ps.bannerId });

				if (banner == null || banner.userId !== user.id) throw new ApiError(meta.errors.noSuchBanner);
				if (!banner.type.startsWith('image/')) throw new ApiError(meta.errors.bannerNotAnImage);
				if (banner.isSensitive) throw new ApiError(meta.errors.bannerIsSensitive);

				updates.bannerId = banner.id;
				updates.bannerUrl = this.driveFileEntityService.getPublicUrl(banner);
				updates.bannerBlurhash = banner.blurhash;
			} else if (ps.bannerId === null) {
				updates.bannerId = null;
				updates.bannerUrl = null;
				updates.bannerBlurhash = null;
			}

			if (ps.avatarDecorations) {
				policies ??= await this.roleService.getUserPolicies(user.id);
				const decorations = await this.avatarDecorationService.getAll(true);
				const availability = await this.avatarDecorationService.getAvailability(user.id, decorations);

				if (ps.avatarDecorations.length > policies.avatarDecorationLimit) throw new ApiError(meta.errors.restrictedByRole);

				updates.avatarDecorations = ps.avatarDecorations.filter(d => availability.get(d.id) === null).map(d => ({
					id: d.id,
					angle: d.angle ?? 0,
					flipH: d.flipH ?? false,
					offsetX: d.offsetX ?? 0,
					offsetY: d.offsetY ?? 0,
					scale: d.scale ?? 1,
					opacity: d.opacity ?? 1,
				}));
			}

			if (ps.pinnedPageId) {
				const page = await this.pagesRepository.findOneBy({ id: ps.pinnedPageId });

				if (page == null || page.userId !== user.id) throw new ApiError(meta.errors.noSuchPage);

				profileUpdates.pinnedPageId = page.id;
			} else if (ps.pinnedPageId === null) {
				profileUpdates.pinnedPageId = null;
			}

			if (ps.fields) {
				// 旗鯖fork: 保存のあとにリンクの確認で相手のサーバーへ通信するので、保存の前に数える
				await countFederatedUpdate();
				profileUpdates.fields = ps.fields
					.filter(x => typeof x.name === 'string' && x.name.trim() !== '' && typeof x.value === 'string' && x.value.trim() !== '')
					.map(x => {
						return { name: x.name.trim(), value: x.value.trim() };
					});
			}

			if (ps.alsoKnownAs) {
				// 旗鯖fork: 相手のサーバーへの問い合わせ（resolveUser）の前に数える
				await countFederatedUpdate();
				if (_user.movedToUri) {
					throw new ApiError({
						message: 'You have moved your account.',
						code: 'YOUR_ACCOUNT_MOVED',
						id: '56f20ec9-fd06-4fa5-841b-edd6d7d4fa31',
						httpStatusCode: 403,
					});
				}

				// Parse user's input into the old account
				const newAlsoKnownAs = new Set<string>();
				for (const line of ps.alsoKnownAs) {
					if (!line) throw new ApiError(meta.errors.noSuchUser);
					const { username, host } = Acct.parse(line);

					// Retrieve the old account
					const knownAs = await this.remoteUserResolveService.resolveUser(username, host).catch((e) => {
						this.apiLoggerService.logger.warn(`failed to resolve dstination user: ${e}`);
						throw new ApiError(meta.errors.noSuchUser);
					});
					if (knownAs.id === _user.id) throw new ApiError(meta.errors.forbiddenToSetYourself);

					const toUrl = this.userEntityService.getUserUri(knownAs);
					if (!toUrl) throw new ApiError(meta.errors.uriNull);

					newAlsoKnownAs.add(toUrl);
				}

				updates.alsoKnownAs = newAlsoKnownAs.size > 0 ? Array.from(newAlsoKnownAs) : null;
			}

			if (typeof ps.setFederationAvatarShape === 'boolean') updates.setFederationAvatarShape = ps.setFederationAvatarShape;
			if (typeof ps.isSquareAvatars === 'boolean') updates.isSquareAvatars = ps.isSquareAvatars;

			//#region emojis/tags

			let emojis = [] as string[];
			let tags = [] as string[];

			const newName = updates.name === undefined ? user.name : updates.name;
			const newDescription = profileUpdates.description === undefined ? profile.description : profileUpdates.description;
			const newFields = profileUpdates.fields === undefined ? profile.fields : profileUpdates.fields;
			const newFollowedMessage = profileUpdates.followedMessage === undefined ? profile.followedMessage : profileUpdates.followedMessage;

			if (newName != null) {
				let hasProhibitedWords = false;
				if (!await this.roleService.isModerator(user)) {
					hasProhibitedWords = this.utilityService.isKeyWordIncluded(newName, this.instanceMeta.prohibitedWordsForNameOfUser);
				}
				if (hasProhibitedWords) {
					throw new ApiError(meta.errors.nameContainsProhibitedWords);
				}

				const tokens = mfm.parseSimple(newName);
				emojis = emojis.concat(extractCustomEmojisFromMfm(tokens));
			}

			if (newDescription != null) {
				const tokens = mfm.parse(newDescription);
				emojis = emojis.concat(extractCustomEmojisFromMfm(tokens));
				tags = extractHashtags(tokens).map(tag => normalizeTag(tag)).splice(0, 32);
			}

			emojis = emojis.concat(extractCustomEmojisFromProfileFields(newFields));

			if (newFollowedMessage != null) {
				const tokens = mfm.parse(newFollowedMessage);
				emojis = emojis.concat(extractCustomEmojisFromMfm(tokens));
			}

			updates.emojis = [...new Set(emojis)].slice(0, MAX_USER_EMOJIS);
			updates.tags = tags;

			// 旗鯖fork: 絵文字とタグまで決まったあとで、ほかのサーバーに見える列が変わるかを調べて数える
			const federatedChange = hasFederatedChange(user, updates, profile, profileUpdates);
			if (federatedChange) await countFederatedUpdate();

			// ハッシュタグ更新
			this.hashtagService.updateUsertags(user, tags);
			//#endregion

			if (Object.keys(updates).length > 0) {
				await this.usersRepository.update(user.id, updates);
				this.globalEventService.publishInternalEvent('localUserUpdated', { id: user.id });
			}

			// 旗鯖fork: 確認済みの印は追加情報を送ったときだけ消す。更新が空だと TypeORM が例外を出すので呼ばない
			const profileWrites = ps.fields ? { ...profileUpdates, verifiedLinks: [] } : profileUpdates;
			if (Object.keys(profileWrites).length > 0) {
				await this.userProfilesRepository.update(user.id, profileWrites);
			}

			// 旗鯖fork: ほかのサーバーに見える列が変わったときだけ、フォロワーに Update を配信する。
			// - 保存の直後に置く: あとの pack などが失敗しても、次は「変更なし」になって Update が失われないようにする（finally で必ず送る）。
			// - 承認を先にする: 送り先に、いま承認したフォロワーも入るため（publishToFollowers は followings を読む）。
			// - 承認の前にキャッシュを新しくする: 承認の通知が followedMessage をキャッシュから読むため。
			let updatedProfile: MiUserProfile;
			try {
				updatedProfile = await this.userProfilesRepository.findOneByOrFail({ userId: user.id });

				this.cacheService.userProfileCache.set(user.id, updatedProfile);

				// 鍵垢を解除したとき、期間による承認条件も考慮してフォローリクエストを承認
				if (user.isLocked && ps.isLocked === false) {
					await this.userFollowingService.acceptAllFollowRequests(user);
				}
			} finally {
				if (federatedChange) {
					this.accountUpdateService.publishToFollowers(user.id);
				}
			}

			if (updates.noteCharm?.fileId) {
				await this.achievementService.create(user.id, 'noteCharmSet').catch(err => {
					this.apiLoggerService.logger.error('Note charm achievement failed', err);
				});
			}

			const iObj = await this.userEntityService.pack(user.id, user, {
				schema: 'MeDetailed',
				includeSecrets: isSecure,
			});

			// Publish meUpdated event
			this.globalEventService.publishMainStream(user.id, 'meUpdated', iObj);

			// 旗鯖fork: 確認済みの印を消したとき（追加情報を送ったとき）だけリンクを確認し直す
			if (ps.fields) {
				const urls = updatedProfile.fields.filter(x => x.value.startsWith('https://'));
				for (const url of urls) {
					this.verifyLink(url.value, user);
				}
			}

			return iObj;
		});
	}

	private async verifyLink(url: string, user: MiLocalUser) {
		if (!URL.canParse(url)) return;

		try {
			const html = await this.httpRequestService.getHtml(url);

			// 旗鯖fork: 上流 2026.11.1 のセキュリティ修正に合わせ、JSDOM をやめて parseUntrustedHtml (node-html-parser) で読む。
			// JSDOM は閉じタグの無い入れ子が続くと処理時間が爆発するため（64KBで十数秒）。
			const doc = parseUntrustedHtml(html);

			const myLink = `${this.config.url}/@${user.username}`;

			const aEls = Array.from(doc.getElementsByTagName('a'));
			const linkEls = Array.from(doc.getElementsByTagName('link'));

			const includesMyLink = aEls.some(a => a.getAttribute('href') === myLink);
			const includesRelMeLinks = [...aEls, ...linkEls].some(link => (link.getAttribute('rel') ?? '').split(/\s+/).includes('me') && link.getAttribute('href') === myLink);

			if (includesMyLink || includesRelMeLinks) {
				await this.userProfilesRepository.createQueryBuilder('profile').update()
					.where('userId = :userId', { userId: user.id })
					.set({
						verifiedLinks: () => 'array_append("verifiedLinks", :url)',
					})
					.setParameter('url', url)
					.execute();
			}
		} catch (err) {
			// なにもしない
		}
	}
}
