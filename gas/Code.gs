/**
 * マイ予約サイト（マルチテナント予約管理）— GASバックエンド Code.gs
 *
 * 構成：GitHub Pages(フロント) → fetch(POST, text/plain) → このGAS → スプレッドシート / Drive / Gemini
 * スプレッドシートはスクリプトプロパティ SPREADSHEET_ID で指定します（スタンドアロンGAS推奨）。
 * 初回は setup() を一度実行してください（SPREADSHEET_ID未設定ならシートを新規作成して自動登録）。
 * ※コードを変更したら「デプロイを管理 → 編集 → 新バージョン」で再デプロイが必要です。
 */

const APP_NAME = 'マイ予約サイト';
const APP_VERSION = '1.11.0';
const PROPS = PropertiesService.getScriptProperties();
const SESSION_TTL = 21600; // 6時間（CacheServiceの上限）
const TZ = 'Asia/Tokyo';

const HEADERS = {
  Users: ['userId', 'email', 'nickname', 'passHash', 'salt', 'mustChange', 'role', 'status', 'agreedAt', 'createdAt', 'lastLogin',
    'brandName', 'brandMark', 'brandLogo', 'profileJson'],
  Sites: ['siteId', 'ownerId', 'title', 'industry', 'catchCopy', 'description', 'themeColor', 'headerImageUrl',
    'address', 'mapQuery', 'earthVideoUrl', 'narrationFileId', 'narrationText', 'contact', 'visibility', 'acceptMode',
    'notice', 'createdAt', 'updatedAt', 'headerFocus', 'galleryJson', 'calendarMode', 'brandName', 'brandMark', 'brandLogo', 'showOperator', 'mailJson',
    'headerImageMobile', 'headerFocusMobile', 'heroLayout'],
  Plans: ['planId', 'siteId', 'name', 'date', 'startTime', 'endTime', 'durationMin', 'capacity', 'price',
    'imageUrl', 'description', 'extra', 'status', 'createdAt', 'updatedAt',
    'bookingType', 'endDate', 'slotsPerHour', 'minUnits', 'maxUnits', 'closedWeekdays',
    'acceptFrom', 'acceptUntil', 'cutoffHours', 'maxTotal', 'acceptMode', 'meetingUrl', 'meetingInfo'],
  Reservations: ['resId', 'siteId', 'planId', 'userId', 'name', 'email', 'phone', 'count', 'memo', 'status', 'createdAt', 'updatedAt',
    'startDate', 'endDate', 'startTime', 'endTime', 'units'],
  AllowList: ['siteId', 'userId', 'enabled', 'addedAt'],
  ApiLog: ['time', 'keySlot', 'model', 'purpose', 'status', 'message']
};

/* =========================================================
 * エントリポイント
 * ========================================================= */
function doGet() {
  return json_({ ok: true, data: { app: APP_NAME, version: APP_VERSION } });
}

function doPost(e) {
  let req = {};
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'リクエスト形式が不正です' });
  }
  try {
    const fn = ROUTES[req.action];
    if (!fn) throw new Error('不明な操作です: ' + req.action);
    return json_({ ok: true, data: fn(req) });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

const ROUTES = {
  // 公開
  getAppInfo: getAppInfo,
  register: register,
  login: login,
  forgotPassword: forgotPassword,
  getSite: getSite,
  reserve: reserve,
  getAudio: getAudio,
  // 認証済み
  me: me,
  logout: logout,
  changePassword: changePassword,
  listMySites: listMySites,
  saveSite: saveSite,
  deleteSite: deleteSite,
  savePlan: savePlan,
  deletePlan: deletePlan,
  listReservations: listReservations,
  updateReservation: updateReservation,
  myReservations: myReservations,
  cancelMyReservation: cancelMyReservation,
  listSharedSites: listSharedSites,
  searchMembers: searchMembers,
  listAllow: listAllow,
  setAllow: setAllow,
  removeAllow: removeAllow,
  uploadImage: uploadImage,
  aiExtract: aiExtract,
  aiNarration: aiNarration,
  aiWrite: aiWrite,
  aiBuildSite: aiBuildSite,
  createSiteBundle: createSiteBundle,
  listMyImages: listMyImages,
  setSiteImage: setSiteImage,
  saveBrand: saveBrand,
  saveOperatorProfile: saveOperatorProfile,
  saveMailTemplates: saveMailTemplates,
  aiMailTemplate: aiMailTemplate,
  previewMail: previewMail,
  // 管理者
  getAdminSettings: getAdminSettings,
  saveAdminSettings: saveAdminSettings
};

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* =========================================================
 * 初期セットアップ（エディタから1回実行）
 * ========================================================= */
function setup() {
  // ① スプレッドシートID（スクリプトプロパティ SPREADSHEET_ID）
  let id = PROPS.getProperty('SPREADSHEET_ID');
  if (id) {
    SpreadsheetApp.openById(id); // IDが正しいか確認（誤りならここでエラー）
  } else {
    const active = SpreadsheetApp.getActiveSpreadsheet(); // コンテナバインドの場合
    const ss = active || SpreadsheetApp.create(APP_NAME + '_DB');
    id = ss.getId();
    PROPS.setProperty('SPREADSHEET_ID', id);
  }
  // ② シート作成
  Object.keys(HEADERS).forEach(function (name) { sh_(name); });
  const def = ss_().getSheetByName('シート1') || ss_().getSheetByName('Sheet1');
  if (def && def.getLastRow() === 0 && ss_().getSheets().length > 1) ss_().deleteSheet(def);
  // ③ PEPPER・Driveフォルダ
  if (!PROPS.getProperty('PEPPER')) PROPS.setProperty('PEPPER', Utilities.getUuid() + Utilities.getUuid());
  if (!PROPS.getProperty('DRIVE_FOLDER_ID')) {
    const f = DriveApp.createFolder(APP_NAME + '_files');
    PROPS.setProperty('DRIVE_FOLDER_ID', f.getId());
  }
  // 権限承認を通すためのダミー呼び出し
  UrlFetchApp.getRequest('https://generativelanguage.googleapis.com/');
  Logger.log('セットアップ完了\nSPREADSHEET_ID=' + id + '\nURL=' + ss_().getUrl() +
    '\nDRIVE_FOLDER_ID=' + PROPS.getProperty('DRIVE_FOLDER_ID'));
}

/* =========================================================
 * シート操作ヘルパー
 * ========================================================= */
let SS_CACHE_ = null;
const HEADER_CHECKED_ = {};
/** スプレッドシートはスクリプトプロパティ SPREADSHEET_ID で指定 */
function ss_() {
  if (SS_CACHE_) return SS_CACHE_;
  const id = PROPS.getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('スクリプトプロパティ SPREADSHEET_ID が未設定です（setup() を実行してください）');
  SS_CACHE_ = SpreadsheetApp.openById(id);
  return SS_CACHE_;
}

function sh_(name) {
  const s = ss_();
  let sh = s.getSheetByName(name);
  if (!sh) {
    sh = s.insertSheet(name);
    sh.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]]).setFontWeight('bold').setBackground('#e6f4ec');
    sh.setFrozenRows(1);
    sh.getRange('A:Z').setNumberFormat('@'); // 日付・時刻の自動変換を防ぐ
  } else if (!HEADER_CHECKED_[name] && sh.getLastColumn() < HEADERS[name].length) {
    // 列追加（バージョンアップ）時に見出し行を自動補完
    sh.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]]).setFontWeight('bold').setBackground('#e6f4ec');
  }
  HEADER_CHECKED_[name] = true;
  return sh;
}

function rows_(name) {
  const sh = sh_(name);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const h = HEADERS[name];
  const v = sh.getRange(2, 1, last - 1, h.length).getValues();
  return v.map(function (r, i) {
    const o = { _row: i + 2 };
    h.forEach(function (k, j) {
      let x = r[j];
      if (x instanceof Date) {
        // シートが日付・時刻として保存していても、アプリの形式に戻す
        const fmt = (k === 'date' || k === 'endDate' || k === 'startDate') ? 'yyyy-MM-dd'
          : /Time$/.test(k) ? 'HH:mm'
          : (k === 'acceptFrom' || k === 'acceptUntil') ? "yyyy-MM-dd'T'HH:mm"
          : "yyyy-MM-dd'T'HH:mm:ss";
        x = Utilities.formatDate(x, TZ, fmt);
      }
      o[k] = x;
    });
    return o;
  });
}

function append_(name, obj) {
  const sh = sh_(name);
  const row = HEADERS[name].map(function (k) { return obj[k] === undefined || obj[k] === null ? '' : String(obj[k]); });
  sh.getRange(sh.getLastRow() + 1, 1, 1, row.length).setNumberFormat('@').setValues([row]);
}

function update_(name, rowNum, obj) {
  const sh = sh_(name);
  const h = HEADERS[name];
  const rg = sh.getRange(rowNum, 1, 1, h.length);
  const cur = rg.getValues()[0];
  const next = h.map(function (k, j) { return obj[k] === undefined ? cur[j] : String(obj[k] === null ? '' : obj[k]); });
  rg.setNumberFormat('@').setValues([next]);
}

function deleteRow_(name, rowNum) { sh_(name).deleteRow(rowNum); }

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function now_() { return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss"); }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function id_(prefix) { return prefix + Date.now().toString(36) + Utilities.getUuid().slice(0, 6); }
function bool_(v) { return String(v).toLowerCase() === 'true'; }
function norm_(email) { return String(email || '').trim().toLowerCase(); }
function str_(v, max) { return String(v === undefined || v === null ? '' : v).trim().slice(0, max || 2000); }
function num_(v, def) { const n = Number(v); return isFinite(n) ? n : (def || 0); }

/* =========================================================
 * 認証
 * ========================================================= */
function hash_(pass, salt) {
  let pepper = PROPS.getProperty('PEPPER');
  if (!pepper) { pepper = Utilities.getUuid() + Utilities.getUuid(); PROPS.setProperty('PEPPER', pepper); }
  let h = salt + ':' + pass + ':' + pepper;
  for (let i = 0; i < 100; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8));
  }
  return h;
}

function tempPass_() {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Date.now());
  let s = '';
  for (let i = 0; i < 10; i++) s += c[(bytes[i] + 256) % c.length];
  return s;
}

function validPass_(p) {
  return typeof p === 'string' && p.length >= 8 && /[A-Za-z]/.test(p) && /[0-9]/.test(p);
}

function findUserByEmail_(email) { return rows_('Users').filter(function (u) { return u.email === email; })[0] || null; }
function findUser_(userId) { return rows_('Users').filter(function (u) { return u.userId === userId; })[0] || null; }

function isAdmin_(u) {
  if (!u) return false;
  if (u.role === 'admin') return true;
  const list = (PROPS.getProperty('ADMIN_EMAILS') || '').split(',').map(norm_).filter(String);
  return list.indexOf(u.email) >= 0;
}

function publicUser_(u) {
  return {
    userId: u.userId, email: u.email, nickname: u.nickname,
    mustChange: bool_(u.mustChange), isAdmin: isAdmin_(u),
    carbonUnlocked: isAdmin_(u) || bool_(PROPS.getProperty('CARBON_UNLOCKED_FOR_ALL')),
    brand: { name: String(u.brandName || ''), mark: String(u.brandMark || ''), logo: String(u.brandLogo || '') },
    profile: profileOf_(u)
  };
}

/** セッション取得。required=false ならログインしていなくても null を返す */
function session_(req, required) {
  const cache = CacheService.getScriptCache();
  const t = req.token;
  const uid = t ? cache.get('s_' + t) : null;
  if (!uid) {
    if (required) throw new Error('ログインが必要です（時間が経った場合は再ログインしてください）');
    return null;
  }
  const u = findUser_(uid);
  if (!u || u.status === 'disabled') {
    if (required) throw new Error('このアカウントは利用できません');
    return null;
  }
  cache.put('s_' + t, uid, SESSION_TTL);
  return u;
}

/** 通常操作用：パスワード変更が済んでいない場合は拒否 */
function auth_(req) {
  const u = session_(req, true);
  if (bool_(u.mustChange)) throw new Error('パスワードの変更が必要です');
  return u;
}

/**
 * メール送信（v1.10.2）
 * 送信元は my60smyrules@gmail.com（スクリプトプロパティ MAIL_FROM で変更可）。差出人の名前は出さず、アドレスだけを表示します。
 * GASは「公開しているアカウント」からしか送れないため、次の順で送ります。
 *  ① 送信リレー：MAIL_RELAY_URL / MAIL_RELAY_KEY が設定されていれば、my60smyrules@gmail.com で公開した
 *     送信専用GAS（gas-relay/MailRelay.gs）に送信を依頼 → 送信元は my60smyrules@gmail.com
 *  ② このGASを my60smyrules@gmail.com で公開している場合 → そのまま送信
 *  ③ 公開アカウントのGmailに my60smyrules@gmail.com を「他のアドレスからメールを送信」で登録済み → from を指定して送信
 *  ④ どれでもない場合 → 公開アカウントから送信（返信先だけ運営者・MAIL_FROM）
 */
