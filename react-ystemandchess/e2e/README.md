# End-to-end tests

These Playwright tests use real HTTP requests and create students, activity
records, and profile data. Use a disposable MongoDB database and storage
account, never production data. Test data is not automatically removed.

Before running the tests:

1. Start MongoDB and configure `MONGO_URI` for `middlewareNode` (for example,
   `mongodb://localhost:27017/ystem_e2e`).
2. Start the middleware with `npm start` in `middlewareNode`. It defaults to
   `http://localhost:8000`.
3. Start the frontend with `npm start` in `react-ystemandchess`. It defaults
   to `http://localhost:3000` and its development environment connects to the
   middleware on port 8000.
4. Install Playwright's browser with `npx playwright install chromium` in
   `react-ystemandchess`.

The activities/leaderboard spec also uploads an avatar to Azure Blob Storage.
Configure `AZURE_STORAGE_ACCOUNT` and `AZURE_STORAGE_KEY` for the middleware
and provision its `avatars` container in a disposable storage account.

With the services running, execute `npm run e2e` from
`react-ystemandchess`. The suite runs all three existing specs. To run specific
specs, pass their paths after `--`, for example:

```sh
npm run e2e -- e2e/gamification-flow.spec.ts e2e/streak-modal-flow.spec.ts
```

`FRONTEND_URL` and `MIDDLEWARE_URL` override the URLs used by Playwright and
the seed helpers respectively. Changing them does not reconfigure the
frontend's API URL or the middleware's CORS settings; those must also match
the running servers.

On main at `20e398d5`, the gamification and streak specs are not green:
the badges UI no longer renders the expected "Locked" text, and the streak
calendar does not provide the expected `is-today` class or month navigation.
