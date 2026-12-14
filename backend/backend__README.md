# ScenarioAI – Backend

The ScenarioAI backend is built with Python and FastAPI. It handles document processing, AI-powered test scenario generation, data validation, MongoDB project management, and report exports.

## Technology Stack

- Python
- FastAPI
- Uvicorn
- Pydantic
- Google Gemini API
- MongoDB
- PyMongo
- OpenPyXL
- ReportLab

## Requirements

- Python 3.13 or a compatible Python version
- MongoDB
- Google Gemini API key

## Setup

Run the following commands from the **project root directory**.

### 1. Create a virtual environment

```powershell
python -m venv .venv
```

### 2. Activate the environment

```powershell
.\.venv\Scripts\Activate.ps1
```

### 3. Install dependencies

```powershell
pip install -r backend/requirements.txt
```

### 4. Configure environment variables

Create or update the backend `.env` file with the required Gemini API configuration and any other required settings.

Never upload API keys or secrets to GitHub.

### 5. Start MongoDB

The default database configuration uses:

```text
mongodb://localhost:27017/
```

- Database: `scenarioai_db`
- Collection: `projects`

### 6. Run the backend

```powershell
cd backend
python -m uvicorn app.main:app --reload
```

## Backend URLs

- API: http://127.0.0.1:8000
- Swagger documentation: http://127.0.0.1:8000/docs
- Health check: http://127.0.0.1:8000/health

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/` | API information |
| GET | `/health` | Backend health check |
| POST | `/api/scenarios/generate` | Generate test scenarios |
| POST | `/api/projects` | Save generated scenarios as a project |
| GET | `/api/projects` | Retrieve saved projects |
| GET | `/api/projects/{project_id}` | Retrieve a specific project |
| PUT | `/api/projects/{project_id}` | Update a project |
| DELETE | `/api/projects/{project_id}` | Delete a project |
| POST | `/api/scenarios/export/excel` | Generate an Excel report |
| POST | `/api/scenarios/export/pdf` | Generate a PDF report |

## Document Processing

Supported formats:

- PDF
- DOCX
- TXT

Upload restrictions:

- Maximum file size: 10 MB
- Maximum extracted text: 50,000 characters

Scanned PDFs require OCR support, which is not currently included.

## AI Scenario Generation

The backend sends extracted requirement text to the Gemini service.

Generated scenarios use a structured format containing:

- Scenario ID
- Scenario title
- Scenario description
- Requirement ID
- Related user story or acceptance criteria
- Scenario type
- Priority
- Preconditions
- Test data
- Expected outcome
- Dependencies and assumptions
- Automation candidate
- Notes and open questions

Pydantic models validate the structured scenario response.

## MongoDB Project Management

The backend supports saving, listing, retrieving, updating, and deleting projects. Project creation and modification timestamps are stored in MongoDB.

## Report Export

### Excel

Generated workbooks contain three sheets:

1. Test Scenarios
2. Open Questions
3. Project Details

### PDF

Generated PDF reports contain project information, generated test scenarios, open questions, and page numbering.

## Important Development Note

The supplied `main.py` contains two POST route definitions for `/api/scenarios/generate`: one accepts a file upload, while the other accepts JSON containing `extracted_text`.

These routes should be separated or combined into a single clearly defined endpoint before treating both request formats as supported.

## Limitations

- Scanned/image-only PDFs are not OCR processed.
- DOCX extraction does not currently process every possible document element.
- Gemini availability and quota limits may affect generation.
- CORS is configured for local Vite development.
- Production deployment requires updated CORS and security configuration.

## API Testing

Open the Swagger interface:

http://127.0.0.1:8000/docs

Use the available API operations to test the backend.


## Jira Cloud Integration Setup

ScenarioAI includes an embedded Jira Cloud integration. Configure OAuth 2.0 (3LO) before using it:

1. Open the Atlassian Developer Console: https://developer.atlassian.com/console/
2. Create an OAuth 2.0 integration and enable OAuth 2.0 (3LO).
3. Set the callback URL to `http://127.0.0.1:8000/api/jira/callback` (it must exactly match `JIRA_REDIRECT_URI`).
4. Add Jira API classic scopes: `read:jira-work`, `write:jira-work`, `manage:jira-configuration`, and `offline_access`.
5. Copy the client ID and secret into `backend/.env`.
6. Generate an encryption key with:

   ```powershell
   python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
   ```

7. Set the generated value as `JIRA_TOKEN_ENCRYPTION_KEY`. Keep this key stable and secret; losing it prevents decrypting stored Jira tokens.
8. Install updated dependencies with `pip install -r backend/requirements.txt`, then restart FastAPI.

The connected Jira user must have permission to browse and create issues in the selected project. Creating a Jira project additionally requires the global **Administer Jira** permission. Jira credentials are encrypted before storage in MongoDB.
