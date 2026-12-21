from __future__ import annotations

import uuid
from typing import Literal

from .schemas import (
    CanonicalLayoutSchema,
    ConnectionSchema,
    DoorSchema,
    EquipmentSchema,
    FlowRouteSchema,
    Point2D,
    PressureRuleSchema,
    RoomSchema,
)


def _default_pressure_rules() -> list[PressureRuleSchema]:
    return [
        PressureRuleSchema(
            id="rule-default-cascade",
            name="Standard Cleanroom Pressure Cascade",
            minDifferentialPa=15.0,
            highCascadeDifferentialPa=30.0,
            maxIsoJumpWithoutAirlock=1,
            airlockRequiredRoomTypes=["Aseptic Filling", "Compounding", "Weighing and Dispensing"],
        )
    ]


def _room_center(r: RoomSchema) -> Point2D:
    return Point2D(x=round(r.x + r.length / 2.0, 2), y=round(r.y + r.width / 2.0, 2))


def _build_linear_spine(group_id: str, facility_name: str) -> CanonicalLayoutSchema:
    layout_id = f"layout-{uuid.uuid4().hex[:8]}"
    rooms = [
        RoomSchema(
            id="rm-rms", name="Raw Material Storage", type="Raw Material Storage",
            x=0, y=0, length=8, width=6, height=3.6, isoClass="CNC", pressurePa=5, capacity=4,
            function="Quarantine and released raw material staging", connectedRoomIds=["rm-mal"],
        ),
        RoomSchema(
            id="rm-mal", name="MAL-01", type="MAL",
            x=8, y=0, length=4, width=6, height=3.2, isoClass="ISO 8", pressurePa=15, capacity=2,
            function="Material Airlock into Clean Corridor", connectedRoomIds=["rm-rms", "rm-corr"],
        ),
        RoomSchema(
            id="rm-weigh", name="Weighing & Dispensing", type="Weighing and Dispensing",
            x=12, y=0, length=6, width=6, height=3.2, isoClass="ISO 7", pressurePa=30, capacity=3,
            function="API and excipient dispensing", assignedAirlockId="rm-mal", connectedRoomIds=["rm-corr"],
        ),
        RoomSchema(
            id="rm-comp", name="Compounding Suite", type="Compounding",
            x=18, y=0, length=8, width=6, height=3.4, isoClass="ISO 7", pressurePa=30, capacity=4,
            function="Solution compounding and filtration", assignedAirlockId="rm-pal", connectedRoomIds=["rm-corr"],
        ),
        RoomSchema(
            id="rm-wash", name="Equipment Washing", type="Equipment Washing",
            x=26, y=0, length=6, width=6, height=3.2, isoClass="ISO 8", pressurePa=15, capacity=2,
            function="CIP/SIP and parts washing", connectedRoomIds=["rm-corr"],
        ),
        RoomSchema(
            id="rm-corr", name="Clean Corridor", type="Clean Corridor",
            x=0, y=6, length=32, width=3, height=3.2, isoClass="ISO 8", pressurePa=20, capacity=8,
            function="Main classified spine corridor",
            connectedRoomIds=["rm-mal", "rm-weigh", "rm-comp", "rm-wash", "rm-pal", "rm-fill", "rm-pack", "rm-qc"],
        ),
        RoomSchema(
            id="rm-chg", name="Change Room", type="Change Room",
            x=0, y=9, length=6, width=6, height=3.2, isoClass="ISO 8", pressurePa=15, capacity=6,
            function="Gowning & air shower", connectedRoomIds=["rm-pal"],
        ),
        RoomSchema(
            id="rm-pal", name="PAL-01", type="PAL",
            x=6, y=9, length=4, width=6, height=3.2, isoClass="ISO 7", pressurePa=25, capacity=2,
            function="Personnel Airlock", connectedRoomIds=["rm-chg", "rm-corr", "rm-fill"],
        ),
        RoomSchema(
            id="rm-fill", name="Aseptic Filling", type="Aseptic Filling",
            x=10, y=9, length=9, width=6, height=3.5, isoClass="ISO 5", pressurePa=45, capacity=3,
            function="Vial aseptic filling & stoppering", assignedAirlockId="rm-pal", connectedRoomIds=["rm-pal", "rm-corr", "rm-pack"],
        ),
        RoomSchema(
            id="rm-pack", name="Packaging", type="Packaging",
            x=19, y=9, length=7, width=6, height=3.2, isoClass="ISO 8", pressurePa=15, capacity=5,
            function="Secondary labeling and cartoning", connectedRoomIds=["rm-fill", "rm-corr"],
        ),
        RoomSchema(
            id="rm-qc", name="Quality Control", type="Quality Control",
            x=26, y=9, length=6, width=6, height=3.2, isoClass="ISO 8", pressurePa=15, capacity=4,
            function="In-process & micro testing", connectedRoomIds=["rm-corr"],
        ),
        RoomSchema(
            id="rm-util", name="Utility & HVAC Room", type="Utility Room",
            x=32, y=0, length=5, width=15, height=4.0, isoClass="CNC", pressurePa=0, capacity=2,
            function="AHU, WFI loop, clean steam", connectedRoomIds=[],
        ),
    ]

    equipment = [
        EquipmentSchema(
            id="eq-tank-1", name="Raw Storage Tank T-101", category="storage_tank", roomId="rm-rms",
            x=1.5, y=1.5, length=2.2, width=2.2, height=2.6, rotation=0,
            maintenanceClearance=0.8, operatorClearance=1.0,
        ),
        EquipmentSchema(
            id="eq-mix-1", name="Compounding Vessel MV-201", category="mixing_vessel", roomId="rm-comp",
            x=19.5, y=1.5, length=2.4, width=2.4, height=2.5, rotation=0,
            maintenanceClearance=1.0, operatorClearance=1.2,
        ),
        EquipmentSchema(
            id="eq-auto-1", name="Autoclave AC-101", category="autoclave", roomId="rm-wash",
            x=27.5, y=1.5, length=2.5, width=1.8, height=2.2, rotation=0,
            maintenanceClearance=1.0, operatorClearance=1.2,
        ),
        EquipmentSchema(
            id="eq-fill-1", name="Aseptic Filler AF-301", category="filling_machine", roomId="rm-fill",
            x=12.0, y=10.5, length=4.5, width=2.2, height=2.3, rotation=0,
            maintenanceClearance=1.0, operatorClearance=1.2,
        ),
        EquipmentSchema(
            id="eq-pack-1", name="Blister & Carton Line PK-401", category="packaging_machine", roomId="rm-pack",
            x=20.2, y=10.5, length=4.2, width=2.0, height=2.0, rotation=0,
            maintenanceClearance=0.9, operatorClearance=1.1,
        ),
        EquipmentSchema(
            id="eq-hvac-1", name="Cleanroom AHU-01", category="hvac_unit", roomId="rm-util",
            x=33.0, y=3.0, length=3.0, width=4.5, height=2.8, rotation=0,
            maintenanceClearance=1.2, operatorClearance=1.0,
        ),
    ]

    doors = [
        DoorSchema(id="dr-1", roomId="rm-rms", connectedRoomId="rm-mal", wall="east", position=0.5, width=1.4, swingDirection="inward_right", doorType="interlock"),
        DoorSchema(id="dr-2", roomId="rm-mal", connectedRoomId="rm-corr", wall="south", position=0.5, width=1.4, swingDirection="outward_left", doorType="interlock"),
        DoorSchema(id="dr-3", roomId="rm-weigh", connectedRoomId="rm-corr", wall="south", position=0.5, width=1.2, swingDirection="inward_left", doorType="standard"),
        DoorSchema(id="dr-4", roomId="rm-comp", connectedRoomId="rm-corr", wall="south", position=0.5, width=1.2, swingDirection="inward_right", doorType="standard"),
        DoorSchema(id="dr-5", roomId="rm-wash", connectedRoomId="rm-corr", wall="south", position=0.5, width=1.2, swingDirection="inward_left", doorType="standard"),
        DoorSchema(id="dr-6", roomId="rm-chg", connectedRoomId="rm-pal", wall="east", position=0.5, width=1.0, swingDirection="inward_right", doorType="interlock"),
        DoorSchema(id="dr-7", roomId="rm-pal", connectedRoomId="rm-corr", wall="north", position=0.5, width=1.0, swingDirection="outward_right", doorType="interlock"),
        DoorSchema(id="dr-8", roomId="rm-pal", connectedRoomId="rm-fill", wall="east", position=0.5, width=1.0, swingDirection="inward_right", doorType="interlock"),
        DoorSchema(id="dr-9", roomId="rm-fill", connectedRoomId="rm-pack", wall="east", position=0.5, width=1.2, swingDirection="outward_left", doorType="interlock"),
        DoorSchema(id="dr-10", roomId="rm-pack", connectedRoomId="rm-corr", wall="north", position=0.5, width=1.2, swingDirection="inward_left", doorType="standard"),
        DoorSchema(id="dr-11", roomId="rm-qc", connectedRoomId="rm-corr", wall="north", position=0.5, width=1.0, swingDirection="inward_right", doorType="standard"),
    ]

    connections = [
        ConnectionSchema(id="cn-1", fromRoomId="rm-rms", toRoomId="rm-mal", connectionType="airlock"),
        ConnectionSchema(id="cn-2", fromRoomId="rm-mal", toRoomId="rm-corr", connectionType="airlock"),
        ConnectionSchema(id="cn-3", fromRoomId="rm-weigh", toRoomId="rm-corr", connectionType="corridor"),
        ConnectionSchema(id="cn-4", fromRoomId="rm-comp", toRoomId="rm-corr", connectionType="corridor"),
        ConnectionSchema(id="cn-5", fromRoomId="rm-wash", toRoomId="rm-corr", connectionType="corridor"),
        ConnectionSchema(id="cn-6", fromRoomId="rm-chg", toRoomId="rm-pal", connectionType="airlock"),
        ConnectionSchema(id="cn-7", fromRoomId="rm-pal", toRoomId="rm-corr", connectionType="airlock"),
        ConnectionSchema(id="cn-8", fromRoomId="rm-pal", toRoomId="rm-fill", connectionType="airlock"),
        ConnectionSchema(id="cn-9", fromRoomId="rm-fill", toRoomId="rm-pack", connectionType="pass_through"),
        ConnectionSchema(id="cn-10", fromRoomId="rm-pack", toRoomId="rm-corr", connectionType="corridor"),
        ConnectionSchema(id="cn-11", fromRoomId="rm-qc", toRoomId="rm-corr", connectionType="corridor"),
    ]

    by_id = {r.id: r for r in rooms}
    flow_routes = [
        FlowRouteSchema(
            id="fl-mat-1",
            name="Primary Material Flow",
            type="material",
            roomIds=["rm-rms", "rm-mal", "rm-weigh", "rm-comp", "rm-fill", "rm-pack"],
            points=[
                _room_center(by_id["rm-rms"]),
                _room_center(by_id["rm-mal"]),
                Point2D(x=10.0, y=7.2),
                _room_center(by_id["rm-weigh"]),
                _room_center(by_id["rm-comp"]),
                Point2D(x=15.0, y=7.2),
                _room_center(by_id["rm-fill"]),
                _room_center(by_id["rm-pack"]),
            ],
        ),
        FlowRouteSchema(
            id="fl-per-1",
            name="Operator Gowning & Access Flow",
            type="personnel",
            roomIds=["rm-chg", "rm-pal", "rm-fill"],
            points=[
                _room_center(by_id["rm-chg"]),
                _room_center(by_id["rm-pal"]),
                _room_center(by_id["rm-fill"]),
            ],
        ),
    ]

    return CanonicalLayoutSchema(
        id=layout_id,
        name=f"{facility_name} — Alt A (Linear Spine)",
        alternativeLabel="A",
        alternativeGroup=group_id,
        isPreferred=True,
        rooms=rooms,
        equipment=equipment,
        doors=doors,
        connections=connections,
        flowRoutes=flow_routes,
        pressureRules=_default_pressure_rules(),
    )


