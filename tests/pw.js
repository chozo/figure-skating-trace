// 画面テスト共通：playwright-core ＋ インストール済みの Google Chrome（ヘッドレス）で起動する。
//   旧環境（VM）では ../../tools/node_modules/playwright の同梱 Chromium を使っていた。呼び出し側は chromium.launch() のままでよい。
const { chromium: base } = require('playwright-core');
const chromium = {
  launch: (opts = {}) => base.launch({ channel: 'chrome', headless: true, ...opts }),
};
module.exports = { chromium };
