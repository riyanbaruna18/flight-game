// Keyboard input only: the held keys are read every frame, and single
// presses (pause, mute, restart, confirm) are delivered as actions the
// caller drains. No mouse state lives here; clicks are handled by main.js
// against the layout the renderer exports.
export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';
export const ACTION_RESTART = 'restart';
export const ACTION_MUTE = 'mute';
export const ACTION_DIFF_1 = 'diff1';
export const ACTION_DIFF_2 = 'diff2';
export const ACTION_DIFF_3 = 'diff3';

const HELD_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyS',
  'KeyA',
  'KeyD',
]);

export function createInput() {
  const held = new Set();
  const actions = [];
  let attached = false;

  function onKeyDown(event) {
    if (HELD_KEYS.has(event.code)) {
      held.add(event.code);
      event.preventDefault();
      return;
    }
    if (event.repeat) return;
    switch (event.code) {
      case 'Enter':
      case 'Space':
        actions.push(ACTION_CONFIRM);
        event.preventDefault();
        break;
      case 'KeyP':
      case 'Escape':
        actions.push(ACTION_PAUSE);
        break;
      case 'KeyR':
        actions.push(ACTION_RESTART);
        break;
      case 'KeyM':
        actions.push(ACTION_MUTE);
        break;
      case 'Digit1':
        actions.push(ACTION_DIFF_1);
        break;
      case 'Digit2':
        actions.push(ACTION_DIFF_2);
        break;
      case 'Digit3':
        actions.push(ACTION_DIFF_3);
        break;
      default:
        break;
    }
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function onBlur() {
    held.clear();
  }

  return {
    attach() {
      if (attached) return;
      attached = true;
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);
    },
    detach() {
      if (!attached) return;
      attached = false;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    },
    // Axes for the flight model: pitch +1 pulls the nose up, roll +1 banks
    // right. Arrows fly the plane; W/S work the throttle.
    axes() {
      const pitch = (held.has('ArrowUp') ? 1 : 0) + (held.has('ArrowDown') ? -1 : 0);
      const roll =
        (held.has('ArrowRight') || held.has('KeyD') ? 1 : 0) +
        (held.has('ArrowLeft') || held.has('KeyA') ? -1 : 0);
      return {
        pitch,
        roll: Math.max(-1, Math.min(1, roll)),
        throttleUp: held.has('KeyW'),
        throttleDown: held.has('KeyS'),
      };
    },
    drainActions() {
      if (actions.length === 0) return [];
      const out = actions.slice();
      actions.length = 0;
      return out;
    },
  };
}
