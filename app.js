/* =========================================================
 * マイ予約サイト app.js
 * 認証 / 予約サイトカスタマイズ / 写真AI登録 / 途切れない音声入力 /
 * Geminiモード・思考レベル / 公開範囲管理 / LINE共有 / 使い方ガイド
 * ========================================================= */
(() => {
  'use strict';

  const CFG = window.APP_CONFIG || {};
  const LS = { token: 'myy_token', user: 'myy_user', gmode: 'myy_gmode', glevel: 'myy_glevel', guided: 'myy_guided', returnSite: 'myy_return_site' };

  const state = {
    token: localStorage.getItem(LS.token) || '',
    user: JSON.parse(localStorage.getItem(LS.user) || 'null'),
    sites: [],
    site: null,      // 編集中のサイト
    plans: [],
    allow: [],
    resList: [],
    resFilter: 'all',
    publicData: null,
    imageLib: null,   // 写真ライブラリのキャッシュ
    editingPlanId: '',
    editorCalDate: '', editorCalMonth: '', editorPlanMode: 'list',
    pub: { mode: 'calendar', month: '', date: '' }
  };

  /* ---------- 業種テンプレート ---------- */
  const TEMPLATES = {
    salon: { label: '💇 美容室・サロン', planLabel: 'メニュー名', hint: 'カット・カラー・施術メニューごとに所要時間と料金を設定しましょう。', color: '#d9779b',
      fields: [{ key: 'staff', label: '担当スタッフ' }, { key: 'target', label: '対象（男女・年齢など）' }] },
    school: { label: '📚 スクール・教室', planLabel: 'レッスン名', hint: '開講日時と定員を設定すると、空き状況が自動で表示されます。', color: '#4a7fd4',
      fields: [{ key: 'teacher', label: '講師' }, { key: 'level', label: '対象レベル' }, { key: 'belongings', label: '持ち物' }] },
    clinic: { label: '🏥 病院・クリニック', planLabel: '診療枠・検査名', hint: '診療科・担当医ごとに枠を作成。緊急時の連絡先は必ず紹介文に記載してください。', color: '#2aa0b5',
      fields: [{ key: 'dept', label: '診療科' }, { key: 'doctor', label: '担当医' }, { key: 'needs', label: '持参物（保険証など）' }] },
    hotel: { label: '🏨 宿泊施設', planLabel: '宿泊プラン名', hint: 'チェックイン日を日付に、1室あたりの定員・料金を設定します。', color: '#9a6b3f',
      fields: [{ key: 'room', label: '部屋タイプ' }, { key: 'meal', label: '食事' }, { key: 'checkin', label: 'チェックイン/アウト' }] },
    outdoor: { label: '🏕️ アウトドア（BBQ・キャンプ場）', planLabel: 'サイト・プラン名', hint: '区画やBBQ枠ごとに作成。雨天時の対応も説明に入れておくと安心です。', color: '#22a06b',
      fields: [{ key: 'area', label: '区画・場所' }, { key: 'rental', label: 'レンタル品' }, { key: 'rain', label: '雨天時' }] },
    restaurant: { label: '🍽️ レストラン・飲食店', planLabel: 'コース・席名', hint: 'ランチ・ディナーなどの席を「時間枠予約」（例：30分ごと・1枠あたりの組数）で作ると便利です。コース予約は日時指定でもOK。', color: '#c0392b', defaultType: 'slot',
      fields: [{ key: 'seat', label: '席の種類（テーブル・個室・カウンター）' }, { key: 'course', label: 'コース・料理内容' }, { key: 'allergy', label: 'アレルギー・食事制限の対応' }] },
    izakaya: { label: '🏮 居酒屋', planLabel: 'コース・プラン名', hint: '飲み放題付きコースや席を時間枠で。「2時間制」は最短・最長の枠数で設定できます。', color: '#d35400', defaultType: 'slot',
      fields: [{ key: 'drink', label: '飲み放題の内容' }, { key: 'timeLimit', label: '制限時間（例：2時間制）' }, { key: 'seat', label: '席の種類（座敷・個室など）' }] },
    party: { label: '🎉 パーティー・イベント', planLabel: 'パーティー・イベント名', hint: '開催日時・定員・会費を設定。「開始の○日前で締切」を使うと準備が楽になります。', color: '#8e44ad', defaultType: 'fixed',
      fields: [{ key: 'venue', label: '会場' }, { key: 'fee', label: '会費・支払い方法' }, { key: 'dress', label: '服装・ドレスコード' }] },
    seminar: { label: '🎤 セミナー・講演会', planLabel: 'セミナー名', hint: '開催日時・定員・参加費を設定。オンライン開催のURLは予約確定後にメールで案内しましょう。', color: '#2c7be5', defaultType: 'fixed',
      fields: [{ key: 'speaker', label: '講師・登壇者' }, { key: 'format', label: '開催形式（会場／オンライン）' }, { key: 'target', label: '対象者' }, { key: 'belongings', label: '持ち物・資料' }] },
    other: { label: '📅 その他（自由設定）', planLabel: '予約枠名', hint: '項目は自由に設定できます。', color: '#22a06b', fields: [] }
  };
  const VIS_LABEL = { private: '🔒 非公開', public: '🌍 URL公開', members: '👥 会員公開', selected: '👨‍👩‍👧 指定会員' };
  const STATUS_LABEL = { pending: '承認待ち', confirmed: '確定', cancelled: 'キャンセル', rejected: 'お断り', done: '利用済み' };

  /* =========================================================
   * ユーティリティ
   * ========================================================= */
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const yen = (n) => (Number(n) > 0 ? Number(n).toLocaleString('ja-JP') + '円' : '無料・要相談');
  const wd = ['日', '月', '火', '水', '木', '金', '土'];
  const fmtDate = (d) => { if (!d) return '日付自由'; const x = new Date(d + 'T00:00:00'); return `${x.getMonth() + 1}/${x.getDate()}(${wd[x.getDay()]})`; };
  const fmtTime = (p) => (p.startTime ? p.startTime + (p.endTime ? '〜' + p.endTime : '') : '');

  let toastTimer;
  function toast(msg, type = '') {
    const t = $('#toast');
    t.textContent = msg; t.className = 'toast ' + type;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), type === 'error' ? 5000 : 2800);
  }
  function loading(on, text = '読み込み中…') {
    $('#loadingText').textContent = text;
    $('#loading').classList.toggle('hidden', !on);
  }

  async function api(action, data = {}, { silent = false, loadingText } = {}) {
    if (!CFG.GAS_URL || CFG.GAS_URL.includes('XXXX')) throw new Error('config.js の GAS_URL を設定してください');
    if (!silent) loading(true, loadingText);
    try {
      const res = await fetch(CFG.GAS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action, token: state.token, ...data })
      });
      const j = await res.json();
      if (!j.ok) {
        if (/ログインが必要|利用できません/.test(j.error) && state.token) { clearSession(); }
        throw new Error(j.error);
      }
      return j.data;
    } finally {
      if (!silent) loading(false);
    }
  }

  function clearSession() {
    state.token = ''; state.user = null;
    localStorage.removeItem(LS.token); localStorage.removeItem(LS.user);
  }
  function saveSession(token, user) {
    if (token) { state.token = token; localStorage.setItem(LS.token, token); }
    if (user) { state.user = user; localStorage.setItem(LS.user, JSON.stringify(user)); }
  }

  function geminiPrefs() {
    return { mode: localStorage.getItem(LS.gmode) || CFG.DEFAULT_GEMINI_MODE || 'helium', level: localStorage.getItem(LS.glevel) || CFG.DEFAULT_THINKING_LEVEL || 'low' };
  }

  /** 画像を縮小してbase64(JPEG)にする */
  function resizeImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) return reject(new Error('画像ファイルを選んでください'));
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const max = CFG.IMAGE_MAX_SIZE || 1600;
        let { width: w, height: h } = img;
        if (w > max || h > max) { const r = Math.min(max / w, max / h); w = Math.round(w * r); h = Math.round(h * r); }
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve({ base64: c.toDataURL('image/jpeg', CFG.IMAGE_QUALITY || 0.85).split(',')[1], mimeType: 'image/jpeg', dataUrl: c.toDataURL('image/jpeg', 0.6) });
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('画像を読み込めませんでした')); };
      img.src = url;
    });
  }

  function siteUrl(siteId) {
    const base = CFG.SITE_BASE_URL || (location.origin + location.pathname);
    return base.replace(/\?.*$/, '') + '?site=' + encodeURIComponent(siteId);
  }

  let modalOnClose = null; // モーダルを閉じたときに1回だけ呼ぶ
  function openModal(html) {
    modalOnClose = null;
    $('#modal').classList.remove('wide');
    $('#modalBody').innerHTML = html;
    $('#modal').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    if (typeof voice !== 'undefined' && voice.active && $('#modalBody').contains(voice.target)) voice.stop();
    $('#modal').classList.add('hidden');
    document.body.style.overflow = '';
    const cb = modalOnClose; modalOnClose = null;
    if (cb) cb();
  }

  /** YouTube / Drive / MP4 URL → 埋め込みHTML */
  function videoEmbed(url) {
    if (!url) return '';
    let m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
    if (m) return `<div class="video-box"><iframe src="https://www.youtube.com/embed/${m[1]}?rel=0" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
    m = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)([\w-]+)/);
    if (m) return `<div class="video-box"><iframe src="https://drive.google.com/file/d/${m[1]}/preview" allow="autoplay" allowfullscreen loading="lazy"></iframe></div>`;
    if (/^https:\/\/.+\.(mp4|webm|mov)(\?.*)?$/i.test(url)) return `<div class="video-box"><video src="${esc(url)}" controls playsinline preload="metadata"></video></div>`;
    return `<p><a href="${esc(url)}" target="_blank" rel="noopener">🎬 空撮映像を見る</a></p>`;
  }
  function mapEmbed(q) {
    if (!q) return '';
    return `<iframe src="https://www.google.com/maps?q=${encodeURIComponent(q)}&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
  }

  /* =========================================================
   * 途切れない音声入力（continuous＋自動再接続＋一時停止）
   * ========================================================= */
  class VoiceInput {
    constructor() {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      this.supported = !!SR;
      this.SR = SR;
      this.active = false;
      this.paused = false;
      this.target = null;
      this.btn = null;
      this.restartTimer = null;
    }
    start(target, btn) {
      if (!this.supported) { toast('このブラウザは音声入力に対応していません（Chrome / Safari推奨）', 'error'); return; }
      if (this.active) this.stop();
      this.target = target; this.btn = btn;
      this.active = true; this.paused = false;
      this.baseText = target.value;
      btn?.classList.add('recording');
      if (btn) btn.textContent = '⏺ 録音中';
      $('#voiceBar').classList.remove('hidden', 'paused');
      $('#voiceStatus').textContent = '聞き取り中…';
      $('#voicePause').textContent = '⏸ 一時停止';
      this._spawn();
    }
    _spawn() {
      const rec = new this.SR();
      rec.lang = 'ja-JP';
      rec.continuous = true;        // 沈黙があっても止めない
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) {
            const t = r[0].transcript.trim();
            if (t) {
              const v = this.target.value;
              this.target.value = v + (v && !/[\s。、\n]$/.test(v) ? '、' : '') + t;
              this.target.dispatchEvent(new Event('input', { bubbles: true }));
            }
          } else interim += r[0].transcript;
        }
        $('#voiceInterim').textContent = interim;
      };
      rec.onerror = (e) => {
        // no-speech / aborted / network はそのまま再接続で継続
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          toast('マイクの使用が許可されていません', 'error');
          this.stop();
        }
      };
      rec.onend = () => {
        // ブラウザが勝手に終了しても、録音中かつ一時停止でなければ自動再接続
        if (this.active && !this.paused) {
          clearTimeout(this.restartTimer);
          this.restartTimer = setTimeout(() => { if (this.active && !this.paused) this._spawn(); }, 250);
        }
      };
      this.rec = rec;
      try { rec.start(); } catch (err) { /* 既に開始済み */ }
    }
    pause() {
      if (!this.active) return;
      this.paused = !this.paused;
      if (this.paused) { try { this.rec?.stop(); } catch (e) { } $('#voiceStatus').textContent = '一時停止中'; $('#voicePause').textContent = '▶ 再開'; $('#voiceBar').classList.add('paused'); }
      else { $('#voiceStatus').textContent = '聞き取り中…'; $('#voicePause').textContent = '⏸ 一時停止'; $('#voiceBar').classList.remove('paused'); this._spawn(); }
    }
    stop() {
      this.active = false; this.paused = false;
      clearTimeout(this.restartTimer);
      try { this.rec?.abort(); } catch (e) { }
      this.rec = null;
      if (this.btn) { this.btn.classList.remove('recording'); this.btn.textContent = '🎙️ 音声入力'; }
      $('#voiceBar').classList.add('hidden');
      $('#voiceInterim').textContent = '';
    }
  }
  const voice = new VoiceInput();

  /* =========================================================
   * 画面切り替え
   * ========================================================= */
  function showView(name) {
    if (voice.active) voice.stop();
    $$('.view').forEach((v) => v.classList.add('hidden'));
    $('#view-' + name)?.classList.remove('hidden');
    $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    const loggedIn = !!state.token && state.user && !state.user.mustChange;
    $('#topnav').classList.toggle('hidden', !loggedIn || name === 'auth');
    if (name !== 'public') applyBrand(loggedIn ? state.user?.brand : null);
    window.scrollTo(0, 0);
    const loader = { dashboard: loadDashboard, reservations: loadReservationsView, shared: loadShared, myres: loadMyRes, settings: loadSettings }[name];
    if (loader) loader().catch((e) => toast(e.message, 'error'));
  }

  function showAuth(pane = 'loginForm') {
    showView('auth');
    $$('.auth-pane').forEach((p) => p.classList.toggle('hidden', p.id !== pane));
  }

  /* =========================================================
   * 認証
   * ========================================================= */
  function bindAuth() {
    // ログイン画面内のリンクだけに限定（編集画面のタブ枠 data-pane を巻き込まないように）
    $$('#view-auth a[data-pane]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); showAuth(a.dataset.pane); }));

    $('#agreeCheck').addEventListener('change', (e) => { $('#registerBtn').disabled = !e.target.checked; });

    $('#loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        const r = await api('login', { email: f.email.value, password: f.password.value }, { loadingText: 'ログイン中…' });
        saveSession(r.token, r.user);
        f.reset();
        if (r.user.mustChange) { showAuth('forceChangeForm'); toast('本パスワードを設定してください'); return; }
        afterLogin();
      } catch (err) { toast(err.message, 'error'); }
    });

    $('#registerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      if (!f.agree.checked) { toast('注意事項・免責事項への同意が必要です', 'error'); return; }
      try {
        const r = await api('register', { email: f.email.value, nickname: f.nickname.value, agree: true }, { loadingText: '登録中…' });
        const email = f.email.value;
        f.reset(); $('#registerBtn').disabled = true;
        showAuth('loginForm');
        $('#loginForm').email.value = email;
        toast(r.message, 'ok');
        if (r.tempPassword) openModal(`<h2>仮パスワード（テスト表示）</h2><p>メールが届かない場合の確認用です。</p><p style="font-size:1.4rem;font-weight:900">${esc(r.tempPassword)}</p><button class="btn primary block" data-close-modal>OK</button>`);
      } catch (err) { toast(err.message, 'error'); }
    });

    $('#forgotForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const email = e.target.email.value;
        const r = await api('forgotPassword', { email }, { loadingText: '送信中…' });
        showAuth('loginForm'); $('#loginForm').email.value = email;
        toast(r.message, 'ok');
        if (r.tempPassword) openModal(`<h2>仮パスワード（テスト表示）</h2><p style="font-size:1.4rem;font-weight:900">${esc(r.tempPassword)}</p><button class="btn primary block" data-close-modal>OK</button>`);
      } catch (err) { toast(err.message, 'error'); }
    });

    $('#forceChangeForm').addEventListener('submit', (e) => changePw(e, true));
    $('#changePwForm').addEventListener('submit', (e) => changePw(e, false));

    // 全パスワード欄の表示/非表示トグル
    document.addEventListener('click', (e) => {
      const b = e.target.closest('.pw-toggle');
      if (!b) return;
      const input = b.parentElement.querySelector('input');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      b.classList.toggle('on', show);
      b.textContent = show ? '🙈' : '👁';
      b.setAttribute('aria-label', show ? 'パスワードを隠す' : 'パスワードを表示');
    });
  }

  async function changePw(e, forced) {
    e.preventDefault();
    const f = e.target;
    if (f.newPassword.value !== f.newPassword2.value) { toast('新しいパスワード（確認）が一致しません', 'error'); return; }
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(f.newPassword.value)) { toast('英字と数字を含む8文字以上にしてください', 'error'); return; }
    try {
      const r = await api('changePassword', { oldPassword: f.oldPassword.value, newPassword: f.newPassword.value }, { loadingText: '変更中…' });
      saveSession(null, r.user);
      f.reset();
      toast(r.message, 'ok');
      if (forced) afterLogin();
    } catch (err) { toast(err.message, 'error'); }
  }

  function afterLogin() {
    const ret = sessionStorage.getItem(LS.returnSite);
    if (ret) { sessionStorage.removeItem(LS.returnSite); history.replaceState(null, '', '?site=' + ret); showPublic(ret); return; }
    showView('dashboard');
    if (!localStorage.getItem(LS.guided)) { showGuide(); localStorage.setItem(LS.guided, '1'); }
  }

  /* =========================================================
   * マイサイト一覧
   * ========================================================= */
  async function loadDashboard() {
    $('#helloText').textContent = state.user ? `${state.user.nickname} さん、こんにちは` : '';
    const list = await api('listMySites');
    state.sites = list;
    const box = $('#siteList');
    if (!list.length) {
      box.innerHTML = `<div class="empty"><div class="big">🌱</div><p>まだ予約サイトがありません。<br>まずは1つ開設してみましょう。</p><div class="row-gap center"><button class="btn ai" id="emptyPhoto">📸 写真からAIで作成</button><button class="btn primary" id="emptyNew">＋ 予約サイトを開設</button></div></div>`;
      $('#emptyNew').onclick = () => newSite();
      $('#emptyPhoto').onclick = () => openPhotoBuild();
      return;
    }
    box.innerHTML = list.map((s) => `
      <div class="site-card">
        <div class="cover" style="--c:${esc(s.themeColor)};${s.headerImageUrl ? `background-image:url('${esc(s.headerImageUrl)}')` : ''}">
          <span class="vis">${VIS_LABEL[s.visibility] || ''}</span>
        </div>
        <div class="body">
          <h3>${esc(s.title)}</h3>
          <p class="muted small">${esc((TEMPLATES[s.industry] || TEMPLATES.other).label)}</p>
          <div class="stats"><span>予約枠 ${s.planCount}</span><span>予約 ${s.reservationCount}</span>${s.pendingCount ? `<span><b>承認待ち ${s.pendingCount}</b></span>` : ''}</div>
        </div>
        <div class="actions">
          <button class="btn primary small" data-edit="${s.siteId}">編集</button>
          <button class="btn ghost small" data-open="${s.siteId}">表示</button>
          <button class="btn ghost small" data-res="${s.siteId}">予約</button>
          <button class="btn line small" data-line="${s.siteId}">LINE</button>
        </div>
      </div>`).join('');
    box.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.edit) openEditor(b.dataset.edit);
      if (b.dataset.open) { history.pushState(null, '', '?site=' + b.dataset.open); showPublic(b.dataset.open); }
      if (b.dataset.res) { state.resSiteId = b.dataset.res; showView('reservations'); }
      if (b.dataset.line) {
        const s = state.sites.find((x) => x.siteId === b.dataset.line);
        shareLine(s);
      }
    };
  }

  /* =========================================================
   * サイト編集
   * ========================================================= */
  function fillIndustrySelect() {
    $('#siteIndustry').innerHTML = Object.entries(TEMPLATES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('');
  }

  function newSite() {
    openModal(`<h2>業種を選んでください</h2><p class="muted">あとから変更できます。</p>
      <button class="btn ai block" data-photo-build>📸 写真からAIでまるごと作成する</button>
      <p class="muted small center">または業種を選んで手入力で作成</p>
      <div class="vis-options">${Object.entries(TEMPLATES).map(([k, t]) => `<button class="vis-option btn ghost" style="justify-content:flex-start" data-ind="${k}">${t.label}</button>`).join('')}</div>`);
    $('#modalBody').onclick = (e) => {
      if (e.target.closest('[data-photo-build]')) { openPhotoBuild(); return; }
      const b = e.target.closest('[data-ind]'); if (!b) return;
      closeModal();
      const t = TEMPLATES[b.dataset.ind];
      state.site = { siteId: '', industry: b.dataset.ind, title: '', themeColor: t.color, visibility: 'private', acceptMode: 'instant' };
      state.plans = []; state.allow = [];
      renderEditor();
    };
  }

  async function openEditor(siteId) {
    try {
      const d = await api('getSite', { siteId });
      state.site = d.site; state.plans = d.plans; state.allow = []; state.mailDefaults = d.mailDefaults || state.mailDefaults;
      state.mailContact = d.mailContact || ''; state.mailNoreply = d.mailNoreply || ''; state.mailReplyTo = d.mailReplyTo || '';
      renderEditor();
      if (d.site.visibility === 'selected') loadAllow();
    } catch (e) { toast(e.message, 'error'); }
  }

  function renderEditor() {
    const s = state.site;
    showView('editor');
    switchTab('basic');
    $('#editorTitle').textContent = s.siteId ? '予約サイトの編集' : '新しい予約サイト';
    $('#siteIndustry').value = s.industry || 'other';
    $('#siteTitle').value = s.title || '';
    $('#siteCatch').value = s.catchCopy || '';
    $('#siteDesc').value = s.description || '';
    $('#siteColor').value = s.themeColor || '#22a06b';
    $('#siteAccept').value = s.acceptMode || 'instant';
    $('#siteHeaderUrl').value = s.headerImageUrl || '';
    $('#siteHeaderMUrl').value = s.headerImageMobile || '';
    $$('#focusRow input').forEach((r) => (r.checked = r.value === (s.headerFocus || 'center')));
    $$('#focusRowM input').forEach((r) => (r.checked = r.value === (s.headerFocusMobile || 'center')));
    $$('#heroLayoutRow input').forEach((r) => (r.checked = r.value === (s.heroLayout || 'overlay')));
    drawHeroPreviews();
    $('#siteCalMode').value = s.calendarMode || 'week';
    $('#siteBrandName').value = s.brandName || '';
    $('#siteBrandMark').value = s.brandMark || '';
    $('#siteBrandLogo').value = s.brandLogo || '';
    drawLogoPrev($('#siteBrandLogoPrev'), s.brandLogo, s.brandMark || state.user?.brand?.mark || '予');
    $('#siteShowOperator').checked = s.showOperator !== 'off';
    state.site.gallery = Array.isArray(s.gallery) ? s.gallery : [];
    state.editorCalDate = ''; state.editorCalMonth = ''; setEditorPlanMode('list');
    renderGalleryEditor();
    initMailEditor();
    $('#siteContact').value = s.contact || '';
    $('#siteNotice').value = s.notice || '';
    $('#siteAddress').value = s.address || '';
    $('#siteMapQuery').value = s.mapQuery || '';
    $('#siteEarth').value = s.earthVideoUrl || '';
    $('#narrationText').value = s.narrationText || '';
    $('#narrationAudio').classList.add('hidden');
    $$('#visOptions input').forEach((r) => (r.checked = r.value === (s.visibility || 'private')));
    $('#dangerZone').classList.toggle('hidden', !s.siteId);
    updateIndustryUI();
    resetPlanForm();
    renderPlans();
    renderMediaPreview();
    updateVisibilityUI();
    renderAllow();
  }

  function setThumb(img, url) { if (url) { img.src = url; img.classList.remove('hidden'); } else img.classList.add('hidden'); }

  function switchTab(tab) {
    $$('#editorTabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    $$('#view-editor .tab-pane').forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== tab));
  }

  function updateIndustryUI() {
    const t = TEMPLATES[$('#siteIndustry').value] || TEMPLATES.other;
    $('#industryHint').textContent = t.hint;
    $$('[data-plan-label]').forEach((el) => (el.textContent = t.planLabel));
    $('#extraFields').innerHTML = t.fields.map((f) => `<label>${esc(f.label)}<input name="extra_${f.key}" maxlength="200"></label>`).join('');
    // まだ何も入力していない新規の予約枠なら、業種に合った予約のしかたを選んでおく
    if (!state.editingPlanId && !$('#planForm').name.value) {
      const ind = $('#siteIndustry').value;
      applyBookingType(ind === 'hotel' ? 'stay' : (t.defaultType || 'fixed'));
    }
  }

  function collectSite() {
    return {
      siteId: state.site?.siteId || '',
      industry: $('#siteIndustry').value,
      title: $('#siteTitle').value.trim(),
      catchCopy: $('#siteCatch').value.trim(),
      description: $('#siteDesc').value.trim(),
      themeColor: $('#siteColor').value,
      acceptMode: $('#siteAccept').value,
      headerImageUrl: $('#siteHeaderUrl').value,
      contact: $('#siteContact').value.trim(),
      notice: $('#siteNotice').value.trim(),
      address: $('#siteAddress').value.trim(),
      mapQuery: $('#siteMapQuery').value.trim(),
      earthVideoUrl: $('#siteEarth').value.trim(),
      headerFocus: ($$('#focusRow input').find((r) => r.checked) || {}).value || 'center',
      headerImageMobile: $('#siteHeaderMUrl').value,
      headerFocusMobile: ($$('#focusRowM input').find((r) => r.checked) || {}).value || 'center',
      heroLayout: ($$('#heroLayoutRow input').find((r) => r.checked) || {}).value || 'overlay',
      gallery: state.site?.gallery || [],
      calendarMode: $('#siteCalMode').value,
      brandName: $('#siteBrandName').value.trim(), brandMark: $('#siteBrandMark').value.trim(), brandLogo: $('#siteBrandLogo').value,
      showOperator: $('#siteShowOperator').checked ? 'on' : 'off',
      visibility: ($$('#visOptions input').find((r) => r.checked) || {}).value || 'private'
    };
  }

  async function saveSite({ quiet = false } = {}) {
    const data = collectSite();
    if (!data.title) { switchTab('basic'); toast('サイト名を入力してください', 'error'); $('#siteTitle').focus(); return null; }
    const isNew = !data.siteId;
    const saved = await api('saveSite', { site: data }, { loadingText: '保存中…' });
    state.site = { ...state.site, ...saved };
    if (isNew) {
      $('#dangerZone').classList.remove('hidden');
      $('#editorTitle').textContent = '予約サイトの編集';
      if (data.visibility !== 'private') toast('新規サイトは「非公開」で作成しました。公開範囲を確認して再度保存してください。');
      else if (!quiet) toast('予約サイトを開設しました！ 次は予約枠を作りましょう', 'ok');
      $$('#visOptions input').forEach((r) => (r.checked = r.value === 'private'));
    } else if (!quiet) toast('保存しました', 'ok');
    updateVisibilityUI();
    return saved;
  }

  async function ensureSaved() {
    if (state.site?.siteId) return true;
    const r = await saveSite({ quiet: true }).catch((e) => { toast(e.message, 'error'); return null; });
    return !!r;
  }

  function bindEditor() {
    fillIndustrySelect();
    $('#newSiteBtn').onclick = newSite;
    $('#photoBuildBtn').onclick = () => openPhotoBuild();
    $$('#editorTabs .tab').forEach((t) => (t.onclick = () => switchTab(t.dataset.tab)));
    $('#siteIndustry').onchange = updateIndustryUI;
    $('#saveSiteBtn').onclick = () => saveSite().catch((e) => toast(e.message, 'error'));
    $('#previewBtn').onclick = async () => {
      if (!(await ensureSaved())) return;
      history.pushState(null, '', '?site=' + state.site.siteId);
      showPublic(state.site.siteId);
    };
    $('#deleteSiteBtn').onclick = async () => {
      if (!confirm(`「${state.site.title}」を削除します。予約枠・予約データ・公開メンバー設定もすべて削除され、元に戻せません。よろしいですか？`)) return;
      try { await api('deleteSite', { siteId: state.site.siteId }); toast('削除しました', 'ok'); showView('dashboard'); } catch (e) { toast(e.message, 'error'); }
    };

    // トップ画像
    $('#siteHeaderPick').onclick = async () => {
      const r = await pickImage({ title: '🖥️ PC用のトップ画像を選ぶ', current: $('#siteHeaderUrl').value });
      if (r === null) return;
      await applySiteImage({ target: 'header', device: 'pc', url: r ? r.url : '' }, r ? r.dataUrl : '');
    };
    $('#siteHeaderClear').onclick = () => applySiteImage({ target: 'header', device: 'pc', url: '' }, '');
    $('#siteHeaderMPick').onclick = async () => {
      const r = await pickImage({ title: '📱 スマホ用のトップ画像を選ぶ', current: $('#siteHeaderMUrl').value });
      if (r === null) return;
      await applySiteImage({ target: 'header', device: 'mobile', url: r ? r.url : '' }, r ? r.dataUrl : '');
    };
    $('#siteHeaderMClear').onclick = () => applySiteImage({ target: 'header', device: 'mobile', url: '' }, '');
    $('#focusRow').addEventListener('change', (e) => applySiteImage({ target: 'header', device: 'pc', focus: e.target.value }));
    $('#focusRowM').addEventListener('change', (e) => applySiteImage({ target: 'header', device: 'mobile', focus: e.target.value }));
    $('#heroLayoutRow').addEventListener('change', (e) => applySiteImage({ target: 'header', layout: e.target.value }));
    $('#heroDevicePreview').onclick = () => {
      if (!state.site?.siteId) { toast('「💾 保存」でサイトを作成すると確認できます'); return; }
      openDevicePreview(state.site.siteId);
    };
    $('#siteAccept').addEventListener('change', () => refreshPlanUI());
    $('#siteCalMode').onchange = () => { if (state.site?.siteId) toast('「💾 保存」を押すと公開ページに反映されます'); };
    $('#siteBrandLogoBtn').onclick = async () => {
      const r = await pickImage({ title: 'このサイトのロゴ画像', current: $('#siteBrandLogo').value });
      if (r === null) return;
      $('#siteBrandLogo').value = r ? r.url : '';
      drawLogoPrev($('#siteBrandLogoPrev'), r ? (r.dataUrl || r.url) : '', $('#siteBrandMark').value || '予');
      toast('「💾 保存」で確定します');
    };
    $('#siteBrandLogoClear').onclick = () => { $('#siteBrandLogo').value = ''; drawLogoPrev($('#siteBrandLogoPrev'), '', $('#siteBrandMark').value || '予'); };
    $('#siteBrandMark').oninput = () => { if (!$('#siteBrandLogo').value) drawLogoPrev($('#siteBrandLogoPrev'), '', $('#siteBrandMark').value || '予'); };

    // AI作文
    $$('[data-ai-write]').forEach((b) => (b.onclick = async () => {
      const kind = b.dataset.aiWrite;
      const t = TEMPLATES[$('#siteIndustry').value] || TEMPLATES.other;
      const context = `業種:${t.label} サイト名:${$('#siteTitle').value} 住所:${$('#siteAddress').value}`;
      const text = kind === 'catch' ? $('#siteDesc').value : $('#siteDesc').value;
      if (kind === 'description' && !text.trim()) { toast('紹介文にメモを書くか音声入力してから押してください', 'error'); return; }
      try {
        const r = await api('aiWrite', { kind, text, context, gemini: geminiPrefs() }, { loadingText: 'AIが作成中…' });
        if (kind === 'catch') $('#siteCatch').value = r.text.split('\n')[0];
        else $('#siteDesc').value = r.text;
        toast('AIで作成しました。内容を確認してください', 'ok');
      } catch (err) { toast(err.message, 'error'); }
    }));

    // 音声入力ボタン
    document.addEventListener('click', (e) => {
      const b = e.target.closest('.mic-btn'); if (!b) return;
      const target = document.getElementById(b.dataset.target);
      if (voice.active && voice.target === target) voice.stop();
      else voice.start(target, b);
    });
    $('#voicePause').onclick = () => voice.pause();
    $('#voiceStop').onclick = () => voice.stop();

    bindPlans();
    bindMailEditor();
    bindMedia();
    bindVisibility();
  }

  /* =========================================================
   * 写真 → Geminiで予約サイトを丸ごと作成（v1.1.0）
   * ========================================================= */
  const PB_MAX = 4;
  const pb = { images: [], industry: '', memo: '', draft: null };

  function openPhotoBuild(reset = true) {
    if (reset) { pb.images = []; pb.industry = ''; pb.memo = ''; pb.draft = null; }
    openModal(`<h2>📸 写真から予約サイトを作成</h2>
      <p class="muted small">お店・施設の外観や内観、看板、チラシ、メニュー表、料金表、時間割などを最大${PB_MAX}枚選んでください。Geminiがサイト名・紹介文・テーマ色・トップ画像・予約枠までまとめて下書きします。</p>
      <div class="pb-thumbs" id="pbThumbs"></div>
      <div class="row-gap">
        <label class="btn primary file-btn">📷 撮影<input type="file" accept="image/*" capture="environment" id="pbCamera" hidden></label>
        <label class="btn ghost file-btn">🖼️ 写真を選ぶ（複数可）<input type="file" accept="image/*" multiple id="pbFiles" hidden></label>
      </div>
      <label class="mt">業種
        <select id="pbIndustry"><option value="">🤖 写真から自動で判断</option>${Object.entries(TEMPLATES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('')}</select>
      </label>
      <label>補足メモ（任意）
        <div class="voice-field"><textarea id="pbMemo" rows="3" maxlength="1500" placeholder="例：予約は1時間単位、定員4名、駐車場あり、土日のみ営業 など"></textarea>
        <div class="field-tools"><button type="button" class="btn ghost small mic-btn" data-target="pbMemo">🎙️ 音声入力</button></div></div>
      </label>
      <p class="muted small">※AIは読み間違えることがあります。作成前に確認画面で内容をチェックできます。サイトは必ず🔒非公開で作成されます。</p>
      <button class="btn ai block" id="pbRun" disabled>✨ AIで予約サイトを作成</button>`);
    $('#pbIndustry').value = pb.industry;
    $('#pbMemo').value = pb.memo;
    $('#pbIndustry').onchange = (e) => (pb.industry = e.target.value);
    $('#pbMemo').oninput = (e) => (pb.memo = e.target.value);
    const onFiles = async (e) => {
      const files = [...e.target.files]; e.target.value = '';
      const room = PB_MAX - pb.images.length;
      if (files.length > room) toast(`写真は${PB_MAX}枚までです（${room}枚だけ追加します）`, 'error');
      for (const f of files.slice(0, Math.max(0, room))) {
        try { pb.images.push(await resizeImage(f)); } catch (err) { toast(err.message, 'error'); }
      }
      renderPbThumbs();
    };
    $('#pbCamera').onchange = onFiles;
    $('#pbFiles').onchange = onFiles;
    $('#pbRun').onclick = runPhotoBuild;
    renderPbThumbs();
  }

  function renderPbThumbs() {
    const box = $('#pbThumbs'); if (!box) return;
    box.innerHTML = pb.images.length
      ? pb.images.map((im, i) => `<div class="pb-thumb"><img src="${im.dataUrl}" alt="写真${i + 1}"><span>${i + 1}</span><button type="button" data-pb-del="${i}" aria-label="削除">×</button></div>`).join('')
      : `<div class="pb-empty">まだ写真がありません</div>`;
    box.onclick = (e) => {
      const b = e.target.closest('[data-pb-del]'); if (!b) return;
      pb.images.splice(Number(b.dataset.pbDel), 1); renderPbThumbs();
    };
    $('#pbRun').disabled = !pb.images.length;
  }

  async function runPhotoBuild() {
    if (!pb.images.length) return;
    if (voice.active) voice.stop();
    try {
      const r = await api('aiBuildSite', {
        images: pb.images.map(({ base64, mimeType }) => ({ base64, mimeType })),
        industry: pb.industry, memo: pb.memo.trim(), gemini: geminiPrefs()
      }, { loadingText: `AIが写真${pb.images.length}枚を読み取り、予約サイトを作成中…（30秒〜1分ほど）` });
      const t = TEMPLATES[r.site.industry] || TEMPLATES.other;
      if (!r.site.themeColor) r.site.themeColor = t.color;
      pb.draft = r;
      renderPbPreview();
    } catch (err) { toast(err.message, 'error'); }
  }

  function renderPbPreview() {
    const d = pb.draft; const s = d.site;
    const t = TEMPLATES[s.industry] || TEMPLATES.other;
    const extraText = (x) => Object.entries(x || {}).map(([k, v]) => {
      const f = [...(TEMPLATES[s.industry]?.fields || []), ...Object.values(TEMPLATES).flatMap((tt) => tt.fields)].find((ff) => ff.key === k);
      return `${f ? f.label : k}：${v}`;
    }).join(' ／ ');
    openModal(`<h2>✨ AIの下書きができました</h2>
      <p class="muted small">内容を確認・修正して「この内容で作成」を押してください。作成後も編集画面ですべて変更できます。</p>
      ${d.note ? `<div class="pb-note">⚠️ ${esc(d.note)}</div>` : ''}
      <div class="pb-cover" style="--c:${esc(s.themeColor)};${s.headerImageUrl ? `background-image:url('${esc(s.headerImageUrl)}')` : ''}"></div>
      ${d.imageUrls.length > 1 ? `<p class="small"><b>トップ画像</b>（タップで変更）</p><div class="pb-thumbs pick" id="pbHeaderPick">${d.imageUrls.map((u, i) => u ? `<div class="pb-thumb ${u === s.headerImageUrl ? 'on' : ''}" data-hi="${i}"><img src="${pb.images[i]?.dataUrl || esc(u)}" alt=""><span>${i + 1}</span></div>` : '').join('')}<div class="pb-thumb ${s.headerImageUrl ? '' : 'on'}" data-hi="-1"><div class="pb-none">なし</div></div></div>` : ''}
      <label>サイト名 <span class="req">必須</span><input id="pbTitle" maxlength="80" value="${esc(s.title)}"></label>
      <div class="two-col">
        <label>業種<select id="pbInd">${Object.entries(TEMPLATES).map(([k, tt]) => `<option value="${k}" ${k === s.industry ? 'selected' : ''}>${tt.label}</option>`).join('')}</select></label>
        <label>テーマカラー<input type="color" id="pbColor" value="${esc(s.themeColor)}"></label>
      </div>
      <label>キャッチコピー<input id="pbCatch" maxlength="120" value="${esc(s.catchCopy)}"></label>
      <label>紹介文<textarea id="pbDesc" rows="6">${esc(s.description)}</textarea></label>
      <div class="two-col">
        <label>住所<input id="pbAddress" maxlength="200" value="${esc(s.address)}"></label>
        <label>お問い合わせ先<input id="pbContact" maxlength="300" value="${esc(s.contact)}"></label>
      </div>
      <label>予約時の注意事項<textarea id="pbNotice" rows="2">${esc(s.notice)}</textarea></label>
      <label>予約の受付方法<select id="pbAccept"><option value="instant" ${s.acceptMode !== 'approval' ? 'selected' : ''}>即時確定</option><option value="approval" ${s.acceptMode === 'approval' ? 'selected' : ''}>承認制（運営者が確認してから確定）</option></select></label>
      <h3 class="mt">📋 予約枠（${d.plans.length}件）</h3>
      ${d.plans.length ? `<label class="check small"><input type="checkbox" id="pbAll" checked> すべて選択</label>
      <ul class="pb-plans">${d.plans.map((p, i) => `<li><label class="check"><input type="checkbox" data-pi="${i}" checked><div>
        <b>${esc(p.name)}</b>
        <small>${[p.date ? fmtDate(p.date) : '日付自由', fmtTime(p), p.durationMin ? p.durationMin + '分' : '', p.price ? yen(p.price) : '', p.capacity ? '定員' + p.capacity : ''].filter(Boolean).map(esc).join(' ／ ')}</small>
        ${p.description ? `<small class="muted">${esc(p.description)}</small>` : ''}
        ${Object.keys(p.extra || {}).length ? `<small class="muted">${esc(extraText(p.extra))}</small>` : ''}
      </div></label></li>`).join('')}</ul>` : `<p class="muted small">予約枠は読み取れませんでした。作成後に「予約枠」タブで追加できます。</p>`}
      <div class="row-gap mt">
        <button class="btn ghost" id="pbBack">← 写真を選び直す</button>
        <button class="btn ghost" id="pbRetry">🔄 もう一度AIで作成</button>
      </div>
      <button class="btn primary block mt" id="pbCreate">🔒 この内容で作成（非公開）</button>`);

    const sync = () => {
      Object.assign(s, {
        title: $('#pbTitle').value.trim(), industry: $('#pbInd').value, themeColor: $('#pbColor').value,
        catchCopy: $('#pbCatch').value.trim(), description: $('#pbDesc').value.trim(), address: $('#pbAddress').value.trim(),
        contact: $('#pbContact').value.trim(), notice: $('#pbNotice').value.trim(), acceptMode: $('#pbAccept').value
      });
    };
    $('#pbHeaderPick')?.addEventListener('click', (e) => {
      const el = e.target.closest('[data-hi]'); if (!el) return;
      sync();
      const i = Number(el.dataset.hi);
      s.headerImageUrl = i >= 0 ? d.imageUrls[i] : '';
      renderPbPreview();
    });
    $('#pbAll')?.addEventListener('change', (e) => $$('[data-pi]').forEach((c) => (c.checked = e.target.checked)));
    $('#pbBack').onclick = () => { sync(); openPhotoBuild(false); };
    $('#pbRetry').onclick = () => runPhotoBuild();
    $('#pbCreate').onclick = async () => {
      sync();
      if (!s.title) { toast('サイト名を入力してください', 'error'); $('#pbTitle').focus(); return; }
      const plans = $$('[data-pi]').filter((c) => c.checked).map((c) => ({ ...d.plans[Number(c.dataset.pi)], status: 'open' }));
      try {
        const r = await api('createSiteBundle', { site: { ...s, gallery: d.imageUrls.filter(Boolean) }, plans }, { loadingText: '予約サイトを作成中…' });
        closeModal();
        pb.images = []; pb.draft = null;
        toast(`予約サイトを作成しました（予約枠${r.planCount}件）。内容を確認して公開範囲を設定しましょう`, 'ok');
        await openEditor(r.siteId);
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  /* ---------- 予約枠 ---------- */
  /* ---------- 予約枠フォーム（ステップ式・v1.5.0） ---------- */
  const BT_TEXT = {
    fixed: { when: 'いつ始まって、いつ終わる？', date: '開始日（空欄＝日付を決めない）', endDate: '終了日（空欄＝開始と同じ日）', start: '開始時刻', end: '終了時刻', cap: '定員', uCap: '名', price: '料金', uPrice: '円',
      hint: '日時が決まっている予約枠です。泊まりがけのイベントなどは終了日を入れてください。開始日を空欄にすると「日付自由」のプランになります。',
      times: [['10:00', '12:00'], ['13:00', '15:00'], ['18:00', '20:00'], ['', '']] },
    stay: { when: 'いつからいつまで受け付ける？', date: '最初に泊まれる日', endDate: '最後に泊まれる日', start: 'チェックイン', end: 'チェックアウト',
      cap: '1泊あたり何組（何室）まで？', uCap: '組', price: '1泊の料金', uPrice: '円／泊', min: '最短', max: '最長', unit: '泊',
      hint: 'お客様はカレンダーで「チェックイン日 → チェックアウト日」をタップして予約します。空きは1泊ごとに数えます。',
      times: [['15:00', '10:00'], ['14:00', '11:00'], ['16:00', '10:00']] },
    slot: { when: 'いつ・何時から何時まで？', date: '開始日', endDate: '終了日（空欄＝この日だけ）', start: '受付開始', end: '受付終了',
      cap: '1枠に何人（何組）まで？', uCap: '名', price: '1枠の料金', uPrice: '円／枠', min: '最短', max: '最長', unit: '枠',
      hint: '受付時間を同じ長さの「枠」に区切ります。お客様は日付 → 開始時刻 → 利用時間を選んで予約します。',
      times: [['09:00', '17:00'], ['10:00', '18:00'], ['10:00', '16:00'], ['13:00', '17:00']] }
  };
  const curType = () => ($$('#btOptions input').find((r) => r.checked) || {}).value || 'fixed';

  function applyBookingType(type) {
    const f = $('#planForm');
    const t = BT_TEXT[type] || BT_TEXT.fixed;
    $$('#btOptions input').forEach((r) => (r.checked = r.value === type));
    f.dataset.bt = type;
    $$('#planForm .bt-range').forEach((el) => el.classList.toggle('hidden', type === 'fixed'));
    $$('#planForm .bt-slot').forEach((el) => el.classList.toggle('hidden', type !== 'slot'));
    $$('#planForm .bt-fixed').forEach((el) => el.classList.toggle('hidden', type !== 'fixed'));
    $$('#quickPeriod [data-only]').forEach((el) => el.classList.toggle('hidden', el.dataset.only !== type));
    $('#pfWhenTitle').textContent = t.when;
    $('#lDate').textContent = t.date; $('#lEndDate').textContent = t.endDate || '終了日';
    $('#lStart').textContent = t.start; $('#lEnd').textContent = t.end;
    $('#lCap').textContent = t.cap; $('#uCap').textContent = t.uCap;
    $('#lPrice').textContent = t.price; $('#uPrice').textContent = t.uPrice;
    $('#lMin').textContent = t.min || '最短'; $('#lMax').textContent = t.max || '最長';
    $('#uMin').textContent = t.unit || ''; $('#uMax').textContent = t.unit || '';
    $('#btHint').textContent = t.hint;
    $('#quickTime').innerHTML = '<span class="quick-label">よく使う時間：</span>' + t.times.map(([a, b]) =>
      `<button type="button" class="chip" data-time="${a}|${b}">${a ? (type === 'stay' ? `IN ${a}／OUT ${b}` : `${a}〜${b}`) : '時刻なし'}</button>`).join('');
    f.date.required = type !== 'fixed';
    refreshPlanUI();
  }

  /** フォームの値から予約枠オブジェクトを作る（プレビュー用） */
  function formPlan() {
    const f = $('#planForm');
    const n = (v) => Number(v || 0);
    return {
      name: f.name.value.trim(), bookingType: curType(), date: f.date.value, endDate: f.endDate.value,
      startTime: f.startTime.value, endTime: f.endTime.value, durationMin: n(f.durationMin.value),
      capacity: n(f.capacity.value), price: n(f.price.value), slotsPerHour: n(f.slotsPerHour.value) || 1,
      minUnits: Math.max(1, n(f.minUnits.value)), maxUnits: n(f.maxUnits.value),
      closedWeekdays: $$('#closedWd input').filter((c) => c.checked).map((c) => c.value).join(','),
      acceptFrom: f.acceptFrom.value, acceptUntil: f.acceptUntil.value, cutoffHours: n(f.cutoffHours.value), maxTotal: n(f.maxTotal.value),
      description: f.description.value.trim(), imageUrl: f.imageUrl.value, status: f.closed.checked ? 'closed' : 'open', reserved: 0,
      acceptMode: f.acceptMode.value, meetingUrl: f.meetingUrl.value.trim(), meetingInfo: f.meetingInfo.value.trim()
    };
  }

  /** 入力に合わせて、チップの状態・時間枠の図・プレビュー・注意を更新 */
  function refreshPlanUI() {
    const f = $('#planForm');
    const p = formPlan();
    const type = p.bookingType;
    const L = 60 / p.slotsPerHour;
    // チップの選択状態
    $$('#slotLenChips [data-sph]').forEach((c) => c.classList.toggle('active', Number(c.dataset.sph) === p.slotsPerHour));
    $$('#planForm [data-zero]').forEach((c) => c.classList.toggle('active', !Number(f[c.dataset.zero].value)));
    $$('#quickEnd [data-endday]').forEach((c) => c.classList.toggle('active', p.date && (c.dataset.endday === '0' ? !p.endDate || p.endDate === p.date : p.endDate === addDays(p.date, Number(c.dataset.endday)))));
    $$('#quickTime [data-time]').forEach((c) => c.classList.toggle('active', c.dataset.time === `${p.startTime}|${p.endTime}`));
    const cw = p.closedWeekdays;
    $$('#planForm [data-wd]').forEach((c) => c.classList.toggle('active', c.dataset.wd === cw));
    // 時間枠の図
    const a = toMin(p.startTime), b = toMin(p.endTime);
    const count = !isNaN(a) && !isNaN(b) && b > a ? Math.floor((b - a) / L) : 0;
    const hours = (b - a) / 60, every = (window.innerWidth < 600 ? 3 : 1.5) * Math.max(1, Math.ceil(hours / 8)) * 60; // ラベルが重ならない間隔
    $('#slotTimeline').innerHTML = type === 'slot' && count ? `<div class="tl">${Array.from({ length: Math.min(count, 96) }, (_, i) => {
      const t = a + i * L;
      const lab = t % 60 === 0 && (t - a) % (Math.round(every / 60) * 60 || 60) === 0;
      return `<span class="tl-b ${t % 60 === 0 ? 'hour' : ''}" title="${fromMin(t)}〜${fromMin(t + L)}">${lab ? `<i>${fromMin(t)}</i>` : ''}</span>`;
    }).join('')}</div>` : '';
    $('#slotPreview').textContent = type !== 'slot' ? '' : count ? `1枠＝${L}分 × ${count}枠（${p.startTime}〜${fromMin(a + count * L)}）が毎日できます。` : `1枠＝${L}分。受付開始・終了の時刻を入れると枠が表示されます。`;
    // 最短・最長の説明
    const u = type === 'stay' ? '泊' : '枠';
    $('#minmaxHint').textContent = type === 'fixed' ? '' : type === 'slot'
      ? `1回の予約で ${p.minUnits * L}分（${p.minUnits}枠）〜 ${p.maxUnits ? `${p.maxUnits * L}分（${p.maxUnits}枠）` : '受付終了まで'} 利用できます。`
      : `1回の予約で ${p.minUnits}${u} 〜 ${p.maxUnits ? p.maxUnits + u : '何泊でも'} 予約できます。`;
    // ビデオ通話
    $('#meetKind').textContent = p.meetingUrl ? `✅ ${meetName(p.meetingUrl)} のURLとして確定メールに記載します` : '';
    // 受付方法（サイトの現在の設定を表示）
    const siteMode = $('#siteAccept')?.value || state.site?.acceptMode || 'instant';
    $('#amSiteNow').textContent = `現在：${siteMode === 'approval' ? '承認制' : '即時確定'}（基本情報で変更）`;
    const appr = (p.acceptMode || siteMode) === 'approval';
    // 自動受付停止のまとめ
    const at = acceptText(p);
    $('#autoStopSum').textContent = at || '設定なし（満員・期間終了で自動停止）';
    // プレビュー
    const warn = planWarnings(p);
    const a2 = p.status === 'closed' ? { ...RANKS[0], label: '受付停止中' } : { ...RANKS[3], label: type === 'fixed' && p.capacity ? `空きあり（あと${p.capacity}名）` : '受付中' };
    $('#planPreview').innerHTML = `<p class="pf-sentence">${planSentence(p)}${appr ? '<br>✋ 予約は<b>仮予約</b>として届き、あなたが確認して<b>確定</b>します。' : '<br>⚡ 予約した時点で<b>確定</b>します。'}</p>
      <div class="pub-plan mini">
        ${p.imageUrl ? `<img src="${esc(p.imageUrl)}" alt="">` : ''}
        <div class="b">
          <b>${esc(p.name || '（プラン名）')}</b>
          ${BT_BADGE[type] ? `<span class="bt-badge">${BT_BADGE[type]}</span>` : ''}${appr ? '<span class="bt-badge appr">✋ 承認制</span>' : ''}${p.meetingUrl ? '<span class="bt-badge online">🎥 オンライン</span>' : ''}
          <span class="meta">📅 ${esc(planWhen(p))}</span>
          ${at ? `<span class="meta">🕘 ${esc(at)}</span>` : ''}
          <span class="price">${priceText(p)}</span>
          <span class="avail ${a2.cls}">${a2.mark} ${a2.label}</span>
          <span class="btn fake">${type === 'stay' ? '日程を選んで予約' : type === 'slot' ? '時間を選んで予約' : '予約する'}</span>
        </div></div>`;
    $('#planWarn').innerHTML = warn.map((w) => `<li>⚠️ ${esc(w)}</li>`).join('');
  }
  const updateSlotPreview = refreshPlanUI;

  /** 予約枠を日本語の文章で説明 */
  function planSentence(p) {
    const cw = String(p.closedWeekdays || '').split(',').filter(Boolean).map((x) => wd[x]).join('・');
    const yenS = (v) => (v ? Number(v).toLocaleString() + '円' : '無料（要相談）');
    if (p.bookingType === 'stay') {
      if (!p.date || !p.endDate) return '🛏️ 「最初に泊まれる日」と「最後に泊まれる日」を入れてください。';
      return `🛏️ <b>${fmtDate(p.date)}〜${fmtDate(p.endDate)}</b> の間、1泊ごとに<b>${p.capacity ? p.capacity + '組' : '何組でも'}</b>まで予約を受け付けます。`
        + `料金は<b>1泊${yenS(p.price)}</b>、<b>${p.minUnits}泊〜${p.maxUnits ? p.maxUnits + '泊' : '何泊でも'}</b>${cw ? `、<b>${cw}曜日</b>は休み` : ''}です。`;
    }
    if (p.bookingType === 'slot') {
      const L = 60 / p.slotsPerHour, a = toMin(p.startTime), b = toMin(p.endTime);
      if (!p.date || isNaN(a) || isNaN(b) || b - a < L) return '⏱️ 開始日と受付時間（開始・終了）を入れてください。';
      const n = Math.floor((b - a) / L);
      return `⏱️ <b>${fmtDate(p.date)}${p.endDate && p.endDate !== p.date ? '〜' + fmtDate(p.endDate) + 'の毎日' : 'の1日'}</b>、<b>${p.startTime}〜${p.endTime}</b> を<b>${L}分ごと（1日${n}枠）</b>に区切り、`
        + `1枠に<b>${p.capacity ? p.capacity + '名' : '何名でも'}</b>まで受け付けます。料金は<b>1枠${yenS(p.price)}</b>です。`
        + (p.maxUnits ? `最長<b>${p.maxUnits * L}分</b>まで続けて予約できます。` : '') + (cw ? `<b>${cw}曜日</b>は休みです。` : '');
    }
    return `📅 ${p.date ? `<b>${esc(planWhen(p))}</b> の` : '<b>日付自由</b>の'}予約枠です。`
      + `定員<b>${p.capacity ? p.capacity + '名' : 'なし'}</b>、料金<b>${yenS(p.price)}</b>${p.durationMin ? `、所要<b>${p.durationMin}分</b>` : ''}。`;
  }

  function planWarnings(p) {
    const w = [];
    if (!p.name) w.push('プラン名を入れてください');
    if (p.bookingType === 'stay') {
      if (!p.date) w.push('最初に泊まれる日を入れてください');
      if (!p.endDate) w.push('最後に泊まれる日を入れてください');
    }
    if (p.bookingType === 'slot') {
      if (!p.date) w.push('開始日を入れてください');
      if (!p.startTime || !p.endTime) w.push('受付開始・終了の時刻を入れてください');
      else if (toMin(p.endTime) - toMin(p.startTime) < 60 / p.slotsPerHour) w.push('受付時間が1枠より短くなっています');
    }
    if (p.endDate && p.date && p.endDate < p.date) w.push('終了日が開始日より前になっています');
    if (p.bookingType === 'fixed' && p.endDate && !p.date) w.push('終了日を入れるときは開始日も入れてください');
    if (p.bookingType === 'fixed' && (!p.endDate || p.endDate === p.date) && p.startTime && p.endTime && p.endTime <= p.startTime) w.push('終了時刻が開始時刻より前になっています（日をまたぐときは終了日を入れてください）');
    if (p.bookingType !== 'fixed' && p.maxUnits && p.maxUnits < p.minUnits) w.push('最長が最短より短くなっています');
    if (p.acceptFrom && p.acceptUntil && p.acceptUntil <= p.acceptFrom) w.push('受付締切が受付開始より前になっています');
    if (p.date && p.bookingType !== 'stay' && (p.endDate || p.date) < todayStr()) w.push('過去の日付になっています');
    return w;
  }

  /** ステッパー・チップ・かんたん入力 */
  function bindPlanFormUI() {
    const f = $('#planForm');
    f.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.d) {
        const st = b.closest('.stepper'), inp = st.querySelector('input');
        const step = Number(st.dataset.step || 1), min = Number(st.dataset.min || 0);
        inp.value = Math.max(min, Number(inp.value || 0) + Number(b.dataset.d) * step);
      } else if (b.dataset.zero) f[b.dataset.zero].value = 0;
      else if (b.dataset.sph) f.slotsPerHour.value = b.dataset.sph;
      else if (b.dataset.time !== undefined) { const [x, y] = b.dataset.time.split('|'); f.startTime.value = x; f.endTime.value = y; }
      else if (b.dataset.endday !== undefined) {
        if (!f.date.value) f.date.value = todayStr();
        f.endDate.value = b.dataset.endday === '0' ? '' : addDays(f.date.value, Number(b.dataset.endday));
      }
      else if (b.dataset.wd !== undefined) { const v = b.dataset.wd.split(','); $$('#closedWd input').forEach((c) => (c.checked = v.includes(c.value))); }
      else if (b.dataset.period) {
        if (!f.date.value) f.date.value = todayStr();
        const d0 = f.date.value, k = b.dataset.period;
        let end = '';
        if (k === '1') end = curType() === 'slot' ? '' : d0;
        else if (k === '7') end = addDays(d0, 6);
        else if (k === 'ye') end = `${d0.slice(0, 4)}-12-31`;
        else { const m = parseInt(k, 10), x = new Date(d0 + 'T00:00:00'); x.setMonth(x.getMonth() + m); end = addDays(ymd(x), -1); }
        f.endDate.value = end;
      } else return;
      refreshPlanUI();
    });
    f.addEventListener('input', refreshPlanUI);
    f.addEventListener('change', refreshPlanUI);
  }

  function resetPlanForm() {
    const f = $('#planForm');
    f.reset(); f.planId.value = ''; f.imageUrl.value = '';
    $$('#amOptions input').forEach((r) => (r.checked = r.value === ''));
    $$('#closedWd input').forEach((c) => (c.checked = false));
    const ind = $('#siteIndustry').value;
    applyBookingType(ind === 'hotel' ? 'stay' : (TEMPLATES[ind]?.defaultType || 'fixed')); // 業種に合った予約のしかたを最初に選んでおく
    setThumb($('#planImgPreview'), '');
    $('#planFormTitle').textContent = '予約枠を追加';
    $('#autoStopBox').open = false;
    $('#planForm').classList.remove('editing');
    if (state.editingPlanId) { state.editingPlanId = ''; renderPlans(); }
    refreshPlanUI();
  }

  /** 値の形式をそろえる（シートの日付型などで崩れていても入力欄に表示できるように） */
  const asDate = (v) => { const m = /(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(String(v || '')); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : ''; };
  const asTime = (v) => { const m = /(?:^|T|\s)(\d{1,2}):(\d{2})/.exec(String(v || '')); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : ''; };
  const asDT = (v) => { const d = asDate(v), t = /T|\s/.test(String(v || '')) ? asTime(v) : ''; return d && t ? `${d}T${t}` : ''; };

  function fillPlanForm(p) {
    const f = $('#planForm');
    const num = (v, d = '') => (v === '' || v === null || v === undefined || isNaN(Number(v)) || Number(v) === 0 ? d : String(Number(v)));
    f.planId.value = p.planId || '';
    f.name.value = p.name || '';
    f.date.value = asDate(p.date);
    f.endDate.value = asDate(p.endDate);
    f.startTime.value = asTime(p.startTime);
    f.endTime.value = asTime(p.endTime);
    f.durationMin.value = num(p.durationMin);
    f.capacity.value = num(p.capacity);
    f.price.value = num(p.price);
    f.description.value = p.description || '';
    f.imageUrl.value = p.imageUrl || '';
    f.closed.checked = p.status === 'closed';
    f.acceptFrom.value = asDT(p.acceptFrom); f.acceptUntil.value = asDT(p.acceptUntil);
    const ch = String(Number(p.cutoffHours) || 0);
    if (![...f.cutoffHours.options].some((o) => o.value === ch)) f.cutoffHours.insertAdjacentHTML('beforeend', `<option value="${ch}">${ch}時間前</option>`);
    f.cutoffHours.value = ch;
    f.maxTotal.value = num(p.maxTotal);
    $$('#amOptions input').forEach((r) => (r.checked = r.value === (p.acceptMode || '')));
    f.meetingUrl.value = p.meetingUrl || ''; f.meetingInfo.value = p.meetingInfo || '';
    f.slotsPerHour.value = String(Number(p.slotsPerHour) || 1);
    f.minUnits.value = Math.max(1, Number(p.minUnits) || 1);
    f.maxUnits.value = Number(p.maxUnits) || 0;
    const cw = String(p.closedWeekdays || '').split(',');
    $$('#closedWd input').forEach((c) => (c.checked = cw.includes(c.value)));
    $$('#extraFields input').forEach((el) => (el.value = ''));
    applyBookingType(p.bookingType || 'fixed');
    setThumb($('#planImgPreview'), p.imageUrl);
    Object.entries(p.extra || {}).forEach(([k, v]) => { const el = f['extra_' + k]; if (el) el.value = v; });
    // 開いておくと分かりやすい：自動受付停止が設定されていれば展開
    $('#autoStopBox').open = !!(f.acceptFrom.value || f.acceptUntil.value || Number(ch) || Number(f.maxTotal.value));
    state.editingPlanId = p.planId || '';
    $('#planFormTitle').innerHTML = p.planId ? `✏️ 予約枠を編集中：<span class="editing-name">${esc(p.name)}</span> <button type="button" class="btn ghost small" id="planNewBtn">＋ 新しく追加に切り替え</button>`
      : (p.name ? '予約枠を追加（読み取り・複製の内容）' : '予約枠を追加');
    $('#planNewBtn')?.addEventListener('click', resetPlanForm);
    $('#planForm').classList.toggle('editing', !!p.planId);
    refreshPlanUI();
    renderPlans();
    f.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function setEditorPlanMode(mode) {
    state.editorPlanMode = mode;
    $$('#editorPlanMode [data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    $('#editorCal').classList.toggle('hidden', mode !== 'calendar');
    if (mode === 'list') state.editorCalDate = '';
    renderPlans();
  }

  function renderPlans() {
    const box = $('#planList');
    if (state.editorPlanMode === 'calendar') {
      renderCalendar($('#editorCal'), state.plans, {
        month: state.editorCalMonth, selected: state.editorCalDate, owner: true,
        onMonth: (m) => { state.editorCalMonth = m; renderPlans(); },
        onPick: (d) => { state.editorCalDate = state.editorCalDate === d ? '' : d; renderPlans(); }
      });
    }
    if (!state.plans.length) { box.innerHTML = '<p class="muted">まだ予約枠がありません。上のフォームか📸写真から作成できます。</p>'; return; }
    const list = state.editorCalDate ? state.plans.filter((p) => p.date === state.editorCalDate) : state.plans;
    const head = state.editorCalDate ? `<p class="small"><b>${fmtDate(state.editorCalDate)}</b> の予約枠（${list.length}件）　<button type="button" class="link-btn plain" id="calClear">すべて表示</button></p>` : '';
    box.innerHTML = head + (list.length ? list.map((p) => {
      const a = availOf(p);
      return `
      <div class="plan-row ${state.editingPlanId === p.planId ? 'editing' : ''}" data-row="${p.planId}" title="クリックで編集">
        ${p.imageUrl ? `<img src="${esc(p.imageUrl)}" alt="" loading="lazy">` : '<div class="noimg">🖼️</div>'}
        <div class="info">
          <b>${esc(p.name)} ${p.status === 'closed' ? '<span class="closed-tag">手動で受付停止</span>' : p.autoStop ? `<span class="closed-tag auto">⏹️ 自動停止：${esc(p.autoStop.label)}</span>` : ''}</b>
          ${acceptText(p) ? `<span class="muted small">🕘 ${esc(acceptText(p))}</span>` : ''}
          <span class="muted small">${BT_BADGE[p.bookingType] || ''} ${esc(planWhen(p))} ／ ${priceText(p)}</span>
          <span class="avail-line"><span class="avail ${a.cls}">${a.mark} ${a.label}</span>${seatBar(p, true)}</span>
          <span class="plan-sum">${p.meetingUrl ? `🎥<b>${esc(meetName(p.meetingUrl))}</b> ` : ''}${planSentence(p)}${p.acceptMode === 'approval' ? ' ✋<b>承認制</b>' : p.acceptMode === 'instant' ? ' ⚡<b>即時確定</b>' : ''}</span>
        </div>
        ${state.editingPlanId === p.planId ? '<span class="editing-tag">編集中</span>' : ''}
        <button class="btn ghost small" data-pedit="${p.planId}">編集</button>
        <button class="btn ghost small" data-pcopy="${p.planId}">複製</button>
        <button class="link-btn" data-pdel="${p.planId}">削除</button>
      </div>`;
    }).join('') : '<p class="muted small">この日の予約枠はありません。</p>');
    $('#calClear')?.addEventListener('click', () => { state.editorCalDate = ''; renderPlans(); });
  }

  async function reloadPlans() {
    const d = await api('getSite', { siteId: state.site.siteId }, { silent: true });
    state.plans = d.plans; renderPlans();
  }

  function bindPlans() {
    $('#planResetBtn').onclick = resetPlanForm;
    $('#planForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!(await ensureSaved())) return;
      const f = e.target;
      const t = TEMPLATES[$('#siteIndustry').value] || TEMPLATES.other;
      const extra = {};
      t.fields.forEach((x) => { const v = f['extra_' + x.key]?.value.trim(); if (v) extra[x.key] = v; });
      const plan = {
        siteId: state.site.siteId, planId: f.planId.value, name: f.name.value.trim(), date: f.date.value,
        startTime: f.startTime.value, endTime: f.endTime.value, durationMin: f.durationMin.value, capacity: f.capacity.value,
        price: f.price.value, description: f.description.value.trim(), imageUrl: f.imageUrl.value, extra,
        status: f.closed.checked ? 'closed' : 'open',
        bookingType: ($$('#btOptions input').find((r) => r.checked) || {}).value || 'fixed',
        endDate: f.endDate.value, slotsPerHour: f.slotsPerHour.value, minUnits: f.minUnits.value, maxUnits: f.maxUnits.value,
        closedWeekdays: $$('#closedWd input').filter((c) => c.checked).map((c) => c.value).join(','),
        acceptFrom: f.acceptFrom.value, acceptUntil: f.acceptUntil.value, cutoffHours: f.cutoffHours.value, maxTotal: f.maxTotal.value,
        acceptMode: f.acceptMode.value, meetingUrl: f.meetingUrl.value.trim(), meetingInfo: f.meetingInfo.value.trim()
      };
      if (plan.meetingUrl && !/^https:\/\/\S+$/.test(plan.meetingUrl)) { toast('ビデオ通話のURLは https:// から始まるURLを入れてください', 'error'); return; }
      if (plan.acceptFrom && plan.acceptUntil && plan.acceptUntil <= plan.acceptFrom) { toast('受付締切日時は受付開始日時より後にしてください', 'error'); return; }
      try {
        await api('savePlan', { plan }, { loadingText: '保存中…' });
        toast('予約枠を保存しました', 'ok');
        resetPlanForm();
        await reloadPlans();
      } catch (err) { toast(err.message, 'error'); }
    });

    $('#planList').onclick = async (e) => {
      const b = e.target.closest('button');
      if (!b) { // 行のどこをクリックしても編集できる
        const row = e.target.closest('[data-row]');
        const rp = row && state.plans.find((x) => x.planId === row.dataset.row);
        if (rp) fillPlanForm(rp);
        return;
      }
      const p = state.plans.find((x) => x.planId === (b.dataset.pedit || b.dataset.pcopy || b.dataset.pdel));
      if (!p) return;
      if (b.dataset.pedit) fillPlanForm(p);
      if (b.dataset.pcopy) { fillPlanForm({ ...p, planId: '', date: '', endDate: '', acceptFrom: '', acceptUntil: '' }); $('#planFormTitle').textContent = '予約枠を複製（日付を選んで保存）'; }
      if (b.dataset.pdel) {
        if (!confirm(`「${p.name}」を削除しますか？`)) return;
        try { await api('deletePlan', { planId: p.planId }); toast('削除しました', 'ok'); await reloadPlans(); } catch (err) { toast(err.message, 'error'); }
      }
    };

    $('#planImgPick').onclick = async () => {
      const f = $('#planForm');
      const r = await pickImage({ title: '予約枠の画像を選ぶ', current: f.imageUrl.value });
      if (r === null) return;
      f.imageUrl.value = r ? r.url : ''; setThumb($('#planImgPreview'), r ? (r.dataUrl || r.url) : '');
      refreshPlanUI();
      toast(r ? '画像を設定しました（「この予約枠を保存」で確定）' : '画像を外しました（「この予約枠を保存」で確定）');
    };
    $('#planImgClear').onclick = () => { $('#planForm').imageUrl.value = ''; setThumb($('#planImgPreview'), ''); refreshPlanUI(); };

    $('#btOptions').addEventListener('change', (e) => applyBookingType(e.target.value));
    bindPlanFormUI();
    $('#editorPlanMode').onclick = (e) => { const b = e.target.closest('[data-mode]'); if (b) setEditorPlanMode(b.dataset.mode); };

    // 写真からAI登録
    $('#aiImageFile').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      e.target.value = '';
      try {
        const img = await resizeImage(file);
        const r = await api('aiExtract', { ...img, industry: $('#siteIndustry').value, gemini: geminiPrefs() }, { loadingText: 'AIが写真を読み取り中…' });
        const f = r.fields || {};
        applyAiFields(f, r.imageUrl, img.dataUrl);
        renderAiItems(f.items || [], r.imageUrl);
        toast('読み取りました。内容を確認して保存してください', 'ok');
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  function applyAiFields(f, imageUrl, dataUrl) {
    const valid = (re, v) => (re.test(v || '') ? v : '');
    fillPlanForm({
      planId: '', name: f.name || '', date: valid(/^\d{4}-\d{2}-\d{2}$/, f.date), startTime: valid(/^\d{2}:\d{2}$/, f.startTime),
      endTime: valid(/^\d{2}:\d{2}$/, f.endTime), durationMin: f.durationMin || '', capacity: f.capacity || '', price: f.price || '',
      description: [f.description, f.place ? '場所：' + f.place : ''].filter(Boolean).join('\n'), imageUrl: imageUrl || '', status: 'open'
    });
    if (dataUrl) setThumb($('#planImgPreview'), dataUrl);
  }

  function renderAiItems(items, imageUrl) {
    const box = $('#aiItems');
    if (!items.length || items.length < 2) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    box.innerHTML = `<b>📋 メニュー項目が${items.length}件見つかりました</b>
      <ul>${items.map((it, i) => `<li><span>${esc(it.name)} ${it.price ? '／' + yen(it.price) : ''} ${it.durationMin ? '／' + it.durationMin + '分' : ''}</span><button class="btn ghost small" data-ai-i="${i}">フォームへ</button></li>`).join('')}</ul>
      <button class="btn primary small" id="aiAddAll">すべて予約枠として登録</button>`;
    box.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.aiI !== undefined) {
        const it = items[b.dataset.aiI];
        fillPlanForm({ name: it.name, price: it.price, durationMin: it.durationMin, description: it.description, imageUrl, status: 'open' });
      }
      if (b.id === 'aiAddAll') {
        if (!confirm(`${items.length}件をまとめて予約枠に登録しますか？（日付指定なしで作成されます）`)) return;
        if (!(await ensureSaved())) return;
        loading(true, '登録中…');
        try {
          for (const it of items) {
            await api('savePlan', { plan: { siteId: state.site.siteId, name: it.name, price: it.price || 0, durationMin: it.durationMin || 0, description: it.description || '', imageUrl: '', status: 'open' } }, { silent: true });
          }
          toast(`${items.length}件を登録しました`, 'ok');
          box.classList.add('hidden');
          await reloadPlans();
        } catch (err) { toast(err.message, 'error'); } finally { loading(false); }
      }
    };
  }

  /* ---------- 地図・映像・ナレーション ---------- */
  function renderMediaPreview() {
    const q = $('#siteMapQuery').value.trim() || $('#siteAddress').value.trim();
    $('#mapPreview').innerHTML = q ? mapEmbed(q) : '';
    $('#earthPreview').innerHTML = videoEmbed($('#siteEarth').value.trim());
  }

  function playAudio(el, b64, mime) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (el.dataset.url) URL.revokeObjectURL(el.dataset.url);
    const url = URL.createObjectURL(new Blob([bytes], { type: mime || 'audio/wav' }));
    el.dataset.url = url; el.src = url; el.classList.remove('hidden');
    el.play().catch(() => { });
  }

  function bindMedia() {
    let t;
    ['#siteAddress', '#siteMapQuery', '#siteEarth'].forEach((s) => $(s).addEventListener('input', () => { clearTimeout(t); t = setTimeout(renderMediaPreview, 700); }));
    $('#makeNarrationBtn').onclick = async () => {
      if (!(await ensureSaved())) return;
      try {
        const r = await api('aiNarration', { siteId: state.site.siteId, text: $('#narrationText').value.trim(), voice: $('#ttsVoice').value, gemini: geminiPrefs() }, { loadingText: 'ナレーションを作成中…（30秒ほど）' });
        $('#narrationText').value = r.text;
        state.site.narrationFileId = r.fileId; state.site.narrationText = r.text;
        playAudio($('#narrationAudio'), r.audioBase64, r.mimeType);
        toast('ナレーションを作成しました', 'ok');
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  /* ---------- 公開範囲・指定メンバー・共有 ---------- */
  function updateVisibilityUI() {
    const v = ($$('#visOptions input').find((r) => r.checked) || {}).value || 'private';
    $('#allowPanel').classList.toggle('hidden', v !== 'selected');
    const id = state.site?.siteId;
    $('#shareUrl').value = id ? siteUrl(id) : '（保存するとURLが発行されます）';
    const saved = state.site?.visibility || 'private';
    const warn = {
      private: '⚠️ 現在「非公開」です。共有しても相手は閲覧できません。公開範囲を変更して保存してください。',
      public: '✅ URLを知っていれば誰でも閲覧・予約できます。',
      members: '✅ ログインした会員なら閲覧・予約できます。',
      selected: '✅ 指定メンバーで「公開」になっている会員だけが閲覧・予約できます。'
    }[saved];
    $('#shareWarn').textContent = warn + (v !== saved ? '（※変更が未保存です）' : '');
  }

  async function loadAllow() {
    if (!state.site?.siteId) return;
    state.allow = await api('listAllow', { siteId: state.site.siteId }, { silent: true });
    renderAllow();
  }

  function renderAllow() {
    const ul = $('#allowList');
    const on = state.allow.filter((a) => a.enabled).length;
    $('#allowCount').textContent = `${state.allow.length}人中 ${on}人に公開中`;
    if (!state.allow.length) { ul.innerHTML = '<li class="muted small">まだメンバーがいません。上の検索から追加してください。</li>'; return; }
    ul.innerHTML = state.allow.map((a) => `
      <li class="${a.enabled ? '' : 'off'}">
        <label class="switch" title="公開/非公開"><input type="checkbox" data-allow="${a.userId}" ${a.enabled ? 'checked' : ''}><span></span></label>
        <span class="name">${esc(a.nickname)} <span class="muted small">${esc(a.emailMasked)}</span></span>
        <span class="small">${a.enabled ? '公開' : '非公開'}</span>
        <button class="link-btn" data-unallow="${a.userId}">外す</button>
      </li>`).join('');
  }

  function bindVisibility() {
    $('#visOptions').addEventListener('change', async () => {
      updateVisibilityUI();
      if ($('#visOptions input[value=selected]').checked && state.site?.siteId && !state.allow.length) loadAllow().catch(() => { });
    });

    const search = async () => {
      if (!(await ensureSaved())) return;
      const q = $('#memberSearch').value.trim();
      try {
        const list = await api('searchMembers', { q }, { silent: true });
        const box = $('#memberResults');
        if (!list.length) { box.innerHTML = '<p class="muted small">見つかりませんでした（メールアドレスは完全一致で検索）</p>'; return; }
        box.innerHTML = list.map((m) => {
          const added = state.allow.some((a) => a.userId === m.userId);
          return `<div class="m"><span>${esc(m.nickname)} <span class="muted small">${esc(m.emailMasked)}</span></span>
            <button class="btn ${added ? 'ghost' : 'primary'} small" data-add="${m.userId}" ${added ? 'disabled' : ''}>${added ? '追加済み' : '＋追加'}</button></div>`;
        }).join('') + (list.length > 1 ? `<button class="btn ghost small" id="addAllResults">表示中の全員を追加</button>` : '');
        box.onclick = async (e) => {
          const b = e.target.closest('button'); if (!b) return;
          const ids = b.id === 'addAllResults' ? list.map((m) => m.userId) : [b.dataset.add];
          await api('setAllow', { siteId: state.site.siteId, userIds: ids, enabled: true }, { silent: true });
          await loadAllow();
          box.innerHTML = '';
          $('#memberSearch').value = '';
          toast('メンバーを追加しました', 'ok');
        };
      } catch (err) { toast(err.message, 'error'); }
    };
    $('#memberSearchBtn').onclick = search;
    $('#memberSearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } });

    $('#allowList').addEventListener('change', async (e) => {
      const cb = e.target.closest('[data-allow]'); if (!cb) return;
      const a = state.allow.find((x) => x.userId === cb.dataset.allow);
      a.enabled = cb.checked; renderAllow();
      try { await api('setAllow', { siteId: state.site.siteId, userIds: [a.userId], enabled: cb.checked }, { silent: true }); }
      catch (err) { toast(err.message, 'error'); a.enabled = !cb.checked; renderAllow(); }
    });
    $('#allowList').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-unallow]'); if (!b) return;
      try { await api('removeAllow', { siteId: state.site.siteId, userId: b.dataset.unallow }, { silent: true }); await loadAllow(); } catch (err) { toast(err.message, 'error'); }
    });
    const bulk = async (enabled) => {
      if (!state.allow.length) return;
      await api('setAllow', { siteId: state.site.siteId, userIds: state.allow.map((a) => a.userId), enabled }, { silent: true }).catch((e) => toast(e.message, 'error'));
      await loadAllow();
    };
    $('#allowAllOn').onclick = () => bulk(true);
    $('#allowAllOff').onclick = () => bulk(false);

    $('#shareLine').onclick = async () => { if (await ensureSaved()) shareLine(state.site); };
    $('#shareCopy').onclick = async () => { if (await ensureSaved()) copyUrl(siteUrl(state.site.siteId)); };
    $('#shareNative').onclick = async () => { if (await ensureSaved()) shareNative(state.site); };
  }

  /* ---------- 共有（LINE / コピー / Web Share） ---------- */
  function shareText(site) { return `【${site.title}】${site.catchCopy ? site.catchCopy + '\n' : ''}ネット予約はこちら👇\n${siteUrl(site.siteId)}`; }
  function shareLine(site) {
    if (site.visibility === 'private' && !confirm('このサイトは「非公開」です。相手は閲覧できませんが、LINEを開きますか？')) return;
    const url = 'https://line.me/R/share?text=' + encodeURIComponent(shareText(site));
    window.open(url, '_blank', 'noopener');
  }
  async function copyUrl(url) {
    try { await navigator.clipboard.writeText(url); toast('URLをコピーしました', 'ok'); }
    catch (e) { const i = document.createElement('input'); i.value = url; document.body.appendChild(i); i.select(); document.execCommand('copy'); i.remove(); toast('URLをコピーしました', 'ok'); }
  }
  async function shareNative(site) {
    if (navigator.share) {
      try { await navigator.share({ title: site.title, text: shareText(site).replace(/\n[^\n]*$/, ''), url: siteUrl(site.siteId) }); } catch (e) { /* キャンセル */ }
    } else copyUrl(siteUrl(site.siteId));
  }

  /* =========================================================
   * 予約管理
   * ========================================================= */
  async function loadReservationsView() {
    if (!state.sites.length) state.sites = await api('listMySites', {}, { silent: true });
    const sel = $('#resSiteSelect');
    if (!state.sites.length) { sel.innerHTML = ''; $('#resList').innerHTML = '<div class="empty">予約サイトがまだありません。</div>'; return; }
    sel.innerHTML = state.sites.map((s) => `<option value="${s.siteId}">${esc(s.title)}${s.pendingCount ? `（承認待ち${s.pendingCount}）` : ''}</option>`).join('');
    sel.value = state.resSiteId || state.sites[0].siteId;
    await loadResList();
  }

  async function loadResList() {
    state.resSiteId = $('#resSiteSelect').value;
    state.resList = await api('listReservations', { siteId: state.resSiteId });
    renderResList();
  }

  function renderResList() {
    const list = state.resList.filter((r) => state.resFilter === 'all' || r.status === state.resFilter);
    const box = $('#resList');
    if (!list.length) { box.innerHTML = '<div class="empty">該当する予約はありません。</div>'; return; }
    box.innerHTML = list.map((r) => `
      <div class="res-item">
        <div class="top"><b>${esc(r.planName)}</b><span class="status ${r.status}">${STATUS_LABEL[r.status] || r.status}</span></div>
        <span class="small">${esc(r.when || (fmtDate(r.date) + ' ' + r.startTime))} ／ ${esc(r.name)} 様 ／ ${r.count}名</span>
        <span class="small muted">📧 <a href="mailto:${esc(r.email)}">${esc(r.email)}</a>${r.phone ? ` ／ 📞 <a href="tel:${esc(r.phone)}">${esc(r.phone)}</a>` : ''}</span>
        ${r.memo ? `<span class="small">📝 ${esc(r.memo)}</span>` : ''}
        ${r.meetingUrl ? `<span class="small">🎥 ${esc(meetName(r.meetingUrl))}：<a href="${esc(r.meetingUrl)}" target="_blank" rel="noopener">${esc(r.meetingUrl)}</a></span>` : ''}
        <div class="row-gap">
          ${r.status === 'pending' ? `<button class="btn primary small" data-st="confirmed" data-id="${r.resId}">承認して確定</button><button class="btn danger small" data-st="rejected" data-id="${r.resId}">お断り</button>` : ''}
          ${r.status === 'confirmed' ? `<button class="btn ghost small" data-st="done" data-id="${r.resId}">利用済みにする</button><button class="btn danger small" data-st="cancelled" data-id="${r.resId}">キャンセル</button>` : ''}
        </div>
      </div>`).join('');
  }

  function bindReservations() {
    $('#resSiteSelect').onchange = () => loadResList().catch((e) => toast(e.message, 'error'));
    $$('[data-res-filter]').forEach((c) => (c.onclick = () => {
      $$('[data-res-filter]').forEach((x) => x.classList.toggle('active', x === c));
      state.resFilter = c.dataset.resFilter; renderResList();
    }));
    $('#resList').onclick = async (e) => {
      const b = e.target.closest('[data-st]'); if (!b) return;
      const r = state.resList.find((x) => x.resId === b.dataset.id);
      if (r) openResStatus(r, b.dataset.st);
    };
    $('#resCsvBtn').onclick = () => {
      if (!state.resList.length) return toast('データがありません');
      const head = ['予約ID', 'プラン', '日付', '開始', '日時（期間・時間枠）', '氏名', 'メール', '電話', '人数', 'メモ', '状態', '受付日時'];
      const rows = state.resList.map((r) => [r.resId, r.planName, r.date, r.startTime, r.when || '', r.name, r.email, r.phone, r.count, r.memo, STATUS_LABEL[r.status] || r.status, r.createdAt]);
      const csv = '\uFEFF' + [head, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = `reservations_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
    };
  }

  /* =========================================================
   * みんなのサイト / 自分の予約
   * ========================================================= */
  async function loadShared() {
    const list = await api('listSharedSites');
    const box = $('#sharedList');
    if (!list.length) { box.innerHTML = '<div class="empty"><div class="big">🌐</div>あなたに公開されている予約サイトはまだありません。</div>'; return; }
    box.innerHTML = list.map((s) => `
      <div class="site-card">
        <div class="cover" style="--c:${esc(s.themeColor)};${s.headerImageUrl ? `background-image:url('${esc(s.headerImageUrl)}')` : ''}"><span class="vis">${VIS_LABEL[s.visibility] || ''}</span></div>
        <div class="body"><h3>${esc(s.title)}</h3><p class="muted small">${esc(s.catchCopy || '')}</p><p class="muted small">運営：${esc(s.ownerName)}</p></div>
        <div class="actions"><button class="btn primary small" data-open="${s.siteId}">予約サイトを見る</button></div>
      </div>`).join('');
    box.onclick = (e) => { const b = e.target.closest('[data-open]'); if (b) { history.pushState(null, '', '?site=' + b.dataset.open); showPublic(b.dataset.open); } };
  }

  async function loadMyRes() {
    const list = await api('myReservations');
    const box = $('#myResList');
    if (!list.length) { box.innerHTML = '<div class="empty">予約はまだありません。</div>'; return; }
    box.innerHTML = list.map((r) => `
      <div class="res-item">
        <div class="top"><b>${esc(r.siteTitle)}</b><span class="status ${r.status}">${STATUS_LABEL[r.status] || r.status}</span></div>
        <span class="small">${esc(r.planName)} ／ ${esc(r.when || (fmtDate(r.date) + ' ' + r.startTime))} ／ ${r.count}名</span>
        <div class="row-gap">
          <button class="btn ghost small" data-open="${r.siteId}">サイトを見る</button>
          ${['pending', 'confirmed'].includes(r.status) ? `<button class="btn danger small" data-cancel="${r.resId}">キャンセル</button>` : ''}
        </div>
      </div>`).join('');
    box.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.open) { history.pushState(null, '', '?site=' + b.dataset.open); showPublic(b.dataset.open); }
      if (b.dataset.cancel && confirm('この予約をキャンセルしますか？')) {
        try { await api('cancelMyReservation', { resId: b.dataset.cancel }); toast('キャンセルしました', 'ok'); loadMyRes(); } catch (err) { toast(err.message, 'error'); }
      }
    };
  }

  /* =========================================================
   * 設定（Geminiモード・思考レベル・管理者）
   * ========================================================= */
  async function loadSettings() {
    try { const u = await api('me', {}, { silent: true }); saveSession('', u); applyBrand(u.brand); } catch (e) { /* 取得できなくても続行 */ }
    fillBrandForm(state.user?.brand || {});
    fillOpForm(state.user?.profile || {});
    const g = geminiPrefs();
    const unlocked = !!state.user?.carbonUnlocked;
    const carbon = $('#carbonItem');
    carbon.classList.toggle('locked', !unlocked);
    carbon.querySelector('input').disabled = !unlocked;
    carbon.querySelector('.lock').textContent = unlocked ? '🔓' : '🔒';
    const mode = g.mode === 'carbon' && !unlocked ? 'helium' : g.mode;
    $$('input[name=gmode]').forEach((r) => (r.checked = r.value === mode));
    $$('input[name=glevel]').forEach((r) => (r.checked = r.value === g.level));
    $('#adminCard').classList.toggle('hidden', !state.user?.isAdmin);
    if (state.user?.isAdmin) {
      const a = await api('getAdminSettings', {}, { silent: true });
      $$('[data-mask]').forEach((el) => (el.textContent = a.keys[el.dataset.mask] ? `（登録済：${a.keys[el.dataset.mask]}）` : '（未登録）'));
      const f = $('#adminForm');
      Object.entries(a.models).forEach(([k, v]) => { if (f[k]) f[k].value = v; });
      f.carbonUnlockedForAll.checked = a.carbonUnlockedForAll;
      $('#apiLog').innerHTML = a.recentLog.map((l) => `<div class="${l.status === 'ok' ? '' : 'ng'}"><span>${esc(l.time.slice(5, 16))}</span><span>キー${esc(l.keySlot)}</span><span>${esc(l.purpose)}</span><span>${esc(l.status)}</span></div>`).join('') || '<p class="muted">ログなし</p>';
    }
  }

  /* ---------- ヘッダーの表示（ブランド） ---------- */
  function applyBrand(b) {
    b = b || {};
    const mark = $('#brandLink .brand-mark');
    if (b.logo) { mark.innerHTML = `<img src="${esc(b.logo)}" alt="">`; mark.classList.add('img'); }
    else { mark.textContent = b.mark || '予'; mark.classList.remove('img'); }
    $('#brandLink .brand-name').textContent = b.name || CFG.APP_NAME || 'マイ予約サイト';
  }
  function drawLogoPrev(el, logo, mark) {
    el.innerHTML = logo ? `<img src="${esc(logo)}" alt="">` : esc(mark || '予');
  }
  function fillBrandForm(b) {
    $('#brandName').value = b.name || ''; $('#brandMark').value = b.mark || ''; $('#brandLogo').value = b.logo || '';
    drawLogoPrev($('#brandLogoPrev'), b.logo, b.mark);
  }
  async function saveBrandForm(brand) {
    try {
      const u = await api('saveBrand', { brand }, { loadingText: '保存中…' });
      saveSession('', u); applyBrand(u.brand); fillBrandForm(u.brand);
      toast('ヘッダーの表示を保存しました', 'ok');
    } catch (err) { toast(err.message, 'error'); }
  }

  /* ---------- 運営者紹介 ---------- */
  const OP_KIND = { individual: '個人', company: '会社・法人', group: '団体・サークル' };
  function opLinkRow(l = {}) {
    return `<div class="op-link"><input data-k="label" maxlength="40" placeholder="名前（例：公式サイト、Instagram）" value="${esc(l.label || '')}"><input data-k="url" type="url" placeholder="https://…" value="${esc(l.url || '')}"><button type="button" class="link-btn" data-opdel>削除</button></div>`;
  }
  function fillOpForm(p) {
    const f = $('#opForm');
    ['name', 'representative', 'title', 'intro', 'phone', 'email', 'address', 'hours', 'qualifications', 'license', 'photo'].forEach((k) => (f[k].value = p[k] || ''));
    $$('#opForm input[name=kind]').forEach((r) => (r.checked = r.value === (p.kind || 'individual')));
    drawLogoPrev($('#opPhotoPrev'), p.photo, '👤');
    $('#opLinks').innerHTML = (p.links || []).map(opLinkRow).join('');
    opKindLabel();
  }
  function opKindLabel() {
    const k = ($$('#opForm input[name=kind]').find((r) => r.checked) || {}).value;
    $('#opNameLabel').textContent = k === 'company' ? '会社名・法人名' : k === 'group' ? '団体名・サークル名' : '運営者名（屋号・ニックネーム）';
  }
  function collectOp() {
    const f = $('#opForm');
    const o = { kind: ($$('#opForm input[name=kind]').find((r) => r.checked) || {}).value || 'individual' };
    ['name', 'representative', 'title', 'intro', 'phone', 'email', 'address', 'hours', 'qualifications', 'license', 'photo'].forEach((k) => (o[k] = f[k].value.trim()));
    o.links = $$('#opLinks .op-link').map((r) => ({ label: r.querySelector('[data-k=label]').value.trim(), url: r.querySelector('[data-k=url]').value.trim() })).filter((l) => l.url);
    return o;
  }

  /** 公開ページの運営者紹介ブロック */
  function operatorHtml(o) {
    if (!o) return '';
    const quals = String(o.qualifications || '').split('\n').map((x) => x.trim()).filter(Boolean);
    const row = (icon, label, v, html) => (v ? `<div class="op-row"><span class="op-k">${icon} ${label}</span><span class="op-v">${html || esc(v)}</span></div>` : '');
    return `<div class="pub-section"><h2>運営者紹介</h2>
      <div class="op-card">
        <div class="op-top">
          ${o.photo ? `<img class="op-photo" src="${esc(o.photo)}" alt="">` : `<div class="op-photo none">${o.kind === 'company' ? '🏢' : o.kind === 'group' ? '👥' : '👤'}</div>`}
          <div><span class="op-kind">${OP_KIND[o.kind] || '個人'}</span><h3>${esc(o.name)}</h3>
            ${o.representative ? `<p class="muted small">${o.title ? esc(o.title) + '　' : ''}${esc(o.representative)}</p>` : (o.title ? `<p class="muted small">${esc(o.title)}</p>` : '')}</div>
        </div>
        ${o.intro ? `<p class="pub-desc">${esc(o.intro)}</p>` : ''}
        <div class="op-rows">
          ${row('📞', '電話', o.phone, `<a href="tel:${esc(o.phone.replace(/[^\d+]/g, ''))}">${esc(o.phone)}</a>`)}
          ${row('✉️', 'メール', o.email, `<a href="mailto:${esc(o.email)}">${esc(o.email)}</a>`)}
          ${row('🕘', '受付時間', o.hours)}
          ${row('📍', '所在地', o.address)}
          ${quals.length ? row('🎓', '資格・実績', 'x', `<ul class="op-quals">${quals.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>`) : ''}
          ${row('📄', '許可・登録', o.license)}
        </div>
        ${(o.links || []).length ? `<div class="op-links">${o.links.map((l) => `<a class="btn ghost small" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(l.label || l.url.replace(/^https:\/\//, '').slice(0, 30))}</a>`).join('')}</div>` : ''}
      </div></div>`;
  }

  function bindSettings() {
    // ヘッダーの表示
    $('#brandLogoBtn').onclick = async () => {
      const r = await pickImage({ title: 'ロゴ画像を選ぶ', current: $('#brandLogo').value });
      if (r === null) return;
      $('#brandLogo').value = r ? r.url : '';
      drawLogoPrev($('#brandLogoPrev'), r ? (r.dataUrl || r.url) : '', $('#brandMark').value);
    };
    $('#brandLogoClear').onclick = () => { $('#brandLogo').value = ''; drawLogoPrev($('#brandLogoPrev'), '', $('#brandMark').value); };
    $('#brandMark').oninput = () => { if (!$('#brandLogo').value) drawLogoPrev($('#brandLogoPrev'), '', $('#brandMark').value); };
    $('#brandSave').onclick = () => saveBrandForm({ name: $('#brandName').value.trim(), mark: $('#brandMark').value.trim(), logo: $('#brandLogo').value });
    $('#brandReset').onclick = () => { if (confirm('ヘッダーの表示を「マイ予約サイト」に戻しますか？')) saveBrandForm({ name: '', mark: '', logo: '' }); };
    // 運営者紹介
    $$('#opForm input[name=kind]').forEach((r) => r.addEventListener('change', opKindLabel));
    $('#opPhotoBtn').onclick = async () => {
      const f = $('#opForm');
      const r = await pickImage({ title: '運営者の写真・ロゴ', current: f.photo.value });
      if (r === null) return;
      f.photo.value = r ? r.url : ''; drawLogoPrev($('#opPhotoPrev'), r ? (r.dataUrl || r.url) : '', '👤');
    };
    $('#opPhotoClear').onclick = () => { $('#opForm').photo.value = ''; drawLogoPrev($('#opPhotoPrev'), '', '👤'); };
    $('#opLinkAdd').onclick = () => {
      if ($$('#opLinks .op-link').length >= 8) { toast('リンクは8件までです', 'error'); return; }
      $('#opLinks').insertAdjacentHTML('beforeend', opLinkRow());
    };
    $('#opLinks').onclick = (e) => { if (e.target.closest('[data-opdel]')) e.target.closest('.op-link').remove(); };
    $('#opAiIntro').onclick = async () => {
      const o = collectOp();
      if (!o.intro && !o.name) { toast('名前か紹介文のメモを入力してください', 'error'); return; }
      try {
        const r = await api('aiWrite', { kind: 'profile', text: o.intro, context: [OP_KIND[o.kind], o.name, o.title, o.qualifications].filter(Boolean).join(' / '), gemini: geminiPrefs() }, { loadingText: 'AIが作成中…' });
        $('#opIntro').value = r.text; toast('紹介文を整えました。内容を確認してください', 'ok');
      } catch (err) { toast(err.message, 'error'); }
    };
    $('#opPreview').onclick = () => {
      const o = collectOp(); if (!o.name) o.name = state.user?.nickname || '';
      openModal(`<h2>👀 公開ページでの表示</h2>${operatorHtml(o) || '<p class="muted">まだ内容がありません。</p>'}`);
    };
    $('#opForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (voice.active) voice.stop();
      const o = collectOp();
      const bad = o.links.find((l) => !/^https:\/\//.test(l.url));
      if (bad) { toast('リンクは https:// から始まるURLを入力してください', 'error'); return; }
      try {
        const u = await api('saveOperatorProfile', { profile: o }, { loadingText: '保存中…' });
        saveSession('', u); fillOpForm(u.profile || {});
        toast('運営者紹介を保存しました', 'ok');
      } catch (err) { toast(err.message, 'error'); }
    });

    $$('input[name=gmode]').forEach((r) => r.addEventListener('change', () => { localStorage.setItem(LS.gmode, r.value); toast('モードを変更しました', 'ok'); }));
    $$('input[name=glevel]').forEach((r) => r.addEventListener('change', () => { localStorage.setItem(LS.glevel, r.value); toast('思考レベルを変更しました', 'ok'); }));
    $('#carbonItem').addEventListener('click', () => { if (!state.user?.carbonUnlocked) toast('🔒 Carbonモードは管理者が開放すると利用できます'); });
    $('#adminForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const settings = {};
      ['GEMINI_API_KEY_1', 'GEMINI_API_KEY_2', 'GEMINI_API_KEY_3'].forEach((k) => { if (f[k].value.trim()) settings[k] = f[k].value.trim(); });
      ['GEMINI_MODEL', 'MODEL_HELIUM', 'MODEL_NEON', 'MODEL_CARBON', 'TTS_MODEL', 'TTS_VOICE'].forEach((k) => (settings[k] = f[k].value.trim()));
      settings.carbonUnlockedForAll = f.carbonUnlockedForAll.checked;
      try {
        await api('saveAdminSettings', { settings });
        ['GEMINI_API_KEY_1', 'GEMINI_API_KEY_2', 'GEMINI_API_KEY_3'].forEach((k) => (f[k].value = ''));
        const me = await api('me', {}, { silent: true }); saveSession(null, me);
        toast('保存しました', 'ok'); loadSettings();
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#logoutBtn').onclick = async () => {
      try { await api('logout', {}, { silent: true }); } catch (e) { }
      clearSession(); showAuth(); toast('ログアウトしました');
    };
  }

  /* =========================================================
   * 公開予約ページ
   * ========================================================= */
  async function showPublic(siteId) {
    showView('public');
    $('#topnav').classList.toggle('hidden', !(state.token && state.user && !state.user.mustChange));
    const box = $('#publicSite');
    box.innerHTML = '<p class="muted">読み込み中…</p>';
    try {
      const d = await api('getSite', { siteId });
      if (d.needLogin) {
        box.innerHTML = `<div class="card" style="text-align:center"><div style="font-size:3rem">🔐</div><h2>${esc(d.title)}</h2>
          <p>この予約サイトは${d.visibility === 'selected' ? '招待された会員' : '登録会員'}のみ閲覧できます。</p>
          <button class="btn primary" id="pubLogin">ログイン / 会員登録</button></div>`;
        $('#pubLogin').onclick = () => { sessionStorage.setItem(LS.returnSite, siteId); history.pushState(null, '', './'); showAuth(); };
        return;
      }
      // 「PC・スマホでの見え方」確認用（?pv=1）は、お客様と同じ表示にする
      if (new URLSearchParams(location.search).get('pv')) { d.isOwner = false; document.body.classList.add('pv'); }
      state.publicData = d;
      renderPublic(d);
    } catch (e) {
      box.innerHTML = `<div class="card" style="text-align:center"><div style="font-size:3rem">🙅</div><p>${esc(e.message)}</p>
        ${state.token ? '' : '<button class="btn primary" id="pubLogin2">ログインして見る</button>'}</div>`;
      $('#pubLogin2')?.addEventListener('click', () => { sessionStorage.setItem(LS.returnSite, siteId); history.pushState(null, '', './'); showAuth(); });
    }
  }

  function renderPublic(d) {
    const s = d.site;
    const t = TEMPLATES[s.industry] || TEMPLATES.other;
    document.documentElement.style.setProperty('--site', s.themeColor || '#22a06b');
    document.title = s.title + '｜ネット予約';
    applyBrand(d.brand && (d.brand.name || d.brand.mark || d.brand.logo) ? d.brand : null);
    const gallery = Array.isArray(s.gallery) ? s.gallery : [];
    const dated = d.plans.filter((p) => p.date);
    const calOn = s.calendarMode !== 'off' && dated.length > 0;
    if (!calOn) state.pub.mode = 'list';
    else if (state.pub.siteId !== s.siteId) state.pub.mode = ['week', 'calendar', 'day', 'list'].includes(s.calendarMode) ? s.calendarMode : 'week';
    if (state.pub.siteId !== s.siteId) {
      state.pub.siteId = s.siteId; state.pub.month = ''; state.pub.date = '';
    }
    const box = $('#publicSite');
    box.innerHTML = `
      ${d.isOwner ? `<div class="owner-bar"><span>👀 運営者プレビュー（公開範囲：${VIS_LABEL[s.visibility]}）　画像の上の🖼️ボタンで写真を差し替えできます</span><button class="btn ghost small" id="backEdit">編集に戻る</button></div>` : ''}
      ${heroHtml(s, t, d.isOwner)}
      <div class="pub-toolbar">
        ${s.narrationFileId ? `<button class="btn ghost small" id="pubNarration">🔊 紹介を聞く</button>` : ''}
        <button class="btn line small" id="pubLine">LINEで送る</button>
        <button class="btn ghost small" id="pubCopy">URLをコピー</button>
        <button class="btn ghost small" id="pubShare">共有</button>
      </div>
      <audio id="pubAudio" controls class="hidden block-audio"></audio>
      ${s.description ? `<div class="pub-section"><h2>ご案内</h2><p class="pub-desc">${esc(s.description)}</p></div>` : ''}
      ${(gallery.length || d.isOwner) ? `<div class="pub-section"><h2>写真</h2>
        <div class="pub-gallery">${gallery.map((u, i) => `<button class="g" data-g="${i}"><img src="${esc(u)}" alt="写真${i + 1}" loading="lazy"></button>`).join('')}
        ${d.isOwner && gallery.length < 12 ? `<button class="g add" id="galAddPub">＋<br><small>写真を追加</small></button>` : ''}</div>
        ${d.isOwner && !gallery.length ? '<p class="muted small">写真を追加すると、ここにギャラリーとして表示されます（運営者にだけ見えています）。</p>' : ''}</div>` : ''}
      <div class="pub-section">
        <div class="list-head"><h2>ご予約・空き状況（24時間受付）</h2>
          ${calOn ? `<div class="view-bar" id="pubMode">
            <div class="seg icon"><button data-mode="grid" title="カレンダーで見る" aria-label="カレンダー">▦</button><button data-mode="list" title="一覧で見る" aria-label="一覧">☰</button></div>
            <div class="seg" id="pubRange"><button data-mode="calendar">月</button><button data-mode="week">週</button><button data-mode="day">日</button></div>
          </div>` : ''}
        </div>
        ${d.isOwner && d.plans.some((p) => !p.capacity) ? '<p class="owner-hint">💡 定員が0（無制限）の予約枠は「残り○名」が表示されません。予約枠の編集で定員を入れると空き状況が表示されます（このメッセージは運営者にだけ見えています）。</p>' : ''}
        <div id="pubCal"></div>
        <div id="pubFilter"></div>
        <h3 id="pubPlansTitle" class="plans-title hidden"></h3>
        <div class="pub-plans" id="pubPlans"></div>
        <div id="pubFree"></div>
      </div>
      ${(s.address || s.mapQuery || s.earthVideoUrl) ? `<div class="pub-section"><h2>アクセス</h2>
        ${s.address ? `<p>📍 ${esc(s.address)}</p>` : ''}
        ${s.earthVideoUrl ? videoEmbed(s.earthVideoUrl) : ''}
        <div class="map-box" style="margin-top:12px">${mapEmbed(s.mapQuery || s.address)}</div></div>` : ''}
      ${s.contact ? `<div class="pub-section"><h2>お問い合わせ</h2><p class="pub-desc">${esc(s.contact)}</p></div>` : ''}
      ${operatorHtml(d.operator)}
      ${d.isOwner && !d.operator && s.showOperator !== 'off' ? '<p class="owner-hint">💡 「設定」→「運営者紹介」で会社・個人の紹介、問い合わせ先、資格、関連ホームページを登録すると、ここに表示されます（運営者にだけ見えています）。</p>' : ''}
      <p class="pub-foot">運営：${esc(d.operator?.name || d.ownerName)}　｜　Powered by ${esc(CFG.APP_NAME || 'マイ予約サイト')}<br>予約に関するお問い合わせ・トラブルは運営者と直接ご相談ください。</p>`;
    renderPubReserve();

    $('#backEdit')?.addEventListener('click', () => { history.pushState(null, '', './'); openEditor(s.siteId); });
    $('#pubLine').onclick = () => shareLine(s);
    $('#pubCopy').onclick = () => copyUrl(siteUrl(s.siteId));
    $('#pubShare').onclick = () => shareNative(s);
    $('#pubNarration')?.addEventListener('click', async () => {
      try { const r = await api('getAudio', { siteId: s.siteId }, { loadingText: '音声を読み込み中…' }); playAudio($('#pubAudio'), r.audioBase64, r.mimeType); }
      catch (err) { toast(err.message, 'error'); }
    });
    $('#pubMode')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mode]'); if (!b) return;
      const m = b.dataset.mode;
      if (m === 'grid') state.pub.mode = state.pub.lastCal || 'week';
      else state.pub.mode = m;
      if (m !== 'list' && m !== 'grid') state.pub.lastCal = m;
      renderPubReserve();
    });
    // ギャラリー（拡大表示）
    $$('.pub-gallery [data-g]').forEach((b) => (b.onclick = () => openLightbox(gallery, Number(b.dataset.g), d.isOwner)));
    // 運営者：画像の差し替え
    if (d.isOwner) {
      $$('[data-hero-pick]').forEach((b) => (b.onclick = async () => {
        const dev = b.dataset.heroPick;
        const cur = dev === 'mobile' ? s.headerImageMobile : s.headerImageUrl;
        const r = await pickImage({ title: dev === 'mobile' ? '📱 スマホ用のトップ画像' : '🖥️ PC用のトップ画像', current: cur });
        if (r === null) return;
        await ownerSetImage({ target: 'header', device: dev, url: r ? r.url : '' });
      }));
      $$('.focus-chips [data-focus]').forEach((b) => (b.onclick = () => ownerSetImage({ target: 'header', device: isPhone() ? 'mobile' : 'pc', focus: b.dataset.focus }, true)));
      $$('[data-hero-layout]').forEach((b) => (b.onclick = () => ownerSetImage({ target: 'header', layout: b.dataset.heroLayout }, true)));
      $('#heroDevPv')?.addEventListener('click', () => openDevicePreview(s.siteId));
      $('#galAddPub')?.addEventListener('click', async () => {
        const r = await pickImage({ title: 'ギャラリーに写真を追加', allowRemove: false });
        if (!r) return;
        await ownerSetImage({ target: 'gallery', gallery: [...gallery, r.url] });
      });
    }
  }

  /** プレビューから予約枠の編集画面へ（今の設定を入れた状態で開く） */
  async function editPlanFromPreview(planId) {
    const siteId = state.publicData.site.siteId;
    history.pushState(null, '', './');
    await openEditor(siteId);
    switchTab('plans');
    const p = state.plans.find((x) => x.planId === planId);
    if (p) setTimeout(() => fillPlanForm(p), 50);
  }

  const isPhone = () => window.matchMedia('(max-width: 640px)').matches;
  /** トップ画像（PC用・スマホ用を画面幅で切り替え） */
  function heroHtml(s, t, owner) {
    const pc = s.headerImageUrl || '', sp = s.headerImageMobile || pc;
    const below = s.heroLayout === 'below' && (pc || sp);
    const fpc = s.headerFocus || 'center', fsp = s.headerFocusMobile || 'center';
    const curFocus = isPhone() ? fsp : fpc;
    const tools = owner && !new URLSearchParams(location.search).get('pv') ? `<div class="img-tools">
        <button class="btn small img-btn" data-hero-pick="pc">🖥️ PC用画像</button>
        <button class="btn small img-btn" data-hero-pick="mobile">📱 スマホ用画像</button>
        ${!below && (pc || sp) ? `<span class="focus-chips" title="今の画面（${isPhone() ? 'スマホ' : 'PC'}）での表示位置">${[['top', '上'], ['center', '中'], ['bottom', '下']].map(([v, l]) => `<button class="${curFocus === v ? 'on' : ''}" data-focus="${v}">${l}</button>`).join('')}</span>` : ''}
        ${pc || sp ? `<span class="focus-chips"><button class="${below ? '' : 'on'}" data-hero-layout="overlay" title="文字を画像に重ねる">重ねる</button><button class="${below ? 'on' : ''}" data-hero-layout="below" title="画像全体を見せて文字は下に">文字は下</button></span>` : ''}
        <button class="btn small img-btn" id="heroDevPv">👀 PC・スマホ確認</button>
      </div>` : '';
    const titleBlock = `<p class="small">${esc(t.label)}</p><h1>${esc(s.title)}</h1>${s.catchCopy ? `<p>${esc(s.catchCopy)}</p>` : ''}`;
    if (below) {
      return `<div class="pub-hero-img">
          ${tools}
          <picture>${s.headerImageMobile ? `<source media="(max-width: 640px)" srcset="${esc(sp)}">` : ''}<img src="${esc(pc || sp)}" alt="${esc(s.title)}"></picture>
        </div>
        <div class="pub-hero-title">${titleBlock}</div>`;
    }
    const css = (u) => (u ? `url('${esc(u).replace(/'/g, '%27')}')` : 'none');
    return `<div class="pub-hero ${pc || sp ? 'has-img' : ''} fpc-${esc(fpc)} fsp-${esc(fsp)}" style="--img-pc:${css(pc)};--img-sp:${css(sp)}">
        ${tools}
        <div class="in">${titleBlock}</div>
      </div>`;
  }

  /** 運営者プレビューから画像を差し替えて再表示 */
  async function ownerSetImage(req, quiet = false) {
    const d = state.publicData;
    try {
      const site = await api('setSiteImage', { siteId: d.site.siteId, ...req }, { loadingText: '画像を更新中…', silent: quiet });
      let plans = d.plans;
      if (req.target === 'plan') plans = (await api('getSite', { siteId: d.site.siteId }, { silent: true })).plans;
      state.publicData = { ...d, site, plans };
      renderPublic(state.publicData);
      if (!quiet) toast('画像を更新しました', 'ok');
    } catch (err) { toast(err.message, 'error'); }
  }

  /** 予約エリア（カレンダー／一覧） */
  function renderPubReserve() {
    const d = state.publicData;
    const visible = d.plans.filter((p) => d.isOwner || p.status !== 'closed');
    const mode = state.pub.mode;
    $$('#pubMode [data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode || (b.dataset.mode === 'grid' && mode !== 'list')));
    $('#pubRange')?.classList.toggle('hidden', mode === 'list');
    const cal = $('#pubCal'), filter = $('#pubFilter'), title = $('#pubPlansTitle'), free = $('#pubFree');
    if (mode === 'week' || mode === 'day') {
      filter.innerHTML = ''; title.classList.add('hidden'); $('#pubPlans').innerHTML = '';
      const today = todayStr();
      if (!state.pub.wstart || state.pub.wstart < today) state.pub.wstart = today;
      const n = mode === 'week' ? 7 : 1;
      const lastDate = Object.keys(plansByDay(visible)).sort().pop() || today;
      renderTimetable(cal, visible, {
        start: state.pub.wstart, days: n, owner: d.isOwner,
        canPrev: state.pub.wstart > today, canNext: addDays(state.pub.wstart, n) <= lastDate,
        onNav: (k) => { state.pub.wstart = k < 0 ? (addDays(state.pub.wstart, -n) < today ? today : addDays(state.pub.wstart, -n)) : addDays(state.pub.wstart, n); renderPubReserve(); },
        onPick: (planId, day, t) => openBooking(planId, day, t)
      });
      const undated = visible.filter((p) => !p.date);
      free.innerHTML = undated.length ? `<h3 class="plans-title">📌 日付指定なしのプラン（いつでも予約）</h3><div class="pub-plans" id="pubFreePlans"></div>` : '';
      if (undated.length) renderPlanCards($('#pubFreePlans'), undated);
      return;
    }
    if (mode === 'calendar') {
      filter.innerHTML = '';
      const dated = visible.filter((p) => p.date);
      if (!state.pub.date) state.pub.date = firstOpenDay(dated);
      if (!state.pub.month) state.pub.month = (state.pub.date || todayStr()).slice(0, 7);
      renderCalendar(cal, visible, {
        month: state.pub.month, selected: state.pub.date, owner: d.isOwner,
        onMonth: (m) => { state.pub.month = m; renderPubReserve(); },
        onPick: (x) => { state.pub.date = x; renderPubReserve(); $('#pubPlansTitle').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      });
      const list = state.pub.date ? dated.filter((p) => (isRange(p) ? availOnDay(p, state.pub.date) : p.date === state.pub.date)) : [];
      title.classList.remove('hidden');
      title.textContent = state.pub.date ? `${fmtDate(state.pub.date)} の予約枠（${list.length}件）` : '日付を選んでください';
      renderPlanCards($('#pubPlans'), list, state.pub.date ? 'この日の予約枠はありません。カレンダーの◎△の日を選んでください。' : '', state.pub.date);
      const undated = visible.filter((p) => !p.date);
      free.innerHTML = undated.length ? `<h3 class="plans-title">📌 日付指定なしのプラン（いつでも予約）</h3><div class="pub-plans" id="pubFreePlans"></div>` : '';
      if (undated.length) renderPlanCards($('#pubFreePlans'), undated);
    } else {
      cal.innerHTML = ''; free.innerHTML = ''; title.classList.add('hidden');
      const dates = [...new Set(visible.filter((p) => p.date && !isRange(p)).map((p) => p.date))].sort();
      const cur = state.pub.listDate || '';
      filter.innerHTML = dates.length > 1 ? `<div class="date-filter"><button class="chip ${cur ? '' : 'active'}" data-d="">すべて</button>${dates.map((x) => `<button class="chip ${cur === x ? 'active' : ''}" data-d="${x}">${fmtDate(x)}</button>`).join('')}</div>` : '';
      $$('#pubFilter .chip').forEach((c) => (c.onclick = () => { state.pub.listDate = c.dataset.d; renderPubReserve(); }));
      renderPlanCards($('#pubPlans'), visible.filter((p) => !cur || p.date === cur || (isRange(p) && availOnDay(p, cur))), undefined, cur);
    }
  }

  function renderPlanCards(box, plans, emptyText = '現在受付中の予約枠はありません。', day = '') {
    const d = state.publicData;
    if (!plans.length) { box.innerHTML = emptyText ? `<p class="muted">${emptyText}</p>` : ''; return; }
    const t = TEMPLATES[d.site.industry] || TEMPLATES.other;
    box.innerHTML = plans.map((p) => {
      const a = (isRange(p) && day) ? (availOnDay(p, day) || availOf(p)) : availOf(p);
      const extra = t.fields.map((f) => (p.extra?.[f.key] ? `<span class="meta">${esc(f.label)}：${esc(p.extra[f.key])}</span>` : '')).join('');
      return `<div class="pub-plan">
        ${p.imageUrl ? `<div class="pimg"><img src="${esc(p.imageUrl)}" alt="" loading="lazy">${d.isOwner ? `<button class="btn small img-btn" data-pimg="${p.planId}">🖼️ 変更</button>` : ''}</div>`
          : (d.isOwner ? `<button class="pimg-add" data-pimg="${p.planId}">🖼️ 写真を設定</button>` : '')}
        ${d.isOwner ? `<button class="btn ghost small owner-edit" data-pedit-pub="${p.planId}">✏️ この予約枠を編集（今の設定を表示）</button>` : ''}
        <div class="b">
          <b>${esc(p.name)}</b>
          ${BT_BADGE[p.bookingType] ? `<span class="bt-badge">${BT_BADGE[p.bookingType]}</span>` : ''}${planApproval(p, d.site) ? '<span class="bt-badge appr">✋ 承認制（仮予約）</span>' : ''}${p.online ? '<span class="bt-badge online">🎥 オンライン参加（URLは確定メールでお知らせ）</span>' : ''}
          <span class="meta">📅 ${esc(planWhen(p))}${!isRange(p) && p.durationMin ? ` ／ ⏱ ${p.durationMin}分` : ''}</span>
          ${acceptText(p) ? `<span class="meta">🕘 ${esc(acceptText(p))}</span>` : ''}
          ${extra}
          <span class="price">${priceText(p)}</span>
          <div class="avail-line"><span class="avail ${a.cls}">${a.mark} ${a.label}</span>${seatBar(p, d.isOwner)}</div>
          ${p.description ? `<span class="meta" style="white-space:pre-wrap">${esc(p.description)}</span>` : ''}
          <button class="btn" data-book="${p.planId}" data-day="${isRange(p) ? day : ''}" ${a.full ? 'disabled' : ''}>${a.full ? '予約できません' : (isRange(p) ? (p.bookingType === 'stay' ? '日程を選んで予約' : '時間を選んで予約') : '予約する')}</button>
        </div></div>`;
    }).join('');
    box.onclick = async (e) => {
      const ed = e.target.closest('[data-pedit-pub]');
      if (ed) { editPlanFromPreview(ed.dataset.peditPub); return; }
      const im = e.target.closest('[data-pimg]');
      if (im) {
        const p = d.plans.find((x) => x.planId === im.dataset.pimg);
        const r = await pickImage({ title: `「${p.name}」の写真`, current: p.imageUrl });
        if (r === null) return;
        await ownerSetImage({ target: 'plan', planId: p.planId, url: r ? r.url : '' });
        return;
      }
      const b = e.target.closest('[data-book]'); if (b) openBooking(b.dataset.book, b.dataset.day || '');
    };
  }

  /* ---------- 空き状況 ---------- */
  const todayStr = () => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

  /* ---------- 日付・時間ヘルパー ---------- */
  const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const addDays = (ds, n) => { const x = new Date(ds + 'T00:00:00'); x.setDate(x.getDate() + n); return ymd(x); };
  const nightsBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
  const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
  const fromMin = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  const nowMin = () => { const x = new Date(); return x.getHours() * 60 + x.getMinutes(); };
  const isRange = (p) => p.bookingType === 'stay' || p.bookingType === 'slot';
  const slotLen = (p) => 60 / (Number(p.slotsPerHour) || 1);
  const closedOn = (p, ds) => String(p.closedWeekdays || '').split(',').includes(String(new Date(ds + 'T00:00:00').getDay()));
  const lastDay = (p) => p.endDate || p.date;
  const BT_BADGE = { stay: '🛏️ 期間予約', slot: '⏱️ 時間枠予約' };
  const RANKS = [
    { cls: 'stop', mark: '－', label: '受付なし', full: true, rank: 0 },
    { cls: 'full', mark: '✕', label: '満員', full: true, rank: 1 },
    { cls: 'few', mark: '△', label: '残りわずか', full: false, rank: 2 },
    { cls: 'ok', mark: '◎', label: '空きあり', full: false, rank: 3 }
  ];
  // 定員が少ない（2以下）ときは、空きがあれば◎。3以上で残り2割以下なら△
  const rankByLeft = (left, cap) => (left === Infinity ? 3 : left <= 0 ? 1 : cap >= 3 && left <= Math.max(1, Math.ceil(cap * 0.2)) ? 2 : 3);

  /** 予約枠の日時の表示 */
  function planWhen(p) {
    const cw = String(p.closedWeekdays || '').split(',').filter(Boolean).map((x) => wd[x]).join('・');
    const closed = cw ? `（定休：${cw}）` : '';
    if (p.bookingType === 'stay') {
      const nights = (p.minUnits > 1 ? `${p.minUnits}泊〜` : '') + (p.maxUnits ? `最長${p.maxUnits}泊` : '');
      return `${fmtDate(p.date)}〜${fmtDate(p.endDate)} の宿泊${nights ? '・' + nights : ''}${p.startTime ? `・IN ${p.startTime}` : ''}${p.endTime ? `／OUT ${p.endTime}` : ''}${closed}`;
    }
    if (p.bookingType === 'slot') {
      return `${fmtDate(p.date)}${p.endDate && p.endDate !== p.date ? '〜' + fmtDate(p.endDate) : ''} ${p.startTime}〜${p.endTime}・${slotLen(p)}分単位${p.maxUnits ? `（最長${p.maxUnits * slotLen(p)}分）` : ''}${closed}`;
    }
    if (p.date && p.endDate && p.endDate !== p.date) return `${fmtDate(p.date)} ${p.startTime || ''}〜${fmtDate(p.endDate)} ${p.endTime || ''}`.replace(/\s+〜/, '〜').trim();
    return `${fmtDate(p.date)} ${fmtTime(p)}`.trim();
  }
  function priceText(p) {
    if (!p.price) return yen(p.price);
    if (p.bookingType === 'stay') return `${yen(p.price)} <small>／1泊</small>`;
    if (p.bookingType === 'slot') return `${yen(p.price)} <small>／${slotLen(p)}分</small>`;
    return yen(p.price);
  }

  /** 期間・時間枠の予約枠が受け付ける日（今日以降、定休日を除く） */
  function planDays(p, limit = 370) {
    if (!isRange(p)) return p.date ? [p.date] : [];
    const out = [], today = todayStr();
    for (let d = p.date > today ? p.date : today; d <= lastDay(p) && out.length < limit; d = addDays(d, 1)) if (!closedOn(p, d)) out.push(d);
    return out;
  }
  function offered(p, ds) { return isRange(p) && ds >= p.date && ds <= lastDay(p) && ds >= todayStr() && !closedOn(p, ds); }
  const leftOf = (p, key) => Math.min(p.capacity ? Math.max(0, p.capacity - ((p.usage || {})[key] || 0)) : Infinity,
    p.maxTotal ? (p.totalLeft ?? Infinity) : Infinity); // 受付人数の上限（合計）も考慮
  function slotTimes(p) {
    const L = slotLen(p), a = toMin(p.startTime), b = toMin(p.endTime), o = [];
    for (let t = a; t + L <= b; t += L) o.push(fromMin(t));
    return o;
  }
  function slotsOn(p, ds) {
    const now = ds === todayStr() ? nowMin() : -1;
    const tl = p.maxTotal ? (p.totalLeft ?? Infinity) : Infinity;
    return slotTimes(p).map((t) => {
      const past = toMin(t) <= now || pastCutoff(p, ds, t);
      return { t, past, left: past ? 0 : Math.min(leftOf(p, ds + ' ' + t), tl) };
    });
  }

  /** この予約枠の受付方法（予約枠の設定 → サイトの設定） */
  function planApproval(p, site) {
    const m = p.acceptMode || site?.acceptMode || (state.site && $('#siteAccept') ? $('#siteAccept').value : 'instant');
    return m === 'approval';
  }

  /** 受付期間・締切の説明 */
  function acceptText(p) {
    const dt = (v) => (v ? `${fmtDate(v.slice(0, 10))} ${v.slice(11, 16)}` : '');
    const a = [];
    if (p.acceptFrom || p.acceptUntil) a.push(`受付 ${dt(p.acceptFrom) || '今から'}〜${dt(p.acceptUntil) || ''}`);
    if (p.cutoffHours) a.push(`開始の${p.cutoffHours % 24 === 0 ? p.cutoffHours / 24 + '日' : p.cutoffHours + '時間'}前に締切`);
    if (p.maxTotal) a.push(`受付人数 上限${p.maxTotal}（残り${p.totalLeft ?? Math.max(0, p.maxTotal - (p.reserved || 0))}）`);
    return a.join(' ／ ');
  }
  /** 開始時刻が締切（○時間前）を過ぎているか */
  const pastCutoff = (p, ds, hm) => Date.now() > new Date(`${ds}T${hm || '00:00'}:00`).getTime() - (p.cutoffHours || 0) * 3600000;
  const STOP_RANK = (p) => ({ ...(p.autoStop.code === 'full' ? RANKS[1] : RANKS[0]), label: p.autoStop.label, full: true });

  /** ある日の空き状況（その日に受け付けていなければ null） */
  function availOnDay(p, ds) {
    if (!isRange(p)) return p.date === ds ? availOf(p) : null;
    if (!offered(p, ds)) return null;
    if (p.status === 'closed') return { ...RANKS[0], label: '受付停止中' };
    if (p.autoStop) return STOP_RANK(p);
    if (p.bookingType === 'stay') {
      if (pastCutoff(p, ds, p.startTime || '23:59')) return { ...RANKS[0], label: '締切済み' };
      const left = Math.min(leftOf(p, ds), p.maxTotal ? (p.totalLeft ?? Infinity) : Infinity);
      const r = RANKS[rankByLeft(left, p.capacity)];
      return { ...r, label: left === Infinity ? 'この日の宿泊：空きあり' : left <= 0 ? 'この日は満室' : `この日の宿泊：残り${left}` };
    }
    const sl = slotsOn(p, ds), open = sl.filter((x) => x.left > 0);
    if (!sl.length) return null;
    const best = Math.max(...sl.filter((x) => !x.past).map((x) => rankByLeft(x.left, p.capacity)), 0);
    const r = RANKS[open.length ? best : (sl.every((x) => x.past) ? 0 : 1)];
    return { ...r, label: open.length ? `空き ${open.length}/${sl.length}枠` : (sl.every((x) => x.past) ? '受付終了' : '満員') };
  }

  /** 予約枠1件の空き状況（全体） */
  function availOf(p) {
    if (p.status === 'closed') return { ...RANKS[0], label: '受付停止中' };
    if (p.autoStop) return STOP_RANK(p);
    if (isRange(p)) {
      const days = planDays(p, 120);
      if (!days.length) return { ...RANKS[0], label: '受付期間外' };
      let best = 0, openDays = 0;
      days.forEach((ds) => { const a = availOnDay(p, ds); if (a) { best = Math.max(best, a.rank); if (a.rank >= 2) openDays++; } });
      const r = RANKS[best];
      return { ...r, label: best >= 2 ? `空きのある日：${openDays}日` : (p.bookingType === 'stay' ? '満室' : '満員') };
    }
    if (p.date && p.date < todayStr()) return { ...RANKS[0], label: '受付終了' };
    if (p.remaining === null || p.remaining === undefined) return { ...RANKS[3], label: '受付中' };
    if (p.remaining <= 0) return { ...RANKS[1] };
    if (p.capacity >= 3 && p.remaining <= Math.max(1, Math.ceil(p.capacity * 0.2))) return { ...RANKS[2], label: `残りわずか（あと${p.remaining}名）` };
    return { ...RANKS[3], label: `空きあり（あと${p.remaining}名）` };
  }

  /** 席の埋まり具合バー（定員なしは運営者にだけ予約数を表示） */
  function seatBar(p, owner) {
    if (isRange(p)) return owner ? `<span class="seat"><span class="muted small">予約 ${p.reserved || 0}件分</span></span>` : '';
    if (!p.capacity) return owner ? `<span class="seat"><span class="muted small">予約 ${p.reserved || 0}名／定員なし</span></span>` : '';
    const pct = Math.min(100, Math.round(((p.reserved || 0) / p.capacity) * 100));
    return `<span class="seat"><span class="bar"><i style="width:${pct}%"></i></span><span class="small">${p.reserved || 0}/${p.capacity}名</span></span>`;
  }

  /** その日の予約人数（運営者向け） */
  function reservedOn(p, ds) {
    if (!isRange(p)) return p.date === ds ? (p.reserved || 0) : 0;
    const u = p.usage || {};
    if (p.bookingType === 'stay') return u[ds] || 0;
    return Object.keys(u).filter((k) => k.startsWith(ds + ' ')).reduce((n, k) => n + u[k], 0);
  }

  /** 日付→その日に受け付けている予約枠 */
  function plansByDay(plans) {
    const m = {};
    plans.forEach((p) => (isRange(p) ? planDays(p, 200) : (p.date ? [p.date] : [])).forEach((d) => (m[d] = m[d] || []).push(p)));
    return m;
  }
  function firstOpenDay(plans) {
    const m = plansByDay(plans), today = todayStr();
    const days = Object.keys(m).filter((d) => d >= today).sort();
    return days.find((d) => m[d].some((p) => (availOnDay(p, d) || { rank: 0 }).rank >= 2)) || days[0] || '';
  }

  /* ---------- 返信メール ---------- */
  const MAIL_VARS = ['お名前', 'サイト名', 'プラン', '日時', '人数', '料金', '予約番号', 'ビデオ通話', 'メッセージ', '問い合わせ先', '注意事項'];
  const meetName = (u) => (/zoom\.us/.test(u) ? 'Zoom' : /meet\.google\.com/.test(u) ? 'Google Meet' : /teams\.(microsoft|live)\.com/.test(u) ? 'Microsoft Teams' : /webex\.com/.test(u) ? 'Webex' : 'ビデオ通話');

  function initMailEditor() {
    state.mailKind = 'confirmed';
    state.mails = JSON.parse(JSON.stringify(state.site?.mails || {}));
    $$('#mailKinds [data-mk]').forEach((c) => c.classList.toggle('active', c.dataset.mk === 'confirmed'));
    showMailKind();
  }
  function mailDefault(k) { return (state.mailDefaults || {})[k] || { subject: '', body: '' }; }
  function showMailKind() {
    const k = state.mailKind;
    const t = state.mails[k] || mailDefault(k);
    $('#mailSubject').value = t.subject || ''; $('#mailBody').value = t.body || '';
    $('#mailMeetNote').classList.toggle('hidden', !(k === 'confirmed' || k === 'done'));
    $$('#mailKinds [data-mk]').forEach((c) => c.classList.toggle('custom', !!state.mails[c.dataset.mk]));
  }
  function keepMailKind() {
    const k = state.mailKind, d = mailDefault(k);
    const sub = $('#mailSubject').value, body = $('#mailBody').value;
    if (sub === d.subject && body === d.body) delete state.mails[k]; else state.mails[k] = { subject: sub, body };
  }
  /** 差し込み文字を見本の値で置き換え（プレビュー用） */
  function sampleMail(t, k) {
    const s = state.site || {};
    const p = state.plans?.find((x) => x.meetingUrl) || state.plans?.[0] || { name: 'サンプルプラン' };
    const meet = (k === 'confirmed' || k === 'done') ? (p.meetingUrl ? `■オンライン参加（${meetName(p.meetingUrl)}）\n参加URL：${p.meetingUrl}${p.meetingInfo ? '\n' + p.meetingInfo : ''}\n※このURLはご予約いただいた方専用です。他の方への共有はお控えください。` : '（オンラインの予約枠のときだけ、ここに参加URLが入ります）') : '';
    const v = { お名前: '山田 花子', サイト名: s.title || '', プラン: p.name, 日時: planWhen(p) || '1/10(日) 14:00〜16:00', 人数: '2', 料金: p.price ? `料金の目安：${(p.price * 2).toLocaleString()}円` : '',
      予約番号: 'R0123ABCD', ビデオ通話: meet, メッセージ: '（予約管理で送るときに書く一言がここに入ります）', 問い合わせ先: state.mailContact || '■お問い合わせ先（予約サイト運営者）', 注意事項: s.notice ? '■注意事項\n' + s.notice : '' };
    const fill = (x) => String(x || '').replace(/\{([^{}]{1,10})\}/g, (a, key) => (key in v ? v[key] : a));
    let body = fill(t.body);
    if (meet && !String(t.body).includes('{ビデオ通話}') && p.meetingUrl) body += '\n\n' + meet;
    if (!String(t.body).includes('{問い合わせ先}')) body += '\n\n' + v.問い合わせ先;
    if (state.mailNoreply) body += '\n\n' + state.mailNoreply;
    return { subject: fill(t.subject), body: body.replace(/\n{3,}/g, '\n\n').trim() };
  }
  function insertAtCursor(el, text) {
    const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? el.value.length;
    el.value = el.value.slice(0, a) + text + el.value.slice(b);
    el.focus(); el.selectionStart = el.selectionEnd = a + text.length;
  }
  function bindMailEditor() {
    $('#mailVars').insertAdjacentHTML('beforeend', MAIL_VARS.map((v) => `<button type="button" class="chip" data-var="${v}">{${v}}</button>`).join(''));
    let lastField = $('#mailBody');
    ['#mailSubject', '#mailBody'].forEach((id) => $(id).addEventListener('focus', () => (lastField = $(id))));
    $('#mailVars').onclick = (e) => { const b = e.target.closest('[data-var]'); if (b) insertAtCursor(lastField, `{${b.dataset.var}}`); };
    $('#mailKinds').onclick = (e) => {
      const b = e.target.closest('[data-mk]'); if (!b) return;
      keepMailKind(); state.mailKind = b.dataset.mk;
      $$('#mailKinds [data-mk]').forEach((c) => c.classList.toggle('active', c === b));
      showMailKind();
    };
    $('#mailResetBtn').onclick = () => { delete state.mails[state.mailKind]; showMailKind(); toast('初期の文面に戻しました（保存で確定）'); };
    $('#mailPreviewBtn').onclick = () => {
      keepMailKind();
      const m = sampleMail({ subject: $('#mailSubject').value, body: $('#mailBody').value }, state.mailKind);
      openModal(`<h2>👀 メールのプレビュー</h2><p class="muted small">見本の値で表示しています。</p>
        <div class="mail-preview"><div class="mp-head"><span class="muted small">差出人：</span>my60smyrules@gmail.com（送信専用）　<span class="muted small">返信先：</span>${esc(state.mailReplyTo || '（運営者紹介にメールを登録すると設定されます）')}<br><span class="muted small">件名：</span><b>${esc(m.subject)}</b></div><pre>${esc(m.body)}</pre></div>`);
    };
    $('#mailAiBtn').onclick = async () => {
      if (!(await ensureSaved())) return;
      try {
        const r = await api('aiMailTemplate', { siteId: state.site.siteId, kind: state.mailKind, tone: $('#mailTone').value, notes: $('#mailNotes').value.trim(), gemini: geminiPrefs() }, { loadingText: 'Geminiが文面を作成中…' });
        $('#mailSubject').value = r.subject; $('#mailBody').value = r.body; keepMailKind(); showMailKind();
        toast('文面を作成しました。内容を確認して「保存」してください', 'ok');
      } catch (err) { toast(err.message, 'error'); }
    };
    $('#mailSaveBtn').onclick = async () => {
      if (!(await ensureSaved())) return;
      if (voice.active) voice.stop();
      keepMailKind();
      try {
        const r = await api('saveMailTemplates', { siteId: state.site.siteId, mails: state.mails }, { loadingText: '保存中…' });
        state.site.mails = r.mails; state.mails = JSON.parse(JSON.stringify(r.mails)); showMailKind();
        toast('返信メールを保存しました', 'ok');
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  /** 予約管理：状態を変えてメールを送る（プレビュー・一言・ビデオ通話URL） */
  function openResStatus(r, status) {
    const label = { confirmed: '承認して確定', rejected: 'お断り', cancelled: 'キャンセル', done: '利用済みにする' }[status] || status;
    const meetOk = status === 'confirmed' || status === 'done';
    openModal(`<h2>${esc(label)}</h2>
      <p><b>${esc(r.planName)}</b><br><span class="muted small">${esc(r.when || '')} ／ ${esc(r.name)} 様 ／ ${r.count}名</span></p>
      <label class="check"><input type="checkbox" id="rsNotify" checked> 予約者にメールで知らせる（${esc(r.email)}）</label>
      <div id="rsMailArea">
        <label>一言メッセージ（{メッセージ} に入ります・任意）
          <div class="voice-field"><textarea id="rsMsg" rows="3" maxlength="2000"></textarea>
          <div class="field-tools"><button type="button" class="btn ghost small mic-btn" data-target="rsMsg">🎙️ 音声入力</button></div></div></label>
        ${meetOk ? `<label>🎥 ビデオ通話URL（この予約だけ変える場合）<input id="rsMeet" type="url" placeholder="${esc(r.meetingUrl || 'https://…（空欄なら予約枠のURL）')}"></label>
          <label>ミーティングID・パスコードなど（この予約だけ）<input id="rsMeetInfo" placeholder="${esc(r.meetingInfo || '空欄なら予約枠の内容')}"></label>` : ''}
        <button type="button" class="btn ghost small" id="rsPreview">👀 送るメールを確認</button>
        <div id="rsPreviewBox"></div>
      </div>
      <button class="btn primary block mt" id="rsGo">${esc(label)}する</button>`);
    const opts = () => ({ resId: r.resId, status, message: $('#rsMsg').value.trim(), meetingUrl: $('#rsMeet')?.value.trim() || '', meetingInfo: $('#rsMeetInfo')?.value.trim() || '' });
    $('#rsNotify').onchange = (e) => $('#rsMailArea').classList.toggle('hidden', !e.target.checked);
    $('#rsPreview').onclick = async () => {
      const o = opts();
      if (o.meetingUrl && !/^https:\/\/\S+$/.test(o.meetingUrl)) { toast('URLは https:// から始めてください', 'error'); return; }
      try {
        const m = await api('previewMail', o, { loadingText: 'メールを作成中…' });
        $('#rsPreviewBox').innerHTML = `<div class="mail-preview"><div class="mp-head"><span class="muted small">宛先：</span>${esc(m.to)}　<span class="muted small">差出人：</span>${esc(m.from)}（送信専用）<br><span class="muted small">返信先：</span>${esc(m.replyTo || '（なし）')}<br><span class="muted small">件名：</span><b>${esc(m.subject)}</b></div><pre>${esc(m.body)}</pre></div>`;
      } catch (err) { toast(err.message, 'error'); }
    };
    $('#rsGo').onclick = async () => {
      const o = opts();
      if (o.meetingUrl && !/^https:\/\/\S+$/.test(o.meetingUrl)) { toast('URLは https:// から始めてください', 'error'); return; }
      if (voice.active) voice.stop();
      try {
        await api('updateReservation', { ...o, notify: $('#rsNotify').checked }, { loadingText: '更新中…' });
        closeModal(); toast($('#rsNotify')?.checked === false ? '更新しました' : '更新して、メールを送りました', 'ok'); await loadResList();
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  /* ---------- 時間割（週・日） ---------- */
  const PLAN_COLORS = ['#e89a3c', '#4a90d9', '#2bb673', '#d9779b', '#8e6bd1', '#d4a800', '#3bb3b3', '#e0564f'];
  /** 同じ名前のプランは同じ色に */
  const planColor = (name) => { let h = 0; for (const c of String(name || '')) h = (h * 31 + c.codePointAt(0)) >>> 0; return PLAN_COLORS[h % PLAN_COLORS.length]; };

  /** その日に予約できるもの（日時指定の回・宿泊・時間枠）を時刻順に */
  function dayItems(plans, ds) {
    const items = [];
    plans.forEach((p) => {
      const color = planColor(p.name);
      if (!isRange(p)) {
        if (p.date !== ds) return;
        const a = availOf(p);
        items.push({ p, color, start: p.startTime || '', end: p.endDate && p.endDate !== p.date ? `${fmtDate(p.endDate)} ${p.endTime || ''}` : (p.endTime || ''),
          a, left: p.remaining ?? (p.maxTotal ? p.totalLeft : null), t: '' });
      } else if (p.bookingType === 'stay') {
        const a = availOnDay(p, ds); if (!a) return;
        const left = leftOf(p, ds);
        items.push({ p, color, start: p.startTime || '', end: '', sub: '宿泊', a, left: left === Infinity ? null : left, t: '' });
      } else {
        if (!offered(p, ds)) return;
        const L = slotLen(p);
        slotsOn(p, ds).forEach((x) => {
          const stop = p.status === 'closed' || p.autoStop;
          const a = stop ? { ...(p.autoStop?.code === 'full' ? RANKS[1] : RANKS[0]), full: true } : x.past ? { ...RANKS[0], full: true } : { ...RANKS[rankByLeft(x.left, p.capacity)], full: x.left <= 0 };
          items.push({ p, color, start: x.t, end: fromMin(toMin(x.t) + L), a, left: x.past || x.left === Infinity ? null : x.left, t: x.t });
        });
      }
    });
    return items.sort((a, b) => (a.start || '00:00').localeCompare(b.start || '00:00') || a.p.name.localeCompare(b.p.name));
  }

  /** 週（7日）・日（1日）の時間割 */
  function renderTimetable(el, plans, { start, days, owner, canPrev, canNext, onNav, onPick }) {
    const list = Array.from({ length: days }, (_, i) => addDays(start, i));
    const jp = (ds) => { const x = new Date(ds + 'T00:00:00'); return `${x.getFullYear()}年${x.getMonth() + 1}月${x.getDate()}日`; };
    const card = (it, ds) => {
      const dis = it.a.full;
      const time = it.start ? `${it.start}${it.end ? '-<br>' + esc(it.end) : ''}` : (it.sub ? '' : '時間自由');
      return `<button type="button" class="tt-card ${it.a.cls} ${dis ? 'dis' : ''}" style="--pc:${it.color}" ${dis ? 'disabled' : ''}
        data-plan="${it.p.planId}" data-day="${ds}" data-t="${it.t}" title="${esc(it.p.name)}：${esc(it.a.label || '')}">
        ${time ? `<span class="tt-time">${time}</span>` : ''}
        ${it.sub ? `<span class="tt-sub">🛏️ ${it.sub}${it.start ? ' IN' + it.start : ''}</span>` : ''}
        <span class="tt-name">${esc(it.p.name)}</span>
        <span class="tt-mk">${it.a.mark}</span>
        ${it.left !== null && it.left !== undefined ? `<span class="tt-left">${it.left}</span>` : ''}
        ${owner && it.p.bookingType !== 'slot' && it.p.reserved ? `<span class="tt-res">予約${it.p.reserved}</span>` : ''}
      </button>`;
    };
    const cols = list.map((ds) => {
      const x = new Date(ds + 'T00:00:00'), w = x.getDay();
      const items = dayItems(plans, ds);
      return `<div class="tt-col ${ds === todayStr() ? 'today' : ''}">
        <div class="tt-head ${w === 0 ? 'sun' : w === 6 ? 'sat' : ''}"><b>${x.getMonth() + 1}/${x.getDate()}</b><small>${wd[w]}</small></div>
        <div class="tt-body">${items.map((it) => card(it, ds)).join('') || (days === 1 ? '<p class="muted small center">この日の予約枠はありません</p>' : '')}</div>
      </div>`;
    }).join('');
    el.innerHTML = `<div class="tt ${days === 1 ? 'one' : ''}">
      <div class="tt-nav">
        <button type="button" class="tt-arrow" data-nav="-1" ${canPrev ? '' : 'disabled'} aria-label="前へ">←</button>
        <b>${days === 1 ? `${jp(start)}（${wd[new Date(start + 'T00:00:00').getDay()]}）` : `${jp(start)} 〜 ${jp(list[list.length - 1])}`}</b>
        <button type="button" class="tt-arrow" data-nav="1" ${canNext ? '' : 'disabled'} aria-label="次へ">→</button>
      </div>
      <div class="tt-grid" style="--days:${days}">${cols}</div>
      <div class="cal-legend">${LEGEND}<span class="muted">数字＝残り</span><span class="muted">カードをタップして予約</span></div>
    </div>`;
    el.querySelector('.tt').onclick = (e) => {
      const n = e.target.closest('[data-nav]'); if (n && !n.disabled) { onNav(Number(n.dataset.nav)); return; }
      const c = e.target.closest('.tt-card'); if (c && !c.disabled) onPick(c.dataset.plan, c.dataset.day, c.dataset.t);
    };
  }

  /** 汎用の月カレンダー */
  function monthGrid(el, { month, minM, maxM, cell, onPick, onMonth, legend = '' }) {
    const today = todayStr();
    const [y, mo] = month.split('-').map(Number);
    const shift = (k) => { const x = new Date(y, mo - 1 + k, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };
    const first = new Date(y, mo - 1, 1).getDay(), days = new Date(y, mo, 0).getDate();
    let cells = '';
    for (let i = 0; i < first; i++) cells += '<div class="cd blank"></div>';
    for (let dd = 1; dd <= days; dd++) {
      const ds = `${month}-${String(dd).padStart(2, '0')}`;
      const c = cell(ds) || {};
      const w = (first + dd - 1) % 7;
      cells += `<button type="button" class="cd ${c.cls || ''} ${ds < today ? 'past' : ''} ${ds === today ? 'today' : ''} ${w === 0 ? 'sun' : w === 6 ? 'sat' : ''}" ${c.enabled ? `data-day="${ds}"` : 'disabled'} title="${esc(c.title || '')}"><span class="n">${dd}</span>${c.html || ''}</button>`;
    }
    el.innerHTML = `<div class="cal">
      <div class="cal-head">
        <button type="button" class="cal-nav" data-shift="-1" ${month <= minM ? 'disabled' : ''} aria-label="前の月">‹</button>
        <b>${y}年${mo}月</b>
        <button type="button" class="cal-nav" data-shift="1" ${month >= maxM ? 'disabled' : ''} aria-label="次の月">›</button>
      </div>
      <div class="cal-grid">${wd.map((w, i) => `<div class="wd ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</div>`).join('')}${cells}</div>
      ${legend ? `<div class="cal-legend">${legend}</div>` : ''}
    </div>`;
    el.querySelector('.cal').onclick = (e) => {
      const n = e.target.closest('[data-shift]'); if (n && !n.disabled) { onMonth(shift(Number(n.dataset.shift))); return; }
      const c = e.target.closest('[data-day]'); if (c) onPick(c.dataset.day);
    };
  }
  const LEGEND = '<span class="ok">◎ 空きあり</span><span class="few">△ 残りわずか</span><span class="full">✕ 満員</span><span class="stop">－ 受付なし</span>';

  /** 空き状況カレンダー（公開ページ・編集画面） */
  function renderCalendar(el, plans, { month, selected, owner, onMonth, onPick }) {
    const today = todayStr();
    const byDate = plansByDay(plans);
    const keys = Object.keys(byDate).sort();
    const m = /^\d{4}-\d{2}$/.test(month || '') ? month : today.slice(0, 7);
    const firstM = (keys[0] || today).slice(0, 7);
    const lastM = (keys[keys.length - 1] || today).slice(0, 7);
    monthGrid(el, {
      month: m,
      minM: owner && firstM < today.slice(0, 7) ? firstM : today.slice(0, 7),
      maxM: lastM > today.slice(0, 7) ? lastM : today.slice(0, 7),
      onMonth, onPick,
      legend: LEGEND + (owner ? '<span class="muted">数字＝予約数（運営者のみ表示）</span>' : ''),
      cell: (ds) => {
        const list = byDate[ds] || [];
        if (!list.length) return null;
        const best = Math.max(...list.map((p) => (availOnDay(p, ds) || { rank: 0 }).rank));
        const a = RANKS[best];
        const reserved = list.reduce((n, p) => n + reservedOn(p, ds), 0);
        return {
          enabled: true, cls: `has ${a.cls} ${ds === selected ? 'sel' : ''}`, title: `${a.label}（${list.length}件）`,
          html: `<span class="mk">${a.mark}</span>${owner ? `<span class="ct">${reserved}</span>` : (list.length > 1 ? `<span class="ct">${list.length}件</span>` : '')}`
        };
      }
    });
  }

  /* ---------- 写真・絵の差し替え ---------- */
  /**
   * 画像選択ダイアログ。戻り値：{url, dataUrl}＝選択／''＝画像を外す／null＝キャンセル
   */
  function pickImage({ title = '画像を選ぶ', current = '', allowRemove = true } = {}) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (done) return; done = true; modalOnClose = null; closeModal(); resolve(v); };
      openModal(`<h2>🖼️ ${esc(title)}</h2>
        ${current ? `<div class="ip-current"><img src="${esc(current)}" alt=""><span class="muted small">現在の画像</span></div>` : ''}
        <div class="row-gap">
          <label class="btn primary file-btn">📷 撮影する<input type="file" accept="image/*" capture="environment" id="ipCam" hidden></label>
          <label class="btn ghost file-btn">📁 端末の写真から選ぶ<input type="file" accept="image/*" id="ipFile" hidden></label>
          ${allowRemove && current ? '<button type="button" class="btn danger small" id="ipRemove">画像を外す</button>' : ''}
        </div>
        <h3 class="mt">📚 これまでにアップロードした写真</h3>
        <div class="ip-lib" id="ipLib"><p class="muted small">読み込み中…</p></div>`);
      modalOnClose = () => { if (!done) { done = true; resolve(null); } };
      const onFile = async (e) => {
        const file = e.target.files[0]; e.target.value = ''; if (!file) return;
        try {
          const img = await resizeImage(file);
          const r = await api('uploadImage', img, { loadingText: '画像をアップロード中…' });
          if (state.imageLib) state.imageLib.unshift({ url: r.url });
          finish({ url: r.url, dataUrl: img.dataUrl });
        } catch (err) { toast(err.message, 'error'); }
      };
      $('#ipCam').onchange = onFile;
      $('#ipFile').onchange = onFile;
      $('#ipRemove')?.addEventListener('click', () => finish(''));
      const showLib = (list) => {
        const lib = $('#ipLib'); if (!lib) return;
        lib.innerHTML = list.length ? list.map((x) => `<button type="button" class="${x.url === current ? 'on' : ''}" data-url="${esc(x.url)}"><img src="${esc(x.url)}" alt="" loading="lazy"></button>`).join('')
          : '<p class="muted small">まだありません。撮影または端末の写真から選んでください。</p>';
        lib.onclick = (e) => { const b = e.target.closest('[data-url]'); if (b) finish({ url: b.dataset.url, dataUrl: '' }); };
      };
      if (state.imageLib) showLib(state.imageLib);
      else api('listMyImages', {}, { silent: true }).then((l) => { state.imageLib = l; if (!done) showLib(l); })
        .catch(() => { const lib = $('#ipLib'); if (lib) lib.innerHTML = '<p class="muted small">写真の一覧を読み込めませんでした。</p>'; });
    });
  }

  /** 編集画面：PC用・スマホ用トップ画像の見え方 */
  function drawHeroPreviews() {
    const s = state.site || {};
    const below = ($$('#heroLayoutRow input').find((r) => r.checked) || {}).value === 'below';
    const loc = state.heroLocal || {};
    const pc = loc.pc || $('#siteHeaderUrl').value, sp = loc.sp || $('#siteHeaderMUrl').value;
    const fpc = ($$('#focusRow input').find((r) => r.checked) || {}).value || 'center';
    const fsp = ($$('#focusRowM input').find((r) => r.checked) || {}).value || 'center';
    const draw = (el, url, focus, fallback) => {
      const u = url || fallback;
      el.classList.toggle('contain', below);
      el.style.backgroundImage = u ? `url('${u.replace(/'/g, '%27')}')` : '';
      el.style.backgroundPosition = `center ${focus}`;
      el.querySelector('span').textContent = u ? (url ? '' : 'PC用と同じ画像') : (fallback === undefined ? '画像なし' : '画像なし');
      el.classList.toggle('has', !!u);
    };
    draw($('#siteHeaderPreview'), pc, fpc);
    draw($('#siteHeaderMPreview'), sp, fsp, pc);
    $('#focusRowM').classList.toggle('hidden', below);
    $('#focusRow').classList.toggle('hidden', below);
    void s;
  }

  /** 公開ページをPC・スマホの大きさで確認 */
  function openDevicePreview(siteId) {
    const url = `${location.origin}${location.pathname}?site=${encodeURIComponent(siteId)}&pv=1`;
    openModal(`<h2>👀 PC・スマホでの見え方</h2>
      <div class="chips" id="dpTabs"><button type="button" class="chip active" data-dp="sp">📱 スマホ</button><button type="button" class="chip" data-dp="pc">🖥️ PC</button></div>
      <div class="dp-stage" id="dpStage"></div>
      <p class="muted small">実際の公開ページを、それぞれの画面幅で表示しています（中を操作することもできます）。</p>`);
    $('#modal').classList.add('wide');
    const show = (k) => {
      $$('#dpTabs [data-dp]').forEach((c) => c.classList.toggle('active', c.dataset.dp === k));
      const w = k === 'sp' ? 390 : 1280, h = k === 'sp' ? 760 : 800;
      const box = $('#dpStage');
      const scale = Math.min(1, (box.clientWidth || 600) / w, (window.innerHeight * 0.62) / h);
      box.innerHTML = `<div class="dp-frame ${k}" style="width:${w * scale}px;height:${h * scale}px"><iframe src="${esc(url)}" style="width:${w}px;height:${h}px;transform:scale(${scale})" title="${k === 'sp' ? 'スマホ' : 'PC'}表示"></iframe></div>`;
    };
    $('#dpTabs').onclick = (e) => { const b = e.target.closest('[data-dp]'); if (b) show(b.dataset.dp); };
    show('sp');
  }

  /** 編集画面：トップ画像・表示位置・ギャラリーの変更（保存済みサイトは即時反映） */
  async function applySiteImage(req, dataUrl) {
    if (req.target === 'header') {
      const sp = req.device === 'mobile';
      if (req.url !== undefined) {
        $(sp ? '#siteHeaderMUrl' : '#siteHeaderUrl').value = req.url;
        state.site[sp ? 'headerImageMobile' : 'headerImageUrl'] = req.url;
        state.heroLocal = { ...(state.heroLocal || {}), [sp ? 'sp' : 'pc']: dataUrl || '' }; // アップロード直後の表示用
      }
      if (req.focus) state.site[sp ? 'headerFocusMobile' : 'headerFocus'] = req.focus;
      if (req.layout) state.site.heroLayout = req.layout;
      drawHeroPreviews();
    }
    if (req.target === 'gallery') { state.site.gallery = req.gallery; renderGalleryEditor(); }
    if (!state.site?.siteId) { toast('「💾 保存」でサイトを作成すると確定します'); return; }
    try {
      await api('setSiteImage', { siteId: state.site.siteId, ...req }, { silent: true });
      toast(req.layout ? '文字の表示を変更しました' : req.focus ? '表示位置を変更しました' : '画像を更新しました', 'ok');
    } catch (err) { toast(err.message, 'error'); }
  }

  function renderGalleryEditor() {
    const g = state.site?.gallery || [];
    const box = $('#galEdit');
    box.innerHTML = g.map((u, i) => `<div class="ge">
        <img src="${esc(u)}" alt="" loading="lazy">
        <div class="ge-tools">
          <button type="button" data-gl="${i}" ${i === 0 ? 'disabled' : ''} title="前へ">◀</button>
          <button type="button" data-gtop="${i}" title="トップ画像にする">★</button>
          <button type="button" data-gr="${i}" ${i === g.length - 1 ? 'disabled' : ''} title="後ろへ">▶</button>
          <button type="button" data-gdel="${i}" title="削除">×</button>
        </div></div>`).join('') +
      (g.length < 12 ? '<button type="button" class="ge add" id="galAdd">＋<br><small>写真を追加</small></button>' : '');
    box.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const list = [...g];
      if (b.id === 'galAdd') {
        const r = await pickImage({ title: 'ギャラリーに写真を追加', allowRemove: false });
        if (!r) return;
        list.push(r.url);
      } else if (b.dataset.gdel !== undefined) list.splice(Number(b.dataset.gdel), 1);
      else if (b.dataset.gl !== undefined) { const i = Number(b.dataset.gl); [list[i - 1], list[i]] = [list[i], list[i - 1]]; }
      else if (b.dataset.gr !== undefined) { const i = Number(b.dataset.gr); [list[i + 1], list[i]] = [list[i], list[i + 1]]; }
      else if (b.dataset.gtop !== undefined) { await applySiteImage({ target: 'header', url: g[Number(b.dataset.gtop)] }); return; }
      else return;
      await applySiteImage({ target: 'gallery', gallery: list });
    };
  }

  /** ギャラリーの拡大表示 */
  function openLightbox(list, i, owner) {
    const show = () => {
      openModal(`<div class="lightbox"><img src="${esc(list[i])}" alt="">
        <div class="row-gap center mt">
          <button class="btn ghost small" id="lbPrev" ${i === 0 ? 'disabled' : ''}>‹ 前へ</button>
          <span class="muted small">${i + 1} / ${list.length}</span>
          <button class="btn ghost small" id="lbNext" ${i === list.length - 1 ? 'disabled' : ''}>次へ ›</button>
        </div>
        ${owner ? `<div class="row-gap center mt"><button class="btn ghost small" id="lbTop">★ トップ画像にする</button><button class="btn danger small" id="lbDel">ギャラリーから外す</button></div>` : ''}</div>`);
      $('#lbPrev').onclick = () => { i--; show(); };
      $('#lbNext').onclick = () => { i++; show(); };
      $('#lbTop')?.addEventListener('click', () => { closeModal(); ownerSetImage({ target: 'header', url: list[i] }); });
      $('#lbDel')?.addEventListener('click', () => { closeModal(); ownerSetImage({ target: 'gallery', gallery: list.filter((_, k) => k !== i) }); });
    };
    show();
  }

  /** 予約フォーム（共通部分） */
  function bookingFormHtml(d, p, max) {
    const me = d.me;
    return `<form id="bookForm">
        <label>お名前 <span class="req">必須</span><input name="name" required maxlength="50" value="${esc(me?.nickname || '')}"></label>
        <label>メールアドレス <span class="req">必須</span><input name="email" type="email" required value="${esc(me?.email || '')}" inputmode="email"></label>
        <label>電話番号<input name="phone" type="tel" maxlength="30" inputmode="tel"></label>
        <label>${p.bookingType === 'stay' ? '人数・部屋数（受付数）' : '人数'}<select name="count" id="bookCount">${Array.from({ length: Math.max(1, Math.min(max, 20)) }, (_, i) => `<option>${i + 1}</option>`).join('')}</select></label>
        <label>ご要望・メモ
          <div class="voice-field"><textarea name="memo" id="bookMemo" rows="3" maxlength="1000"></textarea>
          <div class="field-tools"><button type="button" class="btn ghost small mic-btn" data-target="bookMemo">🎙️ 音声入力</button></div></div>
        </label>
        ${d.site.notice ? `<div class="terms"><b>注意事項</b><p class="pub-desc" style="margin:4px 0 0">${esc(d.site.notice)}</p></div>` : ''}
        <label class="check"><input type="checkbox" name="agree"> 注意事項を確認しました。予約に関するトラブルは予約サイト運営者との当事者間で解決することに同意します</label>
        ${planApproval(p, d.site) ? '<p class="muted small">✋ この予約枠は<b>承認制</b>です。お申し込み後、運営者が確認して確定のご連絡をします。</p>' : ''}
        <button class="btn primary block" type="submit" id="bookSubmit">${planApproval(p, d.site) ? '仮予約を申し込む' : '予約を確定する'}</button>
      </form>`;
  }

  async function submitBooking(f, extra) {
    const d = state.publicData;
    if (!f.agree.checked) { toast('注意事項への同意が必要です', 'error'); return; }
    if (voice.active) voice.stop();
    try {
      const r = await api('reserve', { reservation: { siteId: d.site.siteId, name: f.name.value, email: f.email.value, phone: f.phone.value, count: f.count.value, memo: f.memo.value, agree: true, ...extra } }, { loadingText: '予約を送信中…' });
      openModal(`<div style="text-align:center"><div style="font-size:3rem">🎉</div><h2>${esc(r.message)}</h2><p>確認メールをお送りしました。<br>届かない場合は運営者へお問い合わせください。</p><button class="btn primary block" data-close-modal>閉じる</button></div>`);
      const nd = await api('getSite', { siteId: d.site.siteId }, { silent: true });
      state.publicData = nd; renderPubReserve();
    } catch (err) { toast(err.message, 'error'); }
  }

  function openBooking(planId, day = '', t = '') {
    const d = state.publicData;
    const p = d.plans.find((x) => x.planId === planId);
    if (p.bookingType === 'stay') return openStayBooking(p, day);
    if (p.bookingType === 'slot') return openSlotBooking(p, day, t);
    const max = Math.max(1, Math.min(p.remaining ?? 20, p.maxTotal ? (p.totalLeft ?? 20) : 20));
    openModal(`
      <h2>予約内容の入力</h2>
      <p><b>${esc(p.name)}</b><br><span class="muted">${esc(planWhen(p))} ／ ${priceText(p)}</span></p>
      ${bookingFormHtml(d, p, max)}`);
    $('#bookForm').onsubmit = (e) => { e.preventDefault(); submitBooking(e.target, { planId }); };
  }

  /** 期間予約（宿泊など）：チェックイン→チェックアウトをカレンダーで選ぶ */
  function openStayBooking(p, day) {
    const d = state.publicData;
    const sel = { in: offered(p, day) ? day : '', out: '', month: '' };
    const cnt = () => Number($('#bookCount')?.value || 1);
    const nightOk = (ds) => offered(p, ds) && leftOf(p, ds) >= cnt();
    const rangeOk = (a, b) => {
      const n = nightsBetween(a, b);
      if (n < (p.minUnits || 1) || (p.maxUnits && n > p.maxUnits)) return false;
      for (let x = a; x < b; x = addDays(x, 1)) if (!nightOk(x)) return false;
      return true;
    };
    openModal(`
      <h2>🛏️ 日程を選んで予約</h2>
      <p><b>${esc(p.name)}</b><br><span class="muted small">${esc(planWhen(p))} ／ ${priceText(p)}</span></p>
      <div id="bkPick"></div>
      <div class="bk-summary" id="bkSum"></div>
      ${bookingFormHtml(d, p, 20)}`);
    const draw = () => {
      const days = planDays(p);
      const lastOut = addDays(lastDay(p), 1);
      const minM = (days[0] || todayStr()).slice(0, 7);
      if (!sel.month) sel.month = (sel.in || days[0] || todayStr()).slice(0, 7);
      monthGrid($('#bkPick'), {
        month: sel.month, minM, maxM: lastOut.slice(0, 7),
        onMonth: (m) => { sel.month = m; draw(); },
        legend: '<span class="ok">◎ 空きあり</span><span class="few">△ 残りわずか</span><span class="full">✕ 満室</span><span class="muted">チェックイン日 → チェックアウト日の順にタップ</span>',
        onPick: (ds) => {
          if (sel.in && !sel.out && ds > sel.in) {
            if (rangeOk(sel.in, ds)) { sel.out = ds; draw(); return; }
            if (!nightOk(ds)) { toast('その日程では予約できません（満室・定休日・泊数の制限をご確認ください）', 'error'); return; }
          }
          if (!nightOk(ds)) return;
          sel.in = ds; sel.out = ''; draw();
        },
        cell: (ds) => {
          const isOffer = offered(p, ds);
          const left = isOffer ? leftOf(p, ds) : 0;
          const a = isOffer ? RANKS[rankByLeft(left, p.capacity)] : null;
          const inR = sel.in && sel.out && ds > sel.in && ds < sel.out;
          const cand = sel.in && !sel.out && ds > sel.in && rangeOk(sel.in, ds);
          const cls = [a ? `has ${a.cls}` : '', ds === sel.in ? 'cin' : '', ds === sel.out ? 'cout' : '', inR ? 'rng' : '', cand ? 'cand' : ''].join(' ');
          const enabled = (a && left >= cnt()) || cand;
          return {
            enabled, cls,
            html: ds === sel.in ? '<span class="tag">IN</span>' : ds === sel.out ? '<span class="tag">OUT</span>'
              : a ? `<span class="mk">${a.mark}</span>${p.capacity && left > 0 ? `<span class="ct">残${left}</span>` : ''}` : (cand ? '<span class="tag">OUT</span>' : ''),
            title: a ? (left === Infinity ? '空きあり' : `残り${left}`) : ''
          };
        }
      });
      const n = sel.in && sel.out ? nightsBetween(sel.in, sel.out) : 0;
      $('#bkSum').innerHTML = !sel.in ? '👆 カレンダーで<b>チェックイン日</b>を選んでください'
        : !sel.out ? `チェックイン <b>${fmtDate(sel.in)}</b> → 次に<b>チェックアウト日</b>を選んでください${p.minUnits > 1 ? `（${p.minUnits}泊以上）` : ''}`
        : `✅ <b>${fmtDate(sel.in)}</b> チェックイン 〜 <b>${fmtDate(sel.out)}</b> チェックアウト（<b>${n}泊</b>）${p.price ? `<br>料金の目安：${yen(p.price * n * cnt())}（${yen(p.price)} × ${n}泊 × ${cnt()}）` : ''}`;
      $('#bookSubmit').disabled = !(sel.in && sel.out);
    };
    $('#bookCount').onchange = () => { if (sel.in && sel.out && !rangeOk(sel.in, sel.out)) { sel.out = ''; toast('その数では空きが足りない日があります。日程を選び直してください', 'error'); } draw(); };
    draw();
    $('#bookForm').onsubmit = (e) => {
      e.preventDefault();
      if (!sel.in || !sel.out) { toast('日程を選んでください', 'error'); return; }
      submitBooking(e.target, { planId: p.planId, checkIn: sel.in, checkOut: sel.out });
    };
  }

  /** 時間枠予約：日付 → 開始時刻 → 利用時間 */
  function openSlotBooking(p, day, t0 = '') {
    const d = state.publicData;
    const L = slotLen(p);
    const sel = { day: offered(p, day) ? day : '', start: '', units: Math.max(1, p.minUnits || 1), month: '' };
    const cnt = () => Number($('#bookCount')?.value || 1);
    if (!sel.day) sel.day = planDays(p).find((x) => (availOnDay(p, x) || { rank: 0 }).rank >= 2) || '';
    if (t0 && sel.day === day) sel.start = t0; // 時間割から選んだ枠をそのまま選択
    /** 開始時刻から連続して取れる最大枠数 */
    const maxRun = (start) => {
      const sl = slotsOn(p, sel.day);
      let i = sl.findIndex((x) => x.t === start), n = 0;
      while (i >= 0 && i < sl.length && sl[i].left >= cnt() && (!p.maxUnits || n < p.maxUnits)) { n++; i++; }
      return n;
    };
    openModal(`
      <h2>⏱️ 時間を選んで予約</h2>
      <p><b>${esc(p.name)}</b><br><span class="muted small">${esc(planWhen(p))} ／ ${priceText(p)}</span></p>
      <div id="bkPick"></div>
      <div id="bkSlots"></div>
      <div class="bk-summary" id="bkSum"></div>
      ${bookingFormHtml(d, p, 20)}`);
    const draw = () => {
      const days = planDays(p);
      if (!sel.month) sel.month = (sel.day || days[0] || todayStr()).slice(0, 7);
      monthGrid($('#bkPick'), {
        month: sel.month, minM: (days[0] || todayStr()).slice(0, 7), maxM: lastDay(p).slice(0, 7),
        onMonth: (m) => { sel.month = m; draw(); },
        onPick: (ds) => { sel.day = ds; sel.start = ''; draw(); },
        legend: LEGEND,
        cell: (ds) => {
          const a = availOnDay(p, ds);
          if (!a) return null;
          return { enabled: a.rank >= 2, cls: `has ${a.cls} ${ds === sel.day ? 'sel' : ''}`, html: `<span class="mk">${a.mark}</span>`, title: a.label };
        }
      });
      const sl = sel.day ? slotsOn(p, sel.day) : [];
      $('#bkSlots').innerHTML = sel.day ? `<h3 class="plans-title">${fmtDate(sel.day)} の時間枠（${L}分単位）</h3>
        <div class="slot-grid">${sl.map((x) => {
          const ok = x.left >= cnt() && maxRun(x.t) >= (p.minUnits || 1);
          const r = RANKS[x.past ? 0 : rankByLeft(x.left, p.capacity)];
          const on = sel.start && toMin(x.t) >= toMin(sel.start) && toMin(x.t) < toMin(sel.start) + sel.units * L;
          return `<button type="button" class="slot ${r.cls} ${on ? 'on' : ''}" ${ok ? `data-t="${x.t}"` : 'disabled'}>${x.t}<small>${x.past ? '終了' : x.left === Infinity ? '空き' : x.left > 0 ? '残' + x.left : '満'}</small></button>`;
        }).join('')}</div>
        ${sel.start ? `<label class="mt">利用時間<select id="bkUnits">${Array.from({ length: maxRun(sel.start) }, (_, i) => i + 1).filter((k) => k >= (p.minUnits || 1))
          .map((k) => `<option value="${k}" ${k === sel.units ? 'selected' : ''}>${k * L}分（${sel.start}〜${fromMin(toMin(sel.start) + k * L)}）</option>`).join('')}</select></label>` : ''}`
        : '<p class="muted">カレンダーで日付を選んでください。</p>';
      $('#bkSlots').querySelector('.slot-grid')?.addEventListener('click', (e) => {
        const b = e.target.closest('[data-t]'); if (!b) return;
        sel.start = b.dataset.t; sel.units = Math.min(Math.max(sel.units, p.minUnits || 1), maxRun(sel.start)); draw();
      });
      $('#bkUnits')?.addEventListener('change', (e) => { sel.units = Number(e.target.value); draw(); });
      const end = sel.start ? fromMin(toMin(sel.start) + sel.units * L) : '';
      $('#bkSum').innerHTML = !sel.day ? '' : !sel.start ? '👆 開始時刻を選んでください'
        : `✅ <b>${fmtDate(sel.day)} ${sel.start}〜${end}</b>（${sel.units}枠・${sel.units * L}分）${p.price ? `<br>料金の目安：${yen(p.price * sel.units * cnt())}（${yen(p.price)} × ${sel.units}枠 × ${cnt()}）` : ''}`;
      $('#bookSubmit').disabled = !(sel.day && sel.start);
    };
    $('#bookCount').onchange = () => { if (sel.start && maxRun(sel.start) < sel.units) { sel.start = ''; toast('その人数では空きが足りません。時間を選び直してください', 'error'); } draw(); };
    draw();
    $('#bookForm').onsubmit = (e) => {
      e.preventDefault();
      if (!sel.day || !sel.start) { toast('日付と時間を選んでください', 'error'); return; }
      submitBooking(e.target, { planId: p.planId, date: sel.day, startTime: sel.start, units: sel.units });
    };
  }

  /* =========================================================
   * 使い方ガイド
   * ========================================================= */
  function showGuide() { openModal($('#guideTpl').innerHTML); }

  /* =========================================================
   * 起動
   * ========================================================= */
  async function init() {
    $$('[data-version]').forEach((el) => (el.textContent = CFG.APP_VERSION || 'v1.0.0'));
    $$('[data-appname]').forEach((el) => (el.textContent = CFG.APP_NAME || 'マイ予約サイト'));
    bindAuth(); bindEditor(); bindReservations(); bindSettings();

    $$('.nav-btn').forEach((b) => (b.onclick = () => { history.pushState(null, '', './'); document.documentElement.style.removeProperty('--site'); showView(b.dataset.view); }));
    document.addEventListener('click', (e) => {
      const v = e.target.closest('[data-view]:not(.nav-btn)'); if (v) showView(v.dataset.view);
      if (e.target.closest('[data-close-modal]')) closeModal();
    });
    $('#guideBtn').onclick = showGuide;
    $('#modalClose').onclick = closeModal;
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
    $('#brandLink').onclick = (e) => { e.preventDefault(); history.pushState(null, '', './'); route(); };
    window.addEventListener('popstate', route);
    await route();
  }

  async function route() {
    const siteId = new URLSearchParams(location.search).get('site');
    if (state.token) {
      try { const me = await api('me', {}, { silent: true }); saveSession(null, me); } catch (e) { clearSession(); }
    }
    if (siteId) return showPublic(siteId);
    document.documentElement.style.removeProperty('--site');
    document.title = (CFG.APP_NAME || 'マイ予約サイト') + '｜24時間ネット予約をかんたん開設';
    if (!state.token) return showAuth();
    if (state.user?.mustChange) return showAuth('forceChangeForm');
    showView('dashboard');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
