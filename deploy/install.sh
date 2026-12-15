#!/usr/bin/env bash
# تنصيب متجر DASOOQA على سيرفر Ubuntu 22.04 أو 24.04 (شغّله كـ root من داخل مجلد المتجر)
#   sudo bash deploy/install.sh dasooqa.com
set -euo pipefail
DOMAIN="${1:-}"
APP=/opt/dasooqa
[ "$(id -u)" = 0 ] || { echo "شغّله بـ sudo"; exit 1; }
[ -f server.js ] || { echo "شغّله من داخل مجلد المتجر (اللي بيه server.js)"; exit 1; }

echo "== 1) تنصيب Node.js 22 و nginx =="
apt-get update -y
apt-get install -y ca-certificates curl gnupg nginx
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "== 2) نسخ الملفات إلى $APP =="
id dasooqa >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin dasooqa
mkdir -p "$APP"
cp -r public server.js package.json package-lock.json .env.example "$APP"/
cd "$APP"
npm ci --omit=dev
if [ ! -f .env ]; then
  cp .env.example .env
  read -rsp "اكتب كلمة سر لوحة التحكم (8 حروف أو أكثر): " PW; echo
  [ ${#PW} -ge 8 ] || { echo "قصيرة"; exit 1; }
  sed -i "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=$PW|" .env
fi
mkdir -p data && chown -R dasooqa:dasooqa "$APP" && chmod 600 .env

echo "== 3) تشغيل المتجر كخدمة =="
cat > /etc/systemd/system/dasooqa.service <<UNIT
[Unit]
Description=DASOOQA store
After=network.target
[Service]
User=dasooqa
WorkingDirectory=$APP
ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning server.js
Restart=always
Environment=NODE_ENV=production
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now dasooqa
systemctl restart dasooqa

echo "== 4) nginx =="
SERVER_NAME="${DOMAIN:-_}"
[ -n "$DOMAIN" ] && SERVER_NAME="$DOMAIN www.$DOMAIN"
cat > /etc/nginx/sites-available/dasooqa <<NGX
server {
  listen 80;
  server_name $SERVER_NAME;
  client_max_body_size 8m;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
  }
}
NGX
ln -sf /etc/nginx/sites-available/dasooqa /etc/nginx/sites-enabled/dasooqa
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
command -v ufw >/dev/null && { ufw allow OpenSSH >/dev/null; ufw allow 'Nginx Full' >/dev/null; } || true

echo "== 5) شهادة HTTPS =="
if [ -n "$DOMAIN" ]; then
  apt-get install -y certbot python3-certbot-nginx
  certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" --redirect --agree-tos --register-unsafely-without-email -n \
    || echo "!! الشهادة ما انسوت. تأكد إن الدومين يأشر على IP السيرفر وشغّل: certbot --nginx -d $DOMAIN -d www.$DOMAIN"
fi
sleep 1
curl -fs http://127.0.0.1:3000/api/health >/dev/null && echo "✅ المتجر شغال" || { echo "❌ المتجر ما اشتغل، شوف: journalctl -u dasooqa -n 50"; exit 1; }
