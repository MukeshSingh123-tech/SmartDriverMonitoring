import { useNavigate } from 'react-router-dom';
import { Shield, Car, LayoutDashboard } from 'lucide-react';

const Index = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        {/* Logo */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl gradient-primary mb-6">
            <Shield className="w-10 h-10 text-primary-foreground" />
          </div>
          <h1 className="text-4xl font-bold tracking-tight mb-3">
            Driver<span className="text-primary">Guard</span>
          </h1>
          <p className="text-muted-foreground text-lg">
            Real-time driver behaviour monitoring
          </p>
        </div>

        {/* Entry Points */}
        <div className="space-y-4">
          <button
            onClick={() => navigate('/driver')}
            className="w-full flex items-center gap-5 p-6 rounded-2xl border border-border hover:border-primary/50 bg-card transition-all duration-200 group"
          >
            <div className="w-14 h-14 rounded-xl gradient-primary flex items-center justify-center">
              <Car className="w-7 h-7 text-primary-foreground" />
            </div>
            <div className="text-left flex-1">
              <div className="text-lg font-semibold">Driver App</div>
              <div className="text-sm text-muted-foreground">
                Login, enable camera &amp; start monitoring
              </div>
            </div>
            <span className="text-muted-foreground group-hover:text-primary transition-colors text-xl">→</span>
          </button>

          <button
            onClick={() => navigate('/admin')}
            className="w-full flex items-center gap-5 p-6 rounded-2xl border border-border hover:border-accent/50 bg-card transition-all duration-200 group"
          >
            <div className="w-14 h-14 rounded-xl bg-accent flex items-center justify-center">
              <LayoutDashboard className="w-7 h-7 text-accent-foreground" />
            </div>
            <div className="text-left flex-1">
              <div className="text-lg font-semibold">Admin Dashboard</div>
              <div className="text-sm text-muted-foreground">
                Monitor all drivers in real-time
              </div>
            </div>
            <span className="text-muted-foreground group-hover:text-accent transition-colors text-xl">→</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default Index;
