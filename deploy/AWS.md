# Hamlet on the hamlet-demo EC2 box

The box is Ubuntu, with ports 22, 80, 443 and 8787 open. Hamlet needs only Node 20 or newer and has no packages to install. It runs as a systemd service on port 8787 with `PUBLIC_DEMO=1`, so judges get the public caps: $1 a game, per-visitor limits, and $3 an hour overall.

Run every command below on the box (`ssh ubuntu@<public IP>`) unless it says otherwise.

## 1. See what is running now

```
sudo ss -ltnp | grep 8787 || echo "nothing on 8787"
systemctl status hamlet --no-pager 2>/dev/null | head -5
```

If something is already on 8787 that isn't the `hamlet` service (for example a `node server/server.js` started by hand), stop it before step 4, so the service can take the port.

## 2. Node 20 and git

```
node -v || true
```

If that prints nothing, or a version below v20:

```
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs git
node -v
```

## 3. The code, as its own user

```
sudo useradd --system --home /opt/hamlet --shell /usr/sbin/nologin hamlet 2>/dev/null || true
sudo git clone https://github.com/coldrazer/hamlet.git /opt/hamlet 2>/dev/null || sudo git -C /opt/hamlet pull --ff-only
sudo git -C /opt/hamlet log --oneline -1
cd /opt/hamlet && sudo node tools/deploy.js --check --vps
```

The deploy check runs the 149 tests, the scan for committed keys and the service checks, and should end with "Ready for the server".

## 4. The service

```
sudo mkdir -p /etc/hamlet && sudo touch /etc/hamlet/hamlet.env
sudo chown root:hamlet /etc/hamlet/hamlet.env && sudo chmod 640 /etc/hamlet/hamlet.env
sudo cp /opt/hamlet/deploy/hamlet.service /etc/systemd/system/hamlet.service
sudo systemctl daemon-reload
sudo systemctl enable --now hamlet
journalctl -u hamlet -n 5 --no-pager
```

The last line should say `Hamlet on http://localhost:8787  (demo only: no key, public caps)`.

## 5. Live mode: Christopher sets the key himself

Only Christopher does this step, with a fresh key from nexus.fireworks.ai on his registered buildathon account. Never paste the key into chat, a file in the repo, or the shell history. This command reads it without echoing it:

```
read -rs -p "Nexus key: " K && echo && printf 'FIREWORKS_API_KEY=%s\n' "$K" | sudo tee /etc/hamlet/hamlet.env >/dev/null && unset K
sudo systemctl restart hamlet
journalctl -u hamlet -n 3 --no-pager
```

The last line should now say `live: Fireworks key loaded, public caps`.

To turn live mode off again, empty the file (`sudo truncate -s0 /etc/hamlet/hamlet.env`) and restart the service.

## 6. Prove it from outside

Run this from any computer with the repo, Christopher's Mac for example:

```
node tools/live-check.js http://<public IP>:8787
```

- **Without a key:** the two `live true` lines fail with `live false`, and `/api/think` answers `503 nokey`. That's expected, and the game plays in demo mode.
- **With the key:** every line says ok. The think line shows the model that actually answered (not `auto`), the latency and the cost. Then look for that call in the Nexus dashboard.

## 7. Checklist for the public address

- [ ] `http://<public IP>:8787/healthz` shows `"ok":true` (and `"live":true` once the key is set)
- [ ] `http://<public IP>:8787/` loads the start screen; the Models menu offers "Live: Fireworks Nexus Auto" once the key is set
- [ ] Start a game: the 3D village appears and you can walk by tapping the ground or a roof
- [ ] Talk to a villager and ask for news; a reply appears, and the Router tab shows the call
- [ ] Open the map (M or the map button) and pick a place to walk there
- [ ] On a phone: the page fits, and you can talk using the bottom sheet
- [ ] `node tools/live-check.js http://<public IP>:8787` passes (needs the key)
- [ ] `sudo reboot`, then `/healthz` answers again within a minute (the service starts on boot)

## Updating after a new commit

```
sudo git -C /opt/hamlet pull --ff-only && sudo systemctl restart hamlet
```