const DEFAULT_MAIL_FROM = 'my60smyrules@gmail.com';
function mailFrom_() { return String(PROPS.getProperty('MAIL_FROM') || DEFAULT_MAIL_FROM).trim().toLowerCase(); }

function sendMail_(to, subject, body, fromName, replyTo) {
  const from = mailFrom_();
  const name = from; // 個人名などを出さず、送信元アドレスだけを差出人名にする
  const reply = replyTo || from; // 予約者向けは運営者の連絡先メールを返信先にする
  try {
    // ① 送信リレー
    const relayUrl = PROPS.getProperty('MAIL_RELAY_URL'), relayKey = PROPS.getProperty('MAIL_RELAY_KEY');
    if (relayUrl && relayKey) {
      try {
        const res = UrlFetchApp.fetch(relayUrl, {
          method: 'post', contentType: 'text/plain', muteHttpExceptions: true, followRedirects: true,
          payload: JSON.stringify({ key: relayKey, to: to, subject: subject, body: body, name: name, replyTo: reply })
        });
        const j = JSON.parse(res.getContentText() || '{}');
        if (j.ok) return true;
        console.warn('relay error: ' + (j.error || res.getResponseCode()));
      } catch (e) { console.warn('relay error: ' + e); }
      // リレーに失敗したときは下の方法で送る
    }
    let me = '';
    try { me = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) { me = ''; }
    // ③ エイリアス
    if (from && me && from !== me) {
      let aliases = [];
      try { aliases = GmailApp.getAliases().map(function (a) { return String(a).toLowerCase(); }); } catch (e) { aliases = []; }
      if (aliases.indexOf(from) >= 0) {
        GmailApp.sendEmail(to, subject, body, { from: from, name: name, replyTo: reply });
        return true;
      }
    }
    // ②④
    MailApp.sendEmail({ to: to, subject: subject, body: body, name: name, replyTo: reply || undefined });
    return true;
  } catch (e) {
    console.warn('mail error: ' + e);
    return false;
  }
}

/** 管理者向け：送信リレー用の合言葉を作って MAIL_RELAY_KEY に保存し、ログに表示（エディタから1回実行） */
function makeRelayKey() {
  const key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  PROPS.setProperty('MAIL_RELAY_KEY', key);
  Logger.log('MAIL_RELAY_KEY を保存しました。送信リレー側の RELAY_KEY にも同じ値を設定してください：\n' + key);
}

/** 管理者向け：送信方法の確認とテスト送信（エディタから実行） */
function testMail() {
  let me = '';
  try { me = Session.getEffectiveUser().getEmail(); } catch (e) {
    Logger.log('※ appsscript.json に userinfo.email の権限がないため、公開アカウントを確認できません（送信テストは続けます）');
  }
  const to = me || mailFrom_(); // 自分あて（取得できなければ送信元アドレスあて）
  const relay = !!(PROPS.getProperty('MAIL_RELAY_URL') && PROPS.getProperty('MAIL_RELAY_KEY'));
  Logger.log('送信元(MAIL_FROM)=' + mailFrom_() + ' / このGASの公開アカウント=' + (me || '（不明）') + ' / 送信リレー=' + (relay ? '設定あり' : 'なし') + ' / テスト送信先=' + to);
  Logger.log(sendMail_(to, '【テスト】マイ予約サイトの送信テスト', 'このメールの差出人が ' + mailFrom_() + ' になっていれば設定完了です。', '', '') ? '送信しました（受信トレイの差出人を確認してください）' : '送信に失敗しました');
}

function getAppInfo() {
  return { name: APP_NAME, version: APP_VERSION };
}

function register(req) {
  const email = norm_(req.email);
  const nickname = str_(req.nickname, 30);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('メールアドレスの形式が正しくありません');
  if (!nickname) throw new Error('ニックネームを入力してください');
  if (req.agree !== true) throw new Error('注意事項・免責事項への同意が必要です');

  return withLock_(function () {
    if (findUserByEmail_(email)) throw new Error('このメールアドレスは既に登録されています');
    const temp = tempPass_();
    const salt = Utilities.getUuid();
    const userId = id_('U');
    append_('Users', {
      userId: userId, email: email, nickname: nickname, passHash: hash_(temp, salt), salt: salt,
      mustChange: 'true', role: 'member', status: 'active', agreedAt: now_(), createdAt: now_(), lastLogin: ''
    });
    const mailed = sendMail_(email, '【' + APP_NAME + '】仮パスワードのお知らせ',
      nickname + ' 様\n\n' + APP_NAME + 'へのご登録ありがとうございます。\n\n仮パスワード： ' + temp +
      '\n\n初回ログイン後、本パスワードへの変更をお願いします。\n※このメールに心当たりがない場合は破棄してください。');
    const res = { message: mailed ? '仮パスワードをメールで送信しました。' : 'メール送信に失敗しました。管理者にお問い合わせください。' };
    if (bool_(PROPS.getProperty('SHOW_TEMP_PASSWORD'))) res.tempPassword = temp; // テスト用
    return res;
  });
}

function login(req) {
  const email = norm_(req.email);
  const cache = CacheService.getScriptCache();
  const fk = 'f_' + Utilities.base64EncodeWebSafe(email);
  const fails = num_(cache.get(fk), 0);
  if (fails >= 5) throw new Error('ログイン失敗が続いたため15分間ロックしています');

  const u = findUserByEmail_(email);
  if (!u || u.status === 'disabled' || hash_(String(req.password || ''), u.salt) !== u.passHash) {
    cache.put(fk, String(fails + 1), 900);
    throw new Error('メールアドレスまたはパスワードが違います');
  }
  cache.remove(fk);
  const token = Utilities.getUuid() + Utilities.getUuid().slice(0, 8);
  cache.put('s_' + token, u.userId, SESSION_TTL);
  update_('Users', u._row, { lastLogin: now_() });
  return { token: token, user: publicUser_(u) };
}

function me(req) { return publicUser_(session_(req, true)); }

function logout(req) {
  if (req.token) CacheService.getScriptCache().remove('s_' + req.token);
  return { message: 'ログアウトしました' };
}

function changePassword(req) {
  const u = session_(req, true);
  if (hash_(String(req.oldPassword || ''), u.salt) !== u.passHash) throw new Error('現在のパスワード（仮パスワード）が違います');
  if (!validPass_(req.newPassword)) throw new Error('新しいパスワードは英字と数字を含む8文字以上にしてください');
  if (req.newPassword === req.oldPassword) throw new Error('現在と異なるパスワードを設定してください');
  const salt = Utilities.getUuid();
  update_('Users', u._row, { passHash: hash_(req.newPassword, salt), salt: salt, mustChange: 'false' });
  const nu = findUser_(u.userId);
  return { message: 'パスワードを変更しました', user: publicUser_(nu) };
}

function forgotPassword(req) {
  const email = norm_(req.email);
  const generic = { message: 'ご登録のメールアドレス宛に仮パスワードを送信しました（登録がない場合は届きません）。' };
  const cache = CacheService.getScriptCache();
  const rk = 'r_' + Utilities.base64EncodeWebSafe(email);
  if (cache.get(rk)) return generic; // 連続リクエスト抑止（5分）
  withLock_(function () {
    const u = findUserByEmail_(email);
    if (!u || u.status === 'disabled') return;
    const temp = tempPass_();
    const salt = Utilities.getUuid();
    update_('Users', u._row, { passHash: hash_(temp, salt), salt: salt, mustChange: 'true' });
    sendMail_(email, '【' + APP_NAME + '】仮パスワード再発行のお知らせ',
      u.nickname + ' 様\n\n仮パスワードを再発行しました。\n\n仮パスワード： ' + temp +
      '\n\nログイン後、新しいパスワードへの変更をお願いします。\n※お心当たりのない場合は、このメールを破棄してください。');
    if (bool_(PROPS.getProperty('SHOW_TEMP_PASSWORD'))) generic.tempPassword = temp;
  });
  cache.put(rk, '1', 300);
  return generic;
}

/* =========================================================
 * 予約サイト
 * ========================================================= */
const VISIBILITY = ['private', 'public', 'members', 'selected'];

function findSite_(siteId) { return rows_('Sites').filter(function (s) { return s.siteId === siteId; })[0] || null; }

function ownSite_(siteId, user) {
  const s = findSite_(siteId);
  if (!s) throw new Error('予約サイトが見つかりません');
  if (s.ownerId !== user.userId && !isAdmin_(user)) throw new Error('このサイトを編集する権限がありません');
  return s;
}

function isAllowed_(siteId, userId) {
  return rows_('AllowList').some(function (a) { return a.siteId === siteId && a.userId === userId && bool_(a.enabled); });
}

function canView_(site, user) {
  if (user && (site.ownerId === user.userId || isAdmin_(user))) return true;
  switch (site.visibility) {
    case 'public': return true;
    case 'members': return !!user;
    case 'selected': return !!user && isAllowed_(site.siteId, user.userId);
    default: return false;
  }
}

function siteOut_(s) {
  const o = {};
  HEADERS.Sites.forEach(function (k) { o[k] = s[k]; });
  let g = [];
  try { g = s.galleryJson ? JSON.parse(s.galleryJson) : []; } catch (e) { g = []; }
  o.gallery = cleanGallery_(g);
  delete o.galleryJson;
  o.headerFocus = FOCUS.indexOf(s.headerFocus) >= 0 ? s.headerFocus : 'center';
  o.headerFocusMobile = FOCUS.indexOf(s.headerFocusMobile) >= 0 ? s.headerFocusMobile : 'center';
  o.heroLayout = s.heroLayout === 'below' ? 'below' : 'overlay';
  o.calendarMode = CAL_MODES.indexOf(s.calendarMode) >= 0 ? s.calendarMode : 'week';
  o.mails = mailTpl_(s, true);
  delete o.mailJson;
  return o;
}

function planOut_(p, use) {
  let extra = {};
  try { extra = p.extra ? JSON.parse(p.extra) : {}; } catch (e) { extra = {}; }
  const cap = num_(p.capacity, 0);
  const type = BOOKING_TYPES.indexOf(p.bookingType) >= 0 ? p.bookingType : 'fixed';
  const total = use ? use.total : 0;
  const o = {
    planId: p.planId, siteId: p.siteId, name: p.name, date: p.date, startTime: p.startTime, endTime: p.endTime,
    durationMin: num_(p.durationMin, 0), capacity: cap, price: num_(p.price, 0), imageUrl: p.imageUrl,
    description: p.description, extra: extra, status: p.status || 'open',
    bookingType: type, endDate: p.endDate || '', slotsPerHour: num_(p.slotsPerHour, 1) || 1,
    minUnits: Math.max(1, num_(p.minUnits, 1)), maxUnits: num_(p.maxUnits, 0),
    closedWeekdays: String(p.closedWeekdays || ''),
    reserved: total, remaining: type === 'fixed' && cap > 0 ? Math.max(0, cap - total) : null,
    acceptFrom: p.acceptFrom || '', acceptUntil: p.acceptUntil || '', cutoffHours: num_(p.cutoffHours, 0), maxTotal: num_(p.maxTotal, 0),
    acceptMode: p.acceptMode === 'approval' || p.acceptMode === 'instant' ? p.acceptMode : '',
    meetingUrl: p.meetingUrl || '', meetingInfo: p.meetingInfo || '', online: !!p.meetingUrl
  };
  if (o.maxTotal > 0) o.totalLeft = Math.max(0, o.maxTotal - total);
  o.autoStop = autoStop_(o);
  if (type !== 'fixed') {
    // 泊（日付）・時間枠ごとの予約数（今日以降のみ）
    const today = today_(), u = {};
    Object.keys((use && use.byKey) || {}).forEach(function (k) { if (k.slice(0, 10) >= today) u[k] = use.byKey[k]; });
    o.usage = u;
  }
  return o;
}

/** 予約枠ごとの利用数 {planId: {total, byKey:{'YYYY-MM-DD' or 'YYYY-MM-DD HH:mm': 数}}} */
function usageMap_(siteId) {
  const m = {};
  rows_('Reservations').forEach(function (r) {
    if (r.siteId !== siteId || r.status === 'cancelled' || r.status === 'rejected') return;
    const c = num_(r.count, 1);
    const x = m[r.planId] = m[r.planId] || { total: 0, byKey: {} };
    x.total += c;
    resKeys_(r).forEach(function (k) { x.byKey[k] = (x.byKey[k] || 0) + c; });
  });
  return m;
}

/** 予約が占有する泊・時間枠のキー一覧 */
function resKeys_(r) {
  const keys = [];
  if (!r.startDate) return keys;
  if (r.startTime) { // 時間枠
    const step = num_(r.units, 1) > 0 ? (toMin_(r.endTime) - toMin_(r.startTime)) / num_(r.units, 1) : 0;
    for (let t = toMin_(r.startTime); step > 0 && t < toMin_(r.endTime); t += step) keys.push(r.startDate + ' ' + fromMin_(t));
  } else { // 期間（泊）
    for (let d = r.startDate; d < r.endDate && keys.length < 400; d = addDays_(d, 1)) keys.push(d);
  }
  return keys;
}

