# Code0 Usage in DevPulse

I used the **Code0 VS Code extension** (`frigga.code0`) during development for **testing the website** and making **minor changes and fixes** across the project.

---

## What I Used Code0 For

1. **Testing the Website & Checking Real Results**
   - Reviewed and ran tests on **Website Checker**, **Apps & APIs**, **Event Logs**, and **Incidents** to confirm that only **100% real data** from live checks and MongoDB is displayed (no sample or fake data).
   - Verified automated backend (`npm test --prefix server`) and frontend (`npm test --prefix client`) test suites after changes.

2. **Minor Project Changes & Fixes**
   - Adjusted **API & URL Monitoring** so pasting supported API keys directly (like `xai-...` or `nvapi-...`) detects the provider cleanly and fixed misleading empty-field placeholders.
   - Updated failure handling so real API HTTP errors (such as `401`/`403`/`404`/`500`) properly update **Event Logs** and automatically open real **Incidents**.
   - Cleaned up unused starter files (`hero.png`, default Vite template icons, duplicate helper files) and organized the project into clean `client/`, `server/`, `docs/`, and `screenshots/` folders.

---

## Real Observed Verification

- **Backend Tests (`npm test --prefix server`):** `9/9` suites passed (`35/35` tests)
- **Frontend Tests (`npm test --prefix client`):** `4/4` suites passed (`22/22` tests)
- **Linter (`npm run lint --prefix client`):** `0` errors
- **Production Build (`npm run build --prefix client`):** Built cleanly into `client/dist/`
