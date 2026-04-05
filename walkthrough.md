# EPT Preparation Monitor - Walkthrough

## What Was Built

A full-featured Preparation Monitor web app for [exampreptool.com](https://exampreptool.com/) with **Student** and **Faculty** modules, built with Vite + vanilla JS, styled with the "Nocturne Scholar" dark theme, and ready for Vercel deployment.

## Architecture

| Layer | Tech | Details |
|-------|------|---------|
| Frontend | Vite + Vanilla JS | SPA with hash-based routing |
| Styling | CSS Custom Properties | Nocturne Scholar design system, dark/light themes |
| Database | Firebase Firestore | Users, subjects, study plans, daily logs |
| Auth | Firebase Auth | Email/password + Google Sign-In |
| Hosting | Vercel | [vercel.json](file:///Users/harsh/Documents/GitHub/EptPrepMonitor/vercel.json) configured for SPA rewrites |
| UI Design | Google Stitch | 8 screens designed in project `4309747746770560764` |

## Pages Built

### Login Page
Split-screen layout with hero section and auth form. Supports Student/Faculty role toggle, email/password login, Google Sign-In, and registration.

![Login Page](/Users/harsh/.gemini/antigravity/brain/2c655eae-4720-4e21-87ca-e96bfd0e4180/login_page_screenshot_1775315952162.png)

### Student Home Dashboard
Welcome banner, 4 stat cards (Streak, Overall Progress ring, Hours Today, Topics Completed), Today's Plan checklist, Weekly Activity bar chart.

![Student Home](/Users/harsh/.gemini/antigravity/brain/2c655eae-4720-4e21-87ca-e96bfd0e4180/student_home_screenshot_1775316343986.png)

### Stats & Achievements
Subject-wise progress bars, GitHub-style study heatmap, student rankings leaderboard with gold/silver/bronze badges, achievement badges system.

![Stats Page](/Users/harsh/.gemini/antigravity/brain/2c655eae-4720-4e21-87ca-e96bfd0e4180/stats_page_screenshot_1775316422308.png)

### Study Planner
Interactive calendar with event indicators, day schedule timeline view, add session modal, upcoming reminders section.

![Study Planner](/Users/harsh/.gemini/antigravity/brain/2c655eae-4720-4e21-87ca-e96bfd0e4180/planner_page_final_v2_1775316736401.png)

### Settings
Profile editing, study hours slider, dark/light theme toggle, notification toggles (daily reminder, revision, streak alert, weekly report), account management.

![Settings](/Users/harsh/.gemini/antigravity/brain/2c655eae-4720-4e21-87ca-e96bfd0e4180/settings_page_screenshot_1775316563280.png)

### Syllabus Tracker
Overall progress bar, expandable subject cards with topics, 5 checkpoint columns per topic (Video, PYQ, Practice, Revision, Mock Test), add custom subject modal.

### Faculty Dashboard
Student search, stat cards (total students, avg progress, active today, at-risk), student data table with progress bars, top performers sidebar.

## App Recording

![Full App Walkthrough](/Users/harsh/.gemini/antigravity/brain/2c655eae-4720-4e21-87ca-e96bfd0e4180/full_app_verification_1775315930011.webp)

## Project Structure

```
EptPrepMonitor/
├── index.html              # Entry point with Inter font
├── package.json            # Vite + Firebase deps
├── vite.config.js          # Vite config
├── vercel.json             # SPA rewrites for Vercel
├── src/
│   ├── main.js             # App bootstrap + routing
│   ├── router.js           # Hash-based SPA router
│   ├── firebase-config.js  # Firebase init (needs credentials)
│   ├── components/
│   │   └── sidebar.js      # Role-based sidebar nav
│   ├── pages/
│   │   ├── login.js
│   │   ├── student-home.js
│   │   ├── syllabus.js
│   │   ├── stats.js
│   │   ├── planner.js
│   │   ├── settings.js
│   │   ├── faculty-dashboard.js
│   │   └── faculty-student-view.js
│   ├── styles/
│   │   └── index.css       # Full design system (900+ lines)
│   └── utils/
│       ├── auth.js         # Firebase Auth wrapper
│       ├── db.js           # Firestore CRUD + demo data
│       └── ui.js           # Toast, modal, theme, helpers
└── public/
```

## Next Steps for Deployment

### 1. Configure Firebase
Edit [firebase-config.js](file:///Users/harsh/Documents/GitHub/EptPrepMonitor/src/firebase-config.js) and replace the placeholder values with your Firebase project credentials.

### 2. Deploy to Vercel
```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel

# Or connect the GitHub repo to Vercel dashboard
```

### 3. Set Up Firestore Rules
Create security rules in Firebase Console to ensure students can only access their own data and faculty can read all student data.
