# tiktok-gift-bridge

ตัวฟังของขวัญจาก TikTok Live แล้วเก็บคิวไว้ให้เซิฟ Minecraft Bedrock (mcsv) มาดึงไปแกล้งเจ้าของไลฟ์

ทำทุกขั้นตอนบนมือถือได้ ไม่ต้องมีคอม

## วิธี deploy (ใช้ Render.com ฟรี)

1. เปิด GitHub บนไอโฟน สร้าง repo ใหม่ ชื่ออะไรก็ได้ เช่น `tiktok-gift-bridge`
2. อัปโหลดไฟล์ 3 ไฟล์นี้เข้า repo: `package.json`, `index.js`, `README.md`
3. ไปที่ https://render.com สมัคร/ล็อกอินด้วย GitHub
4. กด **New** → **Web Service** → เลือก repo ที่เพิ่งสร้าง
5. ตั้งค่า:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
6. ไปที่แท็บ **Environment** เพิ่มตัวแปร:
   - `TIKTOK_USERNAME` = ชื่อบัญชี TikTok ที่ไลฟ์ (ไม่ต้องมี @)
   - `SECRET_KEY` = ตั้งรหัสลับเอง (จำไว้ จะต้องใส่ค่าเดียวกันในสคริปต์ฝั่ง Minecraft)
7. กด **Deploy** รอสักครู่ จะได้ URL ประมาณ `https://tiktok-gift-bridge-xxxx.onrender.com`
8. ทดสอบเปิด `https://ที่อยู่ของคุณ/health` ในเบราว์เซอร์ ต้องเห็น `{"ok":true,"queued":0}`

เอา URL นี้ (`https://ที่อยู่ของคุณ/next-gift?key=SECRET_KEY`) ไปใส่ในสคริปต์ฝั่ง behavior pack (ไฟล์ `scripts/main.js` ของ addon)

## หมายเหตุ

- แพลนฟรีของ Render จะพักเซิร์ฟเวอร์ถ้าไม่มีคนเรียกนานๆ (sleep หลังไม่มีคนใช้ ~15 นาที) ทำให้ต้องรอตื่นรอบแรกไม่กี่สิบวินาที ถ้าไลฟ์บ่อยๆ แนะนำตั้ง uptime monitor (เช่น UptimeRobot) ยิง `/health` ทุก 5 นาทีกันหลับ
- ห้ามแชร์ `SECRET_KEY` หรือ URL เต็มให้คนอื่น ไม่งั้นมีคนมายิง endpoint เล่นปลอมของขวัญเข้าเซิฟได้
