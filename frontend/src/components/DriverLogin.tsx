import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Shield, AlertTriangle } from 'lucide-react';

const BACKEND_URL = 'http://localhost:8000';

const PRESET_DRIVERS = [
  { name: 'Driver-1', label: 'D1' },
  { name: 'Driver-2', label: 'D2' },
];

interface DriverLoginProps {
  onLogin: (driverId: string, driverName: string) => void;
}

export function DriverLogin({ onLogin }: DriverLoginProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [customName, setCustomName] = useState('');

  const handleLogin = async (name: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${BACKEND_URL}/api/drivers/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'Server error' }));
        throw new Error(err.detail || 'Registration failed');
      }
      const data = await res.json();
      onLogin(data.driver_id, name);
    } catch (err: any) {
      setError(err.message || 'Failed to connect to server');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl gradient-primary mb-6">
            <Shield className="w-8 h-8 text-primary-foreground" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight mb-2">Driver Monitor</h1>
          <p className="text-muted-foreground">Select your driver profile to start monitoring</p>
        </div>

        {/* Preset Driver Buttons */}
        <div className="space-y-3 mb-8">
          {PRESET_DRIVERS.map((d) => (
            <button
              key={d.name}
              onClick={() => handleLogin(d.name)}
              disabled={loading}
              className="w-full flex items-center gap-4 p-4 rounded-xl bg-card border border-border hover:border-primary/50 transition-all duration-200 group disabled:opacity-50"
            >
              <div className="w-10 h-10 rounded-lg gradient-primary flex items-center justify-center text-sm font-bold text-primary-foreground">
                {d.label}
              </div>
              <div className="text-left flex-1">
                <div className="font-semibold text-foreground">{d.name}</div>
                <div className="text-xs text-muted-foreground font-mono">Preset driver profile</div>
              </div>
              <div className="text-muted-foreground group-hover:text-primary transition-colors">→</div>
            </button>
          ))}
        </div>

        {/* Divider */}
        <div className="flex items-center gap-3 mb-6">
          <div className="flex-1 h-px bg-border" />
          <span className="text-xs text-muted-foreground uppercase tracking-wider">or custom</span>
          <div className="flex-1 h-px bg-border" />
        </div>

        {/* Custom Login */}
        <div className="space-y-3">
          <Input
            type="text"
            placeholder="Custom driver name (e.g. Driver-3)"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && customName.trim() && handleLogin(customName.trim())}
            className="bg-secondary border-border"
          />
          <Button
            onClick={() => handleLogin(customName.trim())}
            disabled={loading || !customName.trim()}
            className="w-full gradient-primary text-primary-foreground font-semibold"
          >
            {loading ? 'Connecting…' : 'Start Monitoring'}
          </Button>
        </div>

        {error && (
          <div className="mt-4 flex items-center gap-2 text-destructive text-sm">
            <AlertTriangle className="w-4 h-4" />
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
