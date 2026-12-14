# ScenarioAI: structured test-step update

This version adds structured test steps throughout generation, review, Jira sync, and exports.

## What changed

- Gemini is now asked to generate ordered test steps with an action and an observable expected result for each step.
- The Pydantic scenario schema includes `test_steps` (`step_number`, `action`, `expected_result`). The field defaults to an empty list for compatibility with older saved scenarios and older client payloads.
- The React scenario editor displays, adds, edits, and removes test steps.
- Jira issue descriptions include a numbered Test Steps section.
- PDF, Excel, and CSV exports include the test steps.

## Windows setup

1. Keep your existing local `backend/.env`; this archive intentionally does not include secrets.
2. Open one terminal:
   ```powershell
   cd .\backend
   py -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```
3. Open a second terminal:
   ```powershell
   cd .\frontend
   npm install
   npm run dev
   ```
4. Open the Vite URL printed in the terminal, usually `http://localhost:5173`.
5. Upload a requirements document and generate a fresh set of scenarios. Existing Jira issues will not be updated automatically; push the newly generated/reviewed scenarios to Jira to create new issues (the existing sync guard prevents duplicate creation for the same project/site/scenario ID).

## Notes

- Existing generated/saved scenarios without `test_steps` remain valid, but they will display “No test steps provided” until edited or regenerated.
- Review AI-generated steps against the source requirements before exporting or pushing them to Jira.
- Do not commit `backend/.env`. Use `backend/.env.example` as a template only.
