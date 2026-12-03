# 一鍵搭車｜長輩大字版 v2

給家中長輩用的手機網頁（可加到桌面）：打開 → 按「回家」或「出門」→ 只看到「下一班怎麼坐」一張大卡，可以用台語或國語唸出來。

## 網址
- 正式：https://a58602123.vercel.app/ （打開就是預設路線）
- 指定路線：`https://a58602123.vercel.app/?r=<路線代號>`，在「家人設定」選好路線後按「傳給家人」就會分享這種連結。

## 資料來源
全部來自交通部 [TDX 運輸資料流通服務](https://tdx.transportdata.tw/)：
- 高鐵：`Rail/THSR/DailyTimetable/OD`（官方每日時刻，高鐵改點、加班會自動跟著變）
- 公車：`Bus/Schedule/InterCity`（公路客運每一站的表定時刻，依星期幾篩選）
- 即時到站：`Bus/EstimatedTimeOfArrival/InterCity`（只在 90 分鐘內要出發時查）

國定假日、臨時停駛不一定反映在表定班表，畫面有提醒。

## 設定
- **路線**：`data/routes.json`。每條路線＝高鐵大站 ⇄ 高鐵在地站 ⇄ 一段或多段公車 ⇄ 家。站名要和 TDX 的 `StopName.Zh_tw` 完全一樣；`tailo` 是台語唸法。`default` 是打開網頁時的預設路線。這個檔案有家裡位置，**repo 要維持不公開**。
- **轉乘時間**：`transfer`（高鐵轉公車、公車轉公車、公車轉高鐵最少幾分鐘），`maxWait` 最長等多久。
- **TDX 金鑰**：Vercel 環境變數 `TDX_CLIENT_ID`、`TDX_CLIENT_SECRET`，Production 和 Preview 都要勾（只勾 Production 時預覽網址會查不到，API 回應的 `cause` 會寫「伺服器沒有讀到 TDX 金鑰」）。環境變數改了要重新部署才生效。沒有金鑰時是未登入模式，每個 IP 每天只能查 20 次，只適合本機測試。免費基礎會員點數有限，所以 `/api/trips` 讓 CDN 快取 30 分鐘、`/api/eta` 快取 60 秒，伺服器記憶體也快取 6 小時。

## 程式
- `index.html`、`app.js`、`app.css`：畫面。改了要一起把 `?v=` 和 `sw.js` 的 `CACHE` 加大。
- `lib/`：`tdx.js` 抓資料、`planner.js` 轉乘配對（純函式）、`routes.js` 路線設定、`trips.js` 把兩者接起來。
- `api/`：`routes`、`trips`、`eta`、`taigi`（台語：意傳科技免費展示語音，會限流；伺服器重算車次後才唸，不接受任意文字）。
- 測試：`node --test tests/*.test.js`（用 2026-12-03 實際抓到的 TDX 資料當固定測資）。
