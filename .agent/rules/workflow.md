# Workflow Rules

## Task Management
- Use /plan before starting tasks
- Break tasks into sub-tasks under 1 hour
- Save to task.md and commit after each sub-task
- Save context to knowledge base for repeat workflows

## Git Workflow
- Commit frequently with descriptive messages
- Use `git diff` to preview changes before commit
- Create branches for major features
- Never commit secrets or .env files

## Editing Safety
- Preview all changes with view_file before applying
- Use `git checkout` to restore files if edits go wrong
- Generate diff patches for complex edits
- Verify file state after edits with git status

## E-commerce/SaaS Specific
- Always validate payments with try-catch
- Test payment APIs in isolation (sandbox mode)
- Log transaction IDs for debugging
- Implement idempotency for payment webhooks
