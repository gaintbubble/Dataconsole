/**
 * Broadcasts a metrics data / mapping change event across the current window and other open tabs.
 */
export function emitMetricsSync(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem("metrics_patient_count_last_sync", String(Date.now()));
    window.dispatchEvent(new Event("patient-count-data-updated"));
  } catch {
    // ignore storage errors
  }
}

/**
 * Broadcasts an institute profile change event across the current window and open tabs.
 */
export function emitProfileSync(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem("metrics_profile_last_sync", String(Date.now()));
    window.dispatchEvent(new Event("institute-profile-updated"));
  } catch {
    // ignore storage errors
  }
}
