# LibreTV Self-Hosted Edition V2.0 R1

此分支是獨立的 Windows Server 自架開發版，以 Pages Edition V1.1 的搜尋、推薦與收藏功能為基礎。它不是 Cloudflare Pages 更新包，不應合併到正式 main 分支或部署到 Cloudflare Pages。現有 Cloudflare 站台與網域不需要修改。

## 安裝前

- Windows Server 2022 / 2025 x64，建議獨立 VM 或隔離網段。其他 Windows 版本未驗證。
- Node.js 24 或 26 LTS x64（https://nodejs.org/），安裝後可使用 node.exe 與 npm.cmd。
- 已安裝 MariaDB，建議受支援版本；此版使用 MariaDB Node.js Connector 3.5.5。初次安裝需要連線 npm，套件鎖定檔會在安裝時生成。
- 建議解壓完整 GitHub 分支 ZIP 到 D:\LibreTV。不要覆蓋任何既有系統，不要將資料庫或原始碼目錄共用給其他應用程式。
- TCP 18090 預設僅監聽 127.0.0.1。第一次測試不要開放外部連接埠。
- 若啟動既有網站、公司資料庫或其他正式系統，請使用獨立資料庫、低權限 Windows 帳號及出站網路 ACL；本版不需要正航或其他系統資料。

## 1. 準備專用資料庫

使用 MariaDB 管理工具，確認以下資料庫名稱及帳號尚未存在，再以管理者執行。把佔位密碼換成專用的高強度密碼，不要直接使用範例字串。

```sql
CREATE DATABASE libretv CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'libretv_app'@'127.0.0.1' IDENTIFIED BY 'REPLACE_WITH_YOUR_STRONG_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, REFERENCES, INDEX
ON libretv.* TO 'libretv_app'@'127.0.0.1';
```

這些權限只授予 libretv 資料庫。安裝後可由 DBA 評估移除 CREATE、REFERENCES、INDEX 等初始化權限；再次執行 schema 初始化前須重新授權。不要使用 root 或既有系統帳密。

## 2. 安裝及啟動

在 selfhost 資料夾雙擊 Install.bat，輸入資料庫位置、專用帳密、網站連接埠及初始管理員。初始管理員密碼至少 12 字元。預設網站 Origin 為 http://127.0.0.1:18090（本機測試限定）。如顯示已存在設定，腳本會沿用，並使用 CREATE TABLE IF NOT EXISTS 初始化，不覆蓋既有資料。

安裝完成後雙擊 Start.bat，於同一台伺服器開啟 http://127.0.0.1:18090。請保留主控台；Ctrl+C 可停止前景服務。設定保存在 private/config.json，Windows ACL 限制存取；資料庫密碼仍是受檔案權限保護的明文設定，不要上傳或分享該檔案。

## 3. 功能及管理

- 真正的伺服器端帳號驗證：scrypt + 隨機 salt、256-bit Session token、資料庫僅儲存 Session token 的 SHA-256、HttpOnly / SameSite cookie；HTTPS 模式才使用 Secure。
- 12 小時預設 Session；登入限速、停權及撤銷工作階段。非管理員 UI 不開啟管理設定。帳號管理由伺服器端 CLI 執行，尚無 Web 帳號管理後台。
- ManageAccount.bat：list、create（admin 或 user）、reset、disable、enable、revoke。重設密碼及停權會撤銷既有 Session。
- 收藏使用 MariaDB 的個人資料列；不同帳號隔離。電腦/手機同帳號登入可讀取收藏；同時修改時採 revision 比對，衝突提示後重新整理再操作。可匯入舊版 JSON 收藏，不會自動讀取或覆蓋其他網站資料。
- 搜尋保留相關性、繁簡字元轉換、同片合併及篩選；推薦上限仍為 48 部，實際數量依資料來源。
- 觀看紀錄、播放進度、個人偏好目前仍為瀏覽器端且依帳號加前綴，尚未進入 MariaDB 同步。
- Proxy 採核准主機名稱清單、DNS IPv4 檢查與固定連線 IP、每次重新導向重新驗證、回應格式限制及大小上限 32 MiB。它不是任意 URL 或完整影片串流反向代理；不支援 Range、IPv6 或私網來源。預設只允許列出的豆瓣中繼資料主機。其他搜尋來源須先由管理者確認授權及服務條款，將確切主機名稱加入 private/config.json 的 PROXY_HOSTS，重新啟動才生效。不要把內部服務加入清單。即使主機在清單內，第三方仍可能拒絕請求。
- 不提供、下載或分發未授權內容，請使用合法資料來源。

