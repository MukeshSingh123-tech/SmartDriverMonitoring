import type { InferenceResult } from './modelInference';

export type ViolationType = 'phone' | 'drowsiness' | 'looking_away' | 'critical_combo';
export type Severity = 'warning' | 'critical';

export interface ActiveViolation {
  type: ViolationType;
  severity: Severity;
  duration: number; // seconds
  startedAt: number; // timestamp ms
}

interface TimerState {
  phone: number | null;      // start timestamp or null
  eyes_closed: number | null;
  looking_away: number | null;
}

const THRESHOLDS = {
  phone: 4,         // seconds
  eyes_closed: 3,
  looking_away: 5,
};

export class ViolationDetector {
  private timers: TimerState = {
    phone: null,
    eyes_closed: null,
    looking_away: null,
  };

  private activeViolations: Set<ViolationType> = new Set();
  private onViolation: ((v: ActiveViolation) => void) | null = null;
  private onViolationEnd: ((type: ViolationType) => void) | null = null;

  setOnViolation(cb: (v: ActiveViolation) => void) {
    this.onViolation = cb;
  }

  setOnViolationEnd(cb: (type: ViolationType) => void) {
    this.onViolationEnd = cb;
  }

  process(result: InferenceResult): ActiveViolation[] {
    const now = Date.now();
    const violations: ActiveViolation[] = [];

    // Track each behavior
    const behaviors: Array<{ key: keyof InferenceResult; timerKey: keyof TimerState; violationType: ViolationType; threshold: number }> = [
      { key: 'phone', timerKey: 'phone', violationType: 'phone', threshold: THRESHOLDS.phone },
      { key: 'eyes_closed', timerKey: 'eyes_closed', violationType: 'drowsiness', threshold: THRESHOLDS.eyes_closed },
      { key: 'looking_away', timerKey: 'looking_away', violationType: 'looking_away', threshold: THRESHOLDS.looking_away },
    ];

    for (const b of behaviors) {
      if (result[b.key]) {
        if (this.timers[b.timerKey] === null) {
          this.timers[b.timerKey] = now;
        }
        const elapsed = (now - this.timers[b.timerKey]!) / 1000;
        if (elapsed >= b.threshold) {
          const v: ActiveViolation = {
            type: b.violationType,
            severity: 'warning',
            duration: elapsed,
            startedAt: this.timers[b.timerKey]!,
          };
          violations.push(v);
          if (!this.activeViolations.has(b.violationType)) {
            this.activeViolations.add(b.violationType);
            this.onViolation?.(v);
          }
        }
      } else {
        if (this.timers[b.timerKey] !== null) {
          this.timers[b.timerKey] = null;
          if (this.activeViolations.has(b.violationType)) {
            this.activeViolations.delete(b.violationType);
            this.onViolationEnd?.(b.violationType);
          }
        }
      }
    }

    // Critical combo check
    const activeWarnings = violations.filter(v => v.type !== 'critical_combo');
    if (activeWarnings.length >= 2) {
      const comboViolation: ActiveViolation = {
        type: 'critical_combo',
        severity: 'critical',
        duration: Math.max(...activeWarnings.map(v => v.duration)),
        startedAt: Math.min(...activeWarnings.map(v => v.startedAt)),
      };
      violations.push(comboViolation);
      if (!this.activeViolations.has('critical_combo')) {
        this.activeViolations.add('critical_combo');
        this.onViolation?.(comboViolation);
      }
    } else {
      if (this.activeViolations.has('critical_combo')) {
        this.activeViolations.delete('critical_combo');
        this.onViolationEnd?.('critical_combo');
      }
    }

    // Set severity
    for (const v of violations) {
      if (v.type === 'critical_combo') {
        v.severity = 'critical';
      }
    }

    return violations;
  }

  getActiveViolations(): ViolationType[] {
    return Array.from(this.activeViolations);
  }

  reset() {
    this.timers = { phone: null, eyes_closed: null, looking_away: null };
    this.activeViolations.clear();
  }
}
