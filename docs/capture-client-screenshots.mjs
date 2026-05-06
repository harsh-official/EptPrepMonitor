import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const BASE_URL = 'http://127.0.0.1:5173';
const OUT_DIR = path.resolve('docs/client-screenshots');

async function ensureDir() {
  await fs.mkdir(OUT_DIR, { recursive: true });
}

async function waitForAppReady(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(700);
}

async function saveShot(page, fileName) {
  await page.screenshot({
    path: path.join(OUT_DIR, fileName),
    fullPage: true,
  });
  console.log(`Saved ${fileName}`);
}

async function gotoHash(page, hash) {
  await page.goto(`${BASE_URL}/#${hash}`);
  await waitForAppReady(page);
}

async function loginAsStudent(page) {
  await gotoHash(page, '/login');
  await page.locator('#demo-student-btn').click();
  await page.waitForTimeout(900);
}

async function loginAsFaculty(page) {
  await gotoHash(page, '/adminlogin');
  await page.locator('#demo-faculty-btn').click();
  await page.waitForTimeout(900);
}

async function loginAsAdmin(page) {
  await gotoHash(page, '/adminlogin');
  await page.locator('#demo-admin-btn').click();
  await page.waitForTimeout(900);
}

async function capturePublic(browser) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await context.newPage();

  await gotoHash(page, '/login');
  await saveShot(page, '01-login-student.png');

  await gotoHash(page, '/adminlogin');
  await saveShot(page, '02-login-staff-portal.png');

  await context.close();
}

async function captureStudent(browser) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await context.newPage();

  await loginAsStudent(page);
  await gotoHash(page, '/home');
  await saveShot(page, '03-student-home.png');

  await gotoHash(page, '/syllabus');
  await saveShot(page, '04-student-syllabus.png');

  await gotoHash(page, '/planner');
  await saveShot(page, '05-student-planner.png');

  await gotoHash(page, '/stats');
  await saveShot(page, '06-student-stats.png');

  await gotoHash(page, '/settings');
  await saveShot(page, '07-student-settings.png');

  await context.close();
}

async function captureFaculty(browser) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await context.newPage();

  await loginAsFaculty(page);
  await gotoHash(page, '/faculty');
  await saveShot(page, '08-faculty-dashboard.png');

  await gotoHash(page, '/faculty/student/s1');
  await saveShot(page, '09-faculty-student-detail.png');

  await gotoHash(page, '/faculty/subject/dsa');
  await saveShot(page, '10-faculty-subject-dashboard.png');

  await gotoHash(page, '/global');
  await saveShot(page, '11-faculty-global-rankings.png');

  await gotoHash(page, '/settings');
  await saveShot(page, '12-faculty-settings.png');

  await context.close();
}

async function captureAdmin(browser) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await context.newPage();

  await loginAsAdmin(page);
  await gotoHash(page, '/admin');
  await saveShot(page, '13-admin-dashboard.png');

  await gotoHash(page, '/settings');
  await saveShot(page, '14-admin-settings.png');

  await gotoHash(page, '/global');
  await saveShot(page, '15-admin-global-rankings.png');

  await context.close();
}

async function main() {
  await ensureDir();
  const browser = await chromium.launch({ headless: true });

  try {
    await capturePublic(browser);
    await captureStudent(browser);
    await captureFaculty(browser);
    await captureAdmin(browser);
    console.log('All screenshots captured successfully.');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('Screenshot capture failed:', err);
  process.exit(1);
});
