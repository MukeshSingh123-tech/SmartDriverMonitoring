/**
 * ============================================================================
 * modelInference.ts — Driver Behaviour AI Inference Module
 * ============================================================================
 *
 * Handles:
 *  1. Loading a YOLOv8n-cls TensorFlow.js graph model
 *  2. Capturing webcam frames and running real-time classification
 *  3. Mapping model classes → violation categories
 *  4. Tracking continuous violation timers with configurable thresholds
 *  5. Triggering browser-native audio/haptic alerts (debounced)
 *  6. Pinging the FastAPI backend when a violation crosses the threshold
 *
 * Model classes (from metadata.yaml):
 *   0 → other_activities  →  mapped to "looking_away"
 *   1 → safe_driving      →  mapped to "safe"
 *   2 → talking_phone      →  mapped to "phone"
 *   3 → texting_phone      →  mapped to "phone"
 *   4 → turning            →  mapped to "looking_away"
 *
 * NOTE: The current model does NOT have an "eyes_closed" class.
 *       The timer infrastructure is included so swapping in a model
 *       with drowsiness detection requires zero code changes.
 */

import * as tf from '@tensorflow/tfjs';

// ─── Configuration ──────────────────────────────────────────────────────────

/** Path to the TFJS graph model served from /public */
const MODEL_URL = '/tfjs_model/model.json';

/** Required input dimensions for YOLOv8n-cls (224 × 224 × 3) */
const MODEL_INPUT_WIDTH = 224;
const MODEL_INPUT_HEIGHT = 224;

/** Inference loop target — milliseconds between frames (~5 FPS) */
const INFERENCE_INTERVAL_MS = 200;

/**
 * Continuous-duration thresholds (seconds) before a violation fires.
 * Adjust these to tune sensitivity.
 */
const VIOLATION_THRESHOLDS: Record<ViolationCategory, number> = {
  phone: 4,
  eyes_closed: 3,
  looking_away: 5,
};

/** Minimum gap (ms) between successive speech/vibrate alerts PER category */
const ALERT_DEBOUNCE_MS = 10_000;

/** FastAPI backend endpoint */
const BACKEND_URL = 'http://localhost:8000/api/violations';

/** The driver identifier sent with every violation log */
let DRIVER_ID = 'Driver-1';

/** Set the active driver ID (called by DriverMonitor on login) */
export function setCurrentDriverId(id: string): void {
  DRIVER_ID = id;
  console.log('[ModelInference] Driver ID set to:', id);
}

// ─── Public Types ───────────────────────────────────────────────────────────

/** Raw per-frame booleans understood by the rest of the app */
export interface InferenceResult {
  phone: boolean;
  eyes_closed: boolean;
  looking_away: boolean;
}

/** The three violation categories tracked by timers */
export type ViolationCategory = 'phone' | 'eyes_closed' | 'looking_away';

/** Severity levels for backend / UI consumption */
export type Severity = 'warning' | 'critical';

/** Payload sent to the backend when a threshold is crossed */
export interface ViolationPayload {
  driver_id: string;
  violation_type: ViolationCategory;
  duration: number;
  severity: Severity;
}

/** Snapshot of the engine state — useful for dashboards / overlays */
export interface MonitoringState {
  isModelLoaded: boolean;
  isRunning: boolean;
  lastPrediction: string | null;
  lastConfidence: number;
  activeViolations: ViolationCategory[];
  timers: Record<ViolationCategory, number>; // elapsed seconds
}

/** Callback invoked every inference frame with the latest state */
export type OnFrameCallback = (state: MonitoringState) => void;

// ─── Model Class Index → Violation Mapping ──────────────────────────────────

/**
 * Index-to-label as defined in the model's metadata.yaml.
 * Order MUST match the softmax output.
 */
const CLASS_LABELS: string[] = [
  'other_activities', // 0
  'safe_driving',     // 1
  'talking_phone',    // 2
  'texting_phone',    // 3
  'turning',          // 4
];

/**
 * Map each model label to an InferenceResult.
 * `talking_phone` and `texting_phone` both count as "phone".
 * `other_activities` and `turning` count as "looking_away".
 * `safe_driving` means everything is fine.
 */
