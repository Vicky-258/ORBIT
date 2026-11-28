"""
Clarification Tool Model and Schema for ORBIT Architecture Agent.

Allows the AI model to explicitly invoke a structured clarification question
ONLY when high-stakes conceptual or technical ambiguity genuinely cannot be inferred
from engineering defaults and conventions.
"""
from typing import List, Optional
from pydantic import BaseModel, Field


class InferredTechnicalParameters(BaseModel):
    qps: Optional[float] = Field(default=500.0, description="Inferred throughput in RPS")
    p95_sla_ms: Optional[float] = Field(default=100.0, description="Inferred p95 latency threshold in ms")
    read_ratio: Optional[float] = Field(default=0.85, description="Inferred read ratio (0.0 to 1.0)")
    write_ratio: Optional[float] = Field(default=0.15, description="Inferred write ratio (0.0 to 1.0)")
    budget_usd: Optional[float] = Field(default=250.0, description="Inferred monthly cloud budget cap")


class ClarificationOption(BaseModel):
    id: Optional[str] = Field(default=None, description="Snake_case identifier for this option e.g. 'passive_geofencing'")
    label: str = Field(description="High-level product option title in user-friendly language")
    description: str = Field(description="1-sentence explanation of what this option means for the user")
    architectural_impact: Optional[str] = Field(
        default=None,
        description="Brief infrastructure consequence e.g. 'Redis GEO cache + PostGIS; low background load'"
    )
    is_recommended: bool = Field(
        default=False,
        description="Whether this is the recommended engineering path for initial launch"
    )
    inferred_values: InferredTechnicalParameters = Field(
        default_factory=InferredTechnicalParameters,
        description="Parameters this option assigns if chosen"
    )

    def __init__(self, **data):
        super().__init__(**data)
        if not self.id and self.label:
            import re
            cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", self.label.strip().lower()).strip("_")
            self.id = cleaned or "option"


class AskClarificationCall(BaseModel):
    """
    TOOL: ask_clarification
    Invoke this tool ONLY when there is a critical, high-stakes architectural fork that
    GENUINELY CANNOT be inferred from standard software engineering conventions.

    STRICT GUIDELINES ON WHEN TO USE:
    - DO NOT USE for standard parameters: default throughput (500 RPS), standard SLAs (<100ms),
      or standard read/write ratios (85% read / 15% write). INFER THOSE AUTOMATICALLY!
    - DO NOT USE to ask database or technical jargon like 'Is your app read-heavy or write-heavy?'.
    - DO NOT USE if the user already gave sufficient conceptual clarity.
    - ONLY USE when two completely divergent infrastructure models are equally possible and an assumption
      would risk building the entirely wrong system (e.g., continuous sub-second GPS streaming vs periodic geofences).
    """
    question: str = Field(
        description="High-level, product-oriented question framed around real user activities or core business models"
    )
    why_uninferable: str = Field(
        description="A short, clear paragraph explaining to the user WHY this cannot be safely inferred and the architectural stakes involved"
    )
    options: List[ClarificationOption] = Field(
        min_length=2,
        max_length=3,
        description="2 to 3 mutually exclusive, actionable product choices"
    )
    allow_free_text: bool = Field(
        default=True,
        description="Always true to allow user custom text"
    )
