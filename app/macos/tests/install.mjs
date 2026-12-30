/** Echte Entscheidungspfade ohne Änderungen an installierten Programmen. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import continueStartup from '../install.cjs';

function run(options = {}) {
  const dialogs = [], actions = [];
  const app = {
    getLocale: () => options.locale || 'de-AT',
    isInApplicationsFolder: () => !!options.installed,
    getLoginItemSettings: () => ({ wasOpenedAtLogin: options.login }),
    commandLine: { hasSwitch: (name) => name === 'user-data-dir' && options.test },
    releaseSingleInstanceLock: () => actions.push('unlock'),
    quit: () => actions.push('quit'),
  };
  const dialog = {
    showMessageBoxSync: (config) => {
      dialogs.push(config);
      return options.later ? config.cancelId : config.defaultId;
    },
  };
  const install = (dir) => {
    actions.push(dir);
    return options.result ?? 'installed';
  };
  const open = (path) => {
    actions.push(path);
    if (options.failOpen) throw Error();
  };
  const start = continueStartup(app, dialog, install, open);
  return { start, actions, dialogs };
}
test('Installierte App, Autostart und eigener Profilpfad bleiben unbehelligt', () => {
  for (const key of ['installed', 'login', 'test'])
    assert.deepEqual(run({ [key]: true }), { start: true, actions: [], dialogs: [] });
});
test('Später und Escape starten am aktuellen Ort, ohne Dateien zu bewegen', () => {
  for (const [locale, later] of [['de-AT', 'Später'], ['it-IT', 'Più tardi'], ['en-US', 'Later'], ['fr', 'Later']]) {
    const { start, actions, dialogs } = run({ locale, later: true });
    assert(start && !actions.length && dialogs.length === 1);
    const [prompt] = dialogs;
    assert.equal(prompt.buttons[prompt.cancelId], later);
    assert.notEqual(prompt.defaultId, prompt.cancelId);
    assert.match(prompt.message, /PseudoDoc/);
  }
});
test('Neue Instanz übernimmt erst nach der Installation', () => {
  for (const failOpen of [false, true]) {
    const { start, actions, dialogs } = run({ failOpen });
    assert(!start);
    assert.deepEqual(actions, ['/Applications', 'unlock', '/Applications/PseudoDoc.app', 'quit']);
    assert.equal(dialogs.length, failOpen ? 2 : 1);
  }
});
test('Kein Neustart bei Konflikt oder Schreibfehler', () => {
  for (const result of ['exists', 'failed']) {
    const { start, actions, dialogs } = run({ result });
    assert(start && dialogs.length === 2);
    assert.deepEqual(actions, ['/Applications']);
    assert.match(dialogs[1].detail, /Finder/);
  }
});
