// tiktok-gift-bridge
// ฟังของขวัญจากไลฟ์ TikTok แล้วเก็บเป็นคิว ให้ Minecraft (ฝั่ง behavior pack) มาดึงไปทีละชิ้นผ่าน HTTP
//
// วิธีตั้งค่า:
//   1. ตั้งค่า environment variable TIKTOK_USERNAME เป็นชื่อบัญชี TikTok ที่ไลฟ์ (ไม่ต้องมี @)
//   2. ตั้งค่า SECRET_KEY เป็นรหัสลับที่ตั้งเอง (ใช้ค่าเดียวกันใน Minecraft script ด้วย กันคนอื่นมายิง endpoint เล่น)
//   3. deploy ขึ้นโฮสต์ฟรี (Render.com / Railway.app) แบบ Web Service แล้วรันคำสั่ง `npm start`
//
// endpoint:
//   GET /next-gift?key=SECRET_KEY   -> ดึงของขวัญชิ้นถัดไปในคิว (ถ้าไม่มีจะได้ {gift: null})
//   GET /health                     -> เช็คว่าเซิร์ฟเวอร์ยังทำงานอยู่ไหม

const express = require("express");
const { WebcastPushConnection } = require("tiktok-live-connector");

const TIKTOK_USERNAME = process.env.TIKTOK_USERNAME || "ใส่ชื่อ_tiktok_ตรงนี้";
const SECRET_KEY = process.env.SECRET_KEY || "เปลี่ยนรหัสลับตรงนี้ด้วย";
const PORT = process.env.PORT || 3000;

const app = express();

// คิวของขวัญที่รอ Minecraft มาดึงไปเล่น (เก็บแค่ล่าสุดไม่เกิน 50 ชิ้น กันคิวบวมตอนเซิฟ Minecraft ล่ม/หลุด)
const giftQueue = [];
const MAX_QUEUE = 50;

function pushGift(data) {
  giftQueue.push({
    sender: data.uniqueId || data.nickname || "unknown",
    giftName: data.giftName,
    giftId: data.giftId,
    repeatCount: data.repeatCount || 1,
    diamondCount: data.diamondCount || 0,
    timestamp: Date.now(),
  });
  if (giftQueue.length > MAX_QUEUE) giftQueue.shift();
  console.log(
    `[gift] ${data.uniqueId} ส่ง ${data.giftName} x${data.repeatCount} (${data.diamondCount} เพชร)`
  );
}

function connectToTikTok() {
  const connection = new WebcastPushConnection(TIKTOK_USERNAME);

  connection
    .connect()
    .then((state) => {
      console.log(`เชื่อมต่อไลฟ์ของ @${TIKTOK_USERNAME} สำเร็จ (roomId=${state.roomId})`);
    })
    .catch((err) => {
      console.error("เชื่อมต่อ TikTok ไม่สำเร็จ, จะลองใหม่ใน 15 วินาที:", err?.message || err);
      setTimeout(connectToTikTok, 15000);
    });

  connection.on("gift", (data) => {
    // ของขวัญบางแบบ (giftType 1) เป็นของขวัญต่อคอมโบ จะยิง event รัวๆ ระหว่างที่คนยังกดส่งต่อเนื่อง
    // ให้รอ repeatEnd = true ก่อนค่อยนับเป็นของขวัญจริง กันแกล้งรัวเกินจากของขวัญชิ้นเดียว
    if (data.giftType === 1) {
      if (data.repeatEnd) pushGift(data);
    } else {
      pushGift(data);
    }
  });

  connection.on("disconnected", () => {
    console.warn("หลุดจากไลฟ์ กำลังเชื่อมต่อใหม่...");
    setTimeout(connectToTikTok, 5000);
  });

  connection.on("streamEnd", () => {
    console.log("ไลฟ์จบแล้ว รอไลฟ์รอบหน้า...");
  });
}

app.get("/health", (req, res) => {
  res.json({ ok: true, queued: giftQueue.length });
});

app.get("/next-gift", (req, res) => {
  if (req.query.key !== SECRET_KEY) {
    return res.status(403).json({ error: "รหัสลับไม่ถูกต้อง" });
  }
  const gift = giftQueue.shift() || null;
  res.json({ gift });
});

app.listen(PORT, () => {
  console.log(`tiktok-gift-bridge ทำงานที่พอร์ต ${PORT}`);
  connectToTikTok();
});
