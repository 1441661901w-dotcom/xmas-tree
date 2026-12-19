@echo off
chcp 65001 >nul
cd /d %~dp0
echo 正在生成公网 HTTPS 手机分享链接（保持本窗口和本地服务开启即可）...
echo 链接出现后（形如 https://xxxx.lhr.life）直接发给手机打开就能用摄像头和声音！
echo.
ssh -o StrictHostKeyChecking=no -R 80:localhost:5173 nokey@localhost.run
pause
