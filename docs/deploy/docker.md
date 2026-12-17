# 使用 Docker / Docker Compose 部署至自建主機（Linux / VPS / 公司內網）

本指南適用於不想依賴 Firebase／GCP，希望直接將 LuckyTalk 雙向 BOT ＋ H5 互動拼盤部署在 **公司內部 Linux 主機、AWS EC2、VPS** 或任何支援 Docker 的環境。

> 本模式使用內建 **SQLite（持久化於 Docker Volume `/data/vote.db`）**，無須額外架設資料庫。完整環境變數與驗收標準請同步參考 [docs/deploy/README.md](./README.md)。

---

## 步驟一：準備環境變數（`.env`）

在專案根目錄複製範本並填入實際值：

```bash
cp .env.example .env
```

編輯 `.env`，至少填妥以下欄位：

```env
BOT_TOKEN=<LuckyTalk BOT 詳情的 API Token>
BOT_API_BASE=https://your-api.example.com
H5_URL=https://bot.your-domain.com
WEBHOOK_SECRET=<設定 Webhook 推送網址後取得的 Webhook 簽章密鑰>
FIRESTORE_ENABLED=false
DB_PATH=/data/vote.db
```

> 首次部署若尚未取得 `WEBHOOK_SECRET`，可先留空啟動容器並配好 HTTPS，待 LuckyTalk 填入 `https://bot.your-domain.com/webhook` 拿到密鑰後，再寫回 `.env` 執行 `docker compose up -d` 即可。

---

## 步驟二：啟動容器

```bash
docker compose up -d --build
```

確認容器健康檢查通過：

```bash
docker compose ps
curl -sS http://127.0.0.1:8080/api/health
# 預期：{"ok":true,"store":"sqlite","webhook":true,"commandsRegistered":true}
```

---

## 步驟三：設定 443 HTTPS 反向代理（二選一）

容器預設僅監聽 `127.0.0.1:8080`，請使用 Caddy 或 Nginx 對外提供正式 443 HTTPS 憑證。

### 選項 A：Caddy（最簡單，自動申請 Let's Encrypt 憑證且原生支援 SSE 與 WebSocket）

```caddyfile
bot.your-domain.com {
    reverse_proxy 127.0.0.1:8080 {
        flush_interval -1
    }
}
```

### 選項 B：Nginx（務必對 SSE 關閉 buffering）

```nginx
server {
    listen 443 ssl http2;
    server_name bot.your-domain.com;

    ssl_certificate     /etc/letsencrypt/live/bot.your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/bot.your-domain.com/privkey.pem;

    # SSE 長連線端點：必須關閉 buffering 並拉長 timeout
    location ~ ^/api/(arcade|ttt)/events$ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
    }

    # WebSocket 即時對戰通道（鋼鐵突擊／GT3 賽車同步）
    location /ws/arcade {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 3600s;
    }

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

---

## 步驟四：線上驗收與日常維護

### 驗收

依照 [docs/deploy/README.md §5](./README.md#5-自動化驗收標準verification) 驗證 `https://bot.your-domain.com/api/health` 與 `/arcade`。

### 更新程式碼

```bash
git pull
docker compose up -d --build
```

### 檢視日誌

```bash
docker compose logs -f --tail=100
```

### 備份 SQLite 資料庫

```bash
docker compose exec luckytalk-bot cp /data/vote.db /data/vote.db.bak
docker cp luckytalk-bot:/data/vote.db.bak ./vote-backup-$(date +%Y%m%d).db
```

---

## 容器 PaaS 平台（Railway / Fly.io / Render / Zeabur）快速說明

1. 連結此 Git repository，建置方式選擇根目錄的 **`Dockerfile`**。
2. 掛載一個持久磁碟（Volume）到 `/data`。
3. 在平台環境變數介面填入 `.env.example` 中的變數（`FIRESTORE_ENABLED=false`、`DB_PATH=/data/vote.db`、`H5_URL=https://<平台分配的HTTPS網域>`）。
4. 確認實例數設為 **1**（確保 SSE 與 WebSocket 即時對戰連到同一實例），並依 [docs/deploy/README.md §4](./README.md#4-luckytalk-桌面版必要設定清單) 設定 LuckyTalk 桌面版即可。
