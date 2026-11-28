# Despliegue del servidor de juego

Guía paso a paso para poner el servidor en una VM **Always Free de Oracle Cloud (ARM Ampere)** con Docker, **Caddy** (TLS automático para `wss://`) y un subdominio gratis de **DuckDNS**. Costo: 0 USD.

```
Jugadores ──wss://goldue.duckdns.org──► Caddy (443, Let's Encrypt) ──► servidor Colyseus (2567)
                                                                         │
                                                                         └──► Supabase (Postgres)
```

La imagen del servidor la construye GitHub Actions (`.github/workflows/server.yml`) para `amd64` y `arm64`, y la publica en `ghcr.io/ataydefab/gol-duelo-server`.

---

## 1. Subdominio en DuckDNS

1. Entra a https://www.duckdns.org con tu cuenta de Google o GitHub.
2. Crea un subdominio, por ejemplo `goldue` → `goldue.duckdns.org`.
3. Copia tu **token** (aparece arriba en la página). Lo usarás en el paso 5.

## 2. Crear la VM en Oracle Cloud

1. Crea la cuenta en https://cloud.oracle.com (pide tarjeta solo para verificar; no se cobra si usas recursos *Always Free*).
2. **Compute → Instances → Create instance**:
   - Imagen: **Ubuntu 24.04** (Canonical).
   - Shape: **VM.Standard.A1.Flex** (Ampere ARM), 2 OCPU y 12 GB de RAM sobran (el límite gratis es 4 OCPU / 24 GB).
   - Red: deja la VCN por defecto con IP pública.
   - Llave SSH: sube tu llave pública (`~/.ssh/id_ed25519.pub`) o descarga la que genera Oracle.
3. Cuando esté en *Running*, anota la **IP pública**.
4. (Recomendado) **Networking → IP Administration → Reserved public IPs**: reserva la IP para que no cambie.

> Si Oracle dice *Out of capacity* para A1, prueba otra *Availability Domain* o vuelve a intentarlo más tarde.

## 3. Abrir los puertos 80 y 443

Oracle bloquea el tráfico en **dos** sitios:

1. **Security List** de la subred: *Networking → Virtual Cloud Networks → tu VCN → Security Lists → Default → Add Ingress Rules*:
   - Source CIDR `0.0.0.0/0`, TCP, puerto destino `80`.
   - Source CIDR `0.0.0.0/0`, TCP, puerto destino `443`.
   - Source CIDR `0.0.0.0/0`, UDP, puerto destino `443` (HTTP/3, opcional).
2. **Firewall de Ubuntu** (las imágenes de Oracle traen reglas de iptables). Conéctate por SSH y ejecuta:

```bash
ssh ubuntu@TU_IP
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p udp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

## 4. Instalar Docker

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu
exit   # vuelve a entrar para que el grupo surta efecto
ssh ubuntu@TU_IP
docker run --rm hello-world
```

## 5. Configurar el despliegue

```bash
mkdir -p ~/gol-duelo && cd ~/gol-duelo
BASE=https://raw.githubusercontent.com/AtaydeFab/gol-duelo/main
curl -fsSLO $BASE/deploy/docker-compose.yml
curl -fsSLO $BASE/deploy/Caddyfile
curl -fsSL  $BASE/deploy/.env.example -o .env
curl -fsSL  $BASE/apps/server/config/economy.json -o economy.json
nano .env
```

Rellena en `.env`:

| Variable | Valor |
|---|---|
| `DOMAIN` | `goldue.duckdns.org` |
| `ACME_EMAIL` | tu correo (avisos de Let's Encrypt) |
| `DUCKDNS_SUBDOMAIN` / `DUCKDNS_TOKEN` | los del paso 1 |
| `DATABASE_URL` | cadena de conexión de Supabase (*Session pooler*) |
| `SUPABASE_URL` | `https://TU-PROYECTO.supabase.co` |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | opcional (la validación de compras la hace la Edge Function) |

Protege el archivo: `chmod 600 .env`.

## 6. Arrancar

Si el paquete de GHCR es privado, inicia sesión una vez con un token de GitHub con permiso `read:packages`
(o hazlo público en GitHub → tu perfil → Packages → gol-duelo-server → Package settings → Change visibility):

```bash
echo TU_TOKEN | docker login ghcr.io -u AtaydeFab --password-stdin   # solo si es privado
docker compose up -d
docker compose logs -f server caddy
```

Comprueba desde tu computadora:

```bash
curl https://goldue.duckdns.org/health
# {"ok":true,...}
```

## 7. Conectar la app

En GitHub → Settings → Secrets and variables → Actions → **Variables**:

- `VITE_SERVER_URL` = `wss://goldue.duckdns.org`

Vuelve a ejecutar el workflow **Android** para generar un AAB que apunte a tu servidor.

## 8. Despliegue automático (opcional)

Para que cada push a `main` actualice la VM, crea estos **Secrets**:

| Secret | Valor |
|---|---|
| `SERVER_HOST` | IP pública de la VM |
| `SERVER_USER` | `ubuntu` |
| `SERVER_SSH_KEY` | llave **privada** SSH (crea una exclusiva para esto y agrega su pública a `~/.ssh/authorized_keys` de la VM) |

Sin estos secrets el workflow solo publica la imagen y omite el despliegue.

## Operación

| Tarea | Comando (en `~/gol-duelo`) |
|---|---|
| Ver estado | `docker compose ps` |
| Ver registros | `docker compose logs --tail 200 server` |
| Actualizar a la última imagen | `docker compose pull server && docker compose up -d` |
| Cambiar la economía sin publicar versión | editar `economy.json` y `docker compose kill -s SIGHUP server` |
| Reiniciar | `docker compose restart server` |
| Uso de CPU/memoria | `docker stats` o `curl https://goldue.duckdns.org/health` |

La prueba de carga del repositorio (200 clientes) consume ~16 % de un núcleo y ~165 MB: una VM A1 de 2 OCPU aguanta varios cientos de jugadores simultáneos.
