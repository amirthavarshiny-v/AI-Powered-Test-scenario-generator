# ScenarioAI – Frontend

The ScenarioAI frontend is built using React, TypeScript, Vite, and Tailwind CSS. It provides the user interface for uploading requirement documents, generating test scenarios, managing projects, and exporting reports.

## Technology Stack

- React 19
- TypeScript
- Vite 8
- Tailwind CSS 4
- Lucide React
- jsPDF
- jsPDF AutoTable

## Requirements

- Node.js
- npm
- ScenarioAI backend running locally

## Installation

Navigate to the frontend directory:

```bash
cd frontend
```

Install dependencies:

```bash
npm install
```

## Run the Development Server

```bash
npm run dev
```

Open the frontend in your browser:

http://localhost:5173/

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the Vite development server |
| `npm run build` | Run TypeScript build checks and create a production build |
| `npm run lint` | Run Oxlint |
| `npm run preview` | Preview the production build |

## Application Capabilities

The ScenarioAI application is designed to support:

- Uploading PDF, DOCX, and TXT requirement documents.
- Generating structured test scenarios through the backend AI service.
- Reviewing generated scenarios and open questions.
- Managing saved projects through the backend.
- Exporting scenario reports.

## Backend Connection

The frontend communicates with the FastAPI backend.

Default backend URL:

```text
http://127.0.0.1:8000
```

Ensure that the backend is running before using features that require API requests.

## Production Build

Create the production build:

```bash
npm run build
```

Preview the production build locally:

```bash
npm run preview
```

## Dependencies

Frontend dependencies are defined in `package.json`.

To install or restore dependencies:

```bash
npm install
```

## Notes

- The frontend requires the backend for server-side AI generation and MongoDB project management.
- Keep API keys and sensitive credentials on the backend.
- Configure the appropriate backend URL and production CORS settings before deployment.
