/* SPDX-License-Identifier: AGPL-3.0-only */
import type { MiAvatarDecoration } from '@/models/AvatarDecoration.js';

export type AvatarDecorationUnavailableReason = 'role' | 'achievement' | 'notStarted' | 'expired';
type DecorationAvailability = Pick<MiAvatarDecoration, 'requiresHataskFlowerCompletion' | 'availableFrom' | 'availableUntil'>;

/** The start is inclusive; the end is exclusive, including already equipped decorations. */
export function avatarDecorationUnavailableReason(
	decoration: DecorationAvailability,
	options: { now: number; hasCompletedHataskFlower: boolean; hasRequiredRole?: boolean },
): AvatarDecorationUnavailableReason | null {
	if (decoration.availableFrom != null && decoration.availableFrom.getTime() > options.now) return 'notStarted';
	if (decoration.availableUntil != null && decoration.availableUntil.getTime() <= options.now) return 'expired';
	if (decoration.requiresHataskFlowerCompletion && !options.hasCompletedHataskFlower) return 'achievement';
	if (options.hasRequiredRole === false) return 'role';
	return null;
}

export { parseRfc3339Date as parseAvatarDecorationDate } from '@/misc/parse-rfc3339-date.js';
