# Code Style Rules

## Python/Django
- Follow PEP 8 standards
- Run `black .` after edits
- Use type hints for function signatures
- Document with docstrings including Security Implications

## JavaScript/TypeScript/React
- Use Prettier and ESLint
- Run `prettier --write .` after edits
- Prefer functional components with hooks
- Use TypeScript for type safety

## Modularization
- Keep main.py/index.ts as entrypoint only
- Offload features to feature_x.py with example callers
- One component per file in React
- Maximum 300 lines per file

## Documentation
- Document every method with docstrings
- Include Security Implications section
- Add API integration notes (Twilio, Supabase, etc)
- Update README for new features
