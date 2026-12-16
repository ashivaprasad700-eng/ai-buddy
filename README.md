cd C:\dev\ai-buddy
@'
# 🌌 Nova — Cognitive AI Study Buddy & Companion

> **A local-first, multimodal AI study companion engineered for deep conceptual mastery, active recall, and zero-distraction focus.**

---

## ⚡ What Makes Nova Different?

Most AI chat interfaces are generic text wrappers. Nova is engineered specifically for **rigorous academic learning, interactive problem-solving, and concept retention**.
┌────────────────────────────────────────────────────────────────────────┐
│ NOVA ARCHITECTURE │
│ │
│ [ 3-Tier Depth Switch ] ──► [ Feynman / Balanced / Exam Mode ] │
│ [ Multi-Modal Engine ] ──► [ Native PPTX/PDF/Image Text Layers ] │
│ [ Context Delimiters ] ──► [ Strict <<<FILE>>> Isolation ] │
│ [ Doubt Drawer Panel ] ──► [ Threaded In-Context Dissections ] │
│ [ Non-Destructive Edit] ──► [ Branch Versioning & Superseded Links ] │
│ [ Native Declarative ] ──► [ JSON Step-Flow & Responsive Columns ] │
└────────────────────────────────────────────────────────────────────────┘

### 1. 🎯 Dynamic 3-Tier Depth Control (Without Context Loss)
Switch explanation depth on the fly with a single click — no need to re-prompt or reset your chat:
* **Simple**: Feynman technique mode. Intuitive physical analogies, jargon-free explanations, plain English.
* **Standard**: Balanced academic rigor. Step-by-step logic, code traces, and core conceptual trade-offs.
* **Exam Ready**: High-yield syllabus mode. Time/space complexities, formal proofs, edge cases, marking scheme breakdowns, anti-patterns, and viva preparation questions.

### 2. 🧩 In-Context "Doubt Panel" Threading
Instead of cluttering your main study thread with quick side-questions:
* Click **Ask Doubt** on any specific assistant explanation.
* A resizable side panel opens focused strictly on that single response.
* Persistent counter chips track how many doubts were resolved per concept.
* Desktop panel features drag-to-resize with memory persistence and keyboard navigation.

### 3. 📊 Native Responsive Visualizations (`nova-visual`)
Nova doesn't just output plaintext or broken ASCII diagrams. It dynamically emits declarative visual structures:
* **Step Flows**: Sequential execution pathways, compiler stages, and algorithmic state transitions.
* **Architecture Columns**: Side-by-side comparative matrices (e.g., RISC vs. CISC, Process vs. Thread) that auto-collapse into mobile-friendly cards using CSS Container Queries.
* **Streaming Tolerance**: Custom JSON salvage parser renders visualizations live as tokens stream in.

### 4. 🗂️ Non-Destructive Message Editing & Version History
Unlike standard chat bots that erase history when you edit a prompt:
* Editing an earlier turn preserves the original prompt and answer as **superseded**.
* All associated doubt threads and notes remain accessible.
* The conversation branches cleanly without breaking foreign keys or context integrity.

### 5. 📑 Deep Document Ingestion Engine (PDF, PPTX, Images)
* **Direct Presentation Parser**: Slides are indexed (`[Slide 1]`, `[Slide 2]`) with shape text, grouped tables, and notes extracted up to 300 slides.
* **PDF Layer Extraction**: Extracts text layers directly without external OCR overhead.
* **Unambiguous Marker Wrapping**: Injected documents use strict boundary delimiters (`<<<BEGIN FILE CONTENT>>> ... <<<END FILE CONTENT>>>`), preventing the model from hallucinating or claiming it cannot view attached files.

### 6. 🎙️ Full Duplex Voice & Audio History
* Web Speech API integration with custom animated buddy orb.
* Real-time full-screen voice overlay for hands-free audio review sessions.
* Spoken responses automatically saved as audio session cards in the chat stream.

### 7. 🛡️ Calibrated Uncertainty & Strict Teaching Rules
* Built-in prompt contracts: Nova **never** invents fake academic citations, chapter numbers, or non-existent URLs.
* When information is ambiguous, Nova stops to ask **one** clarifying question rather than guessing.
* Answers always start with a high-signal TL;DR and conclude with an interactive `Quick check:` knowledge-verification question.

---

## 🛠️ Tech Stack

* **Frontend**: React 18, Vite, Lucide Icons, Remark GFM (tables & strikethrough), Rehype Highlight (syntax highlighted code blocks with per-block copy), CSS Container Queries.
* **Backend**: FastAPI (Python 3.11+), SQLAlchemy ORM, SQLite, Pydantic v2 validation.
* **LLM Engine**: Google Gemini API via official SDK with streaming NDJSON (`application/x-ndjson`) framing and lease-guarded concurrency locks.
* **Document Processing**: `pypdf`, `python-pptx`, native binary header verification.

---

## 🚀 Quickstart Guide

### Prerequisites
* [Node.js 18+](https://nodejs.org/)
* [Python 3.11+](https://www.python.org/)
* A [Google Gemini API Key](https://aistudio.google.com/apikey)

### 1. Clone the repository
```bash
git clone https://github.com/ashivaprasad700-eng/ai-buddy.git
cd ai-buddy