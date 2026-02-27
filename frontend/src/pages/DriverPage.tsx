import { useState } from 'react';
import { DriverLogin } from '@/components/DriverLogin';
import { DriverMonitor } from '@/components/DriverMonitor';

export default function DriverPage() {
  const [activeDriver, setActiveDriver] = useState<{ id: string; name: string } | null>(null);

  if (!activeDriver) {
    return (
      <DriverLogin
        onLogin={(driverId: string, driverName: string) =>
          setActiveDriver({ id: driverId, name: driverName })
        }
      />
    );
  }

  return (
    <DriverMonitor
      driverId={activeDriver.id}
      driverName={activeDriver.name}
      onLogout={() => setActiveDriver(null)}
    />
  );
}