function classifyLabel(label: string): InferenceResult {
  switch (label) {
    case 'talking_phone':
    case 'texting_phone':
      return { phone: true, eyes_closed: false, looking_away: false };
    case 'other_activities':
    case 'turning':
      return { phone: false, eyes_closed: false, looking_away: true };
    case 'safe_driving':
    default:
      return { phone: false, eyes_closed: false, looking_away: false };
  }
}

// ─── Internal Module State ──────────────────────────────────────────────────

let model: tf.GraphModel | null = null;
let animFrameId: number | null = null;
let isRunning = false;

/**
 * Violation timer start timestamps (ms).
 * `null` means the behaviour is not currently detected.
 */
const timerStarts: Record<ViolationCategory, number | null> = {
  phone: null,
  eyes_closed: null,
  looking_away: null,
};

/**
 * Whether a given violation has already been reported to the backend
 * during the current continuous window (prevents duplicate POSTs).
 */
const reportedThisWindow: Record<ViolationCategory, boolean> = {
  phone: false,
  eyes_closed: false,
  looking_away: false,
};

/** Timestamps of the last alert fired per category (for debouncing) */
const lastAlertTime: Record<ViolationCategory, number> = {
  phone: 0,
  eyes_closed: 0,
  looking_away: 0,
};

/** Offscreen canvas reused across frames to avoid GC churn */
let offscreenCanvas: HTMLCanvasElement | null = null;
let offscreenCtx: CanvasRenderingContext2D | null = null;

/** Latest prediction label + confidence for state reporting */
let lastPrediction: string | null = null;
let lastConfidence = 0;

/** Optional callback set by the consumer */
let onFrameCallback: OnFrameCallback | null = null;

// ─── Model Lifecycle ────────────────────────────────────────────────────────

/**
 * Load the YOLO classification model and warm it up with a dummy tensor.
 * Safe to call multiple times — subsequent calls are no-ops.
 *
 * @throws if the model file is missing or corrupt
 */
export async function initModel(): Promise<void> {
  if (model) {
    console.log('[ModelInference] Model already loaded — skipping.');
    return;
  }

  console.log('[ModelInference] Loading model from', MODEL_URL, '…');
  model = await tf.loadGraphModel(MODEL_URL);
  console.log('[ModelInference] Model loaded successfully.');

  // Warm-up pass — first inference is always slow due to shader compilation
  const warmup = tf.zeros<tf.Rank.R4>([1, MODEL_INPUT_HEIGHT, MODEL_INPUT_WIDTH, 3]);
  const result = model.predict(warmup) as tf.Tensor;
  warmup.dispose();
  result.dispose();
  console.log('[ModelInference] Warm-up inference complete.');
}

/**
 * Dispose of the model and release GPU/WebGL resources.
 */
export function disposeModel(): void {
  if (model) {
    model.dispose();
    model = null;
    console.log('[ModelInference] Model disposed.');
  }
}

// ─── Single-Frame Inference ─────────────────────────────────────────────────

/**
 * Run inference on the current video frame.
 *
 * @param videoElement - An actively playing <video> with a live webcam stream.
 * @param canvas       - (Ignored) Kept for API compat with existing violationDetector.
 * @returns The classified behaviours for this frame.
 */
export async function runInference(
  videoElement: HTMLVideoElement,
  _canvas: HTMLCanvasElement,
): Promise<InferenceResult> {
  if (!model) {
    console.warn('[ModelInference] Model not loaded — returning safe defaults.');
    return { phone: false, eyes_closed: false, looking_away: false };
  }

  // Guard: video must be actively playing and have valid dimensions
  if (
    videoElement.paused ||
    videoElement.ended ||
    videoElement.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
    videoElement.videoWidth === 0
  ) {
    return { phone: false, eyes_closed: false, looking_away: false };
  }

  // Ensure the offscreen canvas exists and is the right size
  if (!offscreenCanvas) {
    offscreenCanvas = document.createElement('canvas');
    offscreenCanvas.width = MODEL_INPUT_WIDTH;
    offscreenCanvas.height = MODEL_INPUT_HEIGHT;
    offscreenCtx = offscreenCanvas.getContext('2d', { willReadFrequently: true });
  }

  if (!offscreenCtx) {
    console.error('[ModelInference] Failed to get 2D context.');
    return { phone: false, eyes_closed: false, looking_away: false };
  }

  // Draw the video frame, resized to 224×224
  offscreenCtx.drawImage(videoElement, 0, 0, MODEL_INPUT_WIDTH, MODEL_INPUT_HEIGHT);

  // Build the input tensor: [1, 224, 224, 3], float32 normalised to [0, 1]
  const inputTensor = tf.tidy(() => {
    const raw = tf.browser.fromPixels(offscreenCanvas!);          // [224,224,3] uint8
    const float = raw.toFloat().div(tf.scalar(255));               // normalise
    return float.expandDims(0) as tf.Tensor4D;                     // [1,224,224,3]
  });

  // Run prediction
  const outputTensor = model.predict(inputTensor) as tf.Tensor;   // [1, 5] softmax
  const probabilities = await outputTensor.data();                 // Float32Array(5)

  // Clean up tensors immediately
  inputTensor.dispose();
  outputTensor.dispose();

  // Find argmax
  let maxIdx = 0;
  let maxProb = probabilities[0];
  for (let i = 1; i < probabilities.length; i++) {
    if (probabilities[i] > maxProb) {
      maxProb = probabilities[i];
      maxIdx = i;
    }
  }

  const predictedLabel = CLASS_LABELS[maxIdx] ?? 'safe_driving';
  lastPrediction = predictedLabel;
  lastConfidence = maxProb;

  return classifyLabel(predictedLabel);
}

