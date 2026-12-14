


import { useMemo, useState } from 'react'
import JiraIntegration from './JiraIntegration'
import {
  UploadCloud, FileText, Sparkles, ShieldCheck, X,
  ChevronDown, ChevronUp, Loader2, AlertCircle,
  CheckCircle2, Download, Pencil, Plus, Trash2,
  Save, AlertTriangle
} from 'lucide-react'

const API_URL = 'http://127.0.0.1:8000'

interface TestStep {
  step_number: number
  action: string
  expected_result: string
}

interface Scenario {
  scenario_id: string
  scenario_title: string
  scenario_description: string
  requirement_id: string
  related_user_story_or_ac: string
  scenario_type: string
  priority: string
  preconditions: string[]
  test_data: string[]
  test_steps: TestStep[]
  expected_outcome: string
  dependencies_assumptions: string[]
  automation_candidate: string
  notes_open_questions: string[]
}

interface SavedProjectSummary {
  project_id: string
  project_product: string
  module_feature: string
  requirement_id_version: string
  status: string
  created_at?: string
  updated_at?: string
}

interface GenerationResult {
  project_product: string
  module_feature: string
  requirement_id_version: string
  scenarios: Scenario[]
  open_questions: string[]
  status: string
}

const priorities = ['Critical', 'High', 'Medium', 'Low']

const automationOptions = ['Yes', 'No', 'To be assessed']

