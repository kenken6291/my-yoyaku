# マイ予約サイト（my-yoyaku）

マルチテナント型の予約管理システムです。会員が業種に合わせて自分の予約サイトを開設し、24時間のネット予約受付・予約管理・公開範囲の管理・LINE共有ができます。

- フロント：GitHub Pages（`index.html` / `style.css` / `app.js` / `config.js`）
- バックエンド：Google Apps Script（`gas/Code.gs`）＋ Googleスプレッドシート
- ファイル保存：Google Drive（画像・ナレーション音声）
- AI：Gemini API（写真解析・作文）、Gemini TTS（ナレーション）
- 映像：Google Earth Studio で作った空撮風動画を YouTube / Drive 経由で埋め込み

---

## 1. システム全体構成

```
[利用者のスマホ/PC]
   │  GitHub Pages（index.html + app.js + config.js）
   │  fetch POST（Content-Type: text/plain → CORSプリフライト回避）
   ▼
[GAS Webアプリ Code.gs]
   ├─ Googleスプレッドシート（Users / Sites / Plans / Reservations / AllowList / ApiLog）
   ├─ Google Drive（images / audio フォルダ）
   ├─ Gemini API（キー第1→第2→第3の自動フェイルオーバー）
   │    ├ 画像解析 → 予約枠を自動入力
   │    ├ 写真（最大4枚）→ 予約サイトを丸ごと下書き（v1.1.0）
   │    ├ 紹介文・キャッチコピー作成
   │    └ ナレーション原稿 → 前置き除去 → Gemini TTS → WAV
   └─ MailApp（仮パスワード・予約通知）
```

### ファイル一覧

| ファイル | 置き場所 | 内容 |
|---|---|---|
| `index.html` | GitHub | 画面一式（LP＋ログイン、マイサイト、編集、予約管理、設定、公開予約ページ、使い方ガイド） |
| `style.css` | GitHub | グリーン／ホワイト基調のレスポンシブデザイン |
| `app.js` | GitHub | 認証、サイト編集、写真AI登録、途切れない音声入力、Geminiモード選択、公開範囲管理、LINE共有 |
| `config.js` | GitHub | GAS URL、アプリ名、バージョン、初期設定 |
| `gas/Code.gs` | GAS | API本体（認証・権限・Drive・Gemini・TTS） |
| `gas/appsscript.json` | GAS | マニフェスト（タイムゾーン・権限） |

---

## 2. スプレッドシートのシート設計

`setup()` を実行すると自動で作成されます（全列テキスト書式）。

### Users（ユーザー管理）
| 列 | 内容 |
|---|---|
| userId | `U` + ID |
| email | ログインID（小文字） |
| nickname | 表示名 |
| passHash / salt | SHA-256×100回（salt＋pepper） |
| mustChange | `true` の間は仮パスワード状態（初回変更画面へ強制遷移） |
| role | `member` / `admin`（`admin` にすると管理者） |
| status | `active` / `disabled`（`disabled` でログイン停止） |
| agreedAt | 免責事項に同意した日時 |
| createdAt / lastLogin | 登録日時・最終ログイン |

### Sites（予約サイト設定）
| 列 | 内容 |
|---|---|
| siteId / ownerId | サイトID・作成者 |
| title / industry / catchCopy / description | サイト名・業種(salon/school/clinic/hotel/outdoor/other)・キャッチ・紹介文 |
| themeColor / headerImageUrl | テーマ色・トップ画像 |
| address / mapQuery / earthVideoUrl | 住所・地図検索語・Earth Studio映像URL |
| narrationFileId / narrationText | ナレーション音声(DriveファイルID)・原稿 |
| contact / notice | 問い合わせ先・予約時の注意事項 |
| visibility | `private`(既定) / `public` / `members` / `selected` |
| acceptMode | `instant`(即時確定) / `approval`(承認制) |
| createdAt / updatedAt | |

