/* SPDX-License-Identifier: AGPL-3.0-only */
import type * as Misskey from 'cherrypick-js';
import { defineAsyncComponent } from 'vue';
import * as os from '@/os.js';
import { useHataGoesPopup } from '@/utility/hatagoes-popup.js';

/** Capture the source shell in setup before a picker is opened asynchronously. */
export function useHataGoesPickers() {
	const popup = useHataGoesPopup();

	function selectUser(options: { includeSelf?: boolean; localOnly?: boolean; botOnly?: boolean } = {}): Promise<Misskey.entities.UserLite | undefined> {
		if (popup === os.popup) return os.selectUser(options);
		return new Promise(resolve => {
			const { dispose } = popup(defineAsyncComponent(() => import('@/components/MkUserSelectDialog.vue')), options, {
				ok: user => resolve(user),
				closed: () => { resolve(undefined); dispose(); },
			});
		});
	}

	async function selectDriveFiles(options: { multiple?: boolean; returnFocusTo?: HTMLElement; signal?: AbortSignal } = {}): Promise<Misskey.entities.DriveFile[]> {
		const { returnFocusTo, signal } = options;
		if (signal?.aborted) return [];
		if (popup === os.popup && !returnFocusTo && !signal) return (await import('@/utility/drive.js')).chooseDriveFile(options);
		const { default: component } = await import('@/components/MkDriveFileSelectDialog.vue');
		if (signal?.aborted) return [];
		return new Promise(resolve => {
			// 復帰先を指定した場合は、モーダルがフォーカスを戻して閉じるまで呼び出し元の画面を保つ。
			let selected: Misskey.entities.DriveFile[] = [];
			let closed = false;

			// 中断時はこの選択窓だけを破棄する。手前の別ダイアログのフォーカスは動かさない。
			function finish() {
				if (closed) return;
				closed = true;
				signal?.removeEventListener('abort', finish);
				resolve(signal?.aborted ? [] : selected);
				dispose();
			}

			const { dispose } = popup(component, { multiple: options.multiple ?? false, returnFocusTo }, {
				done: files => {
					if (!files) return;
					if (returnFocusTo) selected = files;
					else resolve(files);
				},
				closed: finish,
			});
			signal?.addEventListener('abort', finish, { once: true });
		});
	}

	return { selectUser, selectDriveFiles };
}
