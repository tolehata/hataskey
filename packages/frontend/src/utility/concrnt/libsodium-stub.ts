/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: libsodium-wrappers-sumo の代わり（vite.config.ts の alias で差し替える）。
// @concrnt/client が @cosmjs/crypto から使うのは secp256k1 の署名と住所の計算だけで、libsodium は読み込まれるだけで使われない。
// 使うのは Argon2id・Ed25519・Xchacha20poly1305Ietf（@cosmjs/amino のウォレットの暗号化を含む）で、それらを呼ぶとここで失敗する。
// 使うことになったら、alias とこのファイルを外す。

export default new Proxy({}, {
	get(_target, name) {
		// 取り込みの変換（__importDefault など）が見る印は、無いものとして答える
		if (typeof name === 'symbol' || name === '__esModule' || name === 'default') return undefined;
		throw new Error(`libsodium is not bundled (${name})`);
	},
});
