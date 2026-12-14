---
title: On the panel server
description: Deploying remnawave/subscription-page on the same server as Gowave - .env, Docker Compose, Caddy and Nginx.
sidebar:
  order: 1
---

The subscription page (`https://sub.yourdomain.com/<shortUuid>`) shows users connection instructions and QR codes for client apps (Happ, sing-box, v2rayNG, Clash, Shadowrocket). Gowave works with the official `remnawave/subscription-page` image.

To host the page on another machine, see [On a separate server](../separate-server/). Replace the green highlighted values in the examples with your own.

## 1. Create an API token

1. In the panel, open **Settings**, then **API tokens**.
2. Create a token with subscription page permissions and copy it.

## 2. Update the panel `.env`

In `/opt/gowave-docker/.env` (Docker) or `/opt/gowave/.env` (systemd), point `SUB_PUBLIC_DOMAIN` at your subscription page domain:

```ini title=".env" del={1} ins={2} ins="sub.yourdomain.com"
SUB_PUBLIC_DOMAIN=panel.yourdomain.com/api/sub
SUB_PUBLIC_DOMAIN=sub.yourdomain.com
```

Restart the panel to apply the change:

```bash
# Docker
cd /opt/gowave-docker && docker compose up -d

# systemd
systemctl restart gowave
```

## 3. Start the container

Create `/opt/gowave-sub/docker-compose.yml`. The container binds to `127.0.0.1` only, so external traffic reaches it strictly through the reverse proxy.

### Panel in Docker

The page joins the panel's `gowave-network` Docker network and talks to the panel directly at `http://gowave:3000`, bypassing the reverse proxy:

```yaml title="/opt/gowave-sub/docker-compose.yml" ins="YOUR_API_TOKEN"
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
      - REMNAWAVE_API_TOKEN=YOUR_API_TOKEN
      - TRUST_PROXY=1
    networks:
      - gowave-network

networks:
  gowave-network:
    external: true
```

Start the panel first: `gowave-network` is created by `docker compose up -d` in `/opt/gowave-docker`. If `docker network ls` does not list it, download the current panel [docker-compose.yml](https://raw.githubusercontent.com/aaaSaZaN/gowave/main/docker-compose.yml) (or copy its `networks` sections) and run `docker compose up -d` again.

### Panel under systemd

The panel listens on the host's `127.0.0.1`, which a container cannot reach, so the page connects through the panel domain:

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

`REMNAWAVE_PANEL_URL` sets the panel URL and `APP_PORT` sets the subscription page port. If you change `APP_PORT`, update `ports` and the reverse proxy to match.

:::caution[Do not use network_mode: host]
On the host network, the subscription page listens on `APP_PORT` on every server interface, including the public IP, because `ports` does not apply in that mode. Without a firewall rule the port is exposed over plain HTTP, and with `TRUST_PROXY=1` a direct client can spoof its IP via `X-Forwarded-For`.
:::

Start the container:

```bash
cd /opt/gowave-sub && docker compose up -d
```

## 4. Configure the reverse proxy

Point the A/AAAA records of `sub.yourdomain.com` at this server.

### Caddy

Append the `sub.yourdomain.com` block to `/etc/caddy/Caddyfile`:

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

If the Gowave installer configured Caddy and `/etc/caddy/Caddyfile` contains `import /etc/caddy/gowave.caddy`, you can append the new block right below that line.

Validate and reload Caddy:

```bash
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
```

### Nginx

Issue a certificate for `sub.yourdomain.com` using the same method as for the panel (see the [Nginx guide](../../reverse-proxy/nginx/#certificate)).

Using DNS-01 (Cloudflare):

```bash ins="sub.yourdomain.com"
certbot certonly --dns-cloudflare \
    --dns-cloudflare-credentials /root/.secrets/certbot/cloudflare.ini \
    --dns-cloudflare-propagation-seconds 60 \
    --cert-name sub.yourdomain.com -d sub.yourdomain.com
```

Or HTTP-01 if port 80 is free:

```bash ins="sub.yourdomain.com"
certbot certonly --standalone --preferred-challenges http --cert-name sub.yourdomain.com -d sub.yourdomain.com
```

Create `/etc/nginx/conf.d/gowave-sub.conf` (do not duplicate the `default_server` block with `ssl_reject_handshake` already defined in `gowave.conf`):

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

Test and reload Nginx:

```bash
nginx -t && systemctl reload nginx
```

If the panel and node share this server through `ssl_preread`, add `sub.yourdomain.com` to the `map` and listen on `127.0.0.1:8443` as described in [ssl_preread](../../reverse-proxy/ssl-preread/#subscription-page-on-the-same-server).
