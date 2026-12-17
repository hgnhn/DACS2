import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { captchaText } from '../server/src/captcha.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.resolve(root, process.argv[2] || process.env.VISUAL_QA_OUTPUT || '.local/visual-qa');
const baseURL = 'http://localhost:3001';
const captures = [];
const accessibilityEvidence = [];
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const roles = {
  guest: null,
  candidate: 'candidate@demo.local',
  employer: 'employer@demo.local',
  admin: 'admin@demo.local',
};
const routes = {
  guest: [
    ['jobs-list', '/jobs'],
    ['jobs-map-error', '/jobs'],
    ['login', '/login'],
    ['register', '/register'],
  ],
  candidate: [['candidate-profile', '/candidate/profile']],
  employer: [['employer-job-editor', '/employer/jobs/new']],
  admin: [['admin-overview', '/admin']],
};
async function login(context, email) {
  const csrf = await context.request.get('/api/v1/auth/csrf');
  if (!csrf.ok()) throw new Error(`CSRF endpoint failed: ${csrf.status()}`);
  const token = (await csrf.json()).data.token;
  const challenge = await context.request.get('/api/v1/auth/challenge?action=login');
  const {id} = (await challenge.json()).data;
  const response = await context.request.post('/api/v1/auth/login', {
    headers: { 'X-CSRF-Token': token, 'X-Challenge':captchaText(id) },
    data: { email, password: 'DemoPassword123!' },
  });
  if (!response.ok()) throw new Error(`Demo login ${email} failed: ${response.status()}`);
}
async function readMapEvidence(page, viewport, language, view) {
  const evidence = await page.evaluate(() => {
    const markerData = [...document.querySelectorAll('.leaflet-marker-icon')].map(element => ({
      kind: element.querySelector('.search-point') ? 'search-point' : element.querySelector('.pin-count') ? 'group' : 'job',
      role: element.getAttribute('role'),
      name: element.getAttribute('aria-label'),
      title: element.getAttribute('title'),
      tabIndex: element.getAttribute('tabindex'),
    }));
    const zoom = [...document.querySelectorAll('.leaflet-control-zoom a')].map(element => ({ name: element.getAttribute('aria-label'), title: element.getAttribute('title') }));
    const group = document.querySelector('.mobile-search-tools .segmented');
    return { markers: markerData, zoom, group: group && { name: group.getAttribute('aria-label'), role: group.getAttribute('role'), buttons: [...group.querySelectorAll('button')].map(button => ({name: button.textContent.trim(),pressed:button.getAttribute('aria-pressed')})) } };
  });
  for(const marker of evidence.markers) {
    assert.ok(marker.name && marker.name===marker.title,'Marker must have matching accessible name and title');
    assert.equal(marker.role,'button');assert.equal(marker.tabIndex,'0');
    if(marker.kind==='job')assert.ok(marker.name.startsWith(language==='vi'?'Việc làm: ':'Job: '));
    if(marker.kind==='group')assert.ok(marker.name.includes(language==='vi'?' công việc tại ':' jobs at '));
    if(marker.kind==='search-point')assert.ok(marker.name.startsWith(language==='vi'?'Điểm tìm kiếm tại ':'Search point at '));
  }
  assert.ok(evidence.zoom.length>=2);
  const expected=language==='vi'?['Phóng to','Thu nhỏ']:['Zoom in','Zoom out'];
  assert.deepEqual(evidence.zoom.slice(0,2).map(button=>button.name),expected);
  for(const button of evidence.zoom)assert.equal(button.name,button.title);
  assert.equal(evidence.group.role,'group');
  assert.equal(evidence.group.name,language==='vi'?'Cách hiển thị kết quả':'Results view');
  assert.deepEqual(evidence.group.buttons.map(button=>button.pressed),view==='map'?['false','true']:['true','false']);
  accessibilityEvidence.push({viewport,language,view,...evidence});
}
try {
  for (const [viewportName, viewport] of Object.entries({
    desktop: { width: 1440, height: 1000 },
    mobile: { width: 390, height: 844 },
  })) {
    for (const [role, email] of Object.entries(roles)) {
      const context = await browser.newContext({
        baseURL,
        viewport,
        deviceScaleFactor: 1,
        isMobile: viewportName === 'mobile',
        hasTouch: viewportName === 'mobile',
      });
      await context.route('https://tile.openstreetmap.org/**', (route) => route.abort());
      await context.addInitScript(() => localStorage.setItem('viecgan.language', 'vi'));
      if (email) await login(context, email);
      const page = await context.newPage();
      const consoleErrors = [];
      page.on('pageerror', (error) => consoleErrors.push(error.message));
      for (const lang of ['vi', 'en'])
        for (const [name, route] of routes[role]) {
          await page.goto(route, { waitUntil: 'networkidle' });
          await page.getByRole('combobox', { name: /^(Ngôn ngữ|Language)$/ }).selectOption(lang);
          await page.locator('html[lang="' + lang + '"]').waitFor();
          await page
            .locator('.loading-state')
            .waitFor({ state: 'hidden' })
            .catch(() => {});
          await page.evaluate(() => document.fonts.ready);
          if (name === 'jobs-map-error' && viewportName === 'mobile')
            await page
              .getByRole('button', { name: lang === 'vi' ? 'Bản đồ' : 'Map', exact: true })
              .click();
          if (name === 'jobs-map-error') await page.locator('.tile-error').first().waitFor();
          const filename = `${viewportName}-${lang}-${name}.png`;
          await page.screenshot({
            path: path.join(output, filename),
            fullPage: false,
            animations: 'disabled',
          });
          captures.push({
            file: path.join(output, filename),
            viewport,
            language: lang,
            role,
            route,
            url: page.url(),
            fullPage: false,
            pageErrors: [...consoleErrors],
            capturedAt: new Date().toISOString(),
          });
          console.log(filename);
        }
      if(role==='guest') {
        // Keep the same mounted map while changing language and view; read DOM only.
        // Manual coordinates create an ephemeral search point without changing stored data.
        await page.goto('/jobs?lat=21.0285&lng=105.8542&radiusKm=50',{waitUntil:'networkidle'});
        await page.locator('.leaflet-marker-icon .search-point').waitFor({state:'attached'});
        await page.evaluate(()=>{
          window.__qaMapNodes={zoom:document.querySelector('.leaflet-control-zoom-in'),point:document.querySelector('.search-point').parentElement};
        });
        for(const language of ['vi','en']) {
          await page.getByRole('combobox',{name:/^(Ngôn ngữ|Language)$/}).selectOption(language);
          await page.waitForFunction(expected=>
            document.querySelector('.leaflet-control-zoom-in')?.getAttribute('aria-label')===expected.zoom &&
            document.querySelector('.search-point')?.parentElement.getAttribute('aria-label')?.startsWith(expected.point),
            {zoom:language==='vi'?'Phóng to':'Zoom in',point:language==='vi'?'Điểm tìm kiếm tại ':'Search point at '},{timeout:10000}).catch(async error=>{
              console.error(JSON.stringify(await page.evaluate(()=>({language:document.documentElement.lang,markers:[...document.querySelectorAll('.leaflet-marker-icon')].map(element=>({title:element.title,name:element.getAttribute('aria-label')})),zoom:document.querySelector('.leaflet-control-zoom-in')?.getAttribute('aria-label')}))));
              throw error;
            });
          const controls=page.getByRole('group',{name:language==='vi'?'Cách hiển thị kết quả':'Results view'});
          if(viewportName==='mobile') {
            await controls.getByRole('button',{name:language==='vi'?'Danh sách':'List',exact:true}).click();
            await readMapEvidence(page,viewportName,language,'list');
            await controls.getByRole('button',{name:language==='vi'?'Bản đồ':'Map',exact:true}).click();
            await readMapEvidence(page,viewportName,language,'map');
          } else await readMapEvidence(page,viewportName,language,'list');
          const continuity=await page.evaluate(()=>({zoom:window.__qaMapNodes.zoom===document.querySelector('.leaflet-control-zoom-in'),point:window.__qaMapNodes.point===document.querySelector('.search-point').parentElement}));
          assert.equal(continuity.zoom,true);assert.equal(continuity.point,true);
          accessibilityEvidence.at(-1).sameMountedNodes=continuity;
        }
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
  await writeFile(
    path.join(output, 'manifest.json'),
    JSON.stringify(
      {
        baseURL,
        note: 'Ảnh QA viewport với tài khoản/dữ liệu minh họa. Tile bị chặn để kiểm lỗi bản đồ; không start server mới hoặc sửa dữ liệu nghiệp vụ.',
        captures,
        accessibilityEvidence,
      },
      null,
      2,
    ),
  );
}
console.log(`Saved ${captures.length} screenshots to ${output}`);
