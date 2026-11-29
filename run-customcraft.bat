@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

echo ==================================================
echo   CustomCraft - Smart Launcher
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
set "ENABLE_DATASET_CAPTURE="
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
    if /i "!KEY!"=="ENABLE_DATASET_CAPTURE" set "ENABLE_DATASET_CAPTURE=!VAL!"
  )
)

REM Deteksi apakah ada field utama yang kosong atau masih placeholder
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
) else if "!ENABLE_DATASET_CAPTURE!"=="" (
  set "ENABLE_DATASET_CAPTURE=true"
  call :write_api_env
)

REM 4. Uji koneksi ke provider AI sebelum menjalankan aksi
call :verify_ai_connection

REM 5. Pilihan aksi (Default Enter = Jalankan Backend & Frontend)
:ask_action_menu
echo Pilih mode eksekusi:
echo   [1] Jalankan Aplikasi Web ^& Backend ^(Default - tekan Enter^)
echo   [2] Uji Akurasi AI - Semua 50 Contoh Soal ^(npm run eval^)
echo   [3] Uji Akurasi AI - Tes Cepat 5 Soal ^(npm run eval -- --limit=5^)
echo   [4] Uji Akurasi AI - Riwayat Pesanan Web ^(npm run eval -- --dataset=captured^)
echo.
set "ACTION_CHOICE="
set /p "ACTION_CHOICE=Pilihan Anda [Enter = 1]: "
for /f "tokens=1" %%X in ("!ACTION_CHOICE!") do set "ACTION_CHOICE=%%X"

if "!ACTION_CHOICE!"=="" goto launch_servers
if "!ACTION_CHOICE!"=="1" goto launch_servers
if "!ACTION_CHOICE!"=="2" goto run_eval_full
if "!ACTION_CHOICE!"=="3" goto run_eval_quick
if "!ACTION_CHOICE!"=="4" goto run_eval_captured

echo [Peringatan] Pilihan "!ACTION_CHOICE!" tidak dikenali. Silakan ketik 1, 2, 3, atau 4.
echo.
goto ask_action_menu

