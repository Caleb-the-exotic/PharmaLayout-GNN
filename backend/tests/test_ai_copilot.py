from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

_TMP_DB = Path(tempfile.gettempdir()) / "test_pharmalayout_ai.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()
os.environ["PHARMALAYOUT_DATABASE_URL"] = f"sqlite:///{_TMP_DB}"

from app.database import init_db  # noqa: E402
from app.main import app  # noqa: E402

init_db()
client = TestClient(app)


@pytest.fixture(autouse=True)
def _isolate_from_live_groq(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GROQ_API_KEY", raising=False)


def test_1_generate_facility_from_prompt() -> None:
    res = client.post(
        "/api/ai/generate-layout",
        json={
            "prompt": (
                "Generate a pharmaceutical facility with raw material storage, dispensing, "
                "granulation, compression, coating, packaging and quality control."
            )
        },
    )
    assert res.status_code == 200
    body = res.json()
    layout = body["layout"]
    assert layout is not None
    names = [r["name"] for r in layout["rooms"]]
    assert "Raw Material Storage" in names
    assert "Granulation" in names
    assert "Compression" in names
    assert "Coating" in names
    assert "Packaging" in names
    assert "Quality Control" in names
    assert body["metrics"]["room_count"] >= 7
    assert body["validation"]["feasible"] is True


def test_2_and_3_and_5_and_6_and_7_conversational_modifications() -> None:
    # Start with Test 1 layout
    gen = client.post(
        "/api/ai/generate-layout",
        json={
            "prompt": (
                "Generate a pharmaceutical facility with raw material storage, dispensing, "
                "granulation, compression, coating, packaging and quality control."
            )
        },
    ).json()
    conv_id = gen["conversation_id"]
    layout = gen["layout"]

    # TEST 2: Increase raw material storage to 150 square metres
    res2 = client.post(
        "/api/ai/modify-layout",
        json={
            "prompt": "Increase raw material storage to 150 square metres.",
            "conversation_id": conv_id,
            "current_layout": layout,
        },
    )
    assert res2.status_code == 200
    layout2 = res2.json()["layout"]
    rms = next(r for r in layout2["rooms"] if r["name"] == "Raw Material Storage")
    assert round(rms["length"] * rms["width"], 0) >= 145
    assert res2.json()["validation"]["feasible"] is True

    # TEST 3: Add a material airlock between dispensing and raw material storage
    res3 = client.post(
        "/api/ai/modify-layout",
        json={
            "prompt": "Add a material airlock between dispensing and raw material storage.",
            "conversation_id": conv_id,
            "current_layout": layout2,
        },
    )
    assert res3.status_code == 200
    layout3 = res3.json()["layout"]
    assert len(layout3["rooms"]) == len(layout2["rooms"]) + 1
    assert any(r["type"] == "MAL" and "Airlock" in r["function"] for r in layout3["rooms"])

    # TEST 5: Optimize the facility to minimize material travel distance
    res5 = client.post(
        "/api/ai/optimize-layout",
        json={
            "prompt": "Optimize the facility to minimize material travel distance.",
            "conversation_id": conv_id,
            "current_layout": layout3,
        },
    )
    assert res5.status_code == 200
    assert res5.json()["metrics"]["material_travel_distance_m"] > 0

    # TEST 6: Show pressure zoning
    res6 = client.post(
        "/api/ai/generate-layout",
        json={
            "prompt": "Show pressure zoning.",
            "conversation_id": conv_id,
            "current_layout": res5.json()["layout"],
        },
    )
    assert res6.status_code == 200
    assert res6.json()["ui_action"] == "show_pressure"

    # TEST 7: Make packaging room larger without changing external dimensions
    res7 = client.post(
        "/api/ai/modify-layout",
        json={
            "prompt": "Make the packaging room larger without changing the facility's external dimensions.",
            "conversation_id": conv_id,
            "current_layout": res5.json()["layout"],
        },
    )
    assert res7.status_code == 200
    assert res7.json()["layout"] is not None


def test_4_generate_three_distinct_alternatives() -> None:
    res = client.post(
        "/api/ai/generate-alternatives",
        json={"prompt": "Generate three alternative layouts."},
    )
    assert res.status_code == 200
    alts = res.json()["alternatives"]
    assert len(alts) == 3
    labels = [a["label"] for a in alts]
    assert labels == ["A", "B", "C"]
    # Verify distinct names/topologies
    names = [a["layout"]["name"] for a in alts]
    assert len(set(names)) == 3


def test_8_iso5_cleanroom_distinguishes_assignment_from_compliance() -> None:
    res = client.post(
        "/api/ai/generate-layout",
        json={"prompt": "Generate an ISO 5 cleanroom facility."},
    )
    assert res.status_code == 200
    body = res.json()
    assert any(r["isoClass"] == "ISO 5" for r in body["layout"]["rooms"])
    iso_items = [i for i in body["validation"]["items"] if i["category"] == "iso_classification"]
    assert len(iso_items) == 1
    assert "do not represent verified ISO 14644 qualification" in iso_items[0]["detail"]


def test_9_same_prompt_repeated_produces_meaningfully_different_layouts() -> None:
    from app.ai_copilot.optimizer import compute_layout_similarity
    from app.schemas import CanonicalLayoutSchema

    prompt = (
        "Generate a pharmaceutical facility with raw material storage, dispensing, "
        "granulation, compression, coating, packaging and quality control."
    )
    res1 = client.post("/api/ai/generate-layout", json={"prompt": prompt})
    assert res1.status_code == 200
    b1 = res1.json()
    l1 = CanonicalLayoutSchema.model_validate(b1["layout"])

    res2 = client.post("/api/ai/generate-layout", json={"prompt": prompt, "current_layout": b1["layout"]})
    assert res2.status_code == 200
    b2 = res2.json()
    l2 = CanonicalLayoutSchema.model_validate(b2["layout"])

    # Seeds must differ and actual geometric arrangement must differ (not just UUIDs)
    assert b1["generation_metadata"]["seed"] != b2["generation_metadata"]["seed"]
    coords1 = sorted((r.name, r.x, r.y, r.length, r.width) for r in l1.rooms)
    coords2 = sorted((r.name, r.x, r.y, r.length, r.width) for r in l2.rooms)
    assert coords1 != coords2
    sim = compute_layout_similarity(l1, l2)
    assert sim < 0.90


def test_10_reproducibility_by_seed_and_history() -> None:
    prompt = "Design a sterile ISO 5 aseptic filling facility with compounding and packaging."
    res = client.post("/api/ai/generate-layout", json={"prompt": prompt, "seed": 123456})
    assert res.status_code == 200
    body = res.json()
    gen_id = body["generation_metadata"]["generation_id"]
    orig_rooms = [(r["name"], r["x"], r["y"], r["length"], r["width"]) for r in body["layout"]["rooms"]]

    # Check history endpoint
    hist_res = client.get("/api/ai/history")
    assert hist_res.status_code == 200
    assert any(h["generation_id"] == gen_id and h["seed"] == 123456 for h in hist_res.json())

    # Reproduce exact layout geometry from stored generation_id
    rep_res = client.post(f"/api/ai/reproduce/{gen_id}")
    assert rep_res.status_code == 200
    rep_rooms = [(r["name"], r["x"], r["y"], r["length"], r["width"]) for r in rep_res.json()["rooms"]]
    assert orig_rooms == rep_rooms


def test_11_invalid_groq_key_fails_honestly() -> None:
    res = client.post(
        "/api/ai/generate-layout",
        json={
            "prompt": "Design a pharmaceutical facility.",
            "groq_api_key": "gsk_invalid_test_key_000",
        },
    )
    # Must return explicit error (502), never silently return a fake layout
    assert res.status_code == 502
    assert "AI Engine" in res.json()["detail"]


def test_12_groq_fenced_json_and_null_modification_normalized() -> None:
    from app.ai_copilot.groq_client import _extract_json_object, _normalize_groq_payload
    from app.ai_copilot.schemas import ParsedFacilitySpec

    fenced = """Here is the plan:
```json
{
  "intent": "generate_single",
  "facility": {"name": "Pilot Sterile Suite", "topology": "central_core", "height": 3.8, "floors": 1},
  "rooms": [
    {"name": "Aseptic Filling", "type": "Aseptic Filling", "iso_class": "ISO 5", "area": 64, "pressure_pa": 15, "required_equipment": ["filling_machine"]},
    {"name": "Compounding", "type": "Compounding", "iso_class": "ISO 7", "area": 56, "pressure_pa": 15, "required_equipment": ["mixing_vessel"]},
    {"name": "Utility Room", "type": "Utility Room", "iso_class": "CNC", "area": 40, "pressure_pa": 0, "required_equipment": ["hvac_unit"]},
    {"name": "Utility Room B", "type": "Utility Room", "iso_class": "CNC", "area": 36, "pressure_pa": 0, "required_equipment": ["hvac_unit"]}
  ],
  "modification": {"target_room_query": null, "secondary_room_query": null, "target_area_m2": null, "scale_factor": null, "airlock_type": null, "ui_command": null}
}
```
"""
    raw = _extract_json_object(fenced)
    norm = _normalize_groq_payload(raw, "Pilot sterile suite")
    spec = ParsedFacilitySpec.model_validate(norm)
    assert spec.modification is None
    assert spec.facility.topology == "central_core"

    # Synthesize via optimizer and verify zero overlaps and zero pressure inversions even with 2 utilities & flat input Pa
    from app.ai_copilot.optimizer import generate_diverse_layout

    layout, metrics, validation, *_ = generate_diverse_layout(spec)
    assert validation.feasible is True
    assert not any(i.severity == "FAIL" for i in validation.items)
    assert metrics.room_count >= 5


def test_13_groq_malformed_json_raises_clear_error() -> None:
    from app.ai_copilot.groq_client import _extract_json_object

    with pytest.raises(ValueError):
        _extract_json_object("This is not JSON at all.")


def test_14_groq_retry_on_429_and_timeout_handling(monkeypatch: pytest.MonkeyPatch) -> None:
    import httpx
    from app.ai_copilot import groq_client

    monkeypatch.setattr(groq_client.time, "sleep", lambda _s: None)

    class _Fake429Client:
        def __init__(self) -> None:
            self.calls = 0

        def post(self, *args: object, **kwargs: object) -> httpx.Response:
            self.calls += 1
            return httpx.Response(429, json={"error": {"message": "rate limit"}}, headers={"retry-after": "0"})

    fake = _Fake429Client()
    res = groq_client._post_with_retry(fake, "https://example.com", {}, {})  # type: ignore[arg-type]
    assert res.status_code == 429
    assert fake.calls == 3

    class _FakeTimeoutClient:
        def post(self, *args: object, **kwargs: object) -> httpx.Response:
            raise httpx.ReadTimeout("timed out")

    with pytest.raises(httpx.ReadTimeout):
        groq_client._post_with_retry(_FakeTimeoutClient(), "https://example.com", {}, {})  # type: ignore[arg-type]


def test_15_missing_current_layout_and_room_matching_errors() -> None:
    # Missing current_layout on explicit endpoints
    assert client.post("/api/ai/modify-layout", json={"prompt": "Resize Packaging to 90 sqm"}).status_code == 400
    assert client.post("/api/ai/optimize-layout", json={"prompt": "Optimize material flow"}).status_code == 400

    # Natural-language modification without current_layout must return 400 (not generate a brand-new layout)
    res_mod = client.post("/api/ai/generate-layout", json={"prompt": "Increase packaging room to 120 sqm"})
    assert res_mod.status_code == 400
    assert "current_layout" in res_mod.json()["detail"]

    # Generate a real layout, then test unknown room and invalid reposition
    gen = client.post(
        "/api/ai/generate-layout",
        json={"prompt": "Generate a facility with raw material storage, dispensing, packaging and quality control."},
    ).json()
    layout = gen["layout"]

    bad_resize = client.post(
        "/api/ai/modify-layout",
        json={"prompt": "Increase Nuclear Bunker to 120 sqm", "current_layout": layout},
    )
    assert bad_resize.status_code == 400
    assert "Could not find" in bad_resize.json()["detail"]

    bad_move = client.post(
        "/api/ai/modify-layout",
        json={"prompt": "Move Quality Control closer to Nonexistent Wing", "current_layout": layout},
    )
    assert bad_move.status_code == 400


def test_16_404_jobs_conversations_history_and_job_persistence() -> None:
    assert client.get("/api/ai/jobs/job-does-not-exist").status_code == 404
    assert client.get("/api/ai/conversations/conv-does-not-exist").status_code == 404
    assert client.post("/api/ai/reproduce/gen-does-not-exist").status_code == 404

    # Conversation create, message persistence via generate-layout, reload, and clean delete
    gen = client.post(
        "/api/ai/generate-layout",
        json={"prompt": "Design a QC lab with packaging and storage."},
    ).json()
    conv_id = gen["conversation_id"]
    conv_res = client.get(f"/api/ai/conversations/{conv_id}")
    assert conv_res.status_code == 200
    assert len(conv_res.json()["messages"]) >= 2

    # Job persistence survives clearing in-memory _JOBS cache
    from app.routers import ai as ai_router

    job_id = client.post(
        "/api/ai/jobs",
        json={"prompt": "Design a compact ISO 8 packaging room."},
    ).json()["job_id"]
    with ai_router._JOBS_LOCK:
        ai_router._JOBS.clear()
    job_res = client.get(f"/api/ai/jobs/{job_id}")
    assert job_res.status_code == 200
    assert job_res.json()["job_id"] == job_id

    del_res = client.delete(f"/api/ai/conversations/{conv_id}")
    assert del_res.status_code == 204
    assert client.get(f"/api/ai/conversations/{conv_id}").status_code == 404


def test_17_dolo_paracetamol_shared_upstream_and_packaging_split() -> None:
    res = client.post(
        "/api/ai/generate-layout",
        json={
            "prompt": (
                "Design a plant for Dolo-650 and Paracetamol 500mg sharing upstream granulation "
                "and splitting only at packaging."
            )
        },
    )
    assert res.status_code == 200
    body = res.json()
    spec = body["parsed_spec"]
    layout = body["layout"]
    metrics = body["metrics"]
    validation = body["validation"]

    assert spec["facility"]["topology"] == "branching_tree"
    assert len(spec["products"]) == 2
    assert all("paracetamol" in p["apis"] for p in spec["products"])
    assert any(r["lineRole"] == "shared_upstream" for r in layout["rooms"])
    assert any(r["isDivergencePoint"] is True for r in layout["rooms"])
    assert any(r["type"] == "Secondary Packaging (Blister/Strip/Bottle)" for r in layout["rooms"])
    assert metrics["shared_rooms_saved"] > 0
    assert validation["feasible"] is True


def test_18_heating_cooling_and_extra_chemical_isolation() -> None:
    res = client.post(
        "/api/ai/generate-layout",
        json={
            "prompt": (
                "Design a Paracetamol facility that branches into heating coated tablets "
                "and cooling gel caps with isolation."
            )
        },
    )
    assert res.status_code == 200
    body = res.json()
    layout = body["layout"]
    validation = body["validation"]

    room_types = {r["type"] for r in layout["rooms"]}
    assert "Thermal Heating/Curing Room" in room_types
    assert "Cold/Cooling Stabilization Room" in room_types
    assert "MAL" in room_types
    assert "Divergence Distribution Hub" in room_types
    assert validation["feasible"] is True
    assert not any("Thermal Conflict" in i["title"] or "Adjacent Heating & Cooling" in i["title"] for i in validation["items"])


def test_19_multi_format_tablets_bottles_bandages() -> None:
    res = client.post(
        "/api/ai/generate-layout",
        json={
            "prompt": (
                "Design a multi-format pharmaceutical plant for OSD tablets, "
                "liquid syrup bottles, and medicated bandages."
            )
        },
    )
    assert res.status_code == 200
    body = res.json()
    cats = {p["product_category"] for p in body["parsed_spec"]["products"]}
    room_types = {r["type"] for r in body["layout"]["rooms"]}

    assert {"tablet", "bottle_liquid", "bandage_dressing"}.issubset(cats)
    assert "Liquid Compounding" in room_types
    assert "Bottle Washing & Filling" in room_types
    assert "Bandage Coating & Slitting" in room_types
    assert body["validation"]["feasible"] is True


def test_20_bounded_2d_envelope_and_no_1d_snake() -> None:
    res = client.post(
        "/api/ai/generate-layout",
        json={
            "prompt": (
                "Design a compact plant for Dolo-650 and Paracetamol 500mg sharing upstream "
                "granulation and splitting at packaging."
            ),
            "facility_length": 40.0,
            "facility_width": 25.0,
            "facility_height": 3.5,
        },
    )
    assert res.status_code == 200
    body = res.json()
    rooms = body["layout"]["rooms"]
    assert len(rooms) >= 5
    assert body["validation"]["feasible"] is True

    # Every room must fit strictly inside 40m x 25m envelope
    for r in rooms:
        assert r["x"] >= -0.01
        assert r["y"] >= -0.01
        assert r["x"] + r["length"] <= 40.02
        assert r["y"] + r["width"] <= 25.02

    # Must be a compact 2D footprint, never a 1D snake-like strip
    bw = max(r["x"] + r["length"] for r in rooms) - min(r["x"] for r in rooms)
    bh = max(r["y"] + r["width"] for r in rooms) - min(r["y"] for r in rooms)
    aspect = max(bw, bh) / max(1.0, min(bw, bh))
    assert aspect <= 2.5


def test_21_full_connectivity_orthogonal_flows_and_pressure_clamp() -> None:
    from app.ai_copilot.groq_client import _normalize_groq_payload

    # 1. Atmospheric pressure (~101325 Pa) must be normalized to relative differential Pa
    norm = _normalize_groq_payload(
        {
            "intent": "generate_single",
            "facility": {"name": "Pressure Clamp Check", "topology": "linear_spine"},
            "rooms": [
                {"name": "Aseptic Filling", "type": "Aseptic Filling", "iso_class": "ISO 5", "area": 64, "pressure_pa": 101340},
                {"name": "Utility Room", "type": "Utility Room", "iso_class": "CNC", "area": 48, "pressure_pa": 101300},
            ],
        },
        "test",
    )
    assert norm["rooms"][0]["pressure_pa"] == 45.0
    assert norm["rooms"][1]["pressure_pa"] == 0.0

    # 2. All rooms reachable & all flow segments strictly orthogonal (zero diagonal wall crossings)
    res = client.post(
        "/api/ai/generate-layout",
        json={
            "prompt": (
                "Design a compact plant for Dolo-650 and Paracetamol 500mg sharing upstream "
                "granulation and splitting at packaging."
            ),
            "facility_length": 40.0,
            "facility_width": 25.0,
        },
    )
    assert res.status_code == 200
    body = res.json()
    layout = body["layout"]
    assert not any(i["title"] == "Unreachable / Doorless Room Detected" for i in body["validation"]["items"])

    for flow in layout["flowRoutes"]:
        pts = flow["points"]
        for i in range(len(pts) - 1):
            dx = abs(pts[i + 1]["x"] - pts[i]["x"])
            dy = abs(pts[i + 1]["y"] - pts[i]["y"])
            assert min(dx, dy) < 0.05, f"Non-orthogonal diagonal segment in {flow['name']}: {pts[i]} -> {pts[i+1]}"