### Plans（予約枠）
planId, siteId, name, date(YYYY-MM-DD), startTime, endTime, durationMin, capacity(0=無制限), price, imageUrl, description, extra(業種別項目のJSON), status(open/closed), createdAt, updatedAt

### Reservations（予約データ）
resId, siteId, planId, userId(非会員は空), name, email, phone, count, memo, status(pending/confirmed/cancelled/rejected/done), createdAt, updatedAt

### AllowList（限定公開許可リスト）
siteId, userId, enabled(true/false), addedAt
→ 公開範囲が「指定した登録会員のみ」のとき、`enabled=true` の会員だけ閲覧・予約できます。

### ApiLog（API呼び出しログ）
time, keySlot(1〜3), model, purpose(extract/write/narration/tts), status(ok/429など), message
→ どのキーで成功・失敗したかを確認できます（設定画面にも直近15件を表示）。

### API設定（スクリプトプロパティ）
APIキーはシートには保存せず、スクリプトプロパティに保存します（次章）。

---

## 3. 公開範囲（初期値は必ず「非公開」）

| 値 | 表示名 | 閲覧・予約できる人 |
|---|---|---|
| private | 🔒 非公開 | 作成者（と管理者）のみ |
| public | 🌍 非登録会員へも公開 | URLを知っている全員（ログイン不要） |
| members | 👥 登録会員へ公開 | ログイン中の会員全員 |
| selected | 👨‍👩‍👧 指定した登録会員のみ | AllowListで「公開」になっている会員 |

新規作成時はサーバー側でも強制的に `private` で保存されます。
※依頼文では「3段階」とありますが、列挙されていた4つすべてを実装しています。

---

## 4. Gemini 設定

### 3段階APIキー（フェイルオーバー）
`GEMINI_API_KEY_1` → `_2` → `_3` の順に使用。HTTP 429（クォータ超過）/ 401・403（キー不正）/ 5xx / 通信エラーのとき自動で次のキーへ切り替えます。リクエスト内容が原因のエラー（400）はキーを替えても同じなので、その場でエラーを返します。

### モード／思考レベル
| UI表示 | 内部名 | 使うモデル（スクリプトプロパティ） |
|---|---|---|
| 自動モード | auto | 写真解析・写真からサイト作成は Neon、それ以外は ヘリウム |
| 日々の暮らしをサポート（New・初期選択） | helium | `MODEL_HELIUM`（未設定なら `GEMINI_MODEL`） |
| 詳細な分析 | neon | `MODEL_NEON` |
| コードと複雑な作業 🔒 | carbon | `MODEL_CARBON`（管理者のみ。`CARBON_UNLOCKED_FOR_ALL=true` で全員に開放） |

思考レベル：低（初期）→ `thinkingLevel: low` ／ 標準 → `medium` ／ 高 → `high`。
モデルが思考レベル指定に対応していない場合は、自動で指定を外して再試行します。

### TTSの前置き除去
- 原稿生成プロンプトで「本文のみ・前置き禁止」を指示
- 生成後に `cleanNarration_()` で「以下のテキストを読み上げます」「〜で読み上げてください」「ナレーション：」「はい、承知しました」「（BGM）」「以上です」などを除去
- TTSには指示文を一切混ぜず、クリーニング済み本文だけを送信
- エディタで `testCleanNarration()` を実行すると除去結果をログで確認できます

---

## 5. セットアップ手順

### 5-1. スプレッドシートとGAS
スプレッドシートIDはスクリプトプロパティ `SPREADSHEET_ID` で管理します（GASはスタンドアロンでOK）。

1. https://script.google.com で「新しいプロジェクト」を作成（名前例：`my-yoyaku-api`）
2. `Code.gs` の中身を `gas/Code.gs` に置き換えて保存
3. 「プロジェクトの設定 → 『appsscript.json』マニフェスト ファイルをエディタで表示する」をオン → `appsscript.json` を `gas/appsscript.json` の内容に置き換え
4. スプレッドシートIDを決める（どちらか）
   - **既存のシートを使う**：スプレッドシートURL `https://docs.google.com/spreadsheets/d/【この部分】/edit` をコピーし、スクリプトプロパティ `SPREADSHEET_ID` に登録
   - **自動で作る**：何も登録しない → 次の setup() で「マイ予約サイト_DB」が新規作成され、IDが自動登録されます
