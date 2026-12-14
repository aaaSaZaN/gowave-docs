---
title: На сервере с панелью
description: Установка remnawave/subscription-page на один сервер с Gowave - .env, Docker Compose, Caddy и Nginx.
sidebar:
  order: 1
---

Страница подписки (`https://sub.yourdomain.com/<shortUuid>`) показывает пользователям инструкции по подключению и QR-коды для приложений (Happ, sing-box, v2rayNG, Clash, Shadowrocket). Gowave работает с официальным образом `remnawave/subscription-page`.

Если вы хотите вынести страницу на другой сервер, смотрите [Отдельно от панели](../separate-server/). Значения, выделенные в примерах зелёным, замените на свои.

## 1. Создайте API-токен

1. В панели откройте **Настройки**, затем **API-токены**.
2. Создайте токен с правами для страницы подписки и скопируйте его.

## 2. Обновите `.env` панели

В файле `/opt/gowave-docker/.env` (для Docker) или `/opt/gowave/.env` (для systemd) поменяйте `SUB_PUBLIC_DOMAIN` на домен страницы подписки:

```ini title=".env" del={1} ins={2} ins="sub.yourdomain.com"
SUB_PUBLIC_DOMAIN=panel.yourdomain.com/api/sub
SUB_PUBLIC_DOMAIN=sub.yourdomain.com
```

После правки перезапустите панель:

```bash
# Docker
cd /opt/gowave-docker && docker compose up -d

# systemd
systemctl restart gowave
```

## 3. Запустите контейнер

Создайте каталог `/opt/gowave-sub` и файл `docker-compose.yml`. Контейнер публикует порт только на `127.0.0.1`, поэтому снаружи к нему можно попасть только через reverse proxy.

### Панель в Docker

Контейнер подключается к Docker-сети панели `gowave-network` и ходит к ней напрямую по `http://gowave:3000`, в обход reverse proxy:

```yaml title="/opt/gowave-sub/docker-compose.yml" ins="ВАШ_API_ТОКЕН"
services:
  gowave-subscription-page:
    image: remnawave/subscription-page:latest
    container_name: gowave-subpage
    hostname: gowave-subpage
    restart: always
    ports:
      - "127.0.0.1:3010:3010"
    environment:
      - APP_PORT=3010
      - REMNAWAVE_PANEL_URL=http://gowave:3000
      - REMNAWAVE_API_TOKEN=ВАШ_API_ТОКЕН
      - TRUST_PROXY=1
    networks:
      - gowave-network

networks:
  gowave-network:
    external: true
```

Сначала запустите панель: сеть `gowave-network` появляется после `docker compose up -d` в `/opt/gowave-docker`. Если `docker network ls` её не показывает, скачайте актуальный [docker-compose.yml](https://raw.githubusercontent.com/aaaSaZaN/gowave/main/docker-compose.yml) панели (или перенесите из него секции `networks`) и снова выполните `docker compose up -d`.

### Панель через systemd

Панель слушает `127.0.0.1` хоста, а из контейнера этот адрес недоступен, поэтому страница ходит к панели через её домен:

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

В `REMNAWAVE_PANEL_URL` задаётся адрес панели, а `APP_PORT` отвечает за порт самой страницы подписки. Если меняете `APP_PORT`, поменяйте порт и в `ports`, и в reverse proxy.

:::caution[Не используйте network_mode: host]
В сети хоста страница подписки слушает порт из `APP_PORT` на всех интерфейсах, включая внешний адрес сервера: `ports` в этом режиме не работает. Без правила файрвола порт окажется открыт в интернет по HTTP, а с `TRUST_PROXY=1` прямой клиент сможет подменить свой IP через `X-Forwarded-For`.
:::

Запустите контейнер:

```bash
cd /opt/gowave-sub && docker compose up -d
```

## 4. Настройте reverse proxy

Направьте A/AAAA-записи домена `sub.yourdomain.com` на этот сервер.

### Caddy

Допишите блок для `sub.yourdomain.com` в конец `/etc/caddy/Caddyfile`:

```text title="/etc/caddy/Caddyfile" ins={6-9} ins="panel.yourdomain.com" ins="sub.yourdomain.com"
panel.yourdomain.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000
}

sub.yourdomain.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3010
}
```

Если Caddy настраивал установщик Gowave и в `/etc/caddy/Caddyfile` стоит строка `import /etc/caddy/gowave.caddy`, новый блок можно дописать прямо ниже неё в `/etc/caddy/Caddyfile`.

Проверьте конфигурацию и перечитайте Caddy:

```bash
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
```

### Nginx

Выпустите сертификат для `sub.yourdomain.com` тем же способом, что и для панели (подробнее в [инструкции Nginx](../../reverse-proxy/nginx/#сертификат)).

Через DNS-01 (Cloudflare):

```bash ins="sub.yourdomain.com"
certbot certonly --dns-cloudflare \
    --dns-cloudflare-credentials /root/.secrets/certbot/cloudflare.ini \
    --dns-cloudflare-propagation-seconds 60 \
    --cert-name sub.yourdomain.com -d sub.yourdomain.com
```

Или через HTTP-01, если порт 80 свободен:

```bash ins="sub.yourdomain.com"
certbot certonly --standalone --preferred-challenges http --cert-name sub.yourdomain.com -d sub.yourdomain.com
```

Создайте отдельный файл `/etc/nginx/conf.d/gowave-sub.conf` (блок `default_server` с `ssl_reject_handshake` уже есть в `gowave.conf`, дублировать его не нужно):

```nginx title="/etc/nginx/conf.d/gowave-sub.conf" ins={1-35} ins="sub.yourdomain.com"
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
```

Проверьте конфиг и перезагрузите Nginx:

```bash
nginx -t && systemctl reload nginx
```

Если панель и нода работают на этом сервере через `ssl_preread`, пропишите `sub.yourdomain.com` в `map` и повесьте блок на `127.0.0.1:8443` по [инструкции ssl_preread](../../reverse-proxy/ssl-preread/#страница-подписки-на-этом-же-сервере).
