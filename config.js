/**
 * config.js — フロントエンド設定
 * GASを再デプロイしてURLが変わったら、ここの GAS_URL だけ差し替えればOKです。
 */
window.APP_CONFIG = {
  // GAS WebアプリのURL（デプロイ → ウェブアプリ のURL。末尾は /exec）
  GAS_URL: 'https://script.google.com/macros/s/AKfycbyLOpyCq5ofL7Qz6OsugXhDBp6IdXm3pvBdt1vL_bpN6mLwVF7dctPd1kEyBafTTFjI/exec',

  // アプリ名・バージョン（ログイン画面に表示）
  APP_NAME: 'マイ予約サイト',
  APP_VERSION: 'v1.10.1',

  // 公開URLのベース（空ならこのページのURLを自動使用）
  // 例: 'https://kenken6291.github.io/my-yoyaku/'
  SITE_BASE_URL: 'https://kenken6291.github.io/my-yoyaku/',

  // Geminiの初期設定（ユーザーが設定画面で変更すると端末に保存されます）
  DEFAULT_GEMINI_MODE: 'helium', // auto / helium / neon / carbon
  DEFAULT_THINKING_LEVEL: 'low', // low / standard / high

  // 公開範囲の初期値（仕様により必ず非公開）
  DEFAULT_VISIBILITY: 'private',

  // 画像アップロード時の最大辺(px)とJPEG品質
  IMAGE_MAX_SIZE: 1600,
  IMAGE_QUALITY: 0.85,

  // 予約受付可能な最大日数（本日から）
  MAX_DAYS_AHEAD: 180
};
