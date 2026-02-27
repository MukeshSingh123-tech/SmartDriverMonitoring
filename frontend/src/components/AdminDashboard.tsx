import { useEffect, useState, useRef } from 'react';
import { Shield, Users, AlertTriangle, Activity, Clock, Phone, Eye, EyeOff, AlertCircle, History } from 'lucide-react';

const BACKEND_URL = 'http://localhost:8000';
const WS_URL = 'ws://localhost:8000/ws/dashboard';

// ─── Types ──────────────────────────────────────────────────────────────────

interface Driver {
  driver_id: string;
  name: string;
  is_active: boolean;
  current_status: string;
  current_violation: string | null;
  violation_start_at: string | null;
  last_seen_at: string | null;
  created_at: string;
}

interface Violation {
  id: number;
  driver_id: string;
  violation_type: string;
  duration: number;
  severity: string;
  created_at: string;
}

type ViolationType = 'phone' | 'drowsiness' | 'looking_away' | 'critical_combo';

const VIOLATION_INFO: Record<string, { label: string; icon: typeof Phone }> = {
  phone: { label: 'Phone Usage', icon: Phone },
  drowsiness: { label: 'Drowsiness', icon: EyeOff },
  looking_away: { label: 'Looking Away', icon: Eye },
  critical_combo: { label: 'CRITICAL', icon: AlertCircle },
};

function getStatusColor(status: string) {
  switch (status) {
    case 'critical': return 'text-critical';
    case 'warning': return 'text-warning';
    default: return 'text-safe';
  }
}

function getStatusBg(status: string) {
  switch (status) {
    case 'critical': return 'border-critical/50 bg-critical/5 animate-pulse-critical';
    case 'warning': return 'border-warning/50 bg-warning/5 glow-warning';
    default: return 'border-border bg-card glow-safe';
  }
}

