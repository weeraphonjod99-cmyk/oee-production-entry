(() => {
  "use strict";

  // Thai + English everywhere (see CLAUDE.md). The compiled app and some older add-ons
  // show Thai-only text; this adds the English after it as "ไทย / English".
  // Numbers, dates and Thai month names in the text are kept as they are: the lookup key
  // replaces them with {n} (number) and {m} (month), and the same values go back into
  // the English in the same order. Plain values such as "110 คน" are left alone.
  // To cover a new label, add "Thai key": "English" below; check the key with
  // window.__JRTL_BILINGUAL_KEY__("text as shown").
  const EN = {
    "ออนไลน์": "Online",
    "ข้อมูลวันที่{n} ·{n} รายการ · อัปเดต{n}": "Data {n} · {n} records · updated {n}",
    "ทุกกะ": "All shifts",
    "กลางวัน": "Day",
    "กลางคืน": "Night",
    "ล่าสุด": "Latest",
    "ไม่มีเป้า": "No target",
    "{n} ชิ้น · เป้าครอบคลุม{n} ของรายการ": "pcs · target covers {n2}",
    "{n} จากวันก่อน": "vs prev. day",
    "เดินเครื่อง × คุณภาพ": "Availability × Quality",
    "{n} ชม. เดิน": "h run",
    "มากสุด: ซ่อมแม่พิมพ์": "Top: Mold repair",
    "{n} เครื่องต่ำกว่าเป้า ·{n} ไม่มีเป้า": "below target · {n2} no target",
    "เรียงตามยอดที่ขาดจากเป้า": "Sorted by shortfall",
    "ทุกเครื่องที่มีเป้าถึงเป้าแล้ว": "All machines with a target met it",
    "นาที ·{n}": "min · {n}",
    "ซ่อมแม่พิมพ์": "Mold repair",
    "ตรวจสอบ": "Inspection",
    "ตรวจงาน": "Inspection",
    "หยุดตามแผน": "Planned stop",
    "เปลี่ยนรุ่น": "Changeover",
    "เปลี่ยนวัตถุดิบ": "Material change",
    "ซ่อมเครื่อง": "Machine repair",
    "หยุดไม่ทราบสาเหตุ": "Unknown stop",
    "ผลผลิต": "Output",
    "เป้าหมาย": "Target",
    "ดูเป็นตาราง": "View as table",
    "วันที่": "Date",
    "เป้า": "Target",
    "ถึงเป้า": "Attainment",
    "หยุด (ชม.)": "Downtime (h)",
    "ซ่อนกราฟที่ซ้ำ": "Hide duplicate charts",
    "แสดงกราฟทั้งหมด": "Show all charts",
    "ภาพรวม": "Overview",
    "ติดตามกำลังผลิตรายเครื่อง": "Machine tracker",
    "ตัวกรองและสรุปช่วงที่เลือก": "Filters & summary",
    "ยอดผลิตเทียบเป้าหมาย": "Output vs target",
    "การสูญเสียและ OEE": "Losses & OEE",
    "สรุปรายเดือน": "Monthly summary",
    "การเปลี่ยนรุ่นและการบำรุงรักษา": "Changeovers & maintenance",
    "กำลังคน": "Manpower",
    "สรุปผลผลิต วิเคราะห์เวลาสูญเสีย และติดตามการปรับปรุง": "Output summary, loss analysis and improvement tracking",
    "ทุกเครื่อง": "All machines",
    "ข้อมูลเดือนปัจจุบันถึง{n} (ยังไม่ครบเดือน)": "Current month to {n} (month not complete)",
    "ผลผลิตรวม{n} เดือน": "{n}-month output",
    "เดือนล่าสุด ({n})": "Latest month ({n})",
    "เดือนที่ผลิตสูงสุด": "Best month",
    "ไม่พบลูกค้า": "No customer",
    "ดูเป็นตาราง: ยอดผลิตรายเดือนแยกตามลูกค้า": "Table: monthly output by customer",
    "รวม": "Total",
    "ชม. เดิน": "Run h",
    "โหลดทะเบียนลูกค้าไม่สำเร็จ · สีเทา = ชิ้นงานที่ยังหาลูกค้าในทะเบียนแม่พิมพ์ไม่พบ": "Customer registry failed to load · grey = parts with no customer in the mold registry",
    "จับคู่ลูกค้าจากทะเบียนแม่พิมพ์แล้ว · สีเทา = ชิ้นงานที่ยังหาลูกค้าในทะเบียนแม่พิมพ์ไม่พบ": "Customers matched from the mold registry · grey = parts with no customer found",
    "กำลังจับคู่ลูกค้าจากทะเบียนแม่พิมพ์…": "Matching customers from the mold registry…",
    "รายเดือน": "Monthly",
    "OEE เฉลี่ย": "Avg OEE",
    "OEE เดือนล่าสุด": "Latest month OEE",
    "OEE (%) · เส้นประ ={n}": "OEE (%) · dashed = {n}",
    "OEE · เส้นประ{n}": "OEE · dashed {n}",
    "รายสัปดาห์": "Weekly",
    "รายวัน": "Daily",
    "■ ผลผลิตจริง": "■ Actual output",
    "เครื่องปั๊ม{n}#–{n}# · เดือน{n} · สรุปถึง{n}": "Press {n}#–{n}# · month {n} · to {n}",
    "เครื่องปั๊ม{n}#–{n}# · เดือน{n} · แสดงวันที่มีบันทึกการผลิต": "Press {n}#–{n}# · month {n} · days with records",
    "รายละเอียดผลผลิตและเวลารายสัปดาห์ ({n} ช่วง)": "Weekly output and time details ({n} periods)",
    "ช่วงเวลา": "Period",
    "ผลิตดี (ชิ้น)": "Good (pcs)",
    "ทดลอง (ชิ้น)": "Trial (pcs)",
    "ผลิตรวม (ชิ้น)": "Total (pcs)",
    "เดินเครื่อง/ผลิต (นาที)": "Run (min)",
    "เวลาหยุด (นาที)": "Downtime (min)",
    "เวลาหยุด (ชม.)": "Downtime (h)",
    "ผลผลิตรายสัปดาห์": "Weekly output",
    "ผลผลิตสะสม": "Cumulative output",
    "เดินเครื่อง": "Run time",
    "เวลาหยุด": "Downtime",
    "ยังไม่มีข้อมูลการผลิตรายวันในเดือนนี้": "No daily production data this month yet",
    "เลือกวันที่": "Select date",
    "เลือกเดือน": "Select month",
    "ยอดผลิตจริง": "Actual output",
    "{n} รายการบันทึก": "{n} records",
    "เป้าหมายที่จับคู่ได้": "Matched target",
    "จับคู่เป้าได้{n} รายการ": "Target matched {n} records",
    "เทียบเป้าหมาย": "Vs target",
    "ไม่มีข้อมูล": "No data",
    "ยังสรุปผลเทียบเป้าทั้งวันไม่ได้": "Cannot compare the full day with target yet",
    "แท่ง = ผลิตจริง (สีตาม % เทียบเป้า) · เส้นตั้งสีเข้ม = เป้าหมาย · เรียงจากผลิตมากไปน้อย": "Bar = actual (colour by % of target) · dark tick = target · sorted by output",
    "{n} เครื่อง ·{n} รายการ · ผลิต{n} ชิ้น": "{n} machines · {n} records · {n} pcs",
    "ไม่มีรายการผลิตในวันที่และกะที่เลือก": "No production on the selected date and shift",
    "ไม่ระบุชิ้นงาน": "No part",
    "กะ ไม่ระบุ": "Shift not set",
    "เดิน{n} · หยุด{n} นาที": "Run {n} · stop {n} min",
    "เดิน{n} · หยุด{n} ชม.": "Run {n} · stop {n} h",
    "ไม่มีข้อมูลเวลาแยกประเภท": "No time breakdown",
    "ไม่มีแผนการผลิต": "No production plan",
    "ไม่มีรายการผลิตในวันที่เลือก": "No production on the selected date",
    "วันที่{n} (ทุกกะ) ไม่มีรายการผลิต · เครื่องในทะเบียนจะแสดงยอด{n} และยังไม่มีเป้าหมายจากรายการผลิตให้เทียบ": "{n} (all shifts) has no production · registered machines show {n} and have no target to compare",
    "นับรายการผลิตที่บันทึกเวลาเปลี่ยนรุ่นมากกว่า{n} นาที แสดงสัดส่วนจำนวนครั้งที่เปลี่ยนรุ่นของแต่ละเครื่องในวันที่เลือก": "Counts records with changeover over {n} min; share of changeovers per machine on the selected date",
    "ไม่พบข้อมูลสำหรับวันที่เลือก": "No data for the selected date",
    "กราฟวงกลมแสดงเฉพาะเครื่องที่มีการเปลี่ยนรุ่นมากกว่า{n} ครั้ง": "Pie shows only machines with more than {n} changeovers",
    "เปรียบเทียบจำนวนครั้งที่เปลี่ยนรุ่น รายเดือน รายสัปดาห์ และรายวัน": "Changeover counts by month, week and day",
    "จำนวนครั้งแยกตามเดือนในปี{n}": "Count by month in {n}",
    "จำนวนครั้งแยกตามสัปดาห์ · {m}": "Count by week · {m}",
    "จำนวนครั้งแยกตามวัน · {m}": "Count by day · {m}",
    "นับรายการที่มีเวลาเปลี่ยนรุ่นมากกว่า{n} นาที · เดือนที่เลือก: {m}": "Counts records with changeover over {n} min · month: {m}",
    "รีเฟรช": "Refresh",
    "กำลังพล ปัจจุบัน": "Headcount now",
    "จาก {m}": "vs {m}",
    "รับเข้า {m}": "Hires {m}",
    "เดือนก่อน{n} คน": "Previous month {n}",
    "ลาออก {m}": "Leavers {m}",
    "อัตราลาออก {m}": "Turnover {m}",
    "ลาออก ÷ กำลังพลเฉลี่ยต้น–ปลายเดือน": "Leavers ÷ average headcount",
    "กำลังพลรายเดือน ({n} เดือน)": "Monthly headcount ({n} months)",
    "แท่ง = จำนวนพนักงาน ณ สิ้นเดือน · ใต้แท่ง:": "Bar = headcount at month end · below:",
    "รายแผนก {m} เทียบ {m}": "By department {m} vs {m}",
    "คลิกแผนกเพื่อดูรายชื่อพนักงาน": "Click a department to see its staff",
    "ตารางเปรียบเทียบกำลังพลรายแผนก{n} เดือนล่าสุด": "Headcount by department, last {n} months",
    "แผนก": "Department",
    "รับเข้า / ลาออก": "Hires / Leavers",
    "ชั่วโมงหยุดเครื่องรายเดือนแยกตามสาเหตุ ·{n} เดือนล่าสุด · กดเดือนเพื่อดูรายละเอียด": "Monthly downtime hours by cause · last {n} months · click a month for details",
    "ลดลง{n} จาก {m} ({n} ชม.) · คอลัมน์ขวาสุด = เปลี่ยนจากเดือนก่อน (ชม.)": "Down {n} from {m} ({n} h) · last column = change vs previous month (h)",
    "เพิ่มขึ้น{n} จาก {m} ({n} ชม.) · คอลัมน์ขวาสุด = เปลี่ยนจากเดือนก่อน (ชม.)": "Up {n} from {m} ({n} h) · last column = change vs previous month (h)",
    "ไม่นับ{n} รายการที่เวลาผลิต + หยุดเกิน{n} ชม. ต่อรายการ (บันทึกผิดปกติ) · ไม่นับ{n} รายการที่ลงวันที่ในอนาคต": "Excludes {n} records over {n} h run + stop (abnormal) · excludes {n} future-dated records",
    "ไม่นับ{n} รายการที่เวลาผลิต + หยุดเกิน{n} ชม. ต่อรายการ (บันทึกผิดปกติ)": "Excludes {n} records over {n} h run + stop (abnormal)",
    "ยังไม่กรองข้อมูล": "No filter",
    "ทั้งหมด": "All",
    "เลือกทุกเครื่อง": "Select all machines",
    "เครื่อง": "Machine",
    "สาเหตุหลัก": "Top cause",
    "ผลิต (นาที)": "Run (min)",
    "หยุด (นาที)": "Stop (min)",
    "…และอีก{n} รายการ (แสดง{n} รายการที่หยุดนานที่สุด)": "…and {n} more (showing the {n} longest)",
    "เวลาหยุดรวม": "Total downtime",
    "เฉลี่ย{n} นาที/รายการ": "Avg {n} min/record",
    "เวลาผลิตจริง": "Actual run time",
    "{n} จาก{n} รายการมีเวลาหยุด": "{n} of {n} records have downtime",
    "ความพร้อมเดินเครื่อง": "Availability",
    "ผลิต ÷ (ผลิต + หยุด)": "Run ÷ (run + stop)",
    "สาเหตุอันดับ{n}": "Top cause #{n}",
    "{n} ชม. ·{n} ของเวลาหยุด": "{n} h · {n} of downtime",
    "รายการที่ไม่นำมาคิด": "Excluded records",
    "ผลิต + หยุดเกิน{n} ชม./รายการ": "Run + stop over {n} h/record",
    "สาเหตุการหยุด": "Downtime causes",
    "ชั่วโมงหยุดแยกตามปุ่มสาเหตุ · กดสาเหตุเพื่อกรองตารางเครื่อง ชิ้นงาน และแนวโน้ม": "Downtime hours by cause · click a cause to filter machines, parts and trend",
    "เครื่องที่หยุดมากที่สุด": "Machines with most downtime",
    "ทุกสาเหตุ · % หยุด = หยุดทั้งหมด ÷ (ผลิต + หยุด) ของเครื่องนั้น": "All causes · % stop = downtime ÷ (run + stop) for that machine",
    "% หยุด": "% stop",
    "ชิ้นงานที่ทำให้หยุดมากที่สุด": "Parts with most downtime",
    "ทุกสาเหตุ · รวมทุกเครื่องที่ผลิตชิ้นงานนั้น ·{n} อันดับแรก": "All causes · all machines making the part · top {n}",
    "เครื่องที่ผลิต": "Machines",
    "รายการที่หยุด": "Records stopped",
    "เฉลี่ย/รายการ (นาที)": "Avg/record (min)",
    "เวลาหยุดรายเดือน ({n} เดือนล่าสุดในช่วงที่เลือก)": "Monthly downtime (last {n} months in range)",
    "เวลาหยุดรายวัน": "Daily downtime",
    "ทุกสาเหตุ · ชั่วโมงหยุดรวมทุกเครื่องต่อเดือน · เลือกช่วงวันที่ไม่เกิน{n} วันในตัวกรองเพื่อดูรายวัน": "All causes · downtime hours per month · pick {n} days or fewer to see days",
    "เป้าหมายจากชีตใหม่ยังจับคู่ไม่ครบ": "Some targets from the new sheet are not matched",
    "คุณภาพ": "Quality",
    "เรียงจากสาเหตุที่เสียเวลามากที่สุด": "Sorted by time lost",
    "ล็อกช่วงหยุดให้ชัด ย้ายงานค้างก่อนถึงเวลาหยุด และตรวจเวลาที่เกินแผนทุกวัน": "Fix stop windows, clear pending work before stops and check overruns daily",
    "ผลผลิตรวมทุกเครื่องต่อวันเทียบเป้าหมาย ·{n} วันล่าสุดที่มีข้อมูลตามตัวกรอง": "Daily output of all machines vs target · last {n} days with data",
    "ช่วงที่แสดง": "Range",
    "ผลผลิตรวม": "Total output",
    "เป้าหมายรวม": "Total target",
    "ผลผลิตเทียบเป้า": "Output vs target",
    "วันที่ทำได้ตามเป้า": "Days on target",
    "แนวโน้ม (ครึ่งหลังเทียบครึ่งแรก)": "Trend (2nd half vs 1st)",
    "{n} ของเป้า": "{n} of target",
    "ต่ำกว่า{n}": "Below {n}",
    "ถึงเป้า": "Attainment",
    "เป้าหมายของวัน": "Daily target",
    "% เทียบเป้าคิดเฉพาะรายการที่จับคู่เป้าได้ · ไม่นับ{n} รายการที่ลงวันที่ในอนาคต": "% of target uses matched records only · excludes {n} future-dated records",
    "% เทียบเป้าคิดเฉพาะรายการที่จับคู่เป้าได้": "% of target uses matched records only",
    "แสดงตารางเต็ม": "Show full table",
    "กะ": "Shift",
    "ถึงวันที่": "To",
    "รายเดือน{n} เดือน · {m} – {m} · ทุกกะ": "Monthly {n} months · {m} – {m} · all shifts",
    "สถานะช่วงนี้": "Status",
    "บันทึกล่าสุด": "Last record",
    "ไม่มีเป้าในช่วงนี้": "No target in range",
    "เป้าครอบคลุม{n} ของรายการ": "Target covers {n} of records",
    "คิดจากเวลาเดินเครื่องจริง": "Based on actual run time",
    "ผลผลิตจริง": "Actual output",
    "% ถึงเป้า": "% attainment",
    "ประสิทธิภาพ": "Efficiency",
    "เวลาผลิตจริงเทียบเวลาหยุด": "Run time vs downtime",
    "ชั่วโมง": "Hours",
    "หยุด": "Stop",
    "รายละเอียดเดือนที่เลือก": "Selected month details",
    "ส่วนต่างจากเป้า": "Gap to target",
    "อัตราผลิต": "Output rate",
    "จำนวนรายการ": "Records",
    "กดที่กราฟเพื่อเลือกเดือนอื่น": "Click the chart to pick another month",
    "รวม{n} ชม.": "Total {n} h",
    "ดูข้อมูลกราฟเป็นตาราง": "View chart data as table",
    "ส่วนต่าง": "Gap",
    "ผลิตจริง (ชม.)": "Run (h)",
    "เปรียบเทียบทุกเครื่อง": "Compare all machines",
    "{m} · ทุกกะ": "{m} · all shifts",
    "เครื่องต่ำกว่าเป้า · กดชื่อเครื่องเพื่อดูกราฟของเครื่องนั้น": "Machines below target · click a name for its chart",
    "ถึงเป้า ▲": "On target ▲",
    "อัปเดตข้อมูล": "Refresh data",
    "อัปเดตล่าสุด{n}": "Updated {n}",
    "อัปเดตล่าสุด —": "Updated —",
    "{n} ตัวกรอง": "{n} filters",
    "กำลังโหลดประวัติการผลิต…": "Loading production history…",
    "รายงานใช้ประวัติจากชีตสูงสุด{n} รายการ รวมรายการในระบบตามตัวกรอง": "Uses up to {n} sheet records plus system records in the filter",
    "ไม่พบข้อมูลในช่วงวันที่ที่เลือก มีข้อมูลของเครื่อง/กะนี้ตั้งแต่{n} ถึง{n} รวม{n} รายการ": "No data in the selected range; this machine/shift has data from {n} to {n}, {n} records",
    "ใช้วันที่ล่าสุด": "Use latest date",
    "ล้างวันที่": "Clear dates",
    "วิเคราะห์เครื่องจักร · ผู้บันทึก · ชิ้นงาน · เป้าหมายต่อนาที": "By machine · recorder · part · target per minute",
    "ดูวันเดียว": "Single day",
    "ล้างคำค้น": "Clear search",
    "ล้างการค้นหา": "Clear search",
    "ใช้ตัวกรองเครื่องจักร กะ และชิ้นงานของรายงานร่วมกัน": "Shares the report's machine, shift and part filters",
    "รวมงานดี + งานเสีย (ชิ้น)": "Good + NG (pcs)",
    "ไม่พบรายการบันทึกผลิต ในช่วง{n} · ตรวจสอบแผนการผลิตหรือการบันทึกยอด": "No production records in {n} · check the plan or the entries",
    "เครื่องจักร / กะ": "Machine / Shift",
    "งานดี": "Good",
    "งานเสีย": "NG",
    "รวมดี + เสีย": "Good + NG",
    "ไม่พบรายการที่ตรงกับตัวกรอง": "No records match the filter",
    "โหลดเป้าหมายใหม่": "Reload targets",
    "รายคนอ้างอิงชื่อผู้บันทึกยอด ยังไม่ใช่เวลาทำงานเฉพาะบุคคล หากใช้บัญชีร่วมจะรวมเป็นคนเดียวกัน เวลาเป็นผลรวมรายการเครื่องจักรและอาจซ้อนกัน จึงไม่ใช่ชั่วโมงแรงงาน": "Per person uses the recorder name, not personal working time; shared accounts count as one person; times are machine-record sums that can overlap, so they are not labour hours",
    "เลือกวันจากตัวกรองด้านบน แล้วเลือกดูรายวัน รายสัปดาห์ หรือรายเดือน · เป้าหมายคำนวณจากกำลังผลิตมาตรฐาน": "Pick dates above, then daily, weekly or monthly · target from standard capacity",
    "มีข้อมูลเป้าหมาย": "Has target data",
    "ช่วง": "Period",
    "สีน้ำเงิน เส้นทึบ": "Blue solid line",
    "สีส้ม เส้นประ": "Orange dashed line",
    "= เป้าหมายการผลิตตามมาตรฐาน": "= standard production target",
    "% และเวลาเดินผลิต": "% and run time",
    "วันที่ / ช่วง": "Date / Period",
    "ชี้ที่จุดบนกราฟเพื่อดูยอดจริงและเป้าหมายของช่วงนั้น · เป้าหมาย — หมายถึงไม่มีข้อมูลเป้าหมายครบ ไม่ใช่ศูนย์": "Point at the chart for actual and target · target — means incomplete target data, not zero",
    "ยอดผลิตจริงเทียบเป้าหมาย · จำนวนรายการผลิตที่บันทึกในช่วงวันที่เลือก": "Actual vs target · records in the selected range",
    "{n} รายการ ·{n} เครื่อง": "{n} records · {n} machines",
    "มีเป้าหมาย{n} เครื่อง": "{n} machines with target",
    "ไม่มีรายการผลิต": "No production",
    "ไม่พบยอดผลิตตามตัวกรองที่เลือก": "No output for the selected filter",
    "แสดงเฉพาะเครื่องที่มีรายการผลิต · แท่งสีฟ้า = ยอดจริง · เส้นสีส้ม = เป้าหมาย · แสดงยอดเปรียบเทียบแยกตามเครื่อง": "Machines with production only · blue bar = actual · orange line = target · by machine",
    "ขอบเขต: ข้อมูลที่ระบบโหลดและผ่านตัวกรอง": "Scope: loaded data that passes the filter",
    "รายการไม่ระบุผู้บันทึก": "Records without recorder",
    "ไม่พบข้อมูลตามตัวกรองนี้ ลองเปลี่ยนช่วงวันที่ ผู้บันทึก หรือชิ้นงาน": "No data for this filter; try other dates, recorder or part",
    "กำลังโหลดข้อมูล…": "Loading data…",
    "กำลังโหลดเป้าหมาย…": "Loading targets…",
    "เป้ารวม = เป้าชิ้นต่อนาที × (เวลาผลิต + หยุดตามชีต) • เมื่อรวมหลายงาน ใช้เป้าเฉลี่ยถ่วงน้ำหนักตามเวลา • หากข้อมูลไม่ครบจะแสดง —": "Target = pcs/min × (run + sheet stop) • several jobs use a time-weighted average • — when data is incomplete",
    "เลือกวันเริ่มและวันสิ้นสุดเป็นวันเดียวกันเพื่อดูรายวัน • กราฟและรายละเอียดเปลี่ยนตามตัวกรอง": "Set the same start and end date for one day • charts follow the filter",
    "รายการ สูงสุด{n} รายการ": "records, up to {n}",
    "ยอดผลิต: สีเขียว • เวลาผลิต: สีน้ำเงิน • เวลาหยุด: สีแดง •": "Output: green • run: blue • downtime: red •",
    "กลุ่ม (เลื่อนดูได้ครบ)": "groups (scroll to see all)",
    "เปิด “รายละเอียด” เพื่อดูทุกสาเหตุหยุด เวลาเริ่ม–จบที่มีในชีต และหมายเหตุ": "Open “details” for every stop cause, start–end times and notes",
    "ก่อนหน้า": "Previous",
    "หน้า": "Page",
    "ถัดไป": "Next",
    "ปิด": "Close",
    "พบ{n} รายการ": "{n} found",
    "ไม่พบชิ้นงานที่ตรงกับตัวกรอง": "No parts match the filter",
    "ระบบการผลิต JRTL": "JRTL Production System",
    "· เลือกเดือนแยกจากตัวกรองรายสัปดาห์ด้านล่าง": "· month is picked separately from the weekly filter below",
    "+รับเข้า": "+hires",
    "−ลาออก": "−leavers",
    "· คลิกแท่งเพื่อเลือกเดือน": "· click a bar to pick a month",
    "ส{n}": "W{n}",
    "· สะสม{n}": "· cumulative {n}",
    "ดูยอดจริงและเป้าหมายแยกตามช่วง (": "Actual and target by period (",
    "ทุกเครื่องในตัวกรอง": "All machines in filter",
    "กำลังโหลดออเดอร์...": "Loading orders...",
    "ยังไม่มีประวัติล่าสุด": "No recent history",
    "ไม่มีออเดอร์การผลิต": "No production orders",
    "โหลดออเดอร์ไม่ได้": "Orders failed to load",
    "กำลังกรอก": "Entry in progress",
    "กำลังกรอกอยู่": "Entry in progress",
    "มีผู้ใช้งานกำลังกรอก": "Someone is entering",
    "เครื่องย้ำรีเวท": "Riveting machine",
    "กำลังโหลด": "Loading",
    "ไม่พบข้อมูลกำลังผลิตของกลุ่มที่เลือก": "No capacity data for the selected group",
    "ยังไม่มีข้อมูล": "No data yet",
    "ไม่มีข้อมูลตามตัวกรองนี้": "No data for this filter",
    "กำลังโหลดเป้าหมายการผลิต…": "Loading production targets…",
    "ไม่พบงานเสียในหมวดนี้ตามตัวกรอง": "No NG in this category for the filter",
    "สร้างผู้ใช้": "Create user",
    "บันทึกรหัสผ่าน": "Save password",
    "เดือน": "Month"
  };

  const MONTHS = "(?:มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม|ม\\.ค\\.|ก\\.พ\\.|มี\\.ค\\.|เม\\.ย\\.|พ\\.ค\\.|มิ\\.ย\\.|ก\\.ค\\.|ส\\.ค\\.|ก\\.ย\\.|ต\\.ค\\.|พ\\.ย\\.|ธ\\.ค\\.)";
  const TOKEN = new RegExp("(" + MONTHS + "(?:\\s?\\d{2,4})?)|([−+\\-▲▼]?\\s?\\d[\\d,.:]*(?:\\s?[–\\-/]\\s?\\d[\\d,.:]*)*%?)", "g");
  const THAI = /[฀-๿]/, LATIN = /[A-Za-z]/, WORD = /[A-Za-z]{2,}/;

  function normalize(text) {
    const src = String(text).replace(/\s+/g, " ").trim(), parts = [];
    let last = 0, match;
    TOKEN.lastIndex = 0;
    while ((match = TOKEN.exec(src))) {
      if (match.index > last) parts.push({ t: src.slice(last, match.index) });
      parts.push({ v: match[0].trim(), mon: !!match[1] });
      last = TOKEN.lastIndex;
    }
    if (last < src.length) parts.push({ t: src.slice(last) });
    const merged = [];
    for (const part of parts) {
      const a = merged[merged.length - 1], b = merged[merged.length - 2];
      if (part.v !== undefined && a && a.t !== undefined && !a.t.trim() && b && b.v !== undefined) {
        merged.pop(); b.v += a.t + part.v; b.mon = b.mon || part.mon; continue;
      }
      merged.push(part);
    }
    const values = [];
    const key = merged.map(part => part.v !== undefined ? (values.push(part.v), part.mon ? "{m}" : "{n}") : part.t).join("");
    return { key, values };
  }

  function english(text) {
    const { key, values } = normalize(text);
    const template = EN[key];
    if (!template) return null;
    // {n}/{m} take the values in order; {n2} names the 2nd value, so English can skip or reorder.
    let n = 0;
    return template.replace(/\{[nm](\d*)\}/g, (_, index) => (index ? values[Number(index) - 1] : values[n++]) ?? "");
  }
  window.__JRTL_BILINGUAL_KEY__ = text => normalize(text).key;

  const ours = new WeakSet();
  const SKIP = "script,style,textarea,input,code,pre,[contenteditable],[data-no-bilingual]";
  const translateNode = node => {
    const text = node.nodeValue;
    if (!text || !THAI.test(text)) return;
    // Text with Latin letters is usually already bilingual; only exact dictionary keys (e.g. "OEE เฉลี่ย") pass.
    if (LATIN.test(text) && !EN[normalize(text).key]) return;
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIP)) return;
    // An element that already carries its own English (in any other text inside it) is bilingual.
    const inside = document.createTreeWalker(parent, NodeFilter.SHOW_TEXT);
    for (let other; (other = inside.nextNode());) if (other !== node && !ours.has(other) && WORD.test(other.nodeValue)) return;
    const en = english(text);
    if (!en) return;
    const lead = text.match(/^\s*/)[0], trail = text.match(/\s*$/)[0];
    ours.add(node);
    node.nodeValue = lead + text.trim() + " / " + en + trail;
  };
  const translateAttrs = el => {
    for (const name of ["placeholder", "title", "aria-label"]) {
      const value = el.getAttribute?.(name);
      if (!value || !THAI.test(value) || LATIN.test(value)) continue;
      const en = english(value);
      if (en) el.setAttribute(name, value.trim() + " / " + en);
    }
  };
  const scan = root => {
    if (!root) return;
    if (root.nodeType === 3) { translateNode(root); return; }
    if (root.nodeType !== 1 || root.closest?.(SKIP)) return;
    translateAttrs(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let node;
    while ((node = walker.nextNode())) node.nodeType === 3 ? translateNode(node) : translateAttrs(node);
  };

  let pending = new Set(), queued = false;
  const flush = () => { queued = false; const roots = pending; pending = new Set(); roots.forEach(scan); };
  const queue = node => { pending.add(node); if (!queued) { queued = true; requestAnimationFrame(flush); } };
  const start = () => {
    const style = document.createElement("style");
    style.textContent = ".pd-latest{white-space:nowrap}";
    document.head.append(style);
    scan(document.body);
    new MutationObserver(records => {
      for (const record of records) {
        if (record.type === "characterData") queue(record.target);
        else if (record.type === "attributes") queue(record.target);
        else record.addedNodes.forEach(queue);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "title", "aria-label"] });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
