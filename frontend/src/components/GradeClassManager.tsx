import { useCallback, useEffect, useRef, useState } from "react"
import type { FormEvent } from "react"
import {
  createCloudClass,
  createCloudGrade,
  deleteCloudClass,
  deleteCloudGrade,
  fetchCloudConfiguration,
} from "../services/api"
import type { CloudSchoolConfiguration } from "../services/api"

export default function GradeClassManager() {
  const [configuration, setConfiguration] =
    useState<CloudSchoolConfiguration>({
      grades: [],
      classes: [],
    })
  const [gradeName, setGradeName] = useState("")
  const [selectedGrade, setSelectedGrade] = useState("")
  const [section, setSection] = useState("")
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const mountedRef = useRef(true)

  const loadConfiguration = useCallback(async () => {
    try {
      const result = await fetchCloudConfiguration()
      if (!mountedRef.current) return
      setConfiguration(result)
      setError("")
    } catch (err) {
      if (!mountedRef.current) return
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load school configuration."
      )
    } finally {
      if (mountedRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    void loadConfiguration()
    return () => {
      mountedRef.current = false
    }
  }, [loadConfiguration])

  async function runAction(
    action: () => Promise<unknown>,
    successMessage: string
  ) {
    if (busy) return false
    setBusy(true)
    setError("")
    setMessage("")
    try {
      await action()
      await loadConfiguration()
      if (mountedRef.current) {
        setMessage(successMessage)
      }
      return true
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : "Operation failed.")
      }
      return false
    } finally {
      if (mountedRef.current) {
        setBusy(false)
      }
    }
  }

  async function handleAddGrade(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = gradeName.trim()
    if (!name) return

    const duplicate = configuration.grades.some(
      (grade) => grade.name.trim().toLowerCase() === name.toLowerCase()
    )
    if (duplicate) {
      setError(`Grade "${name}" already exists.`)
      setMessage("")
      return
    }

    const success = await runAction(
      () => createCloudGrade(name),
      "Grade added successfully."
    )
    if (success) setGradeName("")
  }

  async function handleAddClass(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const division = section.trim()
    if (!selectedGrade || !division) return

    const duplicate = configuration.classes.some(
      (schoolClass) =>
        schoolClass.grade_id === selectedGrade &&
        schoolClass.section.trim().toLowerCase() === division.toLowerCase()
    )
    if (duplicate) {
      const gradeLabel =
        configuration.grades.find((g) => g.id === selectedGrade)?.name ??
        "selected grade"
      setError(`Class "${gradeLabel} ${division}" already exists.`)
      setMessage("")
      return
    }

    const success = await runAction(
      () => createCloudClass(selectedGrade, division),
      "Class added successfully."
    )
    if (success) setSection("")
  }

  async function handleDeleteGrade(id: string, name: string) {
    if (!window.confirm(`Delete ${name}?`)) return
    const success = await runAction(
      () => deleteCloudGrade(id),
      "Grade deleted successfully."
    )
    if (success && selectedGrade === id) {
      setSelectedGrade("")
    }
  }

  async function handleDeleteClass(id: string, name: string) {
    if (
      !window.confirm(
        `Delete class ${name}?\n\nExisting timetable and relief history records referencing "${name}" will remain preserved.`
      )
    ) {
      return
    }
    await runAction(
      () => deleteCloudClass(id),
      "Class deleted successfully."
    )
  }

  return (
    <section className="space-y-5 rounded-xl border border-slate-700 bg-slate-800 p-5">
      <div>
        <h2 className="text-lg font-semibold text-cyan-400">
          School Grades &amp; Classes
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          Manage school grades and class divisions.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg bg-red-950 p-3 text-sm text-red-300"
        >
          {error}
        </p>
      )}
      {message && (
        <p
          role="status"
          className="rounded-lg bg-green-950 p-3 text-sm text-green-300"
        >
          {message}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-slate-400">
          Loading grades and classes...
        </p>
      ) : (
        <>
          <form
            onSubmit={(event) => {
              void handleAddGrade(event)
            }}
            className="grid gap-3 sm:grid-cols-2"
          >
            <div>
              <label
                htmlFor="new-grade"
                className="mb-2 block text-sm text-slate-300"
              >
                New Grade
              </label>
              <input
                id="new-grade"
                value={gradeName}
                onChange={(e) => setGradeName(e.target.value)}
                placeholder="Grade 6"
                disabled={busy}
                className="w-full rounded-lg border border-slate-600 bg-slate-900 p-3 text-white"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy || !gradeName.trim()}
                className="rounded-lg bg-cyan-600 px-4 py-3 font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
              >
                Add Grade
              </button>
            </div>
          </form>

          <form
            onSubmit={(event) => {
              void handleAddClass(event)
            }}
            className="grid gap-3 sm:grid-cols-3"
          >
            <div>
              <label
                htmlFor="class-grade"
                className="mb-2 block text-sm text-slate-300"
              >
                Grade
              </label>
              <select
                id="class-grade"
                value={selectedGrade}
                onChange={(e) => setSelectedGrade(e.target.value)}
                disabled={busy}
                className="w-full rounded-lg border border-slate-600 bg-slate-900 p-3 text-white"
              >
                <option value="">Select grade</option>
                {configuration.grades.map((grade) => (
                  <option key={grade.id} value={grade.id}>
                    {grade.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="class-division"
                className="mb-2 block text-sm text-slate-300"
              >
                Division
              </label>
              <input
                id="class-division"
                value={section}
                onChange={(e) => setSection(e.target.value)}
                placeholder="A"
                disabled={busy}
                className="w-full rounded-lg border border-slate-600 bg-slate-900 p-3 text-white"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy || !selectedGrade || !section.trim()}
                className="rounded-lg bg-cyan-600 px-4 py-3 font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
              >
                Add Class
              </button>
            </div>
          </form>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-lg bg-slate-900 p-4">
              <h3 className="mb-3 font-semibold text-white">
                Grades ({configuration.grades.length})
              </h3>
              <div className="space-y-2">
                {configuration.grades.map((grade) => (
                  <div
                    key={grade.id}
                    className="flex items-center justify-between gap-3 rounded-lg bg-slate-800 p-3"
                  >
                    <span className="text-sm text-slate-200">
                      {grade.name}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteGrade(grade.id, grade.name)}
                      className="text-sm text-red-400 hover:text-red-300 disabled:opacity-40"
                    >
                      Delete
                    </button>
                  </div>
                ))}
                {configuration.grades.length === 0 && (
                  <p className="text-sm text-slate-500">
                    No grades added yet.
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-lg bg-slate-900 p-4">
              <h3 className="mb-3 font-semibold text-white">
                Classes ({configuration.classes.length})
              </h3>
              <div className="space-y-2">
                {configuration.classes.map((schoolClass) => {
                  const grade = configuration.grades.find(
                    (item) => item.id === schoolClass.grade_id
                  )
                  const name = `${grade?.name ?? "Grade"} ${schoolClass.section}`
                  return (
                    <div
                      key={schoolClass.id}
                      className="flex items-center justify-between gap-3 rounded-lg bg-slate-800 p-3"
                    >
                      <span className="text-sm text-slate-200">{name}</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleDeleteClass(schoolClass.id, name)
                        }
                        className="text-sm text-red-400 hover:text-red-300 disabled:opacity-40"
                      >
                        Delete
                      </button>
                    </div>
                  )
                })}
                {configuration.classes.length === 0 && (
                  <p className="text-sm text-slate-500">
                    No classes added yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  )
}