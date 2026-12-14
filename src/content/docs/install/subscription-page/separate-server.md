---
title: Отдельно от панели
description: Установка remnawave/subscription-page на отдельный сервер - .env панели, Docker Compose, Caddy и Nginx.
sidebar:
  order: 2
---

Страница подписки (`https://sub.yourdomain.com/<shortUuid>`) запускается на отдельном сервере и запрашивает данные пользователей у панели по HTTPS. На этом сервере понадобятся [Docker](../../docker/#docker) и reverse proxy ([Caddy](../../reverse-proxy/caddy/) или [Nginx](../../reverse-proxy/nginx/)).

Если страница будет жить на одной машине с панелью, смотрите [На сервере с панелью](../same-server/). Значения, выделенные в примерах зелёным, замените на свои.

## 1. Настройте панель

1. В панели откройте **Настройки**, затем **API-токены**, создайте токен с правами для страницы подписки и скопируйте его.
2. На сервере панели откройте `/opt/gowave-docker/.env` (Docker) или `/opt/gowave/.env` (systemd) и поменяйте `SUB_PUBLIC_DOMAIN`:

```ini title=".env" del={1} ins={2} ins="sub.yourdomain.com"
SUB_PUBLIC_DOMAIN=panel.yourdomain.com/api/sub
SUB_PUBLIC_DOMAIN=sub.yourdomain.com
```

3. Перезапустите панель:

```bash
# Docker
cd /opt/gowave-docker && docker compose up -d

# systemd
systemctl restart gowave
```

## 2. Запустите контейнер на новом сервере

Создайте каталог `/opt/gowave-sub` и файл `docker-compose.yml`:

```yaml title="/opt/gowave-sub/docker-compose.yml" ins="panel.yourdomain.com" ins="ВАШ_API_ТОКЕН"
services:
  gowave-subscription-page:
    image: remnawave/subscription-page:latest
    container_name: gowave-subpage
    restart: always
    ports:
      - "127.0.0.1:3010:3010"
    environment:
      - APP_PORT=3010
      - REMNAWAVE_PANEL_URL=https://panel.yourdomain.com
      - REMNAWAVE_API_TOKEN=ВАШ_API_ТОКЕН
      - TRUST_PROXY=1
```

В `REMNAWAVE_PANEL_URL` укажите адрес самой панели. Если меняете `APP_PORT`, поправьте порт и в `ports`, и в настройке reverse proxy ниже.

:::caution[Не используйте network_mode: host]
В сети хоста страница подписки слушает порт из `APP_PORT` на всех интерфейсах, включая внешний адрес сервера: `ports` в этом режиме не работает. Без правила файрвола порт окажется открыт в интернет по HTTP, а с `TRUST_PROXY=1` прямой клиент сможет подменить свой IP через `X-Forwarded-For`.
:::

Запустите контейнер:

```bash
cd /opt/gowave-sub && docker compose up -d
```

## 3. Настройте reverse proxy

Направьте A/AAAA-записи домена `sub.yourdomain.com` на IP нового сервера.

### Caddy

Установите Caddy по [инструкции](../../reverse-proxy/caddy/#установка) и запишите в `/etc/caddy/Caddyfile` (заменив стандартную заглушку `:80`):

```text title="/etc/caddy/Caddyfile" ins={1-4} ins="sub.yourdomain.com"
sub.yourdomain.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3010
}
```

Проверьте конфиг, включите автозапуск и запустите службу:

```bash
caddy validate --config /etc/caddy/Caddyfile
systemctl enable caddy
systemctl reload-or-restart caddy
systemctl status caddy
```

### Nginx

Установите Nginx и Certbot по [инструкции Nginx](../../reverse-proxy/nginx/#установка-nginx) и выпустите сертификат для `sub.yourdomain.com`.

Через HTTP-01 (если порт 80 открыт и свободен):

```bash ins="sub.yourdomain.com"
certbot certonly --standalone --preferred-challenges http --cert-name sub.yourdomain.com -d sub.yourdomain.com
```

Или через DNS-01 (Cloudflare):

```bash ins="sub.yourdomain.com"
certbot certonly --dns-cloudflare \
    --dns-cloudflare-credentials /root/.secrets/certbot/cloudflare.ini \
    --dns-cloudflare-propagation-seconds 60 \
    --cert-name sub.yourdomain.com -d sub.yourdomain.com
```

Создайте `/etc/nginx/conf.d/gowave-sub.conf` (на отдельном сервере сразу добавьте `default_server` с `ssl_reject_handshake`, чтобы сбрасывать запросы по IP):

```nginx title="/etc/nginx/conf.d/gowave-sub.conf" ins={1-42} ins="sub.yourdomain.com"
server {
    server_name sub.yourdomain.com;
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;

    server_tokens off;

    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

    if ($host != "sub.yourdomain.com") {
        return 421;
    }

    error_log /var/log/nginx/gowave-sub.error.log;

    location / {
        proxy_http_version 1.1;
        proxy_pass http://127.0.0.1:3010;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305:DHE-RSA-AES128-GCM-SHA256:DHE-RSA-AES256-GCM-SHA384;
    ssl_session_timeout 1d;
    ssl_session_cache shared:GowaveSubSSL:10m;
    ssl_session_tickets off;

    ssl_certificate /etc/letsencrypt/live/sub.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/sub.yourdomain.com/privkey.pem;
}

server {
    listen 443 ssl default_server;
    listen [::]:443 ssl default_server;
    server_name _;
    ssl_reject_handshake on;
}
```

Проверьте конфиг, включите автозапуск и запустите Nginx:

```bash
nginx -t
systemctl enable nginx
systemctl reload-or-restart nginx
systemctl status nginx
```

Не забудьте настроить deploy hook и таймер автопродления сертификата, как описано в разделе [Продление](../../reverse-proxy/nginx/#продление).
