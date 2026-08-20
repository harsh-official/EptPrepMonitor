// First-run product tour.
//
// A short, role-aware walkthrough that runs once for a new person and can be
// replayed any time from the "How to use this" button in the sidebar footer.
//
// Steps optionally name a selector to spotlight. When the element is missing or
// off-screen — the sidebar is a closed drawer on mobile, for instance — the step
// falls back to a centred card rather than pointing at nothing.

const SEEN_KEY = 'ept_tutorial_seen_v1';

const STUDENT_STEPS = [
  {
    icon: '👋',
    title: 'Welcome to Mentorship',
    body: `This is where you track how much of your syllabus you have actually
           covered — subject by subject, activity by activity — and see where you
           stand against everyone else preparing for the same exam.`,
    hint: 'Takes about a minute. You can replay it later from the sidebar.',
  },
  {
    icon: '🏠',
    target: '[data-nav="home"]',
    title: 'Dashboard',
    body: `Your daily snapshot: current streak, overall progress, and the study
           sessions you planned for today. If your course has a points threshold
           and you are under it, a warning shows here.`,
  },
  {
    icon: '📚',
    target: '[data-nav="syllabus"]',
    title: 'Progress Updates — the main loop',
    body: `Tap a subject to open it. Each subject breaks into activities
           (Lecture, PYQ, Mock, Revision…), and each has a slider. Drag the
           slider — or use − and + — as you finish work. Your points and the
           overall bar update as you go.`,
    hint: 'This is the one screen worth visiting every day.',
  },
  {
    icon: '📊',
    target: '[data-nav="stats"]',
    title: 'Stats & Rankings',
    body: `See your rank in the course, your streak history, achievements you
           have unlocked, and the top performers. Use "Share toppers" there to
           post the leaderboard as an image.`,
  },
  {
    icon: '📅',
    target: '[data-nav="planner"]',
    title: 'Study Planner',
    body: `Block out what you intend to study and when. Sessions you schedule
           for today show up on your dashboard, so the plan and the tracking
           stay in one place.`,
  },
  {
    icon: '⚙️',
    target: '[data-nav="settings"]',
    title: 'Settings',
    body: `Update your name and phone number, manage which courses you are
           enrolled in, switch between the dark and light theme, and set your
           reminders.`,
  },
  {
    icon: '🚀',
    title: 'That is the whole app',
    body: `Log your progress honestly and often — the rankings are only as
           useful as the data behind them. Replay this walkthrough any time from
           <strong>How to use this</strong> at the bottom of the sidebar.`,
  },
];

const ADMIN_STEPS = [
  {
    icon: '🛡️',
    title: 'Welcome, admin',
    body: `You manage the course catalogue that every student's tracker is built
           from, and you can see — and correct — the progress of any student.`,
    hint: 'Takes about a minute. You can replay it later from the sidebar.',
  },
  {
    icon: '🗂️',
    target: '[data-nav="admin-dashboard"]',
    title: 'Courses → Subjects → Activities',
    body: `The dashboard accordion is the structure students see. Open a course
           to manage its subjects; open a subject to rename its activities or
           change their maximum points. Edits reach every enrolled student while
           keeping the points they already earned.`,
  },
  {
    icon: '👥',
    title: 'The Users table',
    body: `Below the accordion, every student with their course, phone number,
           total points and last login. Search by name, email, roll number or
           phone. Use <strong>Bulk Create</strong> to pull profiles across from
           ExamPrepTool.`,
  },
  {
    icon: '✏️',
    title: 'View and edit a student\'s points',
    body: `Open any student — from the Users table or a rankings table — and use
           the <strong>Progress</strong> tab. You get the same sliders the
           student sees, so you can correct a wrong entry directly.`,
    hint: 'Edits are saved per subject and show in the rankings straight away.',
  },
  {
    icon: '🌐',
    target: '[data-nav="global-dashboard"]',
    title: 'Global Rankings',
    body: `Course-wide and subject-wise leaderboards with contact details, and
           a <strong>Share toppers</strong> button that turns the top ten into a
           poster image you can post anywhere.`,
  },
  {
    icon: '⚙️',
    target: '[data-nav="settings"]',
    title: 'Settings',
    body: `Your own profile, theme, and admin notification preferences.`,
  },
  {
    icon: '🚀',
    title: 'You are set up',
    body: `Replay this walkthrough any time from <strong>How to use this</strong>
           at the bottom of the sidebar.`,
  },
];

function stepsFor(role) {
  return role === 'admin' ? ADMIN_STEPS : STUDENT_STEPS;
}

// ============================================================
// SEEN STATE
// ============================================================

function readSeen() {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); }
  catch { return {}; }
}

export function hasSeenTutorial(role) {
  return !!readSeen()[role || 'student'];
}

