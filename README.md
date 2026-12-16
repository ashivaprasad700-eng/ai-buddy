<div align="center">

# NOVA

### Cognitive AI Study Buddy & Learning Companion

**Understand deeper. Learn smarter. Remember longer.**

A locally hosted, multimodal AI learning platform designed for
conceptual understanding, interactive problem-solving, active recall,
and personalized academic assistance.

![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=for-the-badge&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![Gemini](https://img.shields.io/badge/Google_Gemini-4285F4?style=for-the-badge&logo=google&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)

[Overview](#overview) •
[Features](#key-features) •
[Architecture](#system-architecture) •
[Installation](#installation-and-setup) •
[Roadmap](#future-roadmap)

</div>

---

## Overview

**Nova** is an AI-powered academic learning companion that transforms
traditional chatbot interactions into structured, interactive, and
personalized learning experiences.

Unlike general-purpose AI assistants, Nova focuses on helping students
understand concepts rather than simply generating answers.

The platform combines large language models, document processing,
dynamic visualizations, persistent conversation memory, voice
interaction, and adaptive explanation modes within a unified
learning environment.

Nova is designed for students, particularly those studying engineering,
computer science, mathematics, and other technical subjects.

---

## Problem Statement

Traditional AI-based learning platforms often present several challenges:

- Generic explanations that do not adapt to a student's knowledge level.
- Long conversations that become difficult to navigate.
- Loss of context when asking additional questions.
- Limited support for interactive technical visualizations.
- Difficulty studying directly from academic documents.
- Loss of previous responses when editing conversations.
- Excessive dependence on generated answers instead of active learning.

Nova addresses these challenges through a structured learning
architecture that prioritizes understanding, continuity, and
knowledge retention.

---

## Key Features

### 1. Adaptive Three-Level Explanation System

Nova allows students to dynamically adjust the depth of explanations
without restarting the conversation.

| Mode | Description | Best For |
| :--- | :--- | :--- |
| **Simple** | Easy explanations inspired by the Feynman technique, with intuitive examples | Beginners |
| **Standard** | Detailed explanations, step-by-step reasoning, and code examples | Regular learning |
| **Exam Ready** | Formal definitions, algorithms, proofs, complexities, and important concepts | Exams and viva preparation |

Students can switch between modes according to their learning needs
while maintaining conversation context.

### 2. Context-Aware Doubt Panel

Nova introduces a dedicated doubt-resolution system that keeps
the main conversation organized.

- Ask questions about an individual AI response.
- Open dedicated side conversations for specific concepts.
- Maintain separate contextual doubt threads.
- Preserve previous doubts and explanations.
- Track the number of doubts associated with each response.
- Resize the doubt panel according to personal preferences.
- Navigate the interface using keyboard controls.

This enables students to explore difficult concepts without disrupting
their main learning session.

### 3. Native Dynamic Visualizations

Nova generates structured visual explanations through its custom
`nova-visual` rendering system.

Supported visualization formats include:

- Sequential step flows.
- Algorithm execution stages.
- Process transitions.
- System architecture comparisons.
- Side-by-side conceptual explanations.
- Responsive information columns.

Visualizations are generated using declarative JSON structures and
rendered directly within the conversation.

A custom JSON recovery mechanism helps process incomplete visualization
data during streamed AI responses.

### 4. Multimodal Document Processing

Students can study directly from uploaded academic materials.

| File Type | Processing Capability |
| :--- | :--- |
| PDF | Extraction of embedded text |
| PPTX | Slide text, tables, shapes, and speaker notes |
| Images | Visual analysis through supported AI models |
| Text | Context-based explanation and analysis |

The presentation processing engine supports extraction from up to
300 slides.

Document contents are separated from user prompts using explicit
context boundaries.

This helps the AI distinguish uploaded learning material from
conversation instructions.

### 5. Non-Destructive Message Editing

Nova preserves conversation history when a previous prompt is edited.

- Original messages and responses are retained.
- Previous versions can be marked as superseded.
- Associated doubt threads remain connected.
- Updated conversations follow a new response path.
- Historical learning context is preserved.

This approach allows students to refine their questions without
unnecessarily losing previous explanations.

### 6. Voice-Based Learning

Nova integrates browser-based speech capabilities to support
hands-free learning.

- Speech-to-text input.
- Text-to-speech responses.
- Dedicated voice interaction interface.
- Animated voice indicator.
- Audio session history within conversations.

Voice functionality is useful for revision, pronunciation practice,
concept discussions, and hands-free study sessions.

Browser compatibility and microphone permissions may affect
voice functionality.

### 7. Persistent Memory and Learning Context

Nova maintains learning-related context across conversations.

The backend includes dedicated modules for:

- Conversation history.
- User memory.
- User profiles.
- Study management.
- Learning statistics.
- Reflection.
- Voice sessions.

Local database storage helps maintain continuity across study sessions.

### 8. Structured Academic Responses

Nova's teaching prompts encourage responses that include:

- Concise concept summaries.
- Step-by-step explanations.
- Relevant examples.
- Programming code and execution logic.
- Mathematical expressions.
- Time and space complexity analysis.
- Common mistakes and edge cases.
- Knowledge-verification questions.

Instead of focusing only on delivering answers, Nova encourages
students to actively understand and evaluate concepts.

### 9. Real-Time Response Streaming

Nova streams generated responses instead of waiting for the complete
answer before displaying it.

Technical capabilities include:

- NDJSON-based response streaming.
- Incremental frontend rendering.
- Streaming-compatible visualizations.
- Concurrency management.
- Configurable model fallback support.

### 10. Mathematical and Code Rendering

Nova provides readable formatting for technical academic content.

- Syntax-highlighted programming code.
- Individual code-block copy controls.
- Markdown tables.
- Mathematical equations using KaTeX.
- Structured technical explanations.
- Responsive content rendering.

---

## System Architecture

Nova follows a modular client-server architecture that separates
the user interface, application logic, AI processing, and storage.

```mermaid
flowchart TD
    U["Student"] --> UI["React Frontend"]

    UI --> CHAT["Chat Interface"]
    UI --> DOUBT["Doubt Panel"]
    UI --> VOICE["Voice Interface"]
    UI --> STUDY["Study Interface"]

    CHAT --> API["FastAPI Backend"]
    DOUBT --> API
    VOICE --> API
    STUDY --> API

    API --> AUTH["Authentication"]
    API --> CONTEXT["Context and Prompt Management"]
    API --> DOC["Document Processing"]
    API --> MEMORY["Memory and Study Services"]

    CONTEXT --> LLM["LLM Provider"]
    DOC --> CONTEXT
    MEMORY --> DB[("SQLite Database")]
    AUTH --> DB
    API --> DB

    LLM --> GEMINI["Google Gemini API"]
    LLM -. Optional configuration .-> OLLAMA["Ollama"]

    LLM --> STREAM["NDJSON Response Stream"]
    STREAM --> UI

    UI --> VISUAL["Nova Visual Renderer"]
    UI --> MARKDOWN["Markdown and KaTeX Renderer"]
```

---

## Application Workflow

```mermaid
sequenceDiagram
    actor Student
    participant Frontend
    participant Backend
    participant Database
    participant AI as LLM Provider

    Student->>Frontend: Enter question or upload document
    Frontend->>Backend: Send request
    Backend->>Database: Retrieve relevant context
    Database-->>Backend: Return stored information
    Backend->>Backend: Prepare prompt and document context
    Backend->>AI: Send structured request

    loop Response streaming
        AI-->>Backend: Generated response chunk
        Backend-->>Frontend: NDJSON response chunk
        Frontend-->>Student: Render response
    end

    Backend->>Database: Save conversation
```

---

## Technology Stack

### Frontend

| Technology | Purpose |
| :--- | :--- |
| React 19 | Component-based user interface |
| JavaScript | Frontend application logic |
| Vite | Development server and build system |
| CSS | Responsive layouts and interface styling |
| Lucide React | Interface icons |
| React Router | Client-side navigation |
| React Markdown | Markdown rendering |
| Remark GFM | GitHub-flavored Markdown support |
| Rehype Highlight | Syntax highlighting |
| KaTeX | Mathematical equation rendering |
| Web Speech API | Browser-based voice interaction |

### Backend

| Technology | Purpose |
| :--- | :--- |
| Python | Core backend programming |
| FastAPI | REST API and streaming endpoints |
| Uvicorn | ASGI application server |
| SQLAlchemy | Object-relational mapping |
| SQLite | Local persistent storage |
| Pydantic | Data validation and configuration |
| PyJWT | JSON Web Token authentication |
| bcrypt | Password hashing |
| HTTPX | HTTP communication |
| NumPy | Numerical operations |

### Artificial Intelligence and Document Processing

| Technology | Purpose |
| :--- | :--- |
| Google Gemini | Primary language model provider |
| Google GenAI SDK | AI model integration |
| Ollama | Optional local model integration |
| NDJSON | Structured response streaming |
| pypdf | PDF text extraction |
| python-pptx | PowerPoint content extraction |
| Prompt Engineering | Adaptive academic responses |
| Embeddings | Semantic memory representation |

---

## Engineering Highlights

| Component | Technical Approach |
| :--- | :--- |
| AI Integration | Configurable language model providers |
| Context Management | Structured prompts and document boundaries |
| Response Streaming | Incremental NDJSON communication |
| Conversation Editing | Non-destructive message versioning |
| Doubt Resolution | Response-linked conversation threads |
| Visualization | Declarative JSON rendering |
| Authentication | JWT-based authentication and password hashing |
| Data Persistence | SQLAlchemy ORM with SQLite |
| Responsive Design | CSS layouts and container queries |
| Configuration | Environment-based application settings |

---

## Project Structure

```text
ai-buddy/
│
├── backend/
│   ├── app/
│   │   ├── routers/           # API route modules
│   │   ├── services/          # Application and AI services
│   │   ├── main.py            # FastAPI entry point
│   │   ├── config.py          # Application configuration
│   │   ├── database.py        # Database configuration
│   │   ├── models.py          # Database models
│   │   ├── study_models.py     # Study-related models
│   │   └── reflection_models.py
│   │
│   ├── data/                  # Local runtime data
│   ├── requirements.txt      # Python dependencies
│   └── .env.example          # Environment variable template
│
├── frontend/
│   ├── src/                   # React application source
│   ├── package.json          # Frontend dependencies
│   └── vite.config.js        # Vite configuration
│
├── start-nova.vbs             # Windows startup helper
├── stop-nova.ps1              # Windows shutdown helper
├── package.json
├── .gitignore
└── README.md
```

Runtime directories and environment files may be created during setup.

---

## Installation and Setup

### Prerequisites

Ensure the following tools are installed:

- [Python 3.11 or newer](https://www.python.org/downloads/)
- [Node.js 22.12+ or a compatible newer LTS version](https://nodejs.org/)
- [Git](https://git-scm.com/)
- [Google Gemini API Key](https://aistudio.google.com/apikey)

The following setup instructions are intended for Windows PowerShell.

### Step 1: Clone the Repository

```powershell
git clone https://github.com/ashivaprasad700-eng/ai-buddy.git
cd ai-buddy
```

### Step 2: Configure the Backend

Navigate to the backend directory:

```powershell
cd backend
```

Create a Python virtual environment:

```powershell
python -m venv venv
```

Install the required dependencies:

```powershell
.\venv\Scripts\python.exe -m pip install --upgrade pip
.\venv\Scripts\python.exe -m pip install -r requirements.txt
```

### Step 3: Configure Environment Variables

Create the environment configuration file:

```powershell
Copy-Item .env.example .env
```

Open the file:

```powershell
notepad .env
```

Configure the required variables:

```env
GEMINI_API_KEY=your_gemini_api_key_here
SECRET_KEY=your_generated_secret_key_here
```

Generate a secure secret key using Python:

```powershell
.\venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))"
```

Replace the placeholder `SECRET_KEY` with the generated value.

Never upload the actual `.env` file or API keys to GitHub.

### Step 4: Install Frontend Dependencies

From the backend directory:

```powershell
cd ../frontend
npm install
```

### Step 5: Start the Application

The frontend includes a development script that starts both
the FastAPI backend and the Vite frontend.

```powershell
npm run dev
```

Alternatively, start both services separately.

**Terminal 1: Backend**

From the repository root:

```powershell
cd backend
.\venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

**Terminal 2: Frontend**

From the repository root:

```powershell
cd frontend
npm run dev:web
```

### Step 6: Access Nova

| Service | URL |
| :--- | :--- |
| Nova Application | http://localhost:5173 |
| Backend API | http://localhost:8000 |
| Swagger API Documentation | http://localhost:8000/docs |
| ReDoc Documentation | http://localhost:8000/redoc |
| Backend Health Check | http://localhost:8000/health |

---

## Environment Configuration

Nova supports environment-based configuration for its application
services and language model providers.

| Variable | Description |
| :--- | :--- |
| `GEMINI_API_KEY` | Google Gemini authentication key |
| `SECRET_KEY` | Secret used for JWT authentication |
| `LLM_PROVIDER` | Primary language model provider |
| `GEMINI_MODEL` | Gemini model identifier |
| `GEMINI_MODELS` | Optional comma-separated model fallback chain |
| `OLLAMA_FALLBACK` | Enables configured Ollama fallback |
| `OLLAMA_BASE_URL` | Local Ollama service URL |
| `OLLAMA_MODEL` | Local model identifier |
| `DATABASE_URL` | Database connection configuration |
| `FRONTEND_ORIGINS` | Allowed frontend origins |

Only configure additional variables when required.

Gemini is the default provider. Ollama integration requires
a separately configured local Ollama installation and compatible models.

---

## API Documentation

Nova provides automatically generated interactive API documentation
through FastAPI.

The backend contains the following API modules:

| Module | Responsibility |
| :--- | :--- |
| Authentication | User authentication and access tokens |
| Chat | AI conversations and response streaming |
| Doubts | Context-specific doubt conversations |
| Memory | Persistent learning context |
| Profile | User profile management |
| Reflection | Learning reflection functionality |
| Statistics | Learning-related statistics |
| Study | Study management |
| Voice | Voice interaction services |

Interactive API documentation is available at:

```text
http://localhost:8000/docs
```

---

## Building for Production

To generate the optimized frontend build:

```powershell
cd frontend
npm run build
```

The generated frontend files will be available in:

```text
frontend/dist/
```

To preview the generated frontend build:

```powershell
npm run preview
```

Production deployment requires additional configuration for
backend hosting, authentication, HTTPS, environment variables,
and frontend-to-backend communication.

---

## Testing

The backend includes Pytest as a testing dependency.

To run available backend tests:

```powershell
cd backend
.\venv\Scripts\python.exe -m pytest
```

To check the backend service status, open:

```text
http://localhost:8000/health
```

The health endpoint reports the application status and
configured LLM provider.

---

## Use Cases

Nova can be used for a wide range of academic activities:

| Use Case | Application |
| :--- | :--- |
| Engineering Education | Understanding technical subjects |
| Programming | Learning algorithms and debugging concepts |
| Exam Preparation | Revising important syllabus topics |
| Viva Preparation | Practicing conceptual questions |
| Document-Based Learning | Studying PDFs and presentations |
| Independent Learning | Exploring concepts at a personal pace |
| Voice Revision | Reviewing concepts through spoken interaction |
| Active Recall | Testing understanding through follow-up questions |
| Technical Comparisons | Visualizing differences between concepts |

---

## Security and Privacy

Nova uses a locally hosted application architecture with
persistent local database storage.

The application includes:

- JWT-based authentication.
- Password hashing using bcrypt.
- Environment-based secret management.
- Configurable CORS settings.
- Document format validation.
- Local storage for application data.
- Separation of document content and conversation prompts.

### Important Privacy Considerations

Nova uses Google Gemini as its default AI provider.

When Gemini is enabled, relevant prompts and document contents
may be transmitted to Google's API for processing.

Local hosting does not automatically mean that all AI processing
takes place offline.

Users should avoid uploading confidential documents, passwords,
personal records, or other sensitive information.

---

## Known Limitations

- Gemini-based functionality requires internet connectivity.
- AI-generated explanations may contain factual errors.
- Scanned PDFs without embedded text may require additional OCR support.
- Voice functionality depends on browser compatibility.
- API rate limits may affect response availability.
- Large documents may exceed model context limits.
- Local model behavior depends on the configured Ollama model
  and available system resources.
- The application has not been presented as an independently
  security-audited production service.

Nova is intended to assist learning, not replace textbooks,
qualified instructors, or independent verification.

---

## Future Roadmap

The following features represent possible future development goals.

- [ ] Spaced repetition and intelligent flashcards.
- [ ] Automatic quiz generation from academic documents.
- [ ] AI-generated personalized study schedules.
- [ ] Interactive knowledge graphs.
- [ ] Animated algorithm visualizations.
- [ ] Advanced learning progress analytics.
- [ ] Adaptive difficulty assessment.
- [ ] OCR support for scanned academic documents.
- [ ] Expanded offline AI capabilities.
- [ ] Collaborative study sessions.
- [ ] Mobile application support.
- [ ] Docker-based deployment.

---

## Contributing

Suggestions, bug reports, and contributions are welcome.

To contribute:

1. Fork the repository.
2. Create a new feature branch.
3. Implement your changes.
4. Test the changes locally.
5. Commit your changes.
6. Open a pull request.

```bash
git checkout -b feature/new-feature
git add .
git commit -m "Add new feature"
git push origin feature/new-feature
```

Ensure that API keys, environment files, personal information,
and local databases are not included in commits.

---

## Disclaimer

Nova is developed for educational and research purposes.

AI-generated responses should be independently verified,
particularly when used for examinations, academic submissions,
technical implementations, or important decisions.

The application is not intended to replace professional
academic instruction.

---

## Developer

<div align="center">

**Shivaprasad Ashtekar**

Artificial Intelligence & Data Science

CMR Institute of Technology, Bengaluru

[![GitHub](https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/ashivaprasad700-eng)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/shivaprasad-d-a-04b8003a8)

</div>

---

<div align="center">

### NOVA

**Built for curiosity. Designed for understanding.**

If you find this project useful, consider giving the repository a star.

</div>