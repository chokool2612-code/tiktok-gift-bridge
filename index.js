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

const TIKTOK_USERNAME = process.env.TIKTOK_USERNAME || "sinon2255";
const SECRET_KEY = process.env.SECRET_KEY || "chogoon";
const PORT = process.env.PORT || 3000;

const app = express();

// ---- ไลก์ ----
// ทุกๆ LIKE_MILESTONE ไลก์สะสม (ค่าเริ่มต้น 50) = ระเบิดตกใส่หัว (ตั้ง 0 = ปิด)
// ทุกๆ LIKE_THRESHOLD ไลก์ = มุกเบาๆ สุ่ม (ค่าเริ่มต้น 0 = ปิด)
const LIKE_THRESHOLD = Number(process.env.LIKE_THRESHOLD ?? 0);
const LIKE_MILESTONE = Number(process.env.LIKE_MILESTONE ?? 50);
const likeQueue = []; // เก็บแค่ 5 อันล่าสุด กันไลก์ท่วมจนของขวัญโดนแย่งคิว
const MAX_LIKE_QUEUE = 5;
let pendingLikes = 0;
let totalLikes = 0;
let lastLiker = "unknown";

// คิวของขวัญที่รอ Minecraft มาดึงไปเล่น (เก็บแค่ล่าสุดไม่เกิน 50 ชิ้น กันคิวบวมตอนเซิฟ Minecraft ล่ม/หลุด)
const giftQueue = [];
const MAX_QUEUE = 50;

function pushGift(data) {
  giftQueue.push({
    type: "gift",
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

  connection.on("like", (data) => {
    const c = data.likeCount || 1;
    lastLiker = data.uniqueId || data.nickname || lastLiker;
    pendingLikes += c;
    const before = totalLikes;
    totalLikes += c;
    const milestone =
      LIKE_MILESTONE > 0 && Math.floor(totalLikes / LIKE_MILESTONE) > Math.floor(before / LIKE_MILESTONE);
    if ((LIKE_THRESHOLD > 0 && pendingLikes >= LIKE_THRESHOLD) || milestone) {
      likeQueue.push({
        type: "like",
        sender: lastLiker,
        likeCount: pendingLikes,
        totalLikes,
        milestone,
        timestamp: Date.now(),
      });
      if (likeQueue.length > MAX_LIKE_QUEUE) likeQueue.shift();
      console.log(`[like] ${lastLiker} +${pendingLikes} (รวม ${totalLikes})${milestone ? " ★ milestone" : ""}`);
      pendingLikes = 0;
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
  res.json({ ok: true, queued: giftQueue.length, likesQueued: likeQueue.length, totalLikes });
});

app.get("/next-gift", (req, res) => {
  if (req.query.key !== SECRET_KEY) {
    return res.status(403).json({ error: "รหัสลับไม่ถูกต้อง" });
  }
  // ของขวัญมาก่อนไลก์เสมอ
  const gift = giftQueue.shift() || likeQueue.shift() || null;
  res.json({ gift });
});

app.listen(PORT, () => {
  console.log(`tiktok-gift-bridge ทำงานที่พอร์ต ${PORT}`);
  connectToTikTok();
});
