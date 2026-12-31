# Hataskey Sound

7用途の既定音は「若葉」です。保存済みの `hataskey-sound/<event>` はそのまま若葉を再生します。音量や無音、ドライブの音声、ほかの音源の指定は変わりません。元の「こもれび」はこのディレクトリ直下に残し、設定の「Hataskey Old Sound」から用途ごとに選べます。

## 若葉

発車メロディをイメージした短いチャイムです。通知は「シ・レ・ミ・レ・ラ・ソ」で、最後のソに小さくシと低いレを重ねます。新着ノートは「シ・ソ」の2音、リアクションは短い和音です。

| ファイル | 用途 | 長さ |
| --- | --- | --- |
| `wakaba/note.wav` | 新着ノート | 0.54秒 |
| `wakaba/noteMy.wav` | ノート投稿 | 0.8秒 |
| `wakaba/notification.wav` | 通知 | 1.76秒 |
| `wakaba/reaction.wav` | リアクション | 0.255秒 |
| `wakaba/noteEdited.wav` | ノート編集 | 0.635秒 |
| `wakaba/noteSchedulePost.wav` | 予約登録 | 1.21秒 |
| `wakaba/chatMessage.wav` | チャット | 0.865秒 |

[生成元と各ファイルの SHA-256](wakaba/manifest.json) を記録しています。OpenAI Sound で生成した電子ピアノとオルゴールの単音から、倍音ごとの音量の変化を取り出しました。各音の周波数をソ（392 Hz）を基準に純正律で決め、整数倍の倍音を重ねて合成しました。旧音の録音や第三者のサンプルは使っていません。新旧の WAV と添付文書を、提供者が許諾できる権利の範囲で [MIT License](LICENSE) により提供します。再配布時には著作権表示と許諾文を残してください。著作権の成立や独占性を保証するものではありません。

## Hataskey Old Sound（こもれび）

Hataskey向けの7種類のオリジナルUIサウンド「こもれび」です。木琴のような柔らかな音色で統一し、新着ノートと通知は落ち着いた響き、リアクションは短く上品な響きにしています。このディレクトリ内の音源（WAV）とREADMEを [MIT License](LICENSE) で提供します。プロジェクト全体のAGPLライセンスとは別の、独立した音源セットです。利用・改変・再配布・商用利用時はMITの著作権表示と許諾文を保持してください。

MITライセンスの付与は、著作権の成立や排他的権利を保証するものではありません。

| ファイル / 設定値 | 用途 | 長さ |
| --- | --- | --- |
| `note.wav` / `hataskey-sound/old/note` | 新着ノート | 1.30秒 |
| `noteMy.wav` / `hataskey-sound/old/noteMy` | ノート投稿 | 0.58秒 |
| `notification.wav` / `hataskey-sound/old/notification` | 通知 | 1.52秒 |
| `reaction.wav` / `hataskey-sound/old/reaction` | リアクション | 0.42秒 |
| `noteEdited.wav` / `hataskey-sound/old/noteEdited` | ノート編集 | 0.48秒 |
| `noteSchedulePost.wav` / `hataskey-sound/old/noteSchedulePost` | 予約登録 | 0.76秒 |
| `chatMessage.wav` / `hataskey-sound/old/chatMessage` | チャット | 0.64秒 |

すべて48 kHz・16 bit・モノラルPCM WAVです。
