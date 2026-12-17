#!/usr/bin/env bash
# تحديث ملفات المتجر بدون ما تنمسح البيانات (الطلبات والحسابات والصور)
#   sudo bash deploy/update.sh
set -euo pipefail
APP=/opt/dasooqa
cp -r public server.js package.json package-lock.json "$APP"/
NODE_BIN=$(grep -oP "^ExecStart=\\K\\S+" /etc/systemd/system/dasooqa.service)
cd "$APP" && PATH="$(dirname "$NODE_BIN"):$PATH" npm ci --omit=dev
# الكود ملك root (المتجر ما يكدر يعدّل كوده)، والمتجر يكتب بس بمجلد data
chown -R root:root "$APP" && mkdir -p "$APP/data" && chown -R dasooqa:dasooqa "$APP/data"
chown root:dasooqa "$APP/.env" && chmod 640 "$APP/.env"
# حماية الخدمة: ما تكدر تكتب برّا مجلد data ولا تاخذ صلاحيات أعلى
mkdir -p /etc/systemd/system/dasooqa.service.d
cat > /etc/systemd/system/dasooqa.service.d/harden.conf <<HARDEN
[Service]
NoNewPrivileges=yes
ProtectSystem=strict
ReadWritePaths=$APP/data
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
LockPersonality=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
UMask=0027
HARDEN
systemctl daemon-reload
systemctl restart dasooqa && sleep 1
PORT=$(grep "^PORT=" "$APP/.env" | cut -d= -f2); curl -fs "http://127.0.0.1:${PORT:-3000}/api/health" >/dev/null && echo "✅ تحدّث" || journalctl -u dasooqa -n 30
