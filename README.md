# VitaKin

An accessible, family-centred health management mobile app for caregivers and dependents.

VitaKin is the prototype for the Capstone Project *"Development of an Accessible Family Health Management System"* (Bachelor of Software Engineering (Hons), Sunway University). It brings medication, appointment, health monitoring and family health history management into a single app, with accessibility built in. It supports **SDG 3: Good Health and Well-Being**.

> **Status:** Capstone Project 2 (development phase). Features are being built incrementally.

## Features

| Module | Description |
| --- | --- |
| User & family management | Registration and login, personal profile, family member profiles under a shared family group |
| Medication management | Schedules and dosage, dose history, AI-assisted purpose and side-effect information |
| Reminders & alerts | Medication and appointment reminders, missed-medication alerts to caregivers |
| Appointment management | Appointments and vaccination schedules, AI-assisted check-up and vaccination suggestions |
| Health monitoring | Blood pressure, heart rate and blood glucose tracking with trend charts |
| Family health history | Record hereditary conditions (e.g. diabetes, heart disease, hypertension) |
| Accessibility | Large text, high contrast, reduced motion, screen reader optimisation |

Two user roles are supported: **Caregiver** (manages all family members' health information) and **Dependent** (views and manages their own information only).

## Tech Stack

- **Client:** React Native with Expo, TypeScript
- **Backend (BaaS):** Firebase Authentication, Cloud Firestore, Cloud Functions, Firebase Cloud Messaging
- **AI:** Generative AI API (e.g. Google Gemini) with retrieval from trusted healthcare sources
- **Design:** Figma
- **Testing:** Black-box testing, Postman, Firestore Rules Simulator, System Usability Scale (SUS), VoiceOver and TalkBack

## Project Structure

```
.
├── src/
│   └── types/              # Firestore document interfaces
├── firebaseConfig.ts       # Firebase initialisation (reads from .env)
├── firebase.json           # Firebase CLI configuration
├── firestore.rules         # Firestore Security Rules
├── .env                    # Local secrets (NOT committed)
└── README.md
```

> Update this tree as the project grows.

## Getting Started

### Prerequisites

- Node.js (LTS)
- npm
- Expo Go on a physical device (or Android Studio emulator)
- [Firebase CLI](https://firebase.google.com/docs/cli): `npm install -g firebase-tools`
- A Firebase project with Authentication and Cloud Firestore enabled

### Installation

```bash
git clone <your-repo-url>
cd <your-repo-folder>
npm install
```

### Environment Variables

Create a `.env` file in the project root. Expo only exposes variables prefixed with `EXPO_PUBLIC_` to the app:

```env
EXPO_PUBLIC_FIREBASE_API_KEY=
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=
EXPO_PUBLIC_FIREBASE_PROJECT_ID=
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
EXPO_PUBLIC_FIREBASE_APP_ID=
```

`.env` is git-ignored. Never commit secrets or service account keys.

### Run the App

```bash
npx expo start
```

Scan the QR code with Expo Go, or press `a` to open the Android emulator.

## Data Model

Nine Firestore collections, defined as TypeScript interfaces in `src/types/`:

| Collection | Purpose |
| --- | --- |
| `users` | Account-level info and preferences |
| `familyGroups` | A household or caregiving unit |
| `familyMembers` | Profiles of people whose health is managed (may have no login) |
| `familyAccess` | Junction of user, family and role |
| `medications` (+ `doseLogs` subcollection) | Schedules, dosage, dose history |
| `appointments` | Appointments and vaccinations |
| `reminders` | Medication and appointment reminders |
| `healthRecords` | Blood pressure, heart rate and blood glucose readings |
| `familyHealthHistory` | Hereditary conditions |

## Security

Access control is enforced by Firestore Security Rules (`firestore.rules`):

- Caregivers can access every member of their family group; dependents only their own linked profile.
- `familyAccess` document IDs must follow the format `{familyId}_{userId}`.
- Only the family group creator can invite or revoke caregivers.
- Medications with dose history can only be stopped, not deleted.
- Health readings can only be edited or deleted on the day they were recorded (Malaysia time, UTC+8).
- Reminder `deliveryStatus` can only be changed by Cloud Functions.

Deploy rules after any change:

```bash
firebase login
firebase deploy --only firestore:rules
```

Test rules in the Firebase Console Rules Simulator or the Emulator Suite before deploying.

## Scope and Limitations

- VitaKin provides general health information only. It does **not** offer medical diagnosis, treatment planning or professional medical advice.
- No integration with hospitals, clinics, pharmacies, EHR systems, wearables or medical devices.
- One family group per user account.
- Emergency response, nutrition tracking and lifestyle monitoring are out of scope.
- Security testing verifies the access-control design only. It is not a formal security audit or penetration test.

## Author

**Ho Jia Mei** (24005688)
Supervisor: Professor Ts. Lee Yun Li
School of Computing and Artificial Intelligence, Sunway University
