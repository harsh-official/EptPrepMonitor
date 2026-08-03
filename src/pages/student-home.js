// Student Home page
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getCurrentUserData } from '../utils/auth.js';
import { getUserSubjects, getStudyPlans, calculateOverallProgress, countCompletedSubjects, generateWeeklyData, getSubjectTotalPoints, getStudentApprovedCourses, resolveSelectedCourse } from '../utils/db.js';
import { getGreeting, escapeHtml } from '../utils/ui.js';

let selectedCourseId = '';

export async function renderHome() {
  const app = document.getElementById('app');
  const user = getCurrentUserData();
  const name = user?.name?.split(' ')[0] || 'Student';
  const streak = Number(user?.streak?.current) || 0;
  const longestStreak = Number(user?.streak?.longest) || 0;

  let approvedCourses, subjects, todayPlans;
  try {
    // Load enrolled courses
    approvedCourses = await getStudentApprovedCourses(user?.id || 's1');
    selectedCourseId = resolveSelectedCourse(selectedCourseId, approvedCourses);

    // Parallel fetches — subjects + today's plans load at the same time
    const todayStr = new Date().toISOString().split('T')[0];
    [subjects, todayPlans] = await Promise.all([
      getUserSubjects(user?.id || 'demo', selectedCourseId),
      getStudyPlans(user?.id || 'demo', todayStr),
    ]);
  } catch (err) {
    console.error('Home page load error:', err);
    return;
  }
  const overallProgress = calculateOverallProgress(subjects);
  const { completed: subjectsCompleted, total: subjectsTotal } = countCompletedSubjects(subjects);
  const weeklyData = generateWeeklyData();
  const totalHoursToday = todayPlans.reduce((sum, p) => {
    if (!p.startTime || !p.endTime) return sum;
    const [sh, sm] = p.startTime.split(':').map(Number);
    const [eh, em] = p.endTime.split(':').map(Number);
    const hours = (eh + em / 60) - (sh + sm / 60);
    return sum + (hours > 0 ? hours : 0);
  }, 0);

  const studentTotalPoints = subjects.reduce((sum, s) => sum + getSubjectTotalPoints(s), 0);
  const selectedCourse = approvedCourses.find(c => c.id === selectedCourseId);
  const threshold = Number(selectedCourse?.threshold) || 0;
  const belowThreshold = threshold > 0 && studentTotalPoints < threshold;

  const maxBarHeight = 140;
  const maxHours = Math.max(...weeklyData.map(d => d.hours), 1);

  app.innerHTML = `
    <div class="app-layout">
      ${renderSidebar('home')}
      <main class="main-content">
        <div class="welcome-banner">
          <div class="welcome-text">${getGreeting()}, ${escapeHtml(name)}! Keep up the streak!</div>
          <div class="welcome-sub">You've been studying for ${Number(streak) || 0} consecutive days. Your longest streak is ${Number(longestStreak) || 0} days.</div>
        </div>

        ${approvedCourses.length > 1 ? `
        <div class="course-switcher">
          <label>Course:</label>
          <select id="home-course-select" class="input-field" style="width:200px;">
            ${approvedCourses.map(c => `<option value="${escapeHtml(c.id)}" ${c.id === selectedCourseId ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
          </select>
        </div>
        ` : ''}

        ${belowThreshold ? `
        <div class="threshold-warning">
          <div class="threshold-warning-icon">&#9888;</div>
          <div>
            <div class="threshold-warning-title">Below Threshold</div>
            <div class="threshold-warning-desc">Your total points (${studentTotalPoints}) are below the required threshold of ${threshold} points. Keep working to reach the target!</div>
          </div>
        </div>
        ` : ''}

        <div class="stat-cards">
          <div class="stat-card">
            <div class="stat-card-icon">&#128293;</div>
            <div class="stat-card-value">${streak} days</div>
            <div class="stat-card-label">Current Streak</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-icon" style="position: relative;">
              <svg width="44" height="44" viewBox="0 0 44 44">
                <defs>
                  <linearGradient id="progressGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" style="stop-color: var(--primary-container)" />
                    <stop offset="100%" style="stop-color: var(--secondary)" />
                  </linearGradient>
                </defs>
                <circle cx="22" cy="22" r="18" fill="none" stroke="var(--surface-container)" stroke-width="4" />
                <circle cx="22" cy="22" r="18" fill="none" stroke="url(#progressGradient)" stroke-width="4"
                  stroke-linecap="round" stroke-dasharray="${2 * Math.PI * 18}" stroke-dashoffset="${2 * Math.PI * 18 * (1 - overallProgress / 100)}"
                  transform="rotate(-90 22 22)" />
              </svg>
            </div>
            <div class="stat-card-value">${overallProgress}%</div>
            <div class="stat-card-label">Overall Progress</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-icon">&#9201;</div>
            <div class="stat-card-value">${totalHoursToday.toFixed(1)} hrs</div>
            <div class="stat-card-label">Hours Planned Today</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-icon">&#9989;</div>
            <div class="stat-card-value">${subjectsCompleted}/${subjectsTotal}</div>
            <div class="stat-card-label">Progress Updates Completed</div>
          </div>
        </div>

        <div class="two-columns">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">Today's Plan</h3>
              <a href="#/planner" class="btn btn-ghost btn-sm">View All &rarr;</a>
            </div>
            ${todayPlans.length === 0 ? `
              <div class="empty-state">
                <div class="empty-state-icon">&#128221;</div>
                <div class="empty-state-title">No plans for today</div>
                <div class="empty-state-desc">Add study sessions in the planner</div>
              </div>
            ` : todayPlans.map(plan => `
              <label class="checklist-item ${plan.completed ? 'completed' : ''}">
                <div class="checkbox">
                  <input type="checkbox" ${plan.completed ? 'checked' : ''} data-plan-id="${escapeHtml(plan.id)}">
                  <div class="checkbox-mark">&#10003;</div>
                </div>
                <span class="checklist-text">${escapeHtml(plan.subject)} - ${escapeHtml(plan.topic)}</span>
                <span class="checklist-meta">${escapeHtml(plan.type)}</span>
              </label>
            `).join('')}
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">Weekly Activity</h3>
              <span class="card-subtitle">Hours studied per day</span>
            </div>
            <div class="bar-chart">
              ${weeklyData.map(d => `
                <div class="bar-chart-item">
                  <div class="bar-chart-value">${d.hours > 0 ? d.hours + 'h' : ''}</div>
                  <div class="bar-chart-bar ${d.isToday ? 'today' : ''}" style="height: ${d.hours > 0 ? (d.hours / maxHours) * maxBarHeight : 4}px"></div>
                  <div class="bar-chart-label">${d.day}</div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </main>
    </div>
  `;

  initSidebarEvents();

  // Course switcher
  document.getElementById('home-course-select')?.addEventListener('change', (e) => {
    selectedCourseId = e.target.value;
    renderHome();
  });

  // Checkbox toggle event
  document.querySelectorAll('[data-plan-id]').forEach(cb => {
    cb.addEventListener('change', (e) => {
      const item = e.target.closest('.checklist-item');
      item.classList.toggle('completed', e.target.checked);
    });
  });
}