export function markTutorialSeen(role) {
  try {
    const seen = readSeen();
    seen[role || 'student'] = new Date().toISOString();
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch { /* private browsing — the tour just runs again next time */ }
}

export function resetTutorial() {
  try { localStorage.removeItem(SEEN_KEY); } catch { /* ignore */ }
}

// ============================================================
// TOUR
// ============================================================

let activeTour = null;

/**
 * Run the walkthrough.
 * @param {object} opts
 * @param {string} opts.role  'admin' | 'student'
 */
export function startTutorial({ role = 'student' } = {}) {
  if (activeTour) return activeTour;

  const steps = stepsFor(role);
  let index = 0;

  const overlay = document.createElement('div');
  overlay.className = 'tour-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'How to use this app');
  overlay.innerHTML = `
    <div class="tour-spotlight" hidden></div>
    <div class="tour-card" role="document">
      <button class="tour-skip" type="button" aria-label="Close walkthrough">Skip</button>
      <div class="tour-icon" aria-hidden="true"></div>
      <h3 class="tour-title"></h3>
      <p class="tour-body"></p>
      <p class="tour-hint"></p>
      <div class="tour-footer">
        <div class="tour-dots" aria-hidden="true"></div>
        <div class="tour-buttons">
          <button class="btn btn-secondary btn-sm tour-prev" type="button">Back</button>
          <button class="btn btn-primary btn-sm tour-next" type="button">Next</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  document.body.classList.add('tour-open');

  const card      = overlay.querySelector('.tour-card');
  const spotlight = overlay.querySelector('.tour-spotlight');
  const dots      = overlay.querySelector('.tour-dots');
  const prevBtn   = overlay.querySelector('.tour-prev');
  const nextBtn   = overlay.querySelector('.tour-next');

  function positionFor(step) {
    const el = step.target ? document.querySelector(step.target) : null;
    const rect = el?.getBoundingClientRect();
    // A drawer-hidden sidebar still has a rect, just a useless one — treat
    // anything with no area or sitting outside the viewport as "no anchor".
    const usable = rect
      && rect.width > 4 && rect.height > 4
      && rect.bottom > 0 && rect.right > 0
      && rect.top < window.innerHeight && rect.left < window.innerWidth;

    if (!usable) {
      spotlight.hidden = true;
      card.classList.add('centered');
      card.style.top = '';
      card.style.left = '';
      return;
    }

    const pad = 8;
    spotlight.hidden = false;
    spotlight.style.top    = `${rect.top - pad}px`;
    spotlight.style.left   = `${rect.left - pad}px`;
    spotlight.style.width  = `${rect.width + pad * 2}px`;
    spotlight.style.height = `${rect.height + pad * 2}px`;

    card.classList.remove('centered');
    const cardRect = card.getBoundingClientRect();
    const gap = 20;
    // Prefer sitting to the right of the highlight (the sidebar is on the
    // left); drop below it when there is no room.
    let left = rect.right + gap;
    let top  = rect.top;
    if (left + cardRect.width > window.innerWidth - 16) {
      left = Math.max(16, window.innerWidth - cardRect.width - 16);
      top  = rect.bottom + gap;
    }
    top = Math.min(Math.max(16, top), Math.max(16, window.innerHeight - cardRect.height - 16));
    card.style.top  = `${top}px`;
    card.style.left = `${left}px`;
  }

  function render() {
    const step = steps[index];
    overlay.querySelector('.tour-icon').textContent = step.icon || '💡';
    overlay.querySelector('.tour-title').textContent = step.title;
    // Step copy is authored here, not user data — the <strong> tags in it are
    // intentional. Nothing from the database reaches this string.
    overlay.querySelector('.tour-body').innerHTML = step.body;

    const hintEl = overlay.querySelector('.tour-hint');
    hintEl.textContent = step.hint || '';
    hintEl.hidden = !step.hint;

    dots.innerHTML = steps
      .map((_, i) => `<span class="tour-dot ${i === index ? 'active' : ''}"></span>`)
      .join('');

    prevBtn.hidden = index === 0;
    nextBtn.textContent = index === steps.length - 1 ? 'Get started' : 'Next';
    overlay.querySelector('.tour-skip').textContent = index === steps.length - 1 ? 'Close' : 'Skip';

    // Let the card size settle before measuring it for placement.
    requestAnimationFrame(() => positionFor(step));
  }

  function finish() {
    markTutorialSeen(role);
    close();
  }

  function close() {
    window.removeEventListener('resize', onResize);
    window.removeEventListener('keydown', onKey, true);
    overlay.remove();
    document.body.classList.remove('tour-open');
    activeTour = null;
  }

  const onResize = () => positionFor(steps[index]);
  const onKey = (e) => {
    if (e.key === 'Escape')     { e.preventDefault(); finish(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft')  { e.preventDefault(); prev(); }
  };

  function next() {
    if (index >= steps.length - 1) { finish(); return; }
    index++;
    render();
  }
  function prev() {
    if (index === 0) return;
    index--;
    render();
  }

  nextBtn.addEventListener('click', next);
  prevBtn.addEventListener('click', prev);
  overlay.querySelector('.tour-skip').addEventListener('click', finish);
  // Clicking the dimmed backdrop leaves the tour; clicking the card must not.
  overlay.addEventListener('click', (e) => { if (e.target === overlay) finish(); });
  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', onKey, true);

  render();
  activeTour = { close, finish };
  return activeTour;
}

/**
 * Run the tour once per role, the first time someone lands in the app.
 * Safe to call on every boot.
 */
export function maybeStartTutorial(role) {
  if (hasSeenTutorial(role)) return;
  // Wait for the first page to paint so the sidebar exists to point at. A
  // single timeout was not enough — the landing page fetches before it renders,
  // so on a slow connection the sidebar was not there yet and the tour was
  // skipped entirely. Poll briefly instead, then give up.
  const deadline = Date.now() + 8000;
  const attempt = () => {
    if (hasSeenTutorial(role)) return;
    if (document.querySelector('.sidebar')) { startTutorial({ role }); return; }
    if (Date.now() < deadline) setTimeout(attempt, 300);
  };
  setTimeout(attempt, 600);
}
