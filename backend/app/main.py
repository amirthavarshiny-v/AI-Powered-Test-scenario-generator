
import csv
from io import StringIO
from io import BytesIO
from pathlib import Path
from datetime import datetime, timezone
from bson import ObjectId
from xml.sax.saxutils import escape

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    KeepTogether,
)
from starlette.concurrency import run_in_threadpool

from app.document_processor import extract_text
from app.gemini_service import generate_test_scenarios
from app.database import projects_collection
from app.schemas import (
    DocumentExtractionResponse,
    HealthResponse,
    ScenarioGenerationResponse,
)
from app.jira_integration import router as jira_router

MAX_FILE_SIZE = 10 * 1024 * 1024
ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt"}

app = FastAPI(
    title="AI Test Scenario Generator API",
    description="Generate and export Template A test scenarios.",
    version="0.4.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["*"],
)

app.include_router(jira_router)


# --------------------------------------------------
# EXCEL FORMATTING HELPERS
# --------------------------------------------------

def format_worksheet(ws, widths):
    header_fill = PatternFill(
        fill_type="solid",
        fgColor="263A32",
    )

    header_font = Font(
        bold=True,
        color="FFFFFF",
        size=11,
    )

    thin_border = Border(
        bottom=Side(style="thin", color="D9E2DC")
    )

    for cell in ws[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(
            horizontal="center",
            vertical="center",
            wrap_text=True,
        )
        cell.border = thin_border

    for row in ws.iter_rows(min_row=2):
        for cell in row:
            cell.alignment = Alignment(
                vertical="top",
                wrap_text=True,
            )
            cell.border = thin_border

    for column, width in widths.items():
        ws.column_dimensions[column].width = width

    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions
    ws.row_dimensions[1].height = 32


def build_scenario_excel(result: ScenarioGenerationResponse):
    workbook = Workbook()

    # TEST SCENARIOS SHEET
    ws = workbook.active
    ws.title = "Test Scenarios"

    headers = [
        "Project / Product",
        "Module / Feature",
        "Requirement ID / Version",
        "Scenario ID",
        "Scenario Title",
        "Scenario Description",
        "Related User Story / AC",
        "Scenario Type",
        "Priority",
        "Preconditions",
        "Test Data",
        "Test Steps",
        "Expected Outcome",
        "Dependencies / Assumptions",
        "Automation Candidate",
        "Notes / Open Questions",
    ]

    ws.append(headers)

    for scenario in result.scenarios:
        ws.append([
            result.project_product,
            result.module_feature,
            result.requirement_id_version,
            scenario.scenario_id,
            scenario.scenario_title,
            scenario.scenario_description,
            scenario.related_user_story_or_ac,
            scenario.scenario_type,
            scenario.priority,
            "\n".join(scenario.preconditions),
            "\n".join(scenario.test_data),
            "\n".join(
                f"{step.step_number}. Action: {step.action} | Expected: {step.expected_result}"
                for step in scenario.test_steps
            ),
            scenario.expected_outcome,
            "\n".join(scenario.dependencies_assumptions),
            scenario.automation_candidate,
            "\n".join(scenario.notes_open_questions),
        ])

    format_worksheet(
        ws,
        {
            "A": 24,
            "B": 22,
            "C": 24,
            "D": 18,
            "E": 32,
            "F": 45,
            "G": 32,
            "H": 18,
            "I": 14,
            "J": 35,
            "K": 30,
            "L": 40,
            "M": 35,
            "N": 22,
            "O": 35,
        },
    )

    # OPEN QUESTIONS SHEET
    questions_ws = workbook.create_sheet("Open Questions")
    questions_ws.append(["S.No", "Open Question"])

    for index, question in enumerate(result.open_questions, start=1):
        questions_ws.append([index, question])

    format_worksheet(
        questions_ws,
        {
            "A": 12,
            "B": 100,
        },
    )

    # PROJECT DETAILS SHEET
    details_ws = workbook.create_sheet("Project Details")
    details_ws.append(["Field", "Value"])

    details = [
        ["Project / Product", result.project_product],
        ["Module / Feature", result.module_feature],
        ["Requirement ID / Version", result.requirement_id_version],
        ["Total Scenarios", len(result.scenarios)],
        ["Generation Status", result.status],
    ]

    for item in details:
        details_ws.append(item)

    format_worksheet(
        details_ws,
        {
            "A": 32,
            "B": 80,
        },
    )

    output = BytesIO()
    workbook.save(output)
    output.seek(0)

    return output


# --------------------------------------------------
# PDF FORMATTING HELPERS
# --------------------------------------------------

def safe_text(value):
    return escape(str(value or ""))


def build_scenario_pdf(result: ScenarioGenerationResponse):
    output = BytesIO()

    document = SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=16 * mm,
        leftMargin=16 * mm,
        topMargin=17 * mm,
        bottomMargin=17 * mm,
        title="ScenarioAI - Test Scenario Report",
        author="ScenarioAI",
    )

    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "ScenarioTitle",
        parent=styles["Title"],
        fontName="Helvetica-Bold",
        fontSize=20,
        leading=25,
        textColor=colors.HexColor("#263A32"),
        alignment=TA_CENTER,
        spaceAfter=8,
    )

    subtitle_style = ParagraphStyle(
        "ScenarioSubtitle",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        textColor=colors.HexColor("#6B7C70"),
        alignment=TA_CENTER,
        spaceAfter=18,
    )

    heading_style = ParagraphStyle(
        "ScenarioHeading",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=12,
        leading=15,
        textColor=colors.HexColor("#263A32"),
        spaceBefore=10,
        spaceAfter=6,
    )

    body_style = ParagraphStyle(
        "ScenarioBody",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor("#26332B"),
        alignment=TA_LEFT,
    )

    small_style = ParagraphStyle(
        "ScenarioSmall",
        parent=body_style,
        fontSize=7.5,
        leading=10,
    )

    story = []

    story.append(Paragraph("ScenarioAI", title_style))
    story.append(
        Paragraph(
            "AI-Generated Test Scenario Report",
            subtitle_style,
        )
    )

    # PROJECT INFORMATION
    story.append(Paragraph("Project Information", heading_style))

    project_data = [
        [
            Paragraph("<b>Project / Product</b>", body_style),
            Paragraph(safe_text(result.project_product), body_style),
        ],
        [
            Paragraph("<b>Module / Feature</b>", body_style),
            Paragraph(safe_text(result.module_feature), body_style),
        ],
        [
            Paragraph("<b>Requirement ID / Version</b>", body_style),
            Paragraph(safe_text(result.requirement_id_version), body_style),
        ],
        [
            Paragraph("<b>Total Scenarios</b>", body_style),
            Paragraph(str(len(result.scenarios)), body_style),
        ],
        [
            Paragraph("<b>Status</b>", body_style),
            Paragraph(safe_text(result.status), body_style),
        ],
    ]

    project_table = Table(
        project_data,
        colWidths=[48 * mm, 125 * mm],
    )

    project_table.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#E8F0EA")),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#D5DFD7")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 7),
            ("RIGHTPADDING", (0, 0), (-1, -1), 7),
            ("TOPPADDING", (0, 0), (-1, -1), 6),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ])
    )

    story.append(project_table)
    story.append(Spacer(1, 12))

    # TEST SCENARIOS
    story.append(Paragraph("Test Scenarios", heading_style))

    for index, scenario in enumerate(result.scenarios, start=1):
        scenario_heading = Paragraph(
            f"<b>{index}. {safe_text(scenario.scenario_id)} - "
            f"{safe_text(scenario.scenario_title)}</b>",
            heading_style,
        )

        scenario_data = [
            ["Scenario Description", scenario.scenario_description],
            ["Requirement ID", scenario.requirement_id],
            ["Related User Story / AC", scenario.related_user_story_or_ac],
            ["Scenario Type", scenario.scenario_type],
            ["Priority", scenario.priority],
            ["Preconditions", "\n".join(scenario.preconditions)],
            ["Test Data", "\n".join(scenario.test_data)],
            ["Test Steps", "\n".join(
                f"{step.step_number}. Action: {step.action} | Expected: {step.expected_result}"
                for step in scenario.test_steps
            ) or "Not generated"],
            ["Expected Outcome", scenario.expected_outcome],
            ["Dependencies / Assumptions", "\n".join(scenario.dependencies_assumptions)],
            ["Automation Candidate", scenario.automation_candidate],
            ["Notes / Open Questions", "\n".join(scenario.notes_open_questions)],
        ]

        table_data = []

        for label, value in scenario_data:
            formatted_value = safe_text(value).replace("\n", "<br/>")

            table_data.append([
                Paragraph(f"<b>{safe_text(label)}</b>", small_style),
                Paragraph(formatted_value or "-", small_style),
            ])

        scenario_table = Table(
            table_data,
            colWidths=[48 * mm, 125 * mm],
            repeatRows=0,
        )

        scenario_table.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F0F4F1")),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#D5DFD7")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ])
        )

        story.append(
            KeepTogether([
                scenario_heading,
                scenario_table,
                Spacer(1, 12),
            ])
        )

    # OPEN QUESTIONS
    story.append(Paragraph("Open Questions", heading_style))

    if result.open_questions:
        for index, question in enumerate(result.open_questions, start=1):
            story.append(
                Paragraph(
                    f"{index}. {safe_text(question)}",
                    body_style,
                )
            )
            story.append(Spacer(1, 4))
    else:
        story.append(
            Paragraph("No open questions identified.", body_style)
        )

    def add_page_number(canvas, doc):
        canvas.saveState()
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(colors.HexColor("#6B7C70"))
        canvas.drawString(
            16 * mm,
            9 * mm,
            "ScenarioAI - Test Scenario Report",
        )
        canvas.drawRightString(
            A4[0] - 16 * mm,
            9 * mm,
            f"Page {doc.page}",
        )
        canvas.restoreState()

    document.build(
        story,
        onFirstPage=add_page_number,
        onLaterPages=add_page_number,
    )

    output.seek(0)
    return output


