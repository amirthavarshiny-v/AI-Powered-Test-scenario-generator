

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator


class DocumentExtractionResponse(BaseModel):
    filename: str
    character_count: int = Field(ge=1)
    extracted_text: str
    status: str = "success"


class HealthResponse(BaseModel):
    status: str
    service: str


class TestStep(BaseModel):
    step_number: int = Field(ge=1)
    action: str = Field(min_length=1)
    expected_result: str = Field(min_length=1)


class TestScenario(BaseModel):
    scenario_id: str = Field(
        description="Format: TS-MODULE-001"
    )
    scenario_title: str
    scenario_description: str
    requirement_id: str
    related_user_story_or_ac: str
    scenario_type: Literal[
        "Positive",
        "Negative",
        "Boundary",
        "Security",
        "Usability",
        "Integration",
        "Recovery",
    ]
    priority: Literal["Critical", "High", "Medium", "Low"]
    preconditions: list[str]
    test_data: list[str]
    test_steps: list[TestStep] = Field(default_factory=list)
    expected_outcome: str
    dependencies_assumptions: list[str]
    automation_candidate: Literal[
        "Yes", "No", "To be assessed"
    ]
    notes_open_questions: list[str]

    @field_validator("scenario_id")
    @classmethod
    def validate_scenario_id(cls, value: str) -> str:
        if not re.fullmatch(r"TS-[A-Z0-9]+-\d{3}", value):
            raise ValueError(
                "Scenario ID must follow TS-MODULE-001 format."
            )
        return value

    @field_validator(
        "scenario_title",
        "scenario_description",
        "requirement_id",
        "related_user_story_or_ac",
        "expected_outcome",
    )
    @classmethod
    def validate_required_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("This field cannot be empty.")
        return value.strip()


class ScenarioGenerationResponse(BaseModel):
    project_product: str
    module_feature: str
    requirement_id_version: str
    scenarios: list[TestScenario]
    open_questions: list[str]
    status: str = "success"

    @field_validator("scenarios")
    @classmethod
    def validate_scenario_list(
        cls, scenarios: list[TestScenario]
    ) -> list[TestScenario]:
        if not scenarios:
            raise ValueError(
                "At least one test scenario must be generated."
            )

        scenario_ids = [
            scenario.scenario_id for scenario in scenarios
        ]

        if len(scenario_ids) != len(set(scenario_ids)):
            raise ValueError(
                "Duplicate scenario IDs were generated."
            )

        return scenarios
