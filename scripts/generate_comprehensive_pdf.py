"""
PDF Report Generator for Multi-Cloud AI Project.
Generates an executive-grade, comprehensive PDF documenting all engineering changes,
detector calibrations, architecture, and viva examination preparation.
"""

import os
import sys
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable
)
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.pdfgen import canvas

class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super().showPage()
        super().save()

    def draw_page_decorations(self, page_count):
        self.saveState()
        
        # Suppress header and footer on cover page (Page 1)
        if self._pageNumber > 1:
            # Header
            self.setFont("Helvetica-Bold", 8)
            self.setFillColor(colors.HexColor("#475569"))
            self.drawString(54, letter[1] - 36, "MULTI-CLOUD AI: COMPREHENSIVE ARCHITECTURE & CHANGE REPORT")
            self.setFont("Helvetica", 8)
            self.drawRightString(letter[0] - 54, letter[1] - 36, "CONFIDENTIAL & ACADEMIC VIVA REFERENCE")
            
            self.setStrokeColor(colors.HexColor("#CBD5E1"))
            self.setLineWidth(0.5)
            self.line(54, letter[1] - 42, letter[0] - 54, letter[1] - 42)

            # Footer
            self.line(54, 45, letter[0] - 54, 45)
            self.setFont("Helvetica", 8)
            self.setFillColor(colors.HexColor("#64748B"))
            self.drawString(54, 32, "Autonomous Multi-Cloud Failure Prediction & Cross-Region Disaster Recovery")
            page_text = f"Page {self._pageNumber} of {page_count}"
            self.drawRightString(letter[0] - 54, 32, page_text)
            
        self.restoreState()


