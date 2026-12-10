# App Store Connect — App Privacy Questionnaire Answers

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
| **Contact Info** | Name | Yes | Yes | No | App Functionality | Optional athlete profile greeting & crew display |
| **User Content** | Photos or Videos (Meal photos) | Yes | Yes | No | App Functionality | Only when member taps AI photo estimation after explicit consent |
| **Usage Data** | Product Interaction | Yes | Yes | No | App Functionality | Feature state, quota counters (e.g. daily photo estimate count) |
| **Purchases** | Purchase History | Yes | Yes | No | App Functionality | StoreKit 2 transaction verification & subscription entitlement |

## Data NOT Collected
- Financial Info (Apple handles all payment details natively via StoreKit 2)
- Precise Location (Weather uses optional city name or user-initiated lookup only when requested, not background location)
- Contacts, Browsing History, Search History, Identifiers for Advertising (IDFA)

## Required-Reason APIs (`PrivacyInfo.xcprivacy`)
Included in `ios/App/App/PrivacyInfo.xcprivacy`:
- `NSPrivacyAccessedAPICategoryUserDefaults` (`CA92.1`) — Capacitor / WebView / local app preferences
- `NSPrivacyAccessedAPICategoryFileTimestamp` (`C617.1`) — Capacitor Filesystem share export
- `NSPrivacyAccessedAPICategoryDiskSpace` (`E174.1`) — WebKit / Capacitor runtime storage checks
- `NSPrivacyAccessedAPICategorySystemBootTime` (`35F9.1`) — Runtime timing internals
