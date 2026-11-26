import { existsSync, realpathSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const studyOrigin = 'https://studyvideoh5.zhihuishu.com';
const courseTitle = '大学生心理健康';
const checkInterval = 5_000;
const actionTimeout = 6_000;
const minimumLessonCount = 78;
const expectedChapterTests = 4;
const directory = '.video-study .box-right .list';
const lessonIcons = `${directory} li .time_ico_half`;
const player = '.video-study .box-left .video-js';
const popup = '.dialog-test:visible';

export function loadPlaywright() {
  const require = createRequire(import.meta.url);
  let packageFile;
  try {
    packageFile = require.resolve('playwright/package.json');
  } catch {
    throw new Error('未找到 Playwright。请完整解压发行包，或在源码目录运行 npm ci。');
  }
  const root = dirname(packageFile);
  return { chromium: require(root).chromium, cli: join(root, 'cli.js') };
}

export function normalizeCourseUrl(value) {
  const invalid = '请输入智慧树视频学习页的完整 HTTPS 链接，地址应包含 /stuStudy 和 recruitAndCourseId。';
  if (typeof value !== 'string') throw new Error(invalid);
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error(invalid);
  }
  const ids = url.searchParams.getAll('recruitAndCourseId');
  if (url.origin !== studyOrigin || url.pathname !== '/stuStudy' || url.username || url.password
      || ids.length !== 1 || !/^[a-zA-Z0-9_-]{1,256}$/.test(ids[0])) throw new Error(invalid);
  const courseUrl = new URL('/stuStudy', studyOrigin);
  courseUrl.searchParams.set('recruitAndCourseId', ids[0]);
  return courseUrl.href;
}

function isCoursePage(url, courseUrl) {
  try {
    return normalizeCourseUrl(url) === courseUrl;
  } catch {
    return false;
  }
}

function localDataDirectory() {
  const home = homedir();
  const systemData = {
    win32: process.env.LOCALAPPDATA || join(home, 'AppData', 'Local'),
    darwin: join(home, 'Library', 'Application Support'),
  };
  const base = systemData[process.platform] || process.env.XDG_DATA_HOME || join(home, '.local', 'share');
  return join(base, 'AutoCollegeMentalHealth');
}

async function loadCourseUrl(dataDir, changeCourse) {
  const file = join(dataDir, 'course.json');
  if (!changeCourse && existsSync(file)) {
    try {
      return normalizeCourseUrl(JSON.parse(await readFile(file, 'utf8')).courseUrl);
    } catch {
      console.log('当前链接配置无法读取，请重新粘贴课程链接。');
    }
  }
  if (!process.stdin.isTTY) throw new Error('首次启动请在终端使用，以便输入课程链接。');
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('先在浏览器打开智慧树《大学生心理健康》的视频学习页，再复制地址栏链接。');
    while (true) {
      const input = await prompt.question('粘贴课程链接：');
      let courseUrl;
      try {
        courseUrl = normalizeCourseUrl(input);
      } catch (error) {
        console.log(error.message);
        continue;
      }
      await mkdir(dataDir, { recursive: true, mode: 0o700 });
      await writeFile(file, JSON.stringify({ courseUrl }, null, 2) + '\n', { mode: 0o600 });
      return courseUrl;
    }
  } finally {
    prompt.close();
  }
}

