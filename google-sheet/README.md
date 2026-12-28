# Google Sheet API

## Auto deploy จาก GitHub / Auto deploy from GitHub

เมื่อไฟล์ `google-sheet/*.gs` หรือ `appsscript.json` ถูก merge เข้า `main`
workflow `.github/workflows/deploy-apps-script.yml` จะทำงานเอง:
1. รันเทสต์ฝั่ง Apps Script.
2. เทียบกับโปรเจกต์ Apps Script จริง. ถ้ามีไฟล์ที่ไม่อยู่ใน repo จะหยุด เพื่อไม่ให้ไฟล์นั้นถูกลบ.
3. `clasp push` แล้วย้าย deployment เดิม (`AKfycbz05f1…`) ไปเวอร์ชันใหม่. URL `/exec` ไม่เปลี่ยน.
4. เรียก API เพื่อตรวจว่าใช้งานได้.

When `google-sheet/*.gs` or `appsscript.json` is merged into `main`, the workflow
runs the Apps Script tests, compares with the live project (stops if the live
project has files the repo lacks), pushes with clasp, moves the existing
deployment to a new version (same `/exec` URL) and smoke-tests the API.

### ตั้งค่าครั้งเดียว / One-time setup

1. เปิด https://script.google.com/home/usersettings แล้วเปิด **Google Apps Script API**.
2. ในคอมพิวเตอร์ที่มี Node.js รัน:
   ```
   npx @google/clasp@2.4.2 login
   ```
   ล็อกอินด้วยบัญชีเจ้าของสคริปต์. จะได้ไฟล์ `.clasprc.json` ในโฟลเดอร์ผู้ใช้
   (Windows: `%USERPROFILE%\.clasprc.json`, Mac: `~/.clasprc.json`).
3. ใน GitHub repo → Settings → Secrets and variables → Actions → New repository secret:
   - `CLASPRC_JSON` = เนื้อหาทั้งหมดของ `.clasprc.json`
   - `APPS_SCRIPT_ID` = Script ID (Apps Script → ⚙️ การตั้งค่าโปรเจกต์ / Project settings → รหัสสคริปต์ / Script ID)
4. ไปที่แท็บ Actions → **Deploy Apps Script** → Run workflow เพื่อลองครั้งแรก.

ถ้ายังไม่ได้ตั้ง secret workflow จะข้ามการ deploy (ไม่ขึ้นสีแดง).
If the secrets are not set the workflow skips the deploy.

ฟังก์ชันที่ต้องกด ▶ เองใน Apps Script (เช่น `setupMachineSheetSync`, `syncAllMachineSheetsNow`)
ไม่ถูกรันอัตโนมัติ / Functions that must be run once by hand are not run automatically.

## Automatic deploy with clasp

Run once from the project root:

```powershell
powershell -ExecutionPolicy Bypass -File .\google-sheet\push-apps-script.ps1 -Create -Deploy
```

This creates a standalone Google Apps Script project, pushes `Code.gs`, and deploys it as a web app. Google OAuth login is still required the first time because Google does not allow creating or deploying Apps Script without account consent.

After deployment, open the Apps Script web app URL with `?action=setup` once. The script will create the OEE Google Sheet database automatically and import `machines`, `product_master`, and `downtime_catalog`.

If you already have an Apps Script project:

```powershell
powershell -ExecutionPolicy Bypass -File .\google-sheet\push-apps-script.ps1 -ScriptId YOUR_SCRIPT_ID -Deploy
```

Then put the Web app URL in `.env.local`:

```env
VITE_APPS_SCRIPT_URL=https://script.google.com/macros/s/xxxx/exec
```

## งานคลังสินค้า / Warehouse work

`WarehouseWork.gs` เก็บข้อมูลของ `docs/warehouse-work.html` ในแท็บ `คลัง-งาน / Warehouse jobs` และ
`คลัง-บันทึกเวลา / Warehouse log` (สร้างเองเมื่อใช้ครั้งแรก) /
stores the data of `docs/warehouse-work.html` in these two tabs, made on first use.

## Manual fallback

1. Create a Google Sheet.
2. Import `machines.csv` and `product_master.csv` as separate tabs if you want the master data visible in Sheets.
3. Open Extensions > Apps Script.
4. Paste `Code.gs`.
5. Run `setupProductionWorkbook` once.
6. Deploy as Web app.
7. Set access to the users who will submit production data.
8. Put the Web app URL in `.env.local` as `VITE_APPS_SCRIPT_URL=...`.

The web app posts as `text/plain` so Apps Script can receive entries without a browser preflight request.