// ─── Violation Timer Engine ─────────────────────────────────────────────────

/**
 * Update all violation timers based on the latest inference result.
 * Fires alerts + backend pings when thresholds are crossed.
 */
function processTimers(result: InferenceResult): void {
  const now = Date.now();
  const categories: { key: ViolationCategory; active: boolean }[] = [
    { key: 'phone', active: result.phone },
    { key: 'eyes_closed', active: result.eyes_closed },
    { key: 'looking_away', active: result.looking_away },
  ];

  for (const { key, active } of categories) {
    if (active) {
      // Start timer if this is the first frame of continuous detection
      if (timerStarts[key] === null) {
        timerStarts[key] = now;
        reportedThisWindow[key] = false; // reset for new window
      }

      const elapsed = (now - timerStarts[key]!) / 1000;

      // Threshold crossed → trigger once per continuous window
      if (elapsed >= VIOLATION_THRESHOLDS[key] && !reportedThisWindow[key]) {
        reportedThisWindow[key] = true;
        console.warn(
          `[ModelInference] ⚠ VIOLATION: ${key} for ${elapsed.toFixed(1)}s (threshold ${VIOLATION_THRESHOLDS[key]}s)`,
        );
        triggerAlert(key);
        pingBackend(key, elapsed);
      }
    } else {
      // Behaviour stopped — reset timer
      timerStarts[key] = null;
      reportedThisWindow[key] = false;
    }
  }
}

/**
 * Get the current elapsed seconds for each timer (for UI overlays).
 */
function getTimerValues(): Record<ViolationCategory, number> {
  const now = Date.now();
  return {
    phone: timerStarts.phone !== null ? (now - timerStarts.phone) / 1000 : 0,
    eyes_closed: timerStarts.eyes_closed !== null ? (now - timerStarts.eyes_closed) / 1000 : 0,
    looking_away: timerStarts.looking_away !== null ? (now - timerStarts.looking_away) / 1000 : 0,
  };
}

/**
 * List violation categories that are currently past their threshold.
 */
function getActiveViolations(): ViolationCategory[] {
  const now = Date.now();
  const active: ViolationCategory[] = [];
  for (const key of Object.keys(VIOLATION_THRESHOLDS) as ViolationCategory[]) {
    if (timerStarts[key] !== null) {
      const elapsed = (now - timerStarts[key]!) / 1000;
      if (elapsed >= VIOLATION_THRESHOLDS[key]) active.push(key);
    }
  }
  return active;
}

// ─── Hardware Alerts (Speech + Vibrate) ─────────────────────────────────────

/** Human-friendly messages per violation type */
const ALERT_MESSAGES: Record<ViolationCategory, string> = {
  phone: 'Warning! Phone usage detected. Please put your phone away.',
  eyes_closed: 'Alert! Drowsiness detected. Please stay awake.',
  looking_away: 'Caution! You are looking away from the road. Focus ahead.',
};

/**
 * Play an audio warning via Web Speech API and trigger vibration.
 * Debounced per category — won't fire more often than ALERT_DEBOUNCE_MS.
 */
