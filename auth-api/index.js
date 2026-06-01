const express = require('express');
const fs = require('fs');
const { AccessToken } = require('livekit-server-sdk');
const webpush = require('web-push');

// Firebase FCM — опционально, только если есть serviceAccountKey.json
let admin = null;
try {
  if (fs.existsSync('./serviceAccountKey.json')) {
    admin = require('firebase-admin');
    const serviceAccount = require('./serviceAccountKey.json');
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
    console.log('[FCM] Firebase инициализирован');
  } else {
    console.log('[FCM] serviceAccountKey.json не найден — FCM отключён');
  }
} catch(e) {
  console.warn('[FCM] Ошибка инициализации Firebase:', e.message);
}

const app = express();
app.use(express.json());

const TOKENS_FILE = './tokens.json';
let userTokens = {};
if (fs.existsSync(TOKENS_FILE)) {
  userTokens = JSON.parse(fs.readFileSync(TOKENS_FILE));
}

const pendingCalls = {};
const declinedCalls = {};
const missedCalls = {}; // { userId: [{from, room, time}] }
const activeCalls = {}; // { userId: roomName }
const onlineUsers = {}; // { userId: timestamp }

// Автоочистка зависших звонков — если звонок висит больше 3 минут
// значит end-call не пришёл (упало соединение, закрыли вкладку и т.д.)
const CALL_TIMEOUT_MS = 3 * 60 * 1000; // 3 минуты
const callStartTimes = {}; // { room: timestamp }

setInterval(() => {
  const now = Date.now();
  for (const [room, startTime] of Object.entries(callStartTimes)) {
    if (now - startTime > CALL_TIMEOUT_MS) {
      // Удалить всех участников этого звонка из activeCalls
      for (const [userId, r] of Object.entries(activeCalls)) {
        if (r === room) {
          delete activeCalls[userId];
          console.log(`[AUTO-CLEANUP] Removed stale call for ${userId}, room=${room}`);
        }
      }
      // Удалить pending если есть
      for (const [userId, call] of Object.entries(pendingCalls)) {
        if (call.room === room) {
          delete pendingCalls[userId];
        }
      }
      delete callStartTimes[room];
      console.log(`[AUTO-CLEANUP] Cleaned up stale room=${room}`);
    }
  }
}, 30000); // проверять каждые 30 секунд

const PUSH_FILE = './pushSubscriptions.json';
let pushSubscriptions = {};
if (fs.existsSync(PUSH_FILE)) {
  pushSubscriptions = JSON.parse(fs.readFileSync(PUSH_FILE));
}

webpush.setVapidDetails(
  'mailto:freezzet12@gmail.com',
  'BI_rNpNbB9m92W3SsvMimsr2uYe57rUu7GG0ui0s6_t6TnH6W-W3EbH7mzAJypZG84Ketj2l3uv1mkp42Uln59g',
  'fpy1e_NMSZOCfzjBqBeaZrhlaQmziSBhjV-3JADLva8'
);

// Список пользователей из env (для open source версии)
// Формат: '[{"id":"mom","name":"Мама","emoji":"👩","color":"#f9a8d4"}]'
const USERS = process.env.USERS
  ? JSON.parse(process.env.USERS)
  : [];

// 1. Выдача токенов для LiveKit
app.get('/getToken', async (req, res) => {
  const { room, identity } = req.query;
  if (!room || !identity) return res.status(400).send('room and identity are required');

  const apiKey = 'APIXH8zwhTfvCbs';
  const apiSecret = '6QwpgPfneAfhk5fQSihGe7JhZzC4I7ZO9GjAn3r0syYA';

  try {
    const at = new AccessToken(apiKey, apiSecret, { identity: identity });
    at.addGrant({ roomJoin: true, room: room });
    const token = await at.toJwt();
    res.send({ token });
  } catch (e) {
    res.status(500).send({ error: e.message });
  }
});

// 2. Регистрация телефона (userId + FCM Token)
app.post('/register-token', (req, res) => {
  const { userId, fcmToken } = req.body;
  if (!userId || !fcmToken) return res.status(400).send('Missing data');
  userTokens[userId] = fcmToken;
  fs.writeFileSync(TOKENS_FILE, JSON.stringify(userTokens));
  console.log(`[DEBUG] Token registered for ${userId}`);
  res.send({ status: 'ok' });
});

