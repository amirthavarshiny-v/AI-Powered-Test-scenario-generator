# ScenarioAI – AI-Powered Test Scenario Generator

Transform software requirements into intelligent, structured, and prioritized test scenarios.

ScenarioAI analyzes requirement documents and generates structured test scenarios using Google Gemini. It organizes scenarios into categories, assigns priorities, identifies open questions, and supports project management and report exports.

## Features

- Upload PDF, DOCX, and TXT requirement documents.
- Generate structured test scenarios using Google Gemini.
- Classify scenarios as Positive, Negative, Boundary, Security, Usability, Integration, or Recovery.
- Assign Critical, High, Medium, and Low priorities.
- Review scenarios and requirement ambiguities.
- Create, retrieve, update, and delete saved projects using MongoDB.
- Export generated scenarios to Excel and PDF.

## Technology Stack

| Component | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | Tailwind CSS |
| Icons | Lucide React |
| Backend | Python, FastAPI, Uvicorn |
| AI | Google Gemini API |
| Validation | Pydantic |
| Database | MongoDB, PyMongo |
| Document Processing | PDF, DOCX, TXT |
| Excel Export | OpenPyXL |
| PDF Export | ReportLab |

## Architecture

```text
User
  |
  v
React + TypeScript Frontend
  |
  | HTTP API Requests
  v
FastAPI Backend
  |
  +---- Document Processing
  +---- Gemini AI Scenario Generation
  +---- Pydantic Validation
  +---- MongoDB Project Management
  +---- Excel / PDF Export
```

## Project Structure

```text
ai-powered-test-scenario-generator/
├── frontend/
│   ├── src/
│   ├── package.json
│   └── README.md
├── backend/
│   ├── app/
│   ├── requirements.txt
│   └── README.md
├── .gitignore
└── README.md
```

## Prerequisites

- Python 3.13 or a compatible Python version
- Node.js and npm
- MongoDB
- Google Gemini API key

## Installation and Setup

### 1. Clone the repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd ai-powered-test-scenario-generator
```

### 2. Configure the backend

Run these commands from the project root:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
```

Configure the required Gemini API key and MongoDB connection in the backend environment configuration. Never commit API keys or secrets.

### 3. Start MongoDB

Ensure your local MongoDB server is running.

Default configuration:

- Database: `scenarioai_db`
- Collection: `projects`
- Connection: `mongodb://localhost:27017/`

### 4. Start the backend

Open a terminal:

```powershell
cd backend
python -m uvicorn app.main:app --reload
```

Backend: http://127.0.0.1:8000

API documentation: http://127.0.0.1:8000/docs

### 5. Start the frontend

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Frontend: http://localhost:5173/

Keep both servers running while using the application.

## API Overview

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/` | API information |
| GET | `/health` | Backend health check |
| POST | `/api/scenarios/generate` | Scenario generation |
| POST | `/api/projects` | Save a project |
| GET | `/api/projects` | Retrieve all projects |
| GET | `/api/projects/{project_id}` | Retrieve one project |
| PUT | `/api/projects/{project_id}` | Update a project |
| DELETE | `/api/projects/{project_id}` | Delete a project |
| POST | `/api/scenarios/export/excel` | Export scenarios to Excel |
| POST | `/api/scenarios/export/pdf` | Export scenarios to PDF |

**Development note:** The supplied backend source currently defines two POST handlers for `/api/scenarios/generate`—one accepts a file upload and another accepts JSON. Resolve this route conflict by assigning distinct paths or combining request handling before relying on both request formats.

## Export Formats

- Excel: `.xlsx`
- PDF: `.pdf`

## Documentation

- [Frontend Documentation](frontend/README.md)
- [Backend Documentation](backend/README.md)

## Project Scope

ScenarioAI focuses on **Template A – Test Scenario Design**. It generates structured test scenarios rather than detailed step-by-step test cases.

## Security Notes

- Keep API keys in backend environment variables.
- Do not commit `.env` files.
- Validate uploaded documents and generated AI responses.
- Configure production CORS origins before deployment.
- Add appropriate access controls before supporting multiple users.

## Future Enhancements

- Improved AI provider resilience and fallback handling.
- OCR support for scanned documents.
- Advanced requirement traceability.
- Authentication and user-specific project access.
- Deployment and production monitoring.

## License

Add your chosen open-source license before publishing the repository.


## Jira Cloud integration

The existing ScenarioAI dashboard now includes a Jira Integration panel beneath the generated-scenarios export controls. Configure the OAuth credentials and token-encryption key using `backend/.env.example` and follow `backend/backend__README.md` → **Jira Cloud Integration Setup**. The OAuth callback must exactly match the URL registered in the Atlassian Developer Console.
