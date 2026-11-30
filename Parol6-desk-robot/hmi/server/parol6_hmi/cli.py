"""Command line entry: parol6-hmi [--serial COM7] [--port 8080] ..."""

from __future__ import annotations

import argparse
import logging

from .settings import Settings


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="parol6-hmi", description="PAROL6 touch HMI bridge")
    p.add_argument("--host", help="HTTP bind host (HMI_HOST, default 0.0.0.0)")
    p.add_argument("--port", type=int, help="HTTP port (HMI_PORT, default 8080)")
    p.add_argument("--serial", help="robot serial port, e.g. COM7 or /dev/ttyACM0 (HMI_SERIAL)")
    p.add_argument("--robot-host", dest="robot_host", help="controller UDP host (HMI_ROBOT_HOST)")
    p.add_argument("--robot-port", dest="robot_port", type=int, help="controller UDP port (HMI_ROBOT_PORT)")
    p.add_argument("--no-supervise", dest="supervise", action="store_false", default=None,
                   help="do not start parol6-server, attach to a running one")
    p.add_argument("--fake-serial", dest="fake_serial", action="store_true", default=None,
                   help="start the controller in simulator mode (tests only)")
    p.add_argument("--ignore-estop", dest="ignore_estop", action="store_true", default=None,
                   help="no E-stop switch is wired: ignore the board's E-stop input (HMI_IGNORE_ESTOP)")
    p.add_argument("--web-dir", dest="web_dir", help="built web UI folder (HMI_WEB_DIR)")
    p.add_argument("--models-dir", dest="models_dir", help="GLB model pack folder (HMI_MODELS_DIR)")
    p.add_argument("--log-level", dest="log_level", help="DEBUG|INFO|WARNING (HMI_LOG_LEVEL)")
    return p


def main(argv: list[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    overrides = {k: v for k, v in vars(args).items() if v is not None}
    settings = Settings.from_env(overrides)
    logging.basicConfig(
        level=getattr(logging, settings.log_level.upper(), logging.INFO),
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
        datefmt="%H:%M:%S",
    )
    import uvicorn

    from .app import create_app

    app = create_app(settings)
    uvicorn.run(app, host=settings.host, port=settings.port, log_level=settings.log_level.lower())


if __name__ == "__main__":
    main()