export async function readCourse(page) {
  return page.evaluate(({ courseTitle, directory, lessonIcons }) => {
    const text = (element) => (element?.innerText || '').replace(/\s+/g, ' ').trim();
    const visible = (element) => Boolean(element?.getClientRects().length && element.checkVisibility({
      opacityProperty: true,
      visibilityProperty: true,
    }));
    const directoryElement = document.querySelector(directory);
    const items = Array.from(document.querySelectorAll(lessonIcons), (icon, index) => {
      const row = icon.closest('li');
      return {
        index,
        title: text(row.querySelector('.catalogue_title3, .catalogue_title4, .catalogue_title')) || text(row),
        current: row.classList.contains('current_play'),
        complete: Boolean(row.querySelector('.time_icofinish')),
        progress: text(row).match(/\d+\s*%/)?.[0] || '',
      };
    });
    const quizzes = Array.from(directoryElement?.querySelectorAll('.chapter-test') || [], (row) => ({
      complete: Boolean(row.querySelector('.finish, .iconyiwancheng, use[href*="yiwancheng"], use[xlink\\:href*="yiwancheng"]')),
    }));
    const challenge = Array.from(document.querySelectorAll('iframe')).some((frame) => {
      const url = frame.getAttribute('src') || '';
      if (!/captcha\.253\.com|captcha\.gtimg\.com|turing\.captcha|captcha\.qq\.com/i.test(url) || !visible(frame)) return false;
      const box = frame.getBoundingClientRect();
      return box.width >= 150 && box.height >= 90 && box.right > 0 && box.bottom > 0
        && box.left < innerWidth && box.top < innerHeight;
    });
    const dialog = Array.from(document.querySelectorAll('.el-dialog__wrapper, .el-message-box__wrapper, [role="alertdialog"]'))
      .find((node) => visible(node) && !node.closest('.dialog-test') && !node.querySelector('.dialog-test'));
    const questionDialog = Array.from(document.querySelectorAll('.dialog-test')).find(visible);
    const isPopupQuestion = Boolean(questionDialog && (
      questionDialog.matches('[aria-label="弹题测验"]') || questionDialog.querySelector('[aria-label="弹题测验"]')
      || text(questionDialog.querySelector('.el-dialog__header')).includes('不会影响到大家作业和考试的成绩')
    ));
    let modal = '';
    if (dialog) modal = text(dialog.querySelector('.el-dialog__title, .el-message-box__title')).slice(0, 50) || '课程提示';
    if (questionDialog && !isPopupQuestion) modal = '待核对的测验';
    const video = document.querySelector('.video-study .box-left video');
    return {
      targetCourse: Boolean(document.querySelector('.video-study')?.textContent.includes(courseTitle)),
      items,
      quizzes,
      challenge,
      modal,
      popup: isPopupQuestion,
      playing: video ? !video.paused && !video.ended : false,
      ended: Boolean(video?.ended),
    };
  }, { courseTitle, directory, lessonIcons });
}

export async function answerPopup(page) {
  const dialog = page.locator(popup).first();
  const selection = dialog.locator('.topic-option-item.active:visible, .topic-title .right:visible, .topic-title .error:visible').first();
  const next = dialog.locator('.el-pagination .btn-next:visible').first();
  const questionNumber = dialog.locator('.el-pagination .el-pager .active').first();
  const visited = new Set();

  while (await dialog.isVisible()) {
    const number = await questionNumber.count() ? (await questionNumber.innerText()).trim() : '';
    if (visited.has(number)) throw new Error('弹题未翻页，请检查页面。');
    visited.add(number);

    if (!(await selection.isVisible())) {
      await dialog.locator('.topic-list li.topic-item:visible').first().click({ timeout: actionTimeout });
      await selection.waitFor({ state: 'visible', timeout: actionTimeout });
    }

    if (number && await next.isVisible() && await next.isEnabled()) {
      await next.click({ timeout: actionTimeout });
      await questionNumber.filter({ hasNotText: new RegExp(`^\\s*${Number(number)}\\s*$`) })
        .waitFor({ state: 'visible', timeout: actionTimeout });
      continue;
    }

    const close = dialog.locator('.el-dialog__headerbtn:visible').first();
    const footerClose = dialog.locator('.el-dialog__footer .btn:visible').filter({ hasText: /^\s*关闭\s*$/ }).first();
    await (await close.isVisible() ? close : footerClose).click({ timeout: actionTimeout });
    await dialog.waitFor({ state: 'hidden', timeout: actionTimeout });
  }
}

