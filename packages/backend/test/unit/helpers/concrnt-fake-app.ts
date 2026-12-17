/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// コンカレントのアプリ（承認する側）の代わり。試し専用で、鍵はその場で作る。
// 署名の形は @concrnt/auth-client の verify.js に合わせる：
// Keccak-256(header.payload) への secp256k1 の署名を r(32) || s(32) || v(1) で並べ、base64url（詰め物なし）にする。

import { randomUUID } from 'node:crypto';
import { ccidFromPublicKey, ID_TOKEN_LIFETIME } from '@concrnt/auth-client';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';

export type FakeConcrntClaims = {
	name?: string;
	concrnt_domain?: string;
	iat?: number;
	exp?: number;
	aud?: string;
	nonce?: string;
};

export type FakeConcrntApp = {
	ccid: string;
	/** 要求の URI を承認し、ID Token を返す。claims と header で一部を差し替えられる（落ちる場合の試し用） */
	approve(uri: string, claims?: FakeConcrntClaims, header?: object): string;
	/** 要求の URI を拒否したときの応答 */
	deny(uri: string): { error: 'access_denied'; nonce: string };
};

function encode(value: object): string {
	return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/** concrnt-auth://<post|fragment>/<rest> から、aud（https://<rest>）と nonce（n）を読む */
function readRequest(uri: string): { aud: string; nonce: string } {
	const rest = /^concrnt-auth:\/\/(?:post|fragment)\/(.+)$/.exec(uri)?.[1];
	if (rest == null) throw new Error('not an authorization request URI');
	const aud = `https://${rest}`;
	const nonce = new URL(aud).searchParams.get('n');
	if (nonce == null) throw new Error('authorization request URI has no nonce');
	return { aud, nonce };
}

export function createFakeConcrntApp(): FakeConcrntApp {
	const secretKey = secp256k1.utils.randomSecretKey();
	const ccid = ccidFromPublicKey(secp256k1.getPublicKey(secretKey, true));

	return {
		ccid,
		approve(uri, claims = {}, header = {}) {
			const request = readRequest(uri);
			const iat = claims.iat ?? Math.floor(Date.now() / 1000);
			const signingInput = [
				encode({ alg: 'CONCRNT', typ: 'JWT', ...header }),
				encode({
					iss: ccid,
					sub: ccid,
					jti: randomUUID(),
					concrnt_domain: 'concrnt.example',
					...request,
					...claims,
					iat,
					exp: claims.exp ?? iat + ID_TOKEN_LIFETIME,
				}),
			].join('.');
			const hash = keccak_256(new TextEncoder().encode(signingInput));
			// noble の recovered は v が先頭なので、末尾へ移す
			const recovered = secp256k1.sign(hash, secretKey, { prehash: false, format: 'recovered' });
			const signature = Buffer.concat([recovered.subarray(1), recovered.subarray(0, 1)]);
			return `${signingInput}.${signature.toString('base64url')}`;
		},
		deny(uri) {
			return { error: 'access_denied', nonce: readRequest(uri).nonce };
		},
	};
}

/** 署名の 1 ビットだけを書き換えた ID Token（中身はそのまま） */
export function tamperSignature(idToken: string): string {
	const [header, payload, signature] = idToken.split('.');
	const bytes = Buffer.from(signature, 'base64url');
	// s の最後のバイト。v や長さには触らない
	bytes[63] ^= 1;
	return [header, payload, bytes.toString('base64url')].join('.');
}
