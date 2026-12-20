const assert = require('node:assert/strict');
const { chromium } = require(process.argv[2] || 'playwright');
const base = process.env.UI_TEST_BASE || 'http://127.0.0.1:5197/tests/ui/index.html';
const VIDEO_ROLES = new Set(['Duke', 'Assassin', 'Captain']);

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.argv[3] ? { executablePath: process.argv[3] } : {}) });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const setEvent = (action, block = null) => page.evaluate(([action, block]) => window.__coupUiFixture.setEvent(action, block), [action, block]);
    const card = page.locator('.action-character');
    const art = page.locator('.action-character-art');
    const video = page.locator('.action-character-video');
    const modal = page.locator('.game-event-dialog');
    const commands = () => page.evaluate(() => window.__coupUiFixture.submittedCommands.length);
    const activeAnims = () => card.evaluate(el => el.getAnimations({ subtree: true }).length);
    const waitFinished = () => card.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished)));

    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto(`${base}?scenario=response`);
    for (const [action, block, role] of [
      ['Tax', null, 'Duke'], ['Assassinate', null, 'Assassin'], ['Steal', null, 'Captain'],
      ['Exchange', null, 'Ambassador'], ['Assassinate', 'Contessa', 'Contessa'],
      ['ForeignAid', 'Duke', 'Duke'], ['Steal', 'Captain', 'Captain'], ['Steal', 'Ambassador', 'Ambassador'],
    ]) {
      await setEvent(action, block);
      if (VIDEO_ROLES.has(role)) {
        await page.locator(`.action-character[data-role="${role}"] .action-character-video`).waitFor();
        assert(await modal.getByRole('button', { name: 'ปล่อยผ่าน', exact: true }).isEnabled(), 'responses do not wait for video');
        const props = await video.evaluate(el => ({
          muted: el.muted,
          playsInline: el.playsInline,
          autoplay: el.autoplay,
          loop: el.loop,
          poster: el.getAttribute('poster'),
        }));
        assert.equal(props.muted, true, `${role} video must be muted`);
        assert.equal(props.playsInline, true, `${role} video must play inline`);
        assert.equal(props.autoplay, true, `${role} video must autoplay`);
        assert.equal(props.loop, false, `${role} video must play once`);
        assert.match(props.poster || '', /action-.*-v2\.webp$/);
        if (!block) {
          await video.evaluate(el => new Promise(resolve => {
            if (el.readyState >= 2) { el.currentTime = 1.2; resolve(); return; }
            el.addEventListener('loadeddata', () => { el.currentTime = 1.2; resolve(); }, { once: true });
            setTimeout(resolve, 1500);
          }));
          await page.waitForTimeout(150);
          await modal.screenshot({ path: `tests/ui/artifacts/action-v3-video-${role.toLowerCase()}.png` });
        }
      } else {
        await page.locator(`.action-character[data-role="${role}"] .action-character-art`).waitFor();
        assert(await modal.getByRole('button', { name: 'ปล่อยผ่าน', exact: true }).isEnabled(), 'responses do not wait for animation');
        assert.equal(await page.locator('.action-character-vfx').count(), 1, `${role} mounts one-shot VFX layer`);
        const midTransform = await art.evaluate(el => {
          const anim = el.getAnimations()[0];
          if (!anim) return '';
          anim.pause();
          anim.currentTime = 240;
          const transform = getComputedStyle(el).transform;
          anim.play();
          return transform;
        });
        assert(midTransform && midTransform !== 'none', `${role} art animation has intermediate transform`);
      }
      await waitFinished();
      assert.match(await modal.locator('.event-description').innerText(), /อ้างว่ามี/);
      const before = await commands();
      await modal.getByRole('button', { name: 'ปิดหน้าต่าง', exact: true }).click();
      await page.getByRole('button', { name: 'เปิดเหตุการณ์', exact: true }).click();
      await page.locator(`.action-character[data-role="${role}"] .action-character-art`).waitFor();
      assert.equal(await video.count(), 0, 'reopen holds static hero art instead of replaying video');
      assert.equal(await activeAnims(), 0, 'reopen holds the final hero pose without replaying');
      await page.evaluate(() => window.__coupUiFixture.passOther());
      assert.equal(await activeAnims(), 0, 'roster/vote update does not replay');
      assert.equal(await commands(), before, 'viewing/closing animation sends no command');
    }
    console.log('PASS video roles (Duke/Assassin/Captain), VFX roles (Ambassador/Contessa), reopen, vote updates and no commands');

    for (const [width, height] of [[320, 568], [390, 844], [768, 900], [844, 390], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.goto(`${base}?scenario=assassination`);
      await video.waitFor();
      assert(await modal.getByRole('button', { name: 'ปล่อยผ่าน', exact: true }).isEnabled());
      const bad = await modal.locator('.dialog-surface, .action-character, .response-buttons').evaluateAll(es => es.some(el => el.scrollWidth > el.clientWidth + 2));
      assert.equal(bad, false, `no overflow at ${width}x${height}`);
      await waitFinished();
      await modal.screenshot({ path: `tests/ui/artifacts/action-v3-${width}x${height}.png` });
    }
    console.log('PASS mobile/tablet/landscape/desktop layouts and enabled response controls');

    await page.setViewportSize({ width: 1280, height: 860 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await setEvent('Tax');
    await art.waitFor();
    assert.equal(await video.count(), 0, 'reduced motion disables video playback');
    assert.equal(await art.evaluate(el => getComputedStyle(el).animationName), 'none');
    await setEvent('ForeignAid');
    assert.equal(await card.count(), 0, 'general action never claims a role');

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.route('**/action-*-v3.mp4', route => route.abort());
    await page.goto(`${base}?scenario=response`);
    await art.waitFor();
    assert.equal(await video.count(), 0, 'failed video falls back cleanly to v2 art');
    assert(await modal.getByRole('button', { name: 'ปล่อยผ่าน', exact: true }).isEnabled());

    await page.route('**/action-*-v2.webp', route => route.abort());
    await page.goto(`${base}?scenario=response`);
    await page.locator('.action-character-fallback').waitFor();
    assert(await modal.getByRole('button', { name: 'ปล่อยผ่าน', exact: true }).isEnabled());
    assert.deepEqual(errors, []);
    console.log('PASS reduced motion, general action, video fallback, image fallback and no runtime errors');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
