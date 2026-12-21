from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncGenerator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware


def _load_env_files() -> None:
    backend_dir = Path(__file__).resolve().parent.parent
    for env_path in (backend_dir / ".env", backend_dir.parent / ".env"):
        if not env_path.is_file():
            continue
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and val and key not in os.environ:
                os.environ[key] = val


_load_env_files()

from .database import init_db  # noqa: E402
from .routers.ai import router as ai_router  # noqa: E402
from .routers.layouts import router as layouts_router  # noqa: E402


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    init_db()
    yield


app = FastAPI(
    title="PharmaLayout-GNN API",
    version="1.0.0",
    description="Canonical layout storage, generation, and IFC4 export for PharmaLayout-GNN.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-IFC-Verification", "Content-Disposition"],
)

app.include_router(layouts_router)
app.include_router(ai_router)
