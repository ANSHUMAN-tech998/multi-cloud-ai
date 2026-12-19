# AI-Ops Multi-Cloud Management & Optimization Dashboard

An AI-Powered Multi-Cloud Management and Optimization System dashboard prototype built for college project demonstrations. It simulates a live cloud dashboard interface monitoring telemetry, prediction analytics, and cost optimizations for an active host cloud node (AWS, Azure, or GCP).

---

## 🚀 Key Features

1. **Active Host Telemetry Overview**: Displays current host metrics (CPU %, Memory %, Latency, and active VM workload count) alongside live-streaming line charts updated every 2.5 seconds.
2. **AI Failure Prediction**: Implements radial gauge indicators showing failure probabilities, countdown timers, and an assessment log recording risks at 30-minute intervals.
3. **Interactive Cost Optimization**: Compares active cloud spend (in Indian Rupees `₹`) with target projections if workloads are transferred. Toggling recommendations dynamically calculates savings and updates the graphs.
4. **Automated Migration Control**: Animates a multi-stage failover pipeline (Predict → Select → Provision → Deploy → Sync States → Redirect Traffic → Health Check) with elapsed timers and progress bars. Once the sync finishes, the dashboard automatically transitions active host metrics to the target cloud.
5. **AI Post-Mortems Accordion**: Generates incident summaries and full-text root-cause analyses linked directly to active failovers.

---

## 🛠️ Tech Stack

* **Core**: React (built with Vite)
* **Styling**: Tailwind CSS (v3)
* **Data Visualization**: Recharts (for live performance & cost bar charts)
* **Icons**: Lucide React

---

## ⚙️ Prerequisites

To run this dashboard locally, you need:
* **Node.js**: Version 18.0.0 or higher
* **NPM**: Version 9.0.0 or higher

*(No database, AWS/Azure/GCP credentials, or Kubernetes configs are required. The entire data layer is self-contained and runs on a local pub/sub simulation loop in the browser.)*

---

## 🏃 Getting Started (Local Run)

Follow these steps to run the dashboard on your computer:

1. **Download & Extract**: Extract the project zip folder onto your computer.
2. **Open Terminal**: Open a command prompt, terminal, or VS Code terminal inside the project directory (`Multi_Cloud`).
3. **Install Dependencies**: Run the following command to download the required React and chart libraries:
   ```bash
   npm install
   ```
4. **Start Development Server**: Start the local server by running:
   ```bash
   npm run dev
   ```
5. **View in Browser**: Open your browser and navigate to:
   👉 **[http://localhost:5173/](http://localhost:5173/)**

---

## 📦 Production Build & Deployment (Hosting Online)

To generate optimized production files that can be hosted on the web (e.g., Netlify, Vercel, or GitHub Pages):

1. **Build the Assets**: Run the build compiler:
   ```bash
   npm run build
   ```
2. **Deploy the Build**: 
   * This generates a folder named **`dist`** containing minified HTML, CSS, and JS.
   * You can drag and drop this **`dist`** folder directly into **Netlify** (free hosting) to generate a public link that you can share with anyone!
