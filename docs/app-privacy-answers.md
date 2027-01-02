# App Store Connect — App Privacy Answers (`com.milesetapp.app`)

Use these exact selections in **App Store Connect -> App Privacy** (matches `ios/App/App/PrivacyInfo.xcprivacy` and server code):

## 1. Tracking Question
- **Do you or your third-party partners use data from this app to track users?** -> **No**
  - Meta Pixel & Meta server-side CAPI are disabled for all iOS app traffic (`isNativeIOS` + `fromIOS` Worker check).
  - Zero third-party advertising SDKs, zero IDFA usage, no ATT prompt.

## 2. Data Types Collected (Linked to User, Not Used for Tracking)

| Category | Data Type | Collected? | Linked to User? | Used for Tracking? | Purposes | Implementation Notes |
|---|---|---|---|---|---|---|
| **Health & Fitness** | Health | Yes | Yes | No | App Functionality | Sleep, Resting HR, HRV, Heart Rate (HealthKit / linked watches; never used for ads or sold) |
| **Health & Fitness** | Fitness | Yes | Yes | No | App Functionality | Workouts, distance, active energy, steps, strength sets (`activities`, `lift_logs`) |
| **Contact Info** | Email Address | Yes | Yes | No | App Functionality | Account auth, password reset, Sign in with Apple email linking |
| **Contact Info** | Name | Yes | Yes | No | App Functionality | Optional first name, club nickname, friends profile name and username |
| **Contacts** | Contacts | Yes | Yes | No | App Functionality | From Build 11: the friend list (Apple counts a social graph). The phone's address book is never read |
| **User Content** | Photos or Videos | Yes | Yes | No | App Functionality | Meal photos submitted only after explicit consent (`POST /api/food/analyze`); not persisted as raw files in DB. From Build 11 also an optional profile photo (`community_photos`), which is stored |
| **Usage Data** | Product Interaction | Yes | Yes | No | App Functionality, Analytics | Daily food photo quota count, weekly coach usage count, setup step progress; from Jan 1, 2027 the count of first opens of the app per day (Apple names app launches here, and measuring audience size is Analytics) |
| **Purchases** | Purchase History | Yes | Yes | No | App Functionality | StoreKit 2 signed transaction verification (`apple_orig_tx_id`, `subscription_payments` ledger) |
| **Location** | Precise Location | Yes | Yes | No | App Functionality | From Build 11 (not in the live answers yet): the GPS route of a workout, stored with the account to draw its map. Sources: a run tracked in the app with GPS on, Apple Health workout routes, Garmin. Only the member, and friends if they share that workout with its route switched on; never to AI, no background location |

## 3. Data Explicitly NOT Collected in iOS
- **Financial Info / Payment Info:** Handled solely by Apple App Store / StoreKit 2.
- **Advertising Data, Browsing History, Search History, Diagnostics (Crashlytics/third-party):** Not collected.

## 4. Apple Privacy Manifest (`PrivacyInfo.xcprivacy`) Verification
- `NSPrivacyTracking` = `false`
- Required-reason APIs declared:
  - `NSPrivacyAccessedAPICategoryUserDefaults` (`CA92.1`) — local app & HealthKit/notification preferences
  - `NSPrivacyAccessedAPICategoryFileTimestamp` (`C617.1`) — workout recap image share staging
  - `NSPrivacyAccessedAPICategoryDiskSpace` (`E174.1`) — WebKit/Capacitor storage checks
  - `NSPrivacyAccessedAPICategorySystemBootTime` (`35F9.1`) — runtime interval timing