5. 関数 `setup` を選んで「実行」→ 権限を承認。実行ログにシートのURLが表示されます

### 5-2. スクリプトプロパティ
「プロジェクトの設定 → スクリプト プロパティ」で追加します。

| プロパティ | 必須 | 例・説明 |
|---|---|---|
| SPREADSHEET_ID | ◎ | DBのスプレッドシートID（未設定なら setup() が新規作成して自動登録） |
| GEMINI_API_KEY_1 | ◎ | 第1優先キー |
| GEMINI_API_KEY_2 | ○ | 第2優先キー |
| GEMINI_API_KEY_3 | ○ | 第3優先キー |
| ADMIN_EMAILS | ◎ | 管理者のメール（カンマ区切り）。管理者は設定画面からキーやモデル名を変更できます |
| GEMINI_MODEL | ○ | 基本モデル（未設定時 `gemini-3.8-flash`） |
| MODEL_HELIUM / MODEL_NEON / MODEL_CARBON | 任意 | モードごとのモデル |
| TTS_MODEL | 任意 | 未設定時 `gemini-2.5-flash-preview-tts`。お使いのTTSモデル名に合わせて変更してください |
| TTS_VOICE | 任意 | 既定の声（Kore など） |
| CARBON_UNLOCKED_FOR_ALL | 任意 | `true` でCarbonモードを全会員に開放 |
| MAX_SITES_PER_USER | 任意 | 1人あたりのサイト上限（既定10） |
| SHOW_TEMP_PASSWORD | 任意 | `true` で仮パスワードを画面にも表示（テスト用。本番では使わない） |
| PEPPER / DRIVE_FOLDER_ID | 自動 | setup()で自動作成。**変更しないこと**（PEPPERを変えると全員ログイン不可になります） |

### 5-3. デプロイ
1. 「デプロイ → 新しいデプロイ → 種類：ウェブアプリ」
2. 次のユーザーとして実行：**自分**／アクセスできるユーザー：**全員**
3. 表示されたURL（`…/exec`）をコピー

> ⚠️ **Code.gs を修正したら必ず「デプロイを管理 → 鉛筆アイコン → バージョン：新バージョン → デプロイ」**で更新してください。保存だけでは反映されません。この方法ならURLは変わりません。

### 5-4. GitHub Pages
1. GitHubでリポジトリ `my-yoyaku` を作成（Public）
2. `index.html` `style.css` `app.js` `config.js` `README.md` をアップロード（`gas/` フォルダは参照用。置いても問題ありません）
3. `config.js` の `GAS_URL` を 5-3 のURLに書き換え。`SITE_BASE_URL` に `https://kenken6291.github.io/my-yoyaku/` を設定
4. Settings → Pages → Branch: `main` / `/(root)` → Save
5. 数分後 `https://kenken6291.github.io/my-yoyaku/` で表示されます

### 5-5. 管理者になる
1. アプリで会員登録 → 仮パスワードでログイン → 本パスワード設定
2. スクリプトプロパティ `ADMIN_EMAILS` にそのメールを追加（または Users シートの role を `admin` に）
3. 再ログインすると設定画面に「管理者設定」が表示されます

---

## 6. Google Earth Studio 素材の組み込み

1. https://earth.google.com/studio/ にアクセスし、Googleアカウントで利用申請（承認後に使えます）
2. 「Blank Project」または「Quick Start → Fly To / Orbit」を選ぶ
3. 施設の住所・名称を検索してカメラ位置を決める（Orbitなら施設の周りを一周する映像になります）
4. 長さ10〜20秒程度、解像度1280×720程度で「Render」→ 書き出し
   - 連番画像で出力された場合は、動画編集アプリや `ffmpeg -framerate 30 -i footage_%03d.jpeg -c:v libx264 -pix_fmt yuv420p out.mp4` でMP4化