def _build_central_core(group_id: str, facility_name: str) -> CanonicalLayoutSchema:
    layout_id = f"layout-{uuid.uuid4().hex[:8]}"
    rooms = [
        RoomSchema(
            id="rm-rms", name="Raw Material Storage", type="Raw Material Storage",
            x=0, y=0, length=8, width=7, height=3.6, isoClass="CNC", pressurePa=5, capacity=4,
            function="Raw material staging", connectedRoomIds=["rm-mal"],
        ),
        RoomSchema(
            id="rm-mal", name="MAL-01", type="MAL",
            x=8, y=0, length=5, width=7, height=3.2, isoClass="ISO 8", pressurePa=15, capacity=2,
            function="Material Airlock", connectedRoomIds=["rm-rms", "rm-corr"],
        ),
        RoomSchema(
            id="rm-gran", name="Granulation", type="Granulation",
            x=13, y=0, length=7, width=7, height=3.4, isoClass="ISO 8", pressurePa=15, capacity=3,
            function="Wet granulation", connectedRoomIds=["rm-corr", "rm-dry"],
        ),
        RoomSchema(
            id="rm-dry", name="Drying", type="Drying",
            x=20, y=0, length=7, width=7, height=3.4, isoClass="ISO 8", pressurePa=15, capacity=3,
            function="Fluid bed drying", connectedRoomIds=["rm-gran", "rm-corr"],
        ),
        RoomSchema(
            id="rm-corr", name="Clean Corridor", type="Clean Corridor",
            x=0, y=7, length=27, width=3, height=3.2, isoClass="ISO 7", pressurePa=25, capacity=8,
            function="Central loop corridor",
            connectedRoomIds=["rm-mal", "rm-gran", "rm-dry", "rm-pal", "rm-comp", "rm-fill", "rm-pack"],
        ),
        RoomSchema(
            id="rm-chg", name="Change Room", type="Change Room",
            x=0, y=10, length=5, width=7, height=3.2, isoClass="ISO 8", pressurePa=15, capacity=6,
            function="Primary gowning", connectedRoomIds=["rm-pal"],
        ),
        RoomSchema(
            id="rm-pal", name="PAL-01", type="PAL",
            x=5, y=10, length=4, width=7, height=3.2, isoClass="ISO 7", pressurePa=30, capacity=2,
            function="Personnel Airlock to Clean Core", connectedRoomIds=["rm-chg", "rm-corr", "rm-fill"],
        ),
        RoomSchema(
            id="rm-fill", name="Aseptic Filling Core", type="Aseptic Filling",
            x=9, y=10, length=8, width=7, height=3.6, isoClass="ISO 5", pressurePa=45, capacity=3,
            function="Central ISO 5 filling core", assignedAirlockId="rm-pal", connectedRoomIds=["rm-pal", "rm-comp", "rm-corr"],
        ),
        RoomSchema(
            id="rm-comp", name="Compression", type="Compression",
            x=17, y=10, length=5, width=7, height=3.3, isoClass="ISO 7", pressurePa=30, capacity=3,
            function="Tablet compression", assignedAirlockId="rm-mal", connectedRoomIds=["rm-fill", "rm-pack", "rm-corr"],
        ),
        RoomSchema(
            id="rm-pack", name="Packaging", type="Packaging",
            x=22, y=10, length=5, width=7, height=3.2, isoClass="ISO 8", pressurePa=15, capacity=4,
            function="Final packaging", connectedRoomIds=["rm-comp", "rm-corr"],
        ),
        RoomSchema(
            id="rm-util", name="Utility Room", type="Utility Room",
            x=27, y=0, length=5, width=17, height=4.0, isoClass="CNC", pressurePa=0, capacity=2,
            function="HVAC & compressed air", connectedRoomIds=[],
        ),
    ]

    equipment = [
        EquipmentSchema(
            id="eq-gran-1", name="High-Shear Granulator GR-101", category="granulator", roomId="rm-gran",
            x=14.5, y=1.5, length=2.4, width=2.0, height=2.2, rotation=0,
            maintenanceClearance=0.9, operatorClearance=1.1,
        ),
        EquipmentSchema(
            id="eq-dry-1", name="Fluid Bed Dryer DR-102", category="dryer", roomId="rm-dry",
            x=21.5, y=1.5, length=2.6, width=2.2, height=2.8, rotation=0,
            maintenanceClearance=1.0, operatorClearance=1.1,
        ),
        EquipmentSchema(
            id="eq-fill-2", name="Core Isolator Filler AF-201", category="filling_machine", roomId="rm-fill",
            x=10.5, y=11.5, length=4.2, width=2.2, height=2.3, rotation=0,
            maintenanceClearance=1.0, operatorClearance=1.2,
        ),
        EquipmentSchema(
            id="eq-press-1", name="Rotary Tablet Press TP-301", category="tablet_press", roomId="rm-comp",
            x=18.0, y=12.0, length=2.0, width=2.0, height=2.2, rotation=0,
            maintenanceClearance=0.8, operatorClearance=1.0,
        ),
        EquipmentSchema(
            id="eq-hvac-2", name="Central Core AHU-02", category="hvac_unit", roomId="rm-util",
            x=28.0, y=4.0, length=3.0, width=5.0, height=2.8, rotation=0,
            maintenanceClearance=1.2, operatorClearance=1.0,
        ),
    ]

    doors = [
        DoorSchema(id="dr-b1", roomId="rm-rms", connectedRoomId="rm-mal", wall="east", position=0.5, width=1.4, swingDirection="inward_right", doorType="interlock"),
        DoorSchema(id="dr-b2", roomId="rm-mal", connectedRoomId="rm-corr", wall="south", position=0.5, width=1.4, swingDirection="outward_left", doorType="interlock"),
        DoorSchema(id="dr-b3", roomId="rm-gran", connectedRoomId="rm-corr", wall="south", position=0.5, width=1.2, swingDirection="inward_left", doorType="standard"),
        DoorSchema(id="dr-b4", roomId="rm-dry", connectedRoomId="rm-corr", wall="south", position=0.5, width=1.2, swingDirection="inward_right", doorType="standard"),
        DoorSchema(id="dr-b5", roomId="rm-chg", connectedRoomId="rm-pal", wall="east", position=0.5, width=1.0, swingDirection="inward_right", doorType="interlock"),
        DoorSchema(id="dr-b6", roomId="rm-pal", connectedRoomId="rm-fill", wall="east", position=0.5, width=1.0, swingDirection="inward_right", doorType="interlock"),
        DoorSchema(id="dr-b7", roomId="rm-fill", connectedRoomId="rm-corr", wall="north", position=0.5, width=1.2, swingDirection="outward_right", doorType="interlock"),
        DoorSchema(id="dr-b8", roomId="rm-comp", connectedRoomId="rm-corr", wall="north", position=0.5, width=1.2, swingDirection="inward_left", doorType="standard"),
        DoorSchema(id="dr-b9", roomId="rm-pack", connectedRoomId="rm-corr", wall="north", position=0.5, width=1.2, swingDirection="inward_right", doorType="standard"),
    ]

    connections = [
        ConnectionSchema(id="cn-b1", fromRoomId="rm-rms", toRoomId="rm-mal", connectionType="airlock"),
        ConnectionSchema(id="cn-b2", fromRoomId="rm-mal", toRoomId="rm-corr", connectionType="airlock"),
        ConnectionSchema(id="cn-b3", fromRoomId="rm-gran", toRoomId="rm-corr", connectionType="corridor"),
        ConnectionSchema(id="cn-b4", fromRoomId="rm-dry", toRoomId="rm-corr", connectionType="corridor"),
        ConnectionSchema(id="cn-b5", fromRoomId="rm-chg", toRoomId="rm-pal", connectionType="airlock"),
        ConnectionSchema(id="cn-b6", fromRoomId="rm-pal", toRoomId="rm-fill", connectionType="airlock"),
        ConnectionSchema(id="cn-b7", fromRoomId="rm-fill", toRoomId="rm-corr", connectionType="corridor"),
        ConnectionSchema(id="cn-b8", fromRoomId="rm-comp", toRoomId="rm-corr", connectionType="corridor"),
        ConnectionSchema(id="cn-b9", fromRoomId="rm-pack", toRoomId="rm-corr", connectionType="corridor"),
    ]

    by_id = {r.id: r for r in rooms}
    flow_routes = [
        FlowRouteSchema(
            id="fl-mat-b1",
            name="Material Process Loop",
            type="material",
            roomIds=["rm-rms", "rm-mal", "rm-gran", "rm-dry", "rm-comp", "rm-pack"],
            points=[
                _room_center(by_id["rm-rms"]),
                _room_center(by_id["rm-mal"]),
                Point2D(x=10.5, y=8.5),
                _room_center(by_id["rm-gran"]),
                _room_center(by_id["rm-dry"]),
                Point2D(x=23.5, y=8.5),
                _room_center(by_id["rm-comp"]),
                _room_center(by_id["rm-pack"]),
            ],
        ),
        FlowRouteSchema(
            id="fl-per-b1",
            name="Personnel Core Entry",
            type="personnel",
            roomIds=["rm-chg", "rm-pal", "rm-fill"],
            points=[
                _room_center(by_id["rm-chg"]),
                _room_center(by_id["rm-pal"]),
                _room_center(by_id["rm-fill"]),
            ],
        ),
    ]

    return CanonicalLayoutSchema(
        id=layout_id,
        name=f"{facility_name} — Alt B (Central Clean Core)",
        alternativeLabel="B",
        alternativeGroup=group_id,
        isPreferred=False,
        rooms=rooms,
        equipment=equipment,
        doors=doors,
        connections=connections,
        flowRoutes=flow_routes,
        pressureRules=_default_pressure_rules(),
    )