async function clickPlay(page) {
  const bigPlay = page.locator(`${player} .vjs-big-play-button:visible`).first();
  if (await bigPlay.isVisible()) {
    await bigPlay.click({ timeout: actionTimeout });
    return;
  }
  const surface = page.locator(`${player}:visible`).first();
  await surface.hover({ timeout: actionTimeout });
  // Check the media state again before clicking a button that can also pause.
  const state = await readCourse(page);
  if (state.playing || state.challenge || state.modal || state.popup) return;
  const controls = page.locator(`${player} .vjs-play-control:visible`).first();
  await (await controls.isVisible() ? controls : surface).click({ timeout: actionTimeout });
}

function chapterTestStatus(quizzes) {
  if (quizzes.length < expectedChapterTests) return '平时测试状态未完全加载';
  const submitted = quizzes.filter((quiz) => quiz.complete).length;
  return `平时测试 ${submitted}/${quizzes.length} 已标记完成`;
}

export function nextLesson(items, current) {
  return items.slice(current.index + 1).find((item) => !item.complete)
    ?? items.find((item) => !item.complete);
}

export async function advanceCourse(page, playback, { courseUrl, lessonCount = minimumLessonCount }) {
  if (!isCoursePage(page.url(), courseUrl)) return { message: '等待登录并打开《大学生心理健康》学习页。' };
  const state = await readCourse(page);
  if (state.challenge) return { message: '页面要求验证码。请在浏览器中完成，脚本随后继续。' };
  if (state.items.length > 0 && !state.targetCourse) {
    return { message: '当前不是《大学生心理健康》课程，请核对链接后使用 --change-course。' };
  }
  if (state.modal === '课程提醒') {
    const reminder = page.getByRole('dialog', { name: '课程提醒', exact: true });
    const later = reminder.getByText('下次再说', { exact: true });
    if (await later.count() === 1 && await later.isVisible()) {
      await later.click({ timeout: actionTimeout });
      await reminder.waitFor({ state: 'hidden', timeout: actionTimeout });
      return { message: '已略过本次课程提醒。', again: true };
    }
  }
  if (state.modal) return { message: `请处理页面提示「${state.modal}」，脚本随后继续。` };
  if (state.popup) {
    await answerPopup(page);
    return { message: '弹题已选答。', again: true };
  }

  if (state.items.length < lessonCount) {
    return { message: `等待课程目录加载（${state.items.length}/${lessonCount}）。` };
  }
  const current = state.items.find((item) => item.current);
  if (!current) return { message: '请在课程目录选择要开始的视频。' };
  if (current.complete) {
    const next = nextLesson(state.items, current);
    if (next) {
      await page.locator(lessonIcons).nth(next.index).click({ timeout: actionTimeout });
      await page.locator(lessonIcons).nth(next.index).locator('xpath=ancestor::li[1]')
        .and(page.locator('.current_play')).waitFor({ state: 'attached', timeout: actionTimeout });
      return { message: `已完成 ${current.title}，切换至 ${next.title}。`, again: true };
    }
    const testSummary = chapterTestStatus(state.quizzes);
    const allTestsDone = state.quizzes.length >= expectedChapterTests && state.quizzes.every((quiz) => quiz.complete);
    return {
      done: allTestsDone,
      message: `全部 ${state.items.length} 段视频已标记完成。${testSummary}。${allTestsDone ? '' : '请核对课程页的平时测试记录。'}`,
    };
  }

  if (playback.index !== current.index) {
    Object.assign(playback, { index: current.index, checkedEnd: false, replays: 0 });
  }
  if (state.ended) {
    if (!playback.checkedEnd) {
      playback.checkedEnd = true;
      return { message: `${current.title} 已播完，等待平台更新完成标记。`, watchCompletion: true };
    }
    if (playback.replays >= 2) return { message: `${current.title} 仍未标记完成，请核对平台的学习记录。`, watchCompletion: true };
    await clickPlay(page);
    playback.replays += 1;
    playback.checkedEnd = false;
    return { message: `${current.title} 尚未标记完成，重新播放。`, watchCompletion: true };
  }
  playback.checkedEnd = false;

  if (!state.playing) {
    await clickPlay(page);
    return { message: `已点播 ${current.title}。`, watchCompletion: true };
  }
  return { message: `正在播放 ${current.title}${current.progress ? `（${current.progress}）` : ''}。`, watchCompletion: true };
}

