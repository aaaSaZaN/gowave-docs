---
title: Caddy
description: Установка и настройка Caddy с автоматическим HTTPS для панели Gowave.
sidebar:
  order: 2
---

Выполняйте команды от root. Заранее направьте A/AAAA-записи домена на сервер и откройте в файрволе порты `80/TCP` и `443/TCP` для автоматического выпуска сертификата Let's Encrypt и работы HTTPS. Для HTTP/3 добавьте и `443/UDP`.

## Установка

На Debian 12/13 и Ubuntu 24.04/26.04 Caddy ставится из стандартного репозитория:

```bash
apt update
apt install -y caddy
```

<details>
<summary>Ubuntu 22.04 или свежая версия Caddy из официального репозитория</summary>

В Ubuntu 22.04 пакета `caddy` в штатном `apt` нет, а в Debian 12/13 и Ubuntu 24.04/26.04 лежит версия 2.6.2. Чтобы поставить актуальный релиз, подключите официальный репозиторий Caddy:

```bash
apt update
apt install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt -o /etc/apt/sources.list.d/caddy-stable.list
chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
apt update
apt install -y caddy
```

Официальная инструкция: [Caddy для Debian и Ubuntu](https://caddyserver.com/docs/install#debian-ubuntu-raspbian).

</details>

<details>
<summary>RHEL, AlmaLinux, Rocky Linux, CentOS Stream и Fedora</summary>

Подключите репозиторий COPR и установите пакет:

```bash
dnf install -y 'dnf-command(copr)'
dnf copr enable -y @caddy/caddy
dnf install -y caddy
```

Если на сервере включён SELinux в режиме `Enforcing` (проверить командой `getenforce`), разрешите веб-серверу подключаться к локальному порту панели:

```bash
setsebool -P httpd_can_network_connect 1
```

Официальная инструкция: [Caddy для Fedora, RedHat и CentOS](https://caddyserver.com/docs/install#fedora-redhat-centos).

</details>

## Конфигурация

Откройте `/etc/caddy/Caddyfile`. Если на сервере работает только Gowave, замените стандартную заглушку `:80` на блок ниже; если в файле уже описаны другие сайты, просто допишите блок в конец. Подставьте свой домен вместо `panel.yourdomain.com`:

```text title="/etc/caddy/Caddyfile" ins="panel.yourdomain.com"
panel.yourdomain.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000
}
```

Caddy сам выпускает и продлевает сертификат, передаёт заголовки `Host`, `X-Forwarded-For`, `X-Forwarded-Proto` и WebSocket для SSH-терминала нод, а размер загружаемых бэкапов по умолчанию не ограничивает.

Панель отдаёт валидатор Xray для редактора профилей (около 60 МБ WebAssembly) уже сжатым, около 12 МБ. Он скачивается и работает только в браузере администратора.

## Запуск и проверка

Проверьте синтаксис конфигурации, включите автозапуск и запустите или перезагрузите службу:

```bash
caddy validate --config /etc/caddy/Caddyfile
systemctl enable caddy
systemctl reload-or-restart caddy
systemctl status caddy
```

Выпуск сертификата и ошибки запуска видны в журнале службы:

```bash
journalctl -u caddy -n 50 --no-pager
```

Если Caddy не запускается из-за занятого порта 80 или 443, проверьте, какой процесс его держит:

```bash
ss -ltnp 'sport = :80 or sport = :443'
```

После будущих правок `Caddyfile` применяйте изменения без перезапуска процесса:

```bash
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
```
