/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 質問や過去形と区別して、依頼の語尾だけをそろえる。
export function flowerWords(plain) {
	return plain.replace(/[\s。！!]/gu, '').replace(/しずく|シズク|滴(?=を|が)/g, '雫').replace(/かだん/g, '花壇')
		.replace(/(て|で)(?:くれる|もらえる|くれますか|もらえますか|いただけますか)[?？]*$/u, '$1');
}