/** 予約枠ごとの合計数 {planId: 数} */
function usageMapTotals_(siteId) {
  const m = usageMap_(siteId), o = {};
  Object.keys(m).forEach(function (k) { o[k] = m[k].total; });
  return o;
}

/* ---------- 日付・時刻ヘルパー ---------- */
const BOOKING_TYPES = ['fixed', 'stay', 'slot']; // 日時指定／期間（宿泊など）／時間枠（15分・1時間単位など）
const SLOTS_PER_HOUR = [1, 2, 3, 4, 6, 12];
function toMin_(hm) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; }
function fromMin_(n) { return ('0' + Math.floor(n / 60)).slice(-2) + ':' + ('0' + (n % 60)).slice(-2); }
function addDays_(ds, n) { const d = new Date(ds + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function weekday_(ds) { return new Date(ds + 'T00:00:00Z').getUTCDay(); }
function nightsBetween_(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000); }
function closedOn_(p, ds) { return String(p.closedWeekdays || '').split(',').indexOf(String(weekday_(ds))) >= 0; }
function fmtJ_(ds) { return ds ? Number(ds.slice(5, 7)) + '/' + Number(ds.slice(8, 10)) + '(' + '日月火水木金土'.charAt(weekday_(ds)) + ')' : ''; }

/** 予約の日時表示（メール・一覧用） */
function whenText_(p, r) {
  if (r && r.startDate && r.startTime) return fmtJ_(r.startDate) + ' ' + r.startTime + '〜' + r.endTime + '（' + r.units + '枠）';
  if (r && r.startDate) return fmtJ_(r.startDate) + ' チェックイン 〜 ' + fmtJ_(r.endDate) + ' チェックアウト（' + r.units + '泊）';
  if (p.date && p.endDate && p.endDate !== p.date) return fmtJ_(p.date) + (p.startTime ? ' ' + p.startTime : '') + '〜' + fmtJ_(p.endDate) + (p.endTime ? ' ' + p.endTime : '');
  return [p.date ? fmtJ_(p.date) : '', p.startTime ? p.startTime + (p.endTime ? '〜' + p.endTime : '') : ''].filter(String).join(' ');
}

function listMySites(req) {
  const u = auth_(req);
  const plans = rows_('Plans');
  const res = rows_('Reservations');
  return rows_('Sites').filter(function (s) { return s.ownerId === u.userId; }).map(function (s) {
    const o = siteOut_(s);
    o.planCount = plans.filter(function (p) { return p.siteId === s.siteId; }).length;
    o.pendingCount = res.filter(function (r) { return r.siteId === s.siteId && r.status === 'pending'; }).length;
    o.reservationCount = res.filter(function (r) { return r.siteId === s.siteId && r.status !== 'cancelled'; }).length;
    return o;
  }).sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); });
}

function saveSite(req) {
  const u = auth_(req);
  const d = req.site || {};
  const vis = VISIBILITY.indexOf(d.visibility) >= 0 ? d.visibility : 'private';
  const data = {
    title: str_(d.title, 80), industry: str_(d.industry, 20) || 'other', catchCopy: str_(d.catchCopy, 120),
    description: str_(d.description, 5000), themeColor: /^#[0-9a-fA-F]{6}$/.test(d.themeColor || '') ? d.themeColor : '#22a06b',
    headerImageUrl: str_(d.headerImageUrl, 500), address: str_(d.address, 200), mapQuery: str_(d.mapQuery, 200),
    earthVideoUrl: str_(d.earthVideoUrl, 500), contact: str_(d.contact, 300), visibility: vis,
    acceptMode: d.acceptMode === 'approval' ? 'approval' : 'instant', notice: str_(d.notice, 2000), updatedAt: now_(),
    headerFocus: FOCUS.indexOf(d.headerFocus) >= 0 ? d.headerFocus : 'center',
    headerImageMobile: okImageUrl_(d.headerImageMobile),
    headerFocusMobile: FOCUS.indexOf(d.headerFocusMobile) >= 0 ? d.headerFocusMobile : 'center',
    heroLayout: d.heroLayout === 'below' ? 'below' : 'overlay',
    galleryJson: JSON.stringify(cleanGallery_(d.gallery)),
    calendarMode: CAL_MODES.indexOf(d.calendarMode) >= 0 ? d.calendarMode : 'week',
    brandName: str_(d.brandName, 40), brandMark: mark_(d.brandMark), brandLogo: okImageUrl_(d.brandLogo),
    showOperator: d.showOperator === 'off' ? 'off' : 'on'
  };
  if (!data.title) throw new Error('サイト名を入力してください');
  return withLock_(function () {
    if (d.siteId) {
      const s = ownSite_(d.siteId, u);
      update_('Sites', s._row, data);
      return siteOut_(findSite_(d.siteId));
    }
    const count = rows_('Sites').filter(function (s) { return s.ownerId === u.userId; }).length;
    const max = num_(PROPS.getProperty('MAX_SITES_PER_USER'), 10);
    if (count >= max && !isAdmin_(u)) throw new Error('作成できるサイトは' + max + '件までです');
    data.siteId = id_('S');
    data.ownerId = u.userId;
    data.visibility = 'private'; // 新規作成時は必ず非公開
    data.createdAt = now_();
    append_('Sites', data);
    return siteOut_(findSite_(data.siteId));
  });
}

function deleteSite(req) {
  const u = auth_(req);
  return withLock_(function () {
    const s = ownSite_(req.siteId, u);
    ['Plans', 'Reservations', 'AllowList'].forEach(function (name) {
      rows_(name).filter(function (r) { return r.siteId === s.siteId; })
        .sort(function (a, b) { return b._row - a._row; })
        .forEach(function (r) { deleteRow_(name, r._row); });
    });
    deleteRow_('Sites', s._row);
    return { message: '削除しました' };
  });
}

/** 予約サイト表示（公開範囲チェックあり） */
function getSite(req) {
  const user = session_(req, false);
  const s = findSite_(req.siteId);
  if (!s) throw new Error('予約サイトが見つかりません');
  if (!canView_(s, user)) {
    if (!user && (s.visibility === 'members' || s.visibility === 'selected')) {
      return { needLogin: true, title: s.title, visibility: s.visibility };
    }
    throw new Error('このページは公開されていないか、閲覧する権限がありません');
  }
  const isOwner = !!user && (s.ownerId === user.userId || isAdmin_(user));
  const use = usageMap_(s.siteId);
  const today = today_();
  const plans = rows_('Plans').filter(function (p) {
    if (p.siteId !== s.siteId) return false;
    if (isOwner) return true;
    const last = (p.bookingType === 'stay' || p.bookingType === 'slot') ? (p.endDate || p.date) : p.date;
    return p.status !== 'closed' && (!last || last >= today);
  }).map(function (p) {
    const o = planOut_(p, use[p.planId]);
    if (!isOwner) { delete o.meetingUrl; delete o.meetingInfo; } // ビデオ通話URLは確定メールだけで案内（公開しない）
    return o;
  })
    .sort(function (a, b) { return (String(a.date) + a.startTime).localeCompare(String(b.date) + b.startTime); });
  const owner = findUser_(s.ownerId);
  return {
    site: (function () { const o = siteOut_(s); if (!isOwner) delete o.mails; return o; })(),
    mailDefaults: isOwner ? DEFAULT_MAILS : undefined,
    mailContact: isOwner ? contactBlock_(s) : undefined, mailNoreply: isOwner ? MAIL_NOREPLY : undefined, mailReplyTo: isOwner ? replyTo_(s) : undefined,
    plans: plans, isOwner: isOwner, brand: brandOf_(s, owner),
    operator: owner && s.showOperator !== 'off' ? publicProfile_(owner) : null,
    ownerName: owner ? owner.nickname : '', me: user ? publicUser_(user) : null
  };
}

/** 自分が閲覧できる他人のサイト（登録会員公開・指定会員公開） */
function listSharedSites(req) {
  const u = auth_(req);
  const allow = rows_('AllowList').filter(function (a) { return a.userId === u.userId && bool_(a.enabled); })
    .map(function (a) { return a.siteId; });
  const users = rows_('Users');
  return rows_('Sites').filter(function (s) {
    if (s.ownerId === u.userId) return false;
    return s.visibility === 'members' || s.visibility === 'public' || (s.visibility === 'selected' && allow.indexOf(s.siteId) >= 0);
  }).map(function (s) {
    const o = users.filter(function (x) { return x.userId === s.ownerId; })[0];
    return { siteId: s.siteId, title: s.title, industry: s.industry, catchCopy: s.catchCopy, headerImageUrl: s.headerImageUrl,
      themeColor: s.themeColor, visibility: s.visibility, ownerName: o ? o.nickname : '', updatedAt: s.updatedAt };
  }).sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); });
}

/* =========================================================
 * 予約枠（プラン）
 * ========================================================= */
/** 予約枠データの検証・整形（savePlan / createSiteBundle 共通） */
function planData_(d, siteId) {
  return {
    siteId: siteId, name: str_(d.name, 100), date: /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : '',
    startTime: /^\d{2}:\d{2}$/.test(d.startTime || '') ? d.startTime : '',
    endTime: /^\d{2}:\d{2}$/.test(d.endTime || '') ? d.endTime : '',
    durationMin: Math.max(0, Math.round(num_(d.durationMin, 0))), capacity: Math.max(0, Math.round(num_(d.capacity, 0))),
    price: Math.max(0, Math.round(num_(d.price, 0))), imageUrl: str_(d.imageUrl, 500), description: str_(d.description, 3000),
    extra: JSON.stringify(d.extra && typeof d.extra === 'object' ? d.extra : {}), status: d.status === 'closed' ? 'closed' : 'open', updatedAt: now_(),
    bookingType: BOOKING_TYPES.indexOf(d.bookingType) >= 0 ? d.bookingType : 'fixed',
    endDate: /^\d{4}-\d{2}-\d{2}$/.test(d.endDate || '') ? d.endDate : '',
    slotsPerHour: SLOTS_PER_HOUR.indexOf(Number(d.slotsPerHour)) >= 0 ? Number(d.slotsPerHour) : 1,
    minUnits: Math.max(1, Math.round(num_(d.minUnits, 1))),
    maxUnits: Math.max(0, Math.round(num_(d.maxUnits, 0))),
    closedWeekdays: String(d.closedWeekdays || '').split(',').filter(function (x) { return /^[0-6]$/.test(x); }).join(','),
    acceptFrom: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.acceptFrom || '') ? d.acceptFrom : '',
    acceptUntil: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.acceptUntil || '') ? d.acceptUntil : '',
    cutoffHours: Math.max(0, Math.min(24 * 90, Math.round(num_(d.cutoffHours, 0)))),
    maxTotal: Math.max(0, Math.round(num_(d.maxTotal, 0))),
    acceptMode: d.acceptMode === 'approval' || d.acceptMode === 'instant' ? d.acceptMode : '', // ''＝サイトの設定に従う
    meetingUrl: meetingUrl_(d.meetingUrl), meetingInfo: str_(d.meetingInfo, 500)
  };
}

/** 予約の種類ごとの入力チェック（savePlan / createSiteBundle で使用） */
function checkPlan_(data) {
  if (data.acceptFrom && data.acceptUntil && data.acceptUntil <= data.acceptFrom) throw new Error('受付締切日時は受付開始日時より後にしてください');
  if (data.bookingType === 'fixed') {
    if (data.endDate && !data.date) throw new Error('終了日を入れるときは開始日も入れてください');
    if (data.endDate && data.endDate < data.date) throw new Error('終了日は開始日以降にしてください');
    if (data.endDate === data.date) data.endDate = '';
    return data;
  }
  if (!data.date) throw new Error(data.bookingType === 'stay' ? '受付開始日を入力してください' : '日付（開始日）を入力してください');
  if (data.endDate && data.endDate < data.date) throw new Error('終了日は開始日以降にしてください');
  if (data.bookingType === 'stay') {
    if (!data.endDate) throw new Error('受付終了日（最終宿泊日）を入力してください');
    if (data.maxUnits && data.maxUnits < data.minUnits) throw new Error('最長泊数は最短泊数以上にしてください');
  }
  if (data.bookingType === 'slot') {
    if (!data.startTime || !data.endTime) throw new Error('時間枠予約は受付開始・終了時刻を入力してください');
    if (toMin_(data.endTime) - toMin_(data.startTime) < 60 / data.slotsPerHour) throw new Error('受付時間が1枠より短くなっています');
    data.durationMin = 60 / data.slotsPerHour;
  }
  return data;
}

