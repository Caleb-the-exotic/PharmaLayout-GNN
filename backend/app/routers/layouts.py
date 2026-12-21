from __future__ import annotations

import json
import uuid
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..ai_copilot.optimizer import generate_diverse_alternatives
from ..ai_copilot.parser import parse_prompt_to_spec
from ..database import get_db
from ..ifc_exporter import IfcExportError, export_layout_to_ifc, is_ifcopenshell_available
from ..models import LayoutRecord
from ..schemas import (
    CanonicalLayoutSchema,
    GenerateAlternativesRequest,
    LayoutSummarySchema,
    SaveLayoutRequest,
)

router = APIRouter(prefix="/api", tags=["layouts"])


def _to_summary(record: LayoutRecord) -> LayoutSummarySchema:
    data = json.loads(record.canonical_json)
    rooms = data.get("rooms", [])
    equipment = data.get("equipment", [])
    total_area = sum(float(r.get("length", 0)) * float(r.get("width", 0)) for r in rooms)
    return LayoutSummarySchema(
        id=record.id,
        name=record.name,
        alternativeLabel=record.alternative_label,
        alternativeGroup=record.alternative_group,
        isPreferred=record.is_preferred,
        sourceType=record.source_type,
        roomCount=len(rooms),
        equipmentCount=len(equipment),
        totalAreaM2=round(total_area, 2),
        version=record.version,
        updatedAt=record.updated_at.isoformat(),
    )


@router.get("/health")
def health_check() -> dict[str, object]:
    return {
        "status": "ok",
        "ifcopenshell_available": is_ifcopenshell_available(),
    }


@router.get("/layouts", response_model=list[LayoutSummarySchema])
def list_layouts(db: Session = Depends(get_db)) -> list[LayoutSummarySchema]:
    records = db.scalars(select(LayoutRecord).order_by(LayoutRecord.updated_at.desc())).all()
    return [_to_summary(r) for r in records]


@router.post("/layouts/generate", response_model=list[CanonicalLayoutSchema], status_code=status.HTTP_201_CREATED)
def generate_alternatives(
    req: GenerateAlternativesRequest,
    db: Session = Depends(get_db),
) -> list[CanonicalLayoutSchema]:
    spec = parse_prompt_to_spec(
        f"Generate three alternative layouts for {req.facilityName}"
    )
    spec.facility.name = req.facilityName
    candidates, _seed = generate_diverse_alternatives(spec, seed=req.seed)
    generated = [c.layout for c in candidates[: req.count]]
    for layout in generated:
        serialized = layout.model_dump_json()
        rec = LayoutRecord(
            id=layout.id,
            name=layout.name,
            alternative_group=layout.alternativeGroup,
            alternative_label=layout.alternativeLabel,
            is_preferred=layout.isPreferred,
            source_type="generated",
            canonical_json=serialized,
            generated_snapshot_json=serialized,
            version=1,
        )
        db.add(rec)
    db.commit()
    return generated


@router.post("/layouts", response_model=CanonicalLayoutSchema, status_code=status.HTTP_201_CREATED)
def create_layout(req: SaveLayoutRequest, db: Session = Depends(get_db)) -> CanonicalLayoutSchema:
    existing = db.get(LayoutRecord, req.layout.id)
    if existing is not None:
        raise HTTPException(status_code=409, detail=f"Layout with id '{req.layout.id}' already exists")

    serialized = req.layout.model_dump_json()
    rec = LayoutRecord(
        id=req.layout.id,
        name=req.layout.name,
        alternative_group=req.layout.alternativeGroup,
        alternative_label=req.layout.alternativeLabel,
        is_preferred=req.layout.isPreferred,
        source_type=req.sourceType,
        canonical_json=serialized,
        generated_snapshot_json=serialized if req.sourceType == "generated" else None,
        version=1,
    )
    db.add(rec)
    db.commit()
    return req.layout