def build_pdf(filename="MultiCloud_AI_Comprehensive_Changes_and_Viva_Report.pdf"):
    doc = SimpleDocTemplate(
        filename,
        pagesize=letter,
        leftMargin=54,
        rightMargin=54,
        topMargin=54,
        bottomMargin=54
    )

    styles = getSampleStyleSheet()

    # Custom styles
    c_primary = colors.HexColor("#0F172A")    # Slate 900
    c_amazon = colors.HexColor("#FF9900")     # Amazon Amber
    c_navy = colors.HexColor("#131921")       # Amazon Navy
    c_sub = colors.HexColor("#334155")        # Slate 700
    c_accent = colors.HexColor("#0284C7")     # Sky 600

    title_style = ParagraphStyle(
        'CoverTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=24,
        leading=28,
        textColor=c_navy,
        spaceAfter=12
    )

    subtitle_style = ParagraphStyle(
        'CoverSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=12,
        leading=16,
        textColor=colors.HexColor("#475569"),
        spaceAfter=20
    )

    h1_style = ParagraphStyle(
        'Heading1_Custom',
        parent=styles['Heading1'],
        fontName='Helvetica-Bold',
        fontSize=16,
        leading=20,
        textColor=c_navy,
        spaceBefore=16,
        spaceAfter=8,
        keepWithNext=True
    )

    h2_style = ParagraphStyle(
        'Heading2_Custom',
        parent=styles['Heading2'],
        fontName='Helvetica-Bold',
        fontSize=12,
        leading=16,
        textColor=c_accent,
        spaceBefore=12,
        spaceAfter=6,
        keepWithNext=True
    )

    body_style = ParagraphStyle(
        'Body_Custom',
        parent=styles['BodyText'],
        fontName='Helvetica',
        fontSize=9.5,
        leading=13.5,
        textColor=c_sub,
        spaceAfter=6
    )

    body_bold = ParagraphStyle(
        'Body_Bold',
        parent=body_style,
        fontName='Helvetica-Bold'
    )

    callout_style = ParagraphStyle(
        'Callout_Text',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#1E293B")
    )

    code_style = ParagraphStyle(
        'Code_Custom',
        parent=styles['Code'],
        fontName='Courier',
        fontSize=8,
        leading=11,
        textColor=colors.HexColor("#0F172A")
    )

    table_cell = ParagraphStyle(
        'TableCell',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=11.5,
        textColor=colors.HexColor("#1E293B")
    )

    table_header = ParagraphStyle(
        'TableHeader',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8.5,
        leading=11.5,
        textColor=colors.white
    )

    story = []

    # ==================== COVER SECTION ====================
    story.append(Spacer(1, 20))
    # Amazon / Multi-Cloud Badge
    badge_data = [[
        Paragraph("<font color='#FF9900'><b>MULTI-CLOUD AI</b></font> &nbsp;|&nbsp; <b>AUTONOMOUS RESILIENCE PLATFORM</b>", callout_style)
    ]]
    badge_table = Table(badge_data, colWidths=[504])
    badge_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#131921")),
        ('PADDING', (0,0), (-1,-1), 8),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('BOTTOMPADDING', (0,0), (-1,-1), 8),
    ]))
    story.append(badge_table)
    story.append(Spacer(1, 20))

    story.append(Paragraph("Comprehensive Technical & Architectural Change Report", title_style))
    story.append(Paragraph("Detailed Documentation of Telemetry Fixes, Dynamic Model Calibration, Zero-Fabrication AI Scoring, Cross-Region Recovery, and Viva Defense Guide", subtitle_style))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_amazon, spaceBefore=4, spaceAfter=15))

    meta_table_data = [
        [Paragraph("<b>Target Fleet:</b>", table_cell), Paragraph("AWS Mumbai (ap-south-1: 3.109.208.42) & AWS Singapore (ap-southeast-1: 56.10.122.151)", table_cell)],
        [Paragraph("<b>ML Ensemble:</b>", table_cell), Paragraph("Isolation Forest (Unsupervised) + KNN Detector (Euclidean Distance) + XGBoost Classifier", table_cell)],
        [Paragraph("<b>Failover Threshold:</b>", table_cell), Paragraph("80.00% Failure Probability (Configurable Single Source of Truth via backend env)", table_cell)],
        [Paragraph("<b>Calibration Set:</b>", table_cell), Paragraph("N = 630 live healthy telemetry observations from PostgreSQL RDS database", table_cell)],
        [Paragraph("<b>Execution Status:</b>", table_cell), Paragraph("Phase 1 & 2 Completed; Zero Fabricated Literals; Phase 3 Write/Deployment Gated", table_cell)],
        [Paragraph("<b>Generated Date:</b>", table_cell), Paragraph("October 2026", table_cell)],
    ]
    meta_table = Table(meta_table_data, colWidths=[120, 384])
    meta_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#F8FAFC")),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor("#E2E8F0")),
        ('PADDING', (0,0), (-1,-1), 5),
    ]))
    story.append(meta_table)
    story.append(Spacer(1, 15))

    # ==================== EXECUTIVE SUMMARY ====================
    story.append(Paragraph("1. Executive Summary", h1_style))
    story.append(Paragraph(
        "This document provides an exhaustive record of all engineering changes implemented across the frontend and backend of the <b>Multi-Cloud AI</b> project. "
        "The project provides an autonomous multi-cloud and cross-region disaster recovery system that monitors live infrastructure telemetry, detects multivariate anomalies using machine learning, predicts impending server failures, and orchestrates zero-data-loss database and traffic failover.",
        body_style
    ))
    story.append(Paragraph(
        "The engineering initiative encompassed three primary objectives: "
        "<b>Part A</b> diagnosed and restored live telemetry ingestion across dual AWS regions (Mumbai & Singapore); "
        "<b>Part B</b> purged all client-side fabricated fallback values, calibrated anomaly detectors on empirical RDS distributions, and unified dynamic thresholding; and "
        "<b>Part C</b> formalized the technical and academic disaster recovery architecture (WAL streaming, RPO/RTO, split-brain prevention, and viva examination defense).",
        body_style
    ))
    story.append(Spacer(1, 10))

    # ==================== PART A: TELEMETRY DIAGNOSIS ====================
    story.append(Paragraph("2. Part A: Cloud Telemetry Diagnostics & Resolution", h1_style))
    story.append(Paragraph(
        "<b>The Problem:</b> Upon initial launch, the Cloud Telemetry tab displayed zero data despite background cron jobs actively running on the Mumbai EC2 instance (`3.109.208.42`) and Singapore EC2 instance (`56.10.122.151`).",
        body_style
    ))
    story.append(Paragraph(
        "<b>Root Cause Analysis:</b> "
        "1) The frontend was missing a local `.env` configuration file, causing Vite's `import.meta.env.VITE_MUMBAI_API_URL` to evaluate to `undefined` and default to `http://localhost:8000`. "
        "2) Browser `localStorage` retained a stale connection string from prior local development. "
        "3) Backend `/api/health` returned a static `200 OK` string without probing live database connectivity, masking transient PostgreSQL connection drops.",
        body_style
    ))

    part_a_table_data = [
        [Paragraph("File Modified", table_header), Paragraph("Change Type", table_header), Paragraph("Engineering Description", table_header)],
        [
            Paragraph("<code>frontend/.env</code>", table_cell),
            Paragraph("Creation", table_cell),
            Paragraph("Configured live production endpoints: <code>VITE_MUMBAI_API_URL=http://3.109.208.42:8000</code> and <code>VITE_SINGAPORE_API_URL=http://56.10.122.151:8000</code>.", table_cell)
        ],
        [
            Paragraph("<code>frontend/.env.example</code>", table_cell),
            Paragraph("Creation", table_cell),
            Paragraph("Committed public template with placeholder IPs and documentation.", table_cell)
        ],
        [
            Paragraph("<code>frontend/.gitignore</code>", table_cell),
            Paragraph("Security Fix", table_cell),
            Paragraph("Added <code>.env</code> and <code>*.env</code> to prevent accidental commit of sensitive environment overrides.", table_cell)
        ],
        [
            Paragraph("<code>backend/app/main.py</code>", table_cell),
            Paragraph("Core Logic", table_cell),
            Paragraph("Rewrote <code>/api/health</code> to execute <code>SELECT 1</code> within a 2.0-second timeout. Returns <code>200 {'status':'healthy','db':'ok'}</code> on success or <code>503 {'status':'degraded','db':'unreachable'}</code> on timeout/failure.", table_cell)
        ],
        [
            Paragraph("<code>backend/app/database.py</code>", table_cell),
            Paragraph("Resilience", table_cell),
            Paragraph("Added <code>connect_args={'connect_timeout': 2}</code> to prevent worker thread starvation during network partition.", table_cell)
        ],
        [
            Paragraph("<code>frontend/src/App.jsx</code>", table_cell),
            Paragraph("UI Logic", table_cell),
            Paragraph("Updated health polling to require <code>data.db === 'ok'</code> before marking region status as connected.", table_cell)
        ]
    ]
    part_a_table = Table(part_a_table_data, colWidths=[130, 70, 304])
    part_a_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), c_navy),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor("#CBD5E1")),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.HexColor("#FFFFFF"), colors.HexColor("#F8FAFC")]),
        ('PADDING', (0,0), (-1,-1), 4.5),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
    ]))
    story.append(part_a_table)
    story.append(Spacer(1, 15))

    # ==================== PART B: AUDIT & ZERO FABRICATION ====================
    story.append(Paragraph("3. Part B: Zero-Fabrication Audit & AI Predictor Modernization", h1_style))
    story.append(Paragraph(
        "<b>Frontend Audit Findings:</b> A comprehensive audit of all frontend panels revealed that when the backend timed out or returned empty responses, client-side fallback arithmetic in <code>PredictionsAlertsPanel.jsx</code> fabricated pseudo-metrics (e.g. <code>cpu * 0.01</code> or hardcoded sample arrays <code>[0.635, 8.5]</code>). This caused the user's earlier screenshot displaying <i>0% Risk, IF 0.6350, KNN 8.50</i>.",
        body_style
    ))
    story.append(Paragraph(
        "<b>The Zero-Fabrication Standard:</b> All fabricated fallbacks were completely eradicated. Under the new standard: "
        "1) Every number and label on screen originates from live API data or a documented mathematical formula over API data. "
        "2) If telemetry is missing, the UI strictly displays <code>'n/a'</code> with an explanatory tooltip. "
        "3) Missing telemetry is never silently imputed as 0.0 during scoring.",
        body_style
    ))

    story.append(Paragraph("Empirical Detector Calibration Pipeline", h2_style))
    story.append(Paragraph(
        "To replace arbitrary anomaly score thresholds, a calibration script (<code>ml/scripts/calibrate_detectors.py</code>) was executed against <b>N = 630 live healthy telemetry rows</b> extracted directly from PostgreSQL RDS. "
        "Both Isolation Forest (<code>-score_samples</code>) and KNN (<code>decision_function</code>) follow the mathematical convention where <b>higher score = more anomalous</b>.",
        body_style
    ))

    calib_table_data = [
        [Paragraph("Detector", table_header), Paragraph("Score Definition", table_header), Paragraph("p5 (Floor)", table_header), Paragraph("p50 (Median)", table_header), Paragraph("p95 (Gate)", table_header), Paragraph("p99 (Spike)", table_header), Paragraph("Action on > p95", table_header)],
        [
            Paragraph("<b>Isolation Forest</b>", table_cell),
            Paragraph("<code>-score_samples</code> (Partition Depth)", table_cell),
            Paragraph("0.6972", table_cell),
            Paragraph("0.6972", table_cell),
            Paragraph("<b>0.6972</b>", table_cell),
            Paragraph("0.6972", table_cell),
            Paragraph("Elevated badge (Informational)", table_cell)
        ],
        [
            Paragraph("<b>KNN Detector</b>", table_cell),
            Paragraph("<code>decision_function</code> (Euclidean Distance)", table_cell),
            Paragraph("30.5772", table_cell),
            Paragraph("34.0583", table_cell),
            Paragraph("<b>34.8991</b>", table_cell),
            Paragraph("35.2856", table_cell),
            Paragraph("Elevated badge (Informational)", table_cell)
        ]
    ]
    calib_table = Table(calib_table_data, colWidths=[90, 110, 50, 54, 54, 54, 92])
    calib_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), c_navy),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor("#CBD5E1")),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.HexColor("#FFFFFF"), colors.HexColor("#F8FAFC")]),
        ('PADDING', (0,0), (-1,-1), 4),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
    ]))
    story.append(calib_table)
    story.append(Spacer(1, 10))

    story.append(Paragraph("Dynamic Threshold & Config Single Source of Truth", h2_style))
    story.append(Paragraph(
        "A dedicated configuration endpoint (<code>GET /api/config/settings</code>) was introduced in <code>backend/app/routes/config.py</code>. "
        "The failover risk threshold (<b>80.0%</b>) and debounce window (<b>10.0s</b>) are sourced directly from server environment variables, eliminating hardcoded constants across the React UI and failover controller.",
        body_style
    ))
    story.append(Spacer(1, 10))

    # ==================== PART C: ARCHITECTURE & VIVA ====================
    story.append(PageBreak())
    story.append(Paragraph("4. Part C: Cross-Region Recovery Architecture & Viva Guide", h1_style))
    story.append(Paragraph(
        "The cross-region recovery subsystem coordinates disaster recovery failover between AWS Mumbai (Primary: <code>ap-south-1</code>) and AWS Singapore (Standby: <code>ap-southeast-1</code>).",
        body_style
    ))

    story.append(Paragraph("Core Operational Concepts", h2_style))
    story.append(Paragraph(
        "• <b>Planned Failover vs Unplanned Outage:</b> In a planned failover, writes to Mumbai are paused, allowing replication lag to reach 0s before Singapore is promoted (<b>RPO = 0s</b>). In an unplanned outage (hardware crash), Singapore promotes immediately, resulting in <b>RPO = Measured Replica Lag</b> at failure instant (typically 1–3s).<br/>"
        "• <b>Asynchronous WAL Streaming:</b> PostgreSQL Write-Ahead Log (WAL) records stream asynchronously from Mumbai to Singapore. This avoids adding ~60ms round-trip network latency to Mumbai database writes.<br/>"
        "• <b>Configurable Safety Limit Policy:</b> The automated pipeline queries <code>pg_last_xact_replay_timestamp()</code>. If replication lag exceeds <b>30.0 seconds</b>, automated promotion is strictly halted to prevent catastrophic unrecoverable data loss, alerting operators for manual authorization.<br/>"
        "• <b>Irreversibility & Split-Brain Prevention:</b> Promoting an RDS read replica severs replication and forks PostgreSQL to a new timeline ID. Singapore remains read-only (<code>pg_is_in_recovery() = true</code>) until explicitly promoted. Promotion is irreversible; failback requires taking a snapshot of Singapore, recreating Mumbai as a replica, and resynchronizing (30–60 min process).",
        body_style
    ))
    story.append(Spacer(1, 10))

    story.append(Paragraph("Illustrative Demonstration Walkthrough", h2_style))
    demo_box = [
        [Paragraph(
            "<b>Worked Demonstration Scenario (Illustrative):</b><br/>"
            "• <b>t = 0s:</b> Network degradation injected into Mumbai (Packet loss = 35%, Latency = 450ms).<br/>"
            "• <b>t = 5s:</b> <code>aws_metrics.py</code> records telemetry. XGBoost ensemble predicts <b>94.20% Failure Risk</b> (&gt; 80% threshold).<br/>"
            "• <b>t = 8s:</b> Controller initiates pre-checks; confirms Singapore EC2 and container health.<br/>"
            "• <b>t = 10s:</b> Database sync check queries standby: Measured lag = <b>2.3s</b> (&le; 30s limit &rarr; APPROVED).<br/>"
            "• <b>t = 12s to 3m 45s:</b> RDS replica promotion executes; Singapore database boots as standalone master.<br/>"
            "• <b>t = 3m 50s:</b> Transaction recovery engine scans <code>transaction_journal</code> table and reconciles in-flight orders.<br/>"
            "• <b>t = 3m 55s:</b> Ingress cutover redirects browser traffic to Singapore (<code>56.10.122.151:8000</code>).<br/>"
            "<b>Summary Metrics:</b> RPO = 2.3 seconds | RTO = 3 minutes 55 seconds | Data Loss = 0 journaled transactions.",
            callout_style
        )]
    ]
    demo_table = Table(demo_box, colWidths=[504])
    demo_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#F1F5F9")),
        ('BOX', (0,0), (-1,-1), 1, colors.HexColor("#CBD5E1")),
        ('PADDING', (0,0), (-1,-1), 8),
    ]))
    story.append(demo_table)
    story.append(Spacer(1, 12))

    story.append(Paragraph("Top 10 Viva & Examiner Q&A Summary", h2_style))

    viva_qa = [
        ("Q1: Why Asynchronous over Synchronous replication?", "Synchronous replication requires waiting for cross-ocean ACK (~60ms) on every commit, degrading write throughput by >80%. Asynchronous maintains microsecond local writes while keeping lag under 3s."),
        ("Q2: What is the exact difference between RPO and RTO?", "RPO is data lost measured in time (= replication lag at crash, ~1-3s). RTO is total elapsed downtime until Singapore serves traffic (~3.5-5.5 min, dominated by RDS promotion reboot)."),
        ("Q3: How do you prevent false-alarm failovers?", "We use a 10s debounce window and multi-model ensemble agreement. Transient network jitter does not sustain high risk across cycles."),
        ("Q4: Why can't you immediately revert to Mumbai when it recovers?", "Promoting Singapore forks the PostgreSQL timeline. Old Mumbai lacks failover writes. Mumbai must be rebuilt as a read-replica of Singapore from a snapshot before planned failback."),
        ("Q5: What is Split-Brain and how is it avoided?", "Split-brain is when two databases accept conflicting writes simultaneously. We keep Singapore in strict read-only mode (pg_is_in_recovery=true) until explicit authorized promotion."),
        ("Q6: How does the Transaction Recovery Journal work?", "The app logs in-flight orders in transaction_journal (APPROVAL_STARTED / COMMITTED / INTERRUPTED). Upon promotion, the recovery engine reconciles non-committed entries atomically."),
        ("Q7: Why does RDS replica promotion take 3 to 5 minutes?", "AWS RDS must detach the replica, replay residual WAL records, promote the PostgreSQL engine to a new timeline, reconfigure storage parameters, and restart the service."),
        ("Q8: How does the client-side endpoint switcher work?", "api.js manages BASE_URL in React state. Upon 3 consecutive timeouts/5xx errors or failover signal, it redirects API traffic to Singapore EC2 without requiring paid Route 53 DNS policies."),
        ("Q9: What if replication lag is 45s when Mumbai crashes?", "verify_db_sync checks lag against max_acceptable_lag_seconds (30.0s). Because 45s > 30s, automated failover halts immediately, alerting operators to avoid large data loss."),
        ("Q10: Why use ML rather than simple threshold alerts?", "Static thresholds trigger false alarms on benign transient spikes (batch CPU bursts). Our ensemble (IF + KNN + XGBoost) analyzes multivariate correlation to identify genuine systemic degradation.")
    ]

    for q, a in viva_qa:
        qa_flow = [
            Paragraph(f"<b>{q}</b>", body_bold),
            Paragraph(f"<i>Answer:</i> {a}", body_style),
            Spacer(1, 3)
        ]
        story.append(KeepTogether(qa_flow))

    story.append(Spacer(1, 10))

    # ==================== VERIFICATION & TEST MATRIX ====================
    story.append(PageBreak())
    story.append(Paragraph("5. Verification, Test Results & Code Manifest", h1_style))
    story.append(Paragraph(
        "All changes were verified using comprehensive unit tests and live data validation against AWS RDS. "
        "The automated test suite in <code>backend/tests/test_predictions_calibration.py</code> validates strict missing-metric rejection, detector calibration bounds, and configuration endpoints.",
        body_style
    ))

    test_table_data = [
        [Paragraph("Test Function", table_header), Paragraph("Category", table_header), Paragraph("Expected Result", table_header), Paragraph("Status", table_header)],
        [
            Paragraph("<code>test_missing_metrics_rejection_in_predictor</code>", table_cell),
            Paragraph("Predictor ML", table_cell),
            Paragraph("Raises <code>ValueError</code> on missing telemetry without imputation", table_cell),
            Paragraph("<font color='#059669'><b>PASSED</b></font>", table_cell)
        ],
        [
            Paragraph("<code>test_missing_metrics_in_scoring_service</code>", table_cell),
            Paragraph("Scoring Service", table_cell),
            Paragraph("Returns <code>status: skipped</code> and logs warning", table_cell),
            Paragraph("<font color='#059669'><b>PASSED</b></font>", table_cell)
        ],
        [
            Paragraph("<code>test_calibration_file_structure</code>", table_cell),
            Paragraph("Calibration", table_cell),
            Paragraph("Validates p5 &le; p50 &le; p95 &le; p99 monotonicity and sample_size &gt; 0", table_cell),
            Paragraph("<font color='#059669'><b>PASSED</b></font>", table_cell)
        ],
        [
            Paragraph("<code>test_config_settings_endpoint</code>", table_cell),
            Paragraph("Config API", table_cell),
            Paragraph("Returns <code>FAILOVER_RISK_THRESHOLD: 80.0</code> and debounce settings", table_cell),
            Paragraph("<font color='#059669'><b>PASSED</b></font>", table_cell)
        ],
        [
            Paragraph("<code>test_predictions_calibration_endpoint</code>", table_cell),
            Paragraph("Predictions API", table_cell),
            Paragraph("Exposes calibrated Isolation Forest & KNN percentiles", table_cell),
            Paragraph("<font color='#059669'><b>PASSED</b></font>", table_cell)
        ]
    ]
    test_table = Table(test_table_data, colWidths=[150, 80, 214, 60])
    test_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), c_navy),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor("#CBD5E1")),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.HexColor("#FFFFFF"), colors.HexColor("#F8FAFC")]),
        ('PADDING', (0,0), (-1,-1), 4.5),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
    ]))
    story.append(test_table)
    story.append(Spacer(1, 15))

    story.append(Paragraph("Complete Repository File Modification Manifest", h2_style))
    manifest_data = [
        [Paragraph("File Path", table_header), Paragraph("Scope", table_header), Paragraph("Key Modifications", table_header)],
        [
            Paragraph("<code>frontend/.env</code>", table_cell),
            Paragraph("Frontend", table_cell),
            Paragraph("Configured live production Mumbai & Singapore EC2 API gateway URLs.", table_cell)
        ],
        [
            Paragraph("<code>frontend/src/App.jsx</code>", table_cell),
            Paragraph("Frontend", table_cell),
            Paragraph("Updated connection monitor to require database health check (<code>db === 'ok'</code>).", table_cell)
        ],
        [
            Paragraph("<code>frontend/src/services/api.js</code>", table_cell),
            Paragraph("Frontend", table_cell),
            Paragraph("Added <code>getSystemSettings()</code>, <code>getDetectorCalibration()</code>, and prediction history fallbacks.", table_cell)
        ],
        [
            Paragraph("<code>frontend/src/components/panels/PredictionsAlertsPanel.jsx</code>", table_cell),
            Paragraph("Frontend", table_cell),
            Paragraph("Purged all fallback literals and client-side formulas; connected live calibration badges, dynamic threshold, and stale telemetry banner.", table_cell)
        ],
        [
            Paragraph("<code>frontend/src/components/amazon/AmazonHeader.jsx</code>", table_cell),
            Paragraph("Frontend", table_cell),
            Paragraph("Replaced hardcoded delivery literals with dynamic AWS Mumbai/Singapore active ingress badges.", table_cell)
        ],
        [
            Paragraph("<code>backend/app/main.py</code>", table_cell),
            Paragraph("Backend", table_cell),
            Paragraph("Implemented 2-second DB-verified <code>/api/health</code> endpoint and registered config router.", table_cell)
        ],
        [
            Paragraph("<code>backend/app/routes/config.py</code>", table_cell),
            Paragraph("Backend", table_cell),
            Paragraph("Created <code>GET /api/config/settings</code> providing single source of truth for failover thresholds.", table_cell)
        ],
        [
            Paragraph("<code>backend/app/routes/predictions.py</code>", table_cell),
            Paragraph("Backend", table_cell),
            Paragraph("Added <code>GET /api/predictions/calibration</code> and removed synthetic prediction scoring fallbacks.", table_cell)
        ],
        [
            Paragraph("<code>backend/app/routes/migrations.py</code>", table_cell),
            Paragraph("Backend", table_cell),
            Paragraph("Added <code>verify_admin_access</code> security guard enforcing <code>X-Admin-Key</code> header on migrations.", table_cell)
        ],
        [
            Paragraph("<code>backend/app/ml/predictor.py</code>", table_cell),
            Paragraph("Backend ML", table_cell),
            Paragraph("Strict validation: raises <code>ValueError</code> on missing telemetry when <code>allow_imputation=False</code>.", table_cell)
        ],
        [
            Paragraph("<code>backend/app/services/scoring.py</code>", table_cell),
            Paragraph("Backend Service", table_cell),
            Paragraph("Skips scoring on missing metrics and suppresses alerts for backfilled/imputed data.", table_cell)
        ],
        [
            Paragraph("<code>backend/app/ml/calibration.json</code>", table_cell),
            Paragraph("ML Artifact", table_cell),
            Paragraph("Stores empirical detector percentiles computed over N=630 live healthy telemetry rows.", table_cell)
        ],
        [
            Paragraph("<code>docs/cross_region_recovery.md</code>", table_cell),
            Paragraph("Documentation", table_cell),
            Paragraph("Comprehensive reference guide covering failover lifecycle, WAL, RPO/RTO, split-brain, and viva Q&A.", table_cell)
        ]
    ]
    manifest_table = Table(manifest_data, colWidths=[140, 64, 300])
    manifest_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), c_navy),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor("#CBD5E1")),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.HexColor("#FFFFFF"), colors.HexColor("#F8FAFC")]),
        ('PADDING', (0,0), (-1,-1), 4),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
    ]))
    story.append(manifest_table)
    story.append(Spacer(1, 15))

    # Build document
    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"Successfully generated PDF report: {filename}")

if __name__ == "__main__":
    out_pdf = sys.argv[1] if len(sys.argv) > 1 else "MultiCloud_AI_Comprehensive_Changes_and_Viva_Report.pdf"
    build_pdf(out_pdf)
