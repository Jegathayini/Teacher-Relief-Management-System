import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react"
import type { Dispatch, ReactNode, SetStateAction } from "react"
import { supabase } from "../lib/supabase"
import {
  fetchCloudTeachers,
  fetchSchoolConfiguration,
  fetchSchoolName,
  fetchSchoolReliefCounts,
  fetchTeacherDeactivations,
  fetchTeacherUnavailabilities,
  fetchTimetables,
} from "../services/api"
import type { SchoolConfiguration } from "../services/api"
import type {
  Teacher,
  TeacherDeactivation,
  TeacherUnavailability,
  TimetableEntry,
} from "../types"

export type CoreDataSnapshot = {
  teachers: Teacher[]
  timetables: TimetableEntry[]
  schoolConfig: SchoolConfiguration
  unavailabilities: TeacherUnavailability[]
  deactivations: TeacherDeactivation[]
  lifetimeCounts: Record<string, number>
  schoolName: string
}

type SchoolDataContextValue = CoreDataSnapshot & {
  loading: boolean
  connected: boolean
  error: string
  setTeachers: Dispatch<SetStateAction<Teacher[]>>
  setTimetables: Dispatch<SetStateAction<TimetableEntry[]>>
  setSchoolConfig: Dispatch<SetStateAction<SchoolConfiguration>>
  setUnavailabilities: Dispatch<SetStateAction<TeacherUnavailability[]>>
  setDeactivations: Dispatch<SetStateAction<TeacherDeactivation[]>>
  setLifetimeCounts: Dispatch<SetStateAction<Record<string, number>>>
  refreshCoreData: (force?: boolean) => Promise<CoreDataSnapshot>
}

const EMPTY_CONFIG: SchoolConfiguration = { grades: [], classes: [] }

const SchoolDataContext = createContext<SchoolDataContextValue | null>(null)

export function SchoolDataProvider({ children }: { children: ReactNode }) {
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [timetables, setTimetables] = useState<TimetableEntry[]>([])
  const [schoolConfig, setSchoolConfig] =
    useState<SchoolConfiguration>(EMPTY_CONFIG)
  const [unavailabilities, setUnavailabilities] = useState<
    TeacherUnavailability[]
  >([])
  const [deactivations, setDeactivations] = useState<TeacherDeactivation[]>([])
  const [lifetimeCounts, setLifetimeCounts] = useState<Record<string, number>>(
    {}
  )
  const [schoolName, setSchoolName] = useState("School Administration")
  const [loading, setLoading] = useState(true)
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState("")

  const loadedRef = useRef(false)
  const inflightRef = useRef<Promise<CoreDataSnapshot> | null>(null)
  const snapshotRef = useRef<CoreDataSnapshot>({
    teachers: [],
    timetables: [],
    schoolConfig: EMPTY_CONFIG,
    unavailabilities: [],
    deactivations: [],
    lifetimeCounts: {},
    schoolName: "School Administration",
  })

  useEffect(() => {
    snapshotRef.current = {
      teachers,
      timetables,
      schoolConfig,
      unavailabilities,
      deactivations,
      lifetimeCounts,
      schoolName,
    }
  }, [
    teachers,
    timetables,
    schoolConfig,
    unavailabilities,
    deactivations,
    lifetimeCounts,
    schoolName,
  ])

  const refreshCoreData = useCallback(
    async (force = false): Promise<CoreDataSnapshot> => {
      if (!force && loadedRef.current) {
        return snapshotRef.current
      }
      if (inflightRef.current) {
        return inflightRef.current
      }

      if (!loadedRef.current) {
        setLoading(true)
      }

      const promise = (async (): Promise<CoreDataSnapshot> => {
        try {
          const [
            loadedTeachers,
            loadedTimetables,
            loadedConfig,
            loadedUnavailabilities,
            loadedDeactivations,
            loadedCounts,
            loadedSchoolName,
          ] = await Promise.all([
            fetchCloudTeachers(),
            fetchTimetables(),
            fetchSchoolConfiguration(),
            fetchTeacherUnavailabilities(),
            fetchTeacherDeactivations(),
            fetchSchoolReliefCounts(),
            fetchSchoolName(),
          ])

          const nextSnapshot: CoreDataSnapshot = {
            teachers: loadedTeachers,
            timetables: loadedTimetables,
            schoolConfig: loadedConfig,
            unavailabilities: loadedUnavailabilities,
            deactivations: loadedDeactivations,
            lifetimeCounts: loadedCounts,
            schoolName: loadedSchoolName,
          }

          setTeachers(loadedTeachers)
          setTimetables(loadedTimetables)
          setSchoolConfig(loadedConfig)
          setUnavailabilities(loadedUnavailabilities)
          setDeactivations(loadedDeactivations)
          setLifetimeCounts(loadedCounts)
          setSchoolName(loadedSchoolName)
          snapshotRef.current = nextSnapshot
          setConnected(true)
          setError("")
          loadedRef.current = true
          return nextSnapshot
        } catch (err) {
          setConnected(false)
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load school data from Supabase."
          )
          throw err
        } finally {
          setLoading(false)
          inflightRef.current = null
        }
      })()

      inflightRef.current = promise
      return promise
    },
    []
  )

  useEffect(() => {
    void refreshCoreData(true).catch(() => {
      /* Error state is stored in context. */
    })

    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        loadedRef.current = false
        inflightRef.current = null
        setTeachers([])
        setTimetables([])
        setSchoolConfig(EMPTY_CONFIG)
        setUnavailabilities([])
        setDeactivations([])
        setLifetimeCounts({})
        setSchoolName("School Administration")
        setConnected(false)
        setError("")
      }
    })

    return () => {
      listener.subscription.unsubscribe()
    }
  }, [refreshCoreData])

  return (
    <SchoolDataContext.Provider
      value={{
        teachers,
        timetables,
        schoolConfig,
        unavailabilities,
        deactivations,
        lifetimeCounts,
        schoolName,
        loading,
        connected,
        error,
        setTeachers,
        setTimetables,
        setSchoolConfig,
        setUnavailabilities,
        setDeactivations,
        setLifetimeCounts,
        refreshCoreData,
      }}
    >
      {children}
    </SchoolDataContext.Provider>
  )
}

export function useSchoolData(): SchoolDataContextValue {
  const ctx = useContext(SchoolDataContext)
  if (!ctx) {
    throw new Error("useSchoolData must be used inside a SchoolDataProvider.")
  }
  return ctx
}