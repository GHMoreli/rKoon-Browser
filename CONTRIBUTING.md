# Contributing to rKoon

Thank you for contributing to rKoon Browser!

1. Fork this repository and create a branch (`feat/...` or `fix/...`).
2. Keep chrome scripts **zero `innerHTML`** (use `createElementNS`, `createXULElement`, `textContent`).
3. Never reparent `<browser remote="true">` nodes; use CSS flex/order for layout shifts.
4. Run `python scripts/process_assets.py && python scripts/generate-rkoon-icons.py && python build.py`.
5. Run the brand audit (`rg -i "firefox|mozilla-logo" branding/rkoon/ src/`).
6. Submit a Pull Request describing changes and test screenshots.
