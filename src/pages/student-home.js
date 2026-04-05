// Student Home page
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getCurrentUserData } from '../utils/auth.js';
import { getUserSubjects, getStudyPlans, calculateOverallProgress, countCompletedTopics, generateWeeklyData } from '../utils/db.js';
import { getGreeting } from '../utils/ui.js';

export async function renderHome() {
  const app = document.getElementById('app');
  const user = getCurrentUserData();
  const name = user?.name?.split(' ')[0] || 'Student';
  const streak = user?.streak?.current || 12;
  const longestStreak = user?.streak?.longest || 21;

  // Load data
  const subjects = await getUserSubjects(user?.id || 'demo');
  const todayStr = new Date().toISOString().split('T')[0];
  const todayPlans = await getStudyPlans(user?.id || 'demo', todayStr);
  const overallProgress = calculateOverallProgress(subjects);
  const { completed: topicsCompleted, total: topicsTotal } = countCompletedTopics(subjects);
  const weeklyData = generateWeeklyData();
  const totalHoursToday = todayPlans.reduce((sum, p) => {
    const [sh, sm] = p.startTime.split(':').map(Number);
    const [eh, em] = p.endTime.split(':').map(Number);
    return sum + (eh + em / 60) - (sh + sm / 60);
  }, 0);

  const maxBarHeight = 140;
  const maxHours = Math.max(...weeklyData.map(d => d.hours), 1);

  app.innerHTML = `
    <div class="app-layout">
      ${renderSidebar('home')}
      <main class="main-content">
        <div class="welcome-banner">
          <div class="welcome-text">${getGreeting()}, ${name}! 🔥 Keep up the streak!</div>
          <div class="welcome-sub">You've been studying for ${streak} consecutive days. Your longest streak is ${longestStreak} days.</div>
        </div>

        <div class="stat-cards">
          <div class="stat-card">
            <div class="stat-card-icon">🔥</div>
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
            <div class="stat-card-icon">⏱️</div>
            <div class="stat-card-value">${totalHoursToday.toFixed(1)} hrs</div>
            <div class="stat-card-label">Hours Planned Today</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-icon">✅</div>
            <div class="stat-card-value">${topicsCompleted}/${topicsTotal}</div>
            <div class="stat-card-label">Topics Completed</div>
          </div>
        </div>

        <div class="two-columns">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">Today's Plan</h3>
              <a href="#/planner" class="btn btn-ghost btn-sm">View All →</a>
            </div>
            ${todayPlans.length === 0 ? `
              <div class="empty-state">
                <div class="empty-state-icon">📝</div>
                <div class="empty-state-title">No plans for today</div>
                <div class="empty-state-desc">Add study sessions in the planner</div>
              </div>
            ` : todayPlans.map(plan => `
              <label class="checklist-item ${plan.completed ? 'completed' : ''}">
                <div class="checkbox">
                  <input type="checkbox" ${plan.completed ? 'checked' : ''} data-plan-id="${plan.id}">
                  <div class="checkbox-mark">✓</div>
                </div>
                <span class="checklist-text">${plan.subject} - ${plan.topic}</span>
                <span class="checklist-meta">${plan.type}</span>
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

  // Checkbox toggle event
  document.querySelectorAll('[data-plan-id]').forEach(cb => {
    cb.addEventListener('change', (e) => {
      const item = e.target.closest('.checklist-item');
      item.classList.toggle('completed', e.target.checked);
    });
  });
}
