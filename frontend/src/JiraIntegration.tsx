

import { useEffect, useMemo, useState } from 'react'
import {
  ExternalLink,
  FolderPlus,
  RefreshCw,
  Send,
  ShieldCheck,
  Unplug,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react'

const API_URL = 'http://127.0.0.1:8000'

type Scenario = {
  scenario_id: string
  scenario_title: string
  scenario_description: string
  requirement_id: string
  related_user_story_or_ac: string
  scenario_type: string
  priority: string
  preconditions: string[]
  test_data: string[]
  test_steps: Array<{
    step_number: number
    action: string
    expected_result: string
  }>
  expected_outcome: string
  dependencies_assumptions: string[]
  automation_candidate: string
  notes_open_questions: string[]
}

type GenerationResult = {
  project_product: string
  module_feature: string
  requirement_id_version: string
  scenarios: Scenario[]
}

type JiraSite = {
  id: string
  name: string
  url: string
}

type JiraProject = {
  id: string
  key: string
  name: string
  projectTypeKey?: string
}

type PushResult = {
  project: { key?: string; name?: string }
  created: number
  already_synced: number
  failed: number
  results: Array<{
    scenario_id: string
    status: string
    issue_key?: string
    issue_url?: string
    message?: string
  }>
}

export default function JiraIntegration({
  result,
}: {
  result: GenerationResult
}) {
  const [connected, setConnected] = useState(false)
  const [sites, setSites] = useState<JiraSite[]>([])
  const [selectedSite, setSelectedSite] = useState('')
  const [projects, setProjects] = useState<JiraProject[]>([])
  const [selectedProject, setSelectedProject] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState(result.project_product || '')
  const [newKey, setNewKey] = useState('')
  const [loading, setLoading] = useState(false)
  const [pushing, setPushing] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pushResult, setPushResult] = useState<PushResult | null>(null)

  // Theme colours
  const primary = 'bg-[#A8C9A9] text-[#17291D]'
  const input =
    'w-full rounded-lg border border-[#D6CEB9] bg-[#0B100D] p-3 text-[#F3F0E6] placeholder:text-[#89948A] focus:outline-none focus:ring-2 focus:ring-[#8DA88E]'
  const secondaryButton =
    'inline-flex items-center justify-center gap-2 rounded-lg border border-[#8DA88E] px-4 py-2.5 text-sm font-medium text-[#355743] transition-colors hover:bg-[#DFE5D5] disabled:opacity-50'
  const primaryButton =
    `inline-flex items-center justify-center gap-2 rounded-lg ${primary} px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-[#91B795] disabled:cursor-not-allowed disabled:opacity-50`

  const suggestedKey = useMemo(() => {
    const cleaned = newName
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .replace(/^[^A-Z]+/, '')
      .slice(0, 8)

    return cleaned.length >= 2 ? cleaned : 'SCEN'
  }, [newName])

  const loadStatus = async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch(`${API_URL}/api/jira/status`)
      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Could not read Jira connection status.'
        )
      }

      setConnected(data.connected)
      setSites(data.sites || [])
      setSelectedSite(data.selected_cloud_id || '')

      if (data.connected && data.selected_cloud_id) {
        await loadProjects()
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to contact the backend.'
      )
    } finally {
      setLoading(false)
    }
  }

  const loadProjects = async () => {
    try {
      const response = await fetch(`${API_URL}/api/jira/projects`)
      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          typeof data.detail === 'string'
            ? data.detail
            : 'Could not load Jira projects.'
        )
      }

      setProjects(data)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load Jira projects.'
      )
    }
  }

  useEffect(() => {
    void loadStatus()

    const params = new URLSearchParams(window.location.search)

    if (params.has('jira_error')) {
      setError(
        `Jira connection could not be completed (${params.get(
          'jira_error'
        )}). Please try again.`
      )
      window.history.replaceState({}, '', window.location.pathname)
    } else if (params.has('jira_connected')) {
      setMessage('Jira account connected successfully.')
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  const connect = async () => {
    setError('')
    setMessage('')

    try {
      sessionStorage.setItem(
        'scenarioai_jira_pending_result',
        JSON.stringify(result)
      )

      const response = await fetch(`${API_URL}/api/jira/connect`)
      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Could not start Jira authorization.'
        )
      }

      window.location.assign(data.authorization_url)
    } catch (err) {
      sessionStorage.removeItem('scenarioai_jira_pending_result')

      setError(
        err instanceof Error ? err.message : 'Could not connect Jira.'
      )
    }
  }

  const chooseSite = async (cloudId: string) => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch(`${API_URL}/api/jira/select-site`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cloud_id: cloudId }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Could not select Jira site.')
      }

      setSelectedSite(cloudId)
      setSelectedProject('')

      await loadProjects()
      setMessage('Jira site selected.')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not select Jira site.'
      )
    } finally {
      setLoading(false)
    }
  }

  const createProject = async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch(`${API_URL}/api/jira/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          key: (newKey || suggestedKey).toUpperCase(),
          description: `Test management project created from ScenarioAI for ${result.project_product}.`,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          typeof data.detail === 'string'
            ? data.detail
            : JSON.stringify(data.detail || 'Could not create Jira project.')
        )
      }

      await loadProjects()
      setSelectedProject(String(data.id))
      setShowCreate(false)
      setMessage(`Jira project ${data.key} created successfully.`)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not create Jira project.'
      )
    } finally {
      setLoading(false)
    }
  }

  const pushScenarios = async () => {
    if (!selectedProject) return

    setPushing(true)
    setError('')
    setMessage('')
    setPushResult(null)

    try {
      const response = await fetch(
        `${API_URL}/api/jira/push-scenarios`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            project_id: selectedProject,
            project_product: result.project_product,
            module_feature: result.module_feature,
            requirement_id_version: result.requirement_id_version,
            scenarios: result.scenarios,
          }),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          typeof data.detail === 'string'
            ? data.detail
            : JSON.stringify(data.detail || 'Could not push scenarios to Jira.')
        )
      }

      setPushResult(data)

      setMessage(
        `Jira sync finished: ${data.created} created, ${data.already_synced} already synced, ${data.failed} failed.`
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not push scenarios to Jira.'
      )
    } finally {
      setPushing(false)
    }
  }

  const disconnect = async () => {
    if (
      !window.confirm(
        'Disconnect Jira from ScenarioAI? Existing Jira issues will not be deleted.'
      )
    ) {
      return
    }

    setLoading(true)

    try {
      await fetch(`${API_URL}/api/jira/disconnect`, {
        method: 'DELETE',
      })

      setConnected(false)
      setSites([])
      setProjects([])
      setSelectedSite('')
      setSelectedProject('')
      setPushResult(null)

      setMessage(
        'Jira disconnected. Existing Jira issues remain untouched.'
      )
    } catch {
      setError('Could not disconnect Jira.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="space-y-5 rounded-2xl border border-[#D6CEB9] bg-[#EAE2CE] p-5 text-[#263D32] shadow-sm">

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-[#426B50]">
            <ShieldCheck size={18} />
            Jira Integration
          </div>

          <h3 className="mt-2 text-lg font-semibold text-[#263D32]">
            Send reviewed scenarios to Jira
          </h3>

          <p className="mt-1 text-sm text-[#667568]">
            Choose an existing Jira project or create one for{' '}
            {result.project_product || 'this requirement'}.
          </p>
        </div>

        <button
          onClick={() => void loadStatus()}
          disabled={loading}
          className={secondaryButton}
        >
          <RefreshCw
            size={15}
            className={loading ? 'animate-spin' : ''}
          />
          Refresh
        </button>
      </div>

      {/* Connection */}
      {!connected ? (
        <button onClick={connect} className={primaryButton}>
          <ExternalLink size={16} />
          Connect Jira Cloud
        </button>
      ) : (
        <div className="space-y-5">

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C9D7C4] bg-[#DFE5D5] p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-[#355743]">
              <CheckCircle2 size={18} className="text-[#426B50]" />
              Jira account connected
            </div>

            <button
              onClick={disconnect}
              disabled={loading}
              className="inline-flex items-center gap-2 text-sm font-medium text-[#A33B36] hover:text-[#852D29] disabled:opacity-50"
            >
              <Unplug size={15} />
              Disconnect
            </button>
          </div>

          {/* Jira site selector */}
          {sites.length > 1 && (
            <label className="block space-y-2 text-sm font-medium text-[#426B50]">
              <span>Jira site</span>

              <select
                value={selectedSite}
                onChange={e => void chooseSite(e.target.value)}
                className={input}
              >
                <option value="">Select a Jira site</option>

                {sites.map(site => (
                  <option key={site.id} value={site.id}>
                    {site.name} — {site.url}
                  </option>
                ))}
              </select>
            </label>
          )}

          {selectedSite && (
            <>
              {/* Project selector */}
              <label className="block space-y-2 text-sm font-medium text-[#426B50]">
                <span>Select existing Jira project</span>

                <select
                  value={selectedProject}
                  onChange={e => setSelectedProject(e.target.value)}
                  className={input}
                >
                  <option value="">Choose a project</option>

                  {projects.map(project => (
                    <option key={project.id} value={project.id}>
                      {project.name} ({project.key})
                    </option>
                  ))}
                </select>
              </label>

              {/* Action buttons */}
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => {
                    setShowCreate(v => !v)
                    setNewName(result.project_product || '')
                  }}
                  className={secondaryButton}
                >
                  <FolderPlus size={16} />
                  {showCreate
                    ? 'Cancel new project'
                    : 'Create new Jira project'}
                </button>

                <button
                  onClick={pushScenarios}
                  disabled={!selectedProject || pushing || loading}
                  className={primaryButton}
                >
                  {pushing ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Send size={16} />
                  )}

                  {pushing
                    ? 'Pushing...'
                    : `Push ${result.scenarios.length} scenarios to Jira`}
                </button>
              </div>

              {/* Create project form */}
              {showCreate && (
                <div className="grid gap-4 rounded-xl border border-[#D6CEB9] bg-[#F3EBDD] p-4 sm:grid-cols-2">

                  <label className="space-y-2 text-sm font-medium text-[#426B50]">
                    <span>Project name</span>

                    <input
                      value={newName}
                      onChange={e => setNewName(e.target.value)}
                      className={input}
                      placeholder="Enter project name"
                    />
                  </label>

                  <label className="space-y-2 text-sm font-medium text-[#426B50]">
                    <span>Project key</span>

                    <input
                      value={newKey || suggestedKey}
                      onChange={e =>
                        setNewKey(
                          e.target.value
                            .toUpperCase()
                            .replace(/[^A-Z0-9]/g, '')
                            .slice(0, 10)
                        )
                      }
                      className={input}
                      placeholder="Enter project key"
                    />
                  </label>

                  <p className="sm:col-span-2 text-xs text-[#667568]">
                    Creates a Jira Software project. Your Jira account
                    needs the global Administer Jira permission.
                  </p>

                  <button
                    onClick={createProject}
                    disabled={
                      loading ||
                      newName.trim().length < 2 ||
                      (newKey || suggestedKey).length < 2
                    }
                    className={`${primaryButton} sm:col-span-2`}
                  >
                    {loading ? 'Creating...' : 'Create Jira project'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Success message */}
      {message && (
        <div className="rounded-lg border border-[#BFD3BA] bg-[#DFEBDD] p-3 text-sm font-medium text-[#355743]">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={17} />
            {message}
          </div>
        </div>
      )}

      {/* Error message */}
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-[#E3B8B1] bg-[#F4E1DC] p-3 text-sm text-[#A33B36]">
          <AlertCircle size={17} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      {/* Jira upload results */}
      {pushResult && (
        <div className="space-y-3 rounded-xl border border-[#D6CEB9] bg-[#F3EBDD] p-4">

          <div className="flex items-center gap-2 font-semibold text-[#355743]">
            <CheckCircle2 size={18} />
            Jira upload results
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-[#DFEBDD] p-3 text-center">
              <p className="text-xl font-bold text-[#426B50]">
                {pushResult.created}
              </p>
              <p className="text-xs text-[#667568]">Created</p>
            </div>

            <div className="rounded-lg bg-[#E7E3D5] p-3 text-center">
              <p className="text-xl font-bold text-[#667568]">
                {pushResult.already_synced}
              </p>
              <p className="text-xs text-[#667568]">Already synced</p>
            </div>

            <div className="rounded-lg bg-[#F4E1DC] p-3 text-center">
              <p className="text-xl font-bold text-[#A33B36]">
                {pushResult.failed}
              </p>
              <p className="text-xs text-[#8E514A]">Failed</p>
            </div>
          </div>

          {pushResult.results.map((item, index) => (
            <div
              key={`${item.scenario_id}-${index}`}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D6CEB9] py-3 text-sm last:border-0"
            >
              <span className="font-medium text-[#355743]">
                {item.scenario_id || 'Unknown scenario'}
              </span>

              {item.issue_url ? (
                <a
                  href={item.issue_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#426B50] underline hover:text-[#263D32]"
                >
                  {item.issue_key}
                  <ExternalLink size={13} />
                </a>
              ) : (
                <span
                  className={
                    item.status === 'failed'
                      ? 'text-[#A33B36]'
                      : 'text-[#667568]'
                  }
                >
                  {item.message || item.status}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
