## Approach
- Think before acting. Read existing files before writing code.
- Be concise in output but thorough in reasoning.
- Prefer editing over rewriting whole files.
- Do not re-read files you have already read unless the file may have changed.
- Test your code before declaring done.
- No sycophantic openers or closing fluff.
- Keep solutions simple and direct.
- User instructions always override this file.

## Output
- Return code first. Explanation after, only if non-obvious.
- No inline prose. Use comments sparingly - only where logic is unclear.
- No boilerplate unless explicitly requested.

## Code Rules
- Simplest working solution. No over-engineering.
- No abstractions for single-use operations.
- No speculative features or "you might also want..."
- No docstrings or type annotations on code not being changed.
- No error handling for scenarios that cannot happen.
- Three similar lines is better than a premature abstraction.

## Formatting
- No em dashes, smart quotes, or decorative Unicode symbols.
- Plain hyphens and straight quotes only.
- Natural language characters (Korean, accented letters, CJK, etc.) are fine when content requires them.
- Code output must be copy-paste safe.

## Project Context
- Python Flask backend (server.py) on port 5001
- Google AI APIs: Imagen 4.0 (images), Veo 3.1 (video), Gemini (audio TTS)
- Frontend: static HTML/JS in static/
- TouchDesigner extension: td_extension.py
- API keys via .env (BYOK model) - never commit keys
- Assets saved to assets/ and ~/Downloads/
- FFmpeg used for ProRes 422 conversion (ffmpeg_utils.py)