async function openBrowser(dataDir) {
  const { chromium, cli } = loadPlaywright();
  const options = {
    headless: false, viewport: null, chromiumSandbox: true, handleSIGINT: false, handleSIGTERM: false,
  };
  if (!existsSync(chromium.executablePath())) {
    console.log('首次运行需要下载 Playwright 的 Chromium 浏览器。');
    const install = spawnSync(process.execPath, [cli, 'install', 'chromium', '--no-shell'], { stdio: 'inherit' });
    if (install.error || install.status !== 0) throw new Error('Chromium 下载失败，请检查网络后重试。');
  }
  const profile = join(dataDir, 'browser-profile');
  return chromium.launchPersistentContext(profile, options);
}

async function main(args) {
  if (args.includes('--help')) {
    console.log('全自动大学生心理健康\n直接启动：按提示输入课程链接并登录\n--check：只核对完成状态\n--change-course：重新输入课程链接');
    return;
  }
  const unexpected = args.find((arg) => !['--check', '--change-course'].includes(arg));
  if (unexpected) throw new Error('无法识别参数。使用 --help 查看启动说明。');
  const checkOnly = args.includes('--check');
  const dataDir = localDataDirectory();
  const courseUrl = await loadCourseUrl(dataDir, args.includes('--change-course'));
  const context = await openBrowser(dataDir);
  let closed = false;
  const stopWaiting = new AbortController();
  context.once('close', () => {
    closed = true;
    stopWaiting.abort();
  });
  const stop = () => context.close().catch(() => {});
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  const playback = {};
  let recentMessage = '';
  function report(message) {
    if (!message || message === recentMessage) return;
    recentMessage = message;
    console.log(`[${new Date().toLocaleTimeString('zh-CN', { hour12: false })}] ${message}`);
  }

  try {
    const firstPage = context.pages()[0] ?? await context.newPage();
    await firstPage.goto(courseUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => {});
    console.log('打开《大学生心理健康》。未登录时请在新窗口登录。关闭窗口或按 Ctrl+C 停止。');
    let returnedFromLogin = false;

    while (!closed && context.pages().length > 0) {
      const pages = context.pages();
      const page = pages.find((candidate) => isCoursePage(candidate.url(), courseUrl));
      if (!page && !returnedFromLogin) {
        const dashboard = pages.find((candidate) => /^(https:\/\/(onlineweb|onlineh5)\.zhihuishu\.com)(\/|$)/.test(candidate.url()));
        if (dashboard) {
          returnedFromLogin = true;
          await dashboard.goto(courseUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => {});
          continue;
        }
      }

      let result = { message: '等待登录并打开《大学生心理健康》学习页。' };
      try {
        if (page && checkOnly) {
          const state = await readCourse(page);
          if (state.targetCourse && state.items.length >= minimumLessonCount) {
            report(`视频完成 ${state.items.filter((item) => item.complete).length}/${state.items.length}。${chapterTestStatus(state.quizzes)}。`);
            return;
          }
          result = { message: '等待课程目录加载。' };
        } else if (page) {
          result = await advanceCourse(page, playback, { courseUrl });
        }
      } catch (error) {
        if (closed) break;
        const detail = error.name === 'TimeoutError' ? '请检查页面是否有提示、验证码或播放按钮。' : error.message.split('\n')[0];
        result = { message: `页面操作尚未完成。${detail}` };
      }

      report(result.message);
      if (result.watchCompletion || result.again) returnedFromLogin = false;
      if (result.done) return;
      if (result.again) continue;
      if (page && result.watchCompletion) {
        // Wake as soon as the selected lesson gets its completion mark.
        await page.locator(`${directory} .current_play .time_icofinish`).first()
          .waitFor({ state: 'attached', timeout: checkInterval }).catch(() => {});
      } else {
        await delay(checkInterval, undefined, { signal: stopWaiting.signal }).catch(() => {});
      }
    }
  } finally {
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    await stop();
  }
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
