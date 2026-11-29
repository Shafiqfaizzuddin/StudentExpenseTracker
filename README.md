# Student Expense Tracker

React/Vite expense tracker with Firebase authentication, Firestore expenses, and local receipt and DuitNow slip scanning through Ollama.

## Run locally

1. Install dependencies with `npm install`.
2. Install Ollama and pull a vision model once, for example `ollama pull qwen2.5vl:3b`.
3. Copy `.env.example` to `.env` and set `OLLAMA_BASE_URL` and `OLLAMA_VISION_MODEL` if they differ from the defaults.
4. Run `npm run dev:full` and open `http://localhost:3000`.

`dev:full` starts Ollama if it is not already running, checks that the configured vision model is installed, then starts the Node/Vite app. If Ollama is already running, it is reused. `npm run dev` still starts only the app.

The browser uploads JPEG, PNG, or PDF receipts to the Node route `/api/receipts/scan`; Node calls Ollama. PDFs of up to four pages are rendered to images on the server before scanning. The Node server must be able to reach the configured Ollama URL. If Node runs in the cloud, `127.0.0.1` refers to the cloud server, not your laptop.

Uploads are limited to 8 MB. The scanner uses the file only while scanning and reviewing it; the saved Firestore document contains confirmed expense fields, not the file or raw receipt text. The printed final amount is kept separate from the line items. Review the draft against the original file, select a category, and confirm it before saving. Split receipts use the same personal-share form as manual entries.

For a Maybank DuitNow slip, select **Maybank DuitNow slip** in the scanner. The draft extracts the recipient, date, transferred amount, and visible payment method. Enter what the outgoing payment was for, choose a category, and confirm it was your own expense. Transfer references and account numbers are discarded. If a slip is unreadable, **Enter manually** opens the same review form. A transfer of RM 12.00 that already represents your dinner share is saved as RM 12.00 with **Split this receipt** off.

## Email accounts

Enable **Email/Password** under Firebase Console → Authentication → Sign-in method for the configured Firebase project. New email accounts receive a verification link and cannot enter the expense dashboard until verified. Google sign-in remains available. Existing Firestore owner-only rules keep each account's expenses under `users/{uid}/expenses`.

For a disposable two-account registration, sign-out, invalid-password, and Firestore isolation check, run `npx firebase-tools emulators:start --only auth,firestore --project demo-student-expenses --config firebase.emulator.json` in one terminal, then `npx tsx verify-auth-isolation.ts` in another. The check creates only emulator accounts and data. It expects Auth on port 9098 and Firestore on port 8088.

Run `npm test`, `npm run lint`, and `npm run build` to check the project. `firebase.json` targets the named Firestore database used by the app. To deploy validated rules for that database only, run `npx firebase-tools deploy --only firestore:rules --project sisacare-ai-demo --config firebase.json`.
