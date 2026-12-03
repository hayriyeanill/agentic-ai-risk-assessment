# Agentic AI Risk Matrix Generator

A full-stack (React + Express + Gemini API) web application that analyzes enterprise process maps through a five-stage, human-in-the-loop workflow to produce an **Agentic AI Risk–Control–Action Matrix**.

## Features

- **Five-Stage Controlled Workflow:**
  1. **Scenario Generation:** Analyzes the uploaded process map to generate a 200–300 word Agentic AI usage scenario.
  2. **Scenario Metadata Card Generation:** Evaluates the approved scenario to produce a two-column (`Field` | `Value`) *Scenario Metadata Card* table covering all 19 required fields.
  3. **Risk Identification and Classification:** Identifies 6–8 key scenario-specific risks from the approved metadata card and outputs an 8-column *Risk Register* table.
  4. **Risk Control Matrix Generation:** Combines the approved *Scenario Metadata Card* and *Risk Register* to create an 11-column *Risk–Control–Action Matrix*.
  5. **Risk Control Matrix Review and Validation:** Reviews the approved *Scenario Metadata Card*, *Risk Register*, and *Risk Control Matrix* together to produce two separate outputs: **Validation Report** and **Revised Risk Control Matrix**.
- **Per-Stage Export Functionality:**
  - **Stage 1 (Scenario Definition):** Download as Markdown (`.md`).
  - **Stage 2 (Metadata Card):** Download as UTF-8 BOM CSV (`.csv`).
  - **Stage 3 (Risk Register):** Download as UTF-8 BOM CSV (`.csv`).
  - **Stage 4 (Risk Control Matrix):** Download as UTF-8 BOM CSV (`.csv`).
  - **Stage 5 (Validation Report & Revised Matrix):** Download Validation Report as Markdown (`.md`) and Revised Risk Control Matrix as UTF-8 BOM CSV (`.csv`).
- **Multi-Format Upload & PPTX Diagram Preservation:**
  - Supports uploading and previewing `PDF`, `PPTX`, `PNG`, and `JPG / JPEG` files.
  - Parses `.pptx` files on the server (`server/pptxParser.ts`) into visual SVG slide previews and a structured flow graph preserving shapes, groups, arrowheads, connectors, tables, and embedded images, while also passing high-resolution rasterized PNG slide images to Gemini.
- **Human Approval & Downstream Invalidation:**
  - Every stage provides **Input**, **Prompt**, and **Output** panels along with **Run**, **Regenerate**, **Edit**, and **Approve and Continue** controls.
  - Outputs can be viewed and edited as plain/Markdown text or as dynamic tables (cell, row, and column editing).
  - Editing or regenerating an earlier stage automatically invalidates all downstream stage approvals.
  - Created and approved outputs persist across the browser session via `sessionStorage`.
- **Clean Output Formatting:**
  - Renders Markdown (bold, italic, code spans, lists, headings) and HTML break tags (`<br>`, `<br/>`) cleanly as formatted React nodes and actual line breaks.

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Vite 8
- **Backend:** Node.js (v22+), Express, Multer, JSZip, fast-xml-parser
- **AI:** `@google/genai` SDK (`gemini-4-hydrogen`, server-side only)

## Project Structure

```text
├── server.ts                       # Express server entry point and API routes
├── server/
│   ├── geminiService.ts            # Server-side @google/genai integration & response parsing
│   └── pptxParser.ts               # PPTX slide, shape, arrow, and connector parser
├── src/
│   ├── App.tsx                     # 5-stage state management, approval chain & session persistence
│   ├── config/
│   │   └── stagePrompts.ts         # Centralized prompt and column configuration for all 5 stages
│   ├── components/
│   │   ├── DocumentUploadPanel.tsx # File upload and PDF/PPTX/image previewer
│   │   ├── DynamicOutputEditor.tsx # Editable text and dynamic table editor
│   │   ├── FormattedContent.tsx    # Safe Markdown and HTML line break renderer
│   │   ├── StageWorkspace.tsx      # Per-stage Input / Prompt / Output workspace & export buttons
│   │   └── StepProgressBar.tsx     # 5-stage horizontal progress indicator
│   ├── types/
│   │   └── workflow.ts             # Workflow and document TypeScript interfaces
│   └── utils/
│       └── documentUtils.ts        # SVG-to-PNG rasterization, Markdown/table helpers & CSV/MD export
├── .env.example                    # Environment variable template
├── package.json
└── vite.config.ts
```

---

## How to Import and Try in Google AI Studio

You can easily import this repository into Google AI Studio to run, test, and customize the application directly within the AI Studio preview environment:

1. **Access Google AI Studio:**
   Open [Google AI Studio](https://aistudio.google.com/) and navigate to the App / Build workspace.
2. **Import Repository:**
   - Select **Import from GitHub** or upload the project archive.
   - Enter this repository URL or upload the project folder.
3. **Configure Gemini API Key:**
   - Ensure your `GEMINI_API_KEY` is configured in the AI Studio Secrets panel. AI Studio automatically injects it at runtime.
4. **Run and Test:**
   - The application automatically starts using `tsx server.ts` on port 3000.
   - Upload an enterprise process map (`.pdf`, `.pptx`, `.png`, or `.jpg`), step through the 5 stages, run Gemini analyses, edit outputs, and export finalized Markdown or CSV reports.

---

## Getting Started Locally

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Use `.env.example` as a reference to configure your environment variables:

- `GEMINI_API_KEY`: Required for server-side Gemini API calls.
- `PORT`: Server port in production (defaults to `3000`; development mode always binds to port `3000`).

### 3. Run in Development

```bash
npm run dev
```

The application will be available at `http://localhost:3000`.

### 4. Build & Run in Production

```bash
npm run build
NODE_ENV=production npm start
```

### 5. Type Check

```bash
npm run lint
```

## API Endpoints

- `GET /api/health` — Server health check.
- `POST /api/parse-document` — Validates uploaded `PDF`, `PPTX`, `PNG`, or `JPG/JPEG` files and parses `PPTX` slides into visual SVGs and structural diagram graphs.
- `POST /api/analyze` — Binds the active stage prompt with approved upstream stage outputs and uploaded document context, then executes server-side analysis via the Gemini API.
