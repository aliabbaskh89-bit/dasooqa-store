#!/usr/bin/env bash
# نسخة احتياطية من قاعدة البيانات والصور إلى /root/dasooqa-backups
# تنحفظ آخر 30 يوم، والأقدم تنمسح لوحدها.
set -euo pipefail
D=/root/dasooqa-backups; DATA=/opt/dasooqa/data; mkdir -p "$D"; T=$(date +%F-%H%M)
command -v sqlite3 >/dev/null || apt-get install -y -qq sqlite3 >/dev/null
# .backup ياخذ نسخة سليمة حتى والمتجر شغال
sqlite3 "$DATA/dasooqa.db" ".backup '$D/db-$T.sqlite'"
if [ -d "$DATA/uploads" ]; then tar -czf "$D/uploads-$T.tgz" -C "$DATA" uploads; fi
find "$D" -type f -mtime +30 -delete
echo "✅ $(date '+%F %T') نسخة احتياطية: $D/db-$T.sqlite"
