/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'cherrypick-js';
import type { InjectionKey } from 'vue';
import type { createChatSession } from './session.js';

export const chatSessionKey: InjectionKey<ReturnType<typeof createChatSession>> = Symbol('chat session');

export const incomingThreadKey: InjectionKey<{
	note: (note: entities.Note) => void;
	message: (user: entities.UserLite) => void;
}> = Symbol('UI C incoming conversation');
