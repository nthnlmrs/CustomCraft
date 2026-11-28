@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

echo ==================================================
echo   CustomCraft - Smart Launcher (Backend ^& Web)
echo ==================================================
echo.

REM 1. Pastikan dependency terpasang
if not exist "node_modules" (
  echo [Setup] Folder node_modules belum ditemukan. Menjalankan npm install...
  call npm install
  if errorlevel 1 (
    echo [Error] npm install gagal. Periksa koneksi atau versi Node.js/npm.
    pause
    exit /b 1
  )
  echo.
)

REM 2. Pastikan apps\web\.env.local tersedia
if not exist "apps\web\.env.local" if not exist "apps\web\.env" (
  echo [Setup] Membuat apps\web\.env.local...
  > "apps\web\.env.local" echo NEXT_PUBLIC_API_URL=http://localhost:3001
  echo [OK] apps\web\.env.local dibuat ^(NEXT_PUBLIC_API_URL=http://localhost:3001^).
  echo.
)

REM 3. Baca nilai existing dari apps\api\.env jika ada
set "AI_BASE_URL="
set "AI_API_KEY="
set "AI_MODEL="
set "AI_TIMEOUT_MS="
set "API_PORT="
set "WEB_ORIGIN="
set "NEEDS_API_ENV=0"

if not exist "apps\api\.env" (
  set "NEEDS_API_ENV=1"
  echo [Info] File apps\api\.env belum ditemukan. Memulai setup interaktif...
) else (
  for /f "usebackq tokens=1,* delims==" %%A in ("apps\api\.env") do (
    set "KEY=%%~A"
    set "VAL=%%~B"
    if /i "!KEY!"=="AI_BASE_URL" set "AI_BASE_URL=!VAL!"
    if /i "!KEY!"=="AI_API_KEY" set "AI_API_KEY=!VAL!"
    if /i "!KEY!"=="AI_MODEL" set "AI_MODEL=!VAL!"
    if /i "!KEY!"=="AI_TIMEOUT_MS" set "AI_TIMEOUT_MS=!VAL!"
    if /i "!KEY!"=="API_PORT" set "API_PORT=!VAL!"
    if /i "!KEY!"=="WEB_ORIGIN" set "WEB_ORIGIN=!VAL!"
  )
)

REM Deteksi apakah ada field yang kosong atau masih placeholder
if "!AI_BASE_URL!"=="" set "NEEDS_API_ENV=1"
if "!AI_API_KEY!"=="" set "NEEDS_API_ENV=1"
if "!AI_API_KEY!"=="local-development-key" set "NEEDS_API_ENV=1"
if "!AI_API_KEY!"=="replace-with-your-private-key" set "NEEDS_API_ENV=1"
if "!AI_MODEL!"=="" set "NEEDS_API_ENV=1"
if "!AI_TIMEOUT_MS!"=="" set "NEEDS_API_ENV=1"
if "!API_PORT!"=="" set "NEEDS_API_ENV=1"
if "!WEB_ORIGIN!"=="" set "NEEDS_API_ENV=1"

if "!NEEDS_API_ENV!"=="1" (
  call :setup_api_env
) else (
  echo [OK] Konfigurasi apps\api\.env sudah lengkap ^(Model: !AI_MODEL!^).
  echo.
)

echo [1/2] Membuka terminal Backend ^(http://localhost:!API_PORT!^)...
start "CustomCraft Backend (API)" cmd /k "cd /d ""%~dp0"" && npm run dev:api"

echo [2/2] Membuka terminal Frontend ^(http://localhost:3000^)...
start "CustomCraft Frontend (Web)" cmd /k "cd /d ""%~dp0"" && npm run dev:web"

echo.
echo Kedua server sedang berjalan di jendela terminal terpisah.
echo Buka browser di: http://localhost:3000
echo.
pause
exit /b 0

:setup_api_env
echo.
echo --- Konfigurasi Environment Backend ^(apps\api\.env^) ---

:ask_base_url
if not "!AI_BASE_URL!"=="" goto check_base_url_slash
set /p "AI_BASE_URL=Masukkan AI_BASE_URL ^(contoh: https://xxx.trycloudflare.com/v1^): "
if "!AI_BASE_URL!"=="" (
  echo [Peringatan] AI_BASE_URL tidak boleh kosong.
  goto ask_base_url
)

:check_base_url_slash
if "!AI_BASE_URL:~-1!"=="/" set "AI_BASE_URL=!AI_BASE_URL:~0,-1!"

:ask_api_key
if "!AI_API_KEY!"=="local-development-key" set "AI_API_KEY="
if "!AI_API_KEY!"=="replace-with-your-private-key" set "AI_API_KEY="
if not "!AI_API_KEY!"=="" goto ask_model_check
set /p "AI_API_KEY=Masukkan AI_API_KEY: "
if "!AI_API_KEY!"=="" (
  echo [Peringatan] AI_API_KEY tidak boleh kosong.
  goto ask_api_key
)

:ask_model_check
if not "!AI_MODEL!"=="" goto ask_timeout
echo [Info] Mencoba mendeteksi model dari !AI_BASE_URL!/models ...
set "DETECTED_MODEL="
for /f "usebackq delims=" %%M in (`powershell -NoProfile -Command "try { $r = Invoke-RestMethod -Uri '!AI_BASE_URL!/models' -Headers @{ Authorization = 'Bearer !AI_API_KEY!' } -TimeoutSec 10; if ($r.data -and $r.data.Count -gt 0) { $r.data[0].id } } catch {}"`) do (
  set "DETECTED_MODEL=%%M"
)

if not "!DETECTED_MODEL!"=="" (
  echo [Info] Model terdeteksi: !DETECTED_MODEL!
  set /p "MODEL_INPUT=Masukkan AI_MODEL [Enter untuk pakai !DETECTED_MODEL!]: "
  if "!MODEL_INPUT!"=="" (
    set "AI_MODEL=!DETECTED_MODEL!"
  ) else (
    set "AI_MODEL=!MODEL_INPUT!"
  )
  goto ask_timeout
)

:ask_model_manual
set /p "AI_MODEL=Masukkan AI_MODEL ^(contoh: qwen2.5:7b^): "
if "!AI_MODEL!"=="" (
  echo [Peringatan] AI_MODEL tidak boleh kosong.
  goto ask_model_manual
)

:ask_timeout
if not "!AI_TIMEOUT_MS!"=="" goto ask_port
set /p "TIMEOUT_INPUT=Masukkan AI_TIMEOUT_MS [default 120000]: "
if "!TIMEOUT_INPUT!"=="" (
  set "AI_TIMEOUT_MS=120000"
) else (
  set "AI_TIMEOUT_MS=!TIMEOUT_INPUT!"
)

:ask_port
if not "!API_PORT!"=="" goto ask_origin
set /p "PORT_INPUT=Masukkan API_PORT [default 3001]: "
if "!PORT_INPUT!"=="" (
  set "API_PORT=3001"
) else (
  set "API_PORT=!PORT_INPUT!"
)

:ask_origin
if not "!WEB_ORIGIN!"=="" goto write_api_env
set /p "ORIGIN_INPUT=Masukkan WEB_ORIGIN [default http://localhost:3000]: "
if "!ORIGIN_INPUT!"=="" (
  set "WEB_ORIGIN=http://localhost:3000"
) else (
  set "WEB_ORIGIN=!ORIGIN_INPUT!"
)

:write_api_env
(
  echo AI_BASE_URL=!AI_BASE_URL!
  echo AI_API_KEY=!AI_API_KEY!
  echo AI_MODEL=!AI_MODEL!
  echo AI_TIMEOUT_MS=!AI_TIMEOUT_MS!
  echo API_PORT=!API_PORT!
  echo WEB_ORIGIN=!WEB_ORIGIN!
) > "apps\api\.env"

echo.
echo [OK] File apps\api\.env berhasil disimpan!
echo.
goto :eof