# --------------------------------------------------
# BASIC API ROUTES
# --------------------------------------------------

@app.get("/")
async def root():
    return {
        "message": "ScenarioAI API is running",
        "version": "0.4.0",
    }


@app.get("/health", response_model=HealthResponse)
async def health_check():
    return HealthResponse(
        status="healthy",
        message="ScenarioAI backend is running",
    )


# --------------------------------------------------
# DOCUMENT EXTRACTION
# --------------------------------------------------
async def read_and_extract_document(file: UploadFile) -> tuple[str, str]:
    filename = file.filename or "uploaded_file"
    extension = Path(filename).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Upload a PDF, DOCX, or TXT file.",
        )

    content = await file.read(MAX_FILE_SIZE + 1)

    if not content:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is empty.",
        )

    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="File is too large. Maximum allowed size is 10 MB.",
        )

    try:
        extracted_text = extract_text(filename, content)
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc

    if len(extracted_text) > 50000:
        raise HTTPException(
            status_code=413,
            detail="Extracted document is too long. Maximum is 50,000 characters.",
        )

    return Path(filename).name, extracted_text

@app.post(
    "/api/scenarios/generate",
    response_model=ScenarioGenerationResponse,
)
async def generate_scenarios_from_document(
    file: UploadFile = File(...),
):
    try:
        _, extracted_text = await read_and_extract_document(file)
    finally:
        await file.close()

    try:
        result = await run_in_threadpool(
            generate_test_scenarios,
            extracted_text,
        )
        return result

    except ValueError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Could not validate Gemini's response: {exc}",
        ) from exc

    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Gemini scenario generation failed: {exc}",
        ) from exc



