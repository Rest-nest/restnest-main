# Security Rules

## Deny Risky Commands Without Approval

- No `rm -rf` or destructive delete commands
- No `sudo` or elevated privilege commands
- No `curl | bash` or piped execution
- No browser automation without explicit approval
- No direct database modifications without backup

## API Security

- Always validate payments/subscriptions with try-catch
- Test APIs in isolation before integration
- Never log sensitive data (tokens, passwords, API keys)
- Use environment variables for all credentials

## Code Injection Prevention

- Sanitize all user inputs
- Use parameterized queries for database operations
- Validate file paths to prevent path traversal
