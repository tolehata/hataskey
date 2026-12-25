// SPDX-License-Identifier: AGPL-3.0-only

import { In } from 'typeorm';
import type { MiNote, UsersRepository } from '@/models/_.js';
import type { UserEntityService } from '@/core/entities/UserEntityService.js';
import type { RelayService } from '@/core/RelayService.js';
import type { ApDeliverManagerService } from './ApDeliverManagerService.js';
import type { ApRendererService } from './ApRendererService.js';
import type { IActivity } from './type.js';

export function permitsNoteHost(targets: MiNote['deliveryTargets'], host: string): boolean {
	if (targets == null) return true;
	if (!Array.isArray(targets.hosts)) return false;
	const listed = targets.hosts.includes(host);
	return targets.mode === 'include' ? listed : targets.mode === 'exclude' && !listed;
}

// 指定公開では、メンションや引用があっても受信者を増やさない。
export function noteAudienceIds(note: MiNote): string[] {
	return (note.visibility === 'specified' ? note.visibleUserIds : note.mentions) ?? [];
}

type Services = {
	users: UsersRepository;
	entities: UserEntityService;
	manager: ApDeliverManagerService;
	// 旗鯖fork: 使うのはこれだけ（票の更新では、失敗を記録だけにする物を渡す）
	relay: Pick<RelayService, 'deliverToRelays'>;
	renderer: ApRendererService;
};

/** Create / Announce と、編集・投票による Update で配送範囲をそろえる。 */
export async function deliverNoteActivity(
	note: MiNote, actor: { id: string; host: null }, services: Services, created?: IActivity,
): Promise<void> {
	if (note.localOnly || note.channelId != null || note.userHost != null || actor.id !== note.userId) return;
	if (!['public', 'home', 'followers', 'specified'].includes(note.visibility)) return;
	const { users, entities, manager, relay, renderer } = services;
	let activity = created;
	if (activity == null) {
		const object = await renderer.renderNote(note, false);
		const update = renderer.renderUpdate(object, actor);
		// アカウント更新の公開宛先をノート更新に持ち込まない。
		update.to = object.to ?? [];
		update.cc = object.cc ?? [];
		activity = renderer.addContext(update);
	}

	const dm = manager.createDeliverManager(actor, activity);
	const ids = new Set(noteAudienceIds(note));
	if (note.visibility !== 'specified') {
		if (note.replyUserId) ids.add(note.replyUserId);
		// フォロワー限定では引用先の投稿者というだけで閲覧者にはならない。
		if (note.renoteUserId && note.visibility !== 'followers') ids.add(note.renoteUserId);
		if (note.deliveryTargets) dm.addSelectiveFollowersRecipe(note.deliveryTargets);
		else dm.addFollowersRecipe();
	}
	ids.delete(actor.id);
	if (ids.size > 0) {
		for (const recipient of await users.findBy({ id: In([...ids]) })) {
			if (entities.isRemoteUser(recipient) && permitsNoteHost(note.deliveryTargets, recipient.host)) {
				dm.addDirectRecipe(recipient);
			}
		}
	}
	await Promise.all([
		dm.execute(),
		note.visibility === 'public' && note.deliveryTargets == null ? relay.deliverToRelays(actor, activity) : undefined,
	]);
}
