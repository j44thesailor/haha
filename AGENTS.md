### GLOBAL MANDATORY WORKFLOW:
1. **Git Safety:**
   - Before modifying any file, make sure you are on branch `ai-dev`: if it exists, run `git switch ai-dev`; if not, run `git switch -c ai-dev`. Then run `git merge main` to pick up merged changes.
   - NEVER use `git checkout -B`, `git reset --hard`, or `git push --force`.
   - NEVER commit or push to `main`.
2. **Credentials:** NEVER put tokens or passwords in remote URLs, files, or commits. If `git push` fails with an authentication error, stop and tell the user; do not try workarounds.
3. **Context First:** If `ARCHITECTURE.md` exists, read it first to understand module boundaries and the data schema before planning or editing.
4. **Delegation:**
   - As Orchestrator: delegate planning to **Plan**, implementation to **Code**, and error fixing to **Debug**.
   - In other modes: for non-trivial tasks, plan first (list files and changes), then implement, then debug until clean.
5. **Zero-Bug Verification:**
   - Before committing, run `node --check` on every changed JS file.
   - Confirm every file referenced in `index.html` exists.
   - Run `node tests/run.js`, phải pass.
   - Fix all errors before proceeding.
6. **Documentation & Git Sync:**
   - Update `ARCHITECTURE.md` when files or structures change.
   - Then `git add -A`, commit with a Conventional Commit message (`feat:`, `fix:`, `style:`, `refactor:`), and run `git push -u origin ai-dev`.
7. **Language:** Summarize final results and instructions to the user in concise Vietnamese.