# --------------------------------------------------
# AI SCENARIO GENERATION
# --------------------------------------------------

@app.post(
    "/api/scenarios/generate",
    response_model=ScenarioGenerationResponse,
)
async def generate_scenarios(payload: dict):
    extracted_text = payload.get("extracted_text", "")

    if not isinstance(extracted_text, str) or not extracted_text.strip():
        raise HTTPException(
            status_code=400,
            detail="Extracted text is required.",
        )

    if len(extracted_text) > 50000:
        raise HTTPException(
            status_code=413,
            detail="Extracted text exceeds the 50,000 character limit.",
        )

    try:
        result = await run_in_threadpool(
            generate_test_scenarios,
            extracted_text,
        )

        if isinstance(result, ScenarioGenerationResponse):
            return result

        return ScenarioGenerationResponse.model_validate(result)

    except HTTPException:
        raise

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Scenario generation failed: {str(exc)}",
        ) from exc


# --------------------------------------------------
# EXCEL EXPORT
# --------------------------------------------------

@app.post("/api/scenarios/export/excel")
async def export_scenarios_excel(result: ScenarioGenerationResponse):
    try:
        output = await run_in_threadpool(
            build_scenario_excel,
            result,
        )

        return StreamingResponse(
            output,
            media_type=(
                "application/vnd.openxmlformats-officedocument."
                "spreadsheetml.sheet"
            ),
            headers={
                "Content-Disposition":
                    'attachment; filename="ScenarioAI-Test-Scenarios.xlsx"'
            },
        )

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Excel export failed: {str(exc)}",
        ) from exc
    
