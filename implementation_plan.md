# EPT Preparation Monitor - Implementation Plan

Preparation monitor web app for [exampreptool.com](https://exampreptool.com/) where students track their exam prep progress and faculty can monitor all students.

## User Review Required

> [!IMPORTANT]
> **Firebase Project**: You'll need to provide Firebase project credentials (or I can set up a new Firebase project config). Please confirm.

> [!IMPORTANT]
> **Authentication**: Plan uses Firebase Auth with email/password. Should we also support Google Sign-In?

> [!IMPORTANT]
> **Deployment**: The app will be built with Vite + vanilla JS. Should we use React/Next.js instead, or keep it lightweight with vanilla JS + components?

---

## Architecture Overview

```mermaid
graph TD
    A[Login Page] --> B{User Role}
    B -->|Student| C[Student Dashboard]
    B -->|Faculty| D[Faculty Dashboard]
    C --> C1[Home - Growth & Streak]
    C --> C2[Syllabus Tracker]
    C --> C3[Stats & Achievements]
    C --> C4[Study Planner]
    C --> C5[Settings]
    D --> D1[Student Search]
    D1 --> D2[Student Detail View]
    D2 --> C1
    D2 --> C3
    D2 --> C4
```

---

## Proposed Changes

### Phase 1: UI Design with Stitch

Design all screens in the Stitch project `EPT Preparation Monitor` (ID: `4309747746770560764`).

**Screens to generate:**
1. **Login/Register** — Role selection (Student/Faculty), email/password
2. **Student Home** — Welcome banner, streak counter (fire icon), overall progress ring, today's study plan checklist, quick stats cards
3. **Syllabus Tracker** — Overall progress bar (hours-based), expandable subject cards with topics, checkboxes for (Video Lecture, PYQ, Practice Questions, Revision, Mock Test), "Add Custom Subject" button
4. **Stats & Achievements** — Subject-wise progress bars, daily streak calendar heatmap, topics completed counter, student ranking leaderboard
5. **Study Planner** — Calendar view with planned activities, add/edit study sessions, daily reminders toggle
6. **Settings** — Daily study hours slider, dark/light theme toggle, revision reminder on/off, profile management
7. **Faculty Dashboard** — Search bar (by name/roll no), student list with progress summaries
8. **Faculty Student View** — Tabbed view showing student's Home, Stats, and Planner data

---

### Phase 2: Firebase Setup

#### Firestore Schema

```
users/
  {userId}/
    name: string
    email: string
    role: "student" | "faculty"
    rollNo: string
    enrollmentNo: string
    settings: {
      dailyStudyHours: number
      theme: "dark" | "light"
      revisionReminder: boolean
    }
    streak: {
      current: number
      lastActive: timestamp
      longest: number
    }

subjects/
  {subjectId}/
    userId: string
    name: string
    isCustom: boolean
    totalHours: number
    completedHours: number
    topics: [
      {
        name: string
        hours: number
        videoLecture: boolean
        pyqCompleted: boolean
        practiceQuestions: boolean
        revision: boolean
        mockTest: boolean
      }
    ]

studyPlans/
  {planId}/
    userId: string
    date: string (YYYY-MM-DD)
    activities: [
      {
        subject: string
        topic: string
        type: string
        startTime: string
        endTime: string
        completed: boolean
      }
    ]

dailyLogs/
  {logId}/
    userId: string
    date: string
    hoursStudied: number
    topicsCompleted: number
    activitiesCompleted: number
```

#### Firebase Config Files

##### [NEW] [firebase-config.js](file:///Users/harsh/Documents/GitHub/EptPrepMonitor/src/firebase-config.js)
- Firebase initialization with Firestore, Auth

##### [NEW] [firestore.rules](file:///Users/harsh/Documents/GitHub/EptPrepMonitor/firestore.rules)
- Security rules: students can only read/write their own data; faculty can read all student data

---

### Phase 3: Frontend Implementation (Vite + JS)

##### [NEW] Project scaffold
- `npx create-vite@latest ./ --template vanilla`
- Directory structure:
  ```
  src/
    main.js
    firebase-config.js
    router.js
    components/
      sidebar.js
      progress-ring.js
      streak-counter.js
      subject-card.js
      calendar.js
    pages/
      login.js
      student-home.js
      syllabus.js
      stats.js
      planner.js
      settings.js
      faculty-dashboard.js
      faculty-student-view.js
    styles/
      index.css
      components.css
      pages.css
    utils/
      auth.js
      db.js
      reminders.js
  ```

##### Key Implementation Details:
- **SPA routing** with hash-based router
- **Auth guard** redirecting unauthenticated users to login
- **Role-based routing** (student vs faculty views)
- **Reminder system** using `Notification API` + scheduled checks
- **Subject data** fetched from Firestore with option to add custom subjects
- **Rankings** computed from aggregated completion data across students

---

## Verification Plan

### Browser Testing
1. **Auth flow**: Navigate to app → verify login page loads → test login with student/faculty credentials
2. **Student Home**: Verify streak counter, progress ring, today's plan renders correctly
3. **Syllabus**: Verify subjects load from Firebase, checkboxes toggle and persist
4. **Stats**: Verify progress bars, streak calendar, rankings display
5. **Planner**: Verify calendar renders, can add/edit study sessions
6. **Settings**: Verify theme toggle works, settings persist to Firebase
7. **Faculty**: Verify search finds students, can view student details

### Manual Verification
- User to create test student and faculty accounts
- Verify data persistence across page refreshes
- Test on desktop browser (Chrome)
