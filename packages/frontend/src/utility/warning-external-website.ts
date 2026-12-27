/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { url as local } from '@@/js/config.js';
import { tryParseUrl } from '@@/js/url.js';
import { instance } from '@/instance.js';
import { prefer } from '@/preferences.js';
import * as os from '@/os.js';
import MkUrlWarningDialog from '@/components/MkUrlWarningDialog.vue';

const isRegExp = /^\/(.+)\/(.*)$/;

// 旗鯖fork: ホスト名を比べる形にそろえる。保存済みの「信頼するドメイン」と合うように、頭の www. は外す
//   （www.com のように、外すと上位のドメインだけが残るものはそのまま）
function comparableHostname(hostname: string): string {
	const bare = hostname.replace(/^www\./, '');
	return bare.includes('.') ? bare : hostname;
}

// 旗鯖fork: 設定に書かれたドメイン（日本語のドメインや大文字も）を、URL のホスト名と同じ書き方にする
function comparableDomain(domain: string): string {
	if (!/^[^\s/:@?#\\]+$/.test(domain)) return '';
	return comparableHostname(tryParseUrl(`https://${domain.replace(/^\.+/, '')}`)?.hostname ?? '');
}

export async function warningExternalWebsite(ev: MouseEvent, url: string) {
	// 旗鯖fork: 文字列の頭が同じかどうかではなく、ブラウザと同じ解釈をした origin で自サーバーかを決める。読めない URL は外部とみなす
	const parsed = tryParseUrl(url, local);
	const self = parsed != null && parsed.origin === new URL(local).origin;
	const domain = parsed != null ? comparableHostname(parsed.hostname) : '';
	const isTrustedByInstance = self || instance.trustedLinkUrlPatterns.some(expression => {
		const r = isRegExp.exec(expression);
		if (r) {
			return new RegExp(r[1], r[2]).test(url);
		} else if (expression.includes(' ')) return expression.split(' ').every(keyword => url.includes(keyword));
		// 旗鯖fork: 名前の終わりが同じだけの別のドメインを信頼しない
		const trusted = comparableDomain(expression);
		return domain !== '' && trusted !== '' && (domain === trusted || domain.endsWith(`.${trusted}`));
	});
	const isTrustedByUser = domain !== '' && prefer.r.trustedDomains.value.some(trusted => comparableDomain(trusted) === domain);

	if (!self && !isTrustedByInstance && !isTrustedByUser && prefer.s.externalNavigationWarning) {
		ev.preventDefault();
		ev.stopPropagation();

		const confirm = await new Promise<{ canceled: boolean }>(resolve => {
			const { dispose } = os.popup(MkUrlWarningDialog, {
				url,
			}, {
				done: result => {
					resolve(result ? result : { canceled: true });
				},
				closed: () => dispose(),
			});
		});

		if (confirm.canceled) return false;

		window.open(url, '_blank', 'noopener');
	}

	return true;
}