function savePlan(req) {
  const u = auth_(req);
  const d = req.plan || {};
  return withLock_(function () {
    const s = ownSite_(d.siteId, u);
    const data = checkPlan_(planData_(d, s.siteId));
    if (!data.name) throw new Error('プラン名（予約枠名）を入力してください');
    if (d.planId) {
      const p = rows_('Plans').filter(function (x) { return x.planId === d.planId && x.siteId === s.siteId; })[0];
      if (!p) throw new Error('予約枠が見つかりません');
      update_('Plans', p._row, data);
      update_('Sites', s._row, { updatedAt: now_() });
      return { planId: d.planId };
    }
    data.planId = id_('P');
    data.createdAt = now_();
    append_('Plans', data);
    update_('Sites', s._row, { updatedAt: now_() });
    return { planId: data.planId };
  });
}

function deletePlan(req) {
  const u = auth_(req);
  return withLock_(function () {
    const p = rows_('Plans').filter(function (x) { return x.planId === req.planId; })[0];
    if (!p) throw new Error('予約枠が見つかりません');
    ownSite_(p.siteId, u);
    deleteRow_('Plans', p._row);
    return { message: '削除しました' };
  });
}

/* =========================================================
 * 予約
 * ========================================================= */
function reserve(req) {
  const user = session_(req, false);
  if (user && bool_(user.mustChange)) throw new Error('パスワードの変更が必要です');
  const d = req.reservation || {};
  return withLock_(function () {
    const s = findSite_(d.siteId);
    if (!s || !canView_(s, user)) throw new Error('この予約サイトでは予約できません');
    const p = rows_('Plans').filter(function (x) { return x.planId === d.planId && x.siteId === s.siteId; })[0];
    if (!p || p.status === 'closed') throw new Error('この予約枠は受付を終了しています');
    if (p.date && p.date < today_()) throw new Error('過去の日付の予約枠です');

    const count = Math.max(1, Math.round(num_(d.count, 1)));
    const cap = num_(p.capacity, 0);
    const type = BOOKING_TYPES.indexOf(p.bookingType) >= 0 ? p.bookingType : 'fixed';
    const today = today_();
    const book = { startDate: '', endDate: '', startTime: '', endTime: '', units: '' };
    const use = (usageMap_(s.siteId)[p.planId]) || { total: 0, byKey: {} };
    const lastDay = p.endDate || p.date;
    const po = planOut_(p, use);
    if (po.autoStop) throw new Error(po.autoStop.label); // 受付期間外・締切・人数上限は自動で受付停止
    if (num_(p.maxTotal, 0) > 0 && use.total + count > num_(p.maxTotal, 0)) throw new Error('受付人数の上限に達します（残り' + Math.max(0, num_(p.maxTotal, 0) - use.total) + '）');
    if (type === 'fixed') {
      if (cap > 0 && use.total + count > cap) throw new Error('空きが不足しています（残り' + Math.max(0, cap - use.total) + '）');
      if (p.date) checkCutoff_(p, p.date, p.startTime || '23:59');
    } else if (type === 'stay') {
      const ci = String(d.checkIn || ''), co = String(d.checkOut || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ci) || !/^\d{4}-\d{2}-\d{2}$/.test(co) || co <= ci) throw new Error('チェックイン日とチェックアウト日を選んでください');
      if (ci < today || ci < p.date || addDays_(co, -1) > lastDay) throw new Error('受付期間外の日付が含まれています');
      const nights = nightsBetween_(ci, co);
      const minN = Math.max(1, num_(p.minUnits, 1)), maxN = num_(p.maxUnits, 0);
      if (nights < minN) throw new Error(minN + '泊以上でご予約ください');
      if (maxN && nights > maxN) throw new Error(maxN + '泊までご予約いただけます');
      for (let x = ci; x < co; x = addDays_(x, 1)) {
        if (closedOn_(p, x)) throw new Error(fmtJ_(x) + 'は受付していません');
        if (cap > 0 && (use.byKey[x] || 0) + count > cap) throw new Error(fmtJ_(x) + 'の空きが不足しています（残り' + Math.max(0, cap - (use.byKey[x] || 0)) + '）');
      }
      checkCutoff_(p, ci, p.startTime || '23:59');
      book.startDate = ci; book.endDate = co; book.units = nights;
    } else { // slot
      const day = String(d.date || ''), st = String(d.startTime || '');
      const step = 60 / (SLOTS_PER_HOUR.indexOf(num_(p.slotsPerHour, 1)) >= 0 ? num_(p.slotsPerHour, 1) : 1);
      const units = Math.max(1, Math.round(num_(d.units, 1)));
      const open = toMin_(p.startTime), close = toMin_(p.endTime), s0 = toMin_(st);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < today || day < p.date || day > lastDay || closedOn_(p, day)) throw new Error('この日は受付していません');
      if (isNaN(s0) || s0 < open || (s0 - open) % step !== 0) throw new Error('開始時刻を選び直してください');
      if (s0 + units * step > close) throw new Error('受付時間を超えています');
      const minU = Math.max(1, num_(p.minUnits, 1)), maxU = num_(p.maxUnits, 0);
      if (units < minU) throw new Error(minU + '枠以上でご予約ください');
      if (maxU && units > maxU) throw new Error(maxU + '枠（' + maxU * step + '分）までご予約いただけます');
      if (day === today && s0 <= toMin_(Utilities.formatDate(new Date(), TZ, 'HH:mm'))) throw new Error('すでに過ぎた時間です');
      checkCutoff_(p, day, fromMin_(s0));
      for (let i = 0; i < units; i++) {
        const k = day + ' ' + fromMin_(s0 + i * step);
        if (cap > 0 && (use.byKey[k] || 0) + count > cap) throw new Error(fromMin_(s0 + i * step) + 'の枠が埋まっています');
      }
      book.startDate = day; book.endDate = day; book.startTime = fromMin_(s0); book.endTime = fromMin_(s0 + units * step); book.units = units;
    }
    const name = str_(d.name, 50) || (user ? user.nickname : '');
    const email = norm_(d.email) || (user ? user.email : '');
    if (!name) throw new Error('お名前を入力してください');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('連絡用メールアドレスを入力してください');
    if (d.agree !== true) throw new Error('注意事項への同意が必要です');

    const r = {
      resId: id_('R'), siteId: s.siteId, planId: p.planId, userId: user ? user.userId : '', name: name, email: email,
      phone: str_(d.phone, 30), count: count, memo: str_(d.memo, 1000),
      status: (p.acceptMode || s.acceptMode) === 'approval' ? 'pending' : 'confirmed', createdAt: now_(), updatedAt: now_(), // 予約枠ごとの設定 → サイトの設定
      startDate: book.startDate, endDate: book.endDate, startTime: book.startTime, endTime: book.endTime, units: book.units
    };
    append_('Reservations', r);

    const when = whenText_(p, r);
    const fee = num_(p.price, 0) > 0 ? num_(p.price, 0) * (type === 'fixed' ? 1 : num_(r.units, 1)) * count : 0;
    const statusText = r.status === 'pending' ? '仮予約（主催者の承認待ち）' : '予約確定';
    const m = renderMail_(s, p, r, r.status === 'pending' ? 'pending' : 'confirmed', {});
    sendMail_(email, m.subject, m.body, senderName_(s), replyTo_(s));
    const owner = findUser_(s.ownerId);
    if (owner) {
      sendMail_(owner.email, '【' + APP_NAME + '】新しい予約：' + s.title,
        '「' + s.title + '」に新しい予約が入りました。\n\nプラン：' + p.name + '\n日時：' + (when || '—') +
        '\nお名前：' + name + '\n人数：' + count + '\n状態：' + statusText + '\n\nアプリの「予約管理」から確認できます。');
    }
    return { resId: r.resId, status: r.status, message: statusText + 'で受け付けました' };
  });
}

function listReservations(req) {
  const u = auth_(req);
  const s = ownSite_(req.siteId, u);
  const plans = {};
  rows_('Plans').forEach(function (p) { if (p.siteId === s.siteId) plans[p.planId] = p; });
  return rows_('Reservations').filter(function (r) { return r.siteId === s.siteId; }).map(function (r) {
    const p = plans[r.planId] || {};
    return { resId: r.resId, planId: r.planId, planName: p.name || '(削除済の枠)', date: r.startDate || p.date || '', startTime: r.startTime || p.startTime || '',
      when: whenText_(p, r), bookingType: p.bookingType || 'fixed', meetingUrl: p.meetingUrl || '', meetingInfo: p.meetingInfo || '',
      name: r.name, email: r.email, phone: r.phone, count: num_(r.count, 1), memo: r.memo, status: r.status, createdAt: r.createdAt };
  }).sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
}

function updateReservation(req) {
  const u = auth_(req);
  const ok = ['pending', 'confirmed', 'cancelled', 'rejected', 'done'];
  if (ok.indexOf(req.status) < 0) throw new Error('状態が不正です');
  return withLock_(function () {
    const r = rows_('Reservations').filter(function (x) { return x.resId === req.resId; })[0];
    if (!r) throw new Error('予約が見つかりません');
    const s = ownSite_(r.siteId, u);
    update_('Reservations', r._row, { status: req.status, updatedAt: now_() });
    if (req.notify) {
      const p = rows_('Plans').filter(function (x) { return x.planId === r.planId; })[0] || {};
      const m = renderMail_(s, p, r, req.status, { message: req.message, meetingUrl: req.meetingUrl, meetingInfo: req.meetingInfo });
      sendMail_(r.email, m.subject, m.body, senderName_(s), replyTo_(s));
    }
    return { message: '更新しました' };
  });
}

function myReservations(req) {
  const u = auth_(req);
  const sites = {}, plans = {};
  rows_('Sites').forEach(function (s) { sites[s.siteId] = s; });
  rows_('Plans').forEach(function (p) { plans[p.planId] = p; });
  return rows_('Reservations').filter(function (r) { return r.userId === u.userId || r.email === u.email; }).map(function (r) {
    const s = sites[r.siteId] || {}, p = plans[r.planId] || {};
    return { resId: r.resId, siteId: r.siteId, siteTitle: s.title || '(削除済)', planName: p.name || '(削除済)', date: r.startDate || p.date || '',
      startTime: r.startTime || p.startTime || '', when: whenText_(p, r), count: num_(r.count, 1), status: r.status, createdAt: r.createdAt };
  }).sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
}

function cancelMyReservation(req) {
  const u = auth_(req);
  return withLock_(function () {
    const r = rows_('Reservations').filter(function (x) { return x.resId === req.resId; })[0];
    if (!r || (r.userId !== u.userId && r.email !== u.email)) throw new Error('予約が見つかりません');
    update_('Reservations', r._row, { status: 'cancelled', updatedAt: now_() });
    const s = findSite_(r.siteId);
    const owner = s && findUser_(s.ownerId);
    if (owner) sendMail_(owner.email, '【' + APP_NAME + '】予約キャンセル：' + s.title, r.name + ' 様の予約がキャンセルされました。');
    if (s) {
      const p = rows_('Plans').filter(function (x) { return x.planId === r.planId; })[0] || {};
      const m = renderMail_(s, p, r, 'cancelled', {});
      sendMail_(r.email, m.subject, m.body, senderName_(s), replyTo_(s));
    }
    return { message: 'キャンセルしました' };
  });
}

/* =========================================================
 * 指定会員（限定公開）管理
 * ========================================================= */
function maskEmail_(e) {
  const p = String(e).split('@');
  return p[0].slice(0, 2) + '***@' + (p[1] || '');
}

function searchMembers(req) {
  const u = auth_(req);
  const q = String(req.q || '').trim().toLowerCase();
  if (q.length < 2) throw new Error('2文字以上で検索してください');
  return rows_('Users').filter(function (x) {
    if (x.userId === u.userId || x.status === 'disabled') return false;
    return x.email === q || String(x.nickname).toLowerCase().indexOf(q) >= 0;
  }).slice(0, 20).map(function (x) { return { userId: x.userId, nickname: x.nickname, emailMasked: maskEmail_(x.email) }; });
}

function listAllow(req) {
  const u = auth_(req);
  const s = ownSite_(req.siteId, u);
  const users = {};
  rows_('Users').forEach(function (x) { users[x.userId] = x; });
  return rows_('AllowList').filter(function (a) { return a.siteId === s.siteId; }).map(function (a) {
    const x = users[a.userId] || {};
    return { userId: a.userId, nickname: x.nickname || '(退会)', emailMasked: x.email ? maskEmail_(x.email) : '', enabled: bool_(a.enabled), addedAt: a.addedAt };
  });
}

function setAllow(req) {
  const u = auth_(req);
  return withLock_(function () {
    const s = ownSite_(req.siteId, u);
    const ids = Array.isArray(req.userIds) ? req.userIds : [req.userId];
    const enabled = req.enabled !== false;
    const list = rows_('AllowList');
    ids.filter(String).forEach(function (uid) {
      if (!findUser_(uid)) return;
      const a = list.filter(function (x) { return x.siteId === s.siteId && x.userId === uid; })[0];
      if (a) update_('AllowList', a._row, { enabled: String(enabled) });
      else append_('AllowList', { siteId: s.siteId, userId: uid, enabled: String(enabled), addedAt: now_() });
    });
    return { message: '更新しました' };
  });
}

