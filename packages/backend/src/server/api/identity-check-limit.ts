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
