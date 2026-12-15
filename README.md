# متجر DASOOQA: طريقة الرفع على السيرفر

هذا المجلد بيه المتجر كامل: الواجهة (`public/`) والسيرفر (`server.js`) اللي يحفظ الحسابات والسلة والطلبات وصور المنتجات بقاعدة بيانات SQLite.

## اللي تحتاجه
- **سيرفر Ubuntu**: نفس سيرفر SetZone يمشي. المتجر يشتغل جنبه على بورت ثاني وبمجلد منفصل (`/opt/dasooqa`)، وما يغيّر شي بموقع SetZone ولا بنسخة Node مالته.
- **دومين** `dasooqa.store`.

## الخطوات

### 1) وجّه الدومين على السيرفر
من لوحة الدومين، بقسم DNS، سوّي سجلين:

| النوع | الاسم | القيمة |
|---|---|---|
| A | @ | IP السيرفر (نفس IP مال SetZone) |
| A | www | IP السيرفر (نفس IP مال SetZone) |

يحتاج من دقائق لساعات حتى يشتغل.

### 2) نزّل المتجر على السيرفر
ادخل للسيرفر:
```bash
ssh root@IP_السيرفر
```
وبعدين نزّل الملفات من GitHub. الريبو خاص، فـ GitHub راح يطلب اسم المستخدم، وبمكان الباسوورد تحط **Personal Access Token** (تسويه من GitHub → Settings → Developer settings → Fine-grained tokens، بصلاحية قراءة على ريبو dasooqa-store بس):
```bash
apt-get install -y git && git clone https://github.com/aliabbaskh89-bit/dasooqa-store.git && cd dasooqa-store
```

### 3) نصّب المتجر
```bash
sudo bash deploy/install.sh dasooqa.store
```
السكربت يسألك كلمة سر لوحة التحكم، وينصّب كل شي: Node.js، والمتجر كخدمة تشتغل لوحدها، وnginx، وشهادة HTTPS.

بالنهاية لازم يطلعلك: `✅ المتجر شغال`.

### 4) جرّب
- المتجر: `https://dasooqa.store`
- لوحة التحكم: `https://dasooqa.store/admin.html` (بكلمة السر اللي كتبتها)

بأول تشغيل تنضاف المنتجات الـ 29 الحالية. عدّل أسعارها وكمياتها من لوحة التحكم.

## بعد الرفع
- **تحديث ملفات المتجر** (بدون ما تنمسح الطلبات): من داخل مجلد `dasooqa-store` بالسيرفر:
  ```bash
  git pull && sudo bash deploy/update.sh
  ```
- **نسخة احتياطية**: `sudo bash deploy/backup.sh` (تنحفظ بـ `/root/dasooqa-backups`). البيانات كلها بـ `/opt/dasooqa/data`.
- **تشوف الأخطاء**: `journalctl -u dasooqa -n 50`
- **إعادة تشغيل**: `systemctl restart dasooqa`
- **تغيير كلمة سر اللوحة**: عدّل `ADMIN_PASSWORD` بملف `/opt/dasooqa/.env` وبعدين `systemctl restart dasooqa`.

## كود "نسيت الباسوورد" (اختياري)
حتى يوصل الكود للزبون بالإيميل، عبّي إعدادات `SMTP_` بملف `/opt/dasooqa/.env`. مثلاً بـ Gmail: فعّل التحقق بخطوتين، وسوّي **App Password**، وحط:
```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=youremail@gmail.com
SMTP_PASS=كلمة-سر-التطبيق
SMTP_FROM=DASOOQA <youremail@gmail.com>
```
بدونها، الزبون اللي ينسى الباسوورد تطلعله رسالة يراسلكم بالواتساب.

## تشغيل محلي للتجربة
```bash
npm install && ADMIN_PASSWORD=testpass123 NODE_ENV=development npm start
```
وافتح `http://127.0.0.1:3000`.
