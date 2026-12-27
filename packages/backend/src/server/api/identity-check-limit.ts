/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * ログイン中に、パスワードと確認コードを照合する API の回数の制限（利用者ごと）。
 * key を同じにして、どの API から試しても 1 つの枠で数える。成功も数えるので、
 * 二段階認証とセキュリティキーをまとめて設定しても届かない値にしている。
 */
export const identityCheckLimit = { key: 'i/identity-check', duration: 1000 * 60 * 60, max: 60 } as const;

/**
 * パスワードの変更とトークンの再発行の、回数の制限（利用者と接続元の IP ごと）。
 * どちらもトークンを盗まれた人が身を守る手段なので、盗んだ人が別の所から枠を使い切っても、本人は使えるようにする。
 * 照合を試せる速さは、同じく接続元ごとに数えるログイン（1 時間に 10 回）と同じ程度に抑える。
 */
export const accountRecoveryLimit = { key: 'i/account-recovery', duration: 1000 * 60 * 60, max: 10, perIp: true } as const;
