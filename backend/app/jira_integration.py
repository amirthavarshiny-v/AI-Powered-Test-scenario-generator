"""Jira Cloud OAuth 2.0 and ScenarioAI issue integration."""

import os
import secrets
import time
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlencode

import httpx
from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from pymongo import ReturnDocument

from app.database import db

router = APIRouter(prefix="/api/jira", tags=["Jira Integration"])

AUTH_URL = "https://auth.atlassian.com/authorize"
TOKEN_URL = "https://auth.atlassian.com/oauth/token"
RESOURCES_URL = "https://api.atlassian.com/oauth/token/accessible-resources"
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")

# Classic scopes are used because Atlassian currently recommends them where available.
SCOPES = "read:jira-user read:jira-work write:jira-work manage:jira-configuration offline_access"


def _cipher() -> Fernet:
    key = os.getenv("JIRA_TOKEN_ENCRYPTION_KEY", "").strip()
    if not key:
        raise HTTPException(
            status_code=503,
            detail="JIRA_TOKEN_ENCRYPTION_KEY is not configured on the backend.",
        )
    try:
        return Fernet(key.encode())
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Invalid Jira token encryption key.") from exc


def _encrypt(value: str) -> str:
    return _cipher().encrypt(value.encode()).decode()


def _decrypt(value: str) -> str:
    try:
        return _cipher().decrypt(value.encode()).decode()
    except (InvalidToken, ValueError) as exc:
        raise HTTPException(status_code=500, detail="Stored Jira credentials could not be decrypted.") from exc


def _client_credentials() -> tuple[str, str, str]:
    client_id = os.getenv("JIRA_CLIENT_ID", "").strip()
    client_secret = os.getenv("JIRA_CLIENT_SECRET", "").strip()
    redirect_uri = os.getenv("JIRA_REDIRECT_URI", "").strip()
    if not all((client_id, client_secret, redirect_uri)):
        raise HTTPException(
            status_code=503,
            detail="Configure JIRA_CLIENT_ID, JIRA_CLIENT_SECRET and JIRA_REDIRECT_URI in backend/.env.",
        )
    return client_id, client_secret, redirect_uri


class SelectSiteRequest(BaseModel):
    cloud_id: str = Field(min_length=1)


class CreateProjectRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    key: str = Field(min_length=2, max_length=10, pattern=r"^[A-Z][A-Z0-9]+$")
    description: str = Field(default="Created from ScenarioAI", max_length=1000)


class PushScenariosRequest(BaseModel):
    project_id: str = Field(min_length=1, description="Jira project ID")
    project_product: str
    module_feature: str = ""
    requirement_id_version: str = ""
    scenarios: list[dict[str, Any]] = Field(min_length=1, max_length=200)


def _connection() -> dict:
    connection = db["jira_connections"].find_one({"_id": "default"})
    if not connection:
        raise HTTPException(status_code=401, detail="Jira is not connected. Connect your Jira account first.")
    return connection


async def _access_token(connection: dict) -> tuple[str, dict]:
    now = int(time.time())
    if connection.get("expires_at", 0) > now + 60:
        return _decrypt(connection["access_token_enc"]), connection

    refresh_token_enc = connection.get("refresh_token_enc")
    if not refresh_token_enc:
        raise HTTPException(status_code=401, detail="Jira session expired. Please reconnect Jira.")

    client_id, client_secret, _ = _client_credentials()
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            TOKEN_URL,
            json={
                "grant_type": "refresh_token",
                "client_id": client_id,
                "client_secret": client_secret,
                "refresh_token": _decrypt(refresh_token_enc),
            },
        )
    if response.is_error:
        db["jira_connections"].delete_one({"_id": "default"})
        raise HTTPException(status_code=401, detail="Could not refresh Jira session. Please reconnect Jira.")

    token_data = response.json()
    update = {
        "access_token_enc": _encrypt(token_data["access_token"]),
        "expires_at": now + int(token_data.get("expires_in", 3600)),
        "updated_at": datetime.now(timezone.utc),
    }
    if token_data.get("refresh_token"):
        update["refresh_token_enc"] = _encrypt(token_data["refresh_token"])
    connection = db["jira_connections"].find_one_and_update(
        {"_id": "default"}, {"$set": update}, return_document=ReturnDocument.AFTER
    )
    return token_data["access_token"], connection


