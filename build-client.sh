#!/bin/sh
# ساخت فرانت‌اند و کپی در server/public (لازم است بعد از هر تغییر در پوشه‌ی client)
set -e
cd "$(dirname "$0")/client"
npm install
npm run build
rm -rf ../server/public/*
cp -r dist/* ../server/public/
echo "OK: فرانت‌اند ساخته شد. سرور را ری‌استارت کنید و در مرورگر Ctrl+F5 بزنید."
