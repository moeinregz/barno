# انتشار خودکار پروژه باربری روی cPanel

گردش‌کار `Deploy cargo tracking to cPanel` روی شاخهٔ `cargo-tracking` اجرا می‌شود.
مسیر برنامه `/home/barnoexpress/cargo-server` و کاربر SSH آن `barnoexpress` است.
در cPanel همان Node.js App باید دامنهٔ سایت را سرو کند و ورودی آن `src/index.js` باشد.

## تنظیم یک‌باره SSH

از ارائه‌دهندهٔ هاست آدرس و پورت واقعی SSH را بگیرید. حساب `barnoexpress` باید
دسترسی SSH با شل و یک محیط Node فعال برای `cargo-server` داشته باشد.
فایل‌ها با `tar` از طریق SSH منتقل می‌شوند.
اگر ورود SSH روی هاست به IPهای خاص محدود است، مسیر دسترسی Runner را با همان میزبان هماهنگ کنید.

در WHM Terminal، با کاربر حساب سایت یک کلید مستقل برای انتشار بسازید.

```bash
su - barnoexpress
umask 077
mkdir -p ~/.ssh
test -f ~/.ssh/cargo_github_actions || ssh-keygen -t ed25519 -N '' -f ~/.ssh/cargo_github_actions
touch ~/.ssh/authorized_keys
chmod 700 ~/.ssh
chmod 600 ~/.ssh/authorized_keys
if ! grep -Fq "$(cat ~/.ssh/cargo_github_actions.pub)" ~/.ssh/authorized_keys; then
  printf 'restrict %s\n' "$(cat ~/.ssh/cargo_github_actions.pub)" >> ~/.ssh/authorized_keys
fi
```

خروجی `cat ~/.ssh/cargo_github_actions` را مستقیماً در GitHub Secret قرار دهید.
کلید خصوصی را در سورس یا چت قرار ندهید.

برای احراز هویت **خود سرور**، در ترمینال WHM با کاربر root از
`cat /etc/ssh/ssh_host_ed25519_key.pub` نوع کلید و بخش Base64 را بردارید.
اگر ارائه‌دهنده مسیر یا نوع دیگری دارد، کلید عمومی فعال SSH را از او بگیرید.
یک خط به شکل زیر بسازید. برای پورت ۲۲ از قالب اول و برای پورت دیگر از قالب دوم استفاده کنید.

```text
SSH_HOST ssh-ed25519 BASE64_HOST_KEY
[SSH_HOST]:SSH_PORT ssh-ed25519 BASE64_HOST_KEY
```

## ثبت در GitHub

مسیر **Settings → Secrets and variables → Actions** را باز کنید.

| بخش | نام | مقدار |
|---|---|---|
| Variables | `CPANEL_SSH_HOST` | نام میزبان یا IPv4 واقعی SSH |
| Variables | `CPANEL_SSH_PORT` | پورت SSH، در صورت تفاوت با ۲۲ |
| Variables | `VITE_NESHAN_WEB_KEY` | کلید وب نشان که در بیلد قبلی استفاده شد |
| Secrets | `CPANEL_SSH_KEY` | متن کامل کلید خصوصی اختصاصی انتشار |
| Secrets | `CPANEL_KNOWN_HOSTS` | خط `known_hosts` ساخته‌شده با کلید عمومی سرور |

در **Actions** تازه‌ترین اجرای شاخهٔ `cargo-tracking` را باز کنید و
**Re-run jobs → Re-run all jobs** را بزنید. نتیجهٔ مرحلهٔ پایانی باید هم API و هم
سرو شدن فایل جاوااسکریپت بیلد جدید را تأیید کند.

## تغییرات سایت

پوش تغییرات `client/` یا `server/` روی شاخهٔ `cargo-tracking` انتشار را شروع می‌کند.
فایل‌های `.env` و `uploads/` روی میزبان حفظ می‌شوند. تغییر اسکیمای MySQL
باید طبق روال جداگانهٔ بکاپ و به‌روزرسانی دیتابیس انجام شود.
