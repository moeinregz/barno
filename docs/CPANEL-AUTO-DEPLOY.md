# انتشار خودکار بارنو روی cPanel

GitHub Actions با هر پوشِ مرتبط روی `main` بیلد را در شاخهٔ `cpanel-builds`
منتشر می‌کند. در **Settings → Secrets and variables → Actions → Repository variables**
کلید `VITE_NESHAN_WEB_KEY` باید تنظیم شده باشد. این گردش‌کار از SSH استفاده نمی‌کند.

## نصب یک‌باره روی هاست

در WHM Terminal با کاربر `barnoexpress` اجرا کنید.

```bash
su - barnoexpress
```

پس از اینکه `whoami` خروجی `barnoexpress` داد، این دستورها را بزنید.
گزینهٔ `--check` فقط دانلود و صحت بسته را بررسی می‌کند.

```bash
mkdir -p "$HOME/.barno-deploy"
curl -fsSL https://raw.githubusercontent.com/moeinregz/barno/main/.github/scripts/deploy-cpanel.sh -o "$HOME/.barno-deploy/deploy.sh" &&
/bin/bash "$HOME/.barno-deploy/deploy.sh" --check
```

برای اولین انتشار واقعی، این دستور را بزنید. نتیجهٔ موفق با `Deployed` شروع می‌شود.

```bash
/bin/bash "$HOME/.barno-deploy/deploy.sh"
```

اگر وابستگی‌های همین نسخه را قبلاً با **Setup Node.js App** نصب کرده‌اید،
می‌توانید برای اولین اجرا گزینهٔ `--reuse-deps` را بدهید. اسکریپت وابستگی‌های
موجود را بررسی می‌کند و Prisma Client را با مسیر صریح اسکیمای برنامه می‌سازد.

در **cPanel → Cron Jobs** مقدار دقیقه را `*/5` و بقیهٔ زمان‌ها را `*` بگذارید و
دستور زیر را ثبت کنید.

```bash
/bin/bash /home/barnoexpress/.barno-deploy/deploy.sh >> /home/barnoexpress/.barno-deploy/deploy.log 2>&1
```

Cron فقط بستهٔ جدید را نصب می‌کند. مسیر برنامه `/home/barnoexpress/cargo-server`
است و برنامه با فایل `tmp/restart.txt` ری‌استارت می‌شود. `.env` و `uploads/`
حفظ می‌شوند. تغییر اسکیمای MySQL جدا از این گردش‌کار انجام می‌شود.