function removeAllow(req) {
  const u = auth_(req);
  return withLock_(function () {
    const s = ownSite_(req.siteId, u);
    const a = rows_('AllowList').filter(function (x) { return x.siteId === s.siteId && x.userId === req.userId; })[0];
    if (a) deleteRow_('AllowList', a._row);
    return { message: '一覧から外しました' };
  });
}

/* =========================================================
 * Google Drive 保存
 * ========================================================= */
function folder_(sub) {
  let id = PROPS.getProperty('DRIVE_FOLDER_ID');
  let root;
  try { root = id ? DriveApp.getFolderById(id) : null; } catch (e) { root = null; }
  if (!root) { root = DriveApp.createFolder(APP_NAME + '_files'); PROPS.setProperty('DRIVE_FOLDER_ID', root.getId()); }
  if (!sub) return root;
  const it = root.getFoldersByName(sub);
  return it.hasNext() ? it.next() : root.createFolder(sub);
}

function saveBlob_(blob, sub, share) {
  const f = folder_(sub).createFile(blob);
  if (share) {
    try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { console.warn('share failed: ' + e); }
  }
  return f;
}

function imgUrl_(fileId) { return 'https://lh3.googleusercontent.com/d/' + fileId; }

function uploadImage(req) {
  const u = auth_(req);
  const mime = String(req.mimeType || 'image/jpeg');
  if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) throw new Error('画像ファイル（JPEG/PNG/WebP/GIF）を選んでください');
  const bytes = Utilities.base64Decode(String(req.base64 || '').replace(/^data:[^,]+,/, ''));
  if (bytes.length > 8 * 1024 * 1024) throw new Error('画像サイズが大きすぎます（8MBまで）');
  const f = saveBlob_(Utilities.newBlob(bytes, mime, u.userId + '_' + Date.now() + '.' + mime.split('/')[1]), 'images', true);
  return { fileId: f.getId(), url: imgUrl_(f.getId()) };
}

/* =========================================================
 * 写真・絵の差し替え（v1.2.0）
 * ========================================================= */
const FOCUS = ['top', 'center', 'bottom'];
const CAL_MODES = ['week', 'calendar', 'day', 'list', 'off']; // 空き状況：最初に 週の時間割／月カレンダー／日／一覧 を表示、または表示しない

