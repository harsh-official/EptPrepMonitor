// Stats, Comparison & Achievements page
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getCurrentUserData } from '../utils/auth.js';
import { getUserSubjects, calculateOverallProgress, countCompletedSubjects, generateHeatmapData, getSubjectTotalPoints, getSubjectMaxPoints, getSubjectActivities, getStudentSubjectRankings, getStudentApprovedCourses, resolveSelectedCourse, getGlobalRankings } from '../utils/db.js';
import { escapeHtml, getInitials, showToast } from '../utils/ui.js';
import { shareToppers, toTopperRows } from '../utils/share.js';

let selectedCourseId = '';

export async function renderStats() {
  const app = document.getElementById('app');
  const user = getCurrentUserData();

  let approvedCourses, subjects, rankingRes;
  try {
    // Load enrolled courses
    approvedCourses = await getStudentApprovedCourses(user?.id || 's1');
    selectedCourseId = resolveSelectedCourse(selectedCourseId, approvedCourses);

    // Parallel fetches: the student's own subjects + a compact top-10 ranking
    // slice (server computes the rank; we never download the whole roster).
    [subjects, rankingRes] = await Promise.all([
      getUserSubjects(user?.id || 'demo', selectedCourseId),
      selectedCourseId
        ? getGlobalRankings(selectedCourseId, { limit: 10, meId: user?.id })
        : Promise.resolve({ top: [], me: null, myRank: 0, total: 0 }),
    ]);
  } catch (err) {
    console.error('Stats page load error:', err);
    return;
  }
  const students = rankingRes.top || [];
  const totalStudents = rankingRes.total || students.length;
  const { completed: subjectsCompleted, total: subjectsTotal } = countCompletedSubjects(subjects);
  const streak = Number(user?.streak?.current) || 0;
  const longestStreak = Number(user?.streak?.longest) || 0;
  const heatmapData = generateHeatmapData();
  const overallProgress = calculateOverallProgress(subjects);

  // Rankings — course-scoped, sourced from /api/students/rankings.
  const userCourseId = selectedCourseId || user?.courseId || '';
  const selectedCourseObj = approvedCourses.find(c => c.id === userCourseId);
  const userCourse = selectedCourseObj?.name || 'Your course';
  const myRank = rankingRes.myRank || 0;

  // Compute course max-points from this student's subject set (assumes templates are uniform).
  const courseMaxPoints = subjects.reduce((sum, s) => sum + getSubjectMaxPoints(s), 0);

  // Subject progress data
  const subjectProgress = subjects.map(s => ({
    name: s.name.length > 12 ? s.name.substring(0, 12) + '\u2026' : s.name,
    fullName: s.name,
    progress: (() => { const max = getSubjectMaxPoints(s); return max > 0 ? Math.round((getSubjectTotalPoints(s) / max) * 100) : 0; })(),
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
    { icon: '\uD83D\uDD25', name: 'Study Warrior', desc: '7-day streak', unlocked: streak >= 7 },
    { icon: '\uD83C\uDFAF', name: 'First Step', desc: 'Complete a subject', unlocked: subjectsCompleted >= 1 },
    { icon: '\u26A1', name: 'Half Way There', desc: '50% syllabus done', unlocked: overallProgress >= 50 },
    { icon: '\uD83C\uDFC6', name: 'Marathon Runner', desc: '21-day streak', unlocked: longestStreak >= 21 },
    { icon: '\uD83D\uDCDA', name: 'Subject Master', desc: 'Complete 3 subjects', unlocked: subjectsCompleted >= 3 },
    { icon: '\u2B50', name: 'Top 10', desc: 'Reach top 10 ranking', unlocked: myRank <= 10 },
    { icon: '\uD83C\uDF96\uFE0F', name: 'Consistent', desc: '30-day streak', unlocked: longestStreak >= 30 },
    { icon: '\uD83D\uDC8E', name: 'Perfect Score', desc: '100% syllabus', unlocked: overallProgress >= 100 },
  ];

  app.innerHTML = `
    <div class="app-layout">
      ${renderSidebar('stats')}
      <main class="main-content">
        <div class="page-header">
          <h1 class="page-title">Stats & Achievements</h1>
          ${approvedCourses.length > 1 ? `
          <select id="stats-course-select" class="input-field" style="width:200px;">
            ${approvedCourses.map(c => `<option value="${escapeHtml(c.id)}" ${c.id === selectedCourseId ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
          </select>
          ` : ''}
        </div>

        <div class="three-columns" style="margin-bottom: var(--space-xl);">
          <div class="stat-card">
            <div class="stat-card-icon">\u2705</div>
            <div class="stat-card-value">${subjectsCompleted}/${subjectsTotal}</div>
            <div class="stat-card-label">Progress Updates Completed</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-icon">\uD83D\uDD25</div>
            <div class="stat-card-value">${streak} days</div>
            <div class="stat-card-label">Current Streak</div>
            <div style="font: var(--font-label-sm); color: var(--on-surface-variant); margin-top: 4px;">Best: ${longestStreak} days</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-icon">\uD83C\uDFC6</div>
            <div class="stat-card-value">${myRank > 0 ? '#' + myRank : 'N/A'}</div>
            <div class="stat-card-label">Your Rank</div>
            <div style="font: var(--font-label-sm); color: var(--on-surface-variant); margin-top: 4px;">out of ${totalStudents} students</div>
          </div>
        </div>

        <div class="two-columns">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">Progress Breakdown</h3>
            </div>
            ${subjectProgress.map(s => `
              <div class="h-progress-item">
                <div class="h-progress-label" title="${escapeHtml(s.fullName)}">${escapeHtml(s.name)}</div>
                <div class="h-progress-bar">
                  <div class="h-progress-fill" style="width: ${Number(s.progress) || 0}%; background: ${escapeHtml(s.color)};"></div>
                </div>
                <div class="h-progress-value">${Number(s.progress) || 0}%</div>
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
          <div class="section-header" style="display:flex;align-items:center;justify-content:space-between;gap:var(--space-md);flex-wrap:wrap;">
            <h3 class="section-title">Student Rankings - ${escapeHtml(userCourse)}</h3>
            <button class="btn btn-secondary btn-sm" id="share-course-toppers-btn">🏆 Share toppers</button>
          </div>
          <div class="card" style="overflow-x: auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Student</th>
                  <th>Total Points</th>
                  <th>Progress</th>
                  <th>Streak</th>
                </tr>
              </thead>
              <tbody>
                ${students.slice(0, 10).map((s, i) => {
                  const progress = courseMaxPoints > 0
                    ? Math.round(((Number(s.totalPoints) || 0) / courseMaxPoints) * 100)
                    : 0;
                  return `
                  <tr class="${s.id === user?.id ? 'highlight' : ''}">
                    <td>
                      ${i < 3 ? `<div class="rank-badge rank-${i + 1}">${i + 1}</div>` : `<span style="padding-left: 8px;">${i + 1}</span>`}
                    </td>
                    <td>
                      <div style="display: flex; align-items: center; gap: 10px;">
                        <div class="sidebar-avatar" style="width: 32px; height: 32px; font-size: 0.7rem;">${escapeHtml(getInitials(s.name || ''))}</div>
                        <div>
                          <div style="font-weight: 500;">${escapeHtml(s.name)}</div>
                          <div style="font: var(--font-label-sm); color: var(--on-surface-variant);">${escapeHtml(s.rollNo)}</div>
                        </div>
                      </div>
                    </td>
                    <td style="font-weight: 600; color: var(--primary);">${Number(s.totalPoints) || 0}</td>
                    <td>
                      <div style="display: flex; align-items: center; gap: 8px;">
                        <div class="progress-bar-wrapper" style="width: 80px;">
                          <div class="progress-bar-fill ${progress >= 60 ? 'success' : progress >= 30 ? 'warning' : 'danger'}" style="width: ${progress}%;"></div>
                        </div>
                        <span>${progress}%</span>
                      </div>
                    </td>
                    <td>\uD83D\uDD25 ${Number(s.streak) || 0}</td>
                  </tr>
                `;}).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="section" style="margin-top: var(--space-xl);">
          <div class="section-header" style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); flex-wrap: wrap;">
            <h3 class="section-title">Subject-Wise Rankings</h3>
            <div style="display:flex;align-items:center;gap:var(--space-sm);">
              <select id="subject-rank-select" class="input-field" style="width: 220px;">
                ${subjects.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('')}
              </select>
              <button class="btn btn-secondary btn-sm" id="share-subject-toppers-btn">🏆 Share</button>
            </div>
          </div>
          <div class="card" style="overflow-x: auto;">
            <table class="data-table" id="subject-rank-table">
              <thead id="subject-rank-thead"></thead>
              <tbody id="subject-rank-tbody"></tbody>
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
                <div class="achievement-name">${escapeHtml(a.name)}</div>
                <div class="achievement-desc">${escapeHtml(a.desc)}</div>
                ${a.unlocked ? '<span class="badge badge-success">Unlocked</span>' : '<span class="badge badge-primary" style="opacity: 0.5;">Locked</span>'}
              </div>
            `).join('')}
          </div>
        </div>
      </main>
    </div>
  `;

  initSidebarEvents();

  // Filled in by renderSubjectRanking below, read by the subject share button.
  let shownSubjectToppers = { name: '', max: 0, rows: [] };

  // Subject-wise ranking: render initial + listen for changes
  const renderSubjectRanking = async (subjectId) => {
    const subject = subjects.find(s => s.id === subjectId);
    const activities = getSubjectActivities(subject);
    const subjectMax = getSubjectMaxPoints(subject);

    const thead = document.getElementById('subject-rank-thead');
    const tbody = document.getElementById('subject-rank-tbody');
    if (!thead || !tbody) return;

    thead.innerHTML = `
      <tr>
        <th>Rank</th>
        <th>Student</th>
        ${activities.map(a => `<th>${escapeHtml(a.label)}</th>`).join('')}
        <th>Total</th>
      </tr>
    `;

    const rankRes = await getStudentSubjectRankings(subjectId, { limit: 10, meId: user?.id });
    const myId = user?.id;
    const top10 = rankRes.top || [];
    // Remember what is on screen so the share button posts the same list.
    shownSubjectToppers = {
      name: subject?.name || 'Subject',
      max: subjectMax,
      rows: top10,
    };
    const showMe = rankRes.me || null;
    const myRankSub = rankRes.myRank || 0;

    const renderCells = (s) => activities.map(a =>
      `<td>${Number(s.activityPoints?.[a.id]) || 0}/${Number(a.max) || 0}</td>`
    ).join('');

    tbody.innerHTML = top10.map((s, i) => `
      <tr class="${s.id === myId ? 'highlight' : ''}">
        <td>${i < 3 ? `<div class="rank-badge rank-${i + 1}">${i + 1}</div>` : `<span style="padding-left: 8px;">${i + 1}</span>`}</td>
        <td>
          <div style="display: flex; align-items: center; gap: 10px;">
            <div class="sidebar-avatar" style="width: 32px; height: 32px; font-size: 0.7rem;">${escapeHtml(getInitials(s.name || ''))}</div>
            <div>
              <div style="font-weight: 500;">${escapeHtml(s.name)}</div>
              <div style="font: var(--font-label-sm); color: var(--on-surface-variant);">${escapeHtml(s.rollNo)}</div>
            </div>
          </div>
        </td>
        ${renderCells(s)}
        <td style="font-weight: 600; color: var(--primary);">${Number(s.subjectTotal) || 0}/${subjectMax}</td>
      </tr>
    `).join('') + (showMe ? `
      <tr class="highlight" style="border-top: 2px solid var(--primary);">
        <td><span style="padding-left: 8px;">${myRankSub}</span></td>
        <td>
          <div style="display: flex; align-items: center; gap: 10px;">
            <div class="sidebar-avatar" style="width: 32px; height: 32px; font-size: 0.7rem;">${escapeHtml(getInitials(showMe.name || ''))}</div>
            <div>
              <div style="font-weight: 500;">${escapeHtml(showMe.name)} (You)</div>
              <div style="font: var(--font-label-sm); color: var(--on-surface-variant);">${escapeHtml(showMe.rollNo)}</div>
            </div>
          </div>
        </td>
        ${renderCells(showMe)}
        <td style="font-weight: 600; color: var(--primary);">${Number(showMe.subjectTotal) || 0}/${subjectMax}</td>
      </tr>
    ` : '');
  };

  // Initial render with first subject
  if (subjects.length > 0) {
    renderSubjectRanking(subjects[0].id);
  }

  document.getElementById('subject-rank-select')?.addEventListener('change', (e) => {
    renderSubjectRanking(e.target.value);
  });

  // Share the course leaderboard as an image.
  document.getElementById('share-course-toppers-btn')?.addEventListener('click', () => {
    if (students.length === 0) { showToast('No ranked students to share yet', 'info'); return; }
    shareToppers({
      title: 'Top Performers',
      subtitle: userCourse,
      toppers: toTopperRows(students),
      footnote: `Top ${Math.min(students.length, 10)} of ${totalStudents} students`,
    });
  });

  // Share whichever subject leaderboard is currently on screen.
  document.getElementById('share-subject-toppers-btn')?.addEventListener('click', () => {
    const { name, max, rows } = shownSubjectToppers;
    if (!rows || rows.length === 0) { showToast('No ranked students to share yet', 'info'); return; }
    shareToppers({
      title: 'Subject Toppers',
      subtitle: name,
      toppers: toTopperRows(rows, { pointsKey: 'subjectTotal' })
        .map(r => ({ ...r, max, progress: max > 0 ? Math.round((r.points / max) * 100) : 0 })),
      footnote: `${userCourse} · top ${Math.min(rows.length, 10)}`,   // canvas text, not HTML
    });
  });

  // Course switcher
  document.getElementById('stats-course-select')?.addEventListener('change', (e) => {
    selectedCourseId = e.target.value;
    renderStats();
  });
}
