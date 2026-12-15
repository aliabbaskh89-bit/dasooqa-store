#!/usr/bin/env bash
# نسخة احتياطية من قاعدة البيانات والصور إلى /root/dasooqa-backups
set -euo pipefail
D=/root/dasooqa-backups; mkdir -p "$D"; T=$(date +%F-%H%M)
sqlite3 /opt/dasooqa/data/dasooqa.db ".backup '$D/db-$T.sqlite'" 2>/dev/null || cp /opt/dasooqa/data/dasooqa.db "$D/db-$T.sqlite"
tar -czf "$D/uploads-$T.tgz" -C /opt/dasooqa/data uploads
find "$D" -mtime +30 -delete
echo "✅ $D"
