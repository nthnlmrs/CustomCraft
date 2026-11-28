@echo off
setlocal
cd /d "%~dp0"

echo ============================================
echo   CustomCraft - Menjalankan Backend ^& Web
echo ============================================

if not exist "node_modules" (
  echo [Info] Folder node_modules belum ada. Menjalankan npm install...
  call npm install
  if errorlevel 1 (
    echo [Error] npm install gagal.
    pause
    exit /b 1
  )
)

if not exist "apps\api\.env" (
  echo [Peringatan] apps\api\.env belum ditemukan.
  echo Salin apps\api\.env.example ke apps\api\.env lalu isi AI_BASE_URL, AI_API_KEY, dan AI_MODEL.
)

if not exist "apps\web\.env.local" if not exist "apps\web\.env" (
  echo [Peringatan] apps\web\.env.local belum ditemukan.
  echo Salin apps\web\.env.example ke apps\web\.env.local.
)

echo [1/2] Membuka terminal Backend (http://localhost:3001)...
start "CustomCraft Backend (API)" cmd /k "cd /d ""%~dp0"" && npm run dev:api"

echo [2/2] Membuka terminal Frontend (http://localhost:3000)...
start "CustomCraft Frontend (Web)" cmd /k "cd /d ""%~dp0"" && npm run dev:web"

echo.
echo Kedua terminal telah dijalankan.
echo Akses aplikasi di browser: http://localhost:3000
echo.
pause
