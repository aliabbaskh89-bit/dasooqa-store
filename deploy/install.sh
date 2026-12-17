#!/usr/bin/env bash
# تنصيب متجر DASOOQA على سيرفر Ubuntu (يشتغل جنب أي موقع ثاني موجود مثل SetZone وما يغيّر بيه شي)
#   sudo bash deploy/install.sh dasooqa.store
set -euo pipefail
DOMAIN="${1:-}"
APP=/opt/dasooqa
[ -n "$DOMAIN" ] || { echo "اكتب الدومين: sudo bash deploy/install.sh dasooqa.store"; exit 1; }
# بورت فاضي حتى ما يتعارض ويا مواقع ثانية على نفس السيرفر (مثل SetZone)
if [ -f "$APP/.env" ] && grep -q '^PORT=' "$APP/.env"; then PORT=$(grep '^PORT=' "$APP/.env" | cut -d= -f2); else
  PORT=3100; while ss -ltn "( sport = :$PORT )" | grep -q LISTEN; do PORT=$((PORT+1)); done; fi
echo "المتجر راح يشتغل على البورت $PORT"
[ "$(id -u)" = 0 ] || { echo "شغّله بـ sudo"; exit 1; }
[ -f server.js ] || { echo "شغّله من داخل مجلد المتجر (اللي بيه server.js)"; exit 1; }

# اذا البورت 80 ماخذه برنامج غير nginx (مثل Apache أو Caddy) نوكف، حتى ما نخرّب موقع SetZone
if ss -ltnp "( sport = :80 )" | grep LISTEN | grep -vq nginx; then
  echo "البورت 80 يستخدمه برنامج غير nginx:"; ss -ltnp "( sport = :80 )"; echo "وكفت بدون ما أغيّر شي. دز هاي الرسالة لـ Claude."; exit 1
fi

echo "== 1) nginx و Node.js 22 =="
apt-get update -y
apt-get install -y ca-certificates curl xz-utils nginx
# اذا Node اللي على السيرفر أقدم من 22.13 ما نبدّله (حتى ما يتأثر SetZone)، ننصّب نسخة خاصة بالمتجر بس
NODE_BIN=$(command -v node || true)
if [ -z "$NODE_BIN" ] || ! "$NODE_BIN" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)'; then
  NV=v22.22.0; ARCH=$(uname -m | sed 's/x86_64/x64/;s/aarch64/arm64/')
  mkdir -p /opt/dasooqa-node
  curl -fsSL "https://nodejs.org/dist/$NV/node-$NV-linux-$ARCH.tar.xz" | tar -xJ -C /opt/dasooqa-node --strip-components=1
  NODE_BIN=/opt/dasooqa-node/bin/node
fi
NODE_DIR=$(dirname "$NODE_BIN")
echo "Node: $("$NODE_BIN" -v)"

echo "== 2) نسخ الملفات إلى $APP =="
id dasooqa >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin dasooqa
mkdir -p "$APP"
cp -r public server.js package.json package-lock.json .env.example "$APP"/
cd "$APP"
PATH="$NODE_DIR:$PATH" npm ci --omit=dev
if [ ! -f .env ]; then
  cp .env.example .env
  read -rsp "اكتب كلمة سر لوحة التحكم (8 حروف أو أكثر): " PW; echo
  [ ${#PW} -ge 8 ] || { echo "قصيرة"; exit 1; }
  sed -i "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=$PW|" .env
  sed -i "s|^PORT=.*|PORT=$PORT|" .env
fi
mkdir -p data && chown -R root:root "$APP" && chown -R dasooqa:dasooqa data && chown root:dasooqa .env && chmod 640 .env

echo "== 3) تشغيل المتجر كخدمة =="
cat > /etc/systemd/system/dasooqa.service <<UNIT
[Unit]
Description=DASOOQA store
After=network.target
[Service]
User=dasooqa
WorkingDirectory=$APP
ExecStart=$NODE_BIN --disable-warning=ExperimentalWarning server.js
Restart=always
Environment=NODE_ENV=production
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now dasooqa
systemctl restart dasooqa

echo "== 4) nginx =="
SERVER_NAME="$DOMAIN www.$DOMAIN"
cat > /etc/nginx/sites-available/dasooqa <<NGX
server {
  listen 80;
  server_name $SERVER_NAME;
  client_max_body_size 8m;
  location / {
    proxy_pass http://127.0.0.1:$PORT;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
  }
}
NGX
ln -sf /etc/nginx/sites-available/dasooqa /etc/nginx/sites-enabled/dasooqa
nginx -t && systemctl reload nginx

echo "== 5) شهادة HTTPS =="
command -v certbot >/dev/null || apt-get install -y certbot python3-certbot-nginx
certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" --redirect --agree-tos --register-unsafely-without-email -n \
  || echo "!! الشهادة ما انسوت. تأكد إن الدومين يأشر على IP السيرفر وشغّل: certbot --nginx -d $DOMAIN -d www.$DOMAIN"
sleep 1
curl -fs http://127.0.0.1:$PORT/api/health >/dev/null && echo "✅ المتجر شغال" || { echo "❌ المتجر ما اشتغل، شوف: journalctl -u dasooqa -n 50"; exit 1; }
