/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { bindThis } from '@/decorators.js';
import type { JsonObject } from '@/misc/json-value.js';
import { RoleService } from '@/core/RoleService.js';
import type { EventTypesToEventPayload, AdminEventTypes } from '@/core/GlobalEventService.js';
import Channel, { type MiChannelService } from '../channel.js';

class AdminChannel extends Channel {
	public readonly chName = 'admin';
	public static shouldShare = true;
	public static requireCredential = true as const;
	public static kind = 'read:admin:stream';

	constructor(
		private roleService: RoleService,

		id: string,
		connection: Channel['connection'],
	) {
		super(id, connection);
	}

	@bindThis
	public async init(params: JsonObject): Promise<boolean> {
		// 旗鯖fork: モデレーターだけに限る
		if (!await this.roleService.isModerator(this.user!)) return false;

		// Subscribe admin stream
		this.subscriber.on(`adminStream:${this.user!.id}`, this.onData);
		return true;
	}

	@bindThis
	private async onData(data: EventTypesToEventPayload<AdminEventTypes>) {
		this.send(data);
	}

	@bindThis
	public dispose() {
		this.subscriber.off(`adminStream:${this.user?.id}`, this.onData);
	}
}

@Injectable()
export class AdminChannelService implements MiChannelService<true> {
	public readonly shouldShare = AdminChannel.shouldShare;
	public readonly requireCredential = AdminChannel.requireCredential;
	public readonly kind = AdminChannel.kind;

	constructor(
		private roleService: RoleService,
	) {
	}

	@bindThis
	public create(id: string, connection: Channel['connection']): AdminChannel {
		return new AdminChannel(
			this.roleService,
			id,
			connection,
		);
	}
}