function okImageUrl_(u) {
  u = String(u || '').trim();
  if (!u) return '';
  if (!/^https:\/\/[^\s"'<>]+$/.test(u) || u.length > 500) throw new Error('画像のURLが正しくありません');
  return u;
}

function cleanGallery_(g) {
  return (Array.isArray(g) ? g : []).map(function (u) {
    try { return okImageUrl_(u); } catch (e) { return ''; }
  }).filter(String).slice(0, 12);
}

/** 自分がアップロードした写真の一覧（写真ライブラリ） */
function listMyImages(req) {
  const u = auth_(req);
  const out = [];
  const it = folder_('images').searchFiles("title contains '" + u.userId.replace(/'/g, '') + "' and trashed = false");
  while (it.hasNext() && out.length < 200) {
    const f = it.next();
    if (!/^image\//.test(f.getMimeType())) continue;
    out.push({ url: imgUrl_(f.getId()), time: f.getDateCreated().getTime() });
  }
  out.sort(function (a, b) { return b.time - a.time; });
  return out.slice(0, 60);
}

/**
 * 画像だけを差し替える（他の項目は変更しない）
 * target: header（トップ画像。focusで表示位置）/ plan（予約枠の画像）/ gallery（フォトギャラリー配列）
 */
function setSiteImage(req) {
  const u = auth_(req);
  return withLock_(function () {
    const s = ownSite_(req.siteId, u);
    if (req.target === 'header') {
      // device: pc（初期）/ mobile（スマホ用）。layout: overlay（文字を重ねる）/ below（画像の下に文字）
      const sp = req.device === 'mobile';
      const data = { updatedAt: now_() };
      if (req.url !== undefined) data[sp ? 'headerImageMobile' : 'headerImageUrl'] = okImageUrl_(req.url);
      if (FOCUS.indexOf(req.focus) >= 0) data[sp ? 'headerFocusMobile' : 'headerFocus'] = req.focus;
      if (req.layout === 'below' || req.layout === 'overlay') data.heroLayout = req.layout;
      update_('Sites', s._row, data);
    } else if (req.target === 'plan') {
      const p = rows_('Plans').filter(function (x) { return x.planId === req.planId && x.siteId === s.siteId; })[0];
      if (!p) throw new Error('予約枠が見つかりません');
      update_('Plans', p._row, { imageUrl: okImageUrl_(req.url), updatedAt: now_() });
      update_('Sites', s._row, { updatedAt: now_() });
    } else if (req.target === 'gallery') {
      update_('Sites', s._row, { galleryJson: JSON.stringify(cleanGallery_(req.gallery)), updatedAt: now_() });
    } else throw new Error('不明な対象です');
    return siteOut_(findSite_(s.siteId));
  });
}

/* =========================================================
 * ヘッダーの表示名（ブランド）— 運営者ごと・サイトごと（v1.3.0）
 * ========================================================= */
function mark_(v) { return Array.from(String(v || '').trim()).slice(0, 2).join(''); }

/** 運営者（自分）のヘッダー表示を保存 */
function saveBrand(req) {
  const u = auth_(req);
  const b = req.brand || {};
  update_('Users', u._row, { brandName: str_(b.name, 40), brandMark: mark_(b.mark), brandLogo: okImageUrl_(b.logo) });
  return publicUser_(findUser_(u.userId));
}

/** 公開ページのヘッダー表示：サイト個別 → 運営者の設定 → 空（アプリ名） */
function brandOf_(s, owner) {
  const o = owner || {};
  return {
    name: String(s.brandName || o.brandName || ''),
    mark: String(s.brandMark || o.brandMark || ''),
    logo: String(s.brandLogo || o.brandLogo || '')
  };
}

/* =========================================================
 * 運営者紹介（会社・個人・問い合わせ・資格・関連ホームページ）（v1.3.0）
 * ========================================================= */
const OP_KINDS = ['individual', 'company', 'group'];

function profileOf_(u) {
  let p = {};
  try { p = u.profileJson ? JSON.parse(u.profileJson) : {}; } catch (e) { p = {}; }
  return p && typeof p === 'object' ? p : {};
}

function cleanProfile_(d) {
  d = d || {};
  const url = function (v) { try { return okImageUrl_(v); } catch (e) { return ''; } };
  return {
    kind: OP_KINDS.indexOf(d.kind) >= 0 ? d.kind : 'individual',
    name: str_(d.name, 80), representative: str_(d.representative, 60), title: str_(d.title, 60),
    photo: url(d.photo), intro: str_(d.intro, 3000), address: str_(d.address, 200),
    phone: str_(d.phone, 30), email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(d.email || '').trim()) ? String(d.email).trim() : '',
    hours: str_(d.hours, 200), qualifications: str_(d.qualifications, 2000), license: str_(d.license, 300),
    links: (Array.isArray(d.links) ? d.links : []).map(function (l) {
      return { label: str_(l && l.label, 40), url: url(l && l.url) };
    }).filter(function (l) { return l.url; }).slice(0, 8)
  };
}

/** 運営者紹介を保存（公開ページに表示されます） */
function saveOperatorProfile(req) {
  const u = auth_(req);
  update_('Users', u._row, { profileJson: JSON.stringify(cleanProfile_(req.profile)) });
  return publicUser_(findUser_(u.userId));
}

/** 公開ページ用（内容がなければ null） */
function publicProfile_(owner) {
  const p = profileOf_(owner);
  const has = ['name', 'intro', 'address', 'phone', 'email', 'hours', 'qualifications', 'license', 'representative'].some(function (k) { return p[k]; }) || (p.links && p.links.length);
  if (!has) return null;
  const o = cleanProfile_(p);
  if (!o.name) o.name = owner.nickname;
  return o;
}

/* =========================================================
 * 自動受付停止（受付期間・締切・受付人数）（v1.4.0）
 * ========================================================= */
/** 日本時間の日時（ミリ秒） */
function dtMs_(ds, hm) { return new Date(ds + 'T' + (hm || '00:00') + ':00+09:00').getTime(); }
function fmtDT_(v) { return v ? fmtJ_(v.slice(0, 10)) + ' ' + v.slice(11, 16) : ''; }

/**
 * 予約枠全体として自動で受付を止める理由（なければ null）
 * before＝受付開始前 / closed＝締切・期間終了 / full＝人数上限・満員
 */
function autoStop_(o) {
  const now = Date.now();
  if (o.acceptFrom && now < dtMs_(o.acceptFrom.slice(0, 10), o.acceptFrom.slice(11, 16))) {
    return { code: 'before', label: '受付開始前（' + fmtDT_(o.acceptFrom) + 'から受付）' };
  }
  if (o.acceptUntil && now > dtMs_(o.acceptUntil.slice(0, 10), o.acceptUntil.slice(11, 16))) {
    return { code: 'closed', label: '受付を締め切りました（' + fmtDT_(o.acceptUntil) + 'まで）' };
  }
  if (o.maxTotal > 0 && o.reserved >= o.maxTotal) return { code: 'full', label: '受付人数（' + o.maxTotal + '）に達したため受付終了' };
  if (o.bookingType === 'fixed') {
    if (o.capacity > 0 && o.reserved >= o.capacity) return { code: 'full', label: '満員のため受付終了' };
    if (o.date && now > dtMs_(o.date, o.startTime || '23:59') - o.cutoffHours * 3600000) {
      return { code: 'closed', label: o.cutoffHours ? '締切（開始の' + cutoffText_(o.cutoffHours) + '前まで）を過ぎました' : '受付期間が終了しました' };
    }
  } else {
    const last = o.endDate || o.date;
    if (last && last < today_()) return { code: 'closed', label: '受付期間が終了しました' };
  }
  return null;
}
function cutoffText_(h) { return h % 24 === 0 ? (h / 24) + '日' : h + '時間'; }

/** 予約しようとしている開始時刻が締切を過ぎていないか */
function checkCutoff_(p, ds, hm) {
  const h = num_(p.cutoffHours, 0);
  if (Date.now() > dtMs_(ds, hm || '00:00') - h * 3600000) {
    throw new Error(h ? '受付は開始の' + cutoffText_(h) + '前までです' : 'すでに受付時間を過ぎています');
  }
}

/* =========================================================
 * 返信メール（テンプレート・Gemini作成・ビデオ通話リンク）（v1.10.0）
 * ========================================================= */
const MAIL_KINDS = ['pending', 'confirmed', 'rejected', 'cancelled', 'done'];
const MAIL_FOOT = '※予約に関するやり取り・トラブルは、利用者と予約サイト運営者の当事者間で解決してください。';
const MAIL_NOREPLY = '――――――――――\n※このメールは送信専用アドレスから自動でお送りしています。このメールへのご返信にはお答えできません。\nご予約に関するお問い合わせは、上記「お問い合わせ先（予約サイト運営者）」へ直接ご連絡ください。';

/** 予約サイト運営者の連絡先（運営者紹介 → サイトのお問い合わせ先） */
function contactBlock_(s) {
  const owner = findUser_(s.ownerId);
  const pf = owner ? profileOf_(owner) : {};
  const lines = ['■お問い合わせ先（予約サイト運営者）'];
  lines.push('運営者：' + (pf.name || s.brandName || (owner && owner.nickname) || s.title));
  if (pf.phone) lines.push('電話：' + pf.phone);
  if (pf.email) lines.push('メール：' + pf.email);
  if (pf.hours) lines.push('受付時間：' + pf.hours);
  if (s.contact) lines.push((pf.phone || pf.email ? 'その他の連絡先：' : '連絡先：') + s.contact);
  if (!pf.phone && !pf.email && !s.contact) lines.push('ご予約いただいた予約サイトの「運営者紹介」をご確認ください。');
  return lines.join('\n');
}
/** 返信先（運営者の公開メールアドレスがあればそれ） */
function replyTo_(s) {
  const owner = findUser_(s.ownerId);
  const pf = owner ? profileOf_(owner) : {};
  const re = /[^\s@<>（）()]+@[^\s@<>（）()]+\.[^\s@<>（）()]+/;
  if (pf.email && re.test(pf.email)) return pf.email;
  const m = re.exec(String(s.contact || ''));
  return m ? m[0] : '';
}
const DEFAULT_MAILS = {
  pending: { subject: '【{サイト名}】仮予約を受け付けました',
    body: '{お名前} 様\n\nこのたびはお申し込みありがとうございます。\n以下の内容で仮予約を受け付けました。運営者が内容を確認し、確定しましたら改めてご連絡いたします。\n\n■ご予約内容\nプラン：{プラン}\n日時：{日時}\n人数・数量：{人数}\n{料金}\n予約番号：{予約番号}\n\n{メッセージ}\n\n{サイト名}\n{問い合わせ先}\n\n' + MAIL_FOOT },
  confirmed: { subject: '【{サイト名}】ご予約が確定しました',
    body: '{お名前} 様\n\nご予約が確定しました。当日お会いできるのを楽しみにしております。\n\n■ご予約内容\nプラン：{プラン}\n日時：{日時}\n人数・数量：{人数}\n{料金}\n予約番号：{予約番号}\n\n{ビデオ通話}\n\n{メッセージ}\n\n{注意事項}\n\n{サイト名}\n{問い合わせ先}\n\n' + MAIL_FOOT },
  rejected: { subject: '【{サイト名}】ご予約をお受けできませんでした',
    body: '{お名前} 様\n\nお申し込みいただいたご予約（{プラン}／{日時}）は、誠に申し訳ございませんがお受けすることができませんでした。\n\n{メッセージ}\n\nまたのご利用をお待ちしております。\n\n{サイト名}\n{問い合わせ先}\n\n' + MAIL_FOOT },
  cancelled: { subject: '【{サイト名}】ご予約のキャンセルについて',
    body: '{お名前} 様\n\n以下のご予約はキャンセルとなりました。\n\nプラン：{プラン}\n日時：{日時}\n予約番号：{予約番号}\n\n{メッセージ}\n\n{サイト名}\n{問い合わせ先}\n\n' + MAIL_FOOT },
  done: { subject: '【{サイト名}】ご利用ありがとうございました',
    body: '{お名前} 様\n\n先日は「{プラン}」をご利用いただき、ありがとうございました。\n\n{メッセージ}\n\nまたのご利用を心よりお待ちしております。\n\n{サイト名}\n{問い合わせ先}\n\n' + MAIL_FOOT }
};

/** ビデオ通話URL（https のみ） */
function meetingUrl_(v) {
  v = String(v || '').trim();
  if (!v) return '';
  if (!/^https:\/\/[^\s"'<>]+$/.test(v) || v.length > 500) throw new Error('ビデオ通話のURLは https:// から始まる正しいURLを入力してください');
  return v;
}
function meetingName_(u) {
  return /zoom\.us/.test(u) ? 'Zoom' : /meet\.google\.com/.test(u) ? 'Google Meet' : /teams\.(microsoft|live)\.com/.test(u) ? 'Microsoft Teams'
    : /webex\.com/.test(u) ? 'Webex' : /line\.me/.test(u) ? 'LINE' : 'ビデオ通話';
}

/** サイトのテンプレート（未登録の種類は初期文面） */
function mailTpl_(s, onlyCustom) {
  let m = {};
  try { m = s.mailJson ? JSON.parse(s.mailJson) : {}; } catch (e) { m = {}; }
  const o = {};
  MAIL_KINDS.forEach(function (k) {
    const t = m[k];
    if (t && (t.subject || t.body)) o[k] = { subject: String(t.subject || ''), body: String(t.body || '') };
    else if (!onlyCustom) o[k] = DEFAULT_MAILS[k];
  });
  return o;
}

function senderName_(s) { return String(s.brandName || s.title || APP_NAME).slice(0, 60); }

/** テンプレートに予約内容を差し込む */
function renderMail_(s, p, r, kind, opt) {
  opt = opt || {};
  const t = mailTpl_(s, false)[kind] || DEFAULT_MAILS.confirmed;
  const units = p.bookingType === 'stay' || p.bookingType === 'slot' ? Math.max(1, num_(r.units, 1)) : 1;
  const fee = num_(p.price, 0) * units * Math.max(1, num_(r.count, 1));
  const url = opt.meetingUrl !== undefined && opt.meetingUrl !== null && opt.meetingUrl !== '' ? meetingUrl_(opt.meetingUrl) : (p.meetingUrl || '');
  const info = opt.meetingInfo !== undefined && opt.meetingInfo !== null && opt.meetingInfo !== '' ? str_(opt.meetingInfo, 500) : (p.meetingInfo || '');
  // ビデオ通話のURLは「確定」「利用済み」のメールだけに入れる（仮予約・お断り・キャンセルには入れない）
  const showMeet = url && (kind === 'confirmed' || kind === 'done');
  const meet = showMeet ? '■オンライン参加（' + meetingName_(url) + '）\n参加URL：' + url + (info ? '\n' + info : '') + '\n※このURLはご予約いただいた方専用です。他の方への共有はお控えください。' : '';
  const vals = {
    'お名前': r.name || '', 'サイト名': s.title || '', 'プラン': p.name || '', '日時': whenText_(p, r) || '—',
    '人数': String(num_(r.count, 1)), '料金': fee > 0 ? '料金の目安：' + fee.toLocaleString() + '円' : '',
    '予約番号': r.resId || '', 'ビデオ通話': meet, 'メッセージ': str_(opt.message, 2000),
    '問い合わせ先': contactBlock_(s), '注意事項': s.notice ? '■注意事項\n' + s.notice : ''
  };
  const fill = function (x) { return String(x).replace(/\{([^{}]{1,10})\}/g, function (all, k) { return Object.prototype.hasOwnProperty.call(vals, k) ? vals[k] : all; }); };
  let body = fill(t.body);
  if (meet && t.body.indexOf('{ビデオ通話}') < 0) body += '\n\n' + meet; // 文面に差し込み位置がなくても必ず記載
  if (t.body.indexOf('{問い合わせ先}') < 0) body += '\n\n' + vals['問い合わせ先']; // 運営者の連絡先は必ず記載
  body += '\n\n' + MAIL_NOREPLY; // 送信専用アドレスへの返信をしないよう、必ず最後に注意書き
  body = body.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { subject: fill(t.subject).slice(0, 200), body: body };
}

/** テンプレートを保存（空の種類は初期文面に戻る） */
function saveMailTemplates(req) {
  const u = auth_(req);
  return withLock_(function () {
    const s = ownSite_(req.siteId, u);
    const src = req.mails || {}, o = {};
    MAIL_KINDS.forEach(function (k) {
      const t = src[k];
      if (t && (String(t.subject || '').trim() || String(t.body || '').trim())) o[k] = { subject: str_(t.subject, 200), body: str_(t.body, 5000) };
    });
    update_('Sites', s._row, { mailJson: JSON.stringify(o), updatedAt: now_() });
    return { mails: mailTpl_(findSite_(s.siteId), true) };
  });
}

/** Geminiで返信メールの文面を作る（差し込み文字はそのまま残す） */
function aiMailTemplate(req) {
  const u = auth_(req);
  const s = ownSite_(req.siteId, u);
  const g = req.gemini || {};
  const kind = MAIL_KINDS.indexOf(req.kind) >= 0 ? req.kind : 'confirmed';
  const kindJ = { pending: '仮予約を受け付けたとき（承認制）', confirmed: '予約が確定したとき', rejected: '予約をお断りするとき', cancelled: '予約がキャンセルになったとき', done: '利用後のお礼' }[kind];
  const tone = { polite: 'ていねいで品のある', warm: 'やわらかく温かい', casual: '親しみやすくカジュアルな', business: '簡潔でビジネスライクな' }[req.tone] || 'ていねいで温かい';
  const prompt = '予約サイト「' + s.title + '」（業種：' + (s.industry || 'その他') + '）から予約者へ送る返信メールの件名と本文を、' + tone + '日本語で作成してください。\n' +
    '場面：' + kindJ + '\n' + (req.notes ? '運営者の要望・入れたい内容：' + str_(req.notes, 1500) + '\n' : '') +
    '規則：\n' +
    '・次の差し込み文字を、波かっこごと正確にそのまま使う（実際の値に置き換えない）：{お名前} {サイト名} {プラン} {日時} {人数} {料金} {予約番号} {メッセージ} {問い合わせ先} {注意事項}' +
    (kind === 'confirmed' || kind === 'done' ? ' {ビデオ通話}' : '') + '\n' +
    '・本文は「{お名前} 様」から始める。予約内容（プラン・日時・人数・予約番号）を分かりやすく載せる。\n' +
    (kind === 'confirmed' ? '・{ビデオ通話} をご予約内容の下に1行で置く（オンライン参加の案内とURLが自動で入る。URLや会議IDを自分で書かない）。\n' : '・ビデオ通話のURLや会議IDは書かない。\n') +
    '・運営者が個別に書く一言用に {メッセージ} を1か所入れる。\n' +
    '・日付・時刻・金額・URL・電話番号・住所などの具体的な事実を勝手に作らない（必要な情報は差し込み文字で表す）。\n' +
    '・誇張や断定的な効果の表現はしない。本文は400字程度まで。\n' +
    '・{問い合わせ先} を本文の最後のほうに置き、問い合わせは運営者へ直接するよう案内する（運営者の連絡先は自動で入る）。\n' +
    '・「このメールに返信してください」とは書かない（送信専用アドレスのため返信できない。返信不可の注意書きは自動で付く）。\n' +
    '・本文の最後の行は「' + MAIL_FOOT + '」にする。';
  const text = generate_([{ text: prompt }], {
    model: modelFor_(g.mode, 'write', u), thinking: thinkingLevel_(g.level), temperature: 0.6, purpose: 'mail',
    schema: { type: 'OBJECT', properties: { subject: { type: 'STRING' }, body: { type: 'STRING' } }, required: ['subject', 'body'] }
  });
  let d;
  try { d = JSON.parse(text); } catch (e) { throw new Error('AIの作成結果を読み取れませんでした。もう一度お試しください'); }
  let body = String(d.body || '').trim();
  if (body.indexOf(MAIL_FOOT) < 0) body += '\n\n' + MAIL_FOOT;
  return { subject: str_(d.subject, 200), body: str_(body, 5000) };
}

/** 予約管理：送信前に実際のメールを確認 */
function previewMail(req) {
  const u = auth_(req);
  const r = rows_('Reservations').filter(function (x) { return x.resId === req.resId; })[0];
  if (!r) throw new Error('予約が見つかりません');
  const s = ownSite_(r.siteId, u);
  const p = rows_('Plans').filter(function (x) { return x.planId === r.planId; })[0] || {};
  const kind = MAIL_KINDS.indexOf(req.status) >= 0 ? req.status : 'confirmed';
  const m = renderMail_(s, p, r, kind, { message: req.message, meetingUrl: req.meetingUrl, meetingInfo: req.meetingInfo });
  return { to: r.email, from: mailFrom_(), replyTo: replyTo_(s), subject: m.subject, body: m.body };
}

/* =========================================================
 * Gemini（3段階キー・フェイルオーバー／モード／思考レベル）
 * ========================================================= */
function apiKeys_() {
  const keys = [];
  [1, 2, 3].forEach(function (i) {
    const k = PROPS.getProperty('GEMINI_API_KEY_' + i) || (i === 1 ? PROPS.getProperty('GEMINI_API_KEY') : '');
    if (k) keys.push({ slot: i, key: k });
  });
  if (!keys.length) throw new Error('Gemini APIキーが未設定です（スクリプトプロパティ GEMINI_API_KEY_1〜3）');
  return keys;
}

function logApi_(slot, model, purpose, status, msg) {
  try {
    append_('ApiLog', { time: now_(), keySlot: slot, model: model, purpose: purpose, status: status, message: String(msg || '').slice(0, 300) });
  } catch (e) { /* ログ失敗は無視 */ }
}

/** モード → モデル名（スクリプトプロパティで差し替え可能） */
function modelFor_(mode, purpose, user) {
  const base = PROPS.getProperty('GEMINI_MODEL') || 'gemini-3.8-flash';
  if (mode === 'carbon' && !(user && (isAdmin_(user) || bool_(PROPS.getProperty('CARBON_UNLOCKED_FOR_ALL'))))) mode = 'helium';
  if (mode === 'auto' || !mode) mode = (purpose === 'extract' || purpose === 'build') ? 'neon' : 'helium';
  const map = { helium: 'MODEL_HELIUM', neon: 'MODEL_NEON', carbon: 'MODEL_CARBON' };
  return PROPS.getProperty(map[mode] || 'MODEL_HELIUM') || base;
}

function thinkingLevel_(level) {
  return ({ low: 'low', standard: 'medium', high: 'high' })[level] || 'low';
}

/**
 * Gemini REST 呼び出し。キー1→2→3の順にフェイルオーバー。
 * 429(クォータ)・401/403(キー不正)・5xx・通信エラーで次のキーへ。
 */
function callGemini_(model, body, purpose) {
  const keys = apiKeys_();
  let lastErr = '';
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
    let res;
    try {
      res = UrlFetchApp.fetch(url, {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { 'x-goog-api-key': k.key }, payload: JSON.stringify(body)
      });
    } catch (e) {
      lastErr = '通信エラー: ' + e;
      logApi_(k.slot, model, purpose, 'neterr', lastErr);
      continue;
    }
    const code = res.getResponseCode();
    const text = res.getContentText();
    if (code === 200) {
      logApi_(k.slot, model, purpose, 'ok', '');
      return JSON.parse(text);
    }
    lastErr = 'HTTP ' + code + ': ' + text.slice(0, 300);
    logApi_(k.slot, model, purpose, String(code), text);
    const keyProblem = code === 429 || code === 401 || code === 403 || code >= 500 ||
      (code === 400 && /API key|API_KEY|expired|invalid.*key/i.test(text));
    if (!keyProblem) {
      const err = new Error(lastErr);
      err.httpCode = code;
      throw err; // リクエスト内容の問題はキーを替えても同じなので即終了
    }
    Utilities.sleep(300);
  }
  throw new Error('Gemini APIを利用できません（第1〜第3キーすべて失敗）。' + lastErr);
}

/** テキスト/マルチモーダル生成（思考レベル付き。非対応モデルなら自動で外して再試行） */
function generate_(parts, opt) {
  opt = opt || {};
  const model = opt.model;
  const gen = { temperature: opt.temperature === undefined ? 0.4 : opt.temperature };
  if (opt.schema) { gen.responseMimeType = 'application/json'; gen.responseSchema = opt.schema; }
  const body = { contents: [{ role: 'user', parts: parts }], generationConfig: gen };
  if (opt.system) body.systemInstruction = { parts: [{ text: opt.system }] };
  if (opt.thinking) gen.thinkingConfig = { thinkingLevel: opt.thinking };
  let json;
  try {
    json = callGemini_(model, body, opt.purpose);
  } catch (e) {
    if (gen.thinkingConfig && e.httpCode === 400 && /thinking/i.test(e.message)) {
      delete gen.thinkingConfig;
      json = callGemini_(model, body, opt.purpose);
    } else throw e;
  }
  const cand = json.candidates && json.candidates[0];
  const text = cand && cand.content && cand.content.parts
    ? cand.content.parts.filter(function (p) { return p.text && !p.thought; }).map(function (p) { return p.text; }).join('')
    : '';
  if (!text) throw new Error('AIから応答が得られませんでした（内容がブロックされた可能性があります）');
  return text;
}

/** 写真・チラシ・メニュー画像 → 予約枠情報を抽出 */
function aiExtract(req) {
  const u = auth_(req);
  const g = req.gemini || {};
  const mime = String(req.mimeType || 'image/jpeg');
  const b64 = String(req.base64 || '').replace(/^data:[^,]+,/, '');
  if (!b64) throw new Error('画像がありません');

  // 画像はDriveにも保存（プラン画像として使えるようにURLを返す）
  let imageUrl = '';
  try {
    const f = saveBlob_(Utilities.newBlob(Utilities.base64Decode(b64), mime, 'ai_' + u.userId + '_' + Date.now() + '.jpg'), 'images', true);
    imageUrl = imgUrl_(f.getId());
  } catch (e) { console.warn(e); }

  const schema = {
    type: 'OBJECT',
    properties: {
      name: { type: 'STRING', description: 'イベント名・プラン名' },
      date: { type: 'STRING', description: 'YYYY-MM-DD。不明なら空文字' },
      startTime: { type: 'STRING', description: 'HH:mm（24時間）。不明なら空文字' },
      endTime: { type: 'STRING', description: 'HH:mm。不明なら空文字' },
      durationMin: { type: 'INTEGER', description: '所要時間（分）。不明なら0' },
      price: { type: 'INTEGER', description: '料金（円、税込優先）。不明なら0' },
      capacity: { type: 'INTEGER', description: '定員。不明なら0' },
      place: { type: 'STRING' },
      description: { type: 'STRING', description: '予約ページ用の説明文（200字程度、です・ます調）' },
      items: {
        type: 'ARRAY', description: 'メニュー表など複数の項目がある場合の一覧',
        items: { type: 'OBJECT', properties: {
          name: { type: 'STRING' }, price: { type: 'INTEGER' }, durationMin: { type: 'INTEGER' }, description: { type: 'STRING' }
        }, required: ['name'] }
      }
    },
    required: ['name']
  };
  const industry = str_(req.industry, 30);
  const prompt = '本日は' + today_() + '（日本時間）です。この画像はイベント告知・チラシ・メニュー表・料金表などです。' +
    '業種：' + (industry || '不明') + '。\n予約サイトの予約枠として登録するための情報を抽出してください。' +
    '年が書かれていない日付は、本日以降で最も近い日付として補ってください。' +
    '読み取れない項目は空文字または0にし、推測で作らないでください。メニュー表のように複数項目がある場合は items に入れてください。';
  const text = generate_([{ inline_data: { mime_type: mime, data: b64 } }, { text: prompt }], {
    model: modelFor_(g.mode, 'extract', u), thinking: thinkingLevel_(g.level), schema: schema, temperature: 0.1, purpose: 'extract'
  });
  let fields;
  try { fields = JSON.parse(text); } catch (e) { throw new Error('AIの解析結果を読み取れませんでした'); }
  return { fields: fields, imageUrl: imageUrl };
}

/** 説明文・告知文などの作文補助 */
function aiWrite(req) {
  const u = auth_(req);
  const g = req.gemini || {};
  const kind = req.kind === 'catch' ? 'catch' : req.kind === 'profile' ? 'profile' : 'description';
  const base = str_(req.text, 3000);
  const ctx = str_(req.context, 1000);
  const prompt = kind === 'catch'
    ? '次の予約サイトのキャッチコピーを1つだけ、30文字以内で出力してください。前置き・説明・記号の飾りは不要です。\n情報：' + ctx + '\n' + base
    : kind === 'profile'
      ? '次のメモをもとに、予約サイトに載せる「運営者紹介」の文章を200〜300字・です・ます調で書いてください。メモにない経歴・資格・実績・数字は絶対に付け加えず、誇張もしないでください。本文のみを出力し、前置きや見出しは付けないでください。\n情報：' + ctx + '\nメモ：' + base
      : '次のメモをもとに、予約ページに載せる紹介文を300字前後・です・ます調で書いてください。本文のみを出力し、前置きや見出しは付けないでください。\n情報：' + ctx + '\nメモ：' + base;
  const text = generate_([{ text: prompt }], { model: modelFor_(g.mode, 'write', u), thinking: thinkingLevel_(g.level), temperature: 0.7, purpose: 'write' });
  return { text: cleanNarration_(text) };
}

/* =========================================================
 * 写真 → Geminiで予約サイトを丸ごと作成（v1.1.0）
 * ========================================================= */
const INDUSTRIES = ['salon', 'school', 'clinic', 'hotel', 'outdoor', 'restaurant', 'izakaya', 'party', 'seminar', 'other'];
const EXTRA_KEYS = ['staff', 'target', 'teacher', 'level', 'belongings', 'dept', 'doctor', 'needs',
  'seat', 'course', 'allergy', 'drink', 'timeLimit', 'venue', 'fee', 'dress', 'speaker', 'format',
  'room', 'meal', 'checkin', 'area', 'rental', 'rain'];

/**
 * 写真（最大4枚：外観・看板・チラシ・メニュー表・料金表など）から予約サイトの下書きを作る。
 * ここでは保存しない（下書きを返すだけ）。画像はDriveに保存してURLを返す。
 */
function aiBuildSite(req) {
  const u = auth_(req);
  const g = req.gemini || {};
  const imgs = (Array.isArray(req.images) ? req.images : []).slice(0, 4);
  if (!imgs.length) throw new Error('写真を1枚以上選んでください');

  const parts = [];
  const imageUrls = [];
  let total = 0;
  imgs.forEach(function (im, i) {
    const mime = String(im.mimeType || 'image/jpeg');
    if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error('画像ファイル（JPEG/PNG/WebP）を選んでください');
    const b64 = String(im.base64 || '').replace(/^data:[^,]+,/, '');
    if (!b64) throw new Error('画像データが空です');
    const bytes = Utilities.base64Decode(b64);
    total += bytes.length;
    if (total > 16 * 1024 * 1024) throw new Error('写真の合計サイズが大きすぎます');
    let url = '';
    try {
      const f = saveBlob_(Utilities.newBlob(bytes, mime, 'build_' + u.userId + '_' + Date.now() + '_' + (i + 1) + '.jpg'), 'images', true);
      url = imgUrl_(f.getId());
    } catch (e) { console.warn(e); }
    imageUrls.push(url);
    parts.push({ text: '【写真' + (i + 1) + '】' });
    parts.push({ inline_data: { mime_type: mime, data: b64 } });
  });

  const extraProps = {};
  EXTRA_KEYS.forEach(function (k) { extraProps[k] = { type: 'STRING' }; });
  const schema = {
    type: 'OBJECT',
    properties: {
      title: { type: 'STRING', description: '店名・施設名・教室名など（サイト名）' },
      industry: { type: 'STRING', enum: INDUSTRIES, description: 'salon=美容室・サロン, school=スクール・教室, clinic=病院・クリニック, hotel=宿泊施設, outdoor=BBQ・キャンプ場など, restaurant=レストラン・飲食店, izakaya=居酒屋, party=パーティー・イベント, seminar=セミナー・講演会, other=その他' },
      catchCopy: { type: 'STRING', description: '30文字以内のキャッチコピー' },
      description: { type: 'STRING', description: '予約サイトの紹介文。300字前後、です・ます調。写真から読み取れる事実をもとに書く' },
      themeColor: { type: 'STRING', description: '写真の雰囲気・ロゴ色に合うテーマ色 #RRGGBB' },
      headerImageIndex: { type: 'INTEGER', description: 'トップ画像に最も適した写真の番号（1始まり）。外観・店内・風景を優先し、文字だらけのチラシは避ける' },
      address: { type: 'STRING', description: '写真に書かれた住所。無ければ空文字' },
      mapQuery: { type: 'STRING', description: '地図検索用の施設名＋地名。分からなければ空文字' },
      contact: { type: 'STRING', description: '写真に書かれた電話番号・メール・営業時間など。無ければ空文字' },
      notice: { type: 'STRING', description: '予約時の注意事項（キャンセル規定・持ち物・駐車場など）。写真に無ければ一般的な短い注意を1〜2行' },
      acceptMode: { type: 'STRING', enum: ['instant', 'approval'], description: '即時確定が自然ならinstant、要相談・個別調整が必要ならapproval' },
      plans: {
        type: 'ARRAY', description: '予約枠（メニュー・コース・イベント・プラン）。最大30件',
        items: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            date: { type: 'STRING', description: 'YYYY-MM-DD。日付が決まっていない常設メニューは空文字' },
            startTime: { type: 'STRING', description: 'HH:mm。不明なら空文字' },
            endTime: { type: 'STRING', description: 'HH:mm。不明なら空文字' },
            durationMin: { type: 'INTEGER', description: '所要時間（分）。不明なら0' },
            price: { type: 'INTEGER', description: '料金（円・税込優先）。不明なら0' },
            capacity: { type: 'INTEGER', description: '定員。不明なら0' },
            description: { type: 'STRING', description: '100字程度の説明' },
            extra: { type: 'OBJECT', properties: extraProps, description: '業種別項目（該当するものだけ）' }
          },
          required: ['name']
        }
      },
      confidenceNote: { type: 'STRING', description: '読み取れなかった点・推測した点・確認してほしい点を短く' }
    },
    required: ['title', 'industry', 'description', 'plans']
  };

  const industry = INDUSTRIES.indexOf(req.industry) >= 0 ? req.industry : '';
  const memo = str_(req.memo, 1500);
  const prompt = '本日は' + today_() + '（日本時間）です。\n' +
    '添付の写真（店舗・施設の外観や内観、看板、チラシ、メニュー表、料金表、時間割など）をもとに、' +
    'ネット予約サイトの下書きを作成してください。\n' +
    (industry ? '業種：' + industry + '（この業種で作成）\n' : '業種：写真から判断してください\n') +
    (memo ? '運営者からの補足メモ：' + memo + '\n' : '') +
    '規則：\n' +
    '・店名、住所、電話番号、料金、日時などの事実は写真またはメモに書かれているものだけを使い、推測で作らない（不明は空文字・0）。\n' +
    '・紹介文とキャッチコピーは、読み取れた事実の範囲で魅力が伝わるように書く。誇大表現・効果の断定（特に医療）はしない。\n' +
    '・メニュー表・料金表の各項目はそれぞれ予約枠にする。イベント告知なら日付・時刻つきの予約枠にする。\n' +
    '・年が書かれていない日付は本日以降で最も近い日付にする。過去の日付になるものは空文字にする。\n' +
    '・業種別項目 extra は、salon:staff/target, school:teacher/level/belongings, clinic:dept/doctor/needs, ' +
    'hotel:room/meal/checkin, outdoor:area/rental/rain, restaurant:seat/course/allergy, izakaya:drink/timeLimit/seat, ' +
    'party:venue/fee/dress, seminar:speaker/format/target/belongings のうち該当業種のものだけ、読み取れた場合のみ入れる。';
  parts.push({ text: prompt });

  const text = generate_(parts, {
    model: modelFor_(g.mode, 'build', u), thinking: thinkingLevel_(g.level), schema: schema, temperature: 0.3, purpose: 'build'
  });
  let d;
  try { d = JSON.parse(text); } catch (e) { throw new Error('AIの作成結果を読み取れませんでした。もう一度お試しください'); }

  // 正規化
  const valid = function (re, v) { return re.test(String(v || '')) ? String(v) : ''; };
  const today = today_();
  const plans = (Array.isArray(d.plans) ? d.plans : []).slice(0, 30).map(function (p) {
    const date = valid(/^\d{4}-\d{2}-\d{2}$/, p.date);
    const extra = {};
    if (p.extra && typeof p.extra === 'object') {
      EXTRA_KEYS.forEach(function (k) { if (p.extra[k]) extra[k] = str_(p.extra[k], 200); });
    }
    return {
      name: str_(p.name, 100), date: date && date >= today ? date : '',
      startTime: valid(/^\d{2}:\d{2}$/, p.startTime), endTime: valid(/^\d{2}:\d{2}$/, p.endTime),
      durationMin: Math.max(0, Math.round(num_(p.durationMin, 0))), price: Math.max(0, Math.round(num_(p.price, 0))),
      capacity: Math.max(0, Math.round(num_(p.capacity, 0))), description: str_(p.description, 3000), extra: extra
    };
  }).filter(function (p) { return p.name; });

  let hi = Math.round(num_(d.headerImageIndex, 1)) - 1;
  if (!(hi >= 0 && hi < imageUrls.length)) hi = 0;

  return {
    site: {
      title: str_(d.title, 80), industry: INDUSTRIES.indexOf(d.industry) >= 0 ? d.industry : (industry || 'other'),
      catchCopy: str_(d.catchCopy, 120), description: cleanNarration_(str_(d.description, 5000)),
      themeColor: /^#[0-9a-fA-F]{6}$/.test(d.themeColor || '') ? d.themeColor : '',
      headerImageUrl: imageUrls[hi] || '', address: str_(d.address, 200), mapQuery: str_(d.mapQuery, 200),
      contact: str_(d.contact, 300), notice: str_(d.notice, 2000), acceptMode: d.acceptMode === 'approval' ? 'approval' : 'instant'
    },
    plans: plans,
    imageUrls: imageUrls,
    headerImageIndex: hi,
    note: str_(d.confidenceNote, 500)
  };
}

/** 下書き（サイト＋予約枠）をまとめて新規作成。公開範囲は必ず非公開。 */
function createSiteBundle(req) {
  const u = auth_(req);
  const d = req.site || {};
  const site = saveSite({ token: req.token, site: {
    title: d.title, industry: INDUSTRIES.indexOf(d.industry) >= 0 ? d.industry : 'other', catchCopy: d.catchCopy,
    description: d.description, themeColor: d.themeColor, headerImageUrl: d.headerImageUrl, address: d.address,
    mapQuery: d.mapQuery, contact: d.contact, notice: d.notice, acceptMode: d.acceptMode, visibility: 'private'
  } });
  const plans = (Array.isArray(req.plans) ? req.plans : []).slice(0, 30);
  let added = 0;
  if (plans.length) {
    withLock_(function () {
      plans.forEach(function (p) {
        const data = planData_(p, site.siteId);
        if (!data.name) return;
        data.planId = id_('P');
        data.createdAt = now_();
        append_('Plans', data);
        added++;
      });
    });
  }
  return { siteId: site.siteId, planCount: added, ownerId: u.userId };
}

/* =========================================================
 * ナレーション（Gemini TTS）＋前置き除去
 * ========================================================= */

/**
 * 読み上げテキストの冒頭メタ指示・前置きを除去する。
 * 例：「以下のテキストを読み上げます」「〜で読み上げてください」「ナレーション：」「はい、承知しました。」など
 */
function cleanNarration_(text) {
  let t = String(text || '').replace(/\r/g, '');
  // Markdown・コードブロック・見出し・強調を除去
  t = t.replace(/```[\s\S]*?```/g, function (m) { return m.replace(/```\w*/g, ''); })
    .replace(/^#+\s*/gm, '').replace(/\*\*|__/g, '').replace(/^\s*[-*・]\s+/gm, '');
  const headPatterns = [
    /^[「『"]?(以下|次|下記)(の|に)?[^\n。]{0,30}(読み上げ|ナレーション|朗読|原稿|テキスト)[^\n。:：]{0,12}[。:：\n]/,
    /^[^\n。]{0,40}(で|の声で|の口調で|のトーンで|ように)?読み上げ(て|てください|ます|ましょう)[^\n。:：]{0,8}[。:：！!\n]/,
    /^[^\n。:：]{0,6}(ナレーション|読み上げ文|原稿|台本|スクリプト)[^\n。:：]{0,6}\n/,
    /^[^\n。]{0,20}(ナレーション|読み上げ文|原稿|本文|台本|スクリプト)(案|例)?\s*[:：]\s*/,
    /^(はい|承知(しました|いたしました)?|かしこまりました|了解(しました)?|わかりました|もちろんです)[、。！!]?\s*/,
    /^(Say|Read|Narrate)[^:\n]*:\s*/i,
    /^(ナレーター|話者|Speaker|ナレーション)\s*[0-9A-Za-z]*\s*[:：]\s*/
  ];
  let changed = true, guard = 0;
  while (changed && guard++ < 10) {
    changed = false;
    t = t.replace(/^\s+/, '');
    headPatterns.forEach(function (re) {
      if (re.test(t)) { t = t.replace(re, ''); changed = true; }
    });
  }
  // 末尾の締めの説明（「以上です」「いかがでしょうか」等）を除去
  t = t.replace(/\n*(以上(が|で)?[^\n]{0,20}(ナレーション|原稿|です)[。！]?|いかがでしょうか[？?]?|ご確認ください[。]?)\s*$/g, '');
  // 演出指示（（BGM）や[間]など）を除去
  t = t.replace(/[（(][^（）()]{0,15}(BGM|SE|間|効果音|音楽|笑)[^（）()]{0,10}[）)]/g, '')
    .replace(/\[[^\]]{0,20}\]/g, '');
  // 全体を囲む鍵かっこ・引用符を外す
  t = t.trim().replace(/^[「『"“](.*)[」』"”]$/s, '$1');
  return t.replace(/\n{3,}/g, '\n\n').trim();
}

/** PCM(16bit mono) → WAV */
function pcmToWav_(pcmBytes, sampleRate) {
  const len = pcmBytes.length;
  const h = [];
  function str(s) { for (let i = 0; i < s.length; i++) h.push(s.charCodeAt(i)); }
  function u32(n) { h.push(n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255); }
  function u16(n) { h.push(n & 255, (n >> 8) & 255); }
  str('RIFF'); u32(36 + len); str('WAVE'); str('fmt '); u32(16); u16(1); u16(1);
  u32(sampleRate); u32(sampleRate * 2); u16(2); u16(16); str('data'); u32(len);
  const header = h.map(function (b) { return b > 127 ? b - 256 : b; });
  return header.concat(pcmBytes);
}

function tts_(text, voice) {
  const model = PROPS.getProperty('TTS_MODEL') || 'gemini-2.5-flash-preview-tts';
  // ※TTSへは「本文のみ」を渡す（指示文を混ぜると読み上げられてしまうため）
  const body = {
    contents: [{ role: 'user', parts: [{ text: text }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice || PROPS.getProperty('TTS_VOICE') || 'Kore' } } }
    }
  };
  const json = callGemini_(model, body, 'tts');
  const part = json.candidates && json.candidates[0] && json.candidates[0].content.parts.filter(function (p) { return p.inlineData || p.inline_data; })[0];
  if (!part) throw new Error('音声データが返されませんでした');
  const inline = part.inlineData || part.inline_data;
  const rateMatch = String(inline.mimeType || inline.mime_type || '').match(/rate=(\d+)/);
  const pcm = Utilities.base64Decode(inline.data);
  return Utilities.newBlob(pcmToWav_(pcm, rateMatch ? Number(rateMatch[1]) : 24000), 'audio/wav', 'narration_' + Date.now() + '.wav');
}

/**
 * サイト紹介ナレーションを生成 → 前置き除去 → TTS → Drive保存
 * req.text があればその文章をそのまま（クリーニングして）読み上げる
 */
function aiNarration(req) {
  const u = auth_(req);
  const g = req.gemini || {};
  const s = ownSite_(req.siteId, u);
  let text = str_(req.text, 3000);
  if (!text) {
    const plans = rows_('Plans').filter(function (p) { return p.siteId === s.siteId && p.status !== 'closed'; }).slice(0, 5)
      .map(function (p) { return p.name + (p.price ? '（' + p.price + '円）' : ''); }).join('、');
    const prompt = [
      'あなたは予約サイトの紹介ナレーション原稿を書くライターです。',
      '以下の情報をもとに、30〜45秒で読める日本語ナレーション本文を書いてください。',
      '【厳守】出力はナレーション本文のみ。「以下のナレーションです」「〜で読み上げてください」「ナレーション：」などの前置き・説明・見出し・話者名・演出指示・かっこ書きは一切書かないこと。',
      'サイト名：' + s.title, 'キャッチコピー：' + s.catchCopy, '紹介：' + String(s.description).slice(0, 800),
      '主なプラン：' + plans, '所在地：' + s.address
    ].join('\n');
    text = generate_([{ text: prompt }], { model: modelFor_(g.mode, 'narration', u), thinking: thinkingLevel_(g.level), temperature: 0.7, purpose: 'narration' });
  }
  text = cleanNarration_(text);
  if (!text) throw new Error('読み上げる文章がありません');
  const blob = tts_(text, req.voice);
  const f = saveBlob_(blob, 'audio', false);
  // 古い音声ファイルはゴミ箱へ
  if (s.narrationFileId) { try { DriveApp.getFileById(s.narrationFileId).setTrashed(true); } catch (e) { } }
  update_('Sites', s._row, { narrationFileId: f.getId(), narrationText: text, updatedAt: now_() });
  return { text: text, fileId: f.getId(), audioBase64: Utilities.base64Encode(blob.getBytes()), mimeType: 'audio/wav' };
}

/** 予約サイト閲覧者向けにナレーション音声を返す（公開範囲チェックあり） */
function getAudio(req) {
  const user = session_(req, false);
  const s = findSite_(req.siteId);
  if (!s || !canView_(s, user)) throw new Error('閲覧権限がありません');
  if (!s.narrationFileId) throw new Error('ナレーションはまだありません');
  const f = DriveApp.getFileById(s.narrationFileId);
  return { audioBase64: Utilities.base64Encode(f.getBlob().getBytes()), mimeType: 'audio/wav', text: s.narrationText };
}

/* =========================================================
 * 管理者設定（APIキーの3段階登録など）
 * ========================================================= */
function requireAdmin_(req) {
  const u = auth_(req);
  if (!isAdmin_(u)) throw new Error('管理者のみ利用できます');
  return u;
}

function mask_(k) { return k ? k.slice(0, 4) + '••••' + k.slice(-4) : ''; }

function getAdminSettings(req) {
  requireAdmin_(req);
  const out = { keys: {}, models: {} };
  [1, 2, 3].forEach(function (i) { out.keys['GEMINI_API_KEY_' + i] = mask_(PROPS.getProperty('GEMINI_API_KEY_' + i)); });
  ['GEMINI_MODEL', 'MODEL_HELIUM', 'MODEL_NEON', 'MODEL_CARBON', 'TTS_MODEL', 'TTS_VOICE'].forEach(function (k) {
    out.models[k] = PROPS.getProperty(k) || '';
  });
  out.carbonUnlockedForAll = bool_(PROPS.getProperty('CARBON_UNLOCKED_FOR_ALL'));
  const log = rows_('ApiLog');
  out.recentLog = log.slice(-15).reverse().map(function (r) { return { time: r.time, keySlot: r.keySlot, model: r.model, purpose: r.purpose, status: r.status }; });
  return out;
}

function saveAdminSettings(req) {
  requireAdmin_(req);
  const d = req.settings || {};
  [1, 2, 3].forEach(function (i) {
    const k = 'GEMINI_API_KEY_' + i;
    if (d[k] === '__DELETE__') PROPS.deleteProperty(k);
    else if (d[k]) PROPS.setProperty(k, String(d[k]).trim());
  });
  ['GEMINI_MODEL', 'MODEL_HELIUM', 'MODEL_NEON', 'MODEL_CARBON', 'TTS_MODEL', 'TTS_VOICE'].forEach(function (k) {
    if (d[k] !== undefined) {
      if (String(d[k]).trim()) PROPS.setProperty(k, String(d[k]).trim());
      else PROPS.deleteProperty(k);
    }
  });
  if (d.carbonUnlockedForAll !== undefined) PROPS.setProperty('CARBON_UNLOCKED_FOR_ALL', String(!!d.carbonUnlockedForAll));
  return { message: '保存しました' };
}

/* =========================================================
 * テスト用（エディタから実行）
 * ========================================================= */
function testCleanNarration() {
  [
    '以下のテキストを読み上げます。\nようこそ、森のキャンプ場へ。',
    '明るい声で読み上げてください：ようこそ、森のキャンプ場へ。',
    'はい、承知しました。ナレーション：「ようこそ、森のキャンプ場へ。」',
    '**ナレーション原稿**\n（BGM）ようこそ、森のキャンプ場へ。\n以上がナレーションです。'
  ].forEach(function (s) { Logger.log(JSON.stringify(cleanNarration_(s))); });
}
