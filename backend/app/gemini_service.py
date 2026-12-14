

import os
import time

from dotenv import load_dotenv
from google import genai
from google.genai import types

from app.schemas import ScenarioGenerationResponse

load_dotenv()

API_KEY = os.getenv("GEMINI_API_KEY")

if not API_KEY:
    raise ValueError(
        "GEMINI_API_KEY not found. Check your backend .env file."
    )

client = genai.Client(api_key=API_KEY)

# Primary model followed by fallback models
MODEL_NAMES = [
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
]


def is_retryable_error(error):
    """Identify temporary Gemini service and capacity errors."""
    error_text = str(error).lower()

    error_code = (
        getattr(error, "code", None)
        or getattr(error, "status_code", None)
    )

    if error_code in (429, 500, 502, 503, 504):
        return True

    return any(code in error_text for code in [
        "429",
        "500",
        "502",
        "503",
        "504",
        "unavailable",
        "high demand",
        "resource_exhausted",
        "internal server error",
    ])


def generate_with_fallback(prompt):
    last_error = None

    for model_name in MODEL_NAMES:
        print(f"Trying Gemini model: {model_name}")

        for attempt in range(3):
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        temperature=0.2,
                        response_mime_type="application/json",
                        response_schema=ScenarioGenerationResponse,
                    ),
                )

                if not response.text:
                    raise ValueError(
                        f"{model_name} returned an empty response."
                    )

                print(f"Generation successful using {model_name}")
                return response.text

            except Exception as error:
                last_error = error

                # Authentication and permission errors cannot be fixed
                # by switching models.
                error_text = str(error).lower()

                if any(code in error_text for code in [
                    "401",
                    "403",
                    "api_key_invalid",
                    "permission_denied",
                ]):
                    raise

                if not is_retryable_error(error):
                    print(f"{model_name} failed: {error}")
                    break

                if attempt < 2:
                    wait_time = 2 ** (attempt + 1)

                    print(
                        f"{model_name} temporarily unavailable. "
                        f"Retrying in {wait_time} seconds..."
                    )

                    time.sleep(wait_time)

        print(f"Switching from {model_name} to the next model...")

    raise RuntimeError(
        "All Gemini models failed. Last error: "
        f"{last_error}"
    ) from last_error


def generate_test_scenarios(requirements_text: str):

    prompt = f"""
You are an experienced software QA test scenario designer.

Your task is to analyse the supplied software requirements and
generate high-level test scenarios using Template A:
Test Scenario Design.

STRICT RULES:

1. Generate high-level test scenarios AND concise, executable test steps for each scenario.
2. For each scenario, provide test_steps as an ordered list. Every step must contain step_number, action, and expected_result.
3. Each action must describe one clear tester action. Each expected_result must be observable and verifiable.
4. Use only requirements and acceptance criteria explicitly supported by the supplied document. Where a practical action is necessary but its exact business rule is unspecified, state the assumption or unresolved detail in notes_open_questions; do not invent a numeric limit, policy, or system behavior.
5. Preserve requirement IDs and acceptance criteria IDs exactly.
6. Do not invent requirement IDs, user stories or business rules. If a scenario cannot be linked to a specific requirement, use "Not specified".
7. Cover relevant Positive, Negative, Boundary, Security, Usability, Integration and Recovery scenarios where supported.
8. Do not force every scenario type if the document does not support it.
9. Assign priorities based on documented business and security impact.
10. Do not invent password limits, timeout values, error messages or other unspecified behaviour.
11. Record missing information and ambiguity in open_questions or notes_open_questions.
12. Keep dependencies_assumptions separate from confirmed requirements.
13. Use scenario IDs in the format TS-MODULE-001, TS-MODULE-002, and so on. Use a short module name.
14. Avoid duplicate scenarios.
15. The output must conform to the requested JSON schema.

DOCUMENT TO ANALYSE:

<requirements_document>
{requirements_text}
</requirements_document>
"""

    response_text = generate_with_fallback(prompt)

    try:
        return ScenarioGenerationResponse.model_validate_json(
            response_text
        )
    except Exception as error:
        raise ValueError(
            f"Gemini returned invalid scenario JSON: {error}"
        ) from error
