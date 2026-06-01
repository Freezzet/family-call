# 📞 Family Call

> Self-hosted video calling app for family — open, press call, done.

A simple PWA for private family video/audio calls. 
No accounts, no ads, no data sent to third parties.
Built on LiveKit, runs on a $5 VPS.

<p align="center">
  <img src="docs/photo_2026-06-01_17-50-05.jpg" width="32%" />
  <img src="docs/photo_2026-06-01_17-50-03.jpg" width="32%" />
  <img src="docs/photo_2026-06-01_17-50-02.jpg" width="32%" />
</p>

## ✨ Features

- 📹 Video & audio calls
- 🔔 Web Push notifications (incoming calls work in background)
- 🟢 Online status & busy indicator
- 📵 Missed call notifications
- 🖥️ Screen sharing (desktop)
- 🔒 P2P when possible — server only for signaling
- 📱 PWA — install on home screen, no app store needed
- 🌍 Works on Android & iOS (Safari)

## 🚀 Quick Start

### Requirements
- VPS with public IP (1GB RAM minimum)
- Domain with DNS access
- Docker + Docker Compose

### 1. Clone & configure

```bash
git clone https://github.com/Freezzet/family-call.git
cd family-call
cp .env.example .env
```

Edit `.env`:
```env
SERVER_IP=YOUR_VPS_IP
LIVEKIT_DOMAIN=live.yourdomain.com
TURN_DOMAIN=turn.yourdomain.com
API_DOMAIN=api.yourdomain.com
APP_DOMAIN=call.yourdomain.com
VAPID_EMAIL=admin@yourdomain.com

# Your family members
USERS=[{"id":"mom","name":"Mom","emoji":"👩","color":"#f9a8d4"},{"id":"dad","name":"Dad","emoji":"👨","color":"#93c5fd"}]
```

### 2. DNS records

Add these A records pointing to your VPS IP:
| Subdomain | Value |
|-----------|-------|
| call.yourdomain.com | YOUR_VPS_IP |
| live.yourdomain.com | YOUR_VPS_IP |
| api.yourdomain.com | YOUR_VPS_IP |
| turn.yourdomain.com | YOUR_VPS_IP |

### 3. Generate keys

```bash
bash scripts/generate-keys.sh
```

### 4. Start

```bash
docker compose up -d
```

Open https://call.yourdomain.com — done!

## 📱 Install as app

**Android (Chrome):** Menu ⋮ → "Add to Home screen"

**iOS (Safari):** Share ⎙ → "Add to Home Screen"

## 🔧 Configuration

### Adding users

Edit `USERS` in `.env` and restart:
```bash
docker compose restart auth-api
```

### Firebase FCM (optional)

For push notifications on native Android apps:
1. Create Firebase project
2. Download `serviceAccountKey.json`
3. Place in `auth-api/` folder
4. Uncomment volume in `docker-compose.yml`
5. Restart: `docker compose restart auth-api`

## 🏗️ Architecture

```
Browser/PWA
    │
    ├── call.yourdomain.com     → Static HTML (Caddy)
    ├── api.yourdomain.com      → Auth API (Node.js + Express)
    └── live.yourdomain.com     → LiveKit Server
                                    └── TURN: turn.yourdomain.com
```

## 🛠️ Stack

- **Frontend:** Vanilla JS PWA, LiveKit Client SDK
- **Backend:** Node.js + Express
- **WebRTC:** LiveKit Server (self-hosted)
- **Proxy:** Caddy (auto TLS)
- **Push:** Web Push (VAPID) + Firebase FCM (optional)

## 📄 License

MIT — do whatever you want.

---

Made with ❤️ and Claude Code for a family that just wants to call each other.