5. YouTube（限定公開でOK）またはGoogleドライブ（「リンクを知っている全員が閲覧可」）にアップロード
6. アプリの「地図・映像・音声」タブ →「Google Earth Studio 空撮風映像のURL」に貼り付けて保存

- 対応URL：YouTube（watch / youtu.be / shorts）、Googleドライブの共有リンク、MP4などの直リンク
- Earth Studio映像に自動で入る **Googleの帰属表示（クレジット）は消さないでください**（利用規約上の条件です）

---

## 7. 主な機能の使い方メモ

- **写真からAI登録**：予約枠タブの「📸撮影/選択」。メニュー表など複数項目は一覧表示され、「すべて登録」も可能。AIの読み取りは間違うことがあるので必ず確認してから保存
- **写真からAIで予約サイトを丸ごと作成（v1.1.0）**：マイサイト一覧の「📸写真からAIで作成」（または開設時の業種選択画面）。外観・看板・チラシ・メニュー表など最大4枚＋補足メモ（音声入力可）から、Geminiがサイト名・業種・キャッチ・紹介文・テーマ色・トップ画像・住所・連絡先・注意事項・予約枠（最大30件、業種別項目つき）を下書き。確認画面で修正・予約枠の取捨選択・トップ画像の変更をしてから作成。サイトは必ず非公開で作成され、そのまま編集画面が開きます
  - GAS：`aiBuildSite`（下書き生成のみ・写真はDrive images に保存）／`createSiteBundle`（サイト＋予約枠を一括作成）。ApiLog の purpose は `build`
- **写真・絵の差し替え（v1.2.0）**：トップ画像（表示位置 上/中/下）、フォトギャラリー（最大12枚・並べ替え・★でトップに）、予約枠の画像を「🖼️選ぶ・差し替え」から変更。撮影／端末の写真／これまでアップロードした写真（写真ライブラリ）から選べる。運営者プレビューでも画像上の🖼️ボタンで直接差し替え可。GAS：`listMyImages` / `setSiteImage`
- **空き状況・カレンダー（v1.2.0）**：予約枠に定員を入れると「空きあり（あと○名）／残りわずか／満員」と埋まり具合バーを表示。公開ページは📅カレンダー（◎空きあり △残りわずか ✕満員 －受付なし）と📋一覧を切替、日付タップでその日の予約枠を表示。編集画面の予約枠タブにも空き状況カレンダー（予約人数つき）。基本情報の「空き状況カレンダー」で初期表示・非表示を選択
  - Sitesシートに列 `headerFocus` / `galleryJson` / `calendarMode` を追加（既存シートは見出しを自動補完）
- **ヘッダーの表示名（v1.3.0）**：運営者ごとに左上の「マイ予約サイト」を屋号・ロゴ文字（1〜2文字）・ロゴ画像に変更（設定→ヘッダーの表示）。サイトごとの上書きは基本情報→「このサイトのヘッダー表示」。公開ページは サイト設定 → 運営者設定 → アプリ名 の順。GAS：`saveBrand`
- **予約の種類（v1.3.0）**：予約枠ごとに「📅日時指定／🛏️期間予約（宿泊など・1泊ごとに空き計算、最短/最長泊数）／⏱️時間枠予約（1時間あたりの区分数 1・2・3・4・6・12＝60〜5分、1枠あたり受付数、最長枠数）」を選択。期間・時間枠は定休曜日も設定可。お客様はカレンダーでチェックイン→チェックアウト、または日付→開始時刻→利用時間を選んで予約。サーバー側でも泊・枠ごとに空きを再チェック
  - Plansに `bookingType` `endDate` `slotsPerHour` `minUnits` `maxUnits` `closedWeekdays`、Reservationsに `startDate` `endDate` `startTime` `endTime` `units` を追加
