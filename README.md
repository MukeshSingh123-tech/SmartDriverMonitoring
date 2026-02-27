<div align="center">

# 🛡️ DriverGuard

### Real-Time Driver Behaviour Monitoring System

[![Python](https://img.shields.io/badge/Python-3.10+-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://python.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev)
[![TensorFlow.js](https://img.shields.io/badge/TensorFlow.js-FF6F00?style=for-the-badge&logo=tensorflow&logoColor=white)](https://www.tensorflow.org/js)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://typescriptlang.org)
[![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![WebSocket](https://img.shields.io/badge/WebSocket-010101?style=for-the-badge&logo=socketdotio&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)
[![YOLOv8](https://img.shields.io/badge/YOLOv8-00FFFF?style=for-the-badge&logo=yolo&logoColor=black)](https://docs.ultralytics.com)
[![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev)

<br />

An AI-powered web system that monitors driver behaviour in real-time using webcam-based computer vision. Detects **phone usage**, **drowsiness**, and **looking away**, then alerts the driver and streams live status updates to an admin command center.

<br />

<img src="docs/home.png" alt="DriverGuard Home" width="700" />

</div>

---

## 📸 Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/driver_login.png" alt="Driver Login" /><br />
      <b>Driver Login</b> — Preset profiles for quick access
    </td>
    <td align="center" width="50%">
      <img src="docs/driver_monitor.png" alt="Driver Monitor" /><br />
      <b>Driver Monitor</b> — Real-time AI-powered monitoring
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="docs/admin_dashboard.png" alt="Admin Dashboard" /><br />
      <b>Admin Command Center</b> — Live fleet monitoring with WebSocket updates
    </td>
  </tr>
</table>

---

## ✨ Features

### 🎯 AI-Powered Detection
| Behaviour | Detection Method | Threshold |
|-----------|-----------------|-----------|
| 📱 **Phone Usage** | `talking_phone` / `texting_phone` class detection | > 4 seconds |
| 😴 **Drowsiness** | `eyes_closed` detection | > 3 seconds |
| 👀 **Looking Away** | `other_activities` / `turning` class detection | > 5 seconds |
| 🚨 **Critical Alert** | Combination of 2+ simultaneous violations | Immediate |

### 🖥️ Driver App
- One-click login with preset driver profiles (Driver-1, Driver-2) or custom names
- Real-time webcam inference using YOLOv8n-cls model running in the browser
- Visual violation overlay with severity indicators and duration tracking
- Audio alerts via Web Speech API + haptic vibration
- Automatic status reporting to the backend server

### 📊 Admin Dashboard
- Live fleet overview with driver count, active/warning/critical stats
- Per-driver cards showing real-time status, current violation, and duration
- Violation history log with timestamps
- **Zero-refresh updates** via WebSocket — no polling required
- Auto-reconnecting WebSocket client

### 🔧 Backend Server
- RESTful API for driver registration, violation logging, and status updates
- WebSocket endpoint for real-time event broadcasting to all dashboard clients
- In-memory data storage — zero external database dependencies
- CORS-enabled for seamless frontend integration

---

## 🏗️ System Architecture

<div align="center">
  <img src="docs/architecture.png" alt="System Architecture" width="700" />
</div>

```
┌─────────────────────┐       HTTP (REST)       ┌─────────────────────┐
│   Driver App        │ ──────────────────────▶  │   FastAPI Server    │
│   (Browser)         │  POST /violations        │   (Python)          │
│                     │  POST /drivers/status     │                     │
│  • React + Vite     │                          │  • In-Memory Store  │
│  • TensorFlow.js    │                          │  • REST API         │
│  • YOLOv8n-cls      │                          │  • WebSocket Hub    │
│  • Webcam Capture   │                          │                     │
└─────────────────────┘                          └──────────┬──────────┘
                                                            │
                                                  WebSocket │ (real-time)
                                                            │
                                                 ┌──────────▼──────────┐
                                                 │  Admin Dashboard    │
                                                 │  (Browser)          │
                                                 │                     │
                                                 │  • React + Vite     │
                                                 │  • WebSocket Client │
                                                 │  • Live Fleet View  │
                                                 └─────────────────────┘
```

---

## 🤖 Model Training

The AI model is a **YOLOv8n-cls** (classification) model trained on a custom driver behaviour dataset using [Ultralytics](https://docs.ultralytics.com).

### Training Configuration
| Parameter | Value |
|-----------|-------|
| **Model** | YOLOv8n-cls (1.44M parameters, 3.3 GFLOPs) |
| **Framework** | Ultralytics 8.4.18 + PyTorch 2.10 |
| **GPU** | NVIDIA Tesla T4 (15 GB VRAM) |
| **Dataset** | 5,091 train · 1,452 val · 733 test images |
| **Classes** | 5 (`other_activities`, `safe_driving`, `talking_phone`, `texting_phone`, `turning`) |
| **Epochs** | 25 |
| **Training Time** | ~46 minutes |
| **Final Accuracy** | **96.4% Top-1** · **100% Top-5** |
| **Inference Speed** | 0.2ms per image |

### Training Results

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/training_metrics.png" alt="Training Metrics" /><br />
      <b>Training Loss & Accuracy</b>
    </td>
    <td align="center" width="50%">
      <img src="docs/confusion_matrix.png" alt="Confusion Matrix" /><br />
      <b>Confusion Matrix</b>
    </td>
  </tr>
</table>

### Class Mapping
The model's 5 output classes are mapped to violation categories:

```
Model Output          →    Violation Category
─────────────────────────────────────────────
talking_phone         →    📱 phone
texting_phone         →    📱 phone
other_activities      →    👀 looking_away
turning               →    👀 looking_away
safe_driving          →    ✅ safe (no violation)
```

---

## 🛠️ Tech Stack

### Frontend
| Technology | Purpose |
|------------|---------|
| **React 18** | UI framework with functional components and hooks |
| **TypeScript** | Type-safe development |
| **Vite 5** | Lightning-fast build tool and dev server |
| **TailwindCSS 3** | Utility-first CSS with custom dark theme |
| **TensorFlow.js** | Browser-based ML inference (YOLOv8n-cls) |
| **shadcn/ui** | Accessible component library (Radix UI + TailwindCSS) |
| **Recharts** | Data visualization |
| **React Router** | Client-side routing |
| **Lucide React** | Icon library |
| **WebSocket API** | Real-time dashboard updates |
| **Web Speech API** | Voice alerts for violations |

### Backend
| Technology | Purpose |
|------------|---------|
| **Python 3.10+** | Server runtime |
| **FastAPI** | High-performance async web framework |
| **Uvicorn** | ASGI server with WebSocket support |
| **Pydantic** | Data validation and serialization |
| **WebSockets** | Real-time bidirectional communication |

### AI / ML
| Technology | Purpose |
|------------|---------|
| **YOLOv8n-cls** | Image classification model (Ultralytics) |
| **PyTorch** | Model training framework |
| **TensorFlow.js** | Browser model inference |
| **NVIDIA CUDA** | GPU-accelerated training (T4) |

---

## 🚀 Getting Started

### Prerequisites
- **Node.js** 18+ and **npm**
- **Python** 3.10+
- Modern browser with webcam access (Chrome/Edge recommended)

### Installation

**1. Clone the repository**
```bash
git clone https://github.com/yourusername/driver-behaviour-monitoring.git
cd driver-behaviour-monitoring
```

**2. Backend Setup**
```bash
cd backend
pip install -r requirements.txt
python -m uvicorn main:app --reload --port 8000
```

**3. Frontend Setup**
```bash
cd frontend
npm install
npm run dev
```

**4. Open the app**
- 🏠 Home: [http://localhost:8080](http://localhost:8080)
- 🚗 Driver App: [http://localhost:8080/driver](http://localhost:8080/driver)
- 📊 Admin Dashboard: [http://localhost:8080/admin](http://localhost:8080/admin)

---

## 📁 Project Structure

```
driver/
├── backend/
│   ├── main.py              # FastAPI server (REST + WebSocket)
│   └── requirements.txt     # Python dependencies
│
├── frontend/
│   ├── public/
│   │   └── tfjs_model/      # YOLOv8n-cls TensorFlow.js model
│   │       └── model.json
│   ├── src/
│   │   ├── components/
│   │   │   ├── AdminDashboard.tsx   # Live admin command center
│   │   │   ├── DriverLogin.tsx      # Driver selection screen
│   │   │   ├── DriverMonitor.tsx    # Webcam monitoring interface
│   │   │   └── ui/                  # shadcn/ui components
│   │   ├── hooks/
│   │   │   ├── useDriverSession.ts  # Backend API integration
│   │   │   └── useWebcam.ts         # Camera access hook
│   │   ├── lib/
│   │   │   ├── modelInference.ts    # YOLO model loading & inference
│   │   │   └── violationDetector.ts # Threshold-based violation logic
│   │   ├── pages/
│   │   │   ├── Index.tsx            # Home page
│   │   │   ├── DriverPage.tsx       # Driver app entry
│   │   │   └── AdminPage.tsx        # Admin dashboard entry
│   │   ├── App.tsx                  # Root component with routing
│   │   ├── index.css                # Tailwind + custom dark theme
│   │   └── main.tsx                 # App entry point
│   ├── tailwind.config.ts
│   ├── vite.config.ts
│   └── package.json
│
├── docs/                    # Screenshots and documentation assets
└── README.md
```

---

## 🔌 API Reference

### REST Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check with driver/violation counts |
| `POST` | `/api/drivers/register` | Register or re-activate a driver |
| `POST` | `/api/drivers/{id}/status` | Update driver's live status |
| `POST` | `/api/drivers/{id}/deactivate` | Mark driver as inactive |
| `GET` | `/api/drivers/status` | Get all drivers with current state |
| `POST` | `/api/violations` | Log a violation event |
| `GET` | `/api/violations/history` | Get recent violations (last 200) |

### WebSocket

| Endpoint | Description |
|----------|-------------|
| `ws://localhost:8000/ws/dashboard` | Real-time event stream for admin dashboard |

**WebSocket Event Types:**
```json
{ "type": "init",           "drivers": [...], "violations": [...] }
{ "type": "driver_update",  "driver": { ... } }
{ "type": "new_violation",  "violation": { ... } }
```

---

## 🎮 Demo Flow

1. **Start servers** — Backend on `:8000`, Frontend on `:8080`
2. **Open Driver App** → Select **Driver-1** → Click **Start Camera**
3. **Perform violations** — Hold phone to face (> 4s), close eyes (> 3s), look away (> 5s)
4. **Open a second tab** → Select **Driver-2** → Perform different violations
5. **Open Admin Dashboard** → Watch both drivers update in real-time
6. **Logout Driver-1** → Dashboard shows Driver-1 as inactive, Driver-2 still active

---

## 📄 License

This project is open source and available under the [MIT License](LICENSE).

---

<div align="center">

**Built with ❤️ using React, FastAPI, and YOLOv8**

</div>
