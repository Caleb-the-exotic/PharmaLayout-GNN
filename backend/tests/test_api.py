from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Point DB to a temporary file before importing app
_TMP_DB = Path(tempfile.gettempdir()) / "test_pharmalayout_gnn.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()
os.environ["PHARMALAYOUT_DATABASE_URL"] = f"sqlite:///{_TMP_DB}"

from app.database import init_db  # noqa: E402
from app.ifc_exporter import is_ifcopenshell_available  # noqa: E402
from app.main import app  # noqa: E402

init_db()
client = TestClient(app)


def test_health() -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert isinstance(body["ifcopenshell_available"], bool)


def test_generate_distinct_alternatives_and_crud() -> None:
    res = client.post("/api/layouts/generate", json={"facilityName": "BioSterile Plant", "count": 3})
    assert res.status_code == 201
    alts = res.json()
    assert len(alts) == 3

    labels = [a["alternativeLabel"] for a in alts]
    assert labels == ["A", "B", "C"]

    # Ensure alternatives are genuinely distinct (not cloned)
    room_signatures = [tuple(r["name"] for r in a["rooms"]) for a in alts]
    assert len(set(room_signatures)) == 3

    alt_a_id = alts[0]["id"]
    alt_b_id = alts[1]["id"]

    # List layouts
    list_res = client.get("/api/layouts")
    assert list_res.status_code == 200
    assert len(list_res.json()) >= 3

    # Update Alt A
    updated = alts[0]
    updated["name"] = "BioSterile Plant — Alt A Edited"
    put_res = client.put(f"/api/layouts/{alt_a_id}", json=updated)
    assert put_res.status_code == 200
    assert put_res.json()["name"] == "BioSterile Plant — Alt A Edited"

    # Reset Alt A back to generated snapshot
    reset_res = client.post(f"/api/layouts/{alt_a_id}/reset")
    assert reset_res.status_code == 200
    assert "Alt A (" in reset_res.json()["name"]

    # Duplicate Alt B
    dup_res = client.post(f"/api/layouts/{alt_b_id}/duplicate")
    assert dup_res.status_code == 201
    dup_id = dup_res.json()["id"]
    assert dup_id != alt_b_id
    assert "(Copy)" in dup_res.json()["name"]

    # Mark Alt B as preferred
    pref_res = client.post(f"/api/layouts/{alt_b_id}/preferred")
    assert pref_res.status_code == 200
    assert pref_res.json()["isPreferred"] is True

    get_a = client.get(f"/api/layouts/{alt_a_id}").json()
    assert get_a["isPreferred"] is False

    # Delete duplicate
    del_res = client.delete(f"/api/layouts/{dup_id}")
    assert del_res.status_code == 204
    assert client.get(f"/api/layouts/{dup_id}").status_code == 404


def test_ifc_export_honest_behavior() -> None:
    res = client.post("/api/layouts/generate", json={"facilityName": "IFC Test", "count": 1})
    assert res.status_code == 201
    layout_id = res.json()[0]["id"]

    ifc_res = client.post(f"/api/layouts/{layout_id}/export/ifc")
    if is_ifcopenshell_available():
        assert ifc_res.status_code == 200
        assert len(ifc_res.content) > 100
        assert "X-IFC-Verification" in ifc_res.headers
    else:
        # Must return clear 503 error, never a fake or empty IFC file
        assert ifc_res.status_code == 503
        assert "IfcOpenShell" in ifc_res.json()["detail"]