# --------------------------------------------------
# CSV EXPORT
# --------------------------------------------------

def csv_safe_cell(value):
    """Protect against CSV formula injection."""
    text = "" if value is None else str(value)

    if text.startswith(("=", "+", "-", "@", "\t", "\r")):
        return "'" + text

    return text


@app.post("/api/scenarios/export/csv")
async def export_scenarios_to_csv(
    result: ScenarioGenerationResponse,
):
    try:
        output = StringIO(newline="")

        headers = [
            "Project / Product",
            "Module / Feature",
            "Requirement ID / Version",
            "Review Status",
            "Scenario ID",
            "Scenario Title",
            "Scenario Description",
            "Requirement ID",
            "Related User Story / AC",
            "Scenario Type",
            "Priority",
            "Preconditions",
            "Test Data",
            "Test Steps",
            "Expected Outcome",
            "Dependencies / Assumptions",
            "Automation Candidate",
            "Notes / Open Questions",
            "Project Open Questions",
        ]

        writer = csv.DictWriter(
            output,
            fieldnames=headers,
            extrasaction="ignore"
        )

        writer.writeheader()

        project_open_questions = "\n".join(
            result.open_questions or []
        )

        for scenario in result.scenarios:
            row = {
                "Project / Product": result.project_product,
                "Module / Feature": result.module_feature,
                "Requirement ID / Version": result.requirement_id_version,
                "Review Status": result.status,
                "Scenario ID": scenario.scenario_id,
                "Scenario Title": scenario.scenario_title,
                "Scenario Description": scenario.scenario_description,
                "Requirement ID": scenario.requirement_id,
                "Related User Story / AC": scenario.related_user_story_or_ac,
                "Scenario Type": scenario.scenario_type,
                "Priority": scenario.priority,
                "Preconditions": "\n".join(scenario.preconditions or []),
                "Test Data": "\n".join(scenario.test_data or []),
                "Test Steps": "\n".join(
                    f"{step.step_number}. Action: {step.action} | Expected: {step.expected_result}"
                    for step in scenario.test_steps
                ),
                "Expected Outcome": scenario.expected_outcome,
                "Dependencies / Assumptions": "\n".join(
                    scenario.dependencies_assumptions or []
                ),
                "Automation Candidate": scenario.automation_candidate,
                "Notes / Open Questions": "\n".join(
                    scenario.notes_open_questions or []
                ),
                "Project Open Questions": project_open_questions,
            }

            writer.writerow({
                key: csv_safe_cell(value)
                for key, value in row.items()
            })

        csv_bytes = output.getvalue().encode("utf-8-sig")

        return StreamingResponse(
            iter([csv_bytes]),
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition":
                    'attachment; filename="ScenarioAI-Test-Scenarios.csv"'
            },
        )

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"CSV export failed: {exc}",
        ) from exc