function App() {
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(false)
  const [exportingExcel, setExportingExcel] = useState(false)
const [exportingCSV, setExportingCSV] = useState(false)
const [exportingPDF, setExportingPDF] = useState(false)

const [csvError, setCsvError] = useState('')
  const [pdfError, setPdfError] = useState('')
  const [exportError, setExportError] = useState('')
  const [result, setResult] = useState<GenerationResult | null>(() => {
    try {
      const pending = sessionStorage.getItem('scenarioai_jira_pending_result')
      if (!pending) return null
      sessionStorage.removeItem('scenarioai_jira_pending_result')
      return JSON.parse(pending) as GenerationResult
    } catch {
      sessionStorage.removeItem('scenarioai_jira_pending_result')
      return null
    }
  })
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)

  const [savedProjects, setSavedProjects] = useState<SavedProjectSummary[]>([])
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null)
  const [savingProject, setSavingProject] = useState(false)
  const [loadingProjects, setLoadingProjects] = useState(false)
  const [projectMessage, setProjectMessage] = useState('')
  const [projectError, setProjectError] = useState('')

  const validationErrors = useMemo(() => {
    if (!result) return []

    const errors: string[] = []
    const seenIds = new Set<string>()

    result.scenarios.forEach((scenario, index) => {
      const number = index + 1
      const id = scenario.scenario_id.trim()

      if (!id) {
        errors.push(`Scenario ${number}: Scenario ID is required.`)
      } else if (!/^TS-[A-Z0-9]+-\d{3}$/.test(id)) {
        errors.push(`Scenario ${number}: "${id}" does not match TS-MODULE-001 format.`)
      }

      if (id && seenIds.has(id)) {
        errors.push(`Scenario ${number}: Duplicate scenario ID "${id}".`)
      }

      if (id) seenIds.add(id)

      if (!scenario.scenario_title.trim()) {
        errors.push(`Scenario ${number}: Title is required.`)
      }

      if (!scenario.scenario_description.trim()) {
        errors.push(`Scenario ${number}: Description is required.`)
      }

      if (!scenario.expected_outcome.trim()) {
        errors.push(`Scenario ${number}: Expected outcome is required.`)
      }

      if (!scenario.scenario_type.trim()) {
        errors.push(`Scenario ${number}: Scenario type is required.`)
      }

      if (!priorities.includes(scenario.priority)) {
        errors.push(`Scenario ${number}: Select a valid priority.`)
      }

      if (!automationOptions.includes(scenario.automation_candidate)) {
        errors.push(`Scenario ${number}: Select a valid automation option.`)
      }
    })

    if (result.scenarios.length === 0) {
      errors.push('Add at least one scenario before exporting.')
    }

    return errors
  }, [result])

  // --------------------------------------------------
  // GENERATE SCENARIOS
  // --------------------------------------------------

  const handleGenerate = async () => {
    if (!file) return

    setLoading(true)
    setError('')
    setResult(null)
    setCurrentProjectId(null)
    setProjectMessage('')
    setEditing(null)
    setExpanded(null)

    const formData = new FormData()
    formData.append('file', file)

    try {
      const response = await fetch(`${API_URL}/api/scenarios/generate`, {
        method: 'POST',
        body: formData,
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Scenario generation failed.')
      }

      setResult(data)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to the backend.'
      )
    } finally {
      setLoading(false)
    }
  }

  // --------------------------------------------------
  // UPDATE SCENARIO
  // --------------------------------------------------

  const updateScenario = (
    index: number,
    field: keyof Scenario,
    value: string | string[] | TestStep[]
  ) => {
    setResult(previous => {
      if (!previous) return previous

      return {
        ...previous,
        scenarios: previous.scenarios.map((scenario, i) =>
          i === index ? { ...scenario, [field]: value } : scenario
        ),
      }
    })
  }

  // --------------------------------------------------
  // ADD SCENARIO
  // --------------------------------------------------

  const addScenario = () => {
    if (!result) return

    const moduleCode =
      result.module_feature
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 10) || 'MODULE'

    let nextNumber = result.scenarios.length + 1
    let newId = ''

    do {
      newId = `TS-${moduleCode}-${String(nextNumber).padStart(3, '0')}`
      nextNumber++
    } while (result.scenarios.some(s => s.scenario_id === newId))

    const newScenario: Scenario = {
      scenario_id: newId,
      scenario_title: '',
      scenario_description: '',
      requirement_id: 'Not specified',
      related_user_story_or_ac: 'Not specified',
      scenario_type: 'Positive',
      priority: 'Medium',
      preconditions: [],
      test_data: [],
      test_steps: [],
      expected_outcome: '',
      dependencies_assumptions: [],
      automation_candidate: 'To be assessed',
      notes_open_questions: [],
    }

    setResult({
      ...result,
      scenarios: [...result.scenarios, newScenario],
    })

    setExpanded(newId)
    setEditing(newId)
  }

  // --------------------------------------------------
  // DELETE SCENARIO
  // --------------------------------------------------

  const deleteScenario = (index: number) => {
    if (!result) return

    const scenario = result.scenarios[index]

    if (!window.confirm(`Delete scenario ${scenario.scenario_id}?`)) {
      return
    }

    setResult({
      ...result,
      scenarios: result.scenarios.filter((_, i) => i !== index),
    })

    if (expanded === scenario.scenario_id) setExpanded(null)
    if (editing === scenario.scenario_id) setEditing(null)
  }

  // --------------------------------------------------
  // EXPORT JSON
  // --------------------------------------------------

  const exportJSON = () => {
    if (!result || validationErrors.length > 0) return

    const reviewedResult = {
      ...result,
      status: 'Reviewed',
    }

    const blob = new Blob(
      [JSON.stringify(reviewedResult, null, 2)],
      { type: 'application/json' }
    )

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = 'reviewed-test-scenarios.json'
    link.click()

    URL.revokeObjectURL(url)
  }

  // --------------------------------------------------
  // EXPORT EXCEL
  // --------------------------------------------------

  const exportExcel = async () => {
    if (!result || validationErrors.length > 0 || exportingExcel) return

    setExportingExcel(true)
    setExportError('')

    const reviewedResult = {
      ...result,
      status: 'Reviewed',
    }

    try {
      const response = await fetch(
        `${API_URL}/api/scenarios/export/excel`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(reviewedResult),
        }
      )

      if (!response.ok) {
        let message = 'Excel export failed.'

        try {
          const data = await response.json()
          message = data.detail || message
        } catch {
          // Keep the default error message.
        }

        throw new Error(message)
      }

      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')

      link.href = url
      link.download = 'ScenarioAI-Test-Scenarios.xlsx'

      document.body.appendChild(link)
      link.click()
      link.remove()

      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : 'Unable to download the Excel file.'
      )
    } finally {
      setExportingExcel(false)
    }
  }
  // --------------------------------------------------
// EXPORT CSV
// --------------------------------------------------

