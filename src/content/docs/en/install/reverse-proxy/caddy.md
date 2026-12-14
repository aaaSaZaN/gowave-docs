---
title: Caddy
description: Installing and configuring Caddy with automatic HTTPS for Gowave.
sidebar:
  order: 2
---

Run these commands as root. Point your domain's A/AAAA records at this server and open ports `80/TCP` and `443/TCP` in the firewall for automatic Let's Encrypt issuance and HTTPS traffic. Open `443/UDP` as well if you want HTTP/3.

## Install

On Debian 12/13 and Ubuntu 24.04/26.04, Caddy is available from the default repository:

```bash
apt update
apt install -y caddy
```

<details>
<summary>Ubuntu 22.04 or the latest Caddy from the official repository</summary>

Ubuntu 22.04 does not include `caddy` in its default `apt` repositories, and Debian 12/13 and Ubuntu 24.04/26.04 ship version 2.6.2. To install the latest stable release, add the official Caddy repository:

```bash
apt update
apt install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt -o /etc/apt/sources.list.d/caddy-stable.list
chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
apt update
apt install -y caddy
```

Official guide: [Caddy on Debian and Ubuntu](https://caddyserver.com/docs/install#debian-ubuntu-raspbian).

</details>

<details>
<summary>RHEL, AlmaLinux, Rocky Linux, CentOS Stream and Fedora</summary>

Enable the COPR repository and install the package:

```bash
dnf install -y 'dnf-command(copr)'
dnf copr enable -y @caddy/caddy
dnf install -y caddy
```

If SELinux is in `Enforcing` mode (check with `getenforce`), allow the web server to connect to the panel's loopback port:

```bash
setsebool -P httpd_can_network_connect 1
```

Official guide: [Caddy on Fedora, RedHat and CentOS](https://caddyserver.com/docs/install#fedora-redhat-centos).

</details>

## Configuration

Open `/etc/caddy/Caddyfile`. If this server runs only Gowave, replace the stock `:80` placeholder with the block below; if other sites are already configured, append the block at the end. Replace `panel.yourdomain.com` with your panel domain:

```text title="/etc/caddy/Caddyfile" ins="panel.yourdomain.com"
panel.yourdomain.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000
}
```

Caddy issues and renews certificates automatically, forwards `Host`, `X-Forwarded-For`, `X-Forwarded-Proto` and WebSocket upgrades for the node SSH terminal, and imposes no default upload size cap for backups.

The panel already sends the Xray validator for the profile editor (~60 MB of WebAssembly) compressed, about 12 MB. It is downloaded and run only in the administrator's browser.

## Start and verify

Validate the configuration, enable the service on boot and start or reload Caddy:

```bash
caddy validate --config /etc/caddy/Caddyfile
systemctl enable caddy
systemctl reload-or-restart caddy
systemctl status caddy
```

Check certificate issuance and startup messages in the service log:

```bash
journalctl -u caddy -n 50 --no-pager
```

If Caddy fails to start because port 80 or 443 is already bound, check which process holds it:

```bash
ss -ltnp 'sport = :80 or sport = :443'
```

After future edits to `Caddyfile`, apply changes without dropping connections:

```bash
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
```
