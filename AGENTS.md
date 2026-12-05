### GLOBAL MANDATORY WORKFLOW:
1. **Git Safety:** Always verify you are on branch `ai-dev` (`git checkout -B ai-dev`) before modifying files. NEVER commit or push to `main`.
2. **Context First:** If `ARCHITECTURE.md` exists in the workspace, read it first to understand existing module boundaries and state schema before planning or editing.
3. **Workflow:** For non-trivial tasks, plan first (list files and changes), then implement, then debug until clean.
4. **Zero-Bug Verification:** Before finishing, run/test the app via terminal or browser check to ensure zero syntax, runtime, or console errors. Fix any broken behavior before proceeding.
5. **Documentation & Git Sync:** Update `ARCHITECTURE.md` if new files or major structures were added. Then stage (`git add .`), commit with a Conventional Commit message (`feat:`, `fix:`, `style:`), and push (`git push -u origin ai-dev`).
6. **Language:** Always summarize final results and instructions to the user in concise Vietnamese.