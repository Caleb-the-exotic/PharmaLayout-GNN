from __future__ import annotations

import math
import tempfile
from pathlib import Path
from typing import Any

from .schemas import CanonicalLayoutSchema, EquipmentSchema, RoomSchema


class IfcExportError(RuntimeError):
    """Raised when IfcOpenShell is missing or IFC export/verification fails."""


def is_ifcopenshell_available() -> bool:
    try:
        import ifcopenshell  # noqa: F401
        return True
    except ImportError:
        return False


def _make_extruded_box(
    ifc: Any,
    context: Any,
    length: float,
    width: float,
    height: float,
) -> Any:
    """Create an IfcShapeRepresentation containing a rectangular IfcExtrudedAreaSolid."""
    profile = ifc.create_entity(
        "IfcRectangleProfileDef",
        ProfileType="AREA",
        XDim=float(length),
        YDim=float(width),
    )
    origin = ifc.create_entity("IfcCartesianPoint", Coordinates=(length / 2.0, width / 2.0, 0.0))
    axis = ifc.create_entity("IfcAxis2Placement3D", Location=origin)
    direction = ifc.create_entity("IfcDirection", DirectionRatios=(0.0, 0.0, 1.0))
    solid = ifc.create_entity(
        "IfcExtrudedAreaSolid",
        SweptArea=profile,
        Position=axis,
        ExtrudedDirection=direction,
        Depth=float(height),
    )
    return ifc.create_entity(
        "IfcShapeRepresentation",
        ContextOfItems=context,
        RepresentationIdentifier="Body",
        RepresentationType="SweptSolid",
        Items=[solid],
    )


def _local_placement(ifc: Any, relative_to: Any, x: float, y: float, z: float, rotation_deg: float = 0.0) -> Any:
    rad = math.radians(rotation_deg)
    pt = ifc.create_entity("IfcCartesianPoint", Coordinates=(float(x), float(y), float(z)))
    ref_dir = ifc.create_entity("IfcDirection", DirectionRatios=(math.cos(rad), math.sin(rad), 0.0))
    z_dir = ifc.create_entity("IfcDirection", DirectionRatios=(0.0, 0.0, 1.0))
    axis = ifc.create_entity("IfcAxis2Placement3D", Location=pt, Axis=z_dir, RefDirection=ref_dir)
    return ifc.create_entity("IfcLocalPlacement", PlacementRelTo=relative_to, RelativePlacement=axis)