// 3. Отправка уведомления о звонке
app.get('/notify-call', async (req, res) => {
  const { from, to, room, video } = req.query;
  console.log(`[DEBUG] Incoming call: from ${from} to ${to}`);

  if (activeCalls[to]) {
    return res.json({ busy: true });
  }

  pendingCalls[to] = { from, room, video };
  activeCalls[from] = room;
  activeCalls[to] = room;
  callStartTimes[room] = Date.now();

  const targetFcmToken = userTokens[to];
  const pushSub = pushSubscriptions[to];

  if (!targetFcmToken && !pushSub) {
    return res.status(404).send({ error: 'User not found' });
  }

  // Web Push (если есть подписка)
  if (pushSub) {
    const payload = JSON.stringify({
      title: `Звонок от ${from}`,
      body: 'Входящий звонок',
      data: { from, room, video }
    });
    console.log(`[DEBUG] Web Push attempting for ${to}`);
    try {
      await webpush.sendNotification(pushSub, payload, { TTL: 60, urgency: 'high' });
      console.log(`[DEBUG] Web Push sent to ${to}`);
    } catch(e) {
      console.error(`[DEBUG] Web Push error for ${to}:`, e.statusCode || e.message);
      // 410 Gone или 404 — подписка протухла, удаляем чтобы не биться повторно
      if (e.statusCode === 410 || e.statusCode === 404) {
        delete pushSubscriptions[to];
        fs.writeFileSync(PUSH_FILE, JSON.stringify(pushSubscriptions));
        console.log(`[DEBUG] Stale push subscription removed for ${to}`);
      }
    }
  }

  // FCM (если есть токен и Firebase инициализирован)
  if (!targetFcmToken || !admin) {
    return res.send({ status: 'ok' });
  }

  const message = {
    notification: {
      title: 'Входящий вызов',
      body: `Звонит ${from}`,
    },
    data: {
      action: 'incoming_call',
      callerName: from,
      roomName: room
    },
    android: {
      priority: 'high',
      ttl: 0,
      notification: {
        channelId: 'calls',
        priority: 'high',
        sound: 'default'
      }
    },
    token: targetFcmToken
  };

  try {
    const response = await admin.messaging().send(message);
    console.log('[DEBUG] Firebase success:', response);
    res.send({ status: 'ok' });
  } catch (error) {
    console.warn('[FCM] Ошибка отправки:', error.message);
    res.status(500).send({ error: error.message });
  }
});

// 4. Регистрация Web Push подписки
app.post('/subscribe-push', (req, res) => {
  const { userId, subscription } = req.body;
  if (!userId || !subscription) return res.status(400).send('Missing data');
  pushSubscriptions[userId] = subscription;
  fs.writeFileSync(PUSH_FILE, JSON.stringify(pushSubscriptions));
  console.log(`[DEBUG] Web Push subscription saved for ${userId}`);
  res.send({ status: 'ok' });
});

// 5. Отдача публичного VAPID ключа
app.get('/vapid-public-key', (req, res) => {
  res.json({ key: 'BI_rNpNbB9m92W3SsvMimsr2uYe57rUu7GG0ui0s6_t6TnH6W-W3EbH7mzAJypZG84Ketj2l3uv1mkp42Uln59g' });
});

// 6. Проверка входящего звонка (поллинг)
app.get('/check-incoming', (req, res) => {
  const { userId } = req.query;
  const call = pendingCalls[userId];
  if (call) {
    delete pendingCalls[userId];
    res.json(call);
  } else {
    res.json(null);
  }
});

// 7. Сигнал отклонения звонка
app.get('/decline-call', (req, res) => {
  const { room } = req.query;
  if (!room) return res.status(400).send('room required');
  declinedCalls[room] = true;
  setTimeout(() => delete declinedCalls[room], 60000);
  const source = req.query.source || 'unknown';
  const ua = (req.headers['user-agent'] || '').substring(0, 80);
  const isMobile = /android|mobile/i.test(ua);
  console.log(`[DECLINE] room=${room} source=${source} device=${isMobile?'PHONE':'DESKTOP'}`);

  const from = req.query.from;
  const to = req.query.to;
  if (from && to) {
    if (!missedCalls[to]) missedCalls[to] = [];
    missedCalls[to].push({ from, room, time: Date.now() });
  }

  res.send({ status: 'ok' });
});

// 8. Проверка отклонения (поллинг со стороны звонящего)
app.get('/check-declined', (req, res) => {
  const { room } = req.query;
  if (declinedCalls[room]) {
    delete declinedCalls[room];
    return res.json({ declined: true });
  }
  res.json({ declined: false });
});

// 9. Пропущенные звонки
app.get('/missed-calls', (req, res) => {
  const { userId } = req.query;
  const calls = missedCalls[userId] || [];
  delete missedCalls[userId];
  res.json(calls);
});

// 10. Завершение звонка — снять статус занято
app.get('/end-call', (req, res) => {
  const { room } = req.query;
  for (const [userId, r] of Object.entries(activeCalls)) {
    if (r === room) delete activeCalls[userId];
  }
  for (const [userId, call] of Object.entries(pendingCalls)) {
    if (call.room === room) delete pendingCalls[userId];
  }
  delete callStartTimes[room];
  res.json({ ok: true });
});

// 11. Проверка занятости пользователя
app.get('/check-busy', (req, res) => {
  const { userId } = req.query;
  res.json({ busy: !!activeCalls[userId] });
});

// 12. Heartbeat — онлайн-статус
app.post('/heartbeat', (req, res) => {
  const { userId } = req.body;
  if (!userId) return res.status(400).send('userId required');
  onlineUsers[userId] = Date.now();
  res.json({ ok: true });
});

// 13. Список онлайн-пользователей
app.get('/online-status', (req, res) => {
  const KNOWN_USERS = ['tatyana', 'ivan', 'dima', 'denis', 'olya'];
  const now = Date.now();
  const result = {};
  KNOWN_USERS.forEach(uid => {
    result[uid] = {
      online: !!(onlineUsers[uid] && now - onlineUsers[uid] < 15000),
      busy: !!activeCalls[uid]
    };
  });
  res.json(result);
});

setInterval(() => {
  const now = Date.now();
  for (const uid of Object.keys(onlineUsers)) {
    if (now - onlineUsers[uid] > 60000) delete onlineUsers[uid];
  }
}, 60000);

// 14. Список пользователей (для open source — из env USERS)
app.get('/users', (req, res) => {
  // Отдаём только безопасные поля — без токенов и секретов
  res.json(USERS.map(u => ({
    id: u.id,
    name: u.name,
    emoji: u.emoji,
    color: u.color
  })));
});

app.listen(5050, () => console.log('Auth server running on 5050'));