/**
 * Smooth wheel scroll and the page leave transition.
 *
 * Wheel scroll: like Lenis, the wheel moves a target position and the page follows it smoothly, one step per frame.
 * The WebGL grid calls stepScroll before it draws (cityLife.js update), so the grid and the page use the same scroll
 * position in every frame. With native wheel scrolling the browser moves the page on another thread, and the grid,
 * drawn one frame later, shook during fast scrolls. Touch, keyboard and scrollbar keep the native scroll.
 *
 * Page leave: one scroll gesture crosses the gap from the horse strip to the final network scene.
 * Scrolling up from the network plays the page leave in reverse. The gesture also starts the leave animation over a short fixed time: the grid glyphs
 * scramble and go out box by box (city.frag.glsl, uLeave), and the header columns, the footer text and the pixel
 * glass lose their boxes one by one (onProgress: src/lib/pixelDissolve.js and src/lib/pixelGlass.js).
 */

/** Distance in CSS pixels that still counts as "at" a position (rounding on phones). */
const END_TOLERANCE = 2;
/** Time the old page needs to leave completely, or to come back. */
const LEAVE_MILLISECONDS = 800;
/** Length of the eased scroll between the old page bottom and the new page. */
const SCROLL_MILLISECONDS = 1100;
/** How fast the wheel scroll follows its target, per second; higher is faster, lower is smoother. */
const WHEEL_FOLLOW_RATE = 9;
/** Pixels per line and per frame step limits for wheel events that count in lines. */
const WHEEL_LINE_HEIGHT = 16;
const MAX_FRAME_SECONDS = 0.1;
/** Scroll distance that one arrow key press stands for, in CSS pixels. */
const ARROW_KEY_DISTANCE = 40;

/** Slow start, fast middle, slow end. */
function easeInOutCubic(time) {
  return time < 0.5 ? 4 * time * time * time : 1 - Math.pow(-2 * time + 2, 3) / 2;
}

/**
 * @param {HTMLElement} nextPage  the new page section
 * @param {boolean} reducedMotion  true: native scroll, and the view and the old page change at once
 * @param {(progress: number) => void} onProgress  called with every new progress value
 * @returns {{ progress: () => number, stepScroll: () => void }}  progress 0 (page as before) to 1 (only the
 *   name is left); stepScroll moves the scroll to the current moment (called by the grid before it draws)
 */