- **運営者紹介（v1.3.0）**：設定→運営者紹介で、区分（個人／会社・法人／団体）、名前・代表者・肩書き・写真、紹介文（音声入力・AIで整える）、電話・メール・所在地・受付時間、資格・実績、許可・登録番号、関連ホームページ・SNS（最大8件）を登録。公開ページ下部に表示（サイトごとに表示/非表示）。GAS：`saveOperatorProfile`
  - Usersに `brandName` `brandMark` `brandLogo` `profileJson`、Sitesに `brandName` `brandMark` `brandLogo` `showOperator` を追加（見出しは自動補完）
- **自動受付停止（v1.4.0）**：予約枠ごとに 受付開始日時／受付締切日時／開始の○時間前で締切／受付人数の上限（合計）を設定。条件を満たすと自動で「受付終了」（満員・期間終了も同様）。キャンセルや期間延長で自動再開。サーバー側の予約受付でも同じ条件をチェック。手動の「受付を停止する」は従来どおり
  - Plansに `acceptFrom` `acceptUntil` `cutoffHours` `maxTotal` を追加（見出しは自動補完）
- **予約枠の入力画面をステップ式に（v1.5.0）**：①なにを（プラン名・予約のしかたをカードで選択）②いつ（期間・時間の「かんたん入力」チップ、1枠の長さチップ、時間枠の図、お休み曜日）③何人・いくら（＋−ボタン、「制限なし」「無料」ワンタップ）④自動受付停止（折りたたみ）⑤説明・写真。右側（スマホは下）に「お客様にはこう見えます」プレビューと入力もれの注意を常時表示。保存データの形式は変更なし
- **終了日時（v1.6.0）**：日時指定の予約枠に終了日を追加（開始日・開始時刻／終了日・終了時刻）。「開始と同じ日・翌日・2日後」のワンタップ入力。日をまたぐイベント（例：12/31 18:00〜1/1 10:00）に対応。Plansの既存列 `endDate` を使用（列追加なし）
- **編集時に現状の設定を表示（v1.6.1）**：運営者プレビューの各予約カードに「✏️ この予約枠を編集」→編集画面の予約枠タブで今の設定を入れた状態で開く。予約枠一覧は行のどこをクリックしても編集でき、各行に現在の設定を文章で表示。編集中の行・フォームをオレンジで強調、「＋新しく追加に切り替え」ボタン。自動受付停止が設定済みなら自動で展開。シートに日付・時刻型で入っていても正しく読み込むよう補正
- **週・日の時間割（v1.7.0）**：公開ページの予約エリアを「▦カレンダー／☰一覧」＋「月・週・日」切替に。週は7日分の列に、日時指定の回・時間枠・宿泊をカード（時刻・プラン名・◎△✕・残り数、プラン名ごとの色帯）で時刻順に表示し、タップで予約（時間枠はその枠を選んだ状態で開く）。日は1日分を横長カードで表示。←→で前後へ移動。基本情報の「空き状況カレンダー」で最初に表示する画面（週／月／日／一覧）を選択（初期は週）
- **予約枠ごとの受付方法（v1.8.0）**：予約枠の④に「予約の受付方法：⚙️サイトの設定に従う／⚡即時確定／✋承認制」を追加。予約枠の設定がサイト（基本情報の受付方法）より優先。公開ページのカードに「✋承認制（仮予約）」表示、予約ボタンも「仮予約を申し込む」に。Plansに `acceptMode` 列を追加（見出しは自動補完）
- **業種の追加（v1.9.0）**：🍽️レストラン・飲食店（席の種類／コース・料理内容／アレルギー対応）、🏮居酒屋（飲み放題／制限時間／席の種類）、🎉パーティー・イベント（会場／会費・支払い方法／服装）、🎤セミナー・講演会（講師／開催形式／対象者／持ち物・資料）。飲食店・居酒屋は新規予約枠の初期値を「時間枠予約」に。写真からAI作成も新業種に対応
- **返信メール（v1.10.0）**：編集画面に「✉️返信メール」タブ。場面（仮予約受付／確定／お断り／キャンセル／お礼）ごとに件名・本文を登録。差し込み文字 {お名前}{サイト名}{プラン}{日時}{人数}{料金}{予約番号}{ビデオ通話}{メッセージ}{問い合わせ先}{注意事項}。✨Geminiで文面作成（雰囲気・入れたいこと指定、差し込み文字を保持・事実を創作しない）、プレビュー、初期文面に戻す。Sitesに `mailJson` を追加
  - **ビデオ通話リンク**：予約枠⑤に Zoom/Google Meet/Teams などのURL・ミーティングID等。公開ページには出さず、**確定・お礼メールだけ**に {ビデオ通話} として記載（本文になくても自動追記）。Plansに `meetingUrl` `meetingInfo` を追加
  - **予約管理**：承認・お断り等のとき、一言メッセージ・この予約だけのビデオ通話URLを入れ、「送るメールを確認」で実際の文面をプレビューしてから送信。お客様が自分でキャンセルしたときもキャンセルメールを送信
  - **発信元アドレス**：スクリプトプロパティ `MAIL_FROM`（未設定時は my60smyrules@gmail.com）。GASをそのアカウントでデプロイしていればそのまま、別アカウントならGmailの「他のアドレスからメールを送信」に登録済みなら from 指定で送信、どちらでもなければ返信先（Reply-To）をそのアドレスにして送信。差出人名はサイトのヘッダー表示名（なければサイト名）。appsscript.json に Gmail 送信用の権限を追加（再承認が必要）