def _build_dual_corridor(group_id: str, facility_name: str) -> CanonicalLayoutSchema:
    layout_id = f"layout-{uuid.uuid4().hex[:8]}"
    rooms = [
        RoomSchema(
            id="rm-mat-corr", name="Material Corridor", type="Clean Corridor",
            x=0, y=0, length=28, width=3, height=3.2, isoClass="ISO 8", pressurePa=15, capacity=6,
            function="Dedicated material transfer corridor",
            connectedRoomIds=["rm-mal", "rm-mix", "rm-coat", "rm-pack"],
        ),
        RoomSchema(
            id="rm-rms", name="Raw Material Storage", type="Raw Material Storage",
            x=0, y=3, length=6, width=7, height=3.6, isoClass="CNC", pressurePa=5, capacity=4,
            function="Raw material warehouse", connectedRoomIds=["rm-mal"],
        ),
        RoomSchema(
            id="rm-mal", name="MAL-01", type="MAL",
            x=6, y=3, length=4, width=7, height=3.2, isoClass="ISO 8", pressurePa=15, capacity=2,
            function="Material Airlock", connectedRoomIds=["rm-rms", "rm-mat-corr"],
        ),
        RoomSchema(
            id="rm-mix", name="Mixing Suite", type="Mixing",
            x=10, y=3, length=6, width=7, height=3.4, isoClass="ISO 7", pressurePa=30, capacity=3,
            function="Powder & liquid mixing", assignedAirlockId="rm-mal", connectedRoomIds=["rm-mat-corr", "rm-per-corr"],
        ),
        RoomSchema(
            id="rm-coat", name="Coating Suite", type="Coating",
            x=16, y=3, length=6, width=7, height=3.4, isoClass="ISO 7", pressurePa=30, capacity=3,
            function="Film coating", assignedAirlockId="rm-pal", connectedRoomIds=["rm-mat-corr", "rm-per-corr"],
        ),
        RoomSchema(
            id="rm-pack", name="Packaging", type="Packaging",
            x=22, y=3, length=6, width=7, height=3.2, isoClass="ISO 8", pressurePa=15, capacity=4,
            function="Primary & secondary packaging", connectedRoomIds=["rm-mat-corr", "rm-per-corr"],
        ),
        RoomSchema(
            id="rm-per-corr", name="Personnel Corridor", type="Clean Corridor",
            x=6, y=10, length=22, width=3, height=3.2, isoClass="ISO 7", pressurePa=25, capacity=8,
            function="Dedicated personnel corridor",
            connectedRoomIds=["rm-pal", "rm-mix", "rm-coat", "rm-pack", "rm-qc"],
        ),
        RoomSchema(
            id="rm-chg", name="Change Room", type="Change Room",
            x=0, y=10, length=3, width=6, height=3.2, isoClass="ISO 8", pressurePa=15, capacity=5,
            function="Personnel gowning", connectedRoomIds=["rm-pal"],
        ),
        RoomSchema(
            id="rm-pal", name="PAL-01", type="PAL",
            x=3, y=10, length=3, width=6, height=3.2, isoClass="ISO 7", pressurePa=25, capacity=2,
            function="Personnel Airlock", connectedRoomIds=["rm-chg", "rm-per-corr"],
        ),
        RoomSchema(
            id="rm-qc", name="Quality Control", type="Quality Control",
            x=18, y=13, length=10, width=4, height=3.2, isoClass="ISO 8", pressurePa=15, capacity=4,
            function="QA/QC laboratory", connectedRoomIds=["rm-per-corr"],
        ),
        RoomSchema(
            id="rm-util", name="Utility Room", type="Utility Room",
            x=28, y=0, length=5, width=17, height=4.0, isoClass="CNC", pressurePa=0, capacity=2,
            function="HVAC, purified water & vacuum", connectedRoomIds=[],
        ),
    ]

    equipment = [
        EquipmentSchema(
            id="eq-mix-c1", name="Ribbon Blender MX-101", category="mixing_vessel", roomId="rm-mix",
            x=11.5, y=4.5, length=2.4, width=2.0, height=2.2, rotation=0,
            maintenanceClearance=0.9, operatorClearance=1.1,
        ),
        EquipmentSchema(
            id="eq-coat-c1", name="Perforated Coater CT-201", category="coating_machine", roomId="rm-coat",
            x=17.5, y=4.5, length=2.6, width=2.2, height=2.4, rotation=0,
            maintenanceClearance=0.9, operatorClearance=1.1,
        ),
        EquipmentSchema(
            id="eq-pack-c1", name="Cartoner PK-301", category="packaging_machine", roomId="rm-pack",
            x=23.2, y=4.8, length=3.4, width=1.8, height=2.0, rotation=0,
            maintenanceClearance=0.8, operatorClearance=1.0,
        ),
        EquipmentSchema(
            id="eq-hvac-c1", name="Dual-Zone AHU-03", category="hvac_unit", roomId="rm-util",
            x=29.0, y=4.0, length=3.0, width=5.0, height=2.8, rotation=0,
            maintenanceClearance=1.2, operatorClearance=1.0,
        ),
    ]

    doors = [
        DoorSchema(id="dr-c1", roomId="rm-rms", connectedRoomId="rm-mal", wall="east", position=0.5, width=1.4, swingDirection="inward_right", doorType="interlock"),
        DoorSchema(id="dr-c2", roomId="rm-mal", connectedRoomId="rm-mat-corr", wall="north", position=0.5, width=1.4, swingDirection="outward_left", doorType="interlock"),
        DoorSchema(id="dr-c3", roomId="rm-mix", connectedRoomId="rm-mat-corr", wall="north", position=0.5, width=1.2, swingDirection="inward_left", doorType="standard"),
        DoorSchema(id="dr-c4", roomId="rm-coat", connectedRoomId="rm-mat-corr", wall="north", position=0.5, width=1.2, swingDirection="inward_left", doorType="standard"),
        DoorSchema(id="dr-c5", roomId="rm-pack", connectedRoomId="rm-mat-corr", wall="north", position=0.5, width=1.2, swingDirection="inward_left", doorType="standard"),
        DoorSchema(id="dr-c6", roomId="rm-chg", connectedRoomId="rm-pal", wall="east", position=0.5, width=1.0, swingDirection="inward_right", doorType="interlock"),
        DoorSchema(id="dr-c7", roomId="rm-pal", connectedRoomId="rm-per-corr", wall="east", position=0.5, width=1.0, swingDirection="outward_right", doorType="interlock"),
        DoorSchema(id="dr-c8", roomId="rm-mix", connectedRoomId="rm-per-corr", wall="south", position=0.5, width=1.0, swingDirection="inward_right", doorType="standard"),
        DoorSchema(id="dr-c9", roomId="rm-coat", connectedRoomId="rm-per-corr", wall="south", position=0.5, width=1.0, swingDirection="inward_right", doorType="standard"),
        DoorSchema(id="dr-c10", roomId="rm-qc", connectedRoomId="rm-per-corr", wall="north", position=0.5, width=1.0, swingDirection="inward_left", doorType="standard"),
    ]

    connections = [
        ConnectionSchema(id="cn-c1", fromRoomId="rm-rms", toRoomId="rm-mal", connectionType="airlock"),
        ConnectionSchema(id="cn-c2", fromRoomId="rm-mal", toRoomId="rm-mat-corr", connectionType="airlock"),
        ConnectionSchema(id="cn-c3", fromRoomId="rm-mix", toRoomId="rm-mat-corr", connectionType="corridor"),
        ConnectionSchema(id="cn-c4", fromRoomId="rm-coat", toRoomId="rm-mat-corr", connectionType="corridor"),
        ConnectionSchema(id="cn-c5", fromRoomId="rm-pack", toRoomId="rm-mat-corr", connectionType="corridor"),
        ConnectionSchema(id="cn-c6", fromRoomId="rm-chg", toRoomId="rm-pal", connectionType="airlock"),
        ConnectionSchema(id="cn-c7", fromRoomId="rm-pal", toRoomId="rm-per-corr", connectionType="airlock"),
        ConnectionSchema(id="cn-c8", fromRoomId="rm-mix", toRoomId="rm-per-corr", connectionType="corridor"),
        ConnectionSchema(id="cn-c9", fromRoomId="rm-coat", toRoomId="rm-per-corr", connectionType="corridor"),
        ConnectionSchema(id="cn-c10", fromRoomId="rm-qc", toRoomId="rm-per-corr", connectionType="corridor"),
    ]

    by_id = {r.id: r for r in rooms}
    flow_routes = [
        FlowRouteSchema(
            id="fl-mat-c1",
            name="North Material Corridor Flow",
            type="material",
            roomIds=["rm-rms", "rm-mal", "rm-mat-corr", "rm-mix", "rm-coat", "rm-pack"],
            points=[
                _room_center(by_id["rm-rms"]),
                _room_center(by_id["rm-mal"]),
                Point2D(x=8.0, y=1.5),
                Point2D(x=13.0, y=1.5),
                Point2D(x=19.0, y=1.5),
                Point2D(x=25.0, y=1.5),
                _room_center(by_id["rm-pack"]),
            ],
        ),
        FlowRouteSchema(
            id="fl-per-c1",
            name="South Personnel Corridor Flow",
            type="personnel",
            roomIds=["rm-chg", "rm-pal", "rm-per-corr", "rm-mix", "rm-coat", "rm-qc"],
            points=[
                _room_center(by_id["rm-chg"]),
                _room_center(by_id["rm-pal"]),
                Point2D(x=13.0, y=11.5),
                Point2D(x=19.0, y=11.5),
                _room_center(by_id["rm-qc"]),
            ],
        ),
    ]

    return CanonicalLayoutSchema(
        id=layout_id,
        name=f"{facility_name} — Alt C (Dual-Corridor Segregated)",
        alternativeLabel="C",
        alternativeGroup=group_id,
        isPreferred=False,
        rooms=rooms,
        equipment=equipment,
        doors=doors,
        connections=connections,
        flowRoutes=flow_routes,
        pressureRules=_default_pressure_rules(),
    )


def generate_layout_alternatives(facility_name: str, count: int = 3) -> list[CanonicalLayoutSchema]:
    group_id = f"grp-{uuid.uuid4().hex[:8]}"
    builders = [_build_linear_spine, _build_central_core, _build_dual_corridor]
    return [builder(group_id, facility_name) for builder in builders[:count]]