async def _jira_request(method: str, path: str, *, json: dict | None = None, params: dict | None = None):
    connection = _connection()
    token, connection = await _access_token(connection)
    cloud_id = connection.get("selected_cloud_id")
    if not cloud_id:
        raise HTTPException(status_code=409, detail="Select a Jira site before using Jira projects.")
    url = f"https://api.atlassian.com/ex/jira/{cloud_id}/rest/api/3/{path.lstrip('/')}"
    async with httpx.AsyncClient(timeout=45) as client:
        response = await client.request(
            method,
            url,
            headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
            json=json,
            params=params,
        )
    if response.is_error:
        try:
            detail = response.json()
        except ValueError:
            detail = response.text[:1000]
        raise HTTPException(
            status_code=response.status_code,
            detail={"message": "Jira API request failed", "jira": detail},
        )
    if response.status_code == 204 or not response.content:
        return {}
    return response.json()


@router.get("/status")
async def jira_status():
    connection = db["jira_connections"].find_one({"_id": "default"})
    if not connection:
        return {"connected": False, "sites": [], "selected_cloud_id": None}
    return {
        "connected": True,
        "sites": connection.get("sites", []),
        "selected_cloud_id": connection.get("selected_cloud_id"),
    }


@router.get("/connect")
async def jira_connect():
    client_id, _, redirect_uri = _client_credentials()
    state = secrets.token_urlsafe(32)
    db["jira_oauth_states"].insert_one({
        "_id": state,
        "created_at": int(time.time()),
    })
    db["jira_oauth_states"].delete_many({"created_at": {"$lt": int(time.time()) - 900}})
    query = urlencode({
        "audience": "api.atlassian.com",
        "client_id": client_id,
        "scope": SCOPES,
        "redirect_uri": redirect_uri,
        "state": state,
        "response_type": "code",
        "prompt": "consent",
    })
    return {"authorization_url": f"{AUTH_URL}?{query}"}


@router.get("/callback")
async def jira_callback(code: str = Query(...), state: str = Query(...)):
    stored_state = db["jira_oauth_states"].find_one_and_delete({"_id": state})
    if not stored_state or int(time.time()) - stored_state["created_at"] > 900:
        return RedirectResponse(f"{FRONTEND_URL}/?jira_error=invalid_state")

    client_id, client_secret, redirect_uri = _client_credentials()
    async with httpx.AsyncClient(timeout=30) as client:
        token_response = await client.post(
            TOKEN_URL,
            json={
                "grant_type": "authorization_code",
                "client_id": client_id,
                "client_secret": client_secret,
                "code": code,
                "redirect_uri": redirect_uri,
            },
        )
        if token_response.is_error:
            return RedirectResponse(f"{FRONTEND_URL}/?jira_error=token_exchange")
        token_data = token_response.json()
        resources_response = await client.get(
            RESOURCES_URL,
            headers={"Authorization": f"Bearer {token_data['access_token']}", "Accept": "application/json"},
        )

    if resources_response.is_error:
        return RedirectResponse(f"{FRONTEND_URL}/?jira_error=site_lookup")

    sites = [
        {"id": site["id"], "name": site.get("name", "Jira site"), "url": site.get("url", ""), "scopes": site.get("scopes", [])}
        for site in resources_response.json()
    ]
    if not sites:
        return RedirectResponse(f"{FRONTEND_URL}/?jira_error=no_sites")

    db["jira_connections"].replace_one(
        {"_id": "default"},
        {
            "_id": "default",
            "access_token_enc": _encrypt(token_data["access_token"]),
            "refresh_token_enc": _encrypt(token_data["refresh_token"]) if token_data.get("refresh_token") else None,
            "expires_at": int(time.time()) + int(token_data.get("expires_in", 3600)),
            "sites": sites,
            "selected_cloud_id": sites[0]["id"] if len(sites) == 1 else None,
            "created_at": datetime.now(timezone.utc),
        },
        upsert=True,
    )
    return RedirectResponse(f"{FRONTEND_URL}/?jira_connected=1")


@router.post("/select-site")
async def jira_select_site(payload: SelectSiteRequest):
    connection = _connection()
    if not any(site["id"] == payload.cloud_id for site in connection.get("sites", [])):
        raise HTTPException(status_code=404, detail="That Jira site was not granted to this connection.")
    db["jira_connections"].update_one(
        {"_id": "default"}, {"$set": {"selected_cloud_id": payload.cloud_id}}
    )
    return {"message": "Jira site selected successfully."}


@router.get("/projects")
async def jira_projects():
    data = await _jira_request("GET", "project/search", params={"startAt": 0, "maxResults": 100, "orderBy": "name"})
    return data.get("values", [])


@router.post("/projects")
async def jira_create_project(payload: CreateProjectRequest):
    # Jira requires the user to have the global Administer Jira permission.
    me = await _jira_request("GET", "myself")
    body = {
        "key": payload.key,
        "name": payload.name,
        "description": payload.description,
        "projectTypeKey": "software",
        "projectTemplateKey": "com.pyxis.greenhopper.jira:gh-simplified-kanban-classic",
        "leadAccountId": me.get("accountId"),
    }
    created = await _jira_request("POST", "project", json=body)
    return created