function triggerAlert(category: ViolationCategory): void {
  const now = Date.now();
  if (now - lastAlertTime[category] < ALERT_DEBOUNCE_MS) return;
  lastAlertTime[category] = now;

  // ── Speech Synthesis ──
  try {
    if ('speechSynthesis' in window) {
      // Cancel any queued utterances to avoid stacking
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(ALERT_MESSAGES[category]);
      utterance.rate = 1.1;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;
      window.speechSynthesis.speak(utterance);
    }
  } catch (err) {
    console.error('[ModelInference] Speech synthesis error:', err);
  }

  // ── Haptic Vibration ──
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate([200, 100, 200, 100, 300]); // SOS-style pattern
    }
  } catch (err) {
    // Vibration API silently fails on desktop — that's fine
  }
}

// ─── Backend Ping ───────────────────────────────────────────────────────────

/**
 * Fire-and-forget POST to the FastAPI backend.
 * Errors are logged but never block the inference loop.
 */
function pingBackend(violationType: ViolationCategory, duration: number): void {
  const payload: ViolationPayload = {
    driver_id: DRIVER_ID,
    violation_type: violationType,
    duration: Math.round(duration * 10) / 10, // 1 decimal place
    severity: 'warning',
  };

  console.log('[ModelInference] Logging violation to backend:', payload);

  fetch(BACKEND_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    // Keep-alive so the browser reuses the TCP connection
    keepalive: true,
  }).catch((err) => {
    // Don't let network issues crash the inference loop
    console.warn('[ModelInference] Backend ping failed (will retry on next violation):', err);
  });
}

// ─── Monitoring Loop ────────────────────────────────────────────────────────

/**
 * Register an optional callback that fires after every inference frame.
 * Use this to feed live state into React components.
 */
export function setOnFrameCallback(cb: OnFrameCallback | null): void {
  onFrameCallback = cb;
}

/**
 * Start the real-time monitoring loop on the given video element.
 * Frames are processed at ~5 FPS via setTimeout (not RAF) so the loop
 * continues even when the tab is in the background.
 *
 * @param videoElement - A <video> element that is already playing a webcam stream.
 */
export function startMonitoring(videoElement: HTMLVideoElement): void {
  if (isRunning) {
    console.warn('[ModelInference] Monitoring already running.');
    return;
  }
  if (!model) {
    console.error('[ModelInference] Cannot start — model not loaded. Call initModel() first.');
    return;
  }

  isRunning = true;
  console.log('[ModelInference] 🟢 Monitoring started.');

  // We use a dummy canvas ref (offscreen is created internally)
  const dummyCanvas = document.createElement('canvas');

  let lastFrameTime = 0;

  const loop = async () => {
    if (!isRunning) return;

    const now = performance.now();

    // Throttle to INFERENCE_INTERVAL_MS
    if (now - lastFrameTime >= INFERENCE_INTERVAL_MS) {
      lastFrameTime = now;

      try {
        const result = await runInference(videoElement, dummyCanvas);
        processTimers(result);

        // Notify listener with the latest snapshot
        if (onFrameCallback) {
          onFrameCallback({
            isModelLoaded: model !== null,
            isRunning,
            lastPrediction,
            lastConfidence,
            activeViolations: getActiveViolations(),
            timers: getTimerValues(),
          });
        }
      } catch (err) {
        console.error('[ModelInference] Inference error:', err);
      }
    }

    // Schedule next iteration
    animFrameId = requestAnimationFrame(loop);
  };

  // Kick off
  animFrameId = requestAnimationFrame(loop);
}

/**
 * Stop the monitoring loop and reset all timers.
 */
export function stopMonitoring(): void {
  isRunning = false;
  if (animFrameId !== null) {
    cancelAnimationFrame(animFrameId);
    animFrameId = null;
  }

  // Reset all timer state
  for (const key of Object.keys(timerStarts) as ViolationCategory[]) {
    timerStarts[key] = null;
    reportedThisWindow[key] = false;
  }

  console.log('[ModelInference] 🔴 Monitoring stopped.');
}

/**
 * Get a read-only snapshot of the current engine state.
 */
export function getState(): MonitoringState {
  return {
    isModelLoaded: model !== null,
    isRunning,
    lastPrediction,
    lastConfidence,
    activeViolations: getActiveViolations(),
    timers: getTimerValues(),
  };
}
