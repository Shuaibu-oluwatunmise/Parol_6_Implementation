"""Small REST surface for health checks, port listing and debugging."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, Request

from .serial_ports import list_ports

router = APIRouter(prefix="/api")


@router.get("/health")
async def health(request: Request) -> dict:
    svc = request.app.state.robot
    return {
        "ok": True,
        "conn": svc.conn_view(),
        "parol6_version": svc.parol6_version,
        "proto_version": svc.proto_version,
        "clients_lease": svc.lease.view(),
    }


@router.get("/ports")
async def ports() -> dict:
    return {"ports": await asyncio.to_thread(list_ports)}


@router.get("/state")
async def state(request: Request) -> dict:
    return request.app.state.robot.snapshot()


@router.get("/config")
async def config(request: Request) -> dict:
    svc = request.app.state.robot
    return {**svc.settings.public(), **svc.constants}


@router.get("/log")
async def log(request: Request) -> dict:
    return {"items": request.app.state.robot.log.replay()}
