# WebCraft Pro — Phase 1 Starter

A React + TypeScript + Vite + Tailwind + Firebase foundation for a multi-tenant website builder.

## Included in this starter
- Email/password sign up and login with Firebase Authentication
- Protected owner dashboard
- Firestore user profile creation
- Create and list websites
- Basic visual editor with draggable/reorderable content blocks
- Save page block data to Firestore
- Website URL importer screen (UI only; secure scanning service is a later phase)
- Starter Firestore and Storage security rules

## 1. Requirements
- Node.js 20 or newer
- VS Code
- A Firebase project

## 2. Install
```bash
npm install
```

## 3. Firebase setup
In Firebase Console:
1. Create a new Firebase project.
2. Add a Web App and copy its configuration.
3. Enable Authentication > Email/Password.
4. Create a Cloud Firestore database.
5. Enable Firebase Storage.
6. Copy `.env.example` to `.env.local` and fill in the Firebase values.

Never commit `.env.local` to GitHub.

## 4. Run locally
```bash
npm run dev
```
Open the local URL printed by Vite.

## 5. Deploy rules and hosting
Install Firebase CLI and sign in:
```bash
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only firestore:rules,storage
npm run build
firebase deploy --only hosting
```

## 6. Super Admin
For this prototype, create a user by signing up normally. In Firestore, open `users/{uid}` and set:
```json
{ "role": "superadmin" }
```
For production, move privileged role assignment to a trusted Admin SDK / Cloud Function process. Never allow clients to assign themselves admin roles.

## Important implementation notes
- The URL Importer currently provides the user flow only. It does not fetch arbitrary websites from the browser.
- The next phase must implement a server-side URL scanner with SSRF protections, domain ownership/permission checks, robots/terms review, page limits, and asset licensing controls.
- A visual reconstruction can approximate layout and styling; it cannot promise a byte-for-byte or fully functional copy of arbitrary sites.
- Production launch still requires tests, stronger role controls, billing, quotas, audit logs, rate limits, and privacy/legal review.