export function createPageLeave(nextPage, reducedMotion, onProgress) {
  let progress = 0;
  let leaveTarget = 0;
  let leaveFrameId = 0;
  let leaveLastTime = 0;
  let touchStartY = null;

  /** @type {{ start: number, distance: number, startTime: number } | null} */
  let transition = null;
  let wheelTarget = window.scrollY;
  let current = window.scrollY;
  let lastWritten = window.scrollY;
  let lastStepTime = performance.now();

  /** Scroll position where the new page fills the screen. */
  const newPageTop = () => nextPage.getBoundingClientRect().top + window.scrollY;
  /** Scroll position where the old page ends and the new page touches the screen bottom. */
  const oldPageEnd = () => Math.max(0, newPageTop() - window.innerHeight);

  /** Instant write. styles.css sets scroll-behavior: smooth on html; without 'instant', every frame would start
   *  a new smooth scroll that the next frame cancels, so the view would not move. */
  function writeScroll(position) {
    lastWritten = position;
    window.scrollTo({ top: position, behavior: 'instant' });
  }

  function applyLeave() {
    onProgress(progress);
    document.documentElement.classList.toggle('page-left', progress >= 1);
  }

  function leaveFrame(now) {
    const step = (now - leaveLastTime) / LEAVE_MILLISECONDS;
    leaveLastTime = now;
    progress = leaveTarget > progress ? Math.min(leaveTarget, progress + step) : Math.max(leaveTarget, progress - step);
    applyLeave();
    leaveFrameId = progress === leaveTarget ? 0 : requestAnimationFrame(leaveFrame);
  }

  function setLeaveTarget(value) {
    if (leaveTarget === value) return;
    leaveTarget = value;
    if (reducedMotion) {
      progress = value;
      applyLeave();
      return;
    }
    if (!leaveFrameId) {
      leaveLastTime = performance.now();
      leaveFrameId = requestAnimationFrame(leaveFrame);
    }
  }

  /** Eased scroll to a page, together with the leave animation (1: leave, 0: come back). */
  function startTransition(position, leave) {
    setLeaveTarget(leave);
    if (reducedMotion) {
      writeScroll(position);
      current = wheelTarget = position;
      return;
    }
    transition = { start: current, distance: position - current, startTime: performance.now() };
  }

  /** One scroll step for this moment. Calling it twice in one frame does nothing the second time. */
  function stepScroll() {
    const now = performance.now();
    const seconds = Math.min(MAX_FRAME_SECONDS, (now - lastStepTime) / 1000);
    lastStepTime = now;
    if (transition) {
      const time = Math.min(1, (now - transition.startTime) / SCROLL_MILLISECONDS);
      current = transition.start + transition.distance * easeInOutCubic(time);
      writeScroll(current);
      if (time >= 1) {
        transition = null;
        wheelTarget = current;
      }
      return;
    }
    const gap = wheelTarget - current;
    if (gap === 0) return;
    current = Math.abs(gap) < 0.5 ? wheelTarget : current + gap * (1 - Math.exp(-seconds * WHEEL_FOLLOW_RATE));
    writeScroll(current);
  }

  // Only capture the crossing between the horse strip and the network. Inside the two
  // studies the browser owns wheel, keyboard and touch scrolling in both directions.
  function insideStudies(delta) {
    const distance = window.scrollY - newPageTop();
    return distance > END_TOLERANCE || (distance >= -END_TOLERANCE && delta > 0);
  }

  /** Native scroll moves (touch, keyboard, scrollbar, header links): the wheel scroll starts again from there. */
  function onScroll() {
    if (!transition && Math.abs(window.scrollY - lastWritten) > 1) {
      current = wheelTarget = lastWritten = window.scrollY;
    }
    if (transition) return;
    setLeaveTarget(window.scrollY >= oldPageEnd() + window.innerHeight / 2 ? 1 : 0);
  }

  /** Native scroll gestures (touch, keyboard): delta > 0 goes down, delta < 0 goes up. */
  function handleNativeIntent(delta, event) {
    if (delta === 0) return;
    if (transition) {
      event.preventDefault();
      return;
    }
    if (insideStudies(delta)) return;
    const position = window.scrollY;
    const end = oldPageEnd();
    if (delta > 0 && position + delta > end) {
      event.preventDefault();
      if (position < newPageTop() - END_TOLERANCE) startTransition(newPageTop(), 1);
    } else if (delta < 0 && position > end + END_TOLERANCE) {
      event.preventDefault();
      startTransition(end, 0);
    }
  }

  window.addEventListener('wheel', (event) => {
    if (event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    if (!transition && insideStudies(event.deltaY)) return;
    if (reducedMotion) {
      handleNativeIntent(event.deltaY, event);
      return;
    }
    event.preventDefault();
    if (transition) return;
    const unit = event.deltaMode === 1 ? WHEEL_LINE_HEIGHT : event.deltaMode === 2 ? window.innerHeight : 1;
    const delta = event.deltaY * unit;
    if (delta === 0) return;
    const end = oldPageEnd();
    const isOnNewPage = current > end + END_TOLERANCE;
    if (isOnNewPage) {
      if (delta < 0) startTransition(end, 0);
    } else if (delta > 0 && wheelTarget + delta > end) {
      startTransition(newPageTop(), 1);
    } else {
      wheelTarget = Math.min(end, Math.max(0, wheelTarget + delta));
    }
  }, { passive: false });

  window.addEventListener('touchstart', (event) => {
    touchStartY = event.touches.length === 1 ? event.touches[0].clientY : null;
  }, { passive: true });
  window.addEventListener('touchmove', (event) => {
    if (touchStartY === null || event.touches.length !== 1) return;
    const nextY = event.touches[0].clientY;
    const delta = touchStartY - nextY;
    touchStartY = nextY;
    handleNativeIntent(delta, event);
  }, { passive: false });
  window.addEventListener('touchend', () => {
    touchStartY = null;
  });

  window.addEventListener('keydown', (event) => {
    const keyDistance = {
      ArrowDown: ARROW_KEY_DISTANCE,
      ArrowUp: -ARROW_KEY_DISTANCE,
      PageDown: window.innerHeight,
      PageUp: -window.innerHeight,
      ' ': event.shiftKey ? -window.innerHeight : window.innerHeight,
    };
    const delta = keyDistance[event.key];
    if (delta !== undefined) handleNativeIntent(delta, event);
  });

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', () => {
    current = wheelTarget = lastWritten = window.scrollY;
    onScroll();
  });
  onScroll();

  // Own frame loop for pages without WebGL. It is started before the WebGL stage, so in each frame it also runs
  // before the grid draws; with WebGL the grid calls stepScroll too, and the second call does nothing.
  if (!reducedMotion) {
    const loop = () => {
      stepScroll();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  return { progress: () => progress, stepScroll };
}
