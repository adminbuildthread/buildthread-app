# BuildThread

BuildThread is an Expo app for UK tradespeople. It records before, during, and after photos for a job, with time, GPS, and an audit trail, starting with passive fire protection and other regulated work.

The icon and splash in `assets/images/` are placeholders (a “BT” mark on blue). Replace them before store submission.

## Firebase config

The app reads Firebase from `EXPO_PUBLIC_FIREBASE_*` variables. Real values stay out of git. Copy `.env.example` to `.env.local` and paste the web app config from Firebase console → Project settings → Your apps. The dev server copies those values into the Expo manifest so Expo Go can read them.

Required in `.env.local`:

- `EXPO_PUBLIC_FIREBASE_API_KEY`
- `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `EXPO_PUBLIC_FIREBASE_PROJECT_ID`
- `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `EXPO_PUBLIC_FIREBASE_APP_ID`

Leave `EXPO_PUBLIC_FIREBASE_DATABASE_ID` blank to use the `(default)` database. If any required key is missing, the sign-in screen lists it.

### Expo Go on Windows

From a fresh clone, in PowerShell or Command Prompt:

```bash
npm install
copy .env.example .env.local
```

Edit `.env.local` and save it as UTF-8 (in Notepad: Save as → UTF-8). Fill in the six required keys above. Then:

```bash
npx expo start -c --go
```

Scan the QR code with Expo Go on Android, or the Camera app on iOS. After you change `.env.local`, stop the server and run `npx expo start -c --go` again.

### EAS environment variables

Store builds do not see `.env.local`. Set the same variables on the EAS project for the `development`, `preview`, and `production` environments. The build reads them while it evaluates `app.config.js`, and Metro inlines `EXPO_PUBLIC_*` into the client bundle. Plain text is the right visibility, because these values ship in the app. A variable already stored as a secret is still available to that build step.

```bash
npx eas-cli env:create --name EXPO_PUBLIC_FIREBASE_API_KEY --value "<from Firebase console>" --environment production --visibility plaintext
npx eas-cli env:create --name EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN --value "<project>.firebaseapp.com" --environment production --visibility plaintext
npx eas-cli env:create --name EXPO_PUBLIC_FIREBASE_PROJECT_ID --value "<project id>" --environment production --visibility plaintext
npx eas-cli env:create --name EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET --value "<project>.appspot.com" --environment production --visibility plaintext
npx eas-cli env:create --name EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID --value "<sender id>" --environment production --visibility plaintext
npx eas-cli env:create --name EXPO_PUBLIC_FIREBASE_APP_ID --value "<app id>" --environment production --visibility plaintext
```

Repeat for `preview` and `development`. Leave `EXPO_PUBLIC_FIREBASE_DATABASE_ID` unset when the database is `(default)`.

Optional:

```bash
npx eas-cli env:create --name EXPO_PUBLIC_PRIVACY_POLICY_URL --value "https://example.com/privacy" --environment production --visibility plaintext
```

If that variable is unset, the app uses `expo.extra.privacyPolicyUrl` in `app.json` (`https://buildthread.app/privacy`). Host the real policy and point the URL at it before submission. `PRIVACY.md` is the draft.

## Builds

`eas.json` has three profiles:

- `development` — dev client, Android APK, internal distribution.
- `preview` — store distribution, Android App Bundle, for Google Play closed testing. `eas submit --profile preview` uses the Play closed-testing track (`alpha`).
- `production` — store distribution, Android App Bundle, production track.

```bash
npx eas-cli build --profile preview --platform android
npx eas-cli submit --profile preview --platform android
npx eas-cli build --profile production --platform all
```

The iOS bundle id and Android package are `com.buildthread.app`. Version `1.0.0`, iOS build number `1`, Android version code `1`.

## Security rules

`firestore.rules`, `storage.rules`, and `firebase.json` are in the repo. They are not live until they are deployed:

```bash
npx firebase-tools deploy --only firestore:rules,storage
```

Use a Firebase project in the UK or the EU. The rules assume the `(default)` database. Evidence documents cannot be edited. Storage objects cannot be overwritten. Deletes run only while the account-deletion flag is set.

## Location labels and job reports

Each location already lives under its job as `projects/{jobId}/locations/{locationId}`. The QR code uses that stable id. The address is set in `src/lib/location-links.ts`:

`https://buildthread.uk/l/{jobId}/{locationId}`

The in-app scanner opens that location. A phone without the app opens the same address in the browser. iOS associated domains and the Android App Link are declared for `buildthread.uk`, but they only open the app directly once the site hosts Apple's association file and Android's `assetlinks.json`. Until then, use the in-app scanner.

Printing uses the system print dialog (AirPrint on iOS, the Android print service) plus Share PDF. Label sheets and the job report share that path. Label generation does not need a network when the job is already saved on the phone. Report photos are downscaled one at a time before they go into the PDF.

A stage can hold 3 photos. Records saved before that change still load as photo 1. Extra photos are new evidence documents with a `sequence` of 1, 2 or 3. Corrections stay separate and do not use one of those three slots.

Scanning and the new image resizer need a fresh EAS development build. `barcodeScannerEnabled` is now on, and `expo-image-manipulator` is a native module.

```bash
npx tsc --noEmit
npx expo lint
npm test
```

## Scripts

```bash
npx expo start
npx expo lint
npx tsc --noEmit
```