## 4. Windows 啟動與備份

| 檔案 | 用途 |
|---|---|
| Install.bat | 安裝依賴、初始化資料表、建立初始管理員 |
| Start.bat | 啟動前景 Node.js 服務 |
| ManageAccount.bat | 建立、列出、停權、重設及撤銷帳號 |
| Diagnostic.bat | 執行安全單元測試、檢查資料庫與健康端點 |
| RegisterStartup.bat | 以指定低權限 Windows 帳號建立開機排程（需系統管理員） |
| Stop.bat | 停止已註冊的 LibreTV 開機排程；前景服務用 Ctrl+C |
| Backup.bat | 使用 mariadb-dump 或 mysqldump 備份專用資料庫至 private/backups |

BAT 僅在自己的 PowerShell 程序使用 ExecutionPolicy Bypass，不修改系統的執行原則。執行前可直接查看 PS1 原始碼。RegisterStartup.bat 是 Windows Task Scheduler，不是 SCM Windows Service；帳號需具有批次登入及程式目錄讀取/執行權限，勿使用 SYSTEM、網域管理員或具不必要權限的帳號。確保程式碼目錄不允許服務帳號或一般使用者寫入。啟動排程之前先停止前景測試程式。備份檔含帳號雜湊、Session 及個人資料，須限制 ACL 並妥善保管。備份與排程尚待實際 Windows 驗證。自動更新、還原精靈與服務型安裝仍待下一階段。

## 5. 正式對外前

先以本機驗證，再由 IIS/Apache HTTPS 反向代理至 127.0.0.1:18090。不要公開 18090、3306 或 private 目錄。使用測試子網域，將 private/config.json 的 PUBLIC_ORIGIN 修改為完整 HTTPS Origin，例如 https://tv-test.example.com，ALLOW_LOCAL_HTTP 設為 0，重新啟動。反向代理只允許指定主機名稱，勿將專案根目錄另行設成 Web DocumentRoot。請保留原 Cloudflare Pages 站台作備援；不要在測試通過前更動正式 DNS。

本版是開發驗證版本，不是已完成滲透測試的正式站。舊前端仍使用部分 inline script / event handler，CSP 因相容性保留 unsafe-inline / unsafe-eval。須繼續完成安全審查及部署實測，才能正式開放外部使用。若使用公司網路，額外設定出站防火牆阻擋內網、特殊 IP 及非必要服務，不依賴應用程式代理檢查作為唯一防線。

## 6. 驗收清單

1. 無 Session 開啟首頁跳轉登入，代理與收藏 API 回傳 401。
2. 正確帳密登入、錯誤密碼拒絕、登出後無法使用 API。
3. 使用兩個帳號確認收藏隔離；同一帳號於兩個裝置登入，確認跨裝置收藏及版本衝突處理。
4. 確認推薦圖、繁簡搜尋、來源切換及合法影片播放。
5. 測試帳號停權、Session 撤銷、資料庫備份及開機排程。
6. 驗證 HTTPS Cookie、Origin 檢查、內網代理阻擋、private/config.json 不可透過 HTTP 下載。

開發端已對與 GitHub blob 完全一致的 security.mjs、security.test.mjs 執行 Node.js 22.16.0 單元測試，四組測試通過。目標 Node.js 24/26、MariaDB 連線、Windows PowerShell/排程、瀏覽器整合及第三方來源仍須實機驗證。