@router.get("/layouts/{layout_id}", response_model=CanonicalLayoutSchema)
def get_layout(layout_id: str, db: Session = Depends(get_db)) -> CanonicalLayoutSchema:
    rec = db.get(LayoutRecord, layout_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Layout '{layout_id}' not found")
    return CanonicalLayoutSchema.model_validate_json(rec.canonical_json)


@router.put("/layouts/{layout_id}", response_model=CanonicalLayoutSchema)
def update_layout(
    layout_id: str,
    layout: CanonicalLayoutSchema,
    db: Session = Depends(get_db),
) -> CanonicalLayoutSchema:
    rec = db.get(LayoutRecord, layout_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Layout '{layout_id}' not found")

    if layout.id != layout_id:
        raise HTTPException(status_code=400, detail="Payload layout.id must match URL layout_id")

    rec.name = layout.name
    rec.alternative_label = layout.alternativeLabel
    rec.alternative_group = layout.alternativeGroup
    rec.is_preferred = layout.isPreferred
    rec.canonical_json = layout.model_dump_json()
    rec.version += 1
    db.commit()
    return layout


@router.delete("/layouts/{layout_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_layout(layout_id: str, db: Session = Depends(get_db)) -> Response:
    rec = db.get(LayoutRecord, layout_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Layout '{layout_id}' not found")
    db.delete(rec)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/layouts/{layout_id}/duplicate", response_model=CanonicalLayoutSchema, status_code=status.HTTP_201_CREATED)
def duplicate_layout(layout_id: str, db: Session = Depends(get_db)) -> CanonicalLayoutSchema:
    rec = db.get(LayoutRecord, layout_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Layout '{layout_id}' not found")

    layout = CanonicalLayoutSchema.model_validate_json(rec.canonical_json)
    new_id = f"layout-{uuid.uuid4().hex[:8]}"
    dup = layout.model_copy(
        update={
            "id": new_id,
            "name": f"{layout.name} (Copy)",
            "isPreferred": False,
        }
    )
    serialized = dup.model_dump_json()
    new_rec = LayoutRecord(
        id=new_id,
        name=dup.name,
        alternative_group=dup.alternativeGroup,
        alternative_label=dup.alternativeLabel,
        is_preferred=False,
        source_type="user",
        canonical_json=serialized,
        generated_snapshot_json=rec.generated_snapshot_json,
        version=1,
    )
    db.add(new_rec)
    db.commit()
    return dup


@router.post("/layouts/{layout_id}/reset", response_model=CanonicalLayoutSchema)
def reset_layout(layout_id: str, db: Session = Depends(get_db)) -> CanonicalLayoutSchema:
    rec = db.get(LayoutRecord, layout_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Layout '{layout_id}' not found")
    if not rec.generated_snapshot_json:
        raise HTTPException(status_code=400, detail="No generated snapshot available for this layout")

    snapshot = CanonicalLayoutSchema.model_validate_json(rec.generated_snapshot_json)
    rec.canonical_json = snapshot.model_dump_json()
    rec.name = snapshot.name
    rec.version += 1
    db.commit()
    return snapshot


@router.post("/layouts/{layout_id}/preferred", response_model=CanonicalLayoutSchema)
def mark_preferred(layout_id: str, db: Session = Depends(get_db)) -> CanonicalLayoutSchema:
    rec = db.get(LayoutRecord, layout_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Layout '{layout_id}' not found")

    if rec.alternative_group:
        siblings = db.scalars(
            select(LayoutRecord).where(LayoutRecord.alternative_group == rec.alternative_group)
        ).all()
    else:
        siblings = db.scalars(select(LayoutRecord)).all()

    for sib in siblings:
        sib_layout = CanonicalLayoutSchema.model_validate_json(sib.canonical_json)
        is_target = sib.id == layout_id
        sib.is_preferred = is_target
        sib_layout.isPreferred = is_target
        sib.canonical_json = sib_layout.model_dump_json()

    db.commit()
    return CanonicalLayoutSchema.model_validate_json(rec.canonical_json)


@router.post("/layouts/{layout_id}/export/ifc")
def export_ifc(layout_id: str, db: Session = Depends(get_db)) -> Response:
    rec = db.get(LayoutRecord, layout_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Layout '{layout_id}' not found")

    layout = CanonicalLayoutSchema.model_validate_json(rec.canonical_json)
    try:
        ifc_bytes, verification = export_layout_to_ifc(layout)
    except IfcExportError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in layout.name)
    return Response(
        content=ifc_bytes,
        media_type="application/x-step",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}.ifc"',
            "X-IFC-Verification": json.dumps(verification),
        },
    )
