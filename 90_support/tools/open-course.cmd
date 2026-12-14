@echo off
rem ================================================================================================
rem open-course.cmd: double-click to read the course in a browser, on this computer and on a phone
rem ================================================================================================
rem Runs 90_support\tools\serve.js --phone --open. The course opens in the default browser once the
rem server is ready, and this window shows the address to open on a phone on the same Wi-Fi (_HOW-TO.md,
rem "Look at it on a phone"). Keep the window open while you read; close it to stop the server.
title WhatIsMIP
node "%~dp0serve.js" --phone --open
echo.
pause
