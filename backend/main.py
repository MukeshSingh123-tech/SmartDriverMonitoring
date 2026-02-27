"""
============================================================================
main.py — FastAPI Backend for Driver Behaviour Monitoring System
============================================================================

In-memory storage backend with WebSocket support for real-time dashboard.

Endpoints:
  GET   /health                        — Health check
  POST  /api/drivers/register          — Register or re-activate a driver
  POST  /api/drivers/{driver_id}/status — Update driver live status
  POST  /api/drivers/{driver_id}/deactivate — Mark driver inactive
  GET   /api/drivers/status            — Get all drivers with current state
  POST  /api/violations                — Log a violation event
  GET   /api/violations/history        — Get recent violations
  WS    /ws/dashboard                  — Real-time events for admin dashboard

Run:
  uvicorn main:app --reload --port 8000
"""

from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# ─── FastAPI App ─────────────────────────────────────────────────────────────

app = FastAPI(
    title="Driver Behaviour Monitoring API",
    version="2.0.0",
    description="In-memory backend with WebSocket for real-time driver monitoring.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── In-Memory Stores ───────────────────────────────────────────────────────

drivers: dict[str, dict[str, Any]] = {}
violations: list[dict[str, Any]] = []
violation_counter = 0

# ─── WebSocket Connection Manager ───────────────────────────────────────────

class ConnectionManager:
    def __init__(self):
        self.active: list[WebSocket] = []

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self.active.append(ws)

    def disconnect(self, ws: WebSocket):
        if ws in self.active:
            self.active.remove(ws)

    async def broadcast(self, message: dict):
        data = json.dumps(message, default=str)
        dead: list[WebSocket] = []
        for ws in self.active:
            try:
                await ws.send_text(data)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)

manager = ConnectionManager()

# ─── Pydantic Models ────────────────────────────────────────────────────────

class DriverRegister(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, examples=["Driver-1"])

class DriverStatusUpdate(BaseModel):
    status: str = Field(..., examples=["safe", "warning", "critical"])
    current_violation: str | None = None
    violation_start_at: str | None = None

class ViolationCreate(BaseModel):
    driver_id: str = Field(..., min_length=1, max_length=100, examples=["Driver-1"])
    violation_type: str = Field(..., min_length=1, max_length=50, examples=["phone", "drowsiness", "looking_away"])
    duration: float = Field(..., gt=0)
    severity: str = Field(default="warning", examples=["warning", "critical"])

# ─── Helper ──────────────────────────────────────────────────────────────────

def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()

# ─── Endpoints ───────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok", "timestamp": now_iso(), "drivers": len(drivers), "violations": len(violations)}


@app.post("/api/drivers/register")
async def register_driver(body: DriverRegister):
    """Register a driver or re-activate an existing one."""
    name = body.name
    if name in drivers:
        drivers[name]["is_active"] = True
        drivers[name]["last_seen_at"] = now_iso()
    else:
        drivers[name] = {
            "driver_id": name,
            "name": name,
            "is_active": True,
            "current_status": "safe",
            "current_violation": None,
            "violation_start_at": None,
            "last_seen_at": now_iso(),
            "created_at": now_iso(),
        }

    await manager.broadcast({
        "type": "driver_update",
        "driver": drivers[name],
    })

    return {"driver_id": name, "message": f"Driver '{name}' registered and active."}


@app.post("/api/drivers/{driver_id}/status")
async def update_driver_status(driver_id: str, body: DriverStatusUpdate):
    """Update a driver's real-time status (called by the driver client every inference frame)."""
    if driver_id not in drivers:
        drivers[driver_id] = {
            "driver_id": driver_id,
            "name": driver_id,
            "is_active": True,
            "current_status": "safe",
            "current_violation": None,
            "violation_start_at": None,
            "last_seen_at": now_iso(),
            "created_at": now_iso(),
        }

    drivers[driver_id]["current_status"] = body.status
    drivers[driver_id]["current_violation"] = body.current_violation
    drivers[driver_id]["violation_start_at"] = body.violation_start_at
    drivers[driver_id]["last_seen_at"] = now_iso()
    drivers[driver_id]["is_active"] = True

    await manager.broadcast({
        "type": "driver_update",
        "driver": drivers[driver_id],
    })

    return {"ok": True}


@app.post("/api/drivers/{driver_id}/deactivate")
async def deactivate_driver(driver_id: str):
    """Mark a driver as inactive (logout)."""
    if driver_id in drivers:
        drivers[driver_id]["is_active"] = False
        drivers[driver_id]["current_status"] = "safe"
        drivers[driver_id]["current_violation"] = None
        drivers[driver_id]["violation_start_at"] = None
        drivers[driver_id]["last_seen_at"] = now_iso()

        await manager.broadcast({
            "type": "driver_update",
            "driver": drivers[driver_id],
        })

    return {"ok": True}


@app.get("/api/drivers/status")
async def get_all_drivers():
    """Return all registered drivers and their current state."""
    return list(drivers.values())


@app.post("/api/violations")
async def create_violation(body: ViolationCreate):
    """Log a violation event from the driver client."""
    global violation_counter
    violation_counter += 1

    record = {
        "id": violation_counter,
        "driver_id": body.driver_id,
        "violation_type": body.violation_type,
        "duration": body.duration,
        "severity": body.severity,
        "created_at": now_iso(),
    }

    violations.append(record)
    # Keep only last 500 violations in memory
    if len(violations) > 500:
        violations[:] = violations[-500:]

    await manager.broadcast({
        "type": "new_violation",
        "violation": record,
    })

    return record


@app.get("/api/violations/history")
async def get_violations():
    """Return recent violations (newest first)."""
    return list(reversed(violations[-200:]))


# ─── WebSocket ───────────────────────────────────────────────────────────────

@app.websocket("/ws/dashboard")
async def websocket_dashboard(ws: WebSocket):
    """WebSocket endpoint for the admin dashboard to receive real-time updates."""
    await manager.connect(ws)
    try:
        # Send initial state snapshot
        await ws.send_text(json.dumps({
            "type": "init",
            "drivers": list(drivers.values()),
            "violations": list(reversed(violations[-200:])),
        }, default=str))

        # Keep connection alive — read messages (pings) from client
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(ws)
    except Exception:
        manager.disconnect(ws)
