from __future__ import annotations

import json
import secrets
import threading
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..ai_copilot.groq_client import (
    DEFAULT_GROQ_MODEL,
    GroqIntegrationError,
    groq_parse_prompt,
    groq_summarize_result,
    resolve_groq_key,
)
from ..ai_copilot.optimizer import (
    compute_objective_scores,
    generate_diverse_alternatives,
    generate_diverse_layout,
    synthesize_candidate_with_seed,
)
from ..ai_copilot.parser import parse_prompt_to_spec
from ..ai_copilot.schemas import (
    AIConversationOut,
    AIMessageOut,
    AlternativeCandidate,
    CopilotResponse,
    GenerationConfig,
    GenerationMetadata,
    JobStartResponse,
    JobStatusResponse,
    ObjectiveScores,
    ParsedFacilitySpec,
    PromptRequest,
)
from ..ai_copilot.spatial_engine import (
    modify_add_airlock,
    modify_move_closer,
    modify_resize_room,
    optimize_material_travel,
)
from ..ai_copilot.validator import evaluate_layout_engineering, validate_spec_feasibility
from ..database import SessionLocal, get_db
from ..models import AIConversationRecord, AIJobRecord, AIMessageRecord, GenerationHistoryRecord, LayoutRecord
from ..schemas import CanonicalLayoutSchema

router = APIRouter(prefix="/api/ai", tags=["ai-copilot"])

PIPELINE_STAGES = [
    "Understanding requirements",
    "Analyzing chemical compositions & shared stages",
    "Building branching process DAG & divergence points",
    "Generating candidate layouts",
    "Optimizing spatial arrangement",
    "Validating geometry and clearances",
    "Preparing 2D and 3D visualization",
]

_JOBS: dict[str, JobStatusResponse] = {}
_JOBS_LOCK = threading.Lock()


def _ensure_conversation(db: Session, conv_id: str | None, title: str) -> AIConversationRecord:
    if conv_id:
        rec = db.get(AIConversationRecord, conv_id)
        if rec is not None:
            return rec
    new_id = conv_id or f"conv-{uuid.uuid4().hex[:8]}"
    rec = AIConversationRecord(id=new_id, title=title[:120] or "New Facility Design")
    db.add(rec)
    db.commit()
    return rec


def _save_message(
    db: Session,
    conversation_id: str,
    role: str,
    content: str,
    payload: dict[str, Any] | None = None,
) -> AIMessageRecord:
    msg = AIMessageRecord(
        id=f"msg-{uuid.uuid4().hex[:8]}",
        conversation_id=conversation_id,
        role=role,
        content=content,
        payload_json=json.dumps(payload) if payload else None,
    )
    db.add(msg)
    conv = db.get(AIConversationRecord, conversation_id)
    if conv is not None:
        conv.updated_at = datetime.now(timezone.utc)
    db.commit()
    return msg


def _persist_layout(db: Session, layout: CanonicalLayoutSchema, source_type: str = "generated") -> None:
    serialized = layout.model_dump_json()
    existing = db.get(LayoutRecord, layout.id)
    if existing is not None:
        existing.name = layout.name
        existing.canonical_json = serialized
        existing.version += 1
    else:
        db.add(
            LayoutRecord(
                id=layout.id,
                name=layout.name,
                alternative_group=layout.alternativeGroup,
                alternative_label=layout.alternativeLabel,
                is_preferred=layout.isPreferred,
                source_type=source_type,
                canonical_json=serialized,
                generated_snapshot_json=serialized,
                version=1,
            )
        )
    db.commit()


