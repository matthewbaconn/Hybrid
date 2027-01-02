# App Store Connect — App Privacy Questionnaire Answers

Dec 14, 2026: checked against what the app actually sends. Added Coarse Location, Other User Content, Customer Support and User ID. Personal data (not Apple Health) goes to Anthropic for the AI coach only after the member says yes; Anthropic is a service provider, so this is "collected", not "shared for tracking".

Use these exact responses when filling out **App Privacy** in App Store Connect for Mileset (`com.milesetapp.app`).

## Privacy Tracking Declaration
- **Do you or your third-party partners use data from this app to track users?** -> **No**
  - Meta Pixel & Meta Conversions API are **disabled** in the iOS app.
  - No advertising SDKs or IDFA tracking; no App Tracking Transparency (ATT) prompt is required.

## Data Linked to User Identity (Collected)

| App Store Connect Category | Specific Data Type | Collected? | Linked to User? | Used for Tracking? | Primary Purpose | Where Used |
|---|---|---|---|---|---|---|
| **Health & Fitness** | Health (Sleep, Resting HR, HRV, Heart Rate) | Yes | Yes | No | App Functionality | Recovery readiness & daily plan adjustments (HealthKit / Wearables) |
| **Health & Fitness** | Fitness (Workouts, Distance, Active Energy, Steps, Strength logs) | Yes | Yes | No | App Functionality | Plan completion, load tracking, & nutrition targets |
| **Contact Info** | Email Address | Yes | Yes | No | App Functionality | Account authentication, password reset, Sign in with Apple linking |
| **Contact Info** | Name | Yes | Yes | No | App Functionality | Profile greeting, club nickname, and the name on an optional friends profile |
| **Contacts** | Contacts | Yes | Yes | No | App Functionality | From Build 11: who your friends are in Mileset (Apple counts a social graph here). The phone's address book is never read |
| **User Content** | Photos or Videos (Meal photos, and from Build 11 profile photos) | Yes | Yes | No | App Functionality | Meal photo: only when the member taps AI photo estimation after explicit consent. Profile photo: only if they add one; Anthropic checks it once, then it is stored and only friends see it |
| **Usage Data** | Product Interaction | Yes | Yes | No | App Functionality, Analytics | Feature state, quota counters (e.g. daily photo estimate count); from Jan 1, 2027 the count of first opens of the app per day (Apple names app launches here, and measuring audience size is Analytics) |
| **Purchases** | Purchase History | Yes | Yes | No | App Functionality | StoreKit 2 transaction verification & subscription entitlement |
| **Location** | Coarse Location | Yes | Yes | No | App Functionality | Weather card: "Use my location" or a typed city is saved to the account rounded to about 1 km (settings lat/lon), and our server fetches the forecast from Apple Weather with the place rounded to about 5 km |
| **User Content** | Other User Content | Yes | Yes | No | App Functionality | Food logs, workout notes and titles, check-ins, coach questions, club nickname; from Build 11 also profile name and username, club name, description and meetup, workouts shared by hand, and comments on them |
| **Location** | Precise Location | Yes | Yes | No | App Functionality | From Build 11: the GPS route of a workout (`activities.poly`, `activities.track`), from a run tracked in the app with GPS on, Apple Health workout routes or Garmin. Only the member sees it, and friends if they share that workout with its route switched on; never sent to AI. **Matthew adds this in App Store Connect when Build 11 is submitted** |
| **User Content** | Customer Support | Yes | Yes | No | App Functionality | Settings > Report a problem |
| **Identifiers** | User ID | Yes | Yes | No | App Functionality | The Mileset account ID that ties the data above to the member |

## Data NOT Collected
- Financial Info (Apple handles all payment details natively via StoreKit 2)
- Browsing History, Search History, Identifiers for Advertising (IDFA)

## Required-Reason APIs (`PrivacyInfo.xcprivacy`)
Included in `ios/App/App/PrivacyInfo.xcprivacy`:
- `NSPrivacyAccessedAPICategoryUserDefaults` (`CA92.1`) — Capacitor / WebView / local app preferences
- `NSPrivacyAccessedAPICategoryFileTimestamp` (`C617.1`) — Capacitor Filesystem share export
- `NSPrivacyAccessedAPICategoryDiskSpace` (`E174.1`) — WebKit / Capacitor runtime storage checks
- `NSPrivacyAccessedAPICategorySystemBootTime` (`35F9.1`) — Runtime timing internals
