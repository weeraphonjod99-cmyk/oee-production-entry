# OEE Production Entry

เว็บแอพสำหรับกรอกยอดผลิตจาก master data ใน `OEE-2026.xlsx` และดู dashboard กำลังผลิตรายเครื่อง โดยเก็บข้อมูลจริงผ่าน Google Sheet / Apps Script

## Features

- กรอกยอดผลิต Good, NG, Test, เวลาหยุด และเวลาทำงานตามเครื่อง/รุ่น/กะ
- Dashboard แสดง OEE, Availability, Quality, Downtime, trend และอัตราใช้กำลังผลิตรายเครื่อง
- ตาราง utilization รายเครื่องคำนวณ Target, Actual, Gap และ Utilization % จากสูตรเดียวกับ KPI sheet
- เก็บข้อมูลลง Google Sheet ผ่าน Apps Script; ถ้ายังไม่ตั้งค่า URL จะใช้ localStorage สำหรับทดลองในเครื่อง

## Run local

อย่าเปิด `index.html` ตรง ๆ แบบ `file://` เพราะ React/Vite จะถูก browser บล็อก CORS แล้วหน้าขาว

วิธีง่ายสุด: ดับเบิลคลิก `start-oee-app.cmd`

```powershell
pnpm install
pnpm dev
```

แล้วเปิด `http://127.0.0.1:5173/`

ตรวจว่าโค้ดใน `src/` build ผ่าน (ผลลัพธ์อยู่ใน `dist/` ซึ่งไม่ถูก commit):

```powershell
pnpm build
pnpm preview
```

รันชุดทดสอบทั้งหมด:

```powershell
pnpm test
```

`tests/capacitySource.test.ts` ต้องใช้ไฟล์ XLSX กำลังผลิตที่ดาวน์โหลดมา: ตั้ง `CAPACITY_XLSX=path\to\file.xlsx` ก่อนรัน ถ้าไม่ตั้งจะถูกข้าม

## Google Sheet

Copy `google-sheet/Code.gs` ไปใส่ใน Apps Script ของ Google Sheet แล้ว deploy เป็น Web app จากนั้นสร้าง `.env.local`

```env
VITE_APPS_SCRIPT_URL=https://script.google.com/macros/s/xxxx/exec
```

ถ้าไม่ได้ใส่ URL แอพจะเก็บรายการทดลองไว้ใน browser localStorage ก่อน

## Deploy GitHub Pages

GitHub Pages ใช้ branch `main` โฟลเดอร์ `/docs`

เว็บที่ใช้งานจริงใน `docs/` ถูกแก้ไขโดยตรง (มี patch ที่ไม่มีใน `src/`) จึง **ไม่ได้** สร้างจาก `pnpm build` อีกแล้ว: `pnpm build` เขียนลง `dist/` เพื่อไม่ให้ทับเว็บจริง เมื่อแก้ไฟล์ใน `docs/` ให้เปลี่ยนค่า `?v=` ของไฟล์นั้นใน `docs/index.html` ด้วย เพื่อให้เบราว์เซอร์โหลดไฟล์ใหม่
