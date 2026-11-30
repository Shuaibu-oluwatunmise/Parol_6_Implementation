# PAROL6 HMI

A touch-first operator interface for the PAROL6 robot arm, built on the official
`parol6` Python API. It is meant to run on a small computer wired to the robot by
USB and shown fullscreen on a touchscreen. Everything is local: the browser on
the device talks to a bridge on `localhost`. No internet or network is needed.

```
touchscreen browser  ──WebSocket JSON──►  parol6_hmi bridge (FastAPI)
                                              │ owns one AsyncRobotClient
                                              │ supervises parol6-server
                                              ▼
                                        parol6-server (controller, 100 Hz)
                                              │ USB serial, 3 Mbaud
                                              ▼
                                        PAROL6 control board
```

## Layout

| Folder | What |
|---|---|
| `server/` | Python package `parol6_hmi`: the bridge (WebSocket + REST, jog dead-man, control lease, controller supervisor) |
| `web/` | Vite + React + three.js frontend (Operate with live 3D, I/O & Tool, Log, Settings) |
| `deploy/` | systemd units, kiosk script, udev rule, installer for the standalone device |
| `.venv/` | Python 3.12 virtual environment (not committed) |

The 3D model is the meshopt GLB pack from the official manual
(`../docs/docs/assets/models/parol6/`, CC BY 4.0, see `ATTRIBUTION.md`).

## Development setup (Windows laptop)

Prerequisites: Python 3.12 (`py -3.12`), Node 20.19+ (20.13 works with warnings), Git.

```powershell
cd Parol6-desk-robot
py -3.12 -m venv hmi\.venv
hmi\.venv\Scripts\python -m pip install -U pip
hmi\.venv\Scripts\python -m pip install -e .\api            # the parol6 API from the sibling clone
hmi\.venv\Scripts\python -m pip install -e ".\hmi\server[dev]"
cd hmi\web; npm install; npm run build; cd ..\..
```

Or run `hmi\tasks.ps1 setup`.

## Install on the desk tablet (fresh Windows device)

In an administrator PowerShell:

```powershell
Set-ExecutionPolicy Bypass -Scope Process -Force
git clone https://github.com/Shuaibu-oluwatunmise/Parol_6_Implementation.git C:\parol6
C:\parol6\Parol6-desk-robot\hmi\deploy\windows\install.ps1
```

This installs Git, Python 3.12 and Node with winget if needed, clones the parol6 API and
the manual's model pack, applies the local API patches from `deploy/api-patches/`
(E-stop input override, Windows UDP fix), builds the UI, creates the Desktop and
Start-menu shortcuts, adds an autostart entry, and sets the power plan to never sleep.
Add `-Kiosk` for a fullscreen kiosk window, `-NoAutostart` to skip the boot entry.

## Run

Close the legacy commander first: only one program may own the serial port.
Easiest: double-click **PAROL6 HMI** on the Desktop (`deploy/windows/PAROL6-HMI.cmd`).
It starts the bridge hidden with `--ignore-estop` (this robot has no E-stop switch),
auto-detects the port, opens an app window, and stops everything when the window closes.
Manual alternative:

```powershell
hmi\.venv\Scripts\parol6-hmi --serial COM7
```

Then open `http://localhost:8765`. The bridge starts `parol6-server` itself
(first start takes 20–60 s for the numba warmup; the footer shows "controller
starting"). Press **Take control**, **Enable**, **Home**, then jog.

Useful flags / environment variables (`HMI_*`):

| Flag | Env | Default | Meaning |
|---|---|---|---|
| `--serial` | `HMI_SERIAL` | auto-detect | robot port (`COM7`, `/dev/ttyACM0`) |
| `--port` | `HMI_PORT` | `8765` | HTTP/WebSocket port |
| `--robot-port` | `HMI_ROBOT_PORT` | `5011` | controller UDP port (5001 is taken on many Windows PCs) |
| `--no-supervise` | `HMI_SUPERVISE=0` | | attach to an already running `parol6-server` |
| `--fake-serial` | `HMI_FAKE_SERIAL=1` | | simulator mode, for tests only |
| | `HMI_STATE_HZ` | `30` | state frames per second to the browser |
| | `HMI_JOG_HZ`, `HMI_JOG_DURATION`, `HMI_DEADMAN_MS` | `20`, `0.15`, `200` | jog streaming and dead-man |

Frontend development with hot reload: `cd hmi\web; npm run dev` (proxies
`/ws`, `/api`, `/models` to the bridge on 8765).

## Tests

```powershell
hmi\tasks.ps1 test
# or
cd hmi\server; ..\.venv\Scripts\python -m pytest       # bridge, starts a fake-serial controller
cd hmi\web;    npx vitest run                          # joint mapping, jog controller
```

## Safety model

- Jogging is a stream: the browser sends a vector at 20 Hz while a button is
  held; the bridge forwards `jog_j`/`jog_l` with a 150 ms duration and stops the
  arm if frames stop for 200 ms; the controller's own duration ends motion if
  the bridge dies. Release, blur, tab switch and disconnect all send a stop.
- Only the client holding the **control lease** can move the robot; **STOP**
  and software E-stop work from any client.
- Buttons are greyed from the controller's enable masks (joint limits,
  singularities, collisions). Cartesian jog needs a homed robot.
