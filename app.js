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
      state.site = d.site; state.plans = d.plans; state.allow = [];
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
    setThumb($('#siteHeaderPreview'), s.headerImageUrl);
    $$('#focusRow input').forEach((r) => (r.checked = r.value === (s.headerFocus || 'center')));
    $('#siteCalMode').value = s.calendarMode || 'calendar';
    state.site.gallery = Array.isArray(s.gallery) ? s.gallery : [];
    state.editorCalDate = ''; state.editorCalMonth = ''; setEditorPlanMode('list');
    renderGalleryEditor();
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
      gallery: state.site?.gallery || [],
      calendarMode: $('#siteCalMode').value,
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
      const r = await pickImage({ title: 'トップ画像を選ぶ', current: $('#siteHeaderUrl').value });
      if (r === null) return;
      await applySiteImage({ target: 'header', url: r ? r.url : '' }, r ? r.dataUrl : '');
    };
    $('#siteHeaderClear').onclick = () => applySiteImage({ target: 'header', url: '' }, '');
    $('#focusRow').addEventListener('change', (e) => applySiteImage({ target: 'header', focus: e.target.value }));
    $('#siteCalMode').onchange = () => { if (state.site?.siteId) toast('「💾 保存」を押すと公開ページに反映されます'); };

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
      const f = Object.values(TEMPLATES).flatMap((tt) => tt.fields).find((ff) => ff.key === k);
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
  function resetPlanForm() {
    const f = $('#planForm');
    f.reset(); f.planId.value = ''; f.imageUrl.value = '';
    setThumb($('#planImgPreview'), '');
    $('#planFormTitle').textContent = '予約枠を追加';
  }

  function fillPlanForm(p) {
    const f = $('#planForm');
    f.planId.value = p.planId || '';
    f.name.value = p.name || '';
    f.date.value = p.date || '';
    f.startTime.value = p.startTime || '';
    f.endTime.value = p.endTime || '';
    f.durationMin.value = p.durationMin || '';
    f.capacity.value = p.capacity || '';
    f.price.value = p.price || '';
    f.description.value = p.description || '';
    f.imageUrl.value = p.imageUrl || '';
    f.closed.checked = p.status === 'closed';
    setThumb($('#planImgPreview'), p.imageUrl);
    Object.entries(p.extra || {}).forEach(([k, v]) => { const el = f['extra_' + k]; if (el) el.value = v; });
    $('#planFormTitle').textContent = p.planId ? '予約枠を編集' : '予約枠を追加（AI読み取り結果）';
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
      <div class="plan-row">
        ${p.imageUrl ? `<img src="${esc(p.imageUrl)}" alt="" loading="lazy">` : '<div class="noimg">🖼️</div>'}
        <div class="info">
          <b>${esc(p.name)} ${p.status === 'closed' ? '<span class="closed-tag">受付停止</span>' : ''}</b>
          <span class="muted small">${fmtDate(p.date)} ${fmtTime(p)} ／ ${yen(p.price)}</span>
          <span class="avail-line"><span class="avail ${a.cls}">${a.mark} ${a.label}</span>${seatBar(p, true)}</span>
        </div>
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
        status: f.closed.checked ? 'closed' : 'open'
      };
      try {
        await api('savePlan', { plan }, { loadingText: '保存中…' });
        toast('予約枠を保存しました', 'ok');
        resetPlanForm();
        await reloadPlans();
      } catch (err) { toast(err.message, 'error'); }
    });

    $('#planList').onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const p = state.plans.find((x) => x.planId === (b.dataset.pedit || b.dataset.pcopy || b.dataset.pdel));
      if (!p) return;
      if (b.dataset.pedit) fillPlanForm(p);
      if (b.dataset.pcopy) { fillPlanForm({ ...p, planId: '', date: '' }); $('#planFormTitle').textContent = '予約枠を複製（日付を選んで保存）'; }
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
      toast(r ? '画像を設定しました（「この予約枠を保存」で確定）' : '画像を外しました（「この予約枠を保存」で確定）');
    };
    $('#planImgClear').onclick = () => { $('#planForm').imageUrl.value = ''; setThumb($('#planImgPreview'), ''); };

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
        <span class="small">${fmtDate(r.date)} ${esc(r.startTime)} ／ ${esc(r.name)} 様 ／ ${r.count}名</span>
        <span class="small muted">📧 <a href="mailto:${esc(r.email)}">${esc(r.email)}</a>${r.phone ? ` ／ 📞 <a href="tel:${esc(r.phone)}">${esc(r.phone)}</a>` : ''}</span>
        ${r.memo ? `<span class="small">📝 ${esc(r.memo)}</span>` : ''}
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
      const notify = confirm('予約者にメールで通知しますか？\n（OK＝通知する／キャンセル＝通知しない）');
      try { await api('updateReservation', { resId: b.dataset.id, status: b.dataset.st, notify }); toast('更新しました', 'ok'); await loadResList(); }
      catch (err) { toast(err.message, 'error'); }
    };
    $('#resCsvBtn').onclick = () => {
      if (!state.resList.length) return toast('データがありません');
      const head = ['予約ID', 'プラン', '日付', '開始', '氏名', 'メール', '電話', '人数', 'メモ', '状態', '受付日時'];
      const rows = state.resList.map((r) => [r.resId, r.planName, r.date, r.startTime, r.name, r.email, r.phone, r.count, r.memo, STATUS_LABEL[r.status] || r.status, r.createdAt]);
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
        <span class="small">${esc(r.planName)} ／ ${fmtDate(r.date)} ${esc(r.startTime)} ／ ${r.count}名</span>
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

  function bindSettings() {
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
    const gallery = Array.isArray(s.gallery) ? s.gallery : [];
    const dated = d.plans.filter((p) => p.date);
    const calOn = s.calendarMode !== 'off' && dated.length > 0;
    if (!calOn) state.pub.mode = 'list';
    else if (state.pub.siteId !== s.siteId) state.pub.mode = s.calendarMode === 'list' ? 'list' : 'calendar';
    if (state.pub.siteId !== s.siteId) {
      state.pub.siteId = s.siteId; state.pub.month = ''; state.pub.date = '';
    }
    const box = $('#publicSite');
    box.innerHTML = `
      ${d.isOwner ? `<div class="owner-bar"><span>👀 運営者プレビュー（公開範囲：${VIS_LABEL[s.visibility]}）　画像の上の🖼️ボタンで写真を差し替えできます</span><button class="btn ghost small" id="backEdit">編集に戻る</button></div>` : ''}
      <div class="pub-hero focus-${esc(s.headerFocus || 'center')}" style="${s.headerImageUrl ? `background-image:url('${esc(s.headerImageUrl)}')` : ''}">
        ${d.isOwner ? `<div class="img-tools">
          <button class="btn small img-btn" id="heroPick">🖼️ トップ画像を変更</button>
          ${s.headerImageUrl ? `<span class="focus-chips">${[['top', '上'], ['center', '中'], ['bottom', '下']].map(([v, l]) => `<button class="${(s.headerFocus || 'center') === v ? 'on' : ''}" data-focus="${v}" title="表示位置：${l}">${l}</button>`).join('')}</span>` : ''}
        </div>` : ''}
        <div class="in"><p class="small">${esc(t.label)}</p><h1>${esc(s.title)}</h1>${s.catchCopy ? `<p>${esc(s.catchCopy)}</p>` : ''}</div>
      </div>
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
          ${calOn ? `<div class="view-toggle" id="pubMode"><button data-mode="calendar">📅 カレンダー</button><button data-mode="list">📋 一覧</button></div>` : ''}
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
      <p class="pub-foot">運営：${esc(d.ownerName)}　｜　Powered by ${esc(CFG.APP_NAME || 'マイ予約サイト')}<br>予約に関するお問い合わせ・トラブルは運営者と直接ご相談ください。</p>`;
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
      state.pub.mode = b.dataset.mode; renderPubReserve();
    });
    // ギャラリー（拡大表示）
    $$('.pub-gallery [data-g]').forEach((b) => (b.onclick = () => openLightbox(gallery, Number(b.dataset.g), d.isOwner)));
    // 運営者：画像の差し替え
    if (d.isOwner) {
      $('#heroPick').onclick = async () => {
        const r = await pickImage({ title: 'トップ画像を選ぶ', current: s.headerImageUrl });
        if (r === null) return;
        await ownerSetImage({ target: 'header', url: r ? r.url : '' });
      };
      $$('.focus-chips [data-focus]').forEach((b) => (b.onclick = () => ownerSetImage({ target: 'header', focus: b.dataset.focus }, true)));
      $('#galAddPub')?.addEventListener('click', async () => {
        const r = await pickImage({ title: 'ギャラリーに写真を追加', allowRemove: false });
        if (!r) return;
        await ownerSetImage({ target: 'gallery', gallery: [...gallery, r.url] });
      });
    }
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
    $$('#pubMode [data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.pub.mode));
    const cal = $('#pubCal'), filter = $('#pubFilter'), title = $('#pubPlansTitle'), free = $('#pubFree');
    if (state.pub.mode === 'calendar') {
      filter.innerHTML = '';
      const dated = visible.filter((p) => p.date);
      if (!state.pub.date) {
        const first = dated.find((p) => !availOf(p).full) || dated[0];
        state.pub.date = first ? first.date : '';
      }
      if (!state.pub.month) state.pub.month = (state.pub.date || todayStr()).slice(0, 7);
      renderCalendar(cal, visible, {
        month: state.pub.month, selected: state.pub.date, owner: d.isOwner,
        onMonth: (m) => { state.pub.month = m; renderPubReserve(); },
        onPick: (x) => { state.pub.date = x; renderPubReserve(); $('#pubPlansTitle').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      });
      const list = dated.filter((p) => p.date === state.pub.date);
      title.classList.remove('hidden');
      title.textContent = state.pub.date ? `${fmtDate(state.pub.date)} の予約枠（${list.length}件）` : '日付を選んでください';
      renderPlanCards($('#pubPlans'), list, state.pub.date ? 'この日の予約枠はありません。カレンダーの◎△の日を選んでください。' : '');
      const undated = visible.filter((p) => !p.date);
      free.innerHTML = undated.length ? `<h3 class="plans-title">📌 日付指定なしのプラン（いつでも予約）</h3><div class="pub-plans" id="pubFreePlans"></div>` : '';
      if (undated.length) renderPlanCards($('#pubFreePlans'), undated);
    } else {
      cal.innerHTML = ''; free.innerHTML = ''; title.classList.add('hidden');
      const dates = [...new Set(visible.filter((p) => p.date).map((p) => p.date))];
      const cur = state.pub.listDate || '';
      filter.innerHTML = dates.length > 1 ? `<div class="date-filter"><button class="chip ${cur ? '' : 'active'}" data-d="">すべて</button>${dates.map((x) => `<button class="chip ${cur === x ? 'active' : ''}" data-d="${x}">${fmtDate(x)}</button>`).join('')}</div>` : '';
      $$('#pubFilter .chip').forEach((c) => (c.onclick = () => { state.pub.listDate = c.dataset.d; renderPubReserve(); }));
      renderPlanCards($('#pubPlans'), visible.filter((p) => !cur || p.date === cur));
    }
  }

  function renderPlanCards(box, plans, emptyText = '現在受付中の予約枠はありません。') {
    const d = state.publicData;
    if (!plans.length) { box.innerHTML = emptyText ? `<p class="muted">${emptyText}</p>` : ''; return; }
    const t = TEMPLATES[d.site.industry] || TEMPLATES.other;
    box.innerHTML = plans.map((p) => {
      const a = availOf(p);
      const extra = t.fields.map((f) => (p.extra?.[f.key] ? `<span class="meta">${esc(f.label)}：${esc(p.extra[f.key])}</span>` : '')).join('');
      return `<div class="pub-plan">
        ${p.imageUrl ? `<div class="pimg"><img src="${esc(p.imageUrl)}" alt="" loading="lazy">${d.isOwner ? `<button class="btn small img-btn" data-pimg="${p.planId}">🖼️ 変更</button>` : ''}</div>`
          : (d.isOwner ? `<button class="pimg-add" data-pimg="${p.planId}">🖼️ 写真を設定</button>` : '')}
        <div class="b">
          <b>${esc(p.name)}</b>
          <span class="meta">📅 ${fmtDate(p.date)} ${fmtTime(p)}${p.durationMin ? ` ／ ⏱ ${p.durationMin}分` : ''}</span>
          ${extra}
          <span class="price">${yen(p.price)}</span>
          <div class="avail-line"><span class="avail ${a.cls}">${a.mark} ${a.label}</span>${seatBar(p, d.isOwner)}</div>
          ${p.description ? `<span class="meta" style="white-space:pre-wrap">${esc(p.description)}</span>` : ''}
          <button class="btn" data-book="${p.planId}" ${a.full ? 'disabled' : ''}>${a.full ? '予約できません' : '予約する'}</button>
        </div></div>`;
    }).join('');
    box.onclick = async (e) => {
      const im = e.target.closest('[data-pimg]');
      if (im) {
        const p = d.plans.find((x) => x.planId === im.dataset.pimg);
        const r = await pickImage({ title: `「${p.name}」の写真`, current: p.imageUrl });
        if (r === null) return;
        await ownerSetImage({ target: 'plan', planId: p.planId, url: r ? r.url : '' });
        return;
      }
      const b = e.target.closest('[data-book]'); if (b) openBooking(b.dataset.book);
    };
  }

  /* ---------- 空き状況 ---------- */
  const todayStr = () => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

  /** 予約枠1件の空き状況 */
  function availOf(p) {
    if (p.status === 'closed') return { cls: 'stop', mark: '－', label: '受付停止中', full: true, rank: 0 };
    if (p.date && p.date < todayStr()) return { cls: 'stop', mark: '－', label: '受付終了', full: true, rank: 0 };
    if (p.remaining === null || p.remaining === undefined) return { cls: 'ok', mark: '◎', label: '受付中', full: false, rank: 3 };
    if (p.remaining <= 0) return { cls: 'full', mark: '✕', label: '満員', full: true, rank: 1 };
    if (p.remaining <= Math.max(1, Math.ceil(p.capacity * 0.2))) return { cls: 'few', mark: '△', label: `残りわずか（あと${p.remaining}名）`, full: false, rank: 2 };
    return { cls: 'ok', mark: '◎', label: `空きあり（あと${p.remaining}名）`, full: false, rank: 3 };
  }

  /** 席の埋まり具合バー（定員なしは運営者にだけ予約数を表示） */
  function seatBar(p, owner) {
    if (!p.capacity) return owner ? `<span class="seat"><span class="muted small">予約 ${p.reserved || 0}名／定員なし</span></span>` : '';
    const pct = Math.min(100, Math.round(((p.reserved || 0) / p.capacity) * 100));
    return `<span class="seat"><span class="bar"><i style="width:${pct}%"></i></span><span class="small">${p.reserved || 0}/${p.capacity}名</span></span>`;
  }

  /** 1日分の空き状況（その日の予約枠をまとめて判定） */
  function dayAvail(plans) {
    if (!plans.length) return null;
    const best = Math.max(...plans.map((p) => availOf(p).rank));
    return [{ cls: 'stop', mark: '－', label: '受付なし' }, { cls: 'full', mark: '✕', label: '満員' }, { cls: 'few', mark: '△', label: '残りわずか' }, { cls: 'ok', mark: '◎', label: '空きあり' }][best];
  }

  /** 月カレンダー（空き状況） */
  function renderCalendar(el, plans, { month, selected, owner, onMonth, onPick }) {
    const today = todayStr();
    const m = /^\d{4}-\d{2}$/.test(month || '') ? month : today.slice(0, 7);
    const [y, mo] = m.split('-').map(Number);
    const byDate = {};
    plans.filter((p) => p.date).forEach((p) => (byDate[p.date] = byDate[p.date] || []).push(p));
    const lastDate = Object.keys(byDate).sort().pop() || today;
    const firstM = (Object.keys(byDate).sort()[0] || today).slice(0, 7);
    const minM = owner && firstM < today.slice(0, 7) ? firstM : today.slice(0, 7); // 運営者は過去月も確認できる
    const maxM = lastDate.slice(0, 7) > today.slice(0, 7) ? lastDate.slice(0, 7) : today.slice(0, 7);
    const shift = (k) => { const x = new Date(y, mo - 1 + k, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };
    const first = new Date(y, mo - 1, 1).getDay();
    const days = new Date(y, mo, 0).getDate();
    let cells = '';
    for (let i = 0; i < first; i++) cells += '<div class="cd blank"></div>';
    for (let dd = 1; dd <= days; dd++) {
      const ds = `${m}-${String(dd).padStart(2, '0')}`;
      const list = byDate[ds] || [];
      const a = dayAvail(list);
      const past = ds < today;
      const wdx = (first + dd - 1) % 7;
      const reserved = list.reduce((n, p) => n + (p.reserved || 0), 0);
      cells += `<button type="button" class="cd ${a ? 'has ' + a.cls : ''} ${past ? 'past' : ''} ${ds === today ? 'today' : ''} ${ds === selected ? 'sel' : ''} ${wdx === 0 ? 'sun' : wdx === 6 ? 'sat' : ''}" ${a ? `data-day="${ds}"` : 'disabled'} title="${a ? `${a.label}（${list.length}枠）` : ''}">
        <span class="n">${dd}</span>${a ? `<span class="mk">${a.mark}</span>${owner ? `<span class="ct">${reserved}名</span>` : (list.length > 1 ? `<span class="ct">${list.length}枠</span>` : '')}` : ''}</button>`;
    }
    el.innerHTML = `<div class="cal">
      <div class="cal-head">
        <button type="button" class="cal-nav" data-shift="-1" ${m <= minM ? 'disabled' : ''} aria-label="前の月">‹</button>
        <b>${y}年${mo}月</b>
        <button type="button" class="cal-nav" data-shift="1" ${m >= maxM ? 'disabled' : ''} aria-label="次の月">›</button>
      </div>
      <div class="cal-grid">${wd.map((w, i) => `<div class="wd ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</div>`).join('')}${cells}</div>
      <div class="cal-legend"><span class="ok">◎ 空きあり</span><span class="few">△ 残りわずか</span><span class="full">✕ 満員</span><span class="stop">－ 受付なし</span>${owner ? '<span class="muted">数字＝予約人数（運営者のみ表示）</span>' : ''}</div>
    </div>`;
    el.querySelector('.cal').onclick = (e) => {
      const n = e.target.closest('[data-shift]'); if (n && !n.disabled) { onMonth(shift(Number(n.dataset.shift))); return; }
      const c = e.target.closest('[data-day]'); if (c) onPick(c.dataset.day);
    };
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

  /** 編集画面：トップ画像・表示位置・ギャラリーの変更（保存済みサイトは即時反映） */
  async function applySiteImage(req, dataUrl) {
    if (req.target === 'header') {
      if (req.url !== undefined) { $('#siteHeaderUrl').value = req.url; setThumb($('#siteHeaderPreview'), dataUrl || req.url); state.site.headerImageUrl = req.url; }
      if (req.focus) state.site.headerFocus = req.focus;
    }
    if (req.target === 'gallery') { state.site.gallery = req.gallery; renderGalleryEditor(); }
    if (!state.site?.siteId) { toast('「💾 保存」でサイトを作成すると確定します'); return; }
    try {
      await api('setSiteImage', { siteId: state.site.siteId, ...req }, { silent: true });
      toast(req.focus ? '表示位置を変更しました' : '画像を更新しました', 'ok');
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

  function openBooking(planId) {
    const d = state.publicData;
    const p = d.plans.find((x) => x.planId === planId);
    const me = d.me;
    const max = p.remaining !== null ? Math.max(1, p.remaining) : 20;
    openModal(`
      <h2>予約内容の入力</h2>
      <p><b>${esc(p.name)}</b><br><span class="muted">${fmtDate(p.date)} ${fmtTime(p)} ／ ${yen(p.price)}</span></p>
      <form id="bookForm">
        <label>お名前 <span class="req">必須</span><input name="name" required maxlength="50" value="${esc(me?.nickname || '')}"></label>
        <label>メールアドレス <span class="req">必須</span><input name="email" type="email" required value="${esc(me?.email || '')}" inputmode="email"></label>
        <label>電話番号<input name="phone" type="tel" maxlength="30" inputmode="tel"></label>
        <label>人数<select name="count">${Array.from({ length: Math.min(max, 20) }, (_, i) => `<option>${i + 1}</option>`).join('')}</select></label>
        <label>ご要望・メモ
          <div class="voice-field"><textarea name="memo" id="bookMemo" rows="3" maxlength="1000"></textarea>
          <div class="field-tools"><button type="button" class="btn ghost small mic-btn" data-target="bookMemo">🎙️ 音声入力</button></div></div>
        </label>
        ${d.site.notice ? `<div class="terms"><b>注意事項</b><p class="pub-desc" style="margin:4px 0 0">${esc(d.site.notice)}</p></div>` : ''}
        <label class="check"><input type="checkbox" name="agree"> 注意事項を確認しました。予約に関するトラブルは予約サイト運営者との当事者間で解決することに同意します</label>
        <button class="btn primary block" type="submit">${d.site.acceptMode === 'approval' ? '仮予約を申し込む' : '予約を確定する'}</button>
      </form>`);
    $('#bookForm').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      if (!f.agree.checked) { toast('注意事項への同意が必要です', 'error'); return; }
      if (voice.active) voice.stop();
      try {
        const r = await api('reserve', { reservation: { siteId: d.site.siteId, planId, name: f.name.value, email: f.email.value, phone: f.phone.value, count: f.count.value, memo: f.memo.value, agree: true } }, { loadingText: '予約を送信中…' });
        openModal(`<div style="text-align:center"><div style="font-size:3rem">🎉</div><h2>${esc(r.message)}</h2><p>確認メールをお送りしました。<br>届かない場合は運営者へお問い合わせください。</p><button class="btn primary block" data-close-modal>閉じる</button></div>`);
        const nd = await api('getSite', { siteId: d.site.siteId }, { silent: true });
        state.publicData = nd; renderPubReserve();
      } catch (err) { toast(err.message, 'error'); }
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
