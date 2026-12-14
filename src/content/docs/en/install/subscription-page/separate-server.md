---
title: On a separate server
description: Deploying remnawave/subscription-page on a separate server - panel .env, Docker Compose, Caddy and Nginx.
sidebar:
  order: 2
---

The subscription page (`https://sub.yourdomain.com/<shortUuid>`) runs on a separate host and fetches user data from the panel API over HTTPS. That host needs [Docker](../../docker/#docker) and a reverse proxy ([Caddy](../../reverse-proxy/caddy/) or [Nginx](../../reverse-proxy/nginx/)).

To deploy the page alongside the panel, see [On the panel server](../same-server/). Replace the green highlighted values in the examples with your own.

## 1. Configure the panel

1. In the panel, open **Settings**, then **API tokens**, create a token with subscription page permissions and copy it.
2. On the panel server, edit `/opt/gowave-docker/.env` (Docker) or `/opt/gowave/.env` (systemd) and update `SUB_PUBLIC_DOMAIN`:

```ini title=".env" del={1} ins={2} ins="sub.yourdomain.com"
SUB_PUBLIC_DOMAIN=panel.yourdomain.com/api/sub
SUB_PUBLIC_DOMAIN=sub.yourdomain.com
```

3. Restart the panel:

```bash
# Docker
cd /opt/gowave-docker && docker compose up -d

# systemd
systemctl restart gowave
```

## 2. Start the container on the new server

Create `/opt/gowave-sub/docker-compose.yml`:

```yaml title="/opt/gowave-sub/docker-compose.yml" ins="panel.yourdomain.com" ins="YOUR_API_TOKEN"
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
      - REMNAWAVE_API_TOKEN=YOUR_API_TOKEN
      - TRUST_PROXY=1
```

Set `REMNAWAVE_PANEL_URL` to your panel URL. If you change `APP_PORT`, update `ports` and the reverse proxy configuration below to match.

:::caution[Do not use network_mode: host]
On the host network, the subscription page listens on `APP_PORT` on every server interface, including the public IP, because `ports` does not apply in that mode. Without a firewall rule the port is exposed over plain HTTP, and with `TRUST_PROXY=1` a direct client can spoof its IP via `X-Forwarded-For`.
:::

Start the container:

```bash
cd /opt/gowave-sub && docker compose up -d
```

## 3. Configure the reverse proxy

Point the A/AAAA records of `sub.yourdomain.com` at the new server's IP.

### Caddy

Install Caddy following the [Caddy guide](../../reverse-proxy/caddy/#install) and write `/etc/caddy/Caddyfile` (replacing the stock `:80` placeholder):

```text title="/etc/caddy/Caddyfile" ins={1-4} ins="sub.yourdomain.com"
sub.yourdomain.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3010
}
```

Validate the config, enable the service on boot and start Caddy:

```bash
caddy validate --config /etc/caddy/Caddyfile
systemctl enable caddy
systemctl reload-or-restart caddy
systemctl status caddy
```

### Nginx

Install Nginx and Certbot following the [Nginx guide](../../reverse-proxy/nginx/#install-nginx) and issue a certificate for `sub.yourdomain.com`.

Using HTTP-01 (when port 80 is open and free):

```bash ins="sub.yourdomain.com"
certbot certonly --standalone --preferred-challenges http --cert-name sub.yourdomain.com -d sub.yourdomain.com
```

Or DNS-01 (Cloudflare):

```bash ins="sub.yourdomain.com"
certbot certonly --dns-cloudflare \
    --dns-cloudflare-credentials /root/.secrets/certbot/cloudflare.ini \
    --dns-cloudflare-propagation-seconds 60 \
    --cert-name sub.yourdomain.com -d sub.yourdomain.com
```

Create `/etc/nginx/conf.d/gowave-sub.conf` (on a separate server, include `default_server` with `ssl_reject_handshake` to drop direct IP requests):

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

Test the config, enable the service on boot and start Nginx:

```bash
nginx -t
systemctl enable nginx
systemctl reload-or-restart nginx
systemctl status nginx
```

Set up the renewal deploy hook and timer as shown in [Renewal](../../reverse-proxy/nginx/#renewal).
