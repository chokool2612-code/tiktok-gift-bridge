// tiktok-gift-bridge (v2)
// ฟังของขวัญ + ไลก์จากไลฟ์ TikTok แล้วเก็บเป็นคิว ให้ Minecraft (ฝั่ง behavior pack) มาดึงไปทีละชิ้นผ่าน HTTP
//
// ตัวแปร environment:
//   TIKTOK_USERNAME  ชื่อบัญชี TikTok ที่ไลฟ์ (ไม่ต้องมี @)
//   SECRET_KEY       รหัสลับ (ต้องตรงกับในสคริปต์ Minecraft)
//   SIGN_API_KEY     API key จาก https://www.eulerstream.com (ฟรี) กัน 403 / โดนจำกัดโควตา
//   LIKE_MILESTONE   ทุกกี่ไลก์สะสมให้มีระเบิด (ค่าเริ่มต้น 50, 0 = ปิด)
//   LIKE_THRESHOLD   ทุกกี่ไลก์ให้มีมุกเบาๆ (ค่าเริ่มต้น 0 = ปิด)
//
// endpoint:
//   GET /next-gift?key=SECRET_KEY   -> ดึงเหตุการณ์ถัดไป (ของขวัญก่อนไลก์) ถ้าไม่มีจะได้ {gift: null}
//   GET /health                     -> เช็คสถานะ

const express = require("express");

const TIKTOK_USERNAME = process.env.TIKTOK_USERNAME || "sinon2255";
const SECRET_KEY = process.env.SECRET_KEY || "chogoon";
const SIGN_API_KEY = process.env.SIGN_API_KEY || "";
const PORT = process.env.PORT || 3000;

const app = express();

// ---- ไลก์ ----
const LIKE_THRESHOLD = Number(process.env.LIKE_THRESHOLD ?? 0);
const LIKE_MILESTONE = Number(process.env.LIKE_MILESTONE ?? 50);
const likeQueue = [];
const MAX_LIKE_QUEUE = 5;
let pendingLikes = 0;
let totalLikes = 0;
let lastLiker = "unknown";

// ---- ของขวัญ ----
const giftQueue = [];
const MAX_QUEUE = 50;
let connected = false;

function pushGift(g) {
  giftQueue.push({ type: "gift", ...g, timestamp: Date.now() });
  if (giftQueue.length > MAX_QUEUE) giftQueue.shift();
  console.log(`[gift] ${g.sender} ส่ง ${g.giftName} x${g.repeatCount} (${g.diamondCount} เพชร)`);
}

function handleGift(data) {
  const type = data.giftDetails?.giftType ?? data.giftType;
  // ของขวัญคอมโบ (giftType 1) รอ repeatEnd ก่อนค่อยนับ
  if (type === 1 && !data.repeatEnd) return;
  pushGift({
    sender: data.user?.uniqueId || data.user?.nickname || "unknown",
    giftName: data.giftDetails?.giftName ?? data.giftName ?? String(data.giftId),
    giftId: data.giftId,
    repeatCount: data.repeatCount || 1,
    diamondCount: data.giftDetails?.diamondCount ?? data.diamondCount ?? 0,
  });
}

function handleLike(data) {
  const c = data.likeCount || 1;
  lastLiker = data.user?.uniqueId || data.user?.nickname || lastLiker;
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
}

async function connectToTikTok() {
  let lib;
  try {
    lib = await import("tiktok-live-connector");
  } catch (e) {
    console.error("โหลดไลบรารี tiktok-live-connector ไม่ได้:", e?.message || e);
    return;
  }
  const { TikTokLiveConnection } = lib;
  const connection = new TikTokLiveConnection(TIKTOK_USERNAME, SIGN_API_KEY ? { signApiKey: SIGN_API_KEY } : {});

  let retryScheduled = false;
  const retry = (ms) => {
    if (retryScheduled) return;
    retryScheduled = true;
    setTimeout(connectToTikTok, ms);
  };

  connection.on("gift", handleGift);
  connection.on("like", handleLike);
  connection.on("streamEnd", () => console.log("ไลฟ์จบแล้ว รอไลฟ์รอบหน้า..."));
  connection.on("disconnected", () => {
    connected = false;
    console.warn("หลุดจากไลฟ์ กำลังเชื่อมต่อใหม่...");
    retry(10000);
  });
  connection.on("error", (err) => {
    console.error("TikTok error:", String(err?.info || err?.exception?.message || err).slice(0, 300));
  });

  connection
    .connect()
    .then((state) => {
      connected = true;
      console.log(`เชื่อมต่อไลฟ์ของ @${TIKTOK_USERNAME} สำเร็จ (roomId=${state.roomId})`);
    })
    .catch((err) => {
      connected = false;
      console.error("เชื่อมต่อ TikTok ไม่สำเร็จ, จะลองใหม่ใน 30 วินาที:", String(err?.message || err).slice(0, 300));
      if (!SIGN_API_KEY) console.error("คำใบ้: ถ้าโดน 403/429 ให้สมัคร API key ฟรีที่ eulerstream.com แล้วใส่ใน SIGN_API_KEY");
      retry(30000);
    });
}

app.get("/health", (req, res) => {
  res.json({ ok: true, connected, queued: giftQueue.length, likesQueued: likeQueue.length, totalLikes });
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