def _execute_copilot_pipeline(
    req: PromptRequest,
    db: Session,
    on_stage: Any | None = None,
) -> CopilotResponse:
    def advance(idx: int) -> None:
        if on_stage:
            on_stage(idx)

    advance(0)
    conv = _ensure_conversation(db, req.conversation_id, req.prompt[:60])
    _save_message(db, conv.id, "user", req.prompt)

    groq_key = resolve_groq_key(req.groq_api_key)
    llm_provider = "deterministic-parser"
    if groq_key:
        try:
            parsed = groq_parse_prompt(
                req.prompt,
                api_key=groq_key,
                model=req.groq_model,
                current_layout=req.current_layout,
            )
            llm_provider = f"ai-engine:{req.groq_model or DEFAULT_GROQ_MODEL}"
        except GroqIntegrationError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
    else:
        parsed = parse_prompt_to_spec(req.prompt, req.current_layout)
    if req.facility_length:
        parsed.facility.length = req.facility_length
    if req.facility_width:
        parsed.facility.width = req.facility_width
    if req.facility_length and req.facility_width:
        parsed.facility.total_area = round(req.facility_length * req.facility_width, 1)
    if req.facility_height:
        parsed.facility.height = req.facility_height
    advance(1)
    spec_warnings = validate_spec_feasibility(parsed)

    # UI Action shortcut
    if parsed.intent == "ui_action" and parsed.modification and parsed.modification.ui_command:
        cmd = parsed.modification.ui_command
        text = (
            "Enabled pressure zoning visualization using actual per-room pressure differentials."
            if cmd == "show_pressure"
            else "Updated workspace flow visualization."
        )
        advance(6)
        msg = _save_message(
            db,
            conv.id,
            "assistant",
            text,
            {"ui_action": cmd, "parsed_spec": parsed.model_dump()},
        )
        return CopilotResponse(
            conversation_id=conv.id,
            message_id=msg.id,
            assistant_text=text,
            parsed_spec=parsed,
            ui_action=cmd,
        )

    advance(2)
    alternatives: list[AlternativeCandidate] = []
    layout: CanonicalLayoutSchema | None = None
    assistant_text = ""

    # Load recent generated layouts for diversity comparison
    recent_records = db.scalars(
        select(LayoutRecord).order_by(LayoutRecord.updated_at.desc()).limit(5)
    ).all()
    recent_layouts = [CanonicalLayoutSchema.model_validate_json(r.canonical_json) for r in recent_records]
    if req.current_layout:
        recent_layouts.insert(0, req.current_layout)

    used_seed = req.seed if req.seed is not None else secrets.randbelow(2**31 - 1) + 1
    gen_config = GenerationConfig(
        seed=used_seed,
        similarity_threshold=req.similarity_threshold if req.similarity_threshold is not None else 0.82,
    )
    similarity_score: float | None = None
    diversity_achieved = True
    diversity_note: str | None = None
    objective_scores: ObjectiveScores | None = None
    engine_info = "graph-constrained-multi-candidate-optimizer-v2"

    if parsed.intent == "generate_alternatives":
        advance(3)
        advance(4)
        alternatives, used_seed = generate_diverse_alternatives(parsed, seed=used_seed)
        gen_config.seed = used_seed
        for alt in alternatives:
            _persist_layout(db, alt.layout, "generated")
        advance(5)
        layout = alternatives[0].layout
        conv.active_layout_id = layout.id
        db.commit()
        assistant_text = (
            f"Generated 3 distinct facility alternatives (seed {used_seed}) for {parsed.facility.name}."
        )

    elif parsed.intent == "modify_resize":
        if not req.current_layout:
            raise HTTPException(status_code=400, detail="current_layout is required for layout modification.")
        advance(3)
        mod = parsed.modification
        advance(4)
        try:
            updated, summary, notes = modify_resize_room(
                req.current_layout,
                mod.target_room_query if mod else None,
                mod.target_area_m2 if mod else None,
                mod.scale_factor if mod else 1.35,
                parsed.constraints.preserve_external_dimensions,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        advance(5)
        layout = updated
        _persist_layout(db, layout, "user")
        assistant_text = summary + (" " + " ".join(notes) if notes else "")

    elif parsed.intent == "modify_move":
        if not req.current_layout:
            raise HTTPException(status_code=400, detail="current_layout is required for layout modification.")
        advance(3)
        mod = parsed.modification
        advance(4)
        try:
            updated, summary = modify_move_closer(
                req.current_layout,
                mod.target_room_query if mod else None,
                mod.secondary_room_query if mod else None,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        advance(5)
        layout = updated
        _persist_layout(db, layout, "user")
        assistant_text = summary

    elif parsed.intent == "modify_add_airlock":
        if not req.current_layout:
            raise HTTPException(status_code=400, detail="current_layout is required for layout modification.")
        advance(3)
        mod = parsed.modification
        advance(4)
        try:
            updated, summary = modify_add_airlock(
                req.current_layout,
                mod.target_room_query if mod else None,
                mod.secondary_room_query if mod else None,
                mod.airlock_type if mod else "MAL",
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        advance(5)
        layout = updated
        _persist_layout(db, layout, "user")
        assistant_text = summary

    elif parsed.intent == "optimize_travel":
        if not req.current_layout:
            raise HTTPException(status_code=400, detail="current_layout is required for optimization.")
        advance(3)
        advance(4)
        optimized, before_d, after_d = optimize_material_travel(req.current_layout)
        advance(5)
        layout = optimized
        _persist_layout(db, layout, "user")
        diff = round(before_d - after_d, 2)
        assistant_text = (
            f"Optimized facility room arrangement: material travel distance reduced from "
            f"{before_d:.1f} m to {after_d:.1f} m (saved {diff:.1f} m)."
            if diff > 0
            else f"Evaluated pairwise room arrangements; current material travel distance ({after_d:.1f} m) is already near-optimal."
        )

    else:
        # Dynamic seeded multi-candidate generation with diversity check
        advance(3)
        advance(4)
        try:
            (
                layout,
                _m,
                _v,
                objective_scores,
                gen_config,
                similarity_score,
                diversity_achieved,
                diversity_note,
            ) = generate_diverse_layout(
                parsed,
                recent_layouts=recent_layouts,
                config=gen_config,
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        _persist_layout(db, layout, "generated")
        conv.active_layout_id = layout.id
        db.commit()
        advance(5)
        assistant_text = (
            f"Generated {layout.name} (seed {gen_config.seed}) with {len(layout.rooms)} rooms "
            f"and {len(layout.equipment)} equipment items."
        )
        if diversity_note:
            assistant_text += f" {diversity_note}"

    metrics, validation = evaluate_layout_engineering(layout)
    if spec_warnings:
        validation.items = [*spec_warnings, *validation.items]
    if objective_scores is None:
        objective_scores = compute_objective_scores(metrics)

    # Persist GenerationHistoryRecord for reproducibility
    gen_id = f"gen-{uuid.uuid4().hex[:8]}"
    now_iso = datetime.now(timezone.utc).isoformat()
    gen_meta = GenerationMetadata(
        generation_id=gen_id,
        seed=gen_config.seed,
        config=gen_config,
        engine_info=engine_info,
        objective_scores=objective_scores,
        similarity_score=similarity_score,
        diversity_achieved=diversity_achieved,
        diversity_note=diversity_note,
        created_at=now_iso,
    )
    db.add(
        GenerationHistoryRecord(
            id=gen_id,
            layout_id=layout.id,
            conversation_id=conv.id,
            prompt=req.prompt,
            parsed_spec_json=parsed.model_dump_json(),
            seed=gen_config.seed,
            config_json=gen_config.model_dump_json(),
            engine_info=engine_info,
            objective_scores_json=objective_scores.model_dump_json(),
            validation_json=validation.model_dump_json(),
            similarity_score=similarity_score,
            llm_provider=llm_provider,
        )
    )
    db.commit()

    if groq_key:
        llm_summary = groq_summarize_result(
            req.prompt,
            api_key=groq_key,
            model=req.groq_model,
            layout_summary={
                "layout_name": layout.name,
                "alternatives_count": len(alternatives),
                "metrics": metrics.model_dump(),
                "feasible": validation.feasible,
            },
        )
        if llm_summary:
            assistant_text = llm_summary

    advance(6)
    resp = CopilotResponse(
        conversation_id=conv.id,
        message_id="pending",
        assistant_text=assistant_text,
        parsed_spec=parsed,
        layout=layout,
        alternatives=alternatives,
        metrics=metrics,
        validation=validation,
        llm_provider=llm_provider,
        generation_metadata=gen_meta,
    )
    msg = _save_message(
        db,
        conv.id,
        "assistant",
        assistant_text,
        resp.model_dump(exclude={"message_id"}),
    )
    resp.message_id = msg.id
    return resp


@router.get("/status")
def get_ai_status() -> dict[str, object]:
    return {
        "groq_env_configured": bool(resolve_groq_key(None)),
        "default_model": DEFAULT_GROQ_MODEL,
    }


@router.get("/history")
def list_generation_history(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    records = db.scalars(
        select(GenerationHistoryRecord).order_by(GenerationHistoryRecord.created_at.desc()).limit(50)
    ).all()
    return [
        {
            "generation_id": r.id,
            "layout_id": r.layout_id,
            "conversation_id": r.conversation_id,
            "prompt": r.prompt,
            "seed": r.seed,
            "engine_info": r.engine_info,
            "objective_scores": json.loads(r.objective_scores_json),
            "similarity_score": r.similarity_score,
            "llm_provider": r.llm_provider,
            "created_at": r.created_at.isoformat(),
        }
        for r in records
    ]


@router.post("/reproduce/{generation_id}", response_model=CanonicalLayoutSchema)
def reproduce_generation(generation_id: str, db: Session = Depends(get_db)) -> CanonicalLayoutSchema:
    rec = db.get(GenerationHistoryRecord, generation_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Generation '{generation_id}' not found")
    spec = ParsedFacilitySpec.model_validate_json(rec.parsed_spec_json)
    cfg = GenerationConfig.model_validate_json(rec.config_json)
    if spec.intent == "generate_alternatives":
        alts, _ = generate_diverse_alternatives(spec, seed=cfg.seed)
        return alts[0].layout
    reproduced, *_ = generate_diverse_layout(spec, recent_layouts=[], config=cfg)
    return reproduced


@router.post("/understand-prompt", response_model=ParsedFacilitySpec)
def understand_prompt(req: PromptRequest) -> ParsedFacilitySpec:
    return parse_prompt_to_spec(req.prompt, req.current_layout)


@router.post("/generate-layout", response_model=CopilotResponse)
def generate_layout(req: PromptRequest, db: Session = Depends(get_db)) -> CopilotResponse:
    return _execute_copilot_pipeline(req, db)


@router.post("/modify-layout", response_model=CopilotResponse)
def modify_layout(req: PromptRequest, db: Session = Depends(get_db)) -> CopilotResponse:
    if not req.current_layout:
        raise HTTPException(status_code=400, detail="current_layout is required for layout modification.")
    return _execute_copilot_pipeline(req, db)


@router.post("/optimize-layout", response_model=CopilotResponse)
def optimize_layout(req: PromptRequest, db: Session = Depends(get_db)) -> CopilotResponse:
    if not req.current_layout:
        raise HTTPException(status_code=400, detail="current_layout is required for optimization.")
    return _execute_copilot_pipeline(req, db)


@router.post("/generate-alternatives", response_model=CopilotResponse)
def generate_alternatives_ai(req: PromptRequest, db: Session = Depends(get_db)) -> CopilotResponse:
    forced = PromptRequest(
        prompt=f"Generate three alternative layouts: {req.prompt}",
        conversation_id=req.conversation_id,
        current_layout=req.current_layout,
        groq_api_key=req.groq_api_key,
        groq_model=req.groq_model,
        seed=req.seed,
        similarity_threshold=req.similarity_threshold,
    )
    return _execute_copilot_pipeline(forced, db)


def _persist_job_state(job: JobStatusResponse) -> None:
    db = SessionLocal()
    try:
        rec = db.get(AIJobRecord, job.job_id)
        result_json = job.result.model_dump_json() if job.result else None
        if rec is None:
            db.add(
                AIJobRecord(
                    id=job.job_id,
                    status=job.status,
                    stage_index=job.stage_index,
                    stage_label=job.stage_label,
                    result_json=result_json,
                    error=job.error,
                )
            )
        else:
            rec.status = job.status
            rec.stage_index = job.stage_index
            rec.stage_label = job.stage_label
            rec.result_json = result_json
            rec.error = job.error
        db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()


@router.post("/jobs", response_model=JobStartResponse)
def start_copilot_job(req: PromptRequest) -> JobStartResponse:
    job_id = f"job-{uuid.uuid4().hex[:8]}"
    initial = JobStatusResponse(
        job_id=job_id,
        status="running",
        stage_index=0,
        stage_label=PIPELINE_STAGES[0],
        stages=PIPELINE_STAGES,
    )
    with _JOBS_LOCK:
        _JOBS[job_id] = initial
    _persist_job_state(initial)

    def _run() -> None:
        db = SessionLocal()
        try:
            def on_stage(idx: int) -> None:
                snap: JobStatusResponse | None = None
                with _JOBS_LOCK:
                    job = _JOBS.get(job_id)
                    if job:
                        job.stage_index = idx
                        job.stage_label = PIPELINE_STAGES[idx]
                        snap = job.model_copy(deep=True)
                if snap:
                    _persist_job_state(snap)
                time.sleep(0.06)

            result = _execute_copilot_pipeline(req, db, on_stage=on_stage)
            snap_done: JobStatusResponse | None = None
            with _JOBS_LOCK:
                job = _JOBS.get(job_id)
                if job:
                    job.status = "completed"
                    job.stage_index = len(PIPELINE_STAGES) - 1
                    job.stage_label = PIPELINE_STAGES[-1]
                    job.result = result
                    snap_done = job.model_copy(deep=True)
            if snap_done:
                _persist_job_state(snap_done)
        except Exception as exc:
            snap_err: JobStatusResponse | None = None
            with _JOBS_LOCK:
                job = _JOBS.get(job_id)
                if job:
                    job.status = "failed"
                    job.error = getattr(exc, "detail", str(exc))
                    snap_err = job.model_copy(deep=True)
            if snap_err:
                _persist_job_state(snap_err)
        finally:
            db.close()

    threading.Thread(target=_run, daemon=True).start()
    return JobStartResponse(job_id=job_id)


@router.get("/jobs/{job_id}", response_model=JobStatusResponse)
def get_copilot_job(job_id: str, db: Session = Depends(get_db)) -> JobStatusResponse:
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if job is not None:
            return job.model_copy(deep=True)
    rec = db.get(AIJobRecord, job_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found")
    parsed_result = CopilotResponse.model_validate_json(rec.result_json) if rec.result_json else None
    return JobStatusResponse(
        job_id=rec.id,
        status=rec.status,  # type: ignore[arg-type]
        stage_index=rec.stage_index,
        stage_label=rec.stage_label,
        stages=PIPELINE_STAGES,
        result=parsed_result,
        error=rec.error,
    )


@router.get("/conversations", response_model=list[AIConversationOut])
def list_conversations(db: Session = Depends(get_db)) -> list[AIConversationOut]:
    convs = db.scalars(
        select(AIConversationRecord).order_by(AIConversationRecord.updated_at.desc())
    ).all()
    out: list[AIConversationOut] = []
    for c in convs:
        out.append(
            AIConversationOut(
                id=c.id,
                title=c.title,
                active_layout_id=c.active_layout_id,
                updated_at=c.updated_at.isoformat(),
                messages=[],
            )
        )
    return out


@router.post("/conversations", response_model=AIConversationOut, status_code=status.HTTP_201_CREATED)
def create_conversation(db: Session = Depends(get_db)) -> AIConversationOut:
    rec = _ensure_conversation(db, None, "New Facility Design")
    return AIConversationOut(
        id=rec.id,
        title=rec.title,
        active_layout_id=rec.active_layout_id,
        updated_at=rec.updated_at.isoformat(),
        messages=[],
    )


@router.get("/conversations/{conv_id}", response_model=AIConversationOut)
def get_conversation(conv_id: str, db: Session = Depends(get_db)) -> AIConversationOut:
    rec = db.get(AIConversationRecord, conv_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Conversation '{conv_id}' not found")
    msgs = db.scalars(
        select(AIMessageRecord)
        .where(AIMessageRecord.conversation_id == conv_id)
        .order_by(AIMessageRecord.created_at.asc())
    ).all()
    return AIConversationOut(
        id=rec.id,
        title=rec.title,
        active_layout_id=rec.active_layout_id,
        updated_at=rec.updated_at.isoformat(),
        messages=[
            AIMessageOut(
                id=m.id,
                role=m.role,
                content=m.content,
                payload=json.loads(m.payload_json) if m.payload_json else None,
                created_at=m.created_at.isoformat(),
            )
            for m in msgs
        ],
    )


@router.delete("/conversations/{conv_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(conv_id: str, db: Session = Depends(get_db)) -> Response:
    rec = db.get(AIConversationRecord, conv_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Conversation '{conv_id}' not found")
    msgs = db.scalars(select(AIMessageRecord).where(AIMessageRecord.conversation_id == conv_id)).all()
    for m in msgs:
        db.delete(m)
    db.delete(rec)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
