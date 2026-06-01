#!/bin/bash
set -e

echo "🔑 Генерация ключей для Family Call..."
echo ""

# Проверить что находимся в корне проекта
if [ ! -f ".env" ]; then
  echo "❌ Файл .env не найден."
  echo "   Сначала выполни: cp .env.example .env"
  exit 1
fi

# Проверить что node установлен
if ! command -v node &> /dev/null; then
  echo "❌ Node.js не найден. Установи Node.js и повтори."
  exit 1
fi

# Установить зависимости auth-api если нужно
if [ ! -d "auth-api/node_modules" ]; then
  echo "📦 Устанавливаю зависимости auth-api..."
  cd auth-api && npm install --production && cd ..
fi

# LiveKit ключи
LK_API_KEY="APIkey$(openssl rand -hex 8)"
LK_API_SECRET=$(openssl rand -base64 32 | tr -d '=/+' | head -c 40)
AUTH_API_KEY="APIauth$(openssl rand -hex 8)"
AUTH_API_SECRET=$(openssl rand -base64 32 | tr -d '=/+' | head -c 40)

# VAPID ключи — используем node_modules из auth-api
VAPID=$(node -e "
const wp = require('./auth-api/node_modules/web-push');
const keys = wp.generateVAPIDKeys();
console.log(keys.publicKey + '|' + keys.privateKey);
")

if [ -z "$VAPID" ]; then
  echo "❌ Не удалось сгенерировать VAPID ключи."
  exit 1
fi

VAPID_PUBLIC=$(echo $VAPID | cut -d'|' -f1)
VAPID_PRIVATE=$(echo $VAPID | cut -d'|' -f2)

# Записать в .env
sed -i "s|^LIVEKIT_API_KEY=.*|LIVEKIT_API_KEY=$LK_API_KEY|" .env
sed -i "s|^LIVEKIT_API_SECRET=.*|LIVEKIT_API_SECRET=$LK_API_SECRET|" .env
sed -i "s|^AUTH_API_KEY=.*|AUTH_API_KEY=$AUTH_API_KEY|" .env
sed -i "s|^AUTH_API_SECRET=.*|AUTH_API_SECRET=$AUTH_API_SECRET|" .env
sed -i "s|^VAPID_PUBLIC_KEY=.*|VAPID_PUBLIC_KEY=$VAPID_PUBLIC|" .env
sed -i "s|^VAPID_PRIVATE_KEY=.*|VAPID_PRIVATE_KEY=$VAPID_PRIVATE|" .env

echo "✅ Ключи успешно записаны в .env"
echo ""
echo "Сгенерированы:"
echo "  LIVEKIT_API_KEY  = ${LK_API_KEY}"
echo "  AUTH_API_KEY     = ${AUTH_API_KEY}"
echo "  VAPID_PUBLIC_KEY = ${VAPID_PUBLIC:0:20}..."
echo ""
echo "Следующий шаг: docker compose up -d"
