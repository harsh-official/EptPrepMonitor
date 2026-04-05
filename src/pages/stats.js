// Stats, Comparison & Achievements page
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getCurrentUserData } from '../utils/auth.js';
import { getUserSubjects, calculateOverallProgress, countCompletedTopics, getDemoStudents, generateHeatmapData } from '../utils/db.js';

export async function renderStats() {
  const app = document.getElementById('app');
  const user = getCurrentUserData();
  const subjects = await getUserSubjects(user?.id || 'demo');
  const { completed: topicsCompleted, total: topicsTotal } = countCompletedTopics(subjects);
  const streak = user?.streak?.current || 12;
  const longestStreak = user?.streak?.longest || 21;
  const heatmapData = generateHeatmapData();

  // Rankings
  const students = getDemoStudents().sort((a, b) => b.progress - a.progress);
  const myRank = students.findIndex(s => s.name === (user?.name || 'Harsh Kumar')) + 1 || 15;

  // Subject progress data
  const subjectProgress = subjects.map(s => ({
    name: s.name.length > 12 ? s.name.substring(0, 12) + '…' : s.name,
    fullName: s.name,
    progress: s.totalHours > 0 ? Math.round((s.completedHours / s.totalHours) * 100) : 0,
    color: s.color
  }));

  // Organize heatmap into weeks
  const weeks = [];
  let currentWeek = [];
  const firstDayOfWeek = new Date(heatmapData[0]?.date).getDay();
  for (let i = 0; i < firstDayOfWeek; i++) currentWeek.push({ level: 0, empty: true });
  heatmapData.forEach(d => {
    currentWeek.push(d);
    if (currentWeek.length === 7) { weeks.push(currentWeek); currentWeek = []; }
  });
  if (currentWeek.length > 0) weeks.push(currentWeek);

  // Achievements
  const achievements = [
    { icon: '🔥', name: 'Study Warrior', desc: '7-day streak', unlocked: streak >= 7 },
    { icon: '🎯', name: 'First Blood', desc: 'Complete first topic', unlocked: topicsCompleted >= 1 },
    { icon: '⚡', name: 'Half Way There', desc: '50% syllabus done', unlocked: calculateOverallProgress(subjects) >= 50 },
    { icon: '🏆', name: 'Marathon Runner', desc: '21-day streak', unlocked: longestStreak >= 21 },
    { icon: '📚', name: 'Subject Master', desc: 'Complete any subject', unlocked: subjects.some(s => s.completedHours >= s.totalHours) },
    { icon: '⭐', name: 'Top 10', desc: 'Reach top 10 ranking', unlocked: myRank <= 10 },
    { icon: '🎖️', name: 'Consistent', desc: '30-day streak', unlocked: longestStreak >= 30 },
    { icon: '💎', name: 'Perfect Score', desc: '100% syllabus', unlocked: calculateOverallProgress(subjects) >= 100 },
  ];

  app.innerHTML = `
    <div class="app-layout">
      ${renderSidebar('stats')}
      <main class="main-content">
        <div class="page-header">
          <h1 class="page-title">Stats & Achievements</h1>
        </div>

        <div class="three-columns" style="margin-bottom: var(--space-xl);">
          <div class="stat-card">
            <div class="stat-card-icon">✅</div>
            <div class="stat-card-value">${topicsCompleted}/${topicsTotal}</div>
            <div class="stat-card-label">Topics Completed</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-icon">🔥</div>
            <div class="stat-card-value">${streak} days</div>
            <div class="stat-card-label">Current Streak</div>
            <div style="font: var(--font-label-sm); color: var(--on-surface-variant); margin-top: 4px;">Best: ${longestStreak} days</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-icon">🏆</div>
            <div class="stat-card-value">#${myRank}</div>
            <div class="stat-card-label">Your Rank</div>
            <div style="font: var(--font-label-sm); color: var(--on-surface-variant); margin-top: 4px;">out of ${students.length} students</div>
          </div>
        </div>

        <div class="two-columns">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">Subject Progress</h3>
            </div>
            ${subjectProgress.map(s => `
              <div class="h-progress-item">
                <div class="h-progress-label" title="${s.fullName}">${s.name}</div>
                <div class="h-progress-bar">
                  <div class="h-progress-fill" style="width: ${s.progress}%; background: ${s.color};"></div>
                </div>
                <div class="h-progress-value">${s.progress}%</div>
              </div>
            `).join('')}
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">Study Activity</h3>
              <span class="card-subtitle">Last 90 days</span>
            </div>
            <div class="heatmap">
              ${weeks.map(week => `
                <div class="heatmap-week">
                  ${week.map(d => `<div class="heatmap-cell ${d.empty ? '' : 'level-' + d.level}" title="${d.date || ''}"></div>`).join('')}
                </div>
              `).join('')}
            </div>
            <div style="display: flex; align-items: center; gap: 6px; margin-top: 12px; justify-content: flex-end;">
              <span style="font: var(--font-label-sm); color: var(--on-surface-variant);">Less</span>
              <div class="heatmap-cell" style="width: 12px; height: 12px;"></div>
              <div class="heatmap-cell level-1" style="width: 12px; height: 12px;"></div>
              <div class="heatmap-cell level-2" style="width: 12px; height: 12px;"></div>
              <div class="heatmap-cell level-3" style="width: 12px; height: 12px;"></div>
              <div class="heatmap-cell level-4" style="width: 12px; height: 12px;"></div>
              <span style="font: var(--font-label-sm); color: var(--on-surface-variant);">More</span>
            </div>
          </div>
        </div>

        <div class="section" style="margin-top: var(--space-xl);">
          <div class="section-header">
            <h3 class="section-title">Student Rankings</h3>
          </div>
          <div class="card" style="overflow-x: auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Student</th>
                  <th>Progress</th>
                  <th>Streak</th>
                  <th>Last Active</th>
                </tr>
              </thead>
              <tbody>
                ${students.slice(0, 10).map((s, i) => `
                  <tr class="${s.name === (user?.name || 'Harsh Kumar') ? 'highlight' : ''}">
                    <td>
                      ${i < 3 ? `<div class="rank-badge rank-${i + 1}">${i + 1}</div>` : `<span style="padding-left: 8px;">${i + 1}</span>`}
                    </td>
                    <td>
                      <div style="display: flex; align-items: center; gap: 10px;">
                        <div class="sidebar-avatar" style="width: 32px; height: 32px; font-size: 0.7rem;">${s.name.split(' ').map(n => n[0]).join('')}</div>
                        <div>
                          <div style="font-weight: 500;">${s.name}</div>
                          <div style="font: var(--font-label-sm); color: var(--on-surface-variant);">${s.rollNo}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style="display: flex; align-items: center; gap: 8px;">
                        <div class="progress-bar-wrapper" style="width: 80px;">
                          <div class="progress-bar-fill ${s.progress >= 60 ? 'success' : s.progress >= 30 ? 'warning' : 'danger'}" style="width: ${s.progress}%;"></div>
                        </div>
                        <span>${s.progress}%</span>
                      </div>
                    </td>
                    <td>🔥 ${s.streak}</td>
                    <td>${s.lastActive}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="section" style="margin-top: var(--space-xl);">
          <div class="section-header">
            <h3 class="section-title">Achievements</h3>
          </div>
          <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: var(--space-md);">
            ${achievements.map(a => `
              <div class="achievement-badge">
                <div class="achievement-icon ${a.unlocked ? '' : 'locked'}">${a.icon}</div>
                <div class="achievement-name">${a.name}</div>
                <div class="achievement-desc">${a.desc}</div>
                ${a.unlocked ? '<span class="badge badge-success">Unlocked</span>' : '<span class="badge badge-primary" style="opacity: 0.5;">Locked</span>'}
              </div>
            `).join('')}
          </div>
        </div>
      </main>
    </div>
  `;

  initSidebarEvents();
}
