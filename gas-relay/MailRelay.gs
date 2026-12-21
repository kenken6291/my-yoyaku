/**
 * マイ予約サイト 送信リレー（MailRelay.gs）
 * --------------------------------------------------------------
 * my60smyrules@gmail.com のアカウントで作成・公開する「送信専用」のGASです。
 * 本体のGAS（Code.gs）から依頼を受けて、my60smyrules@gmail.com からメールを送ります。
 *
 * 【設定】
 *  1. my60smyrules@gmail.com でログインし、script.google.com で新しいプロジェクトを作成
 *  2. このファイルと appsscript.json を貼り付け
 *  3. プロジェクトの設定 → スクリプトプロパティ に RELAY_KEY（長いランダム文字列）を追加
 *     ※本体GASの MAIL_RELAY_KEY と同じ値にします
 *  4. デプロイ → 新しいデプロイ → 種類「ウェブアプリ」／次のユーザーとして実行「自分」／アクセス「全員」
 *  5. 表示されたウェブアプリURLを、本体GASのスクリプトプロパティ MAIL_RELAY_URL に設定
 *
 * ・合言葉（RELAY_KEY）が一致しない依頼は送りません
 * ・1回の依頼で送れる宛先は1件、件名200字・本文1万字まで
 * ・Gmail（無料アカウント）の1日の送信上限（約100通）に注意してください
 */
const PROPS = PropertiesService.getScriptProperties();

function doPost(e) {
  let out;
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const key = PROPS.getProperty('RELAY_KEY');
    if (!key || d.key !== key) throw new Error('unauthorized');
    const to = String(d.to || '').trim();
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) throw new Error('invalid to');
    const reply = String(d.replyTo || '').trim();
    const me = Session.getEffectiveUser().getEmail();
    MailApp.sendEmail({
      to: to,
      subject: String(d.subject || '').slice(0, 200),
      body: String(d.body || '').slice(0, 10000),
      name: String(d.name || me).slice(0, 60), // 差出人名（本体からは送信元アドレスが届きます）
      replyTo: /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(reply) ? reply : me
    });
    out = { ok: true, remaining: MailApp.getRemainingDailyQuota() };
  } catch (err) {
    out = { ok: false, error: String(err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** 動作確認（エディタから実行）：自分あてにテストメールを送ります */
function testRelay() {
  const me = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail({ to: me, subject: '【テスト】送信リレー', body: '送信リレーの権限承認とテスト送信ができました。', name: me });
  Logger.log('送信しました。残り送信可能数：' + MailApp.getRemainingDailyQuota());
}
