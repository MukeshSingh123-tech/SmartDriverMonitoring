import { useCallback } from 'react';

const BACKEND_URL = 'http://localhost:8000';

/**
 * Hook for driver session management via the backend API.
 * No Supabase — all state is stored server-side in memory.
 */
export function useDriverSession(driverId: string | null) {

  const updateDriverStatus = useCallback(async (
    status: string,
    violation: string | null,
    violationStart: string | null
  ) => {
    if (!driverId) return;
    try {
      await fetch(`${BACKEND_URL}/api/drivers/${encodeURIComponent(driverId)}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          current_violation: violation,
          violation_start_at: violationStart,
        }),
        keepalive: true,
      });
    } catch (err) {
      // Don't block inference loop on network errors
      console.warn('[useDriverSession] Status update failed:', err);
    }
  }, [driverId]);

  const reportViolation = useCallback(async (
    violationType: string,
    duration: number,
    severity: string
  ) => {
    if (!driverId) return;
    try {
      await fetch(`${BACKEND_URL}/api/violations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          driver_id: driverId,
          violation_type: violationType,
          duration: Math.round(duration * 10) / 10,
          severity,
        }),
        keepalive: true,
      });
    } catch (err) {
      console.warn('[useDriverSession] Violation report failed:', err);
    }
  }, [driverId]);

  const logout = useCallback(async () => {
    if (!driverId) return;
    try {
      await fetch(`${BACKEND_URL}/api/drivers/${encodeURIComponent(driverId)}/deactivate`, {
        method: 'POST',
      });
    } catch (err) {
      console.warn('[useDriverSession] Deactivate failed:', err);
    }
  }, [driverId]);

  return {
    updateDriverStatus,
    reportViolation,
    logout,
  };
}
