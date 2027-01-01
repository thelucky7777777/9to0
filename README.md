# 灰霧之上 v16.3.1｜啟動修復版

以《詭秘之主》與《宿命之環》世界觀為基礎的瀏覽器卡牌 Roguelite 原型。

## v16.3.1 修正：避免整頁黑屏

上一版入口把 React、ReactDOM 與 Babel 放在 `unpkg.com` 外部 CDN。若部署環境、瀏覽器網路或 CDN 載入失敗，Babel 就不會執行 JSX，React 也無法掛載，畫面會只剩黑色背景。

本版已移除執行時的外部 CDN 依賴：

- React 與 ReactDOM 已隨遊戲入口內嵌，不再從外部網站下載。
- JSX 已預先編譯為一般 JavaScript，不再需要瀏覽器即時載入 Babel。
- 新增本機啟動相容層，並加入可見的啟動錯誤提示，避免失敗時靜默黑屏。
- `index.html` 本身已包含啟動所需程式；遊戲美術仍由 `assets/` 資料夾提供。

## 部署方式

1. 解壓縮整份 ZIP。
2. 將 ZIP 內的**所有檔案與資料夾內容**上傳至 GitHub Repository 的網站根目錄（不要只上傳 ZIP 檔）。
3. 確認 `index.html` 與 `assets/` 位於同一層，並保留 `assets/cards/`、`assets/pathways/`、`assets/enemies/` 的資料夾結構。
4. 等 GitHub Pages 部署完成後重新整理網站。若瀏覽器還顯示舊版，請使用 `Ctrl + F5` 強制重新載入。

本版即使只替換 `index.html`，遊戲核心也不再依賴 `vendor/` 或 `scripts/` 的外部載入；但若沒有一併上傳 `assets/`，卡牌、途徑及敵人插畫仍會缺失。建議一律完整上傳 ZIP 內容。

## 版本重點

- v16.1：首領通關鎖、完整自動存檔與讀檔、戰鬥續接、序列 5／4 晉升、封印物副作用、敵人格擋、厄運被動效果。
- v16.2：手機版版面、敵人數值、途徑／卡牌／敵人插畫、可開關合成音效。
- v16.3：占卜家 30 種可用卡牌與 3 條扮演守則。
- v16.3.1：移除啟動時的外部 CDN／Babel 依賴，加入啟動錯誤提示，修正 CDN 無法載入時的黑屏風險。

完整修正內容請見 [`CHANGELOG_v16.3.md`](CHANGELOG_v16.3.md)。

## 存檔

遊戲會在進行中自動將完整局內狀態保存到目前瀏覽器的 `localStorage`。回到序章畫面可按「繼續上次冒險」。存檔為本機瀏覽器資料，並非雲端同步。v16 舊版進行中的輪迴不會自動遷移；詳見變更紀錄中的相容性提醒。

## 專案檔案

- `index.html`：可直接部署的遊戲入口，已內嵌本機執行依賴與遊戲程式。
- `assets/cards/`：卡牌插畫。
- `assets/pathways/`：途徑插畫。
- `assets/enemies/`：敵人與首領插畫。
- `scripts/game.js`：遊戲程式的預編譯版本。
- `scripts/react-compat.js`：本機 React 狀態相容層。
- `vendor/`：本機 React／ReactDOM 程式與授權資訊；目前入口已內嵌對應版本，保留這些檔案供維護與追溯。
- `scripts/build_assets.py`：原始專案的資產產生腳本；它會重建資產，不要在想保留目前美術時隨意執行。
- `scripts/generate_enemy_art.py`：補齊敵人插畫的腳本。

## 驗證摘要

已使用 Chromium 實際渲染遊戲畫面，操作序章、進入戰鬥、打出卡牌、存檔後離開並讀回同一場戰鬥；確認敵人生命值與戰鬥畫面能續接。另以 390px 手機視窗檢查版面寬度，未出現水平溢出。瀏覽器測試未發現遊戲 JavaScript 執行錯誤。測試環境使用模擬的本機儲存層，尚未在使用者的 GitHub Pages 網域上直接驗證部署後狀態。