- **送信専用の注意書き・運営者の問い合わせ先（v1.10.1）**：予約者向けメールの最後に「送信専用のため返信不可。お問い合わせは運営者へ」を必ず追記。{問い合わせ先} は運営者紹介（名前・電話・メール・受付時間）＋サイトのお問い合わせ先から作成し、文面になくても自動追記。返信先（Reply-To）は運営者紹介のメール（なければお問い合わせ先に書かれたメール）
- **送信元を my60smyrules@gmail.com に・差出人名を出さない（v1.10.2）**：差出人名は送信元アドレスのみ（個人名を表示しない）。GASは公開アカウントからしか送れないため、my60smyrules@gmail.com で公開する**送信リレー**（`gas-relay/MailRelay.gs`）を追加。本体の `MAIL_RELAY_URL` / `MAIL_RELAY_KEY` が設定されていればリレー経由で送信（失敗時はエイリアス→本体アカウントの順で送信）
  - 設定手順：①本体GASで `makeRelayKey()` を実行（合言葉を作成・ログに表示）②my60smyrules@gmail.com で新規GASを作り `gas-relay/MailRelay.gs` と `appsscript.json` を貼付け、スクリプトプロパティ `RELAY_KEY` に同じ合言葉を設定、`testRelay()` を実行して権限承認 ③ウェブアプリとしてデプロイ（実行：自分／アクセス：全員）④表示されたURLを本体のスクリプトプロパティ `MAIL_RELAY_URL` に設定 ⑤本体で `testMail()` を実行し差出人を確認
- **音声入力**：`continuous=true` ＋ 終了時の自動再接続で、沈黙があっても止まりません。下部バーの「⏸一時停止／▶再開」「■終了」で操作
- **指定メンバー公開**：公開範囲タブで「指定した登録会員のみ」→ ニックネームかメールで検索して追加 → スイッチで公開/非公開を切り替え
- **LINE共有**：`https://line.me/R/share?text=` で開きます。非公開サイトの場合は警告を出します
- **予約管理**：承認制なら「承認して確定／お断り」。状態変更時に予約者へメール通知するか選べます。CSV出力可

## 8. 注意点

- MailAppの送信上限（無料Googleアカウントで1日100通程度）に注意してください
- CacheServiceのセッションは最長6時間です（期限切れ時は再ログイン）
- ログイン5回失敗で15分ロック。パスワード再発行は同じメールに5分間隔
- 予約者の個人情報はスプレッドシートに保存されます。共有設定に注意してください
