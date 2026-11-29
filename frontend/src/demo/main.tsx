import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "../index.css"
import { resetDemoSession } from "./demoStorage"
import DemoApp from "./DemoApp"

// Reset sessionStorage back to initial fictional sample data on every page load/reload.
const initialDemoState = resetDemoSession()

window.addEventListener("pageshow", (event) => {
  if (event.persisted) {
    resetDemoSession()
    window.location.reload()
  }
})

createRoot(document.getElementById("demo-root")!).render(
  <StrictMode>
    <DemoApp initialState={initialDemoState} />
  </StrictMode>
)