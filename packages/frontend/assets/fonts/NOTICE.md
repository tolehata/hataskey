# Bundled fonts — attribution & licenses

旗鯖fork(Hatask v2 リデザイン)で自己ホストしているフォント一覧。すべて **SIL Open Font License 1.1** で配布されており、商用可・改変可・埋め込み可。既存フォントのライセンス全文は `OFL.txt`、LINE Seed JP は `LINE-Seed-JP-OFL.txt` に同梱している。Zen Kaku Gothic Newの著作権表示とライセンス全文は、個別の `Zen-Kaku-Gothic-New-OFL.txt` にも収録している。

LINE Seed JP 以外は [Google Fonts](https://fonts.google.com/) 由来。ArchivoはGoogle Fontsの配信WOFF2を直接取得し、その他の既存WOFF2は [Fontsource](https://fontsource.org/)（`cdn.jsdelivr.net/fontsource`）から取得している。LINE Seed JP は [LINE公式リリース](https://github.com/line/seed/releases/tag/v20260828)から取得した。いずれも自己ホストし、実行時に外部CDNへは接続しない。

| ファイル接頭辞 | フォント | 用途 | 権利表記 |
|---|---|---|---|
| `zkgn-*`・`zkgn/*` | Zen Kaku Gothic New | 本文・共通ベース | Copyright 2022 The Zen Kaku Gothic Project Authors（`Zen-Kaku-Gothic-New-OFL.txt`） |
| `shippori-*`・`shippori/*` | Shippori Mincho B1 | 季テーマ 見出し/数字 | Copyright the Shippori Mincho Project Authors |
| `zmg-*`・`zmg/*` | Zen Maru Gothic | 花信テーマ 見出し/数字 | Copyright the Zen Maru Gothic Project Authors |
| `zkga-*`・`zkga/*` | Zen Kaku Gothic Antique | 刷テーマ 見出し/本文 | Copyright the Zen Kaku Gothic Antique Project Authors |
| `bebas-neue-*` | Bebas Neue | ラテンのラベル/装飾のみ | Copyright the Bebas Neue Project Authors |
| `archivo-*-wght.woff2` | Archivo | 暁テーマの数字・時刻・件数 | Copyright 2020 The Archivo Project Authors（`Archivo-OFL.txt`） |
| `lineseedjp/*` | LINE Seed JP | 既定UIフォント | © LY Corporation（`LINE-Seed-JP-OFL.txt`） |

ロゴ用の `Righteous`（`../Righteous-Regular.woff2`）も SIL OFL 1.1（`Righteous-OFL.txt`）。

## Archivo

- ライセンス: **SIL Open Font License 1.1**。Hatask本体のAGPL-3.0-onlyへ付け替えず、独立したフォント資産として同梱する
- 著作権表示: Copyright 2020 The Archivo Project Authors (https://github.com/Omnibus-Type/Archivo)
- 著作権表示・ライセンス全文: [Archivo-OFL.txt](./Archivo-OFL.txt)。配信先は `/client-assets/fonts/Archivo-OFL.txt`
- 上流: [Archivo Project](https://github.com/Omnibus-Type/Archivo)、[Google Fonts](https://fonts.google.com/specimen/Archivo)
- 取得日: 2026-09-05。Google Fonts配信のv25、normal、幅100%、可変ウェイト100–900を使用する
- [取得元CSS](https://fonts.googleapis.com/css2?family=Archivo:wght@100..900&display=swap)のlatin / latin-ext / vietnameseを同梱。フォントの再加工・変換・追加サブセット化は行っていない
- ライセンスの取得元: [google/fonts の固定版](https://github.com/google/fonts/blob/6c70c829f09ea345d3590406693220ea35c6553f/ofl/archivo/OFL.txt)
- 同梱と自己ホストの条件: [SIL公式FAQ 1.2・1.3・2.1](https://openfontlicense.org/ofl-faq/)。フォントのOFLと本体のAGPLによるソース提供義務をそれぞれ維持する

| 同梱ファイル | Google Fonts配信元 | SHA-256 |
|---|---|---|
| `archivo-latin-wght.woff2` | [latin](https://fonts.gstatic.com/s/archivo/v25/k3kPo8UDI-1M0wlSV9XAw6lQkqWY8Q82sLydOxI.woff2) | `8f704806dbedeaaeca334b11ec348bc3ac3a439d6431544b3afb54f534ee4967` |
| `archivo-latin-ext-wght.woff2` | [latin-ext](https://fonts.gstatic.com/s/archivo/v25/k3kPo8UDI-1M0wlSV9XAw6lQkqWY8Q82sLyTOxK-vA.woff2) | `ff4f17d21930e36d6d93baba663e624cb767afc3feebf7adaebd82242638de05` |
| `archivo-vietnamese-wght.woff2` | [vietnamese](https://fonts.gstatic.com/s/archivo/v25/k3kPo8UDI-1M0wlSV9XAw6lQkqWY8Q82sLySOxK-vA.woff2) | `5a621c5598a31392555104ccdc41a46c3104f1cc22666024a8afb881ca9adaab` |

## LINE Seed JP

- 権利表記: © LY Corporation
- ライセンス: SIL Open Font License 1.1。原本全文を [LINE-Seed-JP-OFL.txt](./LINE-Seed-JP-OFL.txt) に同梱（SHA-256: `2e877cb9d5c82b6f0e0c5da509eb905ae8e299467da73c32f7b80bb9ce51ab62`）
- 上流: [line/seed の v20260828 リリース](https://github.com/line/seed/releases/tag/v20260828)（コミット [`0564884c67ebdb3b31e90e2106c2d061f953b6a0`](https://github.com/line/seed/commit/0564884c67ebdb3b31e90e2106c2d061f953b6a0)）。取得日: 2026-09-24
- 配布元: [seed-v20260828.zip](https://github.com/line/seed/releases/download/v20260828/seed-v20260828.zip)（SHA-256: `58dee0e2b140c3b3d4769b34059fa7150aee7d3c8326358bd87c0879ef98a5b7`）内の `LINESeedJP/fonts/webfonts/` と `OFL.txt`。この WOFF2 を原本とする
- **加工している**：表示に使う字だけを読めるよう、原本の WOFF2 を文字の範囲ごとに 76 個へ分けた（`lineseedjp/<ウェイト>-<番号>.woff2`。2026-12-25、fonttools の `pyftsubset` 相当。`layout_features=*`・`name_IDs=*`・ヒントあり）。字形は変えていない。原本の 8,341 字は、3 ウェイトともどれか 1 つの塊に必ず入る
- 分け方は Google Fonts の LINE Seed JP の `unicode-range` を元に、よく使う 60 塊はそのまま、残りは 260 字以上ずつにまとめた。範囲は `packages/frontend/src/line-seed-jp.scss` にある。OFL に Reserved Font Name の指定は無い
- 同リリースの4ウェイトはすべてバージョン1.016。このリリースで `halt` / `palt` / `vhal` / `vpal` による意図しない漢字字形の置換が修正された

| 分割後のファイル | ZIP内の原本 | ウェイト | 原本の SHA-256 |
|---|---|---:|---|
| `lineseedjp/400-00.woff2`〜`400-75.woff2` | `LINESeedJP-Regular.woff2` | 400 | `f091a95d2bdbc7a3a9bab67b70f9ba0582b864b05d29756f8e26fa5b5b4aab55` |
| `lineseedjp/700-00.woff2`〜`700-75.woff2` | `LINESeedJP-Bold.woff2` | 700 | `d9e9a3c01a7f818e398e9ec8bb57f8525c4be8e18b51ec2e341b4a733adeae20` |
| `lineseedjp/800-00.woff2`〜`800-75.woff2` | `LINESeedJP-ExtraBold.woff2` | 800 | `380046de03fc13dae84b9b79e3b48e27e13e4ed3dee73d1cc1f290fe35953c48` |

## Zen・Shippori の日本語の分割

- 対象: `zkgn/`・`zmg/`・`shippori/`・`zkga/` の `<ウェイト>-<番号>.woff2`（番号は 00〜69）
- 原本は Fontsource から取得した日本語のサブセット（下の表の `*-jp-*.woff2`）。ラテンの `*-latin-*.woff2` は加工していない
- **加工している**：表示に使う字だけを読めるよう、原本を文字の範囲ごとに 70 個へ分けた（2026-12-26、HarfBuzz の subset。名前の表・レイアウト機能・ヒントはすべて残す）。字形・送り幅・縦書きの字形は変えていない。ラテンのファイルにある字は、同じ字形なので日本語の塊からは外した。原本の字は、ラテンのファイルか、どれか 1 つの塊に必ず入る
- 分け方は LINE Seed JP の分割に合わせ、まれな字は 240 字以上ずつにまとめた。範囲は `packages/frontend/src/jp-font-faces.scss` にある
- どの書体も OFL に Reserved Font Name の指定は無い
- `zkgn-jp-700.woff2` と `zmg-jp-700.woff2` は、canvas に描くリリースの映像（`hata-whats-new/film/kit.ts`）が使うので、原本のまま残している

| 分割後のファイル | 原本 | 同梱 | 原本の SHA-256 |
|---|---|---|---|
| `zkgn/400-00.woff2`〜`400-69.woff2` | `zkgn-jp-400.woff2` | なし | `cf7d4ed21432a294e63fe2432d614e52068100b40b303d37b90e0bbadf976856` |
| `zkgn/500-00.woff2`〜`500-69.woff2` | `zkgn-jp-500.woff2` | なし | `1395b29593fb2ee879ff85a7918f7704d1620333aff4eed1ef8edf992b5f7b4e` |
| `zkgn/700-00.woff2`〜`700-69.woff2` | `zkgn-jp-700.woff2` | あり | `e8704922327ccedfba5951cc75dc1fc17b9b760bbff9bc23999b2e76265bfd9a` |
| `zmg/700-00.woff2`〜`700-69.woff2` | `zmg-jp-700.woff2` | あり | `05b928e9fef5eea04626a399a49bf7d5f7ca8ff91e245883088d572b13800a49` |
| `zmg/900-00.woff2`〜`900-69.woff2` | `zmg-jp-900.woff2` | なし | `6a7bfa98cc51718dd3f69aae9d6f192d2430a5cbccb1614aef9a58bcaf2ffff1` |
| `shippori/700-00.woff2`〜`700-69.woff2` | `shippori-jp-700.woff2` | なし | `c632045cc96d516046af18c5a7e82371f082a49ec880a56c881ce245d46d3e26` |
| `shippori/800-00.woff2`〜`800-69.woff2` | `shippori-jp-800.woff2` | なし | `dba9275cbf34ba5c661104e58d403ab03fedf2187587f0f8251b46a4321c5f02` |
| `zkga/700-00.woff2`〜`700-69.woff2` | `zkga-jp-700.woff2` | なし | `310280f6cbccd7d14138f45cd86dc22bd9caa82032e23345010130770e09987a` |
| `zkga/900-00.woff2`〜`900-69.woff2` | `zkga-jp-900.woff2` | なし | `76af816aecdf61c50864e8412732c6c65ca862a255948b58713dae268543854a` |

## Zen Kaku Gothic New

- 対象ファイル: `zkgn/*.woff2`、`zkgn-jp-700.woff2`、`zkgn-latin-400.woff2`、`zkgn-latin-500.woff2`、`zkgn-latin-700.woff2`
- ライセンス: SIL Open Font License 1.1
- 著作権表示: Copyright 2022 The Zen Kaku Gothic Project Authors
- 同梱WOFF2の内部表記: Copyright 2022 The Zen Project Authors（<https://github.com/googlefonts/zen-kakugothic>）
- 同梱WOFF2のライセンスURL: <https://scripts.sil.org/OFL>
- 上流: <https://github.com/googlefonts/zen-kakugothic>
- ライセンス全文: `Zen-Kaku-Gothic-New-OFL.txt`

Tabler Icons（`ti ti-*`, MIT License）はリポジトリ既存の `@tabler/icons-webfont` を流用しており、新規追加はしていない。
