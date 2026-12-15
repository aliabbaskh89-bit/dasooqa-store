#!/usr/bin/env bash
# تحديث ملفات المتجر بدون ما تنمسح البيانات (الطلبات والحسابات والصور)
#   sudo bash deploy/update.sh
set -euo pipefail
APP=/opt/dasooqa
cp -r public server.js package.json package-lock.json "$APP"/
cd "$APP" && npm ci --omit=dev && chown -R dasooqa:dasooqa "$APP"
systemctl restart dasooqa && sleep 1
curl -fs http://127.0.0.1:3000/api/health >/dev/null && echo "✅ تحدّث" || journalctl -u dasooqa -n 30
