# Next.js + Supabase Atlas Example

Run Code Atlas Pro against a Next.js/Supabase repository:

```bash
node ../../src/code-atlas-pro/scripts/generate-code-atlas.mjs \
  --root /path/to/your/repo \
  --out docs/code-atlas
```

Useful refs normally look like:

- `C.2`: route and navigation config.
- `R.2.5`: authenticated app routes.
- `D.1`: server-side domains.
- `DB.1`: Supabase schemas and migrations.
- `DOC.3`: architecture documents.

After generation, ask the agent to expand refs instead of guessing files:

```text
Use $code-atlas-pro to expand R.2.5 and locate the team projects page.
```