def export_layout_to_ifc(layout: CanonicalLayoutSchema) -> tuple[bytes, dict[str, int | str]]:
    try:
        import ifcopenshell
        import ifcopenshell.api
    except ImportError as exc:
        raise IfcExportError(
            "IfcOpenShell is not installed in the backend Python environment "
            "(ModuleNotFoundError: No module named 'ifcopenshell'). "
            "Install it with `pip install ifcopenshell` to enable real IFC4 export."
        ) from exc

    try:
        ifc = ifcopenshell.api.run("project.create_file", version="IFC4")
        project = ifcopenshell.api.run("root.create_entity", ifc, ifc_class="IfcProject", name=layout.name)
        ifcopenshell.api.run("unit.assign_unit", ifc, length={"is_metric": True, "raw": "METERS"})

        model_ctx = ifcopenshell.api.run("context.add_context", ifc, context_type="Model")
        body_ctx = ifcopenshell.api.run(
            "context.add_context",
            ifc,
            context_type="Model",
            context_identifier="Body",
            target_view="MODEL_VIEW",
            parent=model_ctx,
        )

        site = ifcopenshell.api.run("root.create_entity", ifc, ifc_class="IfcSite", name="Facility Site")
        building = ifcopenshell.api.run("root.create_entity", ifc, ifc_class="IfcBuilding", name=layout.name)
        storey = ifcopenshell.api.run("root.create_entity", ifc, ifc_class="IfcBuildingStorey", name="Level 01")

        ifcopenshell.api.run("aggregate.assign_object", ifc, relating_object=project, products=[site])
        ifcopenshell.api.run("aggregate.assign_object", ifc, relating_object=site, products=[building])
        ifcopenshell.api.run("aggregate.assign_object", ifc, relating_object=building, products=[storey])

        storey_placement = _local_placement(ifc, None, 0.0, 0.0, 0.0)
        storey.ObjectPlacement = storey_placement

        space_by_room_id: dict[str, Any] = {}
        spaces: list[Any] = []
        walls: list[Any] = []
        doors: list[Any] = []

        for room in layout.rooms:
            # Map 2D plan (x right, y down) -> IFC plan (x right, -y north)
            ifc_y = -(room.y + room.width)
            space = ifcopenshell.api.run(
                "root.create_entity",
                ifc,
                ifc_class="IfcSpace",
                name=room.name,
            )
            space.LongName = f"{room.type} | {room.isoClass} | {room.pressurePa} Pa"
            space.ObjectPlacement = _local_placement(ifc, storey_placement, room.x, ifc_y, 0.0, -room.rotation)
            space_rep = _make_extruded_box(ifc, body_ctx, room.length, room.width, room.height)
            space.Representation = ifc.create_entity("IfcProductDefinitionShape", Representations=[space_rep])
            space_by_room_id[room.id] = space
            spaces.append(space)

            # Create simplified perimeter walls for the room
            wall_thickness = 0.15
            wall_specs = [
                ("North", room.x, ifc_y + room.width - wall_thickness, room.length, wall_thickness, 0.0),
                ("South", room.x, ifc_y, room.length, wall_thickness, 0.0),
                ("West", room.x, ifc_y, wall_thickness, room.width, 0.0),
                ("East", room.x + room.length - wall_thickness, ifc_y, wall_thickness, room.width, 0.0),
            ]
            for label, wx, wy, wl, ww, wrot in wall_specs:
                wall = ifcopenshell.api.run(
                    "root.create_entity",
                    ifc,
                    ifc_class="IfcWall",
                    name=f"{room.name}-{label}Wall",
                )
                wall.ObjectPlacement = _local_placement(ifc, storey_placement, wx, wy, 0.0, wrot)
                wall_rep = _make_extruded_box(ifc, body_ctx, wl, ww, room.height)
                wall.Representation = ifc.create_entity("IfcProductDefinitionShape", Representations=[wall_rep])
                walls.append(wall)

        if spaces:
            ifcopenshell.api.run("aggregate.assign_object", ifc, relating_object=storey, products=spaces)

        for door in layout.doors:
            room = next((r for r in layout.rooms if r.id == door.roomId), None)
            if not room:
                continue
            ifc_door = ifcopenshell.api.run("root.create_entity", ifc, ifc_class="IfcDoor", name=door.id)
            ifc_y = -(room.y + room.width)
            if door.wall in ("north", "south"):
                dx = room.x + door.position * max(0.1, room.length - door.width)
                dy = ifc_y + (room.width - 0.15 if door.wall == "north" else 0.0)
                dw, dl = 0.15, door.width
            else:
                dx = room.x + (room.length - 0.15 if door.wall == "east" else 0.0)
                dy = ifc_y + door.position * max(0.1, room.width - door.width)
                dw, dl = door.width, 0.15
            ifc_door.ObjectPlacement = _local_placement(ifc, storey_placement, dx, dy, 0.0)
            door_rep = _make_extruded_box(ifc, body_ctx, dl, dw, 2.1)
            ifc_door.Representation = ifc.create_entity("IfcProductDefinitionShape", Representations=[door_rep])
            doors.append(ifc_door)

        storey_products: list[Any] = [*walls, *doors]
        for eq in layout.equipment:
            ifc_eq = ifcopenshell.api.run("root.create_entity", ifc, ifc_class="IfcFlowTerminal", name=eq.name)
            eq_y = -(eq.y + eq.width)
            ifc_eq.ObjectPlacement = _local_placement(ifc, storey_placement, eq.x, eq_y, 0.0, -eq.rotation)
            eq_rep = _make_extruded_box(ifc, body_ctx, eq.length, eq.width, eq.height)
            ifc_eq.Representation = ifc.create_entity("IfcProductDefinitionShape", Representations=[eq_rep])

            parent_space = space_by_room_id.get(eq.roomId)
            if parent_space is not None:
                ifcopenshell.api.run("spatial.assign_container", ifc, relating_structure=parent_space, products=[ifc_eq])
            else:
                storey_products.append(ifc_eq)

        if storey_products:
            ifcopenshell.api.run("spatial.assign_container", ifc, relating_structure=storey, products=storey_products)

        with tempfile.NamedTemporaryFile(suffix=".ifc", delete=False) as tmp:
            tmp_path = Path(tmp.name)

        try:
            ifc.write(str(tmp_path))
            reopened = ifcopenshell.open(str(tmp_path))
            space_count = len(reopened.by_type("IfcSpace"))
            wall_count = len(reopened.by_type("IfcWall"))
            door_count = len(reopened.by_type("IfcDoor"))
            eq_count = len(reopened.by_type("IfcFlowTerminal"))

            if space_count != len(layout.rooms):
                raise IfcExportError(
                    f"IFC verification failed: expected {len(layout.rooms)} IfcSpace entities, got {space_count}"
                )

            ifc_bytes = tmp_path.read_bytes()
            if len(ifc_bytes) == 0:
                raise IfcExportError("IFC verification failed: generated file is empty")

            verification: dict[str, int | str] = {
                "schema": str(reopened.schema),
                "spaces": space_count,
                "walls": wall_count,
                "doors": door_count,
                "equipment": eq_count,
            }
            return ifc_bytes, verification
        finally:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
    except IfcExportError:
        raise
    except Exception as exc:
        raise IfcExportError(f"IFC export failed: {exc}") from exc
