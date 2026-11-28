/* SPDX-License-Identifier: AGPL-3.0-only */
import type * as Misskey from 'cherrypick-js';
import type { HataFeedCategory, HataFeedStatus } from '@/utility/hatafeed.js';

export type HataFeedHomeIssue = {
	id: string; number: number; title: string; status: HataFeedStatus; category: HataFeedCategory;
	createdAt: string; createdBy?: Misskey.entities.UserLite | null; assignees?: Misskey.entities.UserLite[];
	pinned?: boolean; closed?: boolean; commentsCount: number; agreementsCount: number;
};
