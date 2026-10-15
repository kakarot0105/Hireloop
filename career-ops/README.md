# career-ops (vendored)

Minimal career-ops bundle shipped with Hireloop so PDF generation and autofill
work without a separate external checkout.

## Setup

```bash
cd career-ops
npm install
npx playwright install chromium
```

Or set `CAREER_OPS_PATH` to an external career-ops checkout.

## Layout

| Path | Purpose |
|------|---------|
| `generate-pdf.mjs` | HTML → PDF via Playwright |
| `templates/cv-template.html` | Resume HTML shell |
| `data/pipeline.md` | Job queue file |
| `output/` | Generated PDFs |
| `reports/` | Evaluation / apply reports |
