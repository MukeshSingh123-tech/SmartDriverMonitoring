import { useEffect, useRef, useState, useCallback } from 'react';
import { useWebcam } from '@/hooks/useWebcam';
import { useDriverSession } from '@/hooks/useDriverSession';
import { ViolationDetector, type ActiveViolation, type ViolationType } from '@/lib/violationDetector';
import { runInference, initModel, setCurrentDriverId } from '@/lib/modelInference';
import { AlertTriangle, Camera, CameraOff, LogOut, Phone, Eye, EyeOff, AlertCircle, Activity } from 'lucide-react';
import { Button } from '@/components/ui/button';

const VIOLATION_LABELS: Record<ViolationType, { label: string; icon: typeof Phone }> = {
  phone: { label: 'Phone Usage', icon: Phone },
  drowsiness: { label: 'Drowsiness', icon: EyeOff },
  looking_away: { label: 'Looking Away', icon: Eye },
  critical_combo: { label: 'CRITICAL ALERT', icon: AlertCircle },
};

interface DriverMonitorProps {
  driverId: string;
  driverName: string;
  onLogout: () => void;
}

export function DriverMonitor({ driverId, driverName, onLogout }: DriverMonitorProps) {
  const { videoRef, isStreaming, error: camError, startCamera, stopCamera } = useWebcam();
  const { updateDriverStatus, reportViolation, logout } = useDriverSession(driverId);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const detectorRef = useRef(new ViolationDetector());
  const intervalRef = useRef<number | null>(null);
  const reportedRef = useRef<Set<string>>(new Set());

  const [violations, setViolations] = useState<ActiveViolation[]>([]);
  const [modelReady, setModelReady] = useState(false);

  // Set the driver ID for modelInference backend pings
  useEffect(() => {
    setCurrentDriverId(driverId);
  }, [driverId]);

  useEffect(() => {
    initModel().then(() => setModelReady(true));
  }, []);

  const processFrame = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current || !modelReady) return;

    const result = await runInference(videoRef.current, canvasRef.current);
    const currentViolations = detectorRef.current.process(result);
    setViolations([...currentViolations]);

    // Determine overall status
    const hasCritical = currentViolations.some(v => v.severity === 'critical');
    const hasWarning = currentViolations.length > 0;
    const status = hasCritical ? 'critical' : hasWarning ? 'warning' : 'safe';
    const topViolation = currentViolations[0];

    await updateDriverStatus(
      status,
      topViolation?.type ?? null,
      topViolation ? new Date(topViolation.startedAt).toISOString() : null,
    );

    // Report new violations to history
    for (const v of currentViolations) {
      const key = `${v.type}-${v.startedAt}`;
      if (!reportedRef.current.has(key)) {
        reportedRef.current.add(key);
        await reportViolation(v.type, v.duration, v.severity);
      }
    }
  }, [modelReady, videoRef, updateDriverStatus, reportViolation]);

  useEffect(() => {
    if (isStreaming && modelReady) {
      intervalRef.current = window.setInterval(processFrame, 500);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isStreaming, modelReady, processFrame]);

  const handleLogout = async () => {
    stopCamera();
    detectorRef.current.reset();
    await logout();
    onLogout();
  };

  const highestSeverity = violations.some(v => v.severity === 'critical')
    ? 'critical'
    : violations.length > 0
      ? 'warning'
      : 'safe';

  return (
    <div className="min-h-screen p-4 md:p-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className={`w-3 h-3 rounded-full ${isStreaming ? 'bg-safe animate-pulse-dot' : 'bg-muted-foreground'
            }`} />
          <h1 className="text-xl font-bold">{driverName}</h1>
          <span className="text-xs font-mono text-muted-foreground px-2 py-1 bg-secondary rounded-md">
            {isStreaming ? 'MONITORING' : 'IDLE'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {!isStreaming ? (
            <Button onClick={startCamera} size="sm" className="gradient-primary text-primary-foreground gap-2">
              <Camera className="w-4 h-4" /> Start Camera
            </Button>
          ) : (
            <Button onClick={stopCamera} size="sm" variant="outline" className="gap-2 border-border">
              <CameraOff className="w-4 h-4" /> Stop
            </Button>
          )}
          <Button onClick={handleLogout} size="sm" variant="ghost" className="text-muted-foreground">
            <LogOut className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Webcam Feed */}
        <div className="lg:col-span-2">
          <div className={`relative rounded-2xl overflow-hidden border-2 transition-all duration-300 ${highestSeverity === 'critical'
              ? 'border-critical animate-pulse-critical'
              : highestSeverity === 'warning'
                ? 'border-warning glow-warning'
                : 'border-border'
            }`}>
            <video
              ref={videoRef}
              className="w-full aspect-video bg-secondary object-cover"
              playsInline
              muted
            />
            <canvas ref={canvasRef} className="hidden" width={640} height={480} />

            {!isStreaming && (
              <div className="absolute inset-0 flex items-center justify-center bg-secondary">
                <div className="text-center">
                  <Camera className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
                  <p className="text-muted-foreground">
                    {camError ?? 'Click "Start Camera" to begin monitoring'}
                  </p>
                </div>
              </div>
            )}

            {/* Violation overlay */}
            {violations.length > 0 && isStreaming && (
              <div className="absolute top-4 left-4 right-4">
                {violations.map((v) => {
                  const info = VIOLATION_LABELS[v.type];
                  const Icon = info.icon;
                  return (
                    <div
                      key={v.type}
                      className={`flex items-center gap-3 px-4 py-3 rounded-xl mb-2 backdrop-blur-md ${v.severity === 'critical'
                          ? 'bg-critical/80 text-critical-foreground'
                          : 'bg-warning/80 text-warning-foreground'
                        }`}
                    >
                      <Icon className="w-5 h-5 flex-shrink-0" />
                      <span className="font-semibold text-sm">{info.label}</span>
                      <span className="ml-auto font-mono text-xs">{v.duration.toFixed(1)}s</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Status Panel */}
        <div className="space-y-4">
          {/* Status Card */}
          <div className={`rounded-2xl p-6 border transition-all duration-300 ${highestSeverity === 'critical'
              ? 'border-critical gradient-critical animate-pulse-critical'
              : highestSeverity === 'warning'
                ? 'border-warning gradient-warning glow-warning'
                : 'border-border gradient-card glow-safe'
            }`}>
            <div className="flex items-center gap-3 mb-4">
              <Activity className={`w-6 h-6 ${highestSeverity === 'safe' ? 'text-safe' : ''
                }`} />
              <h2 className={`text-lg font-bold uppercase tracking-wide ${highestSeverity === 'critical' ? 'text-critical-foreground' :
                  highestSeverity === 'warning' ? 'text-warning-foreground' : 'text-safe'
                }`}>
                {highestSeverity === 'safe' ? 'All Clear' : highestSeverity === 'warning' ? 'Warning' : 'Critical'}
              </h2>
            </div>
            <p className={`text-sm ${highestSeverity === 'critical' ? 'text-critical-foreground/80' :
                highestSeverity === 'warning' ? 'text-warning-foreground/80' : 'text-muted-foreground'
              }`}>
              {violations.length === 0
                ? 'No violations detected. Drive safely!'
                : `${violations.length} active violation${violations.length > 1 ? 's' : ''}`}
            </p>
          </div>

          {/* Active Violations List */}
          <div className="rounded-2xl border border-border p-4 gradient-card">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">
              Active Violations
            </h3>
            {violations.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">None</p>
            ) : (
              <div className="space-y-2">
                {violations.map((v) => {
                  const info = VIOLATION_LABELS[v.type];
                  const Icon = info.icon;
                  return (
                    <div
                      key={v.type}
                      className={`flex items-center gap-3 p-3 rounded-lg border ${v.severity === 'critical'
                          ? 'border-critical/50 bg-critical/10'
                          : 'border-warning/50 bg-warning/10'
                        }`}
                    >
                      <Icon className={`w-4 h-4 ${v.severity === 'critical' ? 'text-critical' : 'text-warning'
                        }`} />
                      <span className="text-sm font-medium flex-1">{info.label}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {v.duration.toFixed(1)}s
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Info */}
          <div className="rounded-2xl border border-border p-4 gradient-card">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">
              Detection Rules
            </h3>
            <div className="space-y-2 text-xs text-muted-foreground">
              <div className="flex justify-between">
                <span>Phone usage</span>
                <span className="font-mono">&gt; 4s</span>
              </div>
              <div className="flex justify-between">
                <span>Drowsiness</span>
                <span className="font-mono">&gt; 3s</span>
              </div>
              <div className="flex justify-between">
                <span>Looking away</span>
                <span className="font-mono">&gt; 5s</span>
              </div>
              <div className="flex justify-between text-critical">
                <span>Combo → Critical</span>
                <span className="font-mono">2+ violations</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
