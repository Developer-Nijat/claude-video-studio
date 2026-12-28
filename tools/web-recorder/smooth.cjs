// Smooth recording of ordinary web apps: the page's clock is stopped and moved by hand, one step per video
// frame, with a picture after every step. A slow computer still gives a perfectly even 60 fps clip.
//
// What moves with the clock: timers, Date, requestAnimationFrame (Playwright's page.clock) and CSS / Web
// animations (stepped below). The network stays real: while a scenario waits for data, page time passes
// without pictures, so loading states are left out of the clip.
//
// Existing scenarios work unchanged: page.waitForTimeout is what spends time in them, and here it takes pictures.
const {encoder} = require('./framecap.cjs');

const STEP_ANIMATIONS = `(ms) => {
  const seen = (window.__stepped ||= new WeakSet());
  for (const a of document.getAnimations()) {
    try {
      if (!seen.has(a)) { a.pause(); a.currentTime = 0; seen.add(a); continue; } // first picture shows its start
      if (a.playState === 'finished') continue;
      const next = Number(a.currentTime || 0) + ms;
      const end = a.effect.getComputedTiming().endTime;
      if (Number.isFinite(end) && next >= end) a.finish(); else a.currentTime = next;
    } catch (e) { /* an animation whose element just left the page */ }
  }
}`;
const IDLE_MS = 250; // the scenario waits for something real: let page time pass, without pictures

class SmoothClock {
  /** @param {import('playwright').Page} page */
  constructor(page, cdp, out, fps, {width, height, scale}) {
    this.page = page;
    this.cdp = cdp;
    // without a clip at the device scale Chrome returns the picture in CSS pixels, a fraction of the real size
    this.shot = {format: 'jpeg', quality: 96, captureBeyondViewport: false, clip: {x: 0, y: 0, width, height, scale}};
    this.fps = fps;
    this.encoder = encoder(out, fps);
    this.frames = 0;
    this.owed = 0; // ms spent by the scenario and not yet turned into frames
    this.last = Date.now();
    this.busy = 0; // spend() calls under way: the pump must not move the page between their pictures
    this.pumping = false;
    this.queue = Promise.resolve();
    this.closed = false;
  }

  /** Seconds on the video timeline. */
  get time() { return this.frames / this.fps + this.owed / 1000; }

  async start() {
    await this.page.clock.pauseAt(new Date(Date.now() + 1000));
    this.realWait = this.page.waitForTimeout.bind(this.page);
    this.page.waitForTimeout = (ms) => this.spend(ms);
    this.page.__clock = this;
    this.pump = setInterval(() => {
      if (this.closed || this.busy || this.pumping || Date.now() - this.last <= IDLE_MS) return;
      this.pumping = true;
      this.run(() => (this.busy ? null : this.step(1000 / this.fps))).catch(() => {}).finally(() => { this.pumping = false; });
    }, 60);
  }

  /** One thing at a time: steps from the scenario and from the pump must not overlap. */
  run(job) {
    const p = this.queue.then(job);
    this.queue = p.catch(() => {});
    return p;
  }

  async step(ms) {
    await this.page.clock.runFor(ms);
    await this.page.evaluate(`(${STEP_ANIMATIONS})(${ms})`);
  }

  async spend(ms) {
    this.owed += ms;
    const frame = 1000 / this.fps;
    this.busy += 1;
    try {
      while (this.owed >= frame - 1e-6) {
        this.owed -= frame;
        await this.run(async () => {
          await this.step(frame);
          const shot = await this.cdp.send('Page.captureScreenshot', this.shot);
          await this.encoder.write(Buffer.from(shot.data, 'base64'));
          this.frames += 1;
        });
      }
    } finally {
      this.busy -= 1;
      this.last = Date.now();
    }
  }

  async stop() {
    this.closed = true;
    clearInterval(this.pump);
    await this.queue;
    await this.encoder.end();
  }
}

module.exports = {SmoothClock};