def _adf_description(lines: list[str]) -> dict:
    content = []
    for line in lines:
        if line:
            content.append({
                "type": "paragraph",
                "content": [{"type": "text", "text": str(line)[:3000]}],
            })
    return {"type": "doc", "version": 1, "content": content or [{"type": "paragraph", "content": []}]}


@router.post("/push-scenarios")
async def jira_push_scenarios(payload: PushScenariosRequest):
    # Confirm the selected project exists and is visible to the connected user.
    project = await _jira_request("GET", f"project/{payload.project_id}")
    connection = _connection()
    results = []

    for scenario in payload.scenarios:
        scenario_id = str(scenario.get("scenario_id", "")).strip()
        title = str(scenario.get("scenario_title", "")).strip()
        if not scenario_id or not title:
            results.append({"scenario_id": scenario_id, "status": "failed", "message": "Scenario ID and title are required."})
            continue

        sync_key = {
            "cloud_id": connection["selected_cloud_id"],
            "project_id": str(project.get("id", payload.project_id)),
            "scenario_id": scenario_id,
        }
        previous = db["jira_scenario_syncs"].find_one(sync_key)
        if previous:
            results.append({
                "scenario_id": scenario_id,
                "status": "already_synced",
                "issue_key": previous["issue_key"],
                "issue_url": previous["issue_url"],
            })
            continue

        description_lines = [
            f"Scenario ID: {scenario_id}",
            f"Project / Product: {payload.project_product}",
            f"Module / Feature: {payload.module_feature}",
            f"Requirement: {payload.requirement_id_version}",
            f"Description: {scenario.get('scenario_description', '')}",
            f"Requirement ID: {scenario.get('requirement_id', '')}",
            f"Related User Story / AC: {scenario.get('related_user_story_or_ac', '')}",
            f"Scenario Type: {scenario.get('scenario_type', '')}",
            f"Priority: {scenario.get('priority', '')}",
            "Preconditions:", *[f"- {item}" for item in scenario.get("preconditions", [])],
            "Test Data:", *[f"- {item}" for item in scenario.get("test_data", [])],
            "Test Steps:",
            *[
                f"{step.get('step_number', index)}. Action: {step.get('action', '')} | Expected Result: {step.get('expected_result', '')}"
                for index, step in enumerate(scenario.get("test_steps", []), start=1)
            ],
            f"Expected Outcome: {scenario.get('expected_outcome', '')}",
            "Dependencies / Assumptions:", *[f"- {item}" for item in scenario.get("dependencies_assumptions", [])],
            f"Automation Candidate: {scenario.get('automation_candidate', '')}",
            "Notes / Open Questions:", *[f"- {item}" for item in scenario.get("notes_open_questions", [])],
        ]
        issue_body = {
            "fields": {
                "project": {"id": str(project.get("id", payload.project_id))},
                "summary": f"[{scenario_id}] {title}"[:255],
                "issuetype": {"name": "Task"},
                "description": _adf_description(description_lines),
                "labels": ["scenarioai", scenario_id.lower().replace("_", "-")[:255]],
            }
        }
        try:
            created = await _jira_request("POST", "issue", json=issue_body)
            issue_key = created["key"]
            site_url = next(
                (site["url"] for site in connection.get("sites", []) if site["id"] == connection.get("selected_cloud_id")),
                "",
            ).rstrip("/")
            issue_url = f"{site_url}/browse/{issue_key}" if site_url else ""
            db["jira_scenario_syncs"].insert_one({
                **sync_key,
                "issue_key": issue_key,
                "issue_url": issue_url,
                "created_at": datetime.now(timezone.utc),
            })
            results.append({"scenario_id": scenario_id, "status": "created", "issue_key": issue_key, "issue_url": issue_url})
        except HTTPException as exc:
            results.append({"scenario_id": scenario_id, "status": "failed", "message": str(exc.detail)[:1000]})

    return {
        "project": {"id": str(project.get("id", payload.project_id)), "key": project.get("key"), "name": project.get("name")},
        "created": sum(1 for item in results if item["status"] == "created"),
        "already_synced": sum(1 for item in results if item["status"] == "already_synced"),
        "failed": sum(1 for item in results if item["status"] == "failed"),
        "results": results,
    }


@router.delete("/disconnect")
async def jira_disconnect():
    db["jira_connections"].delete_one({"_id": "default"})
    return {"message": "Jira disconnected. Previously created Jira issues are not affected."}
