"""
Requirement Registry for ORBIT Follow-up Decision Engine.

Provides an extensible, structured registry of engineering requirements,
valid options, dependency trees, and domain-specific rules.
"""
from typing import Dict, List, Any, Optional
from enum import Enum
from pydantic import BaseModel, Field


class RequirementDataType(str, Enum):
    SINGLE_CHOICE = "single_choice"
    MULTI_CHOICE = "multi_choice"
    NUMERIC = "numeric"
    BOOLEAN = "boolean"
    FREE_TEXT = "free_text"


class RequirementOption(BaseModel):
    id: str
    label: str
    description: Optional[str] = None
    architectural_impact: Optional[str] = None
    is_recommended: bool = False
    inferred_values: Dict[str, Any] = Field(default_factory=dict)


class RequirementDefinition(BaseModel):
    id: str
    label: str
    description: str
    data_type: RequirementDataType
    domain: str = "general"
    is_required: bool = True
    priority: int = 10  # Lower number = higher priority
    options: List[RequirementOption] = Field(default_factory=list)
    dependencies: List[str] = Field(default_factory=list)  # Requirement IDs required before asking this
    validation_regex: Optional[str] = None
    default_value: Any = None
    clarification_prompt: str


class RequirementRegistry:
    """
    Extensible in-memory registry of architectural requirements and options.
    Enables zero-LLM lookup and deterministic validation.
    """

    def __init__(self):
        self._registry: Dict[str, RequirementDefinition] = {}
        self._load_builtins()

    def register(self, req: RequirementDefinition):
        self._registry[req.id] = req

    def get(self, req_id: str) -> Optional[RequirementDefinition]:
        return self._registry.get(req_id)

    def list_all(self) -> List[RequirementDefinition]:
        return list(self._registry.values())

    def get_by_domain(self, domain: str) -> List[RequirementDefinition]:
        return [r for r in self._registry.values() if r.domain in (domain, "general")]

    def _load_builtins(self):
        # 1. Geospatial & Location-Based Services (LBS)
        self.register(RequirementDefinition(
            id="geospatial_proximity_pattern",
            label="Geofencing & Proximity Detection",
            description="How should nearby restaurants and friend proximity notifications be triggered?",
            data_type=RequirementDataType.SINGLE_CHOICE,
            domain="geospatial",
            is_required=True,
            priority=1,
            clarification_prompt="How should friend proximity alerts and nearby restaurant discoveries be detected?",
            options=[
                RequirementOption(
                    id="passive_geofencing",
                    label="Passive OS Geofencing (Low battery, 50-100m radius)",
                    description="Client triggers wakeups on region boundary crossing. Minimal background server QPS.",
                    architectural_impact="Redis GEO index + PostgreSQL PostGIS; low background streaming load.",
                    is_recommended=True,
                    inferred_values={"qps": 350, "peak_factor": 1.5, "read_ratio": 0.85, "p95_sla_ms": 100}
                ),
                RequirementOption(
                    id="realtime_gps_stream",
                    label="Continuous Real-time GPS Streaming (High precision <10m)",
                    description="Devices constantly broadcast live coordinates via WebSockets or MQTT.",
                    architectural_impact="Requires distributed stream ingestion (Kafka / Redis Streams) + worker fleet.",
                    inferred_values={"qps": 2500, "peak_factor": 2.5, "read_ratio": 0.50, "p95_sla_ms": 50}
                ),
                RequirementOption(
                    id="on_demand_poll",
                    label="On-Demand Search (Poll when app opens map)",
                    description="No background location tracking. Server queried only during active user navigation.",
                    architectural_impact="Stateless spatial queries directly against read replica cache.",
                    inferred_values={"qps": 500, "peak_factor": 2.0, "read_ratio": 0.90, "p95_sla_ms": 100}
                )
            ]
        ))

        self.register(RequirementDefinition(
            id="geospatial_search_radius",
            label="Proximity Discovery Radius",
            description="Typical geographic search envelope for nearby queries.",
            data_type=RequirementDataType.SINGLE_CHOICE,
            domain="geospatial",
            is_required=False,
            priority=5,
            clarification_prompt="What is the expected spatial radius for nearby restaurant searches?",
            dependencies=["geospatial_proximity_pattern"],
            options=[
                RequirementOption(
                    id="urban_hyperlocal",
                    label="Hyperlocal Urban (< 2 km)",
                    description="Dense spatial clusters with high POI count.",
                    inferred_values={"p95_sla_ms": 80}
                ),
                RequirementOption(
                    id="metro_suburban",
                    label="Metropolitan (5 - 15 km)",
                    description="Standard suburban and metro boundary queries.",
                    is_recommended=True,
                    inferred_values={"p95_sla_ms": 120}
                )
            ]
        ))

        # 2. General Workload Scale (Product-oriented options for normal users)
        self.register(RequirementDefinition(
            id="traffic_scale_profile",
            label="User Activity & Scale",
            description="Anticipated daily usage level at initial launch.",
            data_type=RequirementDataType.SINGLE_CHOICE,
            domain="general",
            is_required=True,
            priority=2,
            clarification_prompt="What scale of user activity do you expect at initial launch?",
            options=[
                RequirementOption(
                    id="standard_startup",
                    label="Active Community (~10,000 to 50,000 daily active users)",
                    description="Standard early traction: steady browsing with moderate review posts.",
                    architectural_impact="Single primary database with Redis read caching (~500 requests/sec peak).",
                    is_recommended=True,
                    inferred_values={"qps": 500, "budget_usd": 250, "min_throughput": 450}
                ),
                RequirementOption(
                    id="high_growth",
                    label="High-Growth / Viral Launch (100,000+ daily active users)",
                    description="Heavy concurrent usage, continuous map searches and review uploads.",
                    architectural_impact="Requires horizontal read replicas and asynchronous queue ingestion (~2,000 requests/sec).",
                    inferred_values={"qps": 2000, "budget_usd": 650, "min_throughput": 1800}
                ),
                RequirementOption(
                    id="early_mvp",
                    label="Private Beta / MVP (< 2,000 users)",
                    description="Lean initial release to validate user interest and app navigation.",
                    architectural_impact="Low-cost direct database hosting (~100 requests/sec peak).",
                    inferred_values={"qps": 100, "budget_usd": 100, "min_throughput": 90}
                )
            ]
        ))

        # 3. User Interaction Behavior (Framed around app features, not DB jargon)
        self.register(RequirementDefinition(
            id="read_write_ratio",
            label="User Behavior Pattern",
            description="How users will interact with the application.",
            data_type=RequirementDataType.SINGLE_CHOICE,
            domain="general",
            is_required=False,
            priority=8,
            clarification_prompt="How do you expect most users to interact with the app?",
            options=[
                RequirementOption(
                    id="read_heavy",
                    label="Mostly Browsing & Searching (Finding places, reading reviews, viewing maps)",
                    description="Users spend most of their time exploring content with occasional reviews/posts (~90% reads).",
                    architectural_impact="Enables high-performance caching (Redis/CDN) to shield the primary database.",
                    is_recommended=True,
                    inferred_values={"read_ratio": 0.90, "write_ratio": 0.10}
                ),
                RequirementOption(
                    id="balanced_access",
                    label="Frequent Content Creation & Live Check-ins (Continuous posting, updates, or chats)",
                    description="High write activity where users constantly post photos, reviews, check-ins, or status updates (~50% writes).",
                    architectural_impact="Requires asynchronous message queues or write-optimized log storage.",
                    inferred_values={"read_ratio": 0.50, "write_ratio": 0.50}
                )
            ]
        ))

        # 4. Latency SLA Target
        self.register(RequirementDefinition(
            id="latency_sla_target",
            label="p95 Response Latency Target",
            description="Upper tail latency target under peak load.",
            data_type=RequirementDataType.SINGLE_CHOICE,
            domain="general",
            is_required=False,
            priority=4,
            clarification_prompt="What is the strict p95 latency deadline for interactive user queries?",
            options=[
                RequirementOption(
                    id="strict_interactive",
                    label="Strict Interactive (< 50 ms p95)",
                    description="Ultra-responsive UI, instant map panning and autocomplete.",
                    architectural_impact="Requires in-memory caching for virtually all hot paths.",
                    inferred_values={"p95_sla_ms": 50}
                ),
                RequirementOption(
                    id="standard_web",
                    label="Standard Web / Mobile (< 100 ms p95)",
                    description="Industry standard for mobile apps and web services.",
                    is_recommended=True,
                    inferred_values={"p95_sla_ms": 100}
                ),
                RequirementOption(
                    id="relaxed_sla",
                    label="Relaxed Batch / Discovery (< 250 ms p95)",
                    description="Acceptable for complex multi-table joins or un-cached cold queries.",
                    inferred_values={"p95_sla_ms": 250}
                )
            ]
        ))

        # 5. Media & Content Storage (Photo/Video Uploads)
        self.register(RequirementDefinition(
            id="media_processing",
            label="Media Uploads & Processing",
            description="Handling of user-generated photos and media attachments.",
            data_type=RequirementDataType.SINGLE_CHOICE,
            domain="media",
            is_required=True,
            priority=2,
            clarification_prompt="Are media uploads strictly photos, or also video clips?",
            options=[
                RequirementOption(
                    id="photos_with_thumbnails",
                    label="Photos with automatic thumbnails & compression",
                    description="Pre-signed S3/Blob uploads with async worker resizing.",
                    is_recommended=True,
                    inferred_values={"app_type": "media_sharing"}
                ),
                RequirementOption(
                    id="photos_and_videos",
                    label="Photos & short video clips (< 60s)",
                    description="Requires video transcoding pipeline and chunked streaming.",
                    inferred_values={"app_type": "video_stream"}
                ),
                RequirementOption(
                    id="text_only_no_media",
                    label="No media attachments (Text and structured ratings only)",
                    description="Zero blob storage overhead; purely relational data.",
                    inferred_values={"app_type": "text_reviews"}
                )
            ]
        ))

        # 6. Data Consistency Model
        self.register(RequirementDefinition(
            id="data_consistency_model",
            label="Data Consistency vs Availability",
            description="Transactional strictness for state updates.",
            data_type=RequirementDataType.SINGLE_CHOICE,
            domain="ecommerce",
            is_required=True,
            priority=3,
            clarification_prompt="How critical is strict transactional zero-overbooking vs high-availability browsing?",
            options=[
                RequirementOption(
                    id="strict_acid",
                    label="Strict ACID Consistency (PostgreSQL / 2PC)",
                    description="Zero double-booking guarantee, immediate linearizable consistency.",
                    is_recommended=True,
                    inferred_values={"read_ratio": 0.70, "write_ratio": 0.30}
                ),
                RequirementOption(
                    id="eventual_consistency",
                    label="Eventual Consistency with Optimistic Locking",
                    description="High availability write absorption with background reconciliation.",
                    inferred_values={"read_ratio": 0.85, "write_ratio": 0.15}
                )
            ]
        ))
