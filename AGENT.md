## 🎯 Project Vision: "The Project IS the Document"

The application is a specialized workspace where research materials (Resources) and the manuscript (Sections) coexist. The AI doesn't just "chat"; it acts as a co-author with a "closed-book" requirement—it only knows what the user has uploaded.

---

## 🏗️ Core Architecture & Data Flow

The system follows a linear pipeline from raw data to a formatted academic paper.

### 1. The Ingestion Pipeline (Grounding the AI)

Before the AI can write, resources must be converted into a machine-readable format.

* **Source Types:** PDF, DOCX, and Web URLs.
* **The Process:**
1. **Parse:** Extract text from files/URLs.
2. **Chunk:** Break text into ~1800 character segments with overlap.
3. **Embed:** Convert text to vectors using `text-embedding-3-small`.
4. **Store:** Save in PostgreSQL using `pgvector`.



### 2. The Writing Workspace (User Experience)

The UI is a **Three-Panel Layout** (Non-tabbed):

* **Left (Resources):** Upload list, status indicators (Processing/Ready/Error), and summary actions.
* **Center (Sections Editor):** A vertical stack of Tiptap rich-text editors. Each section (Abstract, Intro, etc.) is a discrete database record.
* **Right (AI Chat):** A streaming chat interface that is **Context-Aware**. It knows which section the user is currently editing.

---

## 📑 Logical Entities (Database & State)

The AI agent should treat these entities as the single source of truth:

| Entity | Description | Key Behavior |
| --- | --- | --- |
| **Project** | The container for everything. | Tied to a specific `userId`. |
| **Resource** | A source file or URL. | Status moves from `pending` → `processing` → `ready`. |
| **Chunk** | A piece of a Resource. | Contains the `vector` for similarity search. |
| **Section** | A piece of the paper. | Has an `orderIndex` for sorting and `content` (HTML). |

---

## 🤖 AI Interaction Model

The AI agent must operate under **Strict Grounding Rules**:

* **RAG (Retrieval-Augmented Generation):** Every prompt triggers a similarity search in the vector DB.
* **Zero Fabrications:** If the sources don't contain the answer, the AI must admit it.
* **Contextual Awareness:** If the user is focused on the "Methodology" section, the AI prioritizes retrieval related to research methods.

---

## 📤 The "Expected Outcome" (Export)

The final goal is a professional academic artifact.

* **Format:** A single `.docx` file.
* **Logic:** The server gathers all `Sections`, sorts them by `orderIndex`, converts HTML to document paragraphs, and applies formal styling (Headings, 1-inch margins).

---

## 🛠️ Tech Stack Guardrails

When building/modifying, the AI must strictly adhere to:

* **Framework:** TanStack Start (use react-query for data fetching).
* **Styling:** Tailwind CSS v4 + **shadcn/ui**, vercel ai elemennts (strict use of CSS variables, no hex codes).
* **Database:** Drizzle ORM with PostgreSQL (`pgvector`).
* **AI SDK:** Vercel AI SDK for streaming and tool calling.
* **Validation:** Zod schemas for all data movement (Client ↔ Server).
* **forms:** tansack forms

Does this high-level structural guide align with how you want to direct your AI agent?
