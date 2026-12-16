/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onActivated, onBeforeUnmount, onDeactivated } from 'vue';
import { copy } from './core.js';
import type { Link } from './types.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import * as os from '@/os.js';
import { useRouter } from '@/router.js';

// 依頼による起動も、回答に残したリンクの再実行も同じ確認を通す。
// 確認中に別ページへ移動した場合は、戻ってきても古い依頼を実行しない。
export function useAppLauncher() {
	const router = useRouter();
	const account = $i?.id;
	let active = true;
	let pending = false;
	let revision = 0;

	function available(link: Link) {
		if (account && account === $i?.id && $i.policies.canUseHatabo && (!link.available || link.available())) return true;
		void os.alert({ type: 'warning', text: copy.unavailable });
		return false;
	}

	function leave() {
		active = false;
		revision++;
	}

	onActivated(() => { active = true; });
	onDeactivated(leave);
	onBeforeUnmount(leave);

	async function launch(link: Link): Promise<boolean> {
		if (pending || !active) return false;
		pending = true;
		const from = revision;
		try {
			if (!available(link)) return false;
			const { canceled } = await os.confirm({
				type: 'question', title: copy.confirmLaunch, text: link.label, okText: i18n.ts.open,
			});
			if (canceled || from !== revision) return false;
			if (!available(link)) return false;
			if (link.open) await link.open();
			else {
				// 共有予定の下書きなど、遷移先に渡す値も承認後に初めて作る。
				const path = link.preparePath?.() ?? link.path;
				if (!path || !/^\/(?![\\/])/.test(path)) return false;
				router.pushByPath(path);
			}
			return true;
		} catch {
			await os.alert({ type: 'error', text: copy.failed });
			return false;
		} finally {
			pending = false;
		}
	}

	return launch;
}