:launch_servers
echo.
echo [1/2] Membuka terminal Backend ^(http://localhost:!API_PORT!^)...
start "CustomCraft Backend (API)" cmd /k "cd /d ""%~dp0"" && npm run dev:api"

echo [2/2] Membuka terminal Frontend ^(http://localhost:3000^)...
start "CustomCraft Frontend (Web)" cmd /k "cd /d ""%~dp0"" && npm run dev:web"

echo.
echo Kedua server sedang berjalan di jendela terminal terpisah.
echo Dataset Capture: !ENABLE_DATASET_CAPTURE!
echo Buka browser di: http://localhost:3000
echo.
pause
exit /b 0

:run_eval_full
echo.
echo [Eval] Menguji akurasi AI pada seluruh 50 contoh soal...
call npm run eval
echo.
pause
exit /b 0

:run_eval_quick
echo.
echo [Eval] Menguji akurasi AI secara cepat pada 5 soal pertama...
call npm run eval -- --limit=5
echo.
pause
exit /b 0

:run_eval_captured
echo.
echo [Eval] Menguji akurasi AI pada riwayat pesanan terkonfirmasi ^(eval\captured-dataset.json^)...
call npm run eval -- --dataset=captured
echo.
pause
exit /b 0

:setup_api_env
echo.
echo --- Konfigurasi Environment Backend ^(apps\api\.env^) ---

:ask_base_url
if not "!AI_BASE_URL!"=="" goto check_base_url_slash
set /p "AI_BASE_URL=Masukkan AI_BASE_URL (contoh: https://xxx.trycloudflare.com/v1): "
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
for /f "usebackq delims=" %%M in (`powershell -NoProfile -Command "try { $r = Invoke-RestMethod -Uri ($env:AI_BASE_URL + '/models') -Headers @{ Authorization = ('Bearer ' + $env:AI_API_KEY) } -TimeoutSec 10; if ($r.data -and $r.data.Count -gt 0) { $r.data[0].id } } catch {}"`) do (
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
set /p "AI_MODEL=Masukkan AI_MODEL (contoh: qwen2.5:7b): "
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
if not "!WEB_ORIGIN!"=="" goto ask_capture
set /p "ORIGIN_INPUT=Masukkan WEB_ORIGIN [default http://localhost:3000]: "
if "!ORIGIN_INPUT!"=="" (
  set "WEB_ORIGIN=http://localhost:3000"
) else (
  set "WEB_ORIGIN=!ORIGIN_INPUT!"
)

:ask_capture
if not "!ENABLE_DATASET_CAPTURE!"=="" goto save_initial_env
set /p "CAPTURE_INPUT=Aktifkan ENABLE_DATASET_CAPTURE (true/false) [default true]: "
if "!CAPTURE_INPUT!"=="" (
  set "ENABLE_DATASET_CAPTURE=true"
) else (
  set "ENABLE_DATASET_CAPTURE=!CAPTURE_INPUT!"
)

:save_initial_env
call :write_api_env
goto :eof

:verify_ai_connection
echo [Cek AI] Menguji koneksi ke !AI_BASE_URL! ...
set "AI_CHECK_STATUS="
set "AI_CHECK_INFO="
for /f "usebackq tokens=1,* delims=|" %%A in (`powershell -NoProfile -Command "try { $r = Invoke-RestMethod -Uri ($env:AI_BASE_URL + '/models') -Headers @{ Authorization = ('Bearer ' + $env:AI_API_KEY) } -TimeoutSec 10; $models = @(); if ($r.data) { $models = @($r.data | ForEach-Object { $_.id }) }; if ($models.Count -gt 0 -and -not ($models -contains $env:AI_MODEL)) { Write-Output ('MODEL_MISMATCH|' + $models[0]) } else { Write-Output ('OK|' + $env:AI_MODEL) } } catch { Write-Output ('FAIL|' + $_.Exception.Message) }"`) do (
  set "AI_CHECK_STATUS=%%A"
  set "AI_CHECK_INFO=%%B"
)

if "!AI_CHECK_STATUS!"=="OK" (
  echo [OK] Provider AI terhubung ^(Model: !AI_MODEL!^).
  echo.
  goto :eof
)

if "!AI_CHECK_STATUS!"=="MODEL_MISMATCH" (
  echo [Peringatan] Koneksi berhasil, tetapi model "!AI_MODEL!" tidak terdaftar di provider.
  echo [Info] Model yang terdeteksi pada provider: !AI_CHECK_INFO!
  set /p "MODEL_FIX=Masukkan AI_MODEL baru [Enter untuk pakai !AI_CHECK_INFO!, ketik - untuk tetap pakai !AI_MODEL!]: "
  if "!MODEL_FIX!"=="" (
    set "AI_MODEL=!AI_CHECK_INFO!"
    call :write_api_env
  ) else if not "!MODEL_FIX!"=="-" (
    set "AI_MODEL=!MODEL_FIX!"
    call :write_api_env
  )
  echo [OK] Provider AI terhubung ^(Model: !AI_MODEL!^).
  echo.
  goto :eof
)

echo.
echo [Gagal] Tidak dapat terhubung ke provider AI di: !AI_BASE_URL!
if not "!AI_CHECK_INFO!"=="" echo [Detail] !AI_CHECK_INFO!
echo [Info] AI_API_KEY tetap dipertahankan. Masukkan AI_BASE_URL yang baru ^(misal URL tunnel terbaru^).
echo.

:reask_base_url
set "NEW_BASE_URL="
set /p "NEW_BASE_URL=Masukkan AI_BASE_URL baru (contoh: https://xxx.trycloudflare.com/v1): "
if "!NEW_BASE_URL!"=="" (
  echo [Peringatan] AI_BASE_URL tidak boleh kosong.
  goto reask_base_url
)
if "!NEW_BASE_URL:~-1!"=="/" set "NEW_BASE_URL=!NEW_BASE_URL:~0,-1!"
set "AI_BASE_URL=!NEW_BASE_URL!"
call :write_api_env
goto verify_ai_connection

:write_api_env
(
  echo AI_BASE_URL=!AI_BASE_URL!
  echo AI_API_KEY=!AI_API_KEY!
  echo AI_MODEL=!AI_MODEL!
  echo AI_TIMEOUT_MS=!AI_TIMEOUT_MS!
  echo API_PORT=!API_PORT!
  echo WEB_ORIGIN=!WEB_ORIGIN!
  echo ENABLE_DATASET_CAPTURE=!ENABLE_DATASET_CAPTURE!
) > "apps\api\.env"
echo [OK] Konfigurasi apps\api\.env disimpan.
goto :eof