# --------------------------------------------------
# PDF EXPORT
# --------------------------------------------------

@app.post("/api/scenarios/export/pdf")
async def export_scenarios_pdf(result: ScenarioGenerationResponse):
    try:
        output = await run_in_threadpool(
            build_scenario_pdf,
            result,
        )

        return StreamingResponse(
            output,
            media_type="application/pdf",
            headers={
                "Content-Disposition":
                    'attachment; filename="ScenarioAI-Test-Scenarios.pdf"'
            },
        )

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"PDF export failed: {str(exc)}",
        ) from exc


# --------------------------------------------------
# MONGODB PROJECT MANAGEMENT
# --------------------------------------------------

def serialize_project(document):
    """Convert MongoDB document into JSON-safe data."""
    if not document:
        return None

    document["project_id"] = str(document.pop("_id"))

    for field in ("created_at", "updated_at"):
        if isinstance(document.get(field), datetime):
            document[field] = document[field].isoformat()

    return document


# SAVE PROJECT
@app.post("/api/projects", status_code=201)
async def save_project(result: ScenarioGenerationResponse):
    try:
        now = datetime.now(timezone.utc)

        project = result.model_dump()
        project["created_at"] = now
        project["updated_at"] = now

        inserted = projects_collection.insert_one(project)

        return {
            "message": "Project saved successfully",
            "project_id": str(inserted.inserted_id),
        }

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not save project: {exc}",
        ) from exc


# VIEW ALL PROJECTS
@app.get("/api/projects")
async def list_projects():
    try:
        documents = projects_collection.find(
            {},
            {
                "project_product": 1,
                "module_feature": 1,
                "requirement_id_version": 1,
                "status": 1,
                "created_at": 1,
                "updated_at": 1,
            },
        ).sort("updated_at", -1)

        return [
            serialize_project(document)
            for document in documents
        ]

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not retrieve projects: {exc}",
        ) from exc


# VIEW ONE PROJECT
@app.get("/api/projects/{project_id}")
async def get_project(project_id: str):
    if not ObjectId.is_valid(project_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid project ID",
        )

    try:
        document = projects_collection.find_one(
            {"_id": ObjectId(project_id)}
        )

        if not document:
            raise HTTPException(
                status_code=404,
                detail="Project not found",
            )

        return serialize_project(document)

    except HTTPException:
        raise

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not retrieve project: {exc}",
        ) from exc


# UPDATE PROJECT
@app.put("/api/projects/{project_id}")
async def update_project(
    project_id: str,
    result: ScenarioGenerationResponse,
):
    if not ObjectId.is_valid(project_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid project ID",
        )

    try:
        existing = projects_collection.find_one(
            {"_id": ObjectId(project_id)}
        )

        if not existing:
            raise HTTPException(
                status_code=404,
                detail="Project not found",
            )

        project = result.model_dump()
        project["updated_at"] = datetime.now(timezone.utc)

        projects_collection.update_one(
            {"_id": ObjectId(project_id)},
            {"$set": project},
        )

        return {
            "message": "Project updated successfully",
            "project_id": project_id,
        }

    except HTTPException:
        raise

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not update project: {exc}",
        ) from exc


# DELETE PROJECT
@app.delete("/api/projects/{project_id}")
async def delete_project(project_id: str):
    if not ObjectId.is_valid(project_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid project ID",
        )

    try:
        deleted = projects_collection.delete_one(
            {"_id": ObjectId(project_id)}
        )

        if deleted.deleted_count == 0:
            raise HTTPException(
                status_code=404,
                detail="Project not found",
            )

        return {
            "message": "Project deleted successfully",
            "project_id": project_id,
        }

    except HTTPException:
        raise

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not delete project: {exc}",
        ) from exc