const exportCSV = async () => {
  if (!result || validationErrors.length > 0 || exportingCSV) return

  setExportingCSV(true)
  setCsvError('')

  const reviewedResult = {
    ...result,
    status: 'Reviewed',
  }

  try {
    const response = await fetch(
      `${API_URL}/api/scenarios/export/csv`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(reviewedResult),
      }
    )

    if (!response.ok) {
      let message = 'CSV export failed.'
      try {
        const data = await response.json()
        message = data.detail || message
      } catch {
        // Keep default error message.
      }
      throw new Error(message)
    }

    const blob = await response.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = 'ScenarioAI-Test-Scenarios.csv'

    document.body.appendChild(link)
    link.click()
    link.remove()

    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (err) {
    setCsvError(
      err instanceof Error ? err.message : 'Unable to download CSV.'
    )
  } finally {
    setExportingCSV(false)
  }
}

  // --------------------------------------------------
  // EXPORT PDF
  // --------------------------------------------------

  const exportPDF = async () => {
    if (!result || validationErrors.length > 0 || exportingPDF) return

    setExportingPDF(true)
    setPdfError('')

    const reviewedResult = {
      ...result,
      status: 'Reviewed',
    }

    try {
      const response = await fetch(
        `${API_URL}/api/scenarios/export/pdf`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(reviewedResult),
        }
      )

      if (!response.ok) {
        let message = 'PDF export failed.'

        try {
          const data = await response.json()
          message = data.detail || message
        } catch {
          // Keep default error message.
        }

        throw new Error(message)
      }

      const blob = await response.blob()
      const url = URL.createObjectURL(blob)

      const link = document.createElement('a')
      link.href = url
      link.download = 'ScenarioAI-Test-Scenarios.pdf'

      document.body.appendChild(link)
      link.click()
      link.remove()

      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : 'Unable to download the PDF file.'
      )
    } finally {
      setExportingPDF(false)
    }
  }

  // --------------------------------------------------
  // SAVE OR UPDATE PROJECT
  // --------------------------------------------------

  const saveProject = async () => {
    if (!result || validationErrors.length > 0 || savingProject) return

    setSavingProject(true)
    setProjectError('')
    setProjectMessage('')

    try {
      const response = await fetch(
        currentProjectId
          ? `${API_URL}/api/projects/${currentProjectId}`
          : `${API_URL}/api/projects`,
        {
          method: currentProjectId ? 'PUT' : 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(result),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Could not save project.')
      }

      if (data.project_id) {
        setCurrentProjectId(data.project_id)
      }

      setProjectMessage(
        currentProjectId
          ? 'Project updated in MongoDB.'
          : 'Project saved to MongoDB.'
      )

      await loadSavedProjects()
    } catch (err) {
      setProjectError(
        err instanceof Error
          ? err.message
          : 'Unable to save project.'
      )
    } finally {
      setSavingProject(false)
    }
  }

  // --------------------------------------------------
  // LOAD ALL SAVED PROJECTS
  // --------------------------------------------------

  const loadSavedProjects = async () => {
    setLoadingProjects(true)
    setProjectError('')

    try {
      const response = await fetch(`${API_URL}/api/projects`)
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Could not load saved projects.')
      }

      setSavedProjects(data)
    } catch (err) {
      setProjectError(
        err instanceof Error
          ? err.message
          : 'Unable to load projects.'
      )
    } finally {
      setLoadingProjects(false)
    }
  }

  // --------------------------------------------------
  // OPEN SAVED PROJECT
  // --------------------------------------------------

  const openSavedProject = async (projectId: string) => {
    setProjectError('')

    try {
      const response = await fetch(
        `${API_URL}/api/projects/${projectId}`
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Could not open project.')
      }

      setResult({
        project_product: data.project_product,
        module_feature: data.module_feature,
        requirement_id_version: data.requirement_id_version,
        scenarios: data.scenarios,
        open_questions: data.open_questions,
        status: data.status,
      })

      setCurrentProjectId(projectId)
      setExpanded(null)
      setEditing(null)
      setProjectMessage('Saved project loaded.')

      window.scrollTo({
        top: 0,
        behavior: 'smooth',
      })
    } catch (err) {
      setProjectError(
        err instanceof Error
          ? err.message
          : 'Unable to open project.'
      )
    }
  }

  // --------------------------------------------------
  // DELETE SAVED PROJECT
  // --------------------------------------------------

  const removeSavedProject = async (projectId: string) => {
    if (!window.confirm('Delete this saved project permanently?')) return

    setProjectError('')

    try {
      const response = await fetch(
        `${API_URL}/api/projects/${projectId}`,
        {
          method: 'DELETE',
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Could not delete project.')
      }

      if (currentProjectId === projectId) {
        setCurrentProjectId(null)
      }

      setProjectMessage('Project deleted from MongoDB.')

      await loadSavedProjects()
    } catch (err) {
      setProjectError(
        err instanceof Error
          ? err.message
          : 'Unable to delete project.'
      )
    }
  }

  // --------------------------------------------------
  // UI HELPERS
  // --------------------------------------------------

  const priorityColor = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case 'critical':
        return 'text-red-400 bg-red-400/10'
      case 'high':
        return 'text-orange-400 bg-orange-400/10'
      case 'medium':
        return 'text-yellow-400 bg-yellow-400/10'
      default:
        return 'text-[#a3c9a8] bg-[#a3c9a8]/10'
    }
  }

  const fieldClass =
    'w-full bg-[#0b100d] border border-[#344638] rounded-lg px-3 py-2.5 text-sm text-[#e8eee9] outline-none focus:border-[#a3c9a8]'

  const labelClass =
    'block text-xs text-[#a3c9a8] font-medium mb-2'

  const inputField = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    multiline = false
  ) => (
    <div>
      <label className={labelClass}>{label}</label>

      {multiline ? (
        <textarea
          className={`${fieldClass} min-h-24 resize-y`}
          value={value}
          onChange={event => onChange(event.target.value)}
        />
      ) : (
        <input
          className={fieldClass}
          value={value}
          onChange={event => onChange(event.target.value)}
        />
      )}
    </div>
  )

  const arrayField = (
    label: string,
    values: string[],
    onChange: (values: string[]) => void
  ) => (
    <div>
      <label className={labelClass}>{label}</label>

      <textarea
        className={`${fieldClass} min-h-24 resize-y`}
        value={values.join('\n')}
        placeholder="Enter one item per line"
        onChange={event =>
          onChange(
            event.target.value
              .split('\n')
              .filter((item, index, arr) =>
                item.trim() !== '' || index < arr.length - 1
              )
          )
        }
      />

      <p className="text-xs text-[#68796d] mt-1">
        Enter each item on a separate line.
      </p>
    </div>
  )

  // --------------------------------------------------
  // MAIN UI
  // --------------------------------------------------

  return (
    <main className="min-h-screen bg-[#F5F0E6] text-[#26352B] px-6 py-10">
      <div className="max-w-5xl mx-auto">

        <header className="flex items-center gap-3 mb-16">
          <div className="bg-[#a3c9a8] text-[#101810] p-2 rounded-lg">
            <ShieldCheck size={25} />
          </div>

          <div>
            <h1 className="text-lg font-bold">ScenarioAI</h1>
            <p className="text-xs text-[#829487]">
              AI Test Scenario Generator
            </p>
          </div>
        </header>

        <section className="text-center mb-12">
          <div className="inline-flex items-center gap-2 text-sm text-[#a3c9a8] border border-[#344638] rounded-full px-4 py-2 mb-6">
            <Sparkles size={15} />
            AI-powered test design
          </div>

          <h2 className="text-4xl md:text-5xl font-semibold tracking-tight">
            Generate Test Scenarios
          </h2>

          <p className="text-[#9aaa9e] mt-5 max-w-2xl mx-auto leading-7">
            Transform software requirements into structured,
            high-quality test scenarios using AI.
          </p>
        </section>

        {/* DOCUMENT UPLOAD */}

        <section className="bg-[#E8DFCF] border border-[#D6C8B3] text-[#26352B] rounded-2xl p-6 md:p-9">
          <h3 className="text-xl font-semibold">
            Upload Requirements
          </h3>

          <p className="text-sm text-[#829487] mt-2 mb-7">
            Upload your requirements document to begin scenario generation.
          </p>

          <label className="border-2 border-dashed border-[#344638] rounded-xl min-h-56 flex flex-col items-center justify-center text-center p-8 cursor-pointer">
            <div className="bg-[#1b2b20] p-4 rounded-full mb-4">
              <UploadCloud size={30} className="text-[#a3c9a8]" />
            </div>

            <span className="font-medium">
              Click to upload your document
            </span>

            <span className="text-sm text-[#829487] mt-2">
              PDF, DOCX or TXT · Maximum 10 MB
            </span>

            <input
              type="file"
              accept=".pdf,.docx,.txt"
              className="hidden"
              onChange={event => {
                setFile(event.target.files?.[0] ?? null)
                setResult(null)
                setCurrentProjectId(null)
                setProjectMessage('')
                setError('')
              }}
            />
          </label>

     
{file && (
  <div
    className="flex items-center justify-between rounded-lg p-4 mt-5"
    style={{
      backgroundColor: '#E8DFCF',
      border: '1px solid #D6C8B3',
      color: '#26352B',
    }}
  >
    <div className="flex items-center gap-3 min-w-0">
      <FileText
        className="shrink-0"
        style={{ color: '#315B3B' }}
      />

      <div className="min-w-0">
        <p
          className="text-sm truncate font-medium"
          style={{ color: '#26352B' }}
        >
          {file.name}
        </p>

        <p
          className="text-xs"
          style={{ color: '#625C50' }}
        >
          {(file.size / 1024 / 1024).toFixed(2)} MB
        </p>
      </div>
    </div>

    <button
      onClick={() => {
        setFile(null)
        setResult(null)
        setCurrentProjectId(null)
        setError('')
      }}
      className="p-2 shrink-0"
      style={{ color: '#625C50' }}
      aria-label="Remove selected file"
    >
      <X size={18} />
    </button>
  </div>
)}


          {error && (
            <div className="mt-5 p-4 rounded-lg bg-red-400/10 border border-red-400/20 flex gap-3 text-red-300 text-sm">
              <AlertCircle size={20} className="shrink-0" />
              {error}
            </div>
          )}

          <button
            onClick={handleGenerate}
            disabled={!file || loading}
            className="w-full mt-7 bg-[#a3c9a8] text-[#101810] font-semibold rounded-lg py-4 disabled:opacity-40 flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 size={19} className="animate-spin" />
                Generating scenarios...
              </>
            ) : (
              <>
                <Sparkles size={18} />
                Generate Test Scenarios
              </>
            )}
          </button>
        </section>

        {/* SAVED PROJECTS */}

        <section className="mt-8 bg-[#E8DFCF] border border-[#D6C8B3] rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold">
                Saved Projects
              </h3>

              <p className="text-sm text-[#829487] mt-1">
                Store and reopen your projects using MongoDB.
              </p>
            </div>

            <button
              onClick={loadSavedProjects}
              disabled={loadingProjects}
              className="border border-[#344638] text-[#a3c9a8] px-4 py-2 rounded-lg text-sm disabled:opacity-50"
            >
              {loadingProjects ? 'Loading...' : 'Load Saved Projects'}
            </button>
          </div>

          {projectMessage && (
            <p className="text-sm text-[#a3c9a8] mt-3">
              {projectMessage}
            </p>
          )}

          {projectError && (
            <p className="text-sm text-red-400 mt-3">
              {projectError}
            </p>
          )}

          {savedProjects.length > 0 ? (
            <div className="mt-4 space-y-2">
              {savedProjects.map(project => (
                <div
                  key={project.project_id}
                  className="flex flex-wrap items-center justify-between gap-3 border border-[#26352b] rounded-lg p-3"
                >
                  <button
                    onClick={() => openSavedProject(project.project_id)}
                    className="text-left flex-1 min-w-0"
                  >
                    <p className="font-medium truncate">
                      {project.project_product || 'Untitled project'}
                    </p>

                    <p className="text-xs text-[#829487] mt-1">
                      {project.module_feature} · {project.requirement_id_version}
                    </p>
                  </button>

                  <button
                    onClick={() => removeSavedProject(project.project_id)}
                    className="text-red-400 p-2"
                    aria-label="Delete saved project"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#829487] mt-4">
              No saved projects loaded. Click "Load Saved Projects" to check MongoDB.
            </p>
          )}
        </section>

        {/* GENERATED RESULTS */}

        {result && (
          <section className="mt-12 space-y-6">

            <div className="flex flex-wrap justify-between items-center gap-4">
              <div>
                <div className="flex items-center gap-2 text-[#a3c9a8] text-sm">
                  <CheckCircle2 size={17} />
                  Generation completed
                </div>

                <h2 className="text-2xl font-semibold mt-2">
                  Generated Scenarios
                </h2>
              </div>

              <div className="flex flex-wrap gap-3">

                <button
                  onClick={saveProject}
                  disabled={validationErrors.length > 0 || savingProject}
                  className="flex items-center gap-2 bg-[#a3c9a8] text-[#101810] px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-40"
                >
                  {savingProject ? (
                    <>
                      <Loader2 size={17} className="animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save size={17} />
                      {currentProjectId ? 'Update Project' : 'Save Project'}
                    </>
                  )}
                </button>

                <button
                  onClick={exportJSON}
                  disabled={validationErrors.length > 0}
                  className="flex items-center gap-2 border border-[#344638] px-4 py-2 rounded-lg text-sm disabled:opacity-40"
                >
                  <Download size={17} />
                  Export JSON
                </button>

                <button
                  onClick={exportExcel}
                  disabled={validationErrors.length > 0 || exportingExcel}
                  className="flex items-center gap-2 bg-[#a3c9a8] text-[#101810] px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-40 cursor-pointer"
                >
                  {exportingExcel ? (
                    <>
                      <Loader2 size={17} className="animate-spin" />
                      Exporting Excel...
                    </>
                  ) : (
                    <>
                      <Download size={17} />
                      Export Excel
                    </>
                  )}
                </button>
                  <button
  onClick={exportCSV}
  disabled={validationErrors.length > 0 || exportingCSV}
  className="flex items-center gap-2 border border-[#B9AA91] text-[#315B3B] px-4 py-2 rounded-lg text-sm disabled:opacity-40 cursor-pointer"
>
  {exportingCSV ? (
    <>
      <Loader2 size={17} className="animate-spin" />
      Exporting CSV...
    </>
  ) : (
    <>
      <Download size={17} />
      Export CSV
    </>
  )}
</button>
                <button
                  onClick={exportPDF}
                  disabled={validationErrors.length > 0 || exportingPDF}
                  className="flex items-center gap-2 border border-[#344638] text-[#a3c9a8] px-4 py-2 rounded-lg text-sm disabled:opacity-40 cursor-pointer"
                >
                  {exportingPDF ? (
                    <>
                      <Loader2 size={17} className="animate-spin" />
                      Exporting PDF...
                    </>
                  ) : (
                    <>
                      <Download size={17} />
                      Export PDF
                    </>
                  )}
                </button>
              </div>
            </div>

            <JiraIntegration result={result} />

            {pdfError && (
              <p className="text-sm text-red-400 mt-3">
                {pdfError}
              </p>
            )}

            {exportError && (
              <p className="text-sm text-red-400 mt-3">
                {exportError}
              </p>
            )}
            {csvError && (
  <p className="text-sm text-red-400 mt-3">
    {csvError}
  </p>
)}

<div
  className="rounded-xl p-5"
  style={{
    backgroundColor: '#E8DFCF',
    border: '1px solid #D6C8B3',
    color: '#26352B',
  }}
>
  <p
    className="text-lg font-semibold"
    style={{ color: '#26352B' }}
  >
    {result.project_product}
  </p>

  <p
    className="text-sm mt-1"
    style={{ color: '#625C50' }}
  >
    Module: {result.module_feature}
  </p>

  <p
    className="text-xs mt-2"
    style={{ color: '#625C50' }}
  >
    Requirement: {result.requirement_id_version}
  </p>

  <p
    className="text-sm mt-4 font-medium"
    style={{ color: '#315B3B' }}
  >
    {result.scenarios.length} scenarios
  </p>
</div>


            <div className="flex flex-wrap justify-between items-center gap-3">
              <p className="text-sm text-[#9aaa9e]">
                Review and edit your generated scenarios below.
              </p>

              <button
                onClick={addScenario}
                className="flex items-center gap-2 bg-[#a3c9a8] text-[#101810] px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
              >
                <Plus size={17} />
                Add Scenario
              </button>
            </div>

            
{/* SCENARIO CARDS */}

{result.scenarios.map((scenario, index) => {
  const isExpanded = expanded === scenario.scenario_id
  const isEditing = editing === scenario.scenario_id

  return (
    <article
      key={`${scenario.scenario_id}-${index}`}
      className="rounded-xl overflow-hidden"
      style={{
        backgroundColor: '#E8DFCF',
        border: '1px solid #D6C8B3',
        color: '#26352B',
      }}
    >
      <div className="flex items-start justify-between gap-3 p-5">
        <button
          onClick={() =>
            setExpanded(isExpanded ? null : scenario.scenario_id)
          }
          className="flex-1 min-w-0 text-left cursor-pointer"
        >
          <p className="text-xs text-[#315B3B] mb-2">
            {scenario.scenario_id || 'Missing ID'}
          </p>

          <h3 className="font-semibold text-[#26352B]">
            {scenario.scenario_title || 'Untitled scenario'}
          </h3>

          <div className="flex flex-wrap gap-2 mt-3">
            <span className={`text-xs px-3 py-1 rounded-full ${priorityColor(scenario.priority)}`}>
              {scenario.priority}
            </span>

            <span className="text-xs px-3 py-1 rounded-full bg-[#D6C8B3] text-[#26352B] cursor-pointer">
              {scenario.scenario_type}
            </span>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => {
              setExpanded(scenario.scenario_id)
              setEditing(isEditing ? null : scenario.scenario_id)
            }}
            className="text-[#315B3B] p-2 cursor-pointer"
            aria-label="Edit scenario"
          >
            <Pencil size={17} />
          </button>

          <button
            onClick={() => deleteScenario(index)}
            className="text-red-800 p-2 cursor-pointer"
            aria-label="Delete scenario"
          >
            <Trash2 size={17} />
          </button>

          <button
            onClick={() =>
              setExpanded(isExpanded ? null : scenario.scenario_id)
            }
            className="text-[#315B3B] p-2 cursor-pointer"
            aria-label="Expand scenario"
          >
            {isExpanded ? <ChevronUp /> : <ChevronDown />}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div
          className="border-t p-5 space-y-5 text-sm"
          style={{
            backgroundColor: '#E8DFCF',
            borderColor: '#D6C8B3',
            color: '#26352B',
          }}
        >
          {isEditing ? (
            <>
              <div className="flex justify-between items-center">
                <p className="text-[#315B3B] font-semibold">
                  Edit Scenario
                </p>

                <button
                  onClick={() => setEditing(null)}
                  className="flex items-center gap-2 text-[#315B3B]"
                >
                  <Save size={16} />
                  Done
                </button>
              </div>

              {inputField(
                'Scenario ID',
                scenario.scenario_id,
                value => updateScenario(index, 'scenario_id', value)
              )}

              {inputField(
                'Scenario Title',
                scenario.scenario_title,
                value => updateScenario(index, 'scenario_title', value)
              )}

              {inputField(
                'Scenario Description',
                scenario.scenario_description,
                value => updateScenario(index, 'scenario_description', value),
                true
              )}

              {inputField(
                'Requirement ID',
                scenario.requirement_id,
                value => updateScenario(index, 'requirement_id', value)
              )}

              {inputField(
                'Related User Story / AC',
                scenario.related_user_story_or_ac,
                value => updateScenario(index, 'related_user_story_or_ac', value),
                true
              )}

              {inputField(
                'Expected Outcome',
                scenario.expected_outcome,
                value => updateScenario(index, 'expected_outcome', value),
                true
              )}

              {arrayField(
                'Preconditions',
                scenario.preconditions,
                value => updateScenario(index, 'preconditions', value)
              )}

              {arrayField(
                'Test Data',
                scenario.test_data,
                value => updateScenario(index, 'test_data', value)
              )}

              <div className="space-y-3 rounded-xl border border-[#344638] p-4">
                <div className="flex items-center justify-between gap-2">
                  <strong>Executable Test Steps</strong>
                  <button
                    type="button"
                    onClick={() => updateScenario(index, 'test_steps', [...(scenario.test_steps || []), { step_number: (scenario.test_steps || []).length + 1, action: '', expected_result: '' }])}
                    className="rounded-lg border border-[#607b65] px-3 py-1.5 text-sm text-[#315B3B]"
                  >Add step</button>
                </div>
                {(scenario.test_steps || []).length === 0 && <p className="text-sm text-[#6b7c70]">No test steps generated. Add steps before sending this scenario to QA.</p>}
                {(scenario.test_steps || []).map((step, stepIndex) => (
                  <div key={stepIndex} className="grid gap-2 rounded-lg bg-[#f3f6f3] p-3 sm:grid-cols-[44px_1fr_1fr_auto]">
                    <div className="pt-2 text-sm font-semibold">{stepIndex + 1}.</div>
                    <label className="space-y-1 text-sm"><span>Tester action</span><textarea value={step.action} onChange={e => updateScenario(index, 'test_steps', (scenario.test_steps || []).map((item, i) => i === stepIndex ? { ...item, step_number: stepIndex + 1, action: e.target.value } : { ...item, step_number: i + 1 }))} rows={3} className="w-full rounded-lg border border-[#cbd8ce] bg-white p-2 text-[#18251c]" /></label>
                    <label className="space-y-1 text-sm"><span>Expected result</span><textarea value={step.expected_result} onChange={e => updateScenario(index, 'test_steps', (scenario.test_steps || []).map((item, i) => i === stepIndex ? { ...item, step_number: stepIndex + 1, expected_result: e.target.value } : { ...item, step_number: i + 1 }))} rows={3} className="w-full rounded-lg border border-[#cbd8ce] bg-white p-2 text-[#18251c]" /></label>
                    <button type="button" onClick={() => updateScenario(index, 'test_steps', (scenario.test_steps || []).filter((_, i) => i !== stepIndex).map((item, i) => ({ ...item, step_number: i + 1 })))} className="self-start rounded-lg px-2 py-1 text-sm text-red-700">Remove</button>
                  </div>
                ))}
              </div>

              {arrayField(
                'Dependencies / Assumptions',
                scenario.dependencies_assumptions,
                value => updateScenario(index, 'dependencies_assumptions', value)
              )}

              {arrayField(
                'Notes / Open Questions',
                scenario.notes_open_questions,
                value => updateScenario(index, 'notes_open_questions', value)
              )}
            </>
          ) : (
            <>
              <p><strong>Scenario Description:</strong> {scenario.scenario_description}</p>
              <p><strong>Requirement ID:</strong> {scenario.requirement_id}</p>
              <p><strong>Related User Story / AC:</strong> {scenario.related_user_story_or_ac}</p>
              <p><strong>Expected Outcome:</strong> {scenario.expected_outcome}</p>

              <div className="space-y-2">
                <strong>Test Steps:</strong>
                {(scenario.test_steps || []).length ? (scenario.test_steps || []).map((step, stepIndex) => (
                  <div key={stepIndex} className="rounded-lg border border-[#d5dfd7] p-3">
                    <p className="font-semibold">Step {step.step_number || stepIndex + 1}: {step.action}</p>
                    <p className="mt-1 text-sm"><strong>Expected result:</strong> {step.expected_result}</p>
                  </div>
                )) : <p className="text-sm text-[#6b7c70]">No test steps provided.</p>}
              </div>

              <div>
                <strong>Preconditions:</strong>
                <ul className="list-disc pl-5 mt-1">
                  {scenario.preconditions.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>

              <div>
                <strong>Test Data:</strong>
                <ul className="list-disc pl-5 mt-1">
                  {scenario.test_data.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>

              <div>
                <strong>Dependencies / Assumptions:</strong>
                <ul className="list-disc pl-5 mt-1">
                  {scenario.dependencies_assumptions.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>

              <div>
                <strong>Notes / Open Questions:</strong>
                <ul className="list-disc pl-5 mt-1">
                  {scenario.notes_open_questions.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      )}
    </article>
  )
})}


           
{/* OPEN QUESTIONS */}

<div
  className="rounded-xl p-6 mb-8"
  style={{
    backgroundColor: '#E8DFCF',
    border: '1px solid #D6C8B3',
    color: '#26352B',
  }}
>
  <h3 className="text-lg font-semibold mb-5" style={{ color: '#26352B' }}>
    Open Questions ({result.open_questions.length})
  </h3>

  {result.open_questions.length > 0 ? (
    <ul className="list-disc pl-5 space-y-3 text-sm">
      {result.open_questions.map((question, i) => (
        <li key={i} style={{ color: '#4B5148' }}>
          {question}
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-sm" style={{ color: '#625C50' }}>
      No open questions identified.
    </p>
  )}
</div>

{/* VALIDATION */}

<div
  className="rounded-xl p-6"
  style={{
    backgroundColor: '#E8DFCF',
    border: '1px solid #D6C8B3',
    color: '#26352B',
  }}
>
  <div className="flex items-center gap-2 mb-4">
    {validationErrors.length === 0 ? (
      <CheckCircle2 style={{ color: '#315B3B' }} size={20} />
    ) : (
      <AlertTriangle style={{ color: '#A16207' }} size={20} />
    )}

    <h3 className="text-lg font-semibold" style={{ color: '#26352B' }}>
      Review Validation
    </h3>
  </div>

  {validationErrors.length === 0 ? (
    <p className="text-sm" style={{ color: '#315B3B' }}>
      All required fields and scenario IDs are valid. Your scenarios are ready to export.
    </p>
  ) : (
    <>
      <p className="text-sm mb-3" style={{ color: '#854D0E' }}>
        {validationErrors.length} issue(s) need your attention:
      </p>

      <ul className="list-disc pl-5 space-y-2 text-sm" style={{ color: '#4B5148' }}>
        {validationErrors.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </>
  )}
</div>



          </section>
        )}

        <footer className="text-center text-xs text-[#68796d] mt-16">
          ScenarioAI · AI-Assisted Test Scenario Design
        </footer>
      </div>
    </main>
  )
}

export default App