function timeSince(dateStr: string | null) {
  if (!dateStr) return '—';
  const diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
  if (diff < 60) return `${Math.floor(diff)}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}

function formatDuration(startStr: string | null) {
  if (!startStr) return '—';
  const secs = (Date.now() - new Date(startStr).getTime()) / 1000;
  if (secs < 0) return '—';
  return `${secs.toFixed(0)}s`;
}

// ─── Main Component ─────────────────────────────────────────────────────────

export function AdminDashboard() {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [violations, setViolations] = useState<Violation[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [, setTick] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);

  // WebSocket connection for real-time updates
  useEffect(() => {
    let ws: WebSocket;
    let reconnectTimer: number;

    const connect = () => {
      ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        console.log('[AdminDashboard] WebSocket connected');
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === 'init') {
            // Initial state snapshot from server
            setDrivers(msg.drivers || []);
            setViolations(msg.violations || []);
          } else if (msg.type === 'driver_update') {
            // A driver was updated — upsert into our list
            setDrivers(prev => {
              const idx = prev.findIndex(d => d.driver_id === msg.driver.driver_id);
              if (idx >= 0) {
                const updated = [...prev];
                updated[idx] = msg.driver;
                return updated;
              }
              return [...prev, msg.driver];
            });
          } else if (msg.type === 'new_violation') {
            // New violation event — prepend
            setViolations(prev => [msg.violation, ...prev].slice(0, 200));
          }
        } catch (err) {
          console.warn('[AdminDashboard] Failed to parse WS message:', err);
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        console.log('[AdminDashboard] WebSocket disconnected, reconnecting in 2s…');
        reconnectTimer = window.setTimeout(connect, 2000);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  // Tick for live duration updates
  useEffect(() => {
    const t = setInterval(() => setTick(n => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const activeDrivers = drivers.filter(d => d.is_active);
  const criticalCount = drivers.filter(d => d.current_status === 'critical').length;
  const warningCount = drivers.filter(d => d.current_status === 'warning').length;

  return (
    <div className="min-h-screen p-4 md:p-6 lg:p-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl gradient-primary flex items-center justify-center">
            <Shield className="w-5 h-5 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Command Center</h1>
            <p className="text-sm text-muted-foreground">Driver Behaviour Monitoring</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-safe animate-pulse-dot' : 'bg-destructive'}`} />
          <span className="text-xs font-mono text-muted-foreground">
            {wsConnected ? 'LIVE' : 'CONNECTING…'}
          </span>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <StatCard icon={Users} label="Total Drivers" value={drivers.length} />
        <StatCard icon={Activity} label="Active Now" value={activeDrivers.length} color="text-safe" />
        <StatCard icon={AlertTriangle} label="Warnings" value={warningCount} color="text-warning" />
        <StatCard icon={AlertCircle} label="Critical" value={criticalCount} color="text-critical" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Driver Cards */}
        <div className="xl:col-span-2">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">
            Driver Fleet
          </h2>
          {drivers.length === 0 ? (
            <div className="rounded-2xl border border-border p-12 text-center gradient-card">
              <Users className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">No drivers registered yet</p>
              <p className="text-xs text-muted-foreground mt-1">Drivers will appear here once they log in</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {drivers.map((driver) => (
                <DriverCard key={driver.driver_id} driver={driver} />
              ))}
            </div>
          )}
        </div>

        {/* Violation History */}
        <div>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4 flex items-center gap-2">
            <History className="w-4 h-4" />
            Violation History
          </h2>
          <div className="rounded-2xl border border-border gradient-card overflow-hidden">
            {violations.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-muted-foreground">No violations recorded</p>
              </div>
            ) : (
              <div className="max-h-[600px] overflow-y-auto">
                {violations.map((v) => (
                  <ViolationRow key={v.id} violation={v} drivers={drivers} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Sub-Components ─────────────────────────────────────────────────────────

function StatCard({ icon: Icon, label, value, color }: {
  icon: typeof Users;
  label: string;
  value: number;
  color?: string;
}) {
  return (
    <div className="rounded-xl border border-border p-4 gradient-card">
      <div className="flex items-center gap-2 mb-2">
        <Icon className={`w-4 h-4 ${color ?? 'text-muted-foreground'}`} />
        <span className="text-xs text-muted-foreground uppercase tracking-wider">{label}</span>
      </div>
      <div className={`text-2xl font-bold font-mono ${color ?? 'text-foreground'}`}>{value}</div>
    </div>
  );
}

function DriverCard({ driver }: { driver: Driver }) {
  const info = driver.current_violation ? VIOLATION_INFO[driver.current_violation] : null;
  const VIcon = info?.icon ?? Activity;

  return (
    <div className={`rounded-2xl border-2 p-5 transition-all duration-300 ${getStatusBg(driver.current_status)}`}>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center font-bold text-sm ${driver.is_active ? 'gradient-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'
            }`}>
            {driver.name.replace('Driver-', 'D').charAt(0).toUpperCase()}{driver.name.replace('Driver-', '').replace('driver', '')}
          </div>
          <div>
            <div className="font-semibold">{driver.name}</div>
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${driver.is_active ? 'bg-safe animate-pulse-dot' : 'bg-muted-foreground'}`} />
              <span className="text-xs text-muted-foreground">
                {driver.is_active ? 'Active' : `Last seen ${timeSince(driver.last_seen_at)}`}
              </span>
            </div>
          </div>
        </div>
        <div className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${driver.current_status === 'critical' ? 'bg-critical/20 text-critical' :
            driver.current_status === 'warning' ? 'bg-warning/20 text-warning' :
              'bg-safe/20 text-safe'
          }`}>
          {driver.current_status}
        </div>
      </div>

      {driver.current_violation && (
        <div className={`flex items-center gap-3 p-3 rounded-lg ${driver.current_status === 'critical' ? 'bg-critical/10' : 'bg-warning/10'
          }`}>
          <VIcon className={`w-4 h-4 ${getStatusColor(driver.current_status)}`} />
          <span className="text-sm font-medium flex-1">{info?.label ?? driver.current_violation}</span>
          <span className="font-mono text-xs text-muted-foreground flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {formatDuration(driver.violation_start_at)}
          </span>
        </div>
      )}

      {!driver.current_violation && driver.is_active && (
        <div className="flex items-center gap-2 text-safe text-sm">
          <Activity className="w-4 h-4" />
          <span>Driving safely</span>
        </div>
      )}
    </div>
  );
}

function ViolationRow({ violation, drivers }: { violation: Violation; drivers: Driver[] }) {
  const driver = drivers.find(d => d.driver_id === violation.driver_id);
  const info = VIOLATION_INFO[violation.violation_type];
  const Icon = info?.icon ?? AlertTriangle;

  return (
    <div className="flex items-center gap-3 px-4 py-3 border-b border-border/50 last:border-b-0 hover:bg-secondary/30 transition-colors">
      <Icon className={`w-4 h-4 flex-shrink-0 ${violation.severity === 'critical' ? 'text-critical' : 'text-warning'
        }`} />
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium truncate">
          {info?.label ?? violation.violation_type}
        </div>
        <div className="text-xs text-muted-foreground">
          {driver?.name ?? violation.driver_id} · {violation.duration.toFixed(1)}s
        </div>
      </div>
      <div className="text-xs text-muted-foreground font-mono">
        {new Date(violation.created_at).toLocaleTimeString()}
      </div>
    </div>
  );
}